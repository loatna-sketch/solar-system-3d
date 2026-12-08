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
| M6 | **Epic: Monde, Zwergplaneten, Asteroidengürtel** (Mond-Bahnen relativ zum Elternkörper, Maßstab der Mondbahnen im komprimierten Modus, Datenquellen, Auswahl der Körper, Gürtel als Instanzen/Points, Navigation/Liste mit Hierarchie) | Bleibt die Szene mit vielen Körpern lesbar und flüssig? | **yes – epic plan** |
| M7 | **Epic: UX & Performance** (Info-Panel, Touch-Gesten, Label-Überlappung in der Übersicht, Label-Verdeckung durch Ringe, Ring-Picking nur bei geladener Textur, mobile Übersicht vs. UI-Overlays, Frame-Budget auf schwacher Hardware) | Ist es auf Handy und schwacher Hardware angenehm? | **yes – epic plan** |
| M8 | Stretch: VSOP87, Raumsonden, WebXR, N-Body-Sandbox | Was davon lohnt? | human |
