# ADR 0013: Homebase und Himmel von der Erde (M16)

**Status:** accepted (Plan 2026-12-27)

## Kernbefund

Gemessen in der Plan-Session (Horizons-API, `astronomy-engine`, npm-Pakete, vorhandene Textur), Stand `main` nach M15.4.

- **Die vorhandene Erdorientierung reicht nicht.** `orientationEcliptic` (IAU, fester Pol) liegt bei Azimut/Höhe bis **0,6°** neben Horizons.
  Mit Sternzeit, Präzession und topozentrischer Parallaxe bleibt (3 Orte, 6 Zeitpunkte 1950–2050, 9 Körper):

  | Körper | größter Fehler |
  |---|---|
  | Sonne, Mond, Merkur, Venus, Mars, Uranus, Neptun | 0,008–0,025° |
  | Jupiter | 0,098° |
  | Saturn | 0,158° |
  | Mond ohne Parallaxe | 0,97° |

- **Auf- und Untergang** gegen `astronomy-engine` (4 Orte inkl. 69,65° N, 40 Zeitpunkte): Median 1–12 s, größter Fehler Sonne 4 s, Mond 64 s,
  Venus 18 s, Mars 15 s, Jupiter 78 s, Saturn 98 s. „Kein Auf- oder Untergang“ stimmt in allen Fällen überein. Rechenzeit 1,3 ms je Körper.
- **Maßstab:** Komprimiert sind die Richtungen von der Erde aus falsch, weil nur der Abstand zur Sonne gestaucht wird. Im realen Maßstab stimmen sie,
  zu sehen wären aber nur Punkte unter 1 px. Marker, Boden, Horizont und Sterne sind in jedem Fall neu.
- **`2k_stars_milky_way.webp` ist galaktisch ausgerichtet**, Süden oben: l = 360° · (0,5 − x/W), b = 180° · (y/H − 0,5). 16 helle Sterne liegen
  auf 1 px genau dort. Als Bild ist die Karte damit **gespiegelt**, auch im Hintergrund der Weltraumansicht (dort bisher „kosmetisch“, nicht Teil von M16; behoben in M15.6).
  Ohne Einzelsterne (Medianfilter 9 px, 1024 × 512) bleibt eine sehr dunkle Karte (Maximum 45 von 255, 2,4 KB).
- **Daten aus npm** (`registry.npmjs.org` ist erreichbar, CDS und GeoNames direkt nicht):

  | Paket | Lizenz | Inhalt | gzip |
  |---|---|---|---|
  | `d3-celestial` 0.7.35 | BSD-3-Clause | 5044 Sterne ≤ 6 mag (RA/Dec J2000, mag, B−V) | 49 KB |
  | `d3-celestial` 0.7.35 | BSD-3-Clause | Linien und deutsche Namen von 88 Sternbildern (89 Label-Orte, die Schlange hat zwei); 99,9 % der 757 Linienpunkte < 0,02° an einem Katalogstern | 9 KB |
  | `all-the-cities` 3.1.0 | Code MIT, Daten GeoNames CC BY 4.0 (Stand 2020) | Ortsauswahl laut Regel unten, ≈ 3200 Orte | ≈ 37 KB |
  | `tz-lookup` 6.1.25 | CC0 | Zeitzone zu Koordinaten, nur im Skript | – |

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Umschalten | Gleiches Fenster, **eigene Szene**, dynamisch geladen (User-Entscheidung). Knopf „Himmel“ und Taste `V`, Blende 0,3 s (reduced motion: sofort). Maßstab, Fokus und Kamera der Weltraumansicht bleiben unverändert. |
| Ortseingabe | **Ortsliste mit Suche**, Koordinaten, Browser-Geolocation nur auf Klick (User-Entscheidung). |
| Tageslicht | **Einfacher Farbverlauf** nach Sonnenhöhe, abschaltbar (User-Entscheidung). |
| Sternhimmel | **Katalog, Namen, Sternbilder** (abschaltbar) und Milchstraße aus der vorhandenen Textur (User-Entscheidung). |
| Teilen-Link | `view=sky` und Zeit, **nie der Standort** (User-Entscheidung). |
| Name | Der Standort heißt „Homebase“. „Home“ (`Pos1`) setzt die Ansicht zurück (Himmel aus), die Homebase bleibt. |
| Zeit | Das Himmels-Panel zeigt Ortszeit, das Zeitpanel bleibt UTC. |

**Nicht enthalten:** Satelliten (Ort nur ungefähr, ADR 0011), Zwergplaneten, Kometen, Geländehorizont, Lichtverschmutzung, Eigenbewegung der Sterne.

## Regeln & Startwerte

### Koordinaten (`src/sim/sky.ts`, M16.1)
- Rein, ohne Three.js. Kette: ekliptikal J2000 → äquatorial J2000 (Schiefe `OBLIQUITY_J2000_DEG`) → Präzession → Nutation → Sternzeit → Horizont.
- Präzession IAU 1976, T = (jd − 2451545) / 36525, Winkel in Bogensekunden:
  ζ = 2306,2181 T + 0,30188 T², z = 2306,2181 T + 1,09468 T², θ = 2004,3109 T − 0,42665 T². v_Datum = Rz(−z) · Ry(θ) · Rz(−ζ) · v_J2000.
- Ortssternzeit in Grad: 280,46061837 + 360,98564736629 · (jd − 2451545) + 0,000387933 T² + Länge (Ost positiv). ΔT entfällt.
- Nutation (M16.9, User-Entscheidung 2026-12-28): die vier größten Glieder von IAU 1980, dazu die Sternzeit um Δψ · cos ε (scheinbar). Aberration und Lichtlaufzeit entfallen weiter.
- `equatorialToHorizon(jd, site)` liefert die 3×3-Drehmatrix J2000-äquatorial → (Ost, Zenit, Süd). Die Sterngruppe und die Körper nutzen dieselbe.
- `horizontalOf(...)` liefert Azimut (Nord 0°, Ost 90°), geometrische Höhe und Abstand. Der geozentrische Vektor (aus `heliocentricPositions`,
  `sim/system.ts`) wird um den Beobachterort auf dem Ellipsoid vermindert (a = 6378,137 km, f = 1/298,257, Höhe 0 m).
- `refractionDeg(h)` nach Sæmundsson: 1,02′ / tan(h + 10,3 / (h + 5,11)), h auf ≥ −1° begrenzt. Gilt für die angezeigte Höhe der Körper, immer.
  Sterne, Linien und Milchstraße bleiben ohne Refraktion (Fehler am Horizont ≤ 0,5°).
- Fixture `horizons-sky.json`: `node scripts/fetch-horizons.mjs sky`, `EPHEM_TYPE=OBSERVER`, `QUANTITIES=4`, `APPARENT=AIRLESS`, `TIME_TYPE=UT`,
  Orte Greenwich (0; 51,4779), Kapstadt (18,4775; −33,9344), Äquator (−78,45; 0), JD 2433282,6 · 2451545,3 · 2460676,7 · 2461400,4 · 2461500,9 ·
  2469807,6: 162 Werte.

### Ansicht (`src/sky/`, M16.2)
- Szene: x = Ost, y = Zenit, z = Süd; Richtungen auf Radius 100; Boden = untere Halbkugel `#0b0f0c`, Horizontlinie `#5a6b5a`, Labels N, NO, O, SO, S, SW, W, NW.
- Kamera im Ursprung. Start: Azimut 180° (Südhalbkugel 0°), Höhe 15° (Horizont im unteren Drittel), vertikaler Bildwinkel 60°, Handy hochkant 75°.
  Ziehen bewegt den Himmel mit dem Finger, Höhe auf −10…89,9° geklemmt; Rad/Pinch 5–100°.
- Sonne, Mond, Merkur bis Neptun: 6-px-Punkte in `color` mit Label (bis M16.5/M16.7). Unter dem Horizont weder Punkt noch Label.
- **Trennung von der Weltraumansicht:** Die Ebene `#sky-layer` liegt über dem Canvas, trägt einen eigenen `CSS2DRenderer` und fängt alle Zeigerereignisse.
  Ein `keydown`-Listener auf `window` in der Capture-Phase stoppt alle Tasten außer Leertaste, `Pos1`, `V`, `Esc` (Eingabefelder unberührt).
  Picking, Körperliste, `M`, `H`, `N` brauchen so keine Sonderregeln. `Esc` schließt zuerst ein offenes Formular, dann den Himmel.
- **Hauptschleife** im Himmel: Qualität, `tick`, Zeitpanel, Ereignisliste, URL, `sky.update(jd)`, `sky.render()` (direkt über den Renderer, ohne Composer).
  Beim Verlassen `onTimeJump()`. Ereignis-Sprünge setzen in M16.2 nur die Uhr, die Auswahl wirkt nach der Rückkehr.
- **Panel:** `#sky-panel` liegt in `#body-panel`. Die Klasse `sky` am `body` blendet dort alles andere aus, dazu `#info-panel`, Maßstab- und Sandbox-Zeile.
  `≡`, `⏱` und die Regeln aus M7.6 und M13.8 gelten dadurch unverändert. Die HUD-Zeile wechselt den Text.
- **Zeit:** Schaltet der User ein und die Uhr läuft, springt sie auf jetzt (User-Entscheidung 2026-12-27: die Weltraumansicht läuft mit Wochen je Sekunde,
  der Himmel zeigte sonst ein beliebiges Datum). Eine pausierte Uhr und die Zeit eines Links bleiben.
- **Tempo:** Beim Einschalten durch den User Echtzeit (User-Entscheidung 2026-12-27, vorher „1 Minute/s“: eine Stunde je Minute), beim Verlassen das vorige Tempo. Stufen über „1 Stunde/s“ sind im Himmel gesperrt
  (der Himmel würde flackern); ein Link mit höherem Tempo wird darauf begrenzt.
- **Verfügbarkeit:** nur Sonnensystem. In der Sandbox ist der Knopf gesperrt, mit `sandbox=1` oder `system=` wird `view=sky` ignoriert.
- **Laden:** `import()` beim ersten Einschalten (wie der GLB-Loader). Ladefehler: Hinweis im Panel, die Weltraumansicht bleibt.

### Homebase (`src/ui/homebase.ts`, M16.3)
- `localStorage['homebase']` = `{ v: 1, name, lat, lon, tz }`, Breite/Länge auf 0,01° (≈ 1 km) gerundet. Ungültiger Inhalt, andere Version oder gesperrter
  Speicher → Beispielort „Wien (Beispiel)“ (48,21; 16,37; `Europe/Vienna`), der nicht gespeichert wird. Nur „Speichern“ und „Löschen“ im Panel ändern den Schlüssel.
- Formular: Breite −90…90, Länge −180…180, Komma oder Punkt, Ost und Nord positiv. „Standort verwenden“ ruft `navigator.geolocation` nur nach dem Klick auf;
  Ablehnung oder Fehler zeigen einen Text, der alte Ort bleibt. Hinweis im Formular: „Bleibt in diesem Browser, wird nie gesendet.“
- Zeitzone: aus der Ortsliste, sonst die des Browsers. Anzeige per `Intl.DateTimeFormat('de-AT')`, z. B. „Sa., 26.12.2026, 21:51 MEZ“.
- Der Standort steht weder in der URL noch in Konsole oder Fehlertexten.

### Ortsliste (`public/data/sky/places.json`, M16.4)
- `scripts/build-places.mjs` nutzt die Pakete als devDependencies (nicht ausgeliefert). AT, LI, DE, CH bekommen die Zone des Landes (`tz-lookup` irrt an Grenzen), Juárez `America/Ciudad_Juarez`. Auswahl: Österreich und Liechtenstein alle Orte des Datensatzes, DE/CH ab
  20 000 Einwohnern, übrige Welt ab 1 Mio.; Stadtteile (`PPLX`) entfallen. Felder: Name, Land, Breite, Länge (0,01°), Zeitzone (Index), Einwohner in Tausend.
- Deutsche Namen per Tabelle im Skript (Vienna → Wien, Munich → München, Prague → Prag, Rome → Rom, …), beide Schreibweisen sind suchbar.
- Doppelnamen bekommen in Österreich das Bundesland, sonst das Land. Sechs bleiben auch dann gleich (Katzelsdorf, Haag, Doppl, Eggendorf, Friedberg und Senden in DE): zusätzlich Koordinaten auf 0,1°.
- Suche: `normalize` aus `ui/bodySearch.ts`, „St.“ = „Sankt“, Präfix vor Teilstring, dann Einwohner, höchstens 8 Treffer. Die Liste lädt beim Öffnen des Formulars.

### Sterne und Milchstraße (M16.5)
- `scripts/build-sky.mjs` → `public/data/sky/stars.json` (flach: RA, Dec auf 0,001°, mag, B−V, dazu Namen ≤ 2 mag). `THREE.Points` in J2000-Richtungen.
- Durchmesser max(1,5; 6,5 − 1,1 · m) px, Deckkraft 1 bis 3 mag, dann linear auf 0,5 bei 6 mag. Farbe aus B−V (Stützstellen −0,3 `#aabfff`, 0 `#cad7ff`,
  0,6 `#fff4ea`, 1,2 `#ffd2a1`, 1,8 `#ffb56c`).
- Planeten mit derselben Größenregel, m = H + 5 · log10(r · Δ) ohne Phase: Merkur −0,4, Venus −4,4, Mars −1,5, Jupiter −9,4, Saturn −8,9, Uranus −7,2,
  Neptun −6,9; mindestens 3 px, damit Uranus und Neptun auffindbar bleiben.
- Milchstraße: `scripts/build-milky-way-sky.py` (Pillow: Medianfilter 9 px, 1024 × 512, Graustufen, Helligkeit × 5, danach Gauß 3 px, q 92) →
  `public/textures/milky-way-sky.webp`, Deckkraft 0,7 (Look-Card: so nah wie möglich am Himmel ohne Lichtverschmutzung). Kugelnetz mit Ecken aus (l, b) → `galacticToEquatorial` (`sim/galactic.ts`, transponierte Matrix),
  so ist die Spiegelung des Bildes ohne Sonderfall richtig. Bearbeitung in `ATTRIBUTION.md` vermerken (CC BY 4.0).

### Sternbilder (M16.6)
- Linien `#6f8fc0`, Deckkraft 0,25; Namen deutsch, `#8fa6c8`, 11 px. Sterne ≤ 2 mag (49) mit Namen, eingedeutscht: Wega, Arktur, Beteigeuze, Prokyon, Kapella,
  Atair, Kastor, Polarstern.
- Schalter „Sternbilder“ im Himmels-Panel, beim Start an, wird nicht gespeichert. Label-Rang: Körper > Himmelsrichtungen > Sterne (nach mag) > Sternbilder (seit M16.10 erweitert, s. u.), `declutter` aus `scene/labelLayout.ts`.

### Sonne und Mond (M16.7)
- Winkeldurchmesser aus Radius und topozentrischem Abstand, Anzeige mindestens 12 px (sonst wäre der Mond bei 60° ≈ 7 px groß).
- Mond: Kugel mit `2k_moon.webp`, Orientierung `orientationEcliptic` durch dieselbe Kette, gerichtetes Licht Mond → Sonne. Phase und Lage der Sichel
  folgen daraus ohne eigene Formel. Umgebungslicht 0,03 (Erdschein). Sonne: Scheibe `#fff4d6` mit Schein-Sprite.

### Tageslicht (`src/sky/daylight.ts`, M16.8)
- Lineare Übergänge nach geometrischer Sonnenhöhe:

  | Sonnenhöhe | Zenit | Horizont | Grenzhelligkeit |
  |---|---|---|---|
  | ≥ 10° | `#3d7cc9` | `#a9cdee` | −4,5 |
  | 0° | `#2b4a7a` | `#f0a868` | −4,5 |
  | −6° | `#10203f` | `#6b4a55` | 1 |
  | −12° | `#060c1c` | `#141c33` | 4 |
  | ≤ −18° | `#02040a` | `#05070d` | 6,5 |

- Sterne und Planeten schwächer als die Grenzhelligkeit verschwinden samt Label (Übergang 1 mag). Sonne und Mond bleiben. Linien und Milchstraße erscheinen ab −12° bis −18°.
- Schalter „Atmosphäre“, beim Start an, wird nicht gespeichert; aus = Nachtwerte. Kein Mondlicht, keine richtungsabhängige Dämmerung.
- Für die Grenzhelligkeit haben Merkur und Venus einen Phasenterm (Astronomical Almanac); sonst stünde Venus nahe der unteren Konjunktion mit −7,9 mag am Taghimmel. Die Punktgröße bleibt ohne Phase.
- Planeten zählen für die Grenzhelligkeit höchstens 6 mag: Neptun (7,9 mag) fiele sonst auch nachts weg, gegen die Regel oben („auffindbar“, M16.5).
- Die Kuppel liegt aufhellend („Screen“) über Sternen, Sonne und Mond (Luft davor): Die Nachtseite des Mondes hat am Tag die Farbe des Himmels statt Schwarz.

### Zusatzbeschriftung (`src/sky/extras.ts`, M16.10)
- Ekliptik J2000 als Großkreis, `#6f8fc0`, Deckkraft 0,2, erscheint wie die Sternbildlinien ab −12°. Ein Label: der Punkt der Linie nächst der Blickmitte, ≥ 3° über dem Horizont, mit Abstand min(6°, 0,1 · Bildwinkel) zu Sonne, Mond und Planeten.
- Deep-Sky aus `d3-celestial` (`dsos.6.json`, `public/data/sky/extras.json`): Andromeda-Galaxie, Orionnebel, Plejaden, Praesepe, Doppelsternhaufen im Perseus (h und χ gemittelt, 3,1 mag), Galaktisches Zentrum (l = b = 0, 5 mag nur für die Dämmerung; selbst nicht sichtbar, bezeichnet die helle Milchstraße im Schützen). M7, M8 und M13 entfallen (von Österreich aus tief bzw. an der Grenze). Ring-Symbol 9 px, verschwindet mit der Grenzhelligkeit.
- Polarstern: Vorrang vor allen Sternnamen, immer benannt (auch falls unter 2 mag).
- Schalter „Ekliptik“, „Deep-Sky“, „Polarstern“, beim Start an, nicht gespeichert. Label-Rang: Körper > Himmelsrichtungen > Sterne (Polarstern zuerst) > Deep-Sky > Ekliptik > Sternbilder.
- Tests: Positionen < 0,1° (M31/M42 < 0,5°), Rang, Schalter, kein Label unter dem Horizont, Budget.

### Auf- und Untergang, Liste (`src/sim/riseSet.ts`, M16.9)
- Nächster Auf- und Untergang ab jd: Raster 10 min über 2 Tage, dann Bisektion auf 1 s. Schwelle −34′, bei Sonne und Mond minus scheinbarer Radius (Oberrand).
- Ohne Treffer: „ganztägig sichtbar“ oder „ganztägig unter dem Horizont“ nach der aktuellen Höhe. Neu rechnen nach Ablauf, Zeitsprung, Rücklauf oder Ortswechsel,
  höchstens ein Körper je Frame.
- Gemessen (M16.9): Sonne in mittleren Breiten ≤ 5 s. In 69,65° N streift sie den Horizont; dort über alle Tage von fünf Jahren bis 40 s (31 von 2502 Ereignissen > 10 s), die Test-Stichprobe bleibt unter 10 s. Unter 10 s in jedem Fall wäre auch mit Aberration und ΔT nicht erreichbar (≈ 20 s).
- Tabelle im Himmels-Panel (9 Körper): „Mars · 23° SO · ↑ 18:42 · ↓ 07:10“ in Ortszeit, anderer Tag mit Datum. Fußzeile „± 2 min, flacher Horizont“.
- Tipp auf Zeile oder Körper (`pickScreen`, 8/24 px) dreht den Blick dorthin (0,6 s, reduced motion sofort) und markiert die Zeile. Unter dem Horizont nur markieren.
- Ereignis-Sprung im Himmel: Uhr wie bisher, höchstens „1 Minute/s“, Blick auf den Körper (Mondfinsternis: Mond, Sonnenfinsternis: Sonne).

### Budget
Startladung: keine neuen Dateien. Beim Einschalten: `public/data/sky/` zusammen ≤ 130 KB gzip, Milchstraße ≤ 60 KB.

## Inkremente

| # | Neues Konzept | Plan |
|---|---|---|
| M16.1 | Koordinatenkette + Fixture | auto |
| M16.2 | Himmelsansicht, Umschalten, Blicksteuerung | auto + card (Look/Gefühl) |
| M16.3 | Homebase: Koordinaten, Geolocation, Ortszeit | auto |
| M16.4 | Ortsliste mit Suche | auto |
| M16.5 | Sterne und Milchstraße | auto + card (Look) |
| M16.6 | Sternbilder und Namen | auto + card (Look) |
| M16.7 | Sonne und Mond in echter Größe, Mondphase | auto + card (Look) |
| M16.8 | Tageslicht | auto + card (Look) |
| M16.9 | Auf-/Untergang, Liste, Ereignisse | auto + card (Handy) |
| M16.10 | Ekliptik, Deep-Sky, Polarstern | auto + card (Look) |

Reihenfolge wie nummeriert. Harte Abhängigkeiten: M16.2 braucht M16.1, M16.3 bis M16.9 brauchen M16.2, M16.4 und M16.9 brauchen M16.3, M16.6 und M16.8 brauchen M16.5.

## Testgrenzen (Startwerte)

| Inkrement | Test | Grenze |
|---|---|---|
| M16.1 | Azimut/Höhe gegen Horizons (Winkelabstand) | < 0,03°; Jupiter < 0,15°; Saturn < 0,2° |
| M16.1 | Matrix orthonormal, Determinante +1; Himmelspol zu J2000 auf Höhe = Breite, Azimut Nord | < 1e-9; < 1e-6° |
| M16.1 | Refraktion bei −34′ hebt auf den Horizont; bei 90° ≈ 0 | ± 2′; < 0,1′ |
| M16.2 | Azimut/Höhe ↔ Szenenrichtung (N, O, S, W, Zenit), Klemmen, Zoomgrenzen; Start je Halbkugel | < 1e-9 |
| M16.2 | Tastenfilter; `view=sky` Roundtrip, ignoriert mit Sandbox/Exosystem; „Home“ → Himmel aus; Tempo-Deckel und Rückkehr | – |
| M16.2 | Browser 1280×800 und 390×780: Umschalten hin und zurück lässt Fokus, Maßstab, Kamera gleich; Klick und `M`/`H`/`N` wirken im Himmel nicht | keine Konsolenfehler |
| M16.3 | Roundtrip, Rundung, ungültiges JSON, falsche Version, Grenzen, Komma/Punkt, werfender Speicher | – |
| M16.3 | „Home“ und Zurücksetzen lassen den Schlüssel stehen; URL ohne Ort; Geolocation nie ohne Klick, Ablehnung behält den Ort | – |
| M16.3 | Ortszeit Wien im Jänner (MEZ) und Juli (MESZ), New York | exakt |
| M16.4 | „wien“, „vienna“, „münchen“, „st. pölten“; Rangfolge; Anzeigenamen eindeutig; Zeitzonen von `Intl` akzeptiert; Vaduz enthalten | – |
| M16.4 | Dateigröße; Ladefehler lässt Koordinaten nutzbar | ≤ 60 KB gzip |
| M16.5 | 5044 Sterne; Sirius (101,287°; −16,716°); Größe monoton; Polarstern-Höhe = Breite | < 0,01°; ± 1° |
| M16.5 | `galacticToEquatorial` kehrt `equatorialToGalactic` um; Sirius aus der Texturformel | < 1e-9°; < 0,3° |
| M16.6 | 88 Sternbilder, 89 Label-Orte, alle deutsch; Linienpunkte an Katalogsternen (< 0,1°) | ≥ 99 % |
| M16.6 | Rangfolge, Schalter, unter dem Horizont kein Label | – |
| M16.7 | Winkelgröße und beleuchteter Anteil gegen `astronomy-engine`; heller Rand zeigt zur Sonne; Mindestgröße | < 1 %; < 0,01; < 1° |
| M16.8 | Stützstellen exakt, stetig, Grenzhelligkeit monoton; mittags kein Stern; aus = Nachtwerte | – |
| M16.9 | Auf-/Untergang gegen `astronomy-engine`; Polartag und Polarnacht (69,65° N) | Sonne < 10 s; übrige < 120 s |
| M16.9 | Neuberechnung (Ablauf, Sprung, Rücklauf, Ort); Tabellentexte; Blickziel | – |

Nach M16.6 einmal von Hand: Himmel über Wien neben Stellarium (gleiche Zeit), Screenshot in den PR.

## Verworfen

- **Eigene Seite `himmel.html`** (wie die Galaxiekarte): am stärksten getrennt, aber Seitenwechsel und doppelte Verdrahtung von Uhr und Panels. User-Entscheidung.
- **Realer Maßstab erzwungen, Kamera in der vorhandenen Szene:** Die Richtungen stimmen, ein Kameraflug wäre möglich. Bahnlinien, Gürtel, Sonden, Labels und
  Kamerasteuerung bräuchten aber Sonderregeln, und die Himmelsobjekte müssten trotzdem neu gebaut werden.
- **Streuungs-Shader:** mehr Abstimmung und GPU-Last am Handy, für die Lernfrage nicht nötig.
- **Nur die vorhandene Sterntextur:** 0,18° je Pixel, beim Hineinzoomen unscharf, keine Namen.
- **Standort im Link**, auch gerundet: Der Wohnort stünde in Browserverlauf und Chats.
- **Online-Ortssuche:** würde Eingaben an Dritte senden.
- **`orientationEcliptic` genauer machen:** ändert die Weltraumansicht ohne sichtbaren Gewinn.
