# ADR 0007: Teilen-Link, Ladezeit, Kometen, Mondtheorie und Ereignisse (M10)

**Status:** accepted (Plan 2026-12-19)

## Kernbefund

Alle Messungen stammen aus der Plan-Session (Build `vite build`, Stand `main` nach M9.4).

- **Bundle:** Ein Chunk mit 680,6 KB, gzip 178,7 KB. Der App-Code ohne Three.js hat ≈ 105 KB min bzw. 46 KB gzip.
  Die Bereiche, die die Roadmap abspalten wollte, sind klein: Sandbox (`ui/sandbox`, `sim/nbody`, `scene/trails`), Sonden (`scene/spacecraft`,
  `sim/spacecraft`), Exosysteme (`exoplanets.json`, `sim/exoplanet`, `ghostOrbits`, `exoColors`, `habitableZone`) und Gürtel (`scene/belt`,
  `sim/belt`, `asteroidFocus`) haben zusammen ≈ 33 KB min bzw. **≈ 15 KB gzip**.
- **Start-Bytes ≈ 5 MB:** JS 179 KB gzip, Start-Texturen 4,41 MB (Sonne, acht Planeten, Saturnring, Sternhimmel; JPG lässt sich nicht weiter
  komprimieren), `belt.json` 192 KB gzip, Sonden 229 KB gzip (davon Cassini 131 KB und Juno 80 KB).
  Code-Splitting spart damit ≈ 0,3 % der Start-Bytes. **WebP** (Qualität 82, gleiche Auflösung, Pillow) spart **72 %** der Start-Texturen:
  4,41 → 1,22 MB (Merkur auf 48 %, Sonne auf 27 %, Neptun auf 7 % der JPG-Größe).
- **Mond-Fit (ADR 0003) und Finsternisse:** Bei 22 bekannten Finsternissen (1961–2026) liegt der geozentrische Minimalabstand Sonne–Mond
  bzw. Mond–Gegensonne bei ≤ 1,02°, der Zeitpunkt weicht um ± 3,1 h ab. Ein Scan 2015–2029 (Syzygien mit Abstand < 1,6°) findet alle
  34 Sonnen- und 35 Mondfinsternisse (inkl. Halbschatten), mit einer Fehlmeldung (2022-05-30, 1,54°). Den Typ kann das Fit aber **nicht** trennen: Totale und partielle
  Sonnenfinsternisse überlappen bei 1,01–1,04°, totale und partielle Mondfinsternisse bei 0,44–0,57°. Grund: Dem Fit fehlen die Störterme
  (Evektion 1,27°, jährliche Gleichung 0,19° usw.). Deshalb bekommt der Erdmond eine Mondtheorie (User-Entscheidung).
- **Oppositionen** (Mars 2003/2018/2020/2022/2025, Jupiter 2023/2024, Saturn 2023) trifft das Kepler-Modell auf ± 2 h.
  **Konjunktionen** (geringster Winkelabstand): Jupiter–Saturn 2020-12-21 0,100°, Venus–Jupiter 2023-03-02 0,49°, Mars–Jupiter 2024-08-14 0,31°,
  Venus–Jupiter 2025-08-12 0,86°. Der Zeitpunkt liegt dabei auf ± 0,5 d.
- **Kometen ohne Umbau:** `solveKepler` startet für e ≥ 0,8 bei E = π und konvergiert damit bis e = 0,9992 (NEOWISE). `orbitPoints` verteilt
  die Punkte gleichmäßig in E. Bei Hale-Bopp liegt die Sagitta am Perihel bei 4096 Segmenten bei ≈ 5e-5 AU. `overviewRadius` zählt nur
  `type === 'planet'`, ein Komet mit Aphel bei 370 AU bläht die Übersicht also nicht auf. `SANDBOX_IDS` umfasst nur Körper mit `gm`, damit fehlen
  Kometen automatisch in der Sandbox.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Teilen | Zustand in der URL, live per `history.replaceState` (User-Entscheidung). Reload und Link stellen die Ansicht wieder her. Dazu der Button „Link kopieren“. |
| Sandbox im Link | Nur der Modus. Sie startet am Linkdatum neu aus den Kepler-Bahnen, Masse-Faktoren und Besucherstern fehlen im Link (User-Entscheidung). |
| Ladezeit | Messskript, Texturen als WebP und Three.js als eigener Vendor-Chunk. **Kein Code-Splitting** (User-Entscheidung; gemessen ≈ 15 KB gzip). |
| Kometen | Je Komet eine feste oskulierende Ellipse zum Perihel einer Referenz-Erscheinung (Horizons), sechs Kometen, ein gerader Schweif von der Sonne weg (seit M10.8 zwei, siehe unten). |
| Erdmond | Mondtheorie nach Meeus Kap. 47 (ELP-2000/82 gekürzt) statt Fit-Ellipse (User-Entscheidung). Die Bahnlinie bleibt die Mittelellipse. |
| Ereignisse | Berechnet aus dem Modell: Finsternisse mit Typ, Oppositionen, Konjunktionen. Liste im Zeitpanel mit „Springe zu“. Die Genauigkeitsgrenzen stehen im UI. |
| Test-Orakel Ereignisse | npm-devDependency `astronomy-engine` (MIT), offline. Keine Host-Freigabe für den NASA-Katalog nötig. |

## Reihenfolge

M10.1 Teilen → M10.2 Ladezeit → M10.3 Kometen-Daten → M10.4 Kometen-Szene → M10.5 Mondtheorie → M10.6 Ereignis-Sim → M10.7 Ereignis-Liste.

Die billigen, unabhängigen Inkremente kommen zuerst. Echte Abhängigkeiten gibt es nur zwei: M10.6 braucht M10.5 (Typ der Finsternis) und M10.7 braucht
M10.6. M10.1 legt die Fokus-Wiederherstellung fest, auch für nachgeladene Asteroiden und Sonden. Kometen-Links (M10.4) und Sprünge aus der
Ereignisliste (M10.7) nutzen dasselbe `select()`. M10.5 könnte vor die Kometen, bleibt aber hinten, weil es die sichtbare Mondposition ändert und
für sich geprüft werden soll.

## Regeln & Startwerte

### Teilen-Link (M10.1)
- Neu `src/ui/shareState.ts`, rein: `parseShareState(search, ctx) → ShareState` und `shareSearch(state, search) → string`. `ctx` enthält die gültigen
  Körper-IDs, die Sandbox-IDs und das System. Defaults entfallen in der URL, übrige Parameter (z. B. `quality`) bleiben.

  | Parameter | Werte | Default |
  |---|---|---|
  | `system` | vorhanden (ADR 0006) | Sonnensystem |
  | `focus` | Körper-ID, `asteroid:<n>`, Sonden-ID | Übersicht |
  | `t` | ISO-UTC auf Sekunden, z. B. `2017-08-21T18:26:00Z`; gültig 0001–9999 | jetzt |
  | `speed` | `realtime`, `hour`, `day`, `week`, `month`, `year` (= Presets in `timeControls.ts`) | Systemstart (Sonnensystem `week`) |
  | `dir` | `-1` | vorwärts |
  | `paused` | `1` | läuft |
  | `scale` | `real` | komprimiert |
  | `sandbox` | `1` (nur Sonnensystem) | aus |
  | `hide` | Komma-Liste ausgeblendeter Gruppen, z. B. `belt,comets` (ab M13.1, ADR 0010) | nichts ausgeblendet |

- Ein ungültiger Wert wird einzeln ignoriert und fällt auf den Default zurück. Ein Fokus, der im Modus nicht wählbar ist (Mond in der Sandbox),
  zählt als ungültig.
- **Live:** Diskrete Änderungen schreiben sofort per `replaceState`: Fokus, Speed, Richtung, Pause, Maßstabsziel, Sandbox und Datumssprung.
  `t` wird höchstens alle 2 s geschrieben. Bei gleicher Query wird nicht geschrieben.
- **Laden:** Uhr, Speed, Richtung und Pause werden vor dem ersten Frame gesetzt. `scale=real` setzt `progress = target = 1` und ruft `applyScale()`
  ohne Animation auf. `sandbox=1` führt `setSandbox(true)` beim Linkdatum aus. Der Fokus läuft über `select(id)` (Flug aus der Übersicht).
  `asteroid:` und Sonden-IDs bleiben *pending*, bis Gürtel bzw. Sonden geladen sind. Wählt der Nutzer vorher etwas anderes, wird der Wert verworfen.
- **Button „Link kopieren“** im Zeitpanel: `navigator.clipboard.writeText(location.href)`, danach 1,5 s „Kopiert ✓“. Ohne Clipboard-API
  `window.prompt('Link kopieren', url)`.

### Ladezeit (M10.2)
- **Messung** `scripts/measure-start.mjs`: Playwright gegen `vite preview` mit den SwiftShader-Flags aus CLAUDE.md, 1280×720, Cache aus.
  Gemessen werden die übertragenen Bytes je Kategorie (js/css, Texturen, Daten) bis zur Netz-Ruhe, die Zeit bis zum ersten Frame
  (`performance.mark('first-frame')` im ersten Animation-Callback von `main.ts`) und die Zeit bis zur Netz-Ruhe. Ausgegeben wird der Median aus
  3 Läufen. Vorher- und Nachher-Werte kommen in PR und Roadmap.
- **WebP:** `scripts/convert-textures.py` (Pillow) wandelt alle `public/textures/*.jpg` in WebP um, mit Qualität 82, `method=6` und gleicher Auflösung.
  Das gilt auch für die USGS-Monde und den Sternhimmel. Die JPGs entfallen. Die Verweise in `bodies.json` und `main.ts` (Sternhimmel) zeigen auf
  `.webp`, das Ring-PNG bleibt. ATTRIBUTION vermerkt die Umwandlung. Erwartung: Start-Texturen 4,41 → ≈ 1,2 MB.
- **Vendor-Chunk:** Three.js (`node_modules/three`) kommt in einen eigenen Chunk, über die Rolldown-Option in `vite.config.ts`
  (Vite 8: `build.rolldownOptions.output`; der Lauf prüft den Optionsnamen). Der Kommentar „Code-Splitting lohnt sich erst …“ wird angepasst.
  Ziel: Nach einem App-Deploy lädt ein Wiederholungsbesuch nur den App-Chunk (≈ 46 KB gzip statt 179 KB).
- **Look:** Vorher/Nachher-Screenshots von Erde, Merkur und Sonne aus der Nähe gehen an eine Look-Card beim Merge. Wirkt q 82 zu weich, steigt die
  Qualität auf 90 (nur Konvertierung neu, kein Code).

### Kometen: Daten und Sim (M10.3)
- **Quelle:** Horizons API (`ssd.jpl.nasa.gov`, freigegeben) mit `EPHEM_TYPE=ELEMENTS`, `CENTER='500@10'`, `REF_PLANE=ECLIPTIC`, `REF_SYSTEM=J2000`.
  Abgefragt werden die oskulierenden Elemente zum Perihel-Zeitpunkt Tp der Referenz-Erscheinung: `COMMAND='DES=<Bez.>;CAP'` bzw. mit
  Erscheinungs-Record. Das Skript `scripts/fetch-comets.mjs` schreibt `src/data/comets.json` und die Vektor-Fixture.
- **Kometen** (Referenz-Perihel, Kernradius in km, `tailAu1` = Schweiflänge bei 1 AU):

  | id | Name | Horizons | Referenz-Perihel | Kern km | tailAu1 |
  |---|---|---|---|---|---|
  | `halley` | 1P/Halley | `1P` | 1986-02-09 | 5,5 | 0,10 |
  | `encke` | 2P/Encke | `2P` | 2023-10-22 | 2,4 | 0,02 |
  | `67p` | 67P/Tschurjumow-Gerassimenko | `67P` | 2015-08-13 | 2,0 | 0,005 |
  | `swift-tuttle` | 109P/Swift-Tuttle | `109P` | 1992-12-12 | 13 | 0,10 |
  | `hale-bopp` | C/1995 O1 (Hale-Bopp) | `C/1995 O1` | 1997-04-01 | 30 | 0,50 |
  | `neowise` | C/2020 F3 (NEOWISE) | `C/2020 F3` | 2020-07-03 | 2,5 | 0,15 |

  Nur e < 1 ist zulässig. Ein hyperbolischer Komet (z. B. C/2023 A3) wird vom Skript mit Warnung verworfen.
- **Schema `comets.json`:** `{ id, name, designation, q, e, i, node, peri, tpJd, epochJd, radiusKm, tailAu1, source }` (Winkel in Grad, q in AU).
- **Umrechnung** (rein, `src/sim/comet.ts` `cometOrbit`): a = q/(1−e), ϖ = Ω + ω, n = 0,9856076686 / a^1,5 °/d,
  `L = [ϖ + n·(2451545,0 − Tp), n·36525]`, `longPeri = [ϖ, 0]`, `longNode = [Ω, 0]`, `I = [i, 0]`, `a = [a, 0]`, `e = [e, 0]`. Die Rechnung bleibt
  in double genau (wie Exoplaneten, ADR 0006).
- **Schweif** (rein): `tailLengthAu(r) = tailAu1 / max(r, 0,3)²`, Deckkraftfaktor `tailFade(r) = 1 − smoothstep(3, 5, r)`; ab 5 AU kein Schweif.
  Hale-Bopp am Perihel (q 0,91 AU): 0,60 AU; Halley (q 0,59 AU): 0,29 AU.
- `bodies.ts` exportiert `comets` als eigenes Array (`CometData`). In M10.3 sind sie noch nicht in der Szene, `BodyType` bleibt unverändert
  (sonst müssten Label-Rang und Info-Panel schon in M10.3 mitziehen).

### Kometen in der Szene (M10.4)
- `BodyType` bekommt `'comet'`. `cometToBody(c) → BodyData` setzt: Radius = Kern, Farbe `#cfd8e0`, keine Textur, Pol = Ekliptik-Nordpol
  (270°, 66,5607°), Rotation `{ w0: 0, rate: 0 }`, `comet: { tpJd, tailAu1, designation }`. `main.ts` hängt die Kometen nur im Sonnensystem an die
  Körperliste an. Bahnlinie, Label, Picking, Suche und Teilen-Link funktionieren damit ohne Sonderweg.
- **Schweif** `src/scene/cometTail.ts`: seit M10.8 ersetzt, siehe Abschnitt „Schweif (M10.8)“. In der Sandbox ist er aus. Update nur für Kometen mit r < 5 AU.
- **Label-Rang:** planet 1, star 2, dwarf 3, **comet 4**, spacecraft 5, moon 6, asteroid 7.
- **Liste:** Gruppe „Kometen“ nach den Zwergplaneten, eingeklappt. Bei Fokus auf einen Kometen öffnet sie sich (wie „Zwergplaneten“).
- **Info-Panel:** Typ „Komet“, „Kern ≈ 5,5 km“, Entfernung Sonne/Erde, Umlaufzeit, a/e/i, „Letztes Perihel“ / „Nächstes Perihel“
  (Tp + k·P), „Schweif ≈ 0,29 AU“ bzw. „kein Schweif“ ab 5 AU, „Bahn: Elemente zum Perihel 1986 (genähert)“. Kein Sterntag.

### Mondtheorie für den Erdmond (M10.5)
- Neu `src/sim/moon.ts` (rein) `moonGeocentric(jd) → Vec3` (AU, ekliptikal J2000) nach Meeus, *Astronomical Algorithms* Kap. 47
  (ELP-2000/82 gekürzt). Es nutzt je 60 periodische Terme in Länge und Entfernung (Tabelle 47.A) und 60 in Breite (47.B), die Argumente D, M, M′, F
  mit E-Korrektur für M-Terme sowie die Zusatzterme A1, A2, A3. Ergebnis sind λ, β und Δ zum mittleren Äquinoktium des Datums.
- **Rahmen:** Umrechnung auf die Ekliptik J2000 mit strenger Ekliptik-Präzession (Meeus Gl. 21.5/21.6 mit η, Π, p). Zeit TT ≈ UT, wie im
  übrigen Modell (ΔT ≈ 70 s; der Mond läuft 0,5″/s, der Fehler liegt also bei ≈ 35″ und bleibt unter der Typgrenze der Finsternisse).
- **Koeffizienten:** übernommen aus dem npm-Paket `astronomia` (MIT; Quelle und Lizenz in ATTRIBUTION). Zur Laufzeit gibt es keine Abhängigkeit,
  der Lauf kopiert die Tabelle als Konstante (≈ 3 KB).
- **Einbindung:** `BodyData.lunarTheory?: true` am Erdmond in `bodies.json`. `heliocentricPositions` nimmt für solche Monde `moonGeocentric(jd)`
  als Vektor relativ zum Elternkörper statt der Fit-Ellipse. Das gilt auch für die Baryzentrum-Korrektur der Erde (`massRatio`). Die Erde selbst
  bleibt das JPL-Baryzentrum minus Mondversatz.
- **Bahnlinie:** Sie bleibt die gefittete Mittelellipse (`orbitPoints` der Fit-Elemente). Der Mond weicht davon um bis zu ≈ 1,6° ab, das sind im
  komprimierten Maßstab ≈ 0,07 Einheiten bei 2,58 Einheiten Abstand. Das Look-Urteil fällt beim Merge, der README-Abschnitt Genauigkeit nennt es.
- Erwartung (Meeus): λ ≈ 10″, β ≈ 4″, Δ wenige km.

### Ereignisse: Sim (M10.6)
- Neu `src/sim/events.ts` (rein) `findEvents(bodies, fromJd, toJd) → SkyEvent[]` mit
  `SkyEvent = { kind: 'solar-eclipse' | 'lunar-eclipse' | 'opposition' | 'conjunction', type?: EclipseType, jd, bodies: string[], sepDeg }`,
  sortiert nach jd.
- **Geozentrisch:** Erde aus `heliocentricPositions` (mit Baryzentrum-Korrektur), Mond aus M10.5, Planeten aus `heliocentricPosition`. Ohne Lichtlaufzeit.
- **Finsternisse:** Syzygien über die Elongation des Mondes (0° bzw. 180°) mit Schritt 0,5 d. Am Minimum des Abstands (Sonne–Mond bzw.
  Mond–Gegensonne) wird per golden section auf 1 min verfeinert. Radien: R☉ 696 000 km, R☾ 1737,4 km, R⊕ 6378,1 km, die Erde als Kugel.
  - **Sonne:** Δ = Abstand der Erdmitte von der Achse Sonne–Mond. Partiell, wenn Δ < R⊕ + Halbschattenradius am Erdort. Zentral, wenn Δ < R⊕.
    Zentral und Kernschattenkegel reicht bis zur Erdoberfläche (Scheitel jenseits von Δ_Oberfläche auf der Achse): total, sonst ringförmig.
    Hybrid zählt nach dem Wert im Maximum. Typen: `total`, `annular`, `partial`.
  - **Mond:** Erdschatten am Mondabstand nach Kegelgeometrie mit +2 % Atmosphärenvergrößerung des Kernschattens (Halbschatten +1 %, gegen das Orakel kalibriert: 2 % liefert 3 zusätzliche Halbschattenfinsternisse). d = Abstand Mondmitte–Schattenachse.
    Total, wenn d + R☾ < r_Kern. Partiell, wenn d − R☾ < r_Kern. Halbschatten, wenn d − R☾ < r_Halb. Typen: `total`, `partial`, `penumbral`.
- **Oppositionen:** Mars, Jupiter, Saturn, Uranus, Neptun. Ekliptikale Längendifferenz Planet − Sonne = 180° (Vorzeichenwechsel, Schritt 1 d,
  Bisektion auf 1 min).
- **Konjunktionen:** Merkur, Venus, Mars, Jupiter und Saturn paarweise. Lokales Minimum des geozentrischen Winkelabstands < 1,0°, beide Elongationen
  von der Sonne ≥ 10° (sonst unsichtbar). Schritt 0,5 d, golden section auf 1 min.
- **Bereich:** 1800–2050 (Kepler-Elemente). Außerhalb liefert `findEvents` eine leere Liste.
- **Laufzeit:** Ein Fenster von 2 a dauert < 200 ms (Node).
- **Genauigkeitsgrenzen** (Text im UI und README): Finsternis-Zeitpunkt ± 5 min (gemessen gegen das Orakel 1950–2050: max. 2,9 min), Opposition ± 0,2 d (gemessen max. 0,16 d), Konjunktion ± 0,5 d. Kein Sichtbarkeitsgebiet, keine Lichtlaufzeit, Erde als Kugel, Planeten nur 1800–2050.
- **Orakel:** `astronomy-engine` (npm, MIT) als devDependency, nur in Tests (`SearchLunarEclipse`/`NextLunarEclipse`, `SearchGlobalSolarEclipse`/
  `NextGlobalSolarEclipse`, `SearchRelativeLongitude`). Lässt es sich nicht installieren, dient die Liste unten (Fallback 2015–2029) als Fixture.
  Das steht dann im PR.

### Ereignis-Liste (M10.7)
- Neu `src/ui/eventList.ts`: rein `eventRows(events, now, n = 8)` und `jumpFor(event)`, dazu `createEventList(root, getBodies, onJump)`. Die Liste hängt sich selbst ans Zeitpanel, `timeControls.ts` bleibt unverändert.
  Suchfenster [jd − 1 a, jd + 2 a] wird gecacht, die Zeilen werden je Frame daraus gefiltert; neu gesucht wird bei Sprung, Verlassen des Fensters oder < 1 a Vorlauf.
- Der Button „Ereignisse“ im Zeitpanel klappt die Liste auf. Sie zeigt die nächsten 8 Ereignisse ab `clock.jd` aus einem Fenster von 2 a.
  Neu berechnet wird bei einem Datumssprung oder wenn `clock.jd` das letzte Listenereignis überholt (auch rückwärts: Fenster ab `clock.jd`).
- **Zeile:** Symbol + Text + Datum UTC, z. B. „☀ Totale Sonnenfinsternis · 21.08.2017 18:26“, „☾ Halbschatten-Mondfinsternis · …“,
  „♂ Mars in Opposition · …“, „♃♄ Jupiter–Saturn 0,1° · …“. Die Fußzeile nennt die Genauigkeitsgrenzen.
  In Sandbox und Exosystem ist der Button aus. Außerhalb 1800–2050 zeigt die Liste „Außerhalb des Modellbereichs (1800–2050)“.
- **„Springe zu“** (wie der Begegnungs-Button, ADR 0005): Richtung vorwärts, Pause aus.

  | Art | jd | Geschwindigkeit | Fokus |
  |---|---|---|---|
  | Finsternis | Ereignis − 6 h | „1 Stunde/s“ | Erde |
  | Opposition | Ereignis − 3 d | „1 Tag/s“ | Planet |
  | Konjunktion | Ereignis − 3 d | „1 Tag/s“ | Erde |

### Schweif (M10.8)
Ersetzt den geraden Kegel aus M10.4 (Wunsch: „sonst bringt das nichts“). Alle Gesetze stehen rein in `src/sim/comet.ts`.

- **Ionenschweif:** gerade von der Sonne weg, Länge `tailLengthAu`, schmal, `#8fb8ff`.
- **Staubschweif:** Achse `dustTailCurve` = û·s − v̂·κ·s², s ∈ [0, 0,75·L], v̂ = Bewegungsanteil senkrecht zu û, κ = min(β / max(r, 0,3); 0,5 / L_Staub), β = 0,8 (Deckel: Rückstand am Ende ≤ halbe Länge),
  Fächer wird mit der Länge breiter, `#fff1d0`. Näherung der Syndynen: β ist hier ein Krümmungsparameter (β = 0 → gerade), **nicht** das
  Verhältnis Strahlungsdruck/Gravitation. Echte Syndynen wachsen bei kleinem Alter mit s^1,5.
- **Helligkeit:** `tailProfile(t)` fällt exponentiell (k = 3) von 1 auf 0.
- **Koma:** Billboard, Radius 0,07 · L (stark überhöht), mindestens 4 Kernradien, leicht vor den Kern geschoben.
- **Geometrie:** Beide Achsen gehen über `toScene(p + Versatz) − toScene(p)` in die Szene (wie M10.4; komprimiert wirkt die Krümmung dadurch
  stärker als real, passend zur gezeichneten Bahn). Bänder werden im Vertex-Shader quer zur Blickrichtung aufgespannt. Fast längs gesehen
  werden sie ausgeblendet (sonst klappen sie zu Fächern um). Strähnen aus Wertrauschen im Fragment-Shader, bei angehaltener Uhr eingefroren.
- **Budget:** Bänder und Koma liegen in **einem** Mesh je Komet (1 Draw-Call, 162 Dreiecke), additiv, ohne Tiefenschreiben, nicht wählbar,
  mit Bounding Sphere für das Frustum-Culling.

## Inkremente

| id | Konzept | Dateien | Plan |
|---|---|---|---|
| M10.1 | Zustand ↔ URL, live, Link kopieren | `ui/shareState.ts` + Test (neu), `ui/timeControls.ts`, `main.ts`, `style.css`, README | auto |
| M10.2 | WebP, Vendor-Chunk, Messung | `scripts/measure-start.mjs`, `scripts/convert-textures.py` (neu), `public/textures/*`, `bodies.json`, `bodies.test.ts`, `main.ts`, `vite.config.ts`, ATTRIBUTION/README | auto + card |
| M10.3 | Komet = oskulierende Ellipse, Schweifgesetz | `scripts/fetch-comets.mjs`, `data/comets.json`, `__fixtures__/horizons-comets.json`, `sim/comet.ts` + Test (neu), `data/bodies.ts`, `sim/kepler.test.ts`, ATTRIBUTION | auto |
| M10.4 | Kometen als Körper, Schweif-Kegel | `data/bodies.ts`, `scene/cometTail.ts` + Test (neu), `scene/labelLayout.ts` + Test, `ui/bodyTree.ts` + Test, `ui/infoPanel.ts` + Test, `main.ts`, README | auto + card |
| M10.5 | Mondtheorie Meeus 47 | `sim/moon.ts` + Test (neu), `sim/system.ts` + Test, `data/bodies.json`, `data/bodies.ts`, ATTRIBUTION, README | auto |
| M10.6 | Ereignissuche mit Finsternistyp | `sim/events.ts` + Test (neu), `package.json` + Lockfile | auto |
| M10.7 | Ereignisliste mit „Springe zu“ | `ui/eventList.ts` + Test (neu), `ui/timeControls.ts`, `main.ts`, `style.css`, README | auto + card |

## Testgrenzen (Startwerte)

| Inkrement | Test | Grenze |
|---|---|---|
| M10.1 | Roundtrip `parseShareState(shareSearch(s))` = s für alle Parameter | exakt |
| M10.1 | Defaults → leere Query; `quality=low` bleibt erhalten; `system` bleibt | – |
| M10.1 | ungültig (`t=abc`, `t=99999-01-01`, `speed=fast`, `focus=xyz`, `dir=2`) → Default je Parameter | – |
| M10.1 | Speed-Schlüssel ↔ Presets (6 Stück, je Richtung) | – |
| M10.1 | `sandbox=1&focus=moon` → Fokus verworfen; `sandbox=1` im Exosystem → ignoriert | – |
| M10.2 | jede `texture` in `bodies.json` existiert in `public/textures/` und endet auf `.webp` (Ring `.png`) | – |
| M10.2 | Start-Texturen (Messskript) | < 1,6 MB |
| M10.2 | zwei Builds mit geänderter App-Datei → gleicher Hash des three-Chunks | – |
| M10.3 | Horizons-Vektoren je Komet bei Tp, Tp ± 30 d, Tp ± 1 a, Tp ± 5 a: Richtung | < 1° |
| M10.3 | dto.: Abstand | < 2 % |
| M10.3 | Perihel: r(Tp) = q | rel. < 1e-9 |
| M10.3 | `solveKepler` bei e = 0,995 und 0,9992, M ∈ [−π, π) (1000 Werte): \|E − e sin E − M\| | < 1e-12 |
| M10.3 | `tailLengthAu` Hale-Bopp bei q 0,60 AU; `tailFade` 1 bis 3 AU, 0 ab 5 AU | ± 0,01 AU |
| M10.3 | Daten: e < 1, q > 0, `tpJd` endlich, ids eindeutig und ohne Kollision mit `bodies` | – |
| M10.4 | Schweifachse parallel zu p (Winkel) | < 1e-6 rad |
| M10.4 | Schweiflänge REAL = L · `distanceFactor` | rel. < 1e-9 |
| M10.4 | r = 5,1 AU → Schweif unsichtbar | – |
| M10.4 | Rang: Zwergplanet < Komet < Raumsonde; Gruppe „Kometen“ eingeklappt, Fokus öffnet sie | – |
| M10.4 | `infoRows` Halley: „Kern ≈ 5,5 km“, Perihel 09.02.1986, kein Sterntag | – |
| M10.4 | Übersichtsradius mit Kometen = ohne | exakt |
| M10.5 | Meeus-Beispiel 47.a (1992-04-12 0h TD): λ 133,162655°, β −3,229126°, Δ 368 409,7 km (Äquinoktium des Datums) | < 1e-5° / < 0,1 km |
| M10.5 | Präzession bei J2000 = Identität | < 1e-12 |
| M10.5 | Horizons-Fixture Erdmond (`horizons-moons.json`, 1950–2050): Richtung | < 0,02° (vorher 1,6°) |
| M10.5 | dto.: Abstand | < 0,05 % (vorher 1,8 %) |
| M10.5 | Erde gegen Horizons `399` (bestehender Test) | unverändert grün |
| M10.6 | 1950–2050 gegen Orakel: dieselben Finsternisse (keine fehlend, keine zusätzlich) | exakt |
| M10.6 | dto.: Zeitpunkt des Maximums | ± 15 min |
| M10.6 | dto.: Typ gleich (Abweichungen im PR gelistet) | ≥ 97 % |
| M10.6 | Mars-Oppositionen 2003-08-28, 2018-07-27, 2020-10-13, 2022-12-08, 2025-01-16; Jupiter 2023-11-03; Saturn 2023-08-27 | ± 0,2 d |
| M10.6 | Jupiter–Saturn 2020-12-21 | ± 1 d, 0,10 ± 0,05° |
| M10.6 | Venus–Jupiter 2023-03-02 (0,49°), Mars–Jupiter 2024-08-14 (0,31°) | ± 1 d, ± 0,1° |
| M10.6 | 1799 und 2051 → leer; 2 a Fenster | < 200 ms |
| M10.7 | `eventRows`: Reihenfolge, höchstens 8, Format (Symbol, Typtext, Datum), Fußzeile | – |
| M10.7 | `jumpFor` je Art (jd, Speed, Fokus) wie Tabelle | – |
| M10.7 | Neuberechnung bei Sprung und beim Überholen des letzten Ereignisses | – |

## Fallback-Fixture Finsternisse 2015–2029 (aus dem Planungs-Scan, UTC-Datum)

Nur nötig, wenn `astronomy-engine` ausfällt. Die Liste stammt aus dem Scan mit dem Mond-Fit (Abstand < 1,5° bzw. 1,6°) und deckt sich mit den
bekannten Daten. Der Lauf prüft sie gegen das Orakel, wenn es verfügbar ist.

- **Sonne (34):** 2015-03-20, 2015-09-13, 2016-03-09, 2016-09-01, 2017-02-26, 2017-08-21, 2018-02-15, 2018-07-13, 2018-08-11, 2019-01-06,
  2019-07-02, 2019-12-26, 2020-06-21, 2020-12-14, 2021-06-10, 2021-12-04, 2022-04-30, 2022-10-25, 2023-04-20, 2023-10-14, 2024-04-08,
  2024-10-02, 2025-03-29, 2025-09-21, 2026-02-17, 2026-08-12, 2027-02-06, 2027-08-02, 2028-01-26, 2028-07-22, 2029-01-14, 2029-06-12,
  2029-07-11, 2029-12-05.
- **Mond (35, inkl. Halbschatten):** 2015-04-04, 2015-09-28, 2016-03-23, 2016-08-18, 2016-09-16, 2017-02-11, 2017-08-07, 2018-01-31, 2018-07-27,
  2019-01-21, 2019-07-16, 2020-01-10, 2020-06-05, 2020-07-05, 2020-11-30, 2021-05-26, 2021-11-19, 2022-05-16, 2022-11-08, 2023-05-05,
  2023-10-28, 2024-03-25, 2024-09-18, 2025-03-14, 2025-09-07, 2026-03-03, 2026-08-28, 2027-02-20, 2027-07-18, 2027-08-17, 2028-01-12,
  2028-07-06, 2028-12-31, 2029-06-26, 2029-12-20.
  (2016-08-18 ist eine sehr flache Halbschattenfinsternis und ein Grenzfall. Fehlt sie im Orakel, entfällt sie hier.)

## Verworfen

- **Code-Splitting von Sandbox, Sonden, Exosystemen und Gürtel:** spart ≈ 15 KB gzip (0,3 % der Start-Bytes). `main.ts` greift synchron auf
  `sandbox.active`, `belt`, `spacecraft` und `exo` zu, das gäbe Null-Objekte und asynchrone Pfade ohne messbaren Gewinn (User-Entscheidung).
- **Sonden-Daten (Cassini/Juno) erst bei Bedarf:** Die heliozentrischen Spuren sind in der Übersicht sichtbar und werden beim Start gebraucht.
- **Finsternisse aus dem Fit ohne Typ / kuratierte NASA-Liste:** Der Fit findet die Finsternisse, trennt aber den Typ nicht. Eine Liste wäre eine
  zweite Quelle neben dem Modell (User-Entscheidung: Mondmodell verbessern).
- **`astronomy-engine` zur Laufzeit:** Es würde Bundle-Bytes kosten und das eigene Modell umgehen. Es bleibt Test-Orakel.
- **Kometen-Elemente mit Raten aus dem Fit (ADR 0003):** Störungen und nicht-gravitative Kräfte machen lineare Raten über mehrere Erscheinungen
  unbrauchbar (Halley: Periode 74–79 a). Eine feste Ellipse je Referenz-Erscheinung ist ehrlich und im Info-Panel benannt.
- **Zwei Schweife, Koma:** in M10.4 als YAGNI verworfen, mit M10.8 doch umgesetzt (siehe oben).
- **Partikelsystem / Schweif-Textur:** Shader-Rauschen auf Bändern reicht und kostet keine Ladezeit.
- **Kamera-Blickwinkel im Link:** YAGNI; Fokus, Datum und Maßstab bestimmen die Ansicht weitgehend.
- **Sandbox-Zustand (Masse, Besucher) im Link:** nur mit Ereignis-Log reproduzierbar (User-Entscheidung).
