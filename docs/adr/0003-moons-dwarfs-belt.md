# ADR 0003: Monde, Zwergplaneten, Asteroidengürtel (M6)

**Status:** accepted (Plan 2026-12-08; M6.1–M6.6 erledigt)

## Kernbefund

- **Netz (Cloud-Session):** Erreichbar sind die Horizons-API (`ssd.jpl.nasa.gov/api/horizons.api`), `ssd.jpl.nasa.gov/dat/ELEMENTS.NUMBR`
  und Solar System Scope. Vom Proxy **gesperrt** sind `ssd-api.jpl.nasa.gov` (Mond-Mittelelemente, SBDB), MPC, Lowell, USGS, NASA und Wikimedia.
  Deshalb kommen alle Bahnelemente aus Horizons (Fit, siehe unten). Nur für Texturen (M6.6) wird ein Host freigegeben.
- **Komprimierter Maßstab:** `toScene` kann Monde nicht platzieren: Der Mond läge 0,41 Einheiten vom Erdmittelpunkt (Erdradius 0,33), Ganymed im Jupiter.
  Monde brauchen ein eigenes Gesetz relativ zum Elternkörper. Mit Saturnringen bis 2,41 R und Mondradien r^0,4 gibt es kein Gesetz,
  das zugleich die dichten inneren Saturnmonde trennt und den Erdmond (60 R) nahe bei der Erde hält (durchgerechnet): Entweder überlappen Monde
  mit Ringen und Nachbarn, oder die Systeme werden mehrere Einheiten groß. → Ringe werden mitkomprimiert (Entscheidung des Users).
- **Wiederverwendung:** `heliocentricPosition`/`orbitPoints` (`sim/kepler.ts`) rechnen für jedes Zentrum. Mondelemente nutzen deshalb denselben
  Typ `OrbitalElements` (AU, ekliptikal J2000, Raten pro Jahrhundert), relativ zum Elternkörper. Neue Kepler-Mathematik ist nicht nötig.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Körper | 5 IAU-Zwergplaneten + 31 Monde (Auswahl „erweitert“, Tabelle unten). Nicht dabei: Janus/Epimetheus (koorbital am Ringrand), Monde von Haumea und Makemake (Bahnen unsicher). |
| Datenquelle Bahnen | `scripts/fetch-elements.mjs`: oskulierende Horizons-Elemente (`EPHEM_TYPE=ELEMENTS`, `REF_PLANE=ECLIPTIC`, Zentrum `500@10` bzw. `500@<Elternkörper>`), 1900-01-01…2050-01-01, Schritt 10 d, Fit zu Mittelelementen mit linearen Raten (siehe unten). Ergebnis steht in `bodies.json`; die CI nutzt nur committete Daten und Fixtures. |
| Bezugssystem Monde | Relativ zum Elternkörper, ekliptikal J2000. Grenze: Die Neigung zur Laplace-Ebene erscheint als Fehler (Miranda 4,3°, sonst < 1,6°). |
| Baryzentren | `massRatio` am Mond (0,0123000371) und an Charon (0,1218): Elternkörper = Baryzentrum − Σ μ/(1+Σμ)·r_Mond, Mond = Elternkörper + r_Mond. Übrige Planeten: Systembaryzentrum ≈ Körper (Versatz < 1e-2 R), ignoriert. |
| Mondmaßstab | In Elternradien x = d/R_p: `d_Szene = R_p,Szene · x^p`, `r_Mond,Szene = R_p,Szene · (r_Mond/R_p)^q`, Richtung exakt. Ringe nach demselben Gesetz: `R_p,Szene · (ringKm/R_p)^p`. |
| Übersicht | Der Übersichts-Fit bleibt bei den 8 Planeten (mit Eris ginge der Radius von 44 auf 79 Einheiten). Der maximale Zoom (4 × Fit) reicht bis Eris. |
| Detailstufe | Label und Bahnlinie eines Mondes sind sichtbar ⟺ sein System ist fokussiert (Elternkörper oder einer seiner Monde) und Kameraabstand zum Elternkörper < max(3 · d_Mond,Szene, 10 · R_p,Szene). Die Fokus-Bedingung kam beim M6.3-Review dazu: komprimiert ragten Nereid und die Uranus-Monde bis zum Saturn. Mondkugeln werden immer gerendert, Zwergplaneten-Labels immer gezeigt. |
| Asteroidengürtel | 5000 echte Bahnen aus JPL `ELEMENTS.NUMBR`, `THREE.Points`, Zweikörper-Propagation auf der CPU. |
| Liste | Hierarchisch: Monde des aktiven Systems eingerückt unter dem Planeten, Gruppe „Zwergplaneten“ standardmäßig eingeklappt; Tasten `,` / `.` |
| Texturen | Erdmond: SSS `2k_moon.jpg`. Übrige: gemeinfreie USGS/NASA-Globalmosaike (Host `planetarymaps.usgs.gov`, Freigabe im M6.6-Lauf), sonst Grundfarbe. |

### Körper (Horizons-ID, mittlerer Radius km)

| Eltern | Körper |
|---|---|
| – (Zwergplaneten) | Ceres `1;` 469,7 · Pluto `9` (Systembaryzentrum; Körper 1188,3) · Eris `136199;` 1163 · Haumea `136108;` 780 (volumetrisch) · Makemake `136472;` 715 |
| Erde | Mond 301 1737,4 |
| Mars | Phobos 401 11,08 · Deimos 402 6,2 |
| Jupiter | Amalthea 505 83,5 · Io 501 1821,6 · Europa 502 1560,8 · Ganymed 503 2631,2 · Kallisto 504 2410,3 · Himalia 506 85 |
| Saturn | Mimas 601 198,2 · Enceladus 602 252,1 · Tethys 603 531,1 · Dione 604 561,4 · Rhea 605 763,8 · Titan 606 2574,7 · Hyperion 607 135 · Iapetus 608 734,5 · Phoebe 609 106,5 |
| Uranus | Puck 715 81 · Miranda 705 235,8 · Ariel 701 578,9 · Umbriel 702 584,7 · Titania 703 788,9 · Oberon 704 761,4 |
| Neptun | Proteus 808 210 · Triton 801 1353,4 · Nereid 802 170 |
| Pluto | Charon 901 606 · Nix 902 19 · Hydra 903 19 |
| Eris | Dysnomia 120136199 350 (Zentrum `500@20136199`; falls Horizons das nicht kann: Differenz der heliozentrischen Vektoren) |

### Fit der Mittelelemente (`fetch-elements.mjs`)

- a, e: Mittelwert, Rate 0. I: lineare Regression.
- Ω, ϖ = Ω + ω, L = Ω + ω + M: entrollt (unwrap), dann lineare Regression. Die L-Rate wird vorher mit dem mittleren oskulierenden N · 36525
  geschätzt, das Residuum entrollt (Schritt 10 d bleibt so auch bei Phobos weit unter 180°).
- Monde: gleicher Fit, Zentrum `500@<Elternkörper>`. Abweichungen (M6.2): Puck ab 1900-01-02, Dysnomia nur 2000–2030 (Horizons-Satellitenlösung, Zentrum = Baryzentrum 20136199),
  Nix/Hydra relativ zum Pluto-Baryzentrum (`500@9`; relativ zu Pluto wäre e ≈ 0,3 ein Artefakt), gezeichnet um den Pluto-Körper (≤ 2,4°).
- Resonanz-Term (User-Entscheidung M6.2): `OrbitalElements.libration` = `{amp, periodYears, phase}`, L += amp·sin(2π·Jahre/P + phase). Gefittet per Perioden-Scan nur für Mimas
  (Mimas–Tethys, 39,6°, 68,6 a; Restfehler 43,9° → 11,9°). Für Hyperion ohne Wirkung (0,15°), dort bleibt der Fehler (12,9°).
- Gültigkeit: 1900–2050. Davor wird extrapoliert (die UI zeigt ab 1800/2050 schon einen Hinweis).

### Startwerte

| Größe | komprimiert | real |
|---|---|---|
| `moonDistanceExponent` p | 0,5 | 1 |
| `moonRadiusExponent` q | 0,5 | 1 |

Bei p = q = 1 gilt `d_Szene = radiusFactor · d` und `r_Szene = sceneRadius(r)`, also exakt der reale Maßstab. `blendScale` blendet beide linear.
Folgen im komprimierten Maßstab: Saturnringe 1,13–1,55 R (bisher 1,28–2,41 R), Erdmond 2,58 Einheiten von der Erde, Kallisto 4,5 Einheiten vom Jupiter,
alle Monde ≥ 10 % außerhalb von Elternkörper bzw. Ring, keine Überlappung benachbarter Monde (geprüft mit Startwerten, statische Bahnradien).
Akzeptiert: Irreguläre Monde (Himalia 11, Phoebe 12, Nereid im Apozentrum 11 Einheiten) reichen bis in Nachbarbahnen. Ihre Labels und Bahnen sind in der Übersicht verborgen.

### Mondbahnlinien

- `line.position` = Position des Elternkörpers (jedes Frame), Vertices relativ dazu → float32 auch real unkritisch (Phoebe: Fehler ≈ 1 km).
- Segmente: kleinste Zweierpotenz mit realer Sagitta a(1+e)(π/N)²/2 < 0,1 r_Mond, begrenzt auf 256…4096 (Mond 256, Phoebe/Himalia 4096).
- Neubau einer sichtbaren Linie bei |jd − Linienepoche| > min(30 d, 1° / schnellste |Ω̇|, |ϖ̇|), bei Maßstabswechsel und Datumssprung.

### Gürtel

- `scripts/fetch-belt.mjs` liest `ELEMENTS.NUMBR` (bricht nach N Treffern ab), behält 2,06 < a < 3,28 AU, ohne (1) Ceres.
- `public/data/belt.json`: flache Arrays (a, e, I, Ω, ϖ, L zur gemeinsamen Epoche, n), dazu Nummer, Name und absolute Helligkeit H für M6.5b (Nachtrag 2026-12-10). Insgesamt ≈ 440 KB, per `fetch` nachgeladen. Ohne Datei läuft die App normal weiter.
- Propagation in ein wiederverwendetes Float32Array, nur wenn sich jd oder Maßstab ändern. Punktgröße (Nachtrag 2026-12-13, Wunsch des Users): Szenenradius des Asteroiden (Radius aus H wie in M6.5b, Radiusgesetz der Körper je Maßstab), perspektivisch, mindestens 1 px; `#8a8378`, Deckkraft 0,7, nicht pickbar.
  Quellenangabe „JPL SSD“ in der README.

### Liste & Tasten

- Planeten wie bisher. Ist ein System aktiv (Planet oder einer seiner Monde fokussiert), stehen seine Monde eingerückt darunter.
- Gruppe „Zwergplaneten“ ist eingeklappt und öffnet sich, wenn ein Zwergplanet oder sein Mond aktiv ist.
- `,` / `.` = vorheriger/nächster Mond des aktiven Systems (zyklisch; vom Planeten aus der erste). 1–8, S, 0, Esc bleiben.

### Suche (Nachtrag 2026-12-10, Wunsch des Users)

- Suchfeld über der Liste (Platzhalter „Suchen … /“). `/` fokussiert es, Esc leert es und verlässt es, Enter wählt den markierten Treffer, ↑/↓ wechseln den Treffer.
- Gesucht wird in `name` (deutsch) und `id` (englisch, z. B. „earth“ → Erde, „ganymede“ → Ganymed). Vergleich ohne Groß-/Kleinschreibung und ohne Diakritika (NFD). Präfix-Treffer stehen vor Teilstring-Treffern, innerhalb davon gilt die Reihenfolge von `bodies.json`. Höchstens 8 Treffer.
- Bei nicht leerer Eingabe ersetzt die Trefferliste den Baum. Monde erscheinen als „Name · Elternkörper“. Die Auswahl läuft über `select()`, ein Mond eines anderen Systems wechselt also das aktive System. Bei leerer Eingabe erscheint wieder der Baum.
- Nicht durchsucht werden die Gürtel-Asteroiden (M6.5): Sie sind keine einzeln wählbaren Körper.
- Solange das Feld den Fokus hat, sind die globalen Tasten (1–8, S, 0, `,` `.`, M) aus. Das nutzt das bestehende `isFormControl`.

### Asteroiden über die Suche (Nachtrag 2026-12-10, Wunsch des Users)

- Die Suche (M6.4b) findet ab M6.5b auch Gürtel-Asteroiden, und zwar nach Name und Nummer („Vesta“, „4“, „4 Vesta“). Sie stehen nach den Körpern aus `bodies.json`, die Obergrenze von 8 Treffern gilt gemeinsam. Angezeigt werden sie als „4 Vesta · Asteroid“. Asteroiden ohne Namen findet man nur über die Nummer.
- Bei der Auswahl entsteht genau ein Fokusobjekt, das beim nächsten Asteroiden wiederverwendet wird: Kugel, Label und Bahnlinie, behandelt wie ein Zwergplanet ohne Monde, Farbe wie der Gürtel. Position und Bahn kommen aus derselben Propagation wie die Punkte. Der Punkt bleibt bestehen.
- Der Radius wird aus H geschätzt: D = 1329 km / √p · 10^(−H/5) mit p = 0,15 (Vesta: H 3,3 → Durchmesser ≈ 750 km, Radius ≈ 375 km, statt real 525 km Durchmesser; die Schätzung ist durch die Albedo p = 0,15 statt 0,42 zu groß). Das Label trägt dafür „≈“, das Info-Panel (M7) soll „geschätzt“ zeigen.
- Ein Klick in der Szene wählt weiterhin keinen Asteroiden; die Punkte bleiben nicht pickbar. Ob das nötig ist, entscheidet M7.
- Ist `belt.json` noch nicht geladen, sucht die Suche nur in `bodies.json`. Die Treffer werden nachgereicht, sobald die Datei da ist.

### Orientierung, Farben, Texturen

- Bis M6.6 sind Monde ohne Textur (Ausnahme M6.3: Erdmond mit `2k_moon.jpg`, w0 = 0, also noch ohne feste Erdseite): Pol = Pol des Elternkörpers, Rotationsrate = mittlere Bewegung, w0 = 0 (unsichtbar ohne Textur).
- M6.6 (mit Texturen): synchrone Rotation, Nullmeridian zeigt entlang der mittleren Länge zum Elternkörper, Pol = Pol des Elternkörpers;
  Erdmond nach IAU (α 269,9949, δ 66,5392, W = 38,3213 + 13,17635815 d).
- Zwergplaneten: Ceres IAU (291,418 / 66,764; W = 170,650 + 952,1532 d), Pluto (132,993 / −6,163; W = 302,695 + 56,3625225 d),
  Eris/Haumea/Makemake mit Pol = ekliptischer Nordpol (270 / 66,5607), Raten 22,805 / 2206,7 / 378,4 °/d.
  Quellen der Perioden (M15.4): Eris 15,79 d, gebunden an Dysnomia (Szakáts et al. 2023, https://doi.org/10.1051/0004-6361/202245234);
  Haumea 3,915 h (Rabinowitz et al. 2006, https://arxiv.org/abs/astro-ph/0509401); Makemake 22,83 h, vorläufig (Hromakina et al. 2019, https://doi.org/10.1051/0004-6361/201935274).
- Ungebundene Monde (M15.5, Feld `spinSource` in `bodies.json`; die Fachpapiere sind über die Wikipedia-Seite zitiert, nicht selbst gelesen):
  Himalia 7,7819 h (Pilcher et al. 2012), Phoebe 9,27365 h (Gomes-Júnior et al. 2020; NASA: „every nine hours“), Nereid 11,594 h (Kiss et al. 2016).
  Phoebe rotiert rechtläufig (Wikipedia, dort nach Denk). Die Drehrichtung von Himalia und Nereid belegen diese Angaben nicht; angezeigt wird rechtläufig, Pol = Pol des Elternkörpers bleibt Darstellung.
  Nix und Hydra: `chaotic` (NASA 2015, Showalter & Hamilton). New Horizons maß beim Vorbeiflug Momentanperioden (Weaver et al. 2016: Nix 1,829 d, Hydra 0,4295 d laut Wikipedia), die wegen des Taumelns nicht als Sterntag gezeigt werden.
  Dysnomia bleibt `unknown`: „gebunden“ ist erwartet, die zitierte Arbeit (Szakáts et al. 2023) betrifft aber die Rotation von Eris.
- Grundfarben: Standard `#9a9a9a`; Io `#d9c26a`, Europa `#c9b9a0`, Titan `#d4a04c`, Enceladus `#f2f2f2`, Triton `#c8b8b0`,
  Pluto `#c9a888`, Makemake `#c98b62`, Eris/Haumea `#e6e6e6`, Phobos/Deimos `#6b5f55`. `texture` wird optional.
- USGS/NASA-Mosaike auf 2048×1024 JPG (q85) herunterskaliert, equirektangular, Länge 0° in der Bildmitte wie die übrigen Texturen,
  für Galileische Monde, Saturns mittelgroße Monde, Titan, Phobos, Deimos, die 5 großen Uranusmonde, Triton, Ceres, Pluto, Charon. Fehlt eine globale Karte: Grundfarbe.

### Ergebnis M6.6 (Nachtrag)

- Mosaike: `scripts/fetch-moon-textures.py` (Python/Pillow, ein Lauf, Ergebnis committet). `planetarymaps.usgs.gov` leitet auf `asc-pds-services.s3.us-west-2.amazonaws.com` um; beide Hosts waren freizugeben. Länge: auch bei `PositiveWest`-Labels ist das Bild nicht gespiegelt (Ostlänge = −Westlänge, x wächst nach Osten; geprüft an Callisto/Valhalla und Titan/Xanadu); linke Kante = ±CenterLongitude + UpperLeftCornerX/R.
- Rotation: `fitSynchronousRotation` (sim/rotation.ts) legt eine Ausgleichsgerade W = w0 + rate·d (1950–2050) durch den Nullmeridian, der auf einer Kreisbahn (e = 0, ohne Resonanz-Term) zum Elternkörper zeigt; gespeichert in `bodies.json` für 23 Monde (nicht: Erdmond (IAU), Himalia, Hyperion, Phoebe, Nereid, Nix, Hydra, Dysnomia).
- Testgrenze: ADR-Wert e·57° + 1° ist die halbe Mittelpunktsgleichung (2e rad = e·114,6°); nach der Grenzregel verdoppelt. Gemessen (Länge in der Äquatorebene des Elternpols, 2000 Zeitpunkte): Titan 3,30°, Iapetus 4,05°, Triton 2,50° (Grenze +1°, Bahnpräzession), Phobos 1,73°, übrige < 1,1°; Mimas 41,8° bei Grenze + Resonanz-Amplitude.
- Anzeige: `BodyData.synchronous` (24 Monde inkl. Erdmond) umgeht die Drehgeschwindigkeits-Deckelung (`displayedMeridianDeg`), sonst zeigt Phobos/Io bei hoher Zeitraffung nicht mehr zum Planeten (Review-Befund).
- Pol: Elternkörper-Pol statt Bahnebene. Iapetus (15° zum Saturnäquator) und Triton (retrograd, 23°) zeigen ihre Karte daher etwas schief zur Bahn; gemessen wird nur die Länge.
- Graustufen-Mosaike (alle außer Triton) erscheinen grau, nicht in der Körperfarbe (Io, Titan); Tönung wäre ein eigenes Inkrement.

## Inkremente

- **M6.1** Zwergplaneten: Fit-Skript, `type: 'dwarf'`, Übersichts-Fit nur über Planeten, Auswahl über Label/Klick.
- **M6.2** Mondbahnen (Sim + Daten): `parent`, `massRatio`, `sim/system.ts` `heliocentricPositions(bodies, jd)`. Noch nicht gerendert (main.ts filtert `parent`).
- **M6.3** Monde in der Szene: Mondmaßstab p/q und Ringe, Mondbahnlinien, Detailstufe, Erdmond-Textur.
- **M6.4** Liste mit Hierarchie und Tasten `,` `.`.
- **M6.4b** Suchfeld über der Liste (Nachtrag).
- **M6.5** Asteroidengürtel.
- **M6.5b** Asteroiden über die Suche wählbar (Nachtrag).
- **M6.6** Mond-Texturen (USGS/NASA) + synchrone Rotation; braucht Netzfreigabe für `planetarymaps.usgs.gov`.

## Testgrenzen (Startwerte)

Reißt ein Körper eine Grenze: Messwert hier eintragen, Grenze für diesen Körper bis 2× anheben; darüber hinaus Question-Card.

| Inkrement | Tests |
|---|---|
| M6.1 | Horizons-Fixture der Zwergplaneten (5 JDs): Richtung < 1°, Abstand < 1 % für 1950–2050; 1850 < 3°. Daten vollständig. Übersichtsradius unverändert (Neptun-Aphel). |
| M6.2 | (Grenzen: Ausnahmen Mimas 15°, Hyperion 15°; sonst Grenzen eingehalten) Planetozentrische Fixture (`CENTER 500@<Eltern>`) 1950/2000/2025/2050: Richtung < 5°, Abstand < 5 % (Mond < 3°). Erde/Pluto-Körper gegen Horizons `399`/`999` nicht schlechter als die bisherige Erdgrenze. Jeder `parent` existiert und hat selbst keinen; `massRatio` nur bei Mond/Charon. |
| M6.3 | REAL: Mondabstand = radiusFactor·d und Mondradius = sceneRadius(r) exakt; Ringe REAL unverändert; blendScale-Endpunkte exakt inkl. neuer Felder. COMPRESSED: Periapsis − r_Mond ≥ 1,1 × max(R_p, äußerer Ring); 2000 Zeitpunkte über 20 Jahre ohne Überlappung innerhalb eines Systems. Detailstufe (Mars-Fokus zeigt Phobos, Übersicht verbirgt alle) in beiden Maßstäben; Segmentregel (Mond 256, Phoebe 4096); Neubauregel. |
| M6.4 | Sichtbare Einträge für Übersicht / Planet / Mond / Zwergplanet aktiv; `,` `.` zyklisch; Tasten in Formularfeldern ignoriert. |
| M6.4b | `searchBodies(query, bodies)`: „ti“ → Titan vor Titania (Präfix, Datenreihenfolge); „earth“ → Erde, „moon“ → Mond (id); Groß-/Kleinschreibung und Diakritika egal; leer/Leerzeichen → keine Treffer; höchstens 8; keine Gürtel-Einträge. Tastatur: ↑/↓ zyklisch, Enter wählt, Esc leert; globale Tasten bei fokussiertem Feld ignoriert. |
| M6.5 | Propagation = `heliocentricPosition` für 10 Datensätze (< 1e-9 AU); N = 5000, a im Bereich, e < 1, ohne Ceres; Kirkwood-Lücke 3:1 (2,49–2,51 AU < 30 % der Nachbarintervalle 2,45–2,47 und 2,53–2,55). |
| M6.5b | Suche: „vesta“ und „4“ finden 4 Vesta, Körper aus `bodies.json` stehen vor Asteroiden, höchstens 8 Treffer gesamt, ohne `belt.json` keine Asteroiden-Treffer. Radius aus H: H 3,3, p 0,15 → Durchmesser 700–800 km (Radius 350–400 km). Das Fokusobjekt wird wiederverwendet (keine zweite Kugel, keine zweite Linie); seine Position stimmt mit `heliocentricPosition` überein (< 1e-9 AU). |
| M6.6 | Synchroner Nullmeridian zeigt über einen Umlauf auf ±(e·57° + 1°) zum Elternkörper; jede `texture` existiert, 2048×1024. |

## Konsequenzen

- Im komprimierten Maßstab sind Saturns Ringe schmaler als bisher; real bleibt alles exakt.
- Fast alle neuen Körper sind klein und in der Übersicht nur Punkte; Lesbarkeit kommt über die Detailstufe und die hierarchische Liste.
- Look (Mondsysteme, Gürtel) entscheidet der User beim Merge (`auto + card`); Texturen brauchen eine Netzfreigabe (`card`).
