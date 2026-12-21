# ADR 0008: Galaxiekarte (M11)

**Status:** accepted (Plan 2026-12-19)

## Kernbefund

- **Koordinaten:** Die Umrechnung ICRS → galaktisch mit der IAU-J2000-Matrix (Hipparcos, ESA 1997) trifft die Spalten `glon`/`glat` des
  NASA Exoplanet Archive (`ps`, `default_flag=1`) für alle fünf Wirte auf ≤ 1e-5° (Plan-Session, Archivabfrage `ra, dec, glon, glat`):

  | Wirt (Archiv) | RA [°] | Dec [°] | l [°] | b [°] | Entfernung |
  |---|---|---|---|---|---|
  | Proxima Cen | 217,3934657 | −62,6761821 | 313,92595 | −1,91805 | 1,30119 pc (4,24 Lj) |
  | TRAPPIST-1 | 346,6263919 | −5,0434618 | 69,71519 | −56,64891 | 12,47 pc (kuratiert; Archiv ohne `sy_dist`) |
  | 55 Cnc | 133,1468373 | 28,3298154 | 196,79526 | 37,69663 | 12,5855 pc (41,0 Lj) |
  | HR 8799 | 346,8701486 | 21,1340376 | 92,76460 | −35,57552 | 41,2441 pc (134,5 Lj) |
  | KOI-351 (Kepler-90) | 284,4334642 | 49,3051239 | 79,26947 | 19,25567 | 848,254 pc (2767 Lj) |

  Die Referenzpunkte sind Definitionen: NGP (192,85948°, 27,12825°) → b = 90°, GC (266,40499°, −28,93617°) → l = b = 0, NCP → l = 122,93192°, b = 27,12825°.
- **Daten:** `exoplanets.json` hat `distancePc`, aber kein RA/Dec. Der Archiv-Host ist seit M9.4 freigegeben.
- **Maßstab:** Vier der fünf Exosysteme liegen innerhalb von 135 Lj, Kepler-90 bei 2767 Lj. Linear liegen Proxima, TRAPPIST-1 und 55 Cnc bei
  1–1,5 % des Radius aufeinander. Deshalb gilt in der Sonnenumgebung ein logarithmischer Abstand mit Umschalter auf linear.
- **Einstieg:** `main.ts` baut die Systemszene als Top-Level-Code (≈ 1000 Zeilen). Ein früher Zweig `?view=galaxy` bräuchte einen Umbau oder einen
  dynamischen Import (ein Round-Trip mehr vor dem ersten Frame). Eine **eigene Seite** `galaxy.html` (Vite multi-page) braucht beides nicht und
  teilt sich den Three-Vendor-Chunk (M10.2).
- **Die Galaxie ist ein Modell, keine Messung.** Wir sehen die Milchstraße nur von innen. Bild und Punktwolke sind künstlerische Darstellungen
  auf Grundlage von Modellen. Echt gemessen sind nur die Positionen der Systeme und Orientierungspunkte (RA/Dec/Entfernung).

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Seite | `galaxy.html` + `src/galaxy/galaxyMain.ts`, zweiter Eintrag in `build.rolldownOptions.input` neben `index.html`. Wechsel Karte ↔ System lädt neu (Prinzip ADR 0006). |
| Stufen | Zwei diskrete Stufen in einer Szene: **Galaxie** (1 Einheit = 1 kpc) und **Sonnenumgebung** (eigene Gruppe um die Sonne). Übergang mit Kameraflug und Überblendung. |
| Galaxie-Look | **Beides** (User-Entscheidung): NASA/JPL-Illustration von R. Hurt als Scheibe, dazu eine prozedurale 3D-Punktwolke, die aus der Bildhelligkeit gesampelt wird (Dicke), plus Bulge/Balken. Das Bild ist kostenlos, Pflicht ist die Namensnennung. |
| Hinweis im UI | Fußzeile „Künstlerische Darstellung – Modell, keine Messung · Bild: NASA/JPL-Caltech/R. Hurt (SSC/Caltech)“. |
| Maßstab Sonnenumgebung | Logarithmisch (Default), Umschalter auf linear mit Taste `M` / Button, animiert über `scaleTransition.ts` (User-Entscheidung). |
| Orientierung | Systeme, Lj-Ringe, Pfeil „→ Galaktisches Zentrum“ und ≈ 10 helle Sterne/Nebel als graue, nicht wählbare Marker (User-Entscheidung). |
| Einstieg | Button „Galaxiekarte“ neben dem System-Auswahlfeld (User-Entscheidung). Die Startseite bleibt das Sonnensystem. |
| URL | `galaxy.html?level=near&focus=<id>&scale=real`, Defaults entfallen. Kompatibel zu ADR 0007 (`scale=real` = echter/linearer Maßstab, `quality` bleibt). |

## Regeln & Startwerte

### Koordinaten (`src/sim/galactic.ts`, M11.1)
- Rein, ohne Three.js. `equatorialToGalactic(raDeg, decDeg) → { lDeg, bDeg }` mit der Matrix (Zeilen; ICRS-Einheitsvektor → galaktisch):
  ```
  [-0.0548755604162154, -0.8734370902348850, -0.4838350155487132]
  [ 0.4941094278755837, -0.4448296299600112,  0.7469822444972189]
  [-0.8676661490190047, -0.1980763734312015,  0.4559837761750669]
  ```
  l = atan2(y, x) auf [0°, 360°), b = asin(z).
- `galacticCartesian(lDeg, bDeg, dPc) → Vec3`, heliozentrisch galaktisch: x zum GC, y nach l = 90° (Drehrichtung), z zum NGP.
- `galactocentric(v) = v + (−R0, 0, 0)`, **R0 = 8,122 kpc** (26 490 Lj, GRAVITY 2018). Die Sonnenhöhe z☉ ≈ 20,8 pc und die daraus folgende
  Neigung entfallen (KISS, Richtungsfehler < 0,15°, auf der Karte unsichtbar).
- Szene: (x, y, z)_gal → (x, z, −y) wie `toSceneDirection` in `scale.ts` (NGP = Szene +y). `parsecToLightYears` (3,26156) wird wiederverwendet.
- **Daten:** je System `raDeg`, `decDeg` in `exoplanets.json` (Archivspalten `ra, dec`, Epoche Gaia). `fetch-exoplanets.mjs` holt die Spalten mit,
  `rowsToSystem` übernimmt sie. TRAPPIST-1 bleibt kuratiert und bekommt die Werte der Archivzeile (Tabelle oben). Typ `ExoSystem.raDeg/decDeg` optional
  (`Opt<number>`); ein System ohne Position erscheint nicht auf der Karte.

### Seite und Navigation (`galaxy.html`, `src/galaxy/galaxyUrl.ts`, M11.2/M11.4)
- `galaxy.html` mit eigenem `#app`, Panel oben links (Titel „Galaxiekarte“, Button „Zum Sonnensystem“, ab M11.4 „Zur Galaxie“/„Sonnenumgebung“),
  Fußzeile mit Hinweis und Credit, HUD mit den Tasten. Kamera: `OrbitControls`, Damping wie im System. Labels: `CSS2DRenderer`.
- `galaxyUrl.ts` (rein): `parseGalaxyState(search, ids) → { level: 'galaxy' | 'near', focus: string | null, real: boolean }` und
  `galaxySearch(state, search)`. Defaults entfallen, `quality` bleibt, ungültige Werte werden einzeln ignoriert (wie ADR 0007).
  `focus` gilt nur mit `level=near` und nur für bekannte IDs (`sun` oder System-ID). Der Stufenwechsel schreibt per `history.replaceState`.
- **Karte → System:** Klick auf einen System-Marker oder dessen Label → `index.html?system=<id>` (Sonne → `index.html` ohne `system`).
  Nur `quality` wird übernommen.
- **System → Karte:** Button „Galaxiekarte“ neben dem Auswahlfeld (`ui/systemSwitch.ts`). M11.2: `galaxy.html` (Stufe Galaxie).
  Ab M11.4: `galaxy.html?level=near&focus=<system-id | sun>`. Nur `quality` wird übernommen, Teilen-Parameter (ADR 0007) entfallen.

### Galaxie-Bild (M11.2)
- Spitzer-Illustration **ssc2008-10a** (unbeschriftete Fassung von „A Roadmap to the Milky Way“), NASA/JPL-Caltech/R. Hurt (SSC/Caltech).
  Nutzung nach der JPL-Bildrichtlinie frei, Namensnennung Pflicht (Fußzeile, README, ATTRIBUTION).
- Netz: Der Implementierungslauf bestimmt die Bild-URL und fordert den Host an (z. B. `photojournal.jpl.nasa.gov`; `update_environment`).
  Einmal geladen, auf 2048 × 2048 skaliert und mit `scripts/convert-textures.py` (Pillow, WebP q 82) nach `public/textures/milky-way.webp` (≤ 800 KB).
  Das Bild lädt nur auf `galaxy.html`.
- **Einpassen:** Der Lauf misst einmal das GC-Pixel C und das Sonnen-Pixel S im Bild und legt sie als Konstanten ab. Maßstab kpc/px = R0/|S − C|.
  Die Scheibe wird so gedreht, dass die Sonne bei (−R0, 0, 0) liegt. Blick vom NGP (Szene +y): Die Galaxie dreht sich im Uhrzeigersinn, das
  sonnennahe Ende des Balkens liegt bei l > 0 (keine Spiegelung).
- Scheibe: `PlaneGeometry` in der Ebene y = 0, `MeshBasicMaterial` mit Bild, additiv, `depthWrite: false`, Deckkraft 0,9.
- **Labels Galaxie:** „Galaktisches Zentrum“ (0, 0, 0); „Sonnenumgebung“ (hervorgehoben, gelber Ring um die Sonne mit 0,4 kpc, klickbar → Stufe
  Sonnenumgebung ab M11.4, in M11.2 nur Marker); Arme in Sonnen-Azimut, Radius vom GC: Perseus-Arm 10,2 kpc, Sagittarius-Carina-Arm 7,1 kpc,
  Scutum-Centaurus-Arm 4,9 kpc; „Orion-Arm (lokal)“ 0,5 kpc neben der Sonne. Die Look-Card prüft, ob die Labels auf den Armen des Bildes liegen.
- Start: Kamera schräg über der Scheibe (Neigung 55°), Abstand = Fit von 16 kpc Radius, Ziel GC.

### Prozedurale 3D-Punkte (`src/galaxy/galaxyModel.ts`, M11.3)
- Rein: `sampleDisk(lum, w, h, n, rng, fit) → { positions, colors }`. Die Bildhelligkeit wird auf 512 × 512 heruntergerechnet (im Browser per Canvas).
  Punkte werden proportional zur Helligkeit gezogen (kumulative Verteilung + Zufallsversatz im Pixel), **n = 40 000**. Die Höhe ist Gauß-verteilt
  mit **σ_z = 0,3 kpc**, die Farbe ist die Pixelfarbe.
- Bulge/Balken: 6000 Punkte, Gauß mit σ = (1,5; 0,6; 0,5) kpc (Längs-, Quer-, Höhenachse). Die Längsachse ist um **27°** gegen die Linie Sonne–GC
  gedreht, das sonnennahe Ende liegt bei l > 0. Farbe `#ffd9a0`.
- Zufall: `mulberry32(11)`. `PointsMaterial` mit Größe 2 px (ohne Größendämpfung), additiv, `depthWrite: false`.
- Von oben dominiert das Bild, schräg und von der Seite zeigen die Punkte Dicke und Bulge.

### Sonnenumgebung (`src/galaxy/nearScale.ts`, M11.4/M11.5)
- Rein. Richtung echt (heliozentrisch galaktisch → Szene), Abstand komprimiert:
  - log: **r = 10 · log10(1 + d / 1 Lj)** (Proxima 7,19; TRAPPIST-1 16,2; HR 8799 21,3; Kepler-90 34,4; 1000 Lj 30,0)
  - linear: **r = d · k** mit k = 10 · log10(3001)/3000, damit 3000 Lj in beiden Maßstäben bei 34,8 Einheiten liegen
  - Übergang: r(t) = (1 − t) · r_log + t · r_lin, t aus `transitionValue`.
- Ringe 10/100/1000 Lj in der galaktischen Ebene (Szene y = 0), `#8899aa` 0,35, Labels „10 Lj“ usw. Pfeil „→ Galaktisches Zentrum“ in +x.
- Marker: Sonne `#ffe08a`, Exosysteme `#ffcc66`, 8 px `Points`. Label „TRAPPIST-1 · 40,7 Lj“ (`formatLightYears`), Sonne „Sonnensystem“.
  Das Fokus-System (URL) ist hervorgehoben (Label fett, Marker 12 px) und Kameraziel.
- Start der Stufe: Kamera schräg (Neigung 35°), Abstand = Fit von 36 Einheiten Radius, Ziel = Fokus oder Sonne.
- **Übergang Galaxie → Sonnenumgebung** (Klick auf „Sonnenumgebung“ oder Button): Kamerafahrt 1,2 s zur Sonne auf 0,6 kpc Abstand, dann Überblendung 0,6 s
  (Galaxie-Gruppe aus, Sonnenumgebung ein, Kamera auf den Start der Stufe in gleicher Blickrichtung). Zurück („Zur Galaxie“, `Esc`) umgekehrt.
  `prefers-reduced-motion`: sofort.
- **Umschalter (M11.5):** Taste `M` / Button „Maßstab: log | linear“ nur in der Sonnenumgebung, 2 s (reduced motion 0) über `createScaleTransition`,
  `scale=real` in der URL lädt ohne Animation linear. Marker, Labels und Ringe folgen r(t).

### Orientierungspunkte (`src/data/landmarks.json`, M11.6)
- `scripts/fetch-landmarks.mjs` fragt SIMBAD per TAP ab (`ra`, `dec`, `plx_value`, `plx_err`). Netz: Der Lauf fordert `simbad.cds.unistra.fr` an.
- Sterne (Parallaxe → Entfernung): Sirius, Wega, Arktur, Polaris, Beteigeuze, Rigel, Antares, Deneb. Fest mit Quelle: Plejaden (M45) 135,9 pc
  (Gaia Collaboration 2018), Orionnebel (M42) 388 pc (Kounkel et al. 2017). Schema: `{ id, name, raDeg, decDeg, distancePc, uncertain, source }`.
- `uncertain` = σ_plx/plx > 10 %; das Label zeigt dann „≈“ („Deneb · ≈ 1400 Lj“).
- Darstellung: graue Marker `#8899aa`, 5 px, Labels in kleiner Schrift, nicht wählbar, folgen dem Maßstab. Label-Rang unter den Systemen (Declutter wie im System).

**Nachtrag M11.6 (2026-12-21):** SIMBAD (CDS 404, Harvard-Mirror 504) war nicht erreichbar. Auf User-Entscheidung ist `landmarks.json` von Hand
kuratiert (Parallaxen van Leeuwen 2007, per Websuche gegengeprüft; RA/Dec ungeprüft aus der Literatur, Test gegen l/b auf 0,3°).

## Inkremente

| # | Neues Konzept | Plan |
|---|---|---|
| M11.1 | Galaktische Koordinaten + RA/Dec im Datensatz | auto |
| M11.2 | Seite `galaxy.html`: Bild-Scheibe, Labels, Navigation System ↔ Karte | auto + card (Look, Einpassung) |
| M11.3 | Prozedurale 3D-Punkte (Sampling, Bulge/Balken) | auto + card (Look schräg/seitlich) |
| M11.4 | Stufe Sonnenumgebung (log), Übergang, Klick → System, `level`/`focus` | auto + card (Screenshot) |
| M11.5 | Umschalter log ↔ linear (`scale=real`) | auto |
| M11.6 | Orientierungspunkte (SIMBAD) | auto |

Reihenfolge nach M10.7. Jedes Inkrement ist für sich nutzbar: Nach M11.2 führt der Button zur Galaxie und zurück, M11.4 macht die Systeme wählbar.

## Testgrenzen (Startwerte)

| Inkrement | Test | Grenze |
|---|---|---|
| M11.1 | NGP → b = 90° | < 1e-9° |
| M11.1 | GC → (0°, 0°), NCP → (122,93192°, 27,12825°) | < 1e-4° |
| M11.1 | l, b der fünf Wirte gegen die Archivwerte (Tabelle) | < 1e-4° |
| M11.1 | \|`galacticCartesian`\| = d; Sonne galaktozentrisch \|v\| = R0 | rel. < 1e-12 |
| M11.1 | Abstand jedes Systems zur Sonne = `distancePc`; alle Systeme mit RA/Dec | rel. < 1e-12 |
| M11.2 | `parseGalaxyState`/`galaxySearch`: Defaults entfallen, `quality` bleibt, ungültige Werte ignoriert; Hrefs Karte → System und System → Karte | – |
| M11.2 | Einpassung: Sonnen-Pixel ↦ (−R0, 0, 0), GC-Pixel ↦ 0 | < 0,01 kpc |
| M11.2 | `milky-way.webp` existiert | ≤ 800 KB |
| M11.3 | Ein-Pixel-Bild → alle Scheibenpunkte in diesem Pixel; Nullbild → 0 Scheibenpunkte; gleicher Seed → gleiche Punkte | – |
| M11.3 | σ_z der Stichprobe | 0,3 kpc ± 5 % |
| M11.3 | Balken: sonnennahes Ende bei l > 0, Winkel 27° | ± 0,5° |
| M11.4 | log-Radien: 4,24 Lj → 7,19, 1000 Lj → 30,0; Richtung erhalten; monoton in d | ± 0,01; < 1e-9 rad |
| M11.4 | Label „TRAPPIST-1 · 40,7 Lj“; Klick-Href; unbekannter `focus` ignoriert | – |
| M11.5 | t = 0 / 1 exakt log / linear; 3000 Lj gleich in beiden; monoton in d für t ∈ {0; 0,5; 1} | < 1e-12 |
| M11.6 | alle Einträge mit RA/Dec/Entfernung, keine NaN; Plejaden 444 Lj, Sirius 8,6 Lj; „≈“-Regel | ± 1 %; ± 2 % |

## Verworfen

- **`?view=galaxy` in `index.html`:** Früher Zweig in `main.ts` (Umbau des Top-Level-Codes) oder dynamischer Import (Round-Trip vor dem ersten Frame).
  Eine eigene Seite ist einfacher.
- **Nur prozedurales Spiralmodell oder nur das Bild:** User-Entscheidung „beides“. Das Bild liefert den Look, die Punkte die Dicke. Weil die Punkte aus dem
  Bild gesampelt werden, passen die Arme zusammen, ein zweites Armmodell entfällt.
- **Stufenloser Zoom Galaxie → Nachbarschaft:** Der log-Maßstab der Nachbarschaft passt nicht stetig an die lineare Galaxie. Zwei Stufen mit Übergang
  sind ehrlicher und einfacher.
- **Nur linear in der Nachbarschaft:** Drei Systeme lägen aufeinander. Linear bleibt als Umschalter (User-Entscheidung).
- **Sonnenhöhe z☉ und Neigung der galaktozentrischen Ebene:** < 0,15°, unsichtbar (YAGNI).
- **Karte als Startseite:** Ändert die Default-URL und alle bisherigen Links (User-Entscheidung: Button neben dem Auswahlfeld).
