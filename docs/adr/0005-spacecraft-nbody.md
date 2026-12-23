# ADR 0005: Raumsonden und N-Body-Sandbox (M8)

**Status:** accepted (Plan 2026-12-14)

## Kernbefund

- **Genauigkeit heute:** Die Kepler-Elemente (JPL Tabelle 1) weichen 1800–2050 gegen `horizons.json` max. 610″ (Saturn) bzw. 309″ (Jupiter) ab,
  alle übrigen Planeten < 80″. In der Übersicht sind das 1–2 px. VSOP87 brächte keinen sichtbaren Gewinn; die Bahnellipsen passten im
  realen Maßstab dann nicht mehr zum Planeten (Saturn bis ≈ 70 R daneben).
- **Vorbeiflüge im komprimierten Maßstab:** Nahe einem Planeten bildet das heliozentrische Gesetz ≈ 200× kleiner ab als das Mondgesetz
  (Jupiter: 1,75 Einheiten/AU gegenüber ≈ 380 Einheiten/AU in der Callisto-Region). Alles innerhalb von ≈ 0,5 AU um Jupiter läge heliozentrisch
  **in** der Kugel (R = 0,87 Einheiten). Eine stetige Überblendung beider Gesetze ergäbe Schleifen, die größer sind als der Abstand Jupiter–Saturn.
  Deshalb gibt es zwei Darstellungen, wie bei den Monden (ADR 0003): Die heliozentrische Spur ist immer zu sehen, die planetenlokale Spur
  (Mondgesetz, am Planeten verankert) nur bei sichtbarer Detailstufe des Systems.
- **Kepler gegen Horizons am Planeten:** Die Kepler-Position eines Planeten weicht bis 0,028 AU (Saturn ≈ 72 R) von Horizons ab. Planetenlokale
  Abschnitte werden deshalb **planetozentrisch** gespeichert und an die eigene Planetenposition gehängt; heliozentrische Abschnitte schließen über
  eine ausblendende Korrektur an.
- **Daten:** Alle Sondenbahnen kommen aus JPL Horizons. Der Host `ssd.jpl.nasa.gov` ist schon freigegeben, eine Netzfreigabe ist nicht nötig.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Umfang M8 | Raumsonden und N-Body-Sandbox (User-Entscheidung). VSOP87 und WebXR: `dropped` (siehe „Verworfen“). |
| Sonden | Voyager 1/2, Pioneer 10/11 und New Horizons (Fernsonden), dazu Cassini und Juno (Orbiter) (User-Entscheidung). |
| Vorbeiflug komprimiert | Nach Mondgesetz relativ zum Planeten, sichtbar mit der Detailstufe des Systems (User-Entscheidung). Daneben gibt es immer die heliozentrische Spur. |
| Spur | Zurückgelegter Teil kräftig, künftiger Teil bis zum Datenende blass (User-Entscheidung). |
| Sandbox | Masse des Fokus-Körpers ändern, Besucherstern, Zurücksetzen, Zeit rückwärts (User-Entscheidung). Keine Asteroiden als Testteilchen, keine Kollisionen. |
| Sandbox-Anzeige | Heliozentrisch zur (beweglichen) Sandbox-Sonne: Beim Eintritt springt nichts, die Spuren der Planeten bleiben Ellipsen um die Sonne. |
| Datenformat | Je Sonde eine lazy JSON-Datei mit Hermite-Stützpunkten (Position + Geschwindigkeit), greedy dezimiert; Index-Datei mit Begegnungen. |

## Regeln & Startwerte

### Daten (M8.1, M8.4)
- `scripts/fetch-spacecraft.mjs`: Horizons-API `VECTORS`, `REF_PLANE=ECLIPTIC`, `REF_SYSTEM=ICRF`, `OUT_UNITS=AU-D`, `VEC_TABLE=2` (Position und
  Geschwindigkeit), Parameter wie in `fetch-horizons.mjs`. IDs: Voyager 1 `-31`, Voyager 2 `-32`, Pioneer 10 `-23`, Pioneer 11 `-24`,
  New Horizons `-98` (M8.1); Cassini `-82`, Juno `-61` (M8.4).
- Abdeckung: vom Beginn der Horizons-Daten bis min(Horizons-Ende, 2050-01-01). Außerhalb gibt es keine Position (`null`).
- **Begegnung** = Phase mit planetozentrischem Abstand < Z_p, wobei Z_p = max(30 R_p, größte Apoapsis der Monde von p in `bodies.json`).
  Als Körper zählen die Planeten und Zwergplaneten aus `bodies.json`; Arrokoth entfällt. Das Skript erkennt Begegnungen auf einem 1-d-Raster gegen
  alle Körper und verfeinert die Ränder auf 1 h.
- Stützpunkte: Kreuzflug heliozentrisch (`CENTER=500@10`), Begegnungen planetozentrisch (`CENTER=500@<Körper>`). Das Skript lädt dicht
  (Kreuzflug 1 d; Begegnung 10 min innerhalb von 20 R_p, sonst 1 h; Anfragen nach dem Zeilenlimit aufteilen) und dezimiert dann gierig: Ein Punkt
  fällt weg, wenn die kubische Hermite-Interpolation seiner Nachbarn ihn auf ε genau trifft, mit ε = 1e-4 AU (Kreuzflug) bzw.
  ε = 2e-3 · d_planetozentrisch (Begegnung).
- Format: `public/data/spacecraft/index.json` (id, Name, Horizons-ID, Abdeckung, Begegnungen `{body, start, end, closestJd, closestKm}`, Quelle
  und Abrufdatum) und je Sonde `<id>.json` mit Abschnitten `{frame: 'sun' | <bodyId>, t[], r[], v[]}` (JD mit 6 Nachkommastellen, AU bzw. AU/d
  mit 9 signifikanten Stellen). Budget: je Datei ≤ 400 KB, zusammen ≤ 1,2 MB (Test).
- Fixture `src/sim/__fixtures__/horizons-spacecraft.json`: je Sonde 12 Zeitpunkte, die nicht im Datensatz liegen (je Begegnung ±2 h um die
  größte Annäherung, die übrigen gleichmäßig verteilt), heliozentrisch und planetozentrisch.

### Sim (`src/sim/spacecraft.ts`, M8.1)
- `hermite(t0, r0, v0, t1, r1, v1, t)` kubisch; `sampleTrack(track, jd) → {frame, r, v} | null` mit binärer Suche (eine Abschnittsgrenze gehört
  zum späteren Abschnitt).
- `spacecraftPosition(track, jd, planets) → Vec3 | null`, heliozentrisch: in einer Begegnung `planets[body] + r`, im Kreuzflug `r + Δ(t)`.
  **Kepler-Anschluss:** Δ(t) = Δ_prev·max(0, 1 − (t − t_prev)/F) + Δ_next·max(0, 1 − (t_next − t)/F), mit Δ_b = (Planet_Kepler + r_plan)(t_b) − r_helio(t_b)
  an jeder Abschnittsgrenze und F = min(365 d, Abschnittslänge/2). Damit ist die Position an jeder Grenze stetig.
- `spacecraftSpeedKmS` und Lichtlaufzeit zur Erde (h) für das Info-Panel.

### Szene (`src/scene/spacecraft.ts`, M8.2)
- Laden lazy nach dem ersten Frame (wie `belt.json`), alle Sonden auf einmal.
- **Heliozentrische Spur:** Vertices = Stützpunkte, jedes Intervall 8-fach Hermite-unterteilt, über `spacecraftPosition` → `toScene`. Die
  Planetenpositionen je Vertex werden einmal berechnet und gecacht; ein Maßstabswechsel oder -übergang bildet nur neu ab. Realer Maßstab:
  `anchorPoints` + `needsReanchor` (`scene/orbitAnchor.ts`).
- **Vergangenheit/Zukunft:** zwei `Line` auf demselben Puffer, `setDrawRange` am Vertex-Index von jd (binäre Suche); Farbe `#5ec8e5`,
  Deckkraft 0,85 (Vergangenheit) und 0,25 (Zukunft).
- **Detailstufe eines Planeten (M8.2):** `isMoonDetailVisible` mit Detailradius = max(10 · R_p,Szene, größter Mond-Detailradius des Planeten).
- **Planetenlokale Spur (Mondgesetz):** je Begegnung eine Linie aus den planetozentrischen Stützpunkten über `sceneMoonOffset(r, R_p, cfg)`,
  `line.position` = Planet (wie die Mondbahnlinien in M6.3). Sichtbar nur, solange `isMoonDetailVisible` für diesen Planeten gilt, und nur im
  Zeitfenster [jd − 60 d, jd + 60 d] ∩ Begegnung (begrenzt die Orbiter-Knäuel). Vergangenheit/Zukunft wie oben. Ist sie sichtbar, wird der
  Begegnungsabschnitt der heliozentrischen Spur ausgeblendet.
- **Marker:** `THREE.Points`, 6 px, `sizeAttenuation: false`, `#bff0ff`, dazu ein Label mit dem Namen. Position: in einer Begegnung mit sichtbarer
  Detailstufe Planet + `sceneMoonOffset`, sonst `toScene(spacecraftPosition)`. Komprimiert liegt der Marker dann oft in der Kugel; das Label
  verschwindet über die bestehende Verdeckung. Ohne Abdeckung sind Marker, Label und Spuren aus.
- Label-Priorität: Fokus > Planeten > Sonne > Zwergplaneten > **Raumsonden** > Monde > Asteroid (`RANK` in `labelLayout.ts`).
- Realer Maßstab: Beide Darstellungen sind exakt (das Mondgesetz ist dort linear).
- **Start bei der Erde ist keine Begegnung (M8.2):** Der erste Abschnitt jeder Datei (`frame` ≠ `sun`, Start < Z_Erde) wird nicht als Begegnung dargestellt: keine planetenlokale Spur, kein lokaler Marker; die heliozentrische Spur beginnt wie üblich am Datenbeginn.

### Auswahl & Info (M8.3)
- Liste: Gruppe „Raumsonden“, eingeklappt wie „Zwergplaneten“. Suche: Treffer `kind: 'spacecraft'` nach den Körpern und vor den Asteroiden,
  Anzeige „Voyager 1 · Raumsonde“.
- Fokus: Die Kamera folgt dem Marker; ein Pseudo-Radius von 1000 km (`sceneRadius`) bestimmt Zoomgrenze und Flugabstand. `focusedSystemId` einer
  Sonde ist der Begegnungskörper, wenn jd in einer Begegnung liegt, sonst `null`.
- Auswahl außerhalb der Abdeckung: jd springt auf das nächste abgedeckte Datum (Beginn + 1 d bzw. Ende − 1 d).
- Info-Zeilen: Typ „Raumsonde“, Start (Datum), Entfernung zur Sonne (AU) und zur Erde (AU + Lichtlaufzeit in h), heliozentrische Geschwindigkeit
  (km/s). „Begegnungen“ als Buttons „Jupiter · 05.03.1979 · 349 000 km“: Klick setzt jd = closestJd − 2 d und die Geschwindigkeit auf
  „1 Stunde/s“, der Fokus bleibt.

### N-Body-Sim (M8.5)
- `BodyData.gm` (km³/s², System inkl. Monde) für Sonne, Planeten und Zwergplaneten (JPL DE440/SSD): Sonne 132712440041.279, Merkur 22031.869,
  Venus 324858.592, Erde+Mond 403503.236, Mars 42828.376, Jupiter 126712764.1, Saturn 37940584.842, Uranus 5794556.4, Neptun 6836527.101,
  Pluto-System 975.5, Ceres 62.629, Eris 1108, Haumea 267, Makemake 207 (die letzten beiden sind unsicher; die Quelle steht im Datenkommentar).
- Einheiten AU und d: μ = gm · 86400² / AU_KM³ (Sonne = 2,9591220828e-4).
- `heliocentricState(orbit, jd, mu)` in `kepler.ts`: v = dr/dE · n/(1 − e cos E), n = √(μ/a³), μ = μ☉ + μ_p.
- `src/sim/nbody.ts`: Körper sind Sonne, 8 Planeten (Erde = Erde-Mond-Baryzentrum) und 5 Zwergplaneten. Start heliozentrisch aus
  `heliocentricState`, dann baryzentrisch (Schwerpunkt-Ort und -Impuls abziehen). Kick-Drift-Kick-Leapfrog, Plummer-Glättung ε = 1e-3 AU,
  keine Kollisionen oder Verschmelzungen. **Schrittweite 0,1 d statt 0,5 d (User-Entscheidung M8.5):** Mit 0,5 d driftet Merkur durch den Leapfrog-Phasenfehler (∝ h²) nach 10 a um 5,6° gegen Kepler, mit 0,1 d um 0,6°.
- `advance(state, targetJd)`: Δ = target − jd, n = ⌈|Δ| / 0,1 d⌉. Bei n ≤ 400 gilt h = Δ/n; sonst 400 Schritte à ±0,1 d (die Sim hinkt nach,
  der Aufrufer setzt die Uhr auf `state.jd`). Funktionen für Energie, Impuls und Drehimpuls dienen den Tests.

### Sandbox-Modus (M8.6)
- Umschalten mit Taste `N` oder Button „Sandbox“ im Zeitpanel (wie `scaleToggle.ts`). Banner oben mittig „Sandbox – fiktive Bahnen“.
- Eintritt: Zustand aus Kepler beim aktuellen jd. Die Anzeige ist **heliozentrisch zur Sandbox-Sonne** (r_i − r_☉ → `toScene`), dadurch springt
  beim Eintritt nichts. Monde, Gürtel, Asteroid-Fokus, Raumsonden und Bahnellipsen sind aus; das Info-Panel ist aus (bis M8.7); die
  Gültigkeitswarnung 1800–2050 ist aus.
- Uhr: pro Frame `advance` bis `clock.jd` (rückwärts erlaubt, reversibel). Ein Datumssprung im Zeitpanel startet die Sandbox ab diesem Datum neu.
  Verlassen: Kepler beim aktuellen jd. „Zurücksetzen“ startet neu ab dem Eintrittsdatum.
- **Spuren** (`scene/trails.ts`): Ringpuffer je Körper mit 1024 Punkten (heliozentrisch zur Sandbox-Sonne, AU). Ein neuer Punkt kommt hinzu, wenn
  seit dem letzten ≥ P/256 vergangen ist (P = Kepler-Umlaufzeit beim Eintritt; Sonne und Besucher 30 d). Farbe = Körperfarbe, Deckkraft 0,6;
  realer Maßstab über `anchorPoints`.
- **Umsetzung (M8.6):** Die Sonne hat keine Spur (in der Anzeige ruht sie im Ursprung); die 30 d gelten als Abstand für Körper ohne Umlaufzeit (Besucher, M8.8). Pro Frame höchstens ein Punkt je Körper. Die Erde der Sandbox ist das Erde-Mond-Baryzentrum (bis 4700 km neben der Kepler-Erde, unter einem Erdradius). Hinkt die Sim (Deckel 400 Schritte), folgt die Uhr ihr und das Banner meldet „Zeit gedrosselt“. Klicks auf ausgeblendete Körper (Monde, Gürtel, Sonden) werden ignoriert.

### Eingriffe (M8.7, M8.8)
- **Masse (M8.7):** Stufen ×0, ×0,1, ×1, ×10, ×100, ×1000 für den Fokus-Körper (Buttons −/+ im Sandbox-Bereich des Zeitpanels, Anzeige
  „Jupiter ×10“). Die Geschwindigkeit bleibt unverändert. Info-Panel in der Sandbox: Typ, Radius, „Masse ×k“, Entfernung zur Sonne,
  Geschwindigkeit (km/s); keine Umlaufzeit und kein a/e/i.
- **Umsetzung (M8.7):** Auch die Sonne ist Fokus-Körper mit den Stufen. Bei Sonne ×10 und höher fallen innere Planeten auf Bahnen, die der feste Schritt 0,1 d nicht auflöst (Merkur-Perihel ≈ 0,02 AU bei ≈ 1,7 AU/d): Integratorartefakte statt Physik, bewusst nicht begrenzt (YAGNI). Nach einer Massenänderung ist Σμv ≠ 0, der Schwerpunkt driftet (Jupiter ×1000 ≈ 6 km/s); die Anzeige ist heliozentrisch und davon unberührt. Gemessen: Jupiter ×1000 hält Abstand Sonne–Jupiter über 50 a bei 1,82–4,93 AU (Jahresproben).
- **Besucherstern (M8.8):** Ein Button fügt einen Stern hinzu (1 M☉, Radius und Material der Sonne, Farbe `#ffd27f`, Label „Besucherstern“).
  Start heliozentrisch (−200, 15, 0) AU ekliptikal, v = (+20 km/s, 0, 0). Ein erneuter Klick ersetzt ihn, „Zurücksetzen“ entfernt ihn. Er erreicht
  das Planetensystem nach ≈ 45 a (45 s bei „1 Jahr/s“).

## Inkremente

- **M8.1** Raumsonden: Daten und Sim (5 Fernsonden).
- **M8.2** Spuren und Marker in der Szene (heliozentrisch und planetenlokal).
- **M8.3** Auswahl, Suche, Fokus, Info-Panel, Sprünge zu Begegnungen.
- **M8.4** Orbiter Cassini und Juno.
- **M8.5** N-Body-Sim (`gm`, `heliocentricState`, `nbody.ts`).
- **M8.6** Sandbox-Modus und Spuren.
- **M8.7** Masse ändern, Info-Panel in der Sandbox.
- **M8.8** Besucherstern.

## Testgrenzen (Startwerte)

Reißt ein Wert eine Grenze: Messwert hier eintragen, Grenze bis 2× anheben; darüber hinaus Question-Card.

| Inkrement | Tests |
|---|---|
| M8.1 | Hermite exakt für kubische Polynome; Fixture (roh, ohne Anschluss): Kreuzflug < 2e-4 AU, Begegnung < 4e-3 · d; `null` vor Beginn und nach Ende; Anschluss stetig an jeder Grenze (< 1e-9 AU), Δ = 0 nach F; Voyager 1 am 2025-01-01 164–166 AU und 16,8–17,2 km/s; Voyager 2 größte Annäherung an Neptun 1989-08-25 ± 0,5 d bei 29 000–30 000 km; New Horizons an Pluto 2015-07-14 ± 0,5 d; jede Datei ≤ 400 KB. |
| M8.2 | Draw-Range-Index (vor Beginn 0, nach Ende alle, dazwischen monoton); lokale Spur nur bei Detailstufe, Fenster ±60 d; REAL: Marker = `toScene(spacecraftPosition)` (< 1e-9) und lokal = heliozentrisch (< 1e-6 Einheiten); Label-Rang der Raumsonde zwischen Zwergplanet und Mond. Screenshots: Übersicht 1981 (Voyager-Spuren), Fokus Neptun 1989-08-25 (lokale Spur zwischen Triton-Bahn und Planet). |
| M8.3 | Baum: Gruppe zu/offen, eine fokussierte Sonde öffnet die Gruppe; Suche „voy“ → Voyager 1 und 2 vor Asteroiden; `focusedSystemId` in und außerhalb einer Begegnung; Info: Lichtlaufzeit Voyager 1 2025 ≈ 22,8 ± 0,3 h, Begegnungszeile formatiert; Auswahl außerhalb der Abdeckung → nächstes Datum. |
| M8.4 | Cassini-Ankunft an Saturn 2004-07-01 ± 1 d, Juno an Jupiter 2016-07-05 ± 1 d; Fixture-Grenzen wie M8.1; jede Datei ≤ 400 KB, zusammen ≤ 1,2 MB; das lokale Fenster zeigt ≤ 130 d. |
| M8.5 | μ☉ = 2,9591220828e-4 ± 1e-12; `heliocentricState`: v gegen die zentrale Differenz von `heliocentricPosition` < 1 %; Zweikörper-Kreisbahn nach einem Umlauf < 1e-4 AU; reales System über 100 a: \|ΔE/E\| < 1e-5, Impuls < 1e-12, Drehimpuls < 1e-10 (relativ); n Schritte vorwärts und n zurück < 1e-9 AU; nach 10 a Richtung aller Planeten gegen Kepler < 1°; `advance` deckelt bei 400 Schritten. |
| M8.6 | Ringpuffer (Überlauf, Reihenfolge, Abstand P/256); Sandbox-Zustand (Eintritt, Austritt, Zurücksetzen, Datumssprung; Taste `N` ignoriert Formularfelder); Eintritt ohne Sprung (Szenenposition = Kepler < 1e-9). Screenshot nach 30 a mit Spuren; Frame-Zeit SwiftShader vorher/nachher im PR. |
| M8.7 | Massestufen begrenzt (kein Wert unter ×0 oder über ×1000), Geschwindigkeit des Körpers unverändert; Jupiter ×1000 → Abstand Sonne–Jupiter bleibt über 50 a beschränkt (Doppelstern); Info-Zeilen der Sandbox ohne a/e/i. |
| M8.8 | Startwerte des Besuchers; Gesamtimpuls bleibt nach dem Hinzufügen über die Integration erhalten; ein zweiter Klick ersetzt statt zu verdoppeln; „Zurücksetzen“ entfernt ihn; nach 60 a war sein Abstand zur Sonne < 40 AU (Durchgang). |

## Verworfen

- **VSOP87:** Kein sichtbarer Gewinn gegenüber den Kepler-Elementen (siehe Kernbefund). Gekürzte Reihen kosten ≈ 50–100 KB, und die Bahnellipsen
  passten im realen Maßstab nicht mehr zum Planeten. Ein Grund wäre erst ein Zeitraum weit außerhalb 1800–2050.
- **WebXR:** CSS2D-Labels und das Bloom-Postprocessing funktionieren in XR nicht (Neubau als Sprites), Picking bräuchte Controller, und in
  CI/Cloud ist es nicht testbar; es braucht ein Headset. Hohes Risiko bei 3–4 Inkrementen.
- **Asteroiden als Testteilchen in der Sandbox, Kollisionen:** YAGNI (User-Entscheidung für den kleineren Umfang).
- **Umsetzung (M8.8):** Der Besucher ist ein weiterer Körper des N-Body-Zustands (`VISITOR_ID`), kein Eintrag in `SANDBOX_IDS`: nicht wählbar, kein Info-Panel, keine Masse-Stufen. Die Kugel (Sonnentextur und -radius, Label) hängt außerhalb von `focusTargets`; die Farbe `#ffd27f` gilt für Spur und Basisfarbe, die Sonnentextur überdeckt sie auf der Kugel. Er erreicht den Abstand 30 AU nach ≈ 40 a, der kleinste Abstand zur Sonne liegt bei ≈ 12 AU (≈ 45 a; Probelauf 11,3 AU bei 40-d-Proben). Der Durchgang stört Neptun stark (154 AU nach 60 a im Probelauf): Das ist Physik des Szenarios, der feste Schritt 0,1 d löst enge Begegnungen nicht auf (Energieerhaltung nur bis zum Durchgang), bewusst nicht begrenzt (YAGNI). Datumssprung, „Zurücksetzen“ und Verlassen entfernen den Besucher.

## Nachtrag M8.9

1. **Ankunft (`arrivalJd`):** Jede Begegnung im Sonden-Index hat `arrivalJd`: bei Orbiter-Abschnitten (> 365 d, Cassini/Saturn, Juno/Jupiter) das erste lokale Minimum des Planetenabstands (= Einschuss-Periapsis, Hermite-verfeinert), bei Vorbeiflügen `closestJd`. `closestJd` bleibt die größte Annäherung des ganzen Abschnitts (bei Orbitern das Missionsende). Der Begegnungs-Button springt auf `arrivalJd − 2 d`. Berechnet aus den committeten Bahndaten (`scripts/arrival.mjs`, ohne Netz), bei einem Neuabruf in `fetch-spacecraft.mjs`.
2. **Spuren:** Der Vertex-Puffer ist der Cache der Szenenkoordinaten: ein neuer Punkt schreibt genau einen Vertex (plus den Live-Vertex dahinter, `addUpdateRange`), nichts wird pro Frame allokiert. Das Fenster der letzten ≤ 1024 Punkte wandert durch einen Puffer der Länge 2·1024 + 1; am Ende werden die jüngsten Punkte einmal nach vorn kopiert (alle 1024 Pushes). Alle Punkte werden nur bei Maßstab- oder Ankerwechsel aus dem AU-Ringpuffer neu abgebildet.

## Nachtrag M12.5

- **Sonde in der Planetenkugel (komprimiert, User-Entscheidung):** Läge der heliozentrische Marker in der vergrößerten Kugel eines Planeten oder Zwergplaneten (z. B. Cassini am 1998-04-26 00:00 UTC: 0,04 R von der Venusmitte, der Begegnungsabschnitt beginnt erst gegen 07:00), steht er außerhalb: Richtung vom Planeten exakt, Abstand nach dem Mondgesetz. Unabhängig von der Detailstufe; verdeckt der Planet die Sonde, wird er halbtransparent (ADR 0009). Die Spur bleibt heliozentrisch, der Marker sitzt dann neben ihr. Im realen Maßstab ändert sich nichts.
- **Deckel und Übergang:** Außerhalb eines Begegnungsabschnitts ist der Abstand bei Z_p (30 R bzw. größte Mond-Apoapsis) gedeckelt – ungedeckelt läge Cassini zwei Tage vor der Erde 20 Kugelradien entfernt in der Sonne. Ab halber heliozentrischer Tiefe (t = Abstand / R) gehen Abstand und Richtung mit (2t − 1)² in den heliozentrischen Ort am Rand über, der Marker springt beim Austritt also nicht.
