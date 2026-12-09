# Roadmap

Jedes Inkrement ist lauffähig und wird über GitHub Pages ausgeliefert. Danach: kurz ansehen, mergen, neu priorisieren.
Automatische Läufe: `/pipeline <item> [plan|implement]` (ADR 0001).

**Plan-Spalte:**
- **yes – epic plan**: Eine Opus-Plan-Session klärt alle Designfragen der Sub-Inkremente in einem ADR und macht die Zeilen *ready*.
- **auto**: keine Fragen nach dem Plan.
- **card**: eine Question-Card ist wahrscheinlich.
- **human**: Look oder Gefühl entscheidet.

Eine Zeile ist *ready*, wenn sie ein neues Konzept, die Regeln mit Startwerten, eine Testliste und die betroffenen Dateien nennt (≤ ca. 8 Dateien, ≤ 1 neue Entscheidung) und ein akzeptiertes ADR referenziert.

| # | Increment | Lernfrage | Plan |
|---|---|---|---|
| M0 | Grundgerüst: Vite/TS/Three.js, Lint, Tests, CI + Pages-Deploy | Läuft die Pipeline? | – (done) |
| M1 | Statisches Sonnensystem: Sonne + 8 Planeten, komprimierter Maßstab, Labels, OrbitControls | Lesbar im komprimierten Maßstab? | – (done) |
| M2 | Bahnmechanik: Kepler-Elemente (JPL), Zeit-Engine, Bahnellipsen, Tests gegen Horizons | Stimmen die Positionen? | – (done; < 0,25° gegen Horizons) |
| M3 | Navigation: Klick-Fokus, Fly-to, Follow | Lässt es sich erkunden? | – (done) |
| M4 | Visuals: Texturen, Rotation/Achsneigung (IAU), Saturnringe, Bloom, Skybox | Wirkt es realistisch? | – (done) |
| M5.1 | Maßstab als Laufzeitzustand (`REAL`, `blendScale`), Umschalter (Taste M / Button), `CameraController.rescale` | Trägt der reale Maßstab? | – (done, ADR 0002) |
| M5.2 | Animierter Übergang komprimiert ↔ real (~2 s, `scaleTransition.ts`, reduced motion) | Bleibt die Orientierung beim Wechsel? | – (done, ADR 0002) |
| M5.3 | Präzision im realen Maßstab: `anchorPoints(points64, anchor) → Float32Array` (Bahnlinien-Vertices relativ zu einem Anker nahe der Kamera, `line.position = anker`, Neubau bei Drift), 4096 Segmente, `renderWithOrigin()` (kamerarelatives Rendern) nur falls Shader Weltkoordinaten nutzen; Tests: float32-Fehler nahe Anker < 1e-3 R (Neptun), max. Sagitta < 0,1 R (REAL) | Ist die Bahnlinie beim Fokus auf Neptun im realen Maßstab sichtbar und deckungsgleich? | – (done, ADR 0002; max. Sagitta 0,054 R Neptun, ≤ 0,02 R innere Planeten; `renderWithOrigin` entfällt, keine Shader mit Weltkoordinaten) |
| M6.1 | Zwergplaneten (ADR 0003): Ceres, Pluto (Systembaryzentrum), Eris, Haumea, Makemake; `scripts/fetch-elements.mjs` fittet Mittelelemente mit linearen Raten aus oskulierenden Horizons-Elementen (1900–2050, 10 d); `type: 'dwarf'`, `texture` optional, Pol/Rotation/Farben laut ADR; Übersichts-Fit nur Planeten. Tests: Horizons-Fixture Richtung < 1°, Abstand < 1 % (1950–2050), 1850 < 3°; Übersichtsradius unverändert. Dateien: `scripts/fetch-elements.mjs` (neu), `scripts/fetch-horizons.mjs`, `horizons.json`, `bodies.json`, `bodies.ts`, `kepler.test.ts`, `main.ts`, README | Passen gefittete Horizons-Elemente für Zwergplaneten? | – (done, ADR 0003; Horizons-Fixture 1950–2050: Richtung max. 0,56° (Ceres), Abstand max. 0,13 %; 1850 extrapoliert max. 0,40° (Haumea); Übersichtsradius unverändert; Bahnlinie Ceres im realen Maßstab mit 4096 Segmenten Sagitta 0,26 R, Test nur für Planeten) |
| M6.2 | Mondbahnen Sim + Daten (ADR 0003): 31 Monde mit `parent`, Elemente planetozentrisch ekliptikal (gleicher Fit), `massRatio` Mond/Charon (Baryzentrum-Korrektur); `sim/system.ts` `heliocentricPositions(bodies, jd)`; noch nicht gerendert. Tests: planetozentrische Fixture Richtung < 5° (Mond < 3°), Abstand < 5 %; Erde/Pluto gegen `399`/`999`; Datenkonsistenz. Dateien: `fetch-elements.mjs`, `fetch-horizons.mjs`, `horizons-moons.json` (neu), `bodies.json`, `bodies.ts`, `bodies.test.ts`, `system.ts` + Test (neu), `main.ts` | Stimmen die Mondpositionen? | auto |
| M6.3 | Monde in der Szene (ADR 0003): `ScaleConfig.moonDistanceExponent`/`moonRadiusExponent` (komprimiert 0,5/0,5, real 1/1), Ringe nach Mondgesetz, Mondbahnlinien am Elternkörper verankert (Segmente 256…4096 nach Sagitta, Neubauregel), Detailstufe max(3·d_Mond, 10·R_p), Erdmond-Textur `2k_moon.jpg`. Tests: REAL exakt, Abstände/Überlappung komprimiert, Detailstufe, Segmente. Dateien: `scale.ts` + Test, `scene/moonSystem.ts` + Test (neu), `createBody.ts` + Test, `main.ts`, `fetch-textures.mjs`, Textur, README | Sind Mondsysteme komprimiert lesbar? | auto + card |
| M6.4 | Liste mit Hierarchie (ADR 0003): `ui/bodyTree.ts` (rein: sichtbare Einträge, nächster/vorheriger Mond), Monde des aktiven Systems eingerückt, Gruppe „Zwergplaneten“ eingeklappt, Tasten `,` `.`. Tests: sichtbare Einträge je Fokus, zyklisch, Formularfelder. Dateien: `bodyTree.ts` + Test (neu), `bodyList.ts`, `main.ts`, `style.css`, README-Steuerung | Findet man 36 neue Körper? | auto |
| M6.5 | Asteroidengürtel (ADR 0003): 5000 echte Bahnen aus JPL `ELEMENTS.NUMBR` (2,06 < a < 3,28 AU, ohne Ceres) → `public/data/belt.json` (lazy), `THREE.Points` 1,5 px `#8a8378`, CPU-Propagation nur bei geändertem jd/Maßstab. Tests: = `heliocentricPosition` (< 1e-9 AU), Datensanität, Kirkwood-Lücke 3:1. Dateien: `scripts/fetch-belt.mjs`, `belt.json`, `sim/belt.ts` + Test, `scene/belt.ts` (alle neu), `main.ts`, README | Bleibt es flüssig? (Frame-Zeit vorher/nachher im PR) | auto + card |
| M6.6 | Mond-Texturen (ADR 0003): gemeinfreie USGS/NASA-Globalmosaike (Host `planetarymaps.usgs.gov`, Netzfreigabe per `update_environment`), 2048×1024 JPG; synchrone Rotation (Nullmeridian zum Elternkörper), Erdmond nach IAU. Tests: Meridian ±(e·57° + 1°), Texturdateien vorhanden/Größe. Dateien: Textur-Skript (neu), `public/textures/*`, `ATTRIBUTION.md`, `bodies.json`, `bodies.ts`, `rotation.ts` + Test, README | Wirken die Monde echt? | card |
| M7 | **Epic: UX & Performance** (Info-Panel, Touch-Gesten, Label-Überlappung in der Übersicht, Label-Verdeckung durch Ringe, Ring-Picking nur bei geladener Textur, mobile Übersicht vs. UI-Overlays, Frame-Budget auf schwacher Hardware) | Ist es auf Handy und schwacher Hardware angenehm? | **yes – epic plan** |
| M8 | Stretch: VSOP87, Raumsonden, WebXR, N-Body-Sandbox | Was davon lohnt? | human |
