# ADR 0004: UX & Performance (M7)

**Status:** accepted (Plan 2026-12-14)

## Kernbefund

- **Handy (390×664, Browser-Check):** Körperliste oben (108 px) und Zeitpanel unten (175 px) verdecken ≈ 43 % der Höhe; die Übersicht wird über den
  ganzen Viewport gefittet und liegt teils darunter. Labels sind `pointer-events: auto`: Ein Drag oder Pinch, der auf einem Label beginnt, erreicht
  OrbitControls nicht. Kleine Körper sind nur über die Kugel pickbar (oft < 2 px).
- **Labels in der Übersicht:** Sonne, Merkur, Venus, Erde, Mars und Ceres liegen auf Desktop und Handy übereinander.
- **Ringe:** Das Ring-Material ist bis zum Laden der Textur `visible: false`, der Raycaster prüft aber nur `layers` → eine unsichtbare Scheibe ist pickbar.
  Die Label-Verdeckung (`isOccluded`) kennt nur Kugeln: Mond-Labels hinter den Saturnringen scheinen durch.
- **Texturen:** Mond- und Zwergplanetentexturen (`usgs_*` + `2k_moon.jpg`, 16 Dateien, ≈ 7,5 MB) laden beim Start, obwohl Monde nur im
  fokussierten System sichtbar sind. Die Graustufen-Mosaike erscheinen grau statt in der Körperfarbe (Io, Titan).
- **Frame-Budget:** Fester Pixel-Ratio bis 2, MSAA 4 und Bloom unabhängig von der Hardware (SwiftShader 1280×720: 166,7 ms/Frame, M6.5).

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Info-Panel | Kompakt, nur aus vorhandenen Daten (`bodies.json`, `belt.json`, aktuelle Positionen); keine neuen Texte/Datenfelder (User-Entscheidung). |
| Handy-Layout | ≤ 600 px: Körperliste und Zeitpanel hinter Buttons, standardmäßig eingeklappt, Szene vollflächig (User-Entscheidung). Desktop unverändert. |
| Label-Überlappung | Ausblenden nach Priorität, Planeten vor Sonne (User-Entscheidung; die Sonne erkennt man am Leuchten). |
| Frame-Budget | Automatische Qualitätsstufen, nur abwärts, ohne Bedienelement (User-Entscheidung). |
| Asteroiden-Punkte | Bleiben nicht pickbar (offen aus ADR 0003): 5000 dichte Punkte würden Taps auf Körper stören; die Suche reicht. |
| Texturen laden | Mond-/Zwergplanetentexturen lazy pro System, kein Prefetch (spart Datenvolumen am Handy). |
| Ringe | Gelten erst mit geladener Textur als „fest“: erst dann pickbar und verdeckend. |

## Regeln & Startwerte

### Lazy-Load (M7.1)
- Lazy sind Texturen von Körpern mit `type` `moon` oder `dwarf`. Planeten, Sonne, Ringe und Sternenhimmel laden wie bisher beim Start.
- System eines lazy Körpers: Mond → `parent`, Zwergplanet → eigene id (wie `focusedSystemId`). Wird ein System erstmals fokussiert (`select`),
  laden alle Texturen dieses Systems auf einmal; bis dahin bleibt die Grundfarbe (bestehender Fallback in `applyTexture`).
- Reine Funktion `lazyTextureIds(system, bodies, loaded) → id[]`; `createBody` erhält eine Option „Textur später“ und liefert eine Funktion zum Nachladen.

### Tönung (M7.2)
- `BodyData.tintTexture: true` für alle `usgs_*`-Mosaike außer Triton (farbig).
- `material.color = color / luma(color)` mit Rec.-709-Luma im linearen Farbraum (`THREE.Color` ist linear). Graue Grundfarben ergeben ≈ (1, 1, 1),
  also keine sichtbare Änderung; Io/Titan/Europa/Pluto werden eingefärbt bei gleicher Helligkeit. Kanäle > 1 sind zulässig.

### Ringe (M7.3)
- Picking: Ring-Meshes zählen nur bei `material.visible` (gesetzt in `applyTexture`); Filter in `attachPicking` oder Aufnahme in die Pick-Liste nach dem Laden.
- Verdeckung: zusätzlich zu Kugeln Ringscheiben `{center, normal, inner, outer}` (Normale = lokale Y-Achse der Kugel in Weltkoordinaten,
  Radien in Szenen-Einheiten = Körperradius × `ringRadiusInBodyRadii`). Strahl Auge→Label schneidet die Ebene bei 0 < t < Länge und
  inner ≤ r ≤ outer → verdeckt. Strahl parallel zur Ebene (|n·d| < 1e-9) → nicht verdeckt. Nur bei geladener Textur. Teiltransparenz und Lücken der Textur werden ignoriert.

### Label-Declutter (M7.4)
- Nach Verdeckung und Detailstufe: Rechteck je sichtbarem Label aus der projizierten Ankerposition und der Labelgröße (einmal pro Text per
  `offsetWidth/offsetHeight` gemessen, CSS2D zentriert das Label auf den Anker), um 4 px vergrößert.
- Gierig nach Priorität: Fokus > Planeten (Radius absteigend) > Sonne > Zwergplaneten > Monde > Fokus-Asteroid; ein Label, das ein bereits
  platziertes überlappt, wird ausgeblendet. Reine Funktion `declutter(items) → boolean[]`; O(n²) bei ≤ 50 Labels.

### Touch & Picking (M7.5)
- Labels `pointer-events: none`: Drag/Pinch starten überall auf der Szene. Klicks laufen über den Canvas.
- Hit-Test eines Klicks: (1) sichtbares Labelrechteck (bei mehreren das mit höchster Priorität), (2) Raycast auf Kugeln/Ringe,
  (3) nächster projizierter Körpermittelpunkt (sichtbare Körper vor der Kamera) im Abstand ≤ 24 px bei `pointer: coarse`, sonst ≤ 8 px.
- Klicktoleranz (Bewegung zwischen down und up): 10 px bei Touch (`pointerType === 'touch'`), sonst 5 px.
- Hover: Cursor `pointer` über dem Canvas, wenn der Hit-Test (Maus) etwas trifft; Label-Hover-Stil entfällt bzw. wird per Klasse gesetzt.

### Handy-Layout (M7.6)
- Breakpoint 600 px (wie bisher). Darunter: Button `≡` oben links öffnet Suche + Körperliste, Button `⏱` unten rechts öffnet das Zeitpanel
  (inkl. Maßstab und Quellenangaben); beide 44 × 44 px, beim Start zu. Die Auswahl eines Körpers schließt die Liste; Esc schließt beide.
  `/` öffnet die Liste und fokussiert die Suche. Zustand wird nicht gespeichert. Über 600 px sind die Buttons verborgen und die Panels offen.
- Reine Zustandsfunktion `panelState` (Start je Breite, Toggle, Auswahl, Breitenwechsel).
- Abnahme: bei 390×664 verdecken die eingeklappten Bedienelemente < 10 % der Fläche.

### Info-Panel (M7.7)
- Nur bei Fokus (in der Übersicht kein Panel). Zeilen aus `infoRows(body, positions, belt?)`:
  Typ (Stern/Planet/Zwergplanet/Mond „von <Elternkörper>“/Asteroid), Radius km (Asteroid „≈ … km (geschätzt, H …)“),
  Entfernung zur Sonne in AU (Monde: über den Elternkörper, heliozentrisch) und zur Erde (AU; < 0,01 AU in km),
  Umlaufzeit 360 / L-Rate · 36525 d (in d bzw. a ab 2 a; Monde relativ zum Elternkörper), Sterntag 360/|rate| (h bzw. d; „rückläufig“ bei rate < 0,
  „gebunden“ bei `synchronous`), Bahn a (AU bzw. km bei Monden), e, i. Sonne: nur Typ und Radius.
- Desktop: oben rechts, Breite ≈ 220 px. Handy: einzeilige Leiste unten mittig (Name · Entfernung zur Sonne), Tipp klappt die übrigen Zeilen auf.
- DOM nur bei geänderter Ausgabe neu schreiben (Entfernungen ändern sich jedes Frame; auf 3 signifikante Stellen formatiert).

### Adaptive Qualität (M7.8)
- Stufen: 0 = Pixel-Ratio min(dpr, 2), MSAA 4, Bloom; 1 = Pixel-Ratio min(dpr, 1,5); 2 = Pixel-Ratio 1; 3 = MSAA 0; 4 = Bloom aus (Pass `enabled = false`).
- Messung: Frame-Intervalle aus der Hauptschleife; die ersten 3 s und Intervalle > 250 ms (Hintergrund-Tab, Texturupload) werden verworfen.
  Ist der Median eines 2-s-Fensters > 22 ms, folgt die nächste Stufe, danach 3 s Pause und neues Fenster. Nie zurück nach oben.
- `?quality=low` erzwingt die letzte Stufe (für Messungen). Die Stufe erscheint in `console.info`, keine UI.
- Reine Funktion `adaptQuality(state, dtMs) → state`; `postprocessing.ts` bekommt `setSamples` / `setBloom`.

## Inkremente

- **M7.1** Lazy-Load der Mond-/Zwergplanetentexturen pro System.
- **M7.2** Tönung der Graustufen-Mosaike in Körperfarbe.
- **M7.3** Ringe erst mit Textur pickbar und verdeckend.
- **M7.4** Label-Declutter nach Priorität.
- **M7.5** Touch: Labels durchlässig, Hit-Test über Label-Rechtecke und Bildschirm-Toleranz.
- **M7.6** Handy-Layout: Panels hinter Buttons.
- **M7.7** Info-Panel.
- **M7.8** Adaptive Qualität (Frame-Budget).

## Testgrenzen (Startwerte)

Reißt ein Wert eine Grenze: Messwert hier eintragen, Grenze bis 2× anheben; darüber hinaus Question-Card.

| Inkrement | Tests |
|---|---|
| M7.1 | `lazyTextureIds`: Übersicht → keine; Jupiter → Io, Europa, Ganymed, Kallisto (nur Körper mit Textur); Erde → Mond; Pluto → Pluto + Charon; Ceres → Ceres; zweiter Aufruf mit `loaded` → leer; Planeten/Sonne nie lazy. Browser: beim Start werden keine `usgs_*`/`2k_moon.jpg` angefragt, nach Fokus Jupiter genau die 4. |
| M7.2 | Tint-Luma von Io/Titan = 1 ± 1e-6, Kanalverhältnis wie Grundfarbe (± 1e-6); `#9a9a9a` → (1, 1, 1) ± 1e-6; Daten: `tintTexture` genau bei `usgs_*` außer Triton. Screenshot Io/Titan. |
| M7.3 | `isOccludedByRing`: Label hinter dem Ring verdeckt; Strahl durch die Lücke innen bzw. außerhalb nicht; Ring hinter dem Label nicht; Strahl parallel nicht. Picking: unsichtbarer Ring wird nicht getroffen, sichtbarer schon. |
| M7.4 | `declutter`: Planet schlägt Sonne, Fokus schlägt Planet, Ergebnis ohne Überlappung (inkl. 4 px), nicht überlappende bleiben alle sichtbar, verborgene Eingaben blockieren nichts. Screenshot Übersicht Desktop + Handy. |
| M7.5 | `pickScreen`: Label vor Raycast-Treffer, Label höherer Priorität gewinnt, Toleranz 24 px greift bei 20 px und verfehlt bei 30 px, nächster Körper gewinnt, Körper hinter der Kamera ignoriert; `isClick` 10 px Touch / 5 px Maus. Browser: Drag ab einem Label dreht die Kamera. |
| M7.6 | `panelState`: < 600 px zu, ≥ 600 px offen; Toggle; Auswahl schließt die Liste; Esc schließt beide. Browser 390×664: eingeklappt verdeckte Fläche < 10 %; Screenshot. |
| M7.7 | `infoRows`: Erde Umlauf 365,25 ± 0,1 d, Sterntag 23,93 ± 0,01 h; Mond „gebunden“, Umlauf 27,3 ± 0,1 d; Venus „rückläufig“; Sonne ohne Bahnzeilen; Asteroid „geschätzt“; Formatierung (3 signifikante Stellen, km unter 0,01 AU). Screenshot Desktop + Handy. |
| M7.8 | `adaptQuality`: bleibt bei 16 ms, steigt bei 30 ms nach einem 2-s-Fenster, ignoriert die ersten 3 s und Intervalle > 250 ms, wartet 3 s nach einem Wechsel, bleibt auf Stufe 4. Frame-Zeit SwiftShader 1280×720 (Median 200 Frames) vorher/nachher im PR. |
