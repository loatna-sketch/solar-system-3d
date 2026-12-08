# ADR 0002: Maßstab real ↔ komprimiert, Präzision (M5)

**Status:** accepted (M5.1–M5.3 umgesetzt)

## Kernbefund

Three.js berechnet `modelViewMatrix = camera.matrixWorldInverse × object.matrixWorld` auf der CPU in double;
erst das (kamerarelative) Ergebnis geht als float32 an die GPU. Meshes zittern daher auch weit weg vom Ursprung nicht.
Probleme im realen Maßstab (1 AU = 8 Einheiten, Neptun-Radius ≈ 1,3e-4 … 1,3e-3):

| Problem | Lösung |
|---|---|
| Bahnlinien-Vertices heliozentrisch in float32 (Fehler ≈ 1 % R_Neptun) | Vertices relativ zu einem Anker nahe der Kamera, `line.position = anker` (M5.3) |
| 256 Segmente → Sagitta beim Neptun ≈ 13 R, Linie verfehlt den Planeten | 4096 Segmente → Sagitta < 0,1 R für alle Planeten (M5.3) |
| near/far, min/max-Zoom fest verdrahtet | near 1e-7, far 1e4 (Log-Tiefenpuffer); Zoom-Grenzen aus dem Maßstab (M5.1 ✓) |

Floating Origin im engeren Sinn (kamerarelatives Rendern: Szene-Root und Kamera vor dem Render um −cameraWorld verschieben)
wird erst nötig, wenn Shader `modelMatrix`/`viewMatrix`/`cameraPosition` nutzen (M4: Atmosphäre, Schatten) → M5.3.

## Inkremente

- **M5.1 ✓** Spike + Maßstab als Laufzeitzustand: `REAL`, `blendScale` (Log-Raum), Radius über `root.scale` (Kugel und Ringe in Körperradien),
  `CameraController.rescale`, Flug-Zielabstand pro Frame, sofortiges Umschalten (Taste M / Button).
- **M5.2 ✓** Animierter Übergang (~2 s) über `blendScale(COMPRESSED, REAL, t)`: pro Frame Radien, Bahnlinien
  (8 × N × `toScene`), `rescale` mit Radius-Verhältnis zum Vorframe. Tests: Abstand/Radius bleibt konstant.
  Umgesetzt: `scaleTransition.ts` (linearer Fortschritt, geglätteter Wert, Umkehr ohne Sprung, Dauer 0 bei
  `prefers-reduced-motion`); Bahnlinien-Puffer werden in-place aktualisiert.
- **M5.3 ✓** Präzision: `anchorPoints` (`scene/orbitAnchor.ts`), Anker = `controls.target`, Neubau bei Maßstabswechsel und wenn das Ziel > 1000 R
  (Fokusradius) vom Anker abdriftet; 4096 Segmente (max. Sagitta 0,054 R Neptun, Uranus 0,033, Mars 0,020, übrige < 0,01).
  `renderWithOrigin()` entfällt: kein Shader nutzt Weltkoordinaten (erst bei M4-Atmosphäre/Schatten nötig).

## Spike-Ergebnis (M5.1, Playwright/SwiftShader, 1000×650)

- Mesh-Jitter: Planetenmittelpunkt beim Drehen um das Target – Streuung ≤ 1,5 px bei Erde und Neptun,
  in beiden Maßstäben gleich (Ursache: wandernde Terminator-Kante, kein Präzisionsfehler). → kein FO für Meshes nötig.
- Bahnlinie bei Neptun (real, Fokus) nicht sichtbar – bestätigt das Sagitta-Problem → M5.3.
- near = 1e-7 auch im komprimierten Maßstab ohne Tiefenartefakte.
- Reale Übersicht: Labels der inneren Planeten überlappen (erwartet; ggf. M7).
- Bekannte Einschränkung: Panning und sofort M → OrbitControls-Damping wendet den Rest-Pan noch einige Frames
  in alten Einheiten an (Target driftet kurz). Kamera/Target selbst werden beim Umschalten um den Fokus skaliert.

## M5.3-Befund (Playwright/SwiftShader, Fokus Neptun, real)

- Mit Anker ist die Bahnlinie sichtbar und läuft durch den Planeten (vorher gar nicht sichtbar).
- Offen: Die Linie bricht teils an Vertices ab (Segmente ≈ 280 R lang, Kamera nur wenige 10 R entfernt; Abbruch hängt vom Zeitpunkt ab,
  auch mit `depthTest: false`, also nicht der Tiefentest). Vermutung: Clipping sehr langer Segmente in SwiftShader – auf echter GPU prüfen
  (Nutzerurteil). Falls real: Segmente nahe der Kamera unterteilen oder `Line2`/Mesh-Linien.
