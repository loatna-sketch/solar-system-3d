# Sonnensystem 3D

Interaktive 3D-Simulation des Sonnensystems im Browser – frei dreh- und erkundbar.

**[Live ansehen](https://loatna-sketch.github.io/solar-system-3d/)**

Stack: Three.js · TypeScript · Vite · Vitest · GitHub Actions/Pages.

![Sonnensystem 3D – Blick auf die Sonne](docs/screenshot.jpg)

Für die Suche erzeugt der Build zu 65 Objekten (Sonne, Planeten, Zwergplaneten, Monde, Kometen, Raumsonden, Satelliten) je eine statische Seite `k/<id>/` samt `sitemap.xml` (ADR 0012), z. B. [Mars](https://loatna-sketch.github.io/solar-system-3d/k/mars/).

## Entwicklung

```bash
npm ci
npm run dev      # Dev-Server
npm test         # Unit-Tests
npm run lint
npm run build    # Typecheck + Produktions-Build nach dist/
```

## Architektur

- `src/data/bodies.json` – Himmelskörper als Daten (Radius, Kepler-Bahnelemente mit Änderungsraten)
- `src/sim/` – reine Simulationslogik ohne Three.js: Julianisches Datum (`time.ts`), Kepler-Bahnen (`kepler.ts`), Simulationsuhr (`clock.ts`), Orientierung/Eigenrotation (`rotation.ts`)
- `src/scale.ts` – einzige Stelle, die physikalische Größen auf Szenen-Einheiten abbildet (Achsentausch; Maßstab komprimiert/real als Potenzgesetz)
- `src/scene/` – Three.js-Objekte (Körper, Ringe, Labels, Bahnlinien), Texturen, Bloom, Kamera-Steuerung (Fly-to/Follow), Picking, Label-Verdeckung
- `public/textures/` – 2k-Texturen (siehe Lizenz unten), geladen mit `scripts/fetch-textures.mjs`; Mond-Mosaike `usgs_*` mit `scripts/fetch-moon-textures.py`; alle als WebP (`scripts/convert-textures.py`); Startmessung: `scripts/measure-start.mjs`
- `public/models/` – Raumsonden-Modelle (GLB, NASA; ADR 0009) und JWST, Hubble, ISS, Chandra, TESS (ADR 0011: füllen den Fokusradius, Schild/Paneele zur Sonne, ISS-Unterseite zur Erde, ISS-Segel zur Sonne nachgeführt, ISS mit stärkerem Eigenleuchten für die Nachtseite; Erdorbiter ab 250 Fokusradien, anfangs klein, ≈ 8–40 px bei 720 px Höhe, Heranzoomen vergrößert), gebaut mit `scripts/build-models.mjs`; erst beim Fokus auf die Sonde bzw. den Satelliten geladen (samt `GLTFLoader` und Meshopt-Decoder; Kamera näher als 60 Pseudo-Radien), bei Ladefehler bleibt der Marker
- `src/sky/` – Himmel von der Erde (eigene Szene, erst beim Einschalten geladen; ADR 0013)
- `src/ui/` – HTML-Overlays (Zeitsteuerung, Maßstab, Körperliste)

## Modell & Annahmen

- **Bahnen:** Kepler-Elemente aus JPL [*Approximate Positions of the Planets*](https://ssd.jpl.nasa.gov/planets/approx_pos.html), Tabelle 1 –
  gültig 1800–2050, Fehler laut JPL von ~10″ (Erde) bis ~600″ (Saturn). Außerhalb des Zeitraums zeigt die UI einen Hinweis.
  Die Bahnlinien von Erde und Pluto zeigen das Systembaryzentrum; die Kugeln liegen real bis 0,7 R (Erde) bzw. 1,8 R (Pluto) daneben.
- **Zwergplaneten:** Ceres, Pluto (Systembaryzentrum), Eris, Haumea, Makemake. Mittelelemente mit linearen Raten, gefittet aus oskulierenden
  [JPL-Horizons](https://ssd.jpl.nasa.gov/horizons/)-Elementen (`scripts/fetch-elements.mjs`, gültig 1900–2050; Fehler ≤ 0,6° / 0,13 %). Der Übersichts-Fit bleibt bei den Planeten; Auswahl über Label oder Klick.
- **Monde:** 31 Monde (Erdmond bis Dysnomia), Bahnen planetozentrisch gefittet (ADR 0003); der Erdmond folgt der Mondtheorie nach Meeus Kap. 47 (Richtung < 0,005° gegen Horizons, gemessen 0,0022°; ADR 0007), seine Bahnlinie bleibt die gefittete Mittelellipse – der Mond weicht davon um bis zu ≈ 2,3° ab. Eigenes Maßstabsgesetz relativ zum Elternradius:
  komprimiert Abstand und Radius ∝ (·/R_Eltern)^0,5, real linear. Bahnlinie und Label erscheinen erst nahe beim Elternkörper
  (nur im fokussierten System, Detailstufe max(3·Mondabstand, 10·R_Eltern)); die Kugeln sind immer da. Auswahl per Klick auf Mond oder Label, Liste folgt mit M6.4.
  Texturen: 15 Körper mit gemeinfreien USGS/NASA-Globalmosaiken (Galileische Monde, Enceladus, Tethys, Dione, Rhea, Titan, Iapetus, Phobos, Triton, Ceres, Pluto, Charon; `scripts/fetch-moon-textures.py`), sonst Grundfarbe. Die Graustufen-Mosaike (alle außer Triton) werden mit der Grundfarbe getönt (auf Luma 1 normiert, gleiche Helligkeit, ADR 0004). Die Texturen von Monden und Zwergplaneten laden lazy: erst wenn ihr System erstmals fokussiert wird (alle des Systems auf einmal, kein Prefetch; ≈ 7,5 MB weniger beim Start, ADR 0004).
  Monde rotieren synchron (Nullmeridian zum Elternkörper, Pol des Elternkörpers; Erdmond nach IAU), `fitSynchronousRotation` in `sim/rotation.ts`.
- **Koordinaten:** heliozentrisch-ekliptikal J2000 in AU (z = Nord) → Three.js `(x, z, −y)`. Komprimiert wird nur der Sonnenabstand, die Richtung bleibt exakt.
- **Maßstab:** komprimiert = Potenzgesetz (Radien r^0,4, Abstände r^0,5); real = linear, Radien und Abstände in derselben Einheit.
  In beiden gilt 1 AU = 8 Szenen-Einheiten. Details und Präzisionsüberlegungen: [`docs/plan-m5.md`](docs/plan-m5.md).
- **Zeit:** Julianisches Datum; UTC wird als TDB behandelt (ΔT ≈ 69 s, vernachlässigbar).
- **Orientierung & Eigenrotation:** Pol (α₀, δ₀) und Nullmeridian W = W₀ + Ẇ·d nach IAU WGCCRE – Achsneigung, Jahreszeiten
  und Tageszeit stimmen (Erde: Sonnenhöchststand-Länge getestet). Vereinfachung: Pole ohne Präzession/Nutation.
  Rückläufige Rotation (Venus, Uranus) über negatives Ẇ.
- **Darstellung:** Bloom nur für die HDR-helle Sonne (Schwelle 1,0). Saturnringe in der Äquatorebene, Radien nach dem Mondgesetz
  (komprimiert 1,13–1,55 R, real unverändert). Der Sternenhimmel ist
  astronomisch ausgerichtet (galaktische Karte, Milchstraße ≈ 60° zur Ekliptik geneigt); in den Exosystemen ist er nur Kulisse
  (dieselbe Drehung wie von der Sonne aus).
- **Asteroidengürtel:** 5000 numerierte Asteroiden (2,06 < a < 3,28 AU, ohne Ceres) aus oskulierenden Elementen von JPL SSD
  ([`ELEMENTS.NUMBR`](https://ssd.jpl.nasa.gov/dat/ELEMENTS.NUMBR), `scripts/fetch-belt.mjs` → `public/data/belt.json`), Zweikörper-Propagation auf der CPU, nicht wählbar.
- **Kometen (M10.4):** Halley, Encke, 67P, Swift-Tuttle, Hale-Bopp und NEOWISE als feste oskulierende Ellipse zum Perihel einer Referenz-Erscheinung (Horizons, ADR 0007, „genähert“), Gruppe „Kometen“ in der Liste, Info mit Kern, letztem/nächstem Perihel und Schweiflänge. Zwei Schweife (M10.8): schmaler bläulicher Ionenschweif gerade von der Sonne weg (Länge ∝ 1/r²) und breiterer gelblich-weißer Staubschweif, gegen die Bahnrichtung gekrümmt, dazu eine Koma um den Kern; aus ab 5 AU und in der Sandbox. Die Darstellung ist genähert: Krümmung und Fächer sind keine Syndynen-Rechnung, die Koma ist stark vergrößert.
- **Raumsonden (Daten, M8.1):** Voyager 1/2, Pioneer 10/11, New Horizons sowie die Orbiter Cassini (Saturn 2004–2017) und Juno (Jupiter 2016–2028) aus JPL Horizons (`scripts/fetch-spacecraft.mjs` → `public/data/spacecraft/`, Hermite-Stützpunkte mit Position und Geschwindigkeit, zusammen ≈ 630 KB, davon Cassini 350 und Juno 209 KB; Kreuzflug heliozentrisch, Begegnungen planetozentrisch). Darstellung (M8.2): heliozentrische Spur (Vergangenheit kräftig, Zukunft blass), Marker mit Label und – bei sichtbarer Detailstufe eines Planetensystems – eine planetenlokale Spur nach Mondgesetz (±60 d); Auswahl (M8.3): Gruppe „Raumsonden“ in der Liste, Suche, Fokus mit Info-Panel und Begegnungs-Buttons (siehe Steuerung). Beim Fokus ersetzt ab der Nähe ein NASA-3D-Modell den Marker (M12.2, ADR 0009; nicht maßstäblich: 4 m = 1000 km; die Antenne zeigt zur dargestellten Erde, Rollwinkel nach Ekliptik-Nord (Konvention, keine Lagemanöver), keine Eigenrotation; Huygens hängt bis 2004-12-25 an Cassini (M12.3); 8 % Eigenleuchten nur am Modell, damit die Schattenseite erkennbar bleibt (M12.4)).
- **Weltraumteleskope (M14.2, ADR 0011):** JWST, Euclid und Gaia bei L2 als grüne Marker mit Label und Spur (jd ± 90 d, an der Erde verankert); sichtbar in Erdnähe (Fokus Erde oder Mond, Kamera nah genug) oder im Fokus. Euclid und Gaia haben kein 3D-Modell: Die ESA-Bedingungen erlauben die Weitergabe nur mit schriftlicher Genehmigung (M14.9, ADR 0011). Daten (M14.1): Gaia bis zur Abschaltung am 2025-03-27, geozentrisch aus JPL Horizons (`scripts/fetch-satellites.mjs` → `public/data/satellites/`, ≈ 65 KB, ADR 0011).
- **ISS, Hubble, Chandra und TESS (M14.4, M14.8, ADR 0011):** Bahnringe um die Erde mit Punkt und Label, aus mittleren geozentrisch-äquatorialen Kepler-Elementen (Chandra und TESS exzentrisch, e ≈ 0,81 bzw. 0,46; Bahnebene nur um 2025/26 treu, Ort auf der Bahn ungefähr). Ab 1 Umlauf je Sekunde verschwindet der Punkt, das Label sitzt am ekliptisch nördlichsten Ringpunkt. Gruppe „Satelliten“, wählbar (M14.5): Die Kamera fliegt senkrecht über den Satelliten (Blick zur Erde, die ganze Erdkugel im Bild, Nachtseite leicht aufgehellt) und dreht mit ihm mit; Ziehen neigt den Blick, Hineinzoomen geht bis auf wenige hundert Kilometer (Zoomgrenze aus dem Fokusradius = halbe Höhe, höchstens 1000 km).
- **GPS und geostationäre Bahn (M14.6, ADR 0011):** reine Anzeige zum Größenvergleich, nicht wählbar und nicht in Liste oder Suche: 24 idealisierte GPS-Punkte auf 6 Kreisbahnen (55°, 26 560 km, ab 1995-07-17; nicht die echte Belegung, ab „1 Tag/s“ nur die Ringe) und der Kreis in der Äquatorebene bei 42 164 km (ab 1964-08-19). Sichtbar in Erdnähe, Gruppe „Satelliten“.
- **Referenztest:** `src/sim/__fixtures__/horizons.json` enthält Positionen aus JPL Horizons
  (erzeugt mit `scripts/fetch-horizons.mjs`); `kepler.test.ts` prüft dagegen (< 0,25°, < 1 % Abstand).

## Bedienung

| Aktion | Eingabe |
|---|---|
| Körper fokussieren (Kamera fliegt hin und folgt) | Klick/Tipp auf Körper oder Label (Tipp trifft auch den nächsten Körper im Umkreis von 24 px, Maus 8 px) · Liste oben links (Monde des aktiven Systems eingerückt, „Zwergplaneten“, „Kometen“, „Raumsonden“ und „Satelliten“ (James Webb, Euclid, Gaia bei L2; ISS, Hubble, Chandra, TESS im Erdorbit) aufklappbar; eine gewählte Sonde oder ein gewählter Satellit öffnet seine Gruppe, ihr Marker ist klickbar; außerhalb der Abdeckung springt die Uhr auf das nächste Datum, die Kamera folgt dem Marker; L2-Teleskope werden mit Blick auf Erde und Sonne angeflogen, hinter dem Datenende (Gaia) pausiert die Uhr; die Wahl eines Erdorbiters bremst auf höchstens 0,1 Umläufe je Sekunde (ISS und Hubble „1 Minute/s“, Chandra „1 Stunde/s“, TESS „1 Tag/s“), Richtung und Pause bleiben, ein Link bremst nicht) · Tasten `1`–`8`, `S` = Sonne |
| Körper suchen (Name oder englische id, max. 8 Treffer; Monde als „Name · Elternkörper“; danach Raumsonden als „Voyager 1 · Raumsonde“, Satelliten als „James Webb (JWST) · Weltraumteleskop“, danach Gürtel-Asteroiden nach Name oder Nummer, z. B. „vesta“, „4“, als „4 Vesta · Asteroid“ mit geschätztem Radius „≈“) | `/` fokussiert das Suchfeld über der Liste · `↑` `↓` Treffer · `Enter` wählt · `Esc` leert |
| Nächster / vorheriger Mond des aktiven Systems (zyklisch) | `.` / `,` |
| Zurück zur Übersicht (ausgeblendete Gruppen bleiben) | `Esc` oder `0` · „Übersicht“ in der Liste |
| „Home“: alles zurück auf den Stand beim Laden ohne Link: Übersicht, Zeit „jetzt“, Startgeschwindigkeit, vorwärts, keine Pause, Maßstab komprimiert, Sandbox aus, alle Gruppen eingeblendet, Suche leer, Listen und Abschnitte wie beim Start (System und Qualitätsstufe bleiben) | `Pos1` (`Home`) · „Home“ im Abschnitt „▸ Anzeige“ |
| Info-Panel zum Fokus (im Exosystem: Typ, R⊕/M⊕, Jahr, Abstand in % der Merkurbahn, Einstrahlung, T_eq; Stern: T_eff, Leuchtkraft, Lj; sonst Typ, Radius, Entfernung Sonne/Erde, Umlaufzeit, Sterntag, a/e/i; Asteroid „geschätzt“; Raumsonde: Start, Entfernung Sonne/Erde, Lichtlaufzeit, Geschwindigkeit, „3D-Modell: NASA (nicht maßstäblich)“ und Begegnungs-Buttons „Jupiter · 05.03.1979 · 349 000 km“, Klick = 2 Tage vor der größten Annäherung, „1 Stunde/s“ vorwärts; Weltraumteleskop: Start, Ort L2, Entfernung Erde in km, Lichtlaufzeit in s, Entfernung Sonne, Gaia „Betrieb bis 27.03.2025“; Erdorbiter: Start, Höhe über Grund, Umlaufzeit, Geschwindigkeit, „Ort nur ungefähr“; bei JWST, Hubble und ISS „3D-Modell: NASA (nicht maßstäblich)“; in der Übersicht verborgen; ⓘ erklärt Halbachse, Exzentrizität, Inklination und andere Fachbegriffe (Maus darüber, Tastaturfokus oder Antippen); darunter „Wusstest du?“ mit einem belegten Detail zu Sonne, Planeten, Zwergplaneten, großen Monden, Kometen, Raumsonden und Satelliten, Texte und Quellen in `src/data/facts.json`, gleich auch auf den statischen Körper-Seiten) | Desktop: oben rechts · Handy: Leiste unten (Name · Entfernung Sonne), Tipp klappt auf (schließt das Zeitpanel, `⏱` klappt die Leiste wieder zu) · `Esc` klappt zu |
| Handy-Layout (≤ 600 px): Körperliste und Zeitpanel sind beim Start eingeklappt | Button `≡` (oben links) = Liste, `⏱` (unten rechts) = Zeit/Maßstab · Auswahl schließt die Liste · `Esc` schließt beide · `/` öffnet die Liste und die Suche |
| Drehen / Zoomen / Verschieben | Ziehen (auch ab einem Label) · Rad/Pinch · Rechtsklick |
| Qualität fest auf niedrigste Stufe (zum Messen; sonst automatisch abwärts bei < ca. 45 fps, ohne Bedienelement) | URL-Parameter `?quality=low` |
| Himmel von der Erde (ADR 0013), über der Homebase (ohne eigene: Beispielort Wien): Boden, Horizont, Himmelsrichtungen, 5044 Sterne bis 6 mag (Größe nach Helligkeit, Farbe nach B−V), Milchstraße, Linien und deutsche Namen der 88 Sternbilder, Namen der 49 Sterne bis 2 mag (Wega, Arktur, Beteigeuze …; Labels weichen einander und den Bedienelementen aus: Körper vor Himmelsrichtungen, Sternen, Deep-Sky-Objekten, Ekliptik und Sternbildern), blasse Ekliptik mit einem mitwandernden Label, sechs Deep-Sky-Objekte für das bloße Auge (Andromeda-Galaxie, Orionnebel, Plejaden, Praesepe, Doppelsternhaufen im Perseus, Galaktisches Zentrum) mit Ring-Symbol, Polarstern immer beschriftet (Vorrang vor den übrigen Sternen), Sonne und Mond in echter Winkelgröße (≈ 0,5°, mindestens 12 px; Sonne als Scheibe mit Schein, Mond als Kugel mit Textur, von der Sonnenrichtung beleuchtet: Phase und Lage der Sichel wie am Himmel, Nachtseite schwach im Erdschein), Planeten nach ihrer Helligkeit groß (mit Refraktion; unter dem Horizont ausgeblendet). Tageslicht nach Sonnenhöhe: Himmelsfarbe von Zenit zum Horizont, Sterne und Planeten unter der Grenzhelligkeit verschwinden samt Namen (Sonne und Mond bleiben), Sternbilder, Ekliptik und Milchstraße erst unter −12° (voll ab −18°); ohne Mondlicht. Blick: Start nach Süden, ziehen zum Umsehen (Höhe −10° bis 89,9°), Rad/Pinch 5–100° Bildwinkel. Beim Einschalten springt eine laufende Uhr auf jetzt (eine pausierte und die Zeit eines Links bleiben). Die Uhr bremst beim Einschalten auf Echtzeit (Stufen über „1 Stunde/s“ gesperrt), danach gilt wieder das alte Tempo; Ereignis-Sprünge stellen die Uhr (höchstens „1 Minute/s“) und drehen den Blick zum Körper (Sonnenfinsternis: Sonne, Mondfinsternis: Mond), die Auswahl im Weltraum zeigt sich nach der Rückkehr. Nur im Sonnensystem, nicht in der Sandbox; Kamera, Fokus und Maßstab der Weltraumansicht bleiben | Button „Himmel“ im Zeitpanel · Schalter im Himmels-Panel (beim Start an, nicht gespeichert): „Sternbilder“ (Linien und Sternbild-Namen), „Ekliptik“, „Deep-Sky“, „Polarstern“ (dessen Label), „Atmosphäre“ (Tageslicht; aus = Nachthimmel zu jeder Uhrzeit) · Taste `V`, zurück mit `V`, `Esc` oder „Zurück ins Weltall“ (Panel links) · „Süden“ (Panel links): Blick wie beim Einschalten (Südhalbkugel: Norden) · „Heimatort“: dazu der gespeicherte Ort, ein offenes Orts-Formular schließt ohne zu speichern · Zeit und Schalter bleiben (Handy: hinter `≡`, das Panel schließt danach) · „Home“ schaltet den Himmel aus |
| Himmelsliste (ADR 0013): Sonne, Mond und 7 Planeten mit Höhe, Richtung, nächstem Auf- und Untergang in Ortszeit („Mars · 23° SO · ↑ 18:42 · ↓ 29.12. 07:10“, anderer Tag mit Datum; „ganztägig sichtbar“ / „ganztägig unter dem Horizont“). ± 2 min, flacher Horizont; Sonne und Mond mit dem Oberrand | Tipp auf eine Zeile oder einen Körper am Himmel dreht den Blick dorthin (0,6 s, reduzierte Bewegung: sofort) und markiert die Zeile; unter dem Horizont nur markieren · Handy: Liste hinter `≡`, sie schließt beim Drehen |
| Homebase (ADR 0013): Ort suchen (Österreich und Liechtenstein alle Orte des Datensatzes, DE/CH ab 20 000, sonst Millionenstädte; „St.“ = „Sankt“; ≤ 8 Treffer, `↑` `↓` `Enter` oder Klick) oder Breite/Länge (Komma oder Punkt, Nord und Ost positiv, auf 0,01° gerundet) oder „Standort verwenden“ (Geolocation nur nach dem Klick), dann „Speichern“. Der Ort bleibt in diesem Browser (`localStorage`), wird nie gesendet und steht nie im Link; „Home“ lässt ihn stehen, „Löschen“ entfernt ihn. Das Himmels-Panel zeigt die Ortszeit (Zeitzone des gewählten Orts, bei eigenen Koordinaten die des Browsers), das Zeitpanel bleibt UTC | „Ort ändern“ im Himmels-Panel (Handy: hinter `≡`) · `Esc` schließt zuerst das Formular |
| Zeit Start/Pause | Leertaste |
| Ereignis-Liste (ADR 0007): Button „Ereignisse“ im Zeitpanel klappt die nächsten 8 Ereignisse ab Uhrzeit auf (Fenster 2 a): Sonnen-/Mondfinsternisse mit Typ, Oppositionen Mars–Neptun, Konjunktionen < 1°; Klick = „Springe zu“ (Finsternis −6 h, „1 Stunde/s“, Fokus Erde; Opposition −3 d, „1 Tag/s“, Fokus Planet; Konjunktion −3 d, „1 Tag/s“, Fokus Erde). Fußzeile: Finsternis ±3 min, Opposition ±0,2 d, Konjunktion ±0,5 d; aus in Sandbox und Exosystem, nur 1800–2050 | Button „Ereignisse“ |
| Objektgruppen ausblenden (ADR 0010): Monde, Zwergplaneten, Asteroidengürtel, Kometen, Raumsonden, Satelliten, Bahnlinien, Labels (Exosystem: Bahnlinien, Labels, Habitable Zone, Vergleichsbahnen; Sandbox: nur Zwergplaneten, Bahnlinien, Labels). „Ruhig“ blendet Zwergplaneten, Gürtel, Kometen, Raumsonden, Satelliten und Vergleichsbahnen aus, erneut = alles an. Ein gewähltes ausgeblendetes Objekt erscheint allein; in der Liste ist Ausgeblendetes abgedunkelt | Abschnitt „▸ Anzeige“ zwischen Suche und Liste (Handy: hinter `≡`) · `H` = „Ruhig“ · „Alle einblenden“ bzw. `Shift+H` = alles an |
| Maßstab komprimiert ↔ real (animiert, ~2 s) | `M` · Button im Panel |
| Planetensystem wechseln (Sonnensystem, TRAPPIST-1, Proxima Cen, Kepler-90, 55 Cnc, HR 8799; lädt die Seite neu, Kamera und Datum starten neu; ohne Monde, Gürtel, Sonden, Sandbox) | Auswahlfeld oben im Körper-Panel · URL `?system=trappist-1` (`proxima-cen`, `kepler-90`, `55-cnc`, `hr-8799`) |
| Galaxiekarte (ADR 0008, Seite `galaxy.html`: Milchstraße als künstlerische Darstellung, Sonne bei 8,122 kpc markiert; Stufe „Sonnenumgebung“: Systeme in echter Richtung, Abstand logarithmisch (Taste `M` / Button „Maßstab: log | linear“ schaltet animiert auf linear, `scale=real` lädt linear), Ringe 10/100/1000 Lj, Pfeil zum Galaktischen Zentrum, Labels mit Entfernung, graue Orientierungspunkte (8 helle Sterne, Plejaden, Orionnebel; „≈“ bei Parallaxenfehler > 10 %); Klick auf ein System öffnet es, im System führt „Galaxiekarte“ zur Karte mit dem System im Fokus; Rückweg „Zum Sonnensystem“) | Button „Galaxiekarte“ neben dem Auswahlfeld · Button „Sonnenumgebung“ / „Zur Galaxie“ oder Klick auf das Label/den Marker „Sonnenumgebung“ · Klick auf Marker oder Label eines Systems = System öffnen · `M` = Maßstab log ↔ linear (nur Sonnenumgebung) · `Esc` = zurück zur Galaxie · URL `galaxy.html?level=near&focus=<id \| sun>[&scale=real]` (`quality` bleibt) · Ziehen/Rad/Rechtsklick wie im System |
| Sandbox-Modus (N-Body statt Kepler: Sonne, Planeten, Zwergplaneten; Spuren, Zeit rückwärts reversibel; Datumssprung oder „Zurücksetzen“ = Neustart; Monde, Gürtel, Sonden und Bahnellipsen aus; Banner „Sandbox – fiktive Bahnen“; Verlassen = Kepler) | `N` · Button „Sandbox“ im Panel, „Zurücksetzen“ |
| Sandbox: Masse des Fokus-Körpers ändern (×0 / 0,1 / 1 / 10 / 100 / 1000, Anzeige „Jupiter ×10“; Geschwindigkeit bleibt); Info-Panel zeigt Typ, Radius, Masse, Entfernung Sonne, Geschwindigkeit | Buttons − / + im Sandbox-Bereich des Zeitpanels |
| Sandbox: Besucherstern (1 M☉, Sonnenmaterial, `#ffd27f`) aus (−200, 15, 0) AU mit 20 km/s hinzufügen; erneuter Klick ersetzt ihn, „Zurücksetzen“ entfernt ihn (nicht wählbar, Label „Besucherstern“) | Button „Besucherstern“ im Sandbox-Bereich des Zeitpanels |
| Teilen-Link (ADR 0007): die Adresszeile spiegelt die Ansicht live (`replaceState`): `focus` (Körper-ID, `asteroid:<n>`, Sonden- oder Satelliten-ID wie `jwst`), `view=sky` (Himmel, ohne Standort), `t` (ISO-UTC, höchstens alle 2 s), `speed` (`realtime`, `minute`, `hour`, `day`, `week`, `month`, `year`), `dir=-1`, `paused=1`, `scale=real`, `sandbox=1`, `hide` (Komma-Liste ausgeblendeter Gruppen, ADR 0010), `system`; Standardwerte entfallen, `quality` bleibt. Reload oder Link stellt die Ansicht wieder her (Sandbox startet neu am Linkdatum, nur der Modus ist im Link); ungültige Werte werden einzeln ignoriert | Button „Link kopieren“ im Zeitpanel (ohne Clipboard-API: Eingabedialog) |

Panel unten rechts: Richtung, Geschwindigkeit (Echtzeit, 1 Minute/s, 1 Stunde/s, 1 Tag/s, 1 Woche/s, 1 Monat/s, 1 Jahr/s), Datumssprung, „Heute“.

## Roadmap

Details, Plan-Status und automatische Läufe: [docs/ROADMAP.md](docs/ROADMAP.md) (ADR 0001).

- [x] M0 Grundgerüst: Vite/TS/Three.js, Lint, Tests, CI + Pages-Deploy
- [x] M1 Statisches Sonnensystem: Sonne + 8 Planeten, komprimierter Maßstab, Labels, OrbitControls
- [x] M2 Bahnmechanik: Kepler-Elemente (JPL), Zeit-Engine, Bahnellipsen, Tests gegen Horizons
- [x] M3 Navigation: Klick-Fokus, Fly-to, Follow (Floating Origin → M5, erst im realen Maßstab nötig)
- [x] M4 Visuals: Texturen, Rotation/Achsneigung, Saturnringe, Bloom, Skybox
- [x] M5 Maßstab real ↔ komprimiert (Umschalter, animierter Übergang, Bahnlinien-Präzision per Anker)
- [x] M6 Monde, Zwergplaneten, Asteroidengürtel
- [x] M7 Info-Panel, Touch, Performance; Label-Verdeckung durch Ringe, Ring-Picking nur bei geladener Textur
- [x] M8 Raumsonden (Voyager, Pioneer, New Horizons, Cassini, Juno) und N-Body-Sandbox (ADR 0005; VSOP87 und WebXR gestrichen)
- [x] M9 Exoplanetensysteme: TRAPPIST-1 und weitere Systeme ohne Texturen, habitable Zone, Größenvergleich (ADR 0006)
- [x] M10 Teilen-Link, Kometen, Mondtheorie, Ereignis-Liste (Finsternisse, Oppositionen, Konjunktionen), schnellere Texturen (ADR 0007)
- [x] M11 Galaxiekarte: Milchstraße (künstlerische Darstellung) und Sonnenumgebung mit den Exosystemen und Orientierungspunkten (ADR 0008)
- [x] M12 3D-Modelle der Raumsonden (NASA) beim Fokus (ADR 0009)

## Lizenz der Texturen und Modelle

Texturen von [Solar System Scope](https://www.solarsystemscope.com/textures/),
lizenziert unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) – siehe `public/textures/ATTRIBUTION.md`.
Galaxiekarte: Milchstraßen-Illustration NASA/JPL-Caltech/R. Hurt (SSC/Caltech), künstlerische Darstellung (Credit-Pflicht, siehe ATTRIBUTION).
Mond-Texturen (`usgs_*`): gemeinfreie Globalmosaike des [USGS Astrogeology Science Center](https://planetarymaps.usgs.gov/) aus NASA/DLR-Missionsdaten.

Raumsonden-Modelle (`public/models/`): NASA / NASA VTAD, nach den [NASA Images and Media Usage Guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/), siehe `public/textures/ATTRIBUTION.md`.

Sternkatalog, Sternbilder und Deep-Sky-Objekte (`public/data/sky/stars.json`, `constellations.json`, `extras.json`): [d3-celestial](https://github.com/ofrohn/d3-celestial) 0.7.35, BSD-3-Clause, © 2015 Olaf Frohn,
neu erzeugen mit `node scripts/build-sky.mjs`. Milchstraße im Himmel (`milky-way-sky.webp`): bearbeitet aus der Sternentextur von Solar System Scope
(CC BY 4.0), neu erzeugen mit `python3 scripts/build-milky-way-sky.py`; siehe `public/textures/ATTRIBUTION.md`.

Ortsliste (`public/data/sky/places.json`): [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
neu erzeugen mit `node scripts/build-places.mjs`, siehe `public/textures/ATTRIBUTION.md`.

## Orientierungspunkte

`src/data/landmarks.json` ist von Hand kuratiert (SIMBAD war nicht erreichbar): Sternparallaxen aus der Hipparcos-Neureduktion (van Leeuwen 2007),
Plejaden 135,9 pc (Gaia Collaboration 2018), Orionnebel 388 pc (Kounkel et al. 2017). `scripts/fetch-landmarks.mjs` holt sie aus SIMBAD neu.

## Exoplanetendaten

TRAPPIST-1: Agol et al. 2021 (PSJ 2:1), kuratiert und gegen das Archiv abgeglichen. Proxima Cen, Kepler-90, 55 Cnc und HR 8799:
[NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/) (Tabelle `ps`, `default_flag=1`), geholt mit `scripts/fetch-exoplanets.mjs`.
Referenzen je Planet (Feld `source` in `src/data/exoplanets.json`): Proxima Cen – Suárez Mascareño et al. 2025; Kepler-90 – Cabrera et al. 2014,
Shallue & Vanderburg 2018, Shaw et al. 2025; 55 Cnc – Bourrier et al. 2018, Moutou et al. 2026; HR 8799 – Marois et al. 2008.
Fehlende Werte sind Defaults und als „geschätzt“ markiert (ADR 0006).
