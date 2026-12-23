# ADR 0009: Realistische Raumsonden-Modelle (M12)

**Status:** accepted (Plan 2026-12-21)

## Kernbefund

Alle Werte stammen aus der Plan-Session (GLBs im Speicher ausgewertet, Build mit `vite build`, Stand `main` nach M11.6).

- **Quellen:** Für alle sieben Sonden gibt es GLBs von NASA auf `assets.science.nasa.gov`. Dieser Host und `science.nasa.gov` sind seit M11.2
  freigegeben, eine Host-Card ist nicht nötig. NASA nennt die Modelle „free to download and use“ und verweist auf die NASA Images and Media Usage Guidelines.

  | Datei → Sonden | Quelle (unter `https://assets.science.nasa.gov/content/dam/science/`) | Credit | Roh | Dreiecke | Antennenachse | Reichweite |
  |---|---|---|---|---|---|---|
  | `voyager` → Voyager 1/2 | `psd/solar/2023/09/v/Voyager.glb` | NASA/VTAD | 3,13 MB | 20 390 | +Y | 15,5 m |
  | `pioneer` → Pioneer 10/11 | `cds/3d/resources/model/pioneer-10/Pioneer%2010.glb` (Draco) | NASA (Seite nennt keinen) | 2,05 MB | 8 189 | −Z | 6,8 m |
  | `new-horizons` | `psd/solar/2023/09/n/New_Horizons.glb` | NASA/VTAD | 3,29 MB | 8 280 | +Y | 1,9 m |
  | `cassini` | `psd/solar/2023/09/c/Cassini.glb` | NASA/VTAD | 5,85 MB | 26 020 | +Y | 11,2 m |
  | `juno` | `psd/solar/2023/09/j/Juno.glb` | NASA/VTAD | 9,19 MB | 19 496 | +Y | 11,5 m |

  VTAD = NASA Visualization Technology Applications and Development. Seiten: `science.nasa.gov/resource/{voyager,new-horizons,cassini,juno}-3d-model/`
  und `science.nasa.gov/3d-resources/pioneer/`.
- **Maße:** Die Modelleinheit ist ≈ 1 m (Antennendurchmesser auf ≈ 10 % real). „Reichweite“ ist der größte Abstand eines Vertex vom Modellursprung
  (Ausleger, Solarpaneele). Die Antennenachsen sind aus der Geometrie abgeleitet und **nicht gerendert**; Pioneer −Z ist am unsichersten
  (M12.3 prüft per Screenshot).
- **Größe:** Fast alles sind PNG-/JPG-Texturen bis 1024². Mit ≤ 26 000 Dreiecken je Modell und nur einem sichtbaren Modell ist die Geometrie unkritisch.
- **Material:** Die Folien (`foil_*`) von Cassini, Juno und New Horizons haben `metallic = 1`. Ohne Environment-Map sind solche Flächen unter einer
  Punktlichtquelle bis auf Glanzlichter schwarz. MetallicRoughness-Texturen hat keine der fünf Quellen.
- **Hilfswürfel:** Voyager, New Horizons, Cassini und Juno enthalten einen transparenten 1-m-Würfel (Knoten `_root`, Material `clear`/`transparent`).
- **Startkosten:** Die Gruppe `three` in `vite.config.ts` erfasst auch `three/addons`. Ein dynamischer Import des Loaders landet deshalb trotzdem im Start-Chunk:

  | Variante (gzip) | three-Chunk (Start) | lazy |
  |---|---|---|
  | heute | 144,0 KB | – |
  | `import()` ohne Änderung an `vite.config.ts` | 171,3 KB | – |
  | `import()`, Loader-Dateien aus der Gruppe genommen | 151,0 KB | `GLTFLoader` 13,6 KB + Meshopt 7,2 KB |

  Die restlichen +7 KB sind three-Core-Klassen, die nur der Loader braucht.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Größe | Einheitlich 4 m = Pseudo-Radius 1000 km, Ausleger ragen heraus (User-Entscheidung). Die Größenverhältnisse der Sonden stimmen. |
| Schattenseite | Leichtes Eigenleuchten nur am Modell, Startwert 8 % (User-Entscheidung). |
| Eigenrotation | Keine (User-Entscheidung). |
| Huygens | Am Cassini-Modell sichtbar bis zur Abtrennung am 2004-12-25, danach ausgeblendet (User-Entscheidung). |
| Kompression | Meshopt (Decoder 7,2 KB gzip) statt Draco (wasm 286 KB roh), Texturen als WebP. |
| Laden | Erst beim Fokus auf die Sonde. Die optimierten GLBs liegen im Repo, zur Laufzeit gibt es keinen Zugriff auf NASA-Hosts. |
| Licht/Material | PBR, nur die Sonne und das vorhandene Umgebungslicht, keine Environment-Map; Metallic gedeckelt. |
| Ausrichtung | Hauptantenne zur **angezeigten** Erde (Szenenposition), Rollwinkel nach Ekliptik-Nord. |

## Regeln & Startwerte

R = `sceneRadius(CRAFT_FOCUS_RADIUS_KM)` (ADR 0005). Fokus, Flugabstand (6 R), Zoomgrenze (1,5 R) und Picking bleiben unverändert.

### Assets (`scripts/build-models.mjs`, M12.1)
- Das Skript lädt die fünf Quellen, entfernt den Hilfswürfel und schreibt `public/models/<datei>.glb`. Schritte: `dedup`, `prune`, `flatten`, `join`,
  `weld`, `reorder`, `quantize`, Meshopt (`EXT_meshopt_compression`). Texturen ≤ 1024² als WebP (`EXT_texture_webp`), q 82, Normalmaps q 90.
- Metallic auf ≤ 0,3 und Roughness auf ≥ 0,4 begrenzen.
- Cassini: Die Knoten `foil_gold_h` und `huygens_strip` heißen in der Ausgabe `huygens_foil` und `huygens_strip`. Sie werden nicht mit anderen Netzen
  verbunden (z. B. `join({ keepNamed: true })`, übrige Knoten ohne Namen).
- Werkzeuge: `@gltf-transform/{core,extensions,functions}` 4.5.1, `meshoptimizer`, `draco3dgltf` (liest nur die Pioneer-Quelle) und `sharp`. Sie werden per
  `npm i --no-save` mit exakten Versionen im Skriptkopf installiert, `package.json` und CI bleiben unverändert.
- Budget: je GLB ≤ 700 KB, zusammen ≤ 2,5 MB. Reißt ein Modell die Grenze, kommen dessen Texturen auf 512².

### Laden und Anzeigen (`src/scene/spacecraftModel.ts`, M12.2)
- Tabelle Sonden-ID → `{ file, antenna, rollRef, reachM }`: `antenna` aus dem Kernbefund, `rollRef` = +Z (Pioneer: +Y), `reachM` = Reichweite.
- Der Cache lädt je Datei höchstens einmal und bekommt den Loader injiziert (Tests ohne Netz). `GLTFLoader` und `meshopt_decoder.module.js` kommen nur
  per `import()`. In `vite.config.ts` nimmt die Gruppe `three` `loaders/GLTFLoader`, `libs/meshopt*`, `utils/BufferGeometryUtils` und `utils/SkeletonUtils` aus.
- **Auslöser:** Fokus auf die Sonde (auch per `?focus=`), nicht erst das Ende des Flugs.
- **Sichtbar**, wenn die Sonde fokussiert und das Modell geladen ist und der Kameraabstand < 60 R beträgt (≈ 26 px bei 720 px Höhe). Alle anderen Sonden
  bleiben Marker: Komprimiert ist R = 0,16 Einheiten, Mimas hat 0,05.
- Das Modell ist Kind des Markers (`obj.root`) und damit in Sandbox und außerhalb der Abdeckung automatisch aus. Den Punkt blendet
  `marker.material.visible = false` aus. `root.visible = false` ginge nicht, es würde Label und Modell mit ausblenden.
- Label: `label.position.y = 0,7 · R · k`, solange das Modell sichtbar ist, sonst 0. `updateLabelVisibility` rechnet `label.position` schon ein.
- **Skalierung** `modelScale` = R/4 · k mit k = clamp(0,9 · h / (reachM/4 · R), 0,01, 1). h ist der Szenenabstand der Sonde zur Oberfläche des
  Begegnungskörpers; ohne dargestellte Begegnung gilt k = 1. Grund: Komprimiert schnitte Juno Jupiter unterhalb von ≈ 2,5 Jupiterradien. Real greift die
  Grenze praktisch nie. Monde und Ringe zählen nicht (YAGNI).
  Gemessen in M12.2: Mit Untergrenze 0,02 ragte das Modell an der engsten Annäherung in den Körper (Juno/Jupiter 1,04 · h, Cassini/Venus 1,25 · h),
  daher 0,01. Der Punkt bleibt zusätzlich zum Modell sichtbar, solange der Kameraabstand ≥ 60 R · k ist; sonst verschwände eine stark verkleinerte Sonde.
- **Fehler** (Netz, Decoder, WebP): `console.warn`, der Marker bleibt, der nächste Fokus versucht es neu. Wechselt der Fokus während des Ladens, geht das
  Modell nur in den Cache.
- Bis M12.3 steht das Modell in fester Lage (Identität).

### Ausrichtung (M12.3)
- `antennaQuaternion(antenna, rollRef, toEarth, out)`, rein: dreht `antenna` exakt auf `toEarth` und `rollRef` so nah wie möglich an Szene-+Y (Ekliptik-Nord).
  Sind `toEarth` und +Y parallel (Kreuzprodukt < 1e-6), gilt +X als Ersatz. Ist |`toEarth`| = 0, bleibt die letzte Ausrichtung.
- `toEarth` = Szenenposition der Erde − Szenenposition der Sonde. Im realen Maßstab ist das exakt; komprimiert zeigt die Antenne auf die sichtbare Erde.
- Die Sonnenseite stimmt ohne weiteres Zutun, die Punktlichtquelle steht im Ursprung.
- Knoten `huygens_*` sind sichtbar, solange jd < 2453364,5 (2004-12-25 00:00 UTC).
- **Vereinfachung:** Reale Lagemanöver fehlen (Cassini drehte sich zum Beobachten, Juno richtet sich auf seinen Bahnen auch nach der Sonne, New Horizons
  schwenkte bei Pluto). Der Rollwinkel ist eine Konvention, keine Messung.
- Zeigt eine Antenne im Screenshot falsch herum, wird das Vorzeichen in der Tabelle korrigiert und hier vermerkt (keine Card).
- **Geprüft in M12.3** (jedes Modell orthografisch von ±Antennenachse und von der Seite gerendert): Alle Achsen aus dem Kernbefund stimmen, auch
  Pioneer −Z (Hohlseite der Schüssel mit Speisehorn zeigt nach −Z, Bus auf der Rückseite). Nichts korrigiert. Größter Winkelfehler
  Antenne–Erdrichtung 6·10⁻¹⁶ rad (7 Sonden, je 21 Zeitpunkte, beide Maßstäbe, heliozentrischer Pfad). Render: `docs/screenshots/m12-3-axes.png`, je Zeile Voyager, Pioneer, New Horizons,
  Cassini, Juno; Spalten von +Antennenachse, von −Antennenachse, von der Seite (Antenne nach rechts).

### Look und Info (M12.4)
- Eigenleuchten je Material: `emissiveMap = map`, `emissive = color`, `emissiveIntensity = 0,08`.
- Info-Zeile bei Sonden: „3D-Modell“ / „NASA (nicht maßstäblich)“.
- Look-Card mit Screenshots aller fünf Modelle: Sonnen- und Schattenseite, komprimiert und real. Ohne neuen Plan änderbar: Eigenleuchten 0–0,2,
  Metallic-Deckel 0–0,6 (Assets neu bauen), Bezugslänge 3–6 m.
- **Umgesetzt in M12.4:** `applySelfGlow` beim Laden (einmal je Datei). Screenshots: `docs/screenshots/m12-4-compressed.png`, `m12-4-real.png`
  (Kameraabstand 9 R), `m12-4-info.png`.

## Inkremente

| # | Neues Konzept | Plan |
|---|---|---|
| M12.1 | Asset-Pipeline: fünf optimierte GLBs im Repo | auto |
| M12.2 | Lazy-GLB beim Fokus mit Marker-Fallback | auto |
| M12.3 | Ausrichtung: Antenne zur Erde, Huygens | auto |
| M12.4 | Look (Eigenleuchten) und Info-Zeile | auto + card (Look) |

Die Reihenfolge ist fest. Die Seite bleibt nach jedem Schritt benutzbar: Nach M12.1 liegen nur Dateien bereit, ab M12.2 sieht man die Modelle.

## Testgrenzen (Startwerte)

Reißt ein Wert eine Grenze: Messwert hier eintragen, Grenze bis 2× anheben; darüber hinaus Question-Card.

| Inkrement | Test | Grenze |
|---|---|---|
| M12.1 | Dateigröße je GLB / zusammen | ≤ 700 KB / ≤ 2,5 MB |
| M12.1 | Dreiecke gegen die Quelle (Tabelle) | ± 1 % |
| M12.1 | Meshopt und WebP in `extensionsUsed`, kein Draco, keine externen URIs, Bilder ≤ 1024² | – |
| M12.1 | Metallic ≤ 0,3, Roughness ≥ 0,4 für alle Materialien; Knoten `huygens_*` nur in Cassini | – |
| M12.2 | Jede der sieben Sonden-IDs aus `index.json` hat einen Eintrag, die Datei existiert | – |
| M12.2 | Ohne Fokus kein Ladevorgang; je Datei einmal (Voyager 1 → 2 lädt nicht neu); Fehler → Marker sichtbar, nächster Fokus lädt erneut | – |
| M12.2 | Sichtbar bei 59 R, nicht bei 61 R; nicht fokussierte Sonde bleibt Marker | – |
| M12.2 | k = 1 ohne Begegnung; Juno im Perijovium (komprimiert) reachM/4 · R · k < h; k ≥ 0,01 | – |
| M12.2 | Build: `GLTFLoader` in eigenem dynamischem Chunk, von keinem Start-Chunk statisch importiert | – |
| M12.2 | `measure-start.mjs`: kein `.glb` und kein Loader-Chunk beim Start; three-Chunk gegen heute (gzip) | ≤ +10 KB |
| M12.3 | Antennenachse · Erdrichtung, alle Modelle, beide Maßstäbe | > 1 − 1e-9 |
| M12.3 | Quaternion normiert, stetig bei kleiner Drehung der Erdrichtung, ohne NaN im entarteten Fall und bei Abstand 0 | \|q\| = 1 ± 1e-12 |
| M12.3 | Huygens am 2004-12-24 sichtbar, am 2004-12-26 nicht; andere Sonden unberührt | – |
| M12.4 | Eigenleuchten auf Materialien mit und ohne Textur; Info-Zeile bei allen Sonden | – |

Browser-Check ab M12.2: `?focus=cassini&t=2004-07-01T00:00:00Z` in beiden Maßstäben ohne Konsolenfehler, dazu einmal mit blockiertem `*.glb` (der Marker bleibt).

## Verworfen

- **Draco:** Der Decoder ist rund zehnmal so groß wie der von Meshopt, bei ≤ 26 000 Dreiecken ohne Nutzen.
- **Environment-Map:** Das Licht soll nur von der Sonne kommen; der gedeckelte Metallic-Wert löst das Problem der schwarzen Folien.
- **Modelle für alle Sonden gleichzeitig:** Komprimiert wären sie größer als kleine Monde, und der Ladevorteil wäre weg.
- **LOD-Stufen, Polygon-Reduktion:** YAGNI bei einem sichtbaren Modell mit ≤ 26 000 Dreiecken.
- **Ganzes Modell in den Pseudo-Radius einpassen, je Sonde bildfüllend:** User-Entscheidung für den einheitlichen Maßstab.
- **Schau-Rotation:** User-Entscheidung; bei Zeitraffer nicht sinnvoll an die Simulationszeit koppelbar.
- **Picking auf dem Modell-Mesh:** Das Modell ist nur bei der ohnehin fokussierten Sonde sichtbar.
- **Laden vom NASA-Host zur Laufzeit:** Abhängigkeit von fremden URLs und CORS, Rohgröße bis 9 MB.

## Nachtrag M12.5: freie Sicht auf die Sonde (User-Entscheidung: Transparenz)

- Bei fokussierter Sonde wird jeder Körper, der die Sicht verstellt oder sie umschließt, auf 25 % Deckkraft gesetzt (Ringe mit); das Label der Sonde bleibt sichtbar. Kriterium: Strecke Kamera → Sonde näher an der Körpermitte als Radius + halber Pseudo-Radius, bzw. Schnitt mit der Ringscheibe (`scene/occluderFade.ts`).
- Die Kamera wird nicht umgelenkt (verworfen: Ausweich-Drehung – mehr Zustand, überschreibt die Nutzerperspektive, hilft nicht, wenn die Sonde in der Kugel steckt).
