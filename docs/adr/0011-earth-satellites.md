# ADR 0011: Weltraumteleskope und Erdsatelliten (M14)

**Status:** accepted (Plan 2026-12-24)

## Kernbefund

Gemessen in der Plan-Session (Horizons-API, NASA- und ESA-Seiten, Rechnung mit den Werten aus `scale.ts`), Stand `main` nach M13.6.

- **Eine eigene Erdnah-Skala ist nicht nötig.** Nur nach dem heliozentrischen Gesetz (`toScene`) lägen Satelliten in der vergrößerten Erdkugel. Nach dem
  vorhandenen Mondgesetz (`sceneMoonDistance`, ADR 0003) liegen alle außerhalb, in der richtigen Reihenfolge. Nur L2 geriete zu weit nach außen
  (R = Erdradius in der Szene = 0,332 Einheiten, komprimiert):

  | Objekt | Abstand zur Erdmitte | Mondgesetz | mit Zusatzregel (unten) |
  |---|---|---|---|
  | ISS | 6 793 km | 1,033 R | – |
  | Hubble | 6 860 km | 1,038 R | – |
  | GPS | 26 560 km | 2,04 R | – |
  | GEO | 42 164 km | 2,57 R | – |
  | Mond | 384 400 km | 7,77 R | – |
  | L2 | 1,20–1,75 Mio. km | 13,7–16,6 R (≈ 5,1 Einheiten) | 9,4–9,9 R (≈ 3,2 Einheiten) |

  Zum Vergleich: Die mittlere Marsbahn liegt 1,9 Einheiten außerhalb der Erdbahn, der Mond 2,6 Einheiten von der Erde.
- **Horizons-Abdeckung** (`ssd.jpl.nasa.gov`, Zentrum `500@399`):

  | Objekt | ID | Beginn | Ende |
  |---|---|---|---|
  | JWST | `-170` | 2021-12-25 | 2031-12-21 |
  | Euclid | `-680` | 2023-07-01 | 2031-10-05 |
  | Gaia | `-139479` | 2013-12-19 | 2125 (ab 2025-03-27 abgeschaltet, driftet von L2 weg) |
  | ISS | `-125544` | 1998-11-19 | 2027-01-22 |
  | Hubble | `-48` | 1990-04-25 | 2027-03-03 |
  | Chandra | `-151` | 1999-08-07 | 2027-06-02 |
  | TESS | `-95` | 2018-04-18 | 2028-06-07 |

  GPS war per Namenssuche nicht zu finden. Die Enden der Erdorbiter liegen nur Wochen bis Monate in der Zukunft.
- **Datengröße:** Geozentrisch, 12-h-Raster, dezimiert mit ε = 2e-3 · d: JWST 202 Punkte / 20 KB, Gaia 230 / 23 KB, Euclid 168 / 16 KB. TESS bräuchte 280 KB,
  Chandra 3,3 MB. ISS und Hubble sind als Spur aussichtslos (≈ 15 Umläufe je Tag).
- **Mittlere Elemente** (tägliche oskulierende Elemente, äquatorial, 2024-12-20…2026-12-20):

  | Objekt | a (Median, km) | e (min / Median / max) | i (min / Median / max) | Periode | Knotenrate | größter Knotenrest |
  |---|---|---|---|---|---|---|
  | ISS | 6 797 | 0,0001 / 0,0011 / 0,0025 | 51,5 / 51,6 / 51,8° | 1,549 h | −4,951°/d | 0,7° |
  | Hubble | 6 864 | 0 / 0,0012 / 0,0017 | 28,3 / 28,5 / 28,6° | 1,572 h | −6,806°/d | 7,4° |
  | Chandra | 80 802 | 0,757 / 0,815 / 0,871 | 45,7 / 53,5 / 59,0° | 63,50 h | −0,036°/d | 2,5° |
  | TESS | 242 327 | 0,366 / 0,460 / 0,600 | 53,0 / 56,3 / 58,1° | 329,8 h | −0,037°/d | 2,0° |

  Über die ganze Mission weicht der Knoten von einer Geraden bis 192° (ISS) bzw. 461° (Hubble) ab. Die Bahnebene ist also nur um 2025/26 brauchbar, der Ort auf der
  Bahn nur ungefähr. Einzelne Horizons-Zeilen sind Ausreißer (Hubble einmal a = 2 499 km), daher Median statt Mittelwert.
- **Der Knoten dreht um den Erdpol, nicht um den Ekliptikpol.** Ekliptikale Elemente mit linearer Rate (wie bei den Monden) wären bei ISS und Hubble falsch. Die Elemente sind äquatorial.
- **NASA-GLBs** (`assets.science.nasa.gov`, freigegeben; NASA: „free to download and use“). Alle fünf sind Draco-komprimiert. Pfade unter `https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/`:

  | Datei → Satellit | Quelle | Roh | Dreiecke |
  |---|---|---|---|
  | `jwst` | `james-webb-space-telescope-(b)/James%20Webb%20Space%20Telescope%20(B).glb` | 1,00 MB | 99 239 |
  | `hubble` | `hubble-space-telescope-(a)/Hubble%20Space%20Telescope%20(A).glb` | 1,69 MB | 7 672 |
  | `iss` | `international-space-station-(iss)-(b)/International%20Space%20Station%20(ISS)%20(B).glb` (11 Animationen) | 0,48 MB | 174 440 |
  | `chandra` | `chandra-x-ray-observatory/Chandra%20X-ray%20Observatory.glb` | 1,00 MB | 30 132 |
  | `tess` | `transiting-exoplanet-survey-satellite-(tess)-(b)/Transiting%20Exoplanet%20Survey%20Satellite%20(TESS)%20(B).glb` | 1,69 MB | 16 161 |

  Achsen, Reichweite und Credit sind **nicht** geprüft (M14.7/M14.8).
- **ESA-Modelle** (Hosts `www.cosmos.esa.int` und `scifleet.esa.int` seit dieser Session freigegeben): Euclid `https://scifleet.esa.int/downloads/euclid/euclid.fbx` (16,4 MB, dazu
  `.blend` 17,4 MB, `.obj` 13,6 MB), Gaia `https://scifleet.esa.int/downloads/gaia/gaia.fbx` (30,3 MB, dazu `.obj` 4,2 MB, `gaia_textures.zip` 45,5 MB). Kein GLB.
  **Lizenz unklar:** Der User Guide sagt „free to download and use“ unter den ESA-Bedingungen `http://www.esa.int/Services/Terms_and_conditions`. Diese Seite ist gesperrt. Nach der Websuche erlauben die
  ESA-Bedingungen für Bilder und Videos Bildungs- und Informationszwecke mit Credit und verlangen für kommerzielle Nutzung eine eigene Genehmigung. Ob man die Modelle umwandeln und in einem öffentlichen Repo weitergeben darf,
  steht nirgends ausdrücklich.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| L2 komprimiert | Knapp hinter dem Mond: ab der Mondbahn wird der Abstand stärker gestaucht (User-Entscheidung). Real ist der Ort exakt. |
| Bahnquellen | L2-Teleskope aus Horizons-Spuren, Erdorbiter aus mittleren Kepler-Elementen. |
| Schnelle Zeit | Über 1 Umlauf je Sekunde verschwindet der Punkt, Bahnring und Label bleiben (User-Entscheidung). |
| Zeit bei der Auswahl | Automatisch bremsen, neue Stufe „1 Minute/s“ (User-Entscheidung). |
| Umfang, Reihenfolge | L2 (JWST, Euclid, Gaia) → Erdorbiter (ISS, Hubble, GPS, GEO-Ring) → Modelle → Chandra, TESS (User-Entscheidung). |
| Sichtbarkeit | Nur in Erdnähe oder im Fokus; Gruppe „Satelliten“ standardmäßig an, Teil von „Ruhig“ (User-Entscheidung). |
| GPS, GEO | Nur Anzeige mit Label. Auswählbar erst, wenn der User es ausdrücklich fordert (User-Entscheidung). |
| Euclid, Gaia | ESA-Modelle beschaffen, als letztes Inkrement (User-Entscheidung). Bis dahin Punkt mit Label. |
| Kamera | Erdorbiter: senkrecht von oben zur Erdmitte, die Kamera dreht mit (User-Entscheidung 2026-12-25, ersetzt „Anflug entlang der Bahnnormale, keine mitdrehende Kamera“). |

## Regeln & Startwerte

### Abstandsgesetz (`src/scale.ts`, M14.1)
- `sceneEarthDistance(dAu, cfg)`: bis L = 405 500 km (Mond-Apogäum) = `sceneMoonDistance(d, 6371, cfg)`, darüber `sceneMoonDistance(L) · (d / L)^q`.
- Neues Feld `ScaleConfig.farDistanceExponent` = q: 0,15 komprimiert, 1 real; `blendScale` blendet linear. Real ist das Gesetz damit exakt linear.
- `sceneEarthOffset(r, cfg, out)` = Versatz in Szenenachsen, Richtung exakt (wie `sceneMoonOffset`). Das Mondgesetz selbst und die Raumsonden (Deckel aus M12.5) bleiben unverändert.

### Daten (`scripts/fetch-satellites.mjs`, M14.1, M14.4, M14.8)
- `public/data/satellites/index.json`: Quelle, Abrufdatum und je Satellit `{ id, name, kind: 'telescope' | 'station', source: 'track' | 'elements', horizons, startJd, endJd, elements? }`.
  IDs: `jwst`, `euclid`, `gaia`, `iss`, `hubble`, `chandra`, `tess`. Namen: „James Webb (JWST)“, „Euclid“, „Gaia“, „ISS“, „Hubble“, „Chandra“, „TESS“.
- **Spuren** (`<id>.json`, Format `SpacecraftTrack` mit einem Abschnitt `frame: 'earth'`): `VECTORS`, `CENTER=500@399`, `REF_PLANE=ECLIPTIC`, `AU-D`; Raster 1 h in den ersten 10 Tagen, sonst 12 h;
  dezimiert mit ε = 2e-3 · d. Beginn 1 d nach dem Horizons-Beginn. Ende: JWST und Euclid = Horizons-Ende, Gaia 2025-03-27 (Abschaltung). Je Datei ≤ 60 KB.
- **Elemente** (`OrbitalElements`, aber **geozentrisch-äquatorial**): `ELEMENTS`, `REF_PLANE=FRAME`, 1 d, letzte zwei Jahre. a, e, I = Median (Rate 0); Knoten entrollt, dann Ausgleichsgerade;
  bei e ≥ 0,01 ebenso das Perigäumsargument. Bei e < 0,01 gilt e = 0 und ϖ = Ω. L: Anschluss an die letzte Zeile, Rate aus der mittleren Bewegung (Median). `startJd` = Horizons-Beginn + 1 d, `endJd` = 2050-01-01.
- Umgesetzt (M14.4): Zeilen mit |a − Median| > 5 % zählen als Ausreißer und gehen weder in den Knotenfit noch in den Anschluss von L ein (im Zeitraum 2024-12-24…2026-12-24: keine). Gegen 6 Horizons-Proben je Satellit: Bahnnormale ≤ 0,4° (ISS) bzw. 1,8° (Hubble), a ≤ 0,24 %.
- Das Skript teilt sich Abfrage und Dezimierung nicht mit `fetch-spacecraft.mjs` (YAGNI: dessen Begegnungslogik fehlt hier); kopierte Funktionen sind erlaubt.
- Fixture `src/sim/__fixtures__/horizons-satellites.json`: je Spur 12 Zeitpunkte neben dem Raster; je Elemente-Satellit 6 oskulierende Bahnnormalen und a im Fit-Zeitraum.

### Sim (`src/sim/satellites.ts`, M14.1, M14.4)
- `satellitePosition(sat, jd) → Vec3 | null`, geozentrisch, ekliptikal J2000, AU: Spur über `sampleTrack`, Elemente über `equatorialToEcliptic(heliocentricPosition(elements, jd))`. `null` außerhalb der Abdeckung.
- `satelliteOrbit(sat, jd) → Vec3[]`: 256 Ringpunkte (`orbitPoints` + `equatorialToEcliptic`), nur bei Elementen. `orbitNormal(sat, jd) → Vec3` (Einheitsvektor).
- `turnsPerSecond(periodDays, simDaysPerSecond)`, bei Pause 0.

### Szene (`src/scene/satellites.ts`, M14.2, M14.4)
- Laden lazy nach dem ersten Frame wie die Raumsonden, unabhängig von ihnen. Fehler: `console.warn`, die Seite läuft ohne Satelliten weiter. Nicht in Exosystemen.
- Ort = Szenenort der Erde + `sceneEarthOffset`. Marker 6 px, `sizeAttenuation: false`, Farbe `#c8f7c5`, Linien `#7fd98a` (Raumsonden sind blau). Label-Klasse `label-craft`.
- **Sichtbar** ⟺ in der Abdeckung **und** nicht in der Sandbox **und** ((Gruppe `sats` an **und** Detailstufe der Erde: `isMoonDetailVisible` mit dem vorhandenen Detailradius der Erde) **oder** im Fokus).
  `focusedSystem` eines Satelliten ist immer `earth`.
- **Look-Card M14.3 (User-Entscheidung):** L2-Teleskope werden von außen angeflogen (`outwardViewDirection`, 12° nach Süden versetzt), Erde und Sonne liegen in Blickrichtung. Liegt die Uhr bei der Auswahl hinter dem Datenende
  (Gaia), springt sie ans Ende **und pausiert**, sonst wäre der Satellit sofort wieder weg.
- **Offen (M14.2; in der Look-Card M14.3 nicht gewählt):** Real ist der Detailradius der Erde (≈ 1,15 Mio. km) kleiner als der L2-Abstand (1,2–1,75 Mio. km): L2 ist von der Erde aus nur grob entlang der Achse Erde–L2 im Bild,
  beim Herauszoomen verschwinden Marker und Spur. Möglicher Fix: eigener Satelliten-Detailradius (≥ 3 × `sceneEarthDistance(L2)`).
- **L2-Spur:** eine Linie je Teleskop, `line.position` = Erde, Vertices nach `sceneEarthOffset`, nur bei Maßstabswechsel neu. Fenster jd ± 90 d über `localRanges`, Deckkraft 0,85 (Vergangenheit) und 0,25 (Zukunft).
- **Ring:** `LineLoop`, 256 Segmente, `line.position` = Erde, Deckkraft 0,5; Neubau bei Maßstabswechsel oder wenn der Knoten seit dem letzten Bau > 1° gewandert ist.
- Spuren und Ringe folgen `orbits`, Labels folgen `labels` (ADR 0010).
- **Schnelle Zeit:** Bei `turnsPerSecond` > 1 sind Punkt und Modell aus. Label und Kameraziel sitzen dann am Ringpunkt mit dem größten Szenen-y (ekliptisch nördlichster Punkt). Die Regel ist zustandslos: Wird die Zeit langsamer,
  steht der Satellit wieder an seinem Ort. Dreht sich die Knotenlinie selbst schneller als 1×/s (ISS und Hubble nur bei „1 Jahr/s“), bleibt der Ring in der zuletzt gebauten Lage.

  | Stufe | ISS, Hubble | Chandra | TESS | L2 |
  |---|---|---|---|---|
  | Echtzeit, 1 Minute/s, 1 Stunde/s | Punkt | Punkt | Punkt | Punkt |
  | 1 Tag/s | Ring | Punkt | Punkt | Punkt |
  | 1 Woche/s | Ring | Ring | Punkt | Punkt |
  | ab 1 Monat/s | Ring | Ring | Ring | Punkt |

- `RANK` in `labelLayout.ts`: neuer Typ `satellite` nach `moon` und vor `asteroid`. Das Mondlabel gewinnt gegen einen Satelliten.
- **Nicht wählbare Einträge:** `LabelEntry.pickable` (Standard wahr) ersetzt die Sonderabfrage für den Besucherstern in `pickAt`. Satelliten sind bis zu ihrem Auswahl-Inkrement `pickable: false` (L2 bis M14.3, ISS/Hubble bis M14.5),
  sonst führte ein Klick auf eine unbekannte ID zur Übersicht. GPS und GEO bleiben immer so.

### Gruppe (`src/visibility.ts`, M14.2)
- `GroupId` `sats` nach `crafts` (feste Reihenfolge, Link `hide=sats`), Schalter „Satelliten“, verfügbar nur im Sonnensystem ohne Sandbox, Teil von „Ruhig“.

### Auswahl und Info (M14.3)
- Liste: Gruppe „Satelliten“ (`group:satellites`, `type: 'satellite'`) nach „Raumsonden“, eingeklappt, offen bei fokussiertem Satelliten. Suche: „James Webb (JWST) · Weltraumteleskop“, „ISS · Raumstation“, nach den Raumsonden.
- Auswahl außerhalb der Abdeckung: `clampToCoverage` wie bei Raumsonden. Gaia heute gewählt → 2025-03-26.
- Link: `?focus=jwst` bleibt pending, bis Raumsonden **und** Satelliten geladen (oder gescheitert) sind. Heute verwirft schon das Laden der Raumsonden eine unbekannte ID.
- Info-Zeilen L2: Typ „Weltraumteleskop“, Start, Ort „Lagrange-Punkt L2“, Entfernung zur Erde (km), Lichtlaufzeit (s), Entfernung zur Sonne (AU). Gaia zusätzlich „Betrieb: bis 27.03.2025“.
- Info-Zeilen Erdorbiter (ab M14.5): Typ, Start, Höhe über Grund (km; bei Chandra/TESS Perigäum–Apogäum), Umlaufzeit, Bahngeschwindigkeit (vis-viva, km/s), Hinweis „Bahn: mittlere Bahn von 2025/26, Ort nur ungefähr“.
- „Home“ (M13.7) klappt auch die Gruppe „Satelliten“ wieder zu (`craftsOpen`-Muster in `ui/bodyList.ts`).
- README: Steuerungstabelle (Liste, Suche, Info-Panel, Gruppen, Teilen-Link).

### Nahfokus (M14.5)
- **Fokusradius** = min(`sceneRadius(1000 km)`, ½ · Szenenhöhe des Perigäums über der Erdkugel). Komprimiert: ISS 0,0054 Einheiten, L2 unverändert 0,158. Zoomgrenze (1,5 ×) und Flugabstand (6 ×) wie bisher.
- **Anflug (User-Entscheidung 2026-12-25, Gefühls-Card):** Erdorbiter tragen `FocusTarget.center` = Erde. Die Kamera fliegt senkrecht darüber an und dreht sich im Follow mit der Senkrechten Erde → Satellit
  (Kamera und Target um den Satelliten), man sieht also, worüber er gerade fliegt. Ziehen und Zoomen bleiben relativ zur Senkrechten. Die Kamera steht `fitDistance(R)` (≈ 2,5 R bei Querformat) von der Erdmitte entfernt, die ganze Erdkugel ist im Bild. Solange ein Erdorbiter fokussiert ist, steigt das Ambient-Licht von 0,06 auf 0,4 (Nachtseite erkennbar). L2 unverändert.
  Für M14.7: Bei diesem Startabstand ist ein Modell mit Reichweite = Fokusradius nur wenige Pixel groß; Größe oder Zoom dort entscheiden.
- Dreht der User die Kamera in oder hinter die Erde, greift das Ausblenden aus M12.5 (`updateCraftFade` gilt auch für Satelliten).
- **Stufe „1 Minute/s“** (`minute`, 1/1440 d/s) zwischen `realtime` und `hour` in `SPEEDS`; ein ISS-Umlauf dauert dann 93 s.
- **Bremsen:** Bei Auswahl durch den User (Liste, Suche, Klick) gilt die schnellste Stufe mit ≤ 0,1 Umläufen/s, aber nie schneller als die aktuelle: ISS und Hubble „1 Minute/s“, Chandra „1 Stunde/s“, TESS „1 Tag/s“. Richtung und Pause bleiben.
  Ein Link bremst nicht, er stellt die gespeicherte Ansicht her. L2-Teleskope bremsen nie.
- Umgesetzt (M14.5): Fokusradius ISS komprimiert 0,0055. Der Ring des fokussierten Satelliten wird schon ab 0,003° Knotendrift neu gebaut (bei 1° läge der Punkt im Nahfokus sichtbar neben der Linie), sonst bleibt die Schwelle 1°. Starttage von ISS (1998-11-20) und Hubble (1990-04-24) stehen in `ui/infoPanel.ts`, weil die Daten später beginnen. Die Info-Zeile heißt „Geschwindigkeit“ („Bahngeschwindigkeit“ sprengte das Panel).

### GPS und GEO (M14.6)
- GPS: 24 Punkte (`THREE.Points`, 3 px), 6 Kreisbahnen (Knoten alle 60°, i = 55°, a = 26 560 km), je 4 Satelliten im Abstand 90°, Versatz 15° je Ebene. Idealisiert, nicht die echte Belegung. Periode aus a. Ab 1995-07-17 (Vollausbau). Ein Label „GPS“ am nördlichsten Punkt der ersten Ebene.
- GEO: ein Kreis in der Äquatorebene, Radius 42 164 km, Label „Geostationäre Bahn“ am nördlichsten Punkt. Keine Punkte. Ab 1964-08-19 (Syncom 3).
- Ringe mit Deckkraft 0,2. Die Regel für schnelle Zeit gilt auch für die GPS-Punkte (ab „1 Tag/s“ nur Ringe). Kein Listeneintrag, keine Suche, kein Fokus.
- Umgesetzt (M14.6): eigene Fabrik `createReferenceOrbits` ohne geladene Daten; Ringe nur bei Maßstabswechsel neu; die beiden Labels weichen bei Überlappung allen wählbaren Satelliten aus.

### Modelle (M14.7, M14.8)
- `build-models.mjs` um die Quellen aus dem Kernbefund erweitern; Schritte und Materialgrenzen wie ADR 0009. Animationen entfernen. Mehr als 60 000 Dreiecke: `simplify` (`MeshoptSimplifier`) auf ≤ 60 000.
- Budget: je GLB ≤ 700 KB (Texturen notfalls 512²), alle Modelle zusammen ≤ 6 MB (User-Entscheidung 2026-12-25; vorher 4,5 MB, belegt 4,25 MB). Die Sonden allein bleiben ≤ 2,5 MB. Es lädt weiterhin nur das Modell im Fokus.
- `ModelSpec` bekommt `referenceM` (Standard 4; bei Satelliten = `reachM`, das Modell füllt den Fokusradius) und `pointTo: 'earth' | 'sun'` (Standard `earth`). `antenna` ist die Achse, die dorthin zeigt:
  JWST warme Seite des Sonnenschilds → Sonne, ISS Unterseite → Erdmitte, Hubble/Chandra/TESS Solarpaneele → Sonne. Rollwinkel wie ADR 0009 nach Ekliptik-Nord. Eine Konvention, keine Messung.
- Achsen und Reichweite aus der Geometrie bestimmen und je Modell per Render prüfen (wie M12.3), Ergebnis hier eintragen. Info-Zeile „3D-Modell: NASA (nicht maßstäblich)“ nur bei Satelliten mit Modell.

- **Umgesetzt (M14.7):** Die Quellen werden zentriert (`center`), die Reichweite ist damit der halbe größte Durchmesser. Gemessen (Modelleinheiten; Dateigröße; Dreiecke):
  JWST 11,6; 688 KB; 58 782 · Hubble 340,5; 216 KB; 7 672 · ISS 28; 536 KB; 58 577. Alle acht Modelle zusammen 3,55 MB.
  JWST und ISS verlieren die Normalen der Quelle (sie spalten fast jeden Punkt: 99 239 Dreiecke, 1,26 MB; bei der ISS zog `simplify` damit dunkle Keile
  in die Segel). Nach `simplify` werden sie neu gerechnet (Kanten ab 30° hart, 8 Bit). Aus der ISS fliegen sieben abseits schwebende Scheiben
  (sie verdoppelten fast die Reichweite) und die elf Animationen.
- **ISS-Segel (Look-Card, User-Entscheidung):** Die 16 Segelflächen sind als vier Flügel (`solar_0`…`solar_3`) eigene Knoten, bernsteinfarben, und folgen
  der Sonne um den Truss (Z) und ihren Mast (Y) wie die Alpha- und Beta-Gelenke; die Station selbst zeigt weiter mit der Unterseite zur Erde.
  Die ISS leuchtet mit 0,3 statt 0,08 selbst: Sie hat keine Texturen und war über der Nachtseite kaum erkennbar (bei „1 Minute/s“ wechselt das
  binnen Sekunden, es wirkte wie „Texturen erst beim zweiten Anwählen“).
  Vereinfachung: Oberes und unteres Segel eines Masts drehen gemeinsam, Erdschatten zählt nicht. Reichweite 28 deckt alle Stellungen ab.
- **Achsen** (je Modell orthografisch aus ±X, ±Y, ±Z gerendert): JWST warme Seite −Y (Solarpaneel, Spiegel nach +Z), Rollreferenz −Z; Hubble Paneelnormale ±Y = Rohrachse, Heck −Y zur Sonne
  (die Öffnung +Y schaut nie in die Sonne), Rollreferenz +Z; ISS Unterseite +X (Truss liegt auf der −X-Seite der Module, also im Zenit), Rollreferenz +Y (Modulachse).
- **Größe beim Startabstand:** bleibt Reichweite = Fokusradius (nie in der Erdkugel). Die Kamera startet 40–230 Fokusradien entfernt, das Modell ist dort klein (≈ 8–40 px bei 720 px Höhe) und ersetzt
  den Punkt ab `visibleRadii` = 250 (Sonden und JWST: 60). Heranzoomen (bis 1,5 Fokusradien) zeigt es groß. Eine Mindestgröße in Pixeln wäre die Alternative (Look-Card).

- **Umgesetzt (M14.8):** Chandra a = 80 802 km, e = 0,814, Knoten −0,036°/d, Perigäumsargument +0,002°/d; TESS a = 242 292 km, e = 0,460, Knoten −0,037°/d, Perigäumsargument −0,073°/d (5 Ausreißer).
  Gegen 6 Horizons-Proben: Bahnnormale höchstens 6,5° bzw. 3,1°. Die große Halbachse schwankt bei beiden durch die Mondstörung; die ± 1 % aus M14.4 gelten nur für die Kreisbahnen.
  L bei exzentrischen Bahnen ist eine **Ausgleichsgerade über den ganzen Fit-Zeitraum** (L je Zeile = ausgeglichenes ϖ + M), nicht der Anschluss an die letzte Zeile mit dem Median von n:
  Der lief bei TESS um ≈ 0,2°/d davon (Fehler Median 93°, Review M14.8). Jetzt Fehler der Richtung an 12 Zeitpunkten: Chandra Median 10,5° (max. 21°), TESS Median 27° (max. 86°, Mondstörung). Testgrenze Median 20° bzw. 45°.
  Außerhalb des Fit-Zeitraums wächst der Fehler; die Kreisbahnen (ISS, Hubble) behalten den Anschluss an die letzte Zeile.
  Der Ring wird nach der schnelleren der Raten von Knoten und Perigäum neu gebaut. Fokusradius komprimiert: Chandra 0,089 (halbe Perigäumshöhe), TESS 0,158. Kamera und Bremsen ohne neuen Code.
- **Modelle (M14.8):** Chandra 346 KB; 30 120 Dreiecke, Reichweite 10,8 · TESS 358 KB; 16 161 Dreiecke, Reichweite 3,82. Alle zehn Modelle 4,25 MB.
  Achsen (orthografisch gerendert): bei beiden schaut die Zellenseite der Paneele nach −Y → Sonne; Rollreferenz Chandra +X (Rohr), TESS +Z (Schüssel).
  TESS: `foil_silver` und `reflector` hatten in der Quelle eine Normal-Map als Grundfarbe (violettblau), `build-models.mjs` korrigiert das.
  Modellbudget für M14.9 von 4,5 auf 6 MB angehoben (User-Entscheidung 2026-12-25): So passen zwei weitere GLBs zu je ≤ 700 KB.

### ESA-Modelle (M14.9)
- **Zuerst die Lizenz:** `www.esa.int` per `update_environment` anfragen und die Bedingungen im Original lesen. Erlauben sie Umwandlung und Weitergabe in einem öffentlichen, nicht kommerziellen Repo nicht ausdrücklich, entscheidet eine Card:
  ESA anfragen (der User schreibt, Text vorbereiten) oder beim Punkt mit Label bleiben. Ohne Klärung kommt keine Datei ins Repo.
- **Ergebnis der Lizenzprüfung (M14.9, 2026-12-25):** scifleet nennt die Downloads „free to download and use under these terms and conditions“ und verweist auf
  `https://www.esa.int/terms-and-conditions`. Dort unter „Copyrights“: „ESA does not grant the right to resell or redistribute any information, documents, images or material
  from its website or to compile or create derivative works from material on its website.“ und „Users may not modify, publish, transmit, […] reproduce, create derivative works from,
  distribute, perform, display or in any way exploit any of the content, software, material or services, in whole or in part, without obtaining prior written authorisation.“
  Eine eigene Lizenz für die Modelle wurde nicht gefunden. Umwandeln und Ausliefern ist damit ohne schriftliche Genehmigung nicht erlaubt.
- **User-Entscheidung (Card, 2026-12-25): ESA anfragen.** Den Text (`docs/esa-anfrage.md`) schickt der User selbst. Bis zu einer schriftlichen Zusage bleiben Euclid und Gaia Punkt mit Label,
  keine ESA-Datei kommt ins Repo. Bei Zusage wird M14.9 wie unten umgesetzt, bei Absage endet es beim Punkt.
- Nach einer Zusage: FBX → GLB (Blender ohne Oberfläche oder `FBX2glTF`), weiter mit `build-models.mjs`. Beide Sonnenschilde → Sonne. Credit „ESA“ in `ATTRIBUTION.md` und in der Info-Zeile.

## Inkremente

| # | Neues Konzept | Plan |
|---|---|---|
| M14.1 | L2-Bahndaten und Abstandsgesetz (noch unsichtbar) | auto |
| M14.2 | L2-Teleskope in der Szene, Gruppe „Satelliten“ | auto |
| M14.3 | Auswahl, Liste, Suche, Info, Link | auto + card (Look) |
| M14.4 | ISS und Hubble: Kepler-Ringe, Regel für schnelle Zeit | auto |
| M14.5 | Nahfokus, „1 Minute/s“, Bremsen | auto + card (Gefühl) |
| M14.6 | GPS-Punkte und GEO-Ring | auto |
| M14.7 | Modelle JWST, Hubble, ISS | auto + card (Look) |
| M14.8 | Chandra und TESS: exzentrische Bahnen und Modelle | auto |
| M14.9 | ESA-Modelle Euclid und Gaia | card (Lizenz) |

Die Reihenfolge ist fest, die Seite bleibt nach jedem Schritt benutzbar. M14.6 bis M14.9 hängen nicht voneinander ab, nur M14.8 und M14.9 brauchen M14.7. Stellschrauben der Cards ohne neuen Plan: Farben, Deckkraft, q 0,1–0,25,
L2-Fenster 60–180 d, Fokusradius ¼–¾ der Höhe, Bremsgrenze 0,05–0,2 Umläufe/s.

## Testgrenzen (Startwerte)

Reißt ein Wert eine Grenze: Messwert hier eintragen, Grenze bis 2× anheben; darüber hinaus Question-Card.

| Inkrement | Test | Grenze |
|---|---|---|
| M14.1 | Fixture der drei Spuren gegen Horizons | < 4e-3 · d |
| M14.1 | `sceneEarthDistance`: = Mondgesetz bis L, stetig bei L, streng monoton; L2 komprimiert 9,3–10,0 R; real = linear | < 1e-12 relativ |
| M14.1 | `blendScale` bei t = 0 und 1 exakt; `null` außerhalb der Abdeckung; Gaia endet am 2025-03-27; Dateigröße | ≤ 60 KB |
| M14.2 | Sichtbar nur mit Detailstufe der Erde oder im Fokus; Sandbox und Exosystem aus; `tracks` aus → Marker bleibt | – |
| M14.2 | Real: Marker = Erde + exakter Versatz | < 1e-9 Einheiten |
| M14.2 | Gruppen: `sats` nach `crafts`, „Ruhig“ enthält sie, Roundtrip `hide=sats`; Label-Rang zwischen Mond und Asteroid; `pickable: false` wird nicht getroffen | – |
| M14.3 | Baum: Gruppe zu/offen, fokussierter Satellit öffnet sie, abgedunkelt bei `sats`; Suche „webb“ und „jwst“; `?focus=jwst` bleibt bis zum Laden pending; Gaia → 2025-03-26 | – |
| M14.3 | Info JWST: Entfernung 1,1–1,8 Mio. km, Lichtlaufzeit 3,9–5,9 s | – |
| M14.4 | Winkel der Bahnnormale gegen Horizons im Fit-Zeitraum / große Halbachse | < 10° / ± 1 % |
| M14.4 | Schwelle: ISS bei „1 Stunde/s“ Punkt, bei „1 Tag/s“ Ring; Label liegt auf dem Ring; Pause → Punkt; ISS und Hubble in beiden Maßstäben über der Erdkugel | – |
| M14.5 | Kamera nach dem Anflug über einen vollen Umlauf außerhalb der Erdkugel, beide Maßstäbe; Erde dabei nicht ausgeblendet; Anflug ohne `direction` unverändert | – |
| M14.5 | Bremsstufe je Satellit, nie schneller als vorher, nicht aus dem Link; `speed=minute` Roundtrip | – |
| M14.6 | 24 Punkte, 6 Ebenen, i = 55° ± 1e-9 zum Äquator; GEO senkrecht zum Erdpol; nicht pickbar, nicht in Liste und Suche | – |
| M14.7 | Budget, Dreiecke ≤ 60 000, keine Animation; Achse zeigt auf Erde bzw. Sonne, beide Maßstäbe; Reichweite ≤ Fokusradius; Größe und Lage der sieben Raumsonden unverändert | > 1 − 1e-9 |
| M14.8 | Bahnnormale wie M14.4 / Perigäum über der Erdkugel in beiden Maßstäben | < 12° / – |
| M14.9 | wie M14.7 | – |

Browser-Check ab M14.2 in beiden Maßstäben ohne Konsolenfehler: `?focus=earth`, `?focus=earth&hide=sats`, `?focus=earth&sandbox=1`; ab M14.3 `?focus=jwst` und `?focus=gaia`; ab M14.5 `?focus=iss&speed=minute` und `?focus=iss` (Ring);
ab M14.7 einmal mit blockiertem `*.glb`.

## Verworfen

- **Eigene Erdnah-Skala** (Vorschlag der Roadmap): Das Mondgesetz trennt ISS, GPS, GEO und Mond bereits. Eine zweite Skala bräuchte einen Übergang zum Mond.
- **Reines Mondgesetz für L2 / Deckel auf Mondabstand:** L2 stünde weit jenseits der Marsbahn bzw. gleich weit wie der Mond (User-Entscheidung).
- **Gebremste Umläufe oder Zeitgrenze in Erdnähe:** Alle Satelliten wirkten gleich schnell bzw. ein Eingriff in die Zeitsteuerung (User-Entscheidung).
- **TLE/SGP4 und exakte Phase:** `celestrak.org` ist gesperrt, TLEs und Horizons reichen nur Wochen bis Monate voraus. Die Seite müsste ihre Daten laufend erneuern.
- **Knotentabelle über die ganze Mission:** Sie machte die Bahnebene früherer Jahre richtig, sichtbar wäre das kaum (YAGNI).
- **Mitdrehende Kamera (Erde immer unten):** `OrbitControls` hält +Y als oben, der Blick kippte am Ekliptikpol (ISS bis 75° geneigt). Der Anflug entlang der Bahnnormale kommt ohne neuen Zustand aus.
- **Halo-Bahn im mitrotierenden System:** zweites Bezugssystem in derselben Szene.
- **Chandra und TESS als Horizons-Spur:** 3,3 MB bzw. 280 KB für kaum sichtbaren Gewinn.
- **Megakonstellationen, SOHO, XMM-Newton, INTEGRAL:** nicht im gewünschten Umfang.
