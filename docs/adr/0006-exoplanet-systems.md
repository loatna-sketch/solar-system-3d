# ADR 0006: Exoplanetensysteme (M9)

**Status:** accepted (Plan 2026-12-17)

## Kernbefund

- **Gerüst:** `main.ts` baut die ganze Szene beim Laden aus einer Körperliste (`allBodies`). Bahn (`sim/kepler.ts`), Körper (`createBody`),
  Bahnlinien, Picking, Labels, Liste und Info-Panel hängen nur an `BodyData`. Ein Exosystem, das in `BodyData` übersetzt wird, läuft damit
  ohne neue Szenenlogik. Das Sonnensystem bleibt unverändert.
- **JPL-Form trägt Exoplaneten:** `elementsAt` rechnet `L(T) = L₀ + Rate · T`. Eine Exobahn ist eine feste Ellipse mit Rate nur in L
  (n · 36525 °/Jh). Die Bahnphase folgt aus Transitepoche T₀ und Periode P. Die Rechnung bleibt in double genau: TRAPPIST-1 b,
  L ≈ 2,4e6° im Jahr 2026, Rundungsfehler ≈ 5e-10°.
- **Maßstab:** Im komprimierten Maßstab läge TRAPPIST-1 b bei 8 · √0,0115 = 0,86 Einheiten **im** Stern (Radius 0,93 Einheiten). Jedes
  System braucht deshalb eine eigene Längeneinheit.
- **Daten:** Die Werte für TRAPPIST-1 sind aus Agol et al. 2021 kuratiert. Das Paper war aus der Plan-Session nicht erreichbar (arxiv, iop und
  ntrs sind DNS-blockiert), die Werte sind also nicht gegen die Tabelle geprüft. Sie sind aber in sich stimmig: Kepler III weicht < 0,05 % ab,
  die Stoßparameter liegen bei 0,07–0,38 (< 1, es gibt also einen Transit), und T_eq stimmt mit der Literatur überein (b 398 K, e 250 K).
  M9.4 gleicht sie zusätzlich gegen das NASA Exoplanet Archive ab.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Begriff „System“ | Ein Datensatz (Stern + Planeten). Gewählt über `?system=<id>` (fehlt oder unbekannt = Sonnensystem). Ein Wechsel lädt die Seite neu (User-Entscheidung): kein Abbau-Code, Deep-Link teilbar. Kamera und Datum starten neu. |
| Umschalter | Auswahlfeld oben im Körper-Panel („Sonnensystem“, „TRAPPIST-1“, …). Es setzt `system` in der URL, übrige Parameter (z. B. `quality`) bleiben. Seitentitel „TRAPPIST-1 – Sonnensystem 3D“. |
| Sonnensystem-Extras | Im Exosystem entfallen Monde, Gürtel, Raumsonden, Asteroiden-Suche und Sandbox (Button aus). Sie werden nicht geladen. |
| Datenmodell | `src/data/exoplanets.json` (eigene Schemafelder) → reine Umrechnung `toBodyData` in `src/sim/exoplanet.ts`. Danach ist alles `BodyData`. |
| Bezugsrahmen | Systemrahmen statt Ekliptik: Bezugsebene = mittlere Bahnebene, Blickrichtung zur Erde fest (siehe Regeln). |
| Unbekannte Werte | Defaults mit Flag `estimated`. Ab M9.3 zeigt das UI „(geschätzt)“. |
| Maßstab | Je System eine Längeneinheit λ: Der äußerste Planet liegt da, wo im Sonnensystem Neptun liegt. |
| Look | Ohne Planetentexturen. Sternfarbe aus T_eff (Sonnentextur getönt), Planetenfarbe als Klasse Typ × Temperatur (User-Entscheidung), habitable Zone als Ring. |
| Systeme | M9.1 TRAPPIST-1 (kuratiert). M9.4 Proxima Cen, Kepler-90, 55 Cnc, HR 8799 per Fetch-Skript (NASA Exoplanet Archive). |

## Regeln & Startwerte

### Datenschema (`src/data/exoplanets.json`, M9.1)
```jsonc
[{ "id": "trappist-1", "name": "TRAPPIST-1", "distancePc": 12.47, "source": "Agol et al. 2021, PSJ 2:1",
   "star": { "radiusSun": 0.1192, "massSun": 0.0898, "teffK": 2566, "luminositySun": 5.53e-4 },
   "planets": [{ "id": "trappist-1b", "name": "TRAPPIST-1 b", "periodDays": 1.510826, "t0Bjd": 2457257.55044,
                 "aAu": 0.01154, "radiusEarth": 1.116, "massEarth": 1.374, "inclinationDeg": 89.728, "e": 0 }] }]
```
- **Pflicht:** System `id`, `name`, Stern `radiusSun`, `massSun`, `teffK`. Je Planet `id`, `name`, `periodDays` und `radiusEarth` oder `massEarth`.
- **Optional** (fehlt oder `null`): `distancePc`, `luminositySun`, `aAu`, `e`, `omegaDeg` (ω, Argument des Periastrons), `inclinationDeg`
  (i zur Himmelsebene), `t0Bjd` (Transit- bzw. Konjunktionsmitte), `tPeriBjd` (Periastron), `radiusEarth`, `massEarth`.
- Ein Planet ohne Pflichtfeld wird beim Fetch verworfen (Warnung im Skript). Die Liste der Planeten ist nach P sortiert.

### Defaults (Flag `estimated` je Feld)
| Feld fehlt | Default | Anzeige |
|---|---|---|
| e | 0 | geschätzt |
| ω | 90° (Konjunktion = Periastron) | geschätzt (nur bei e > 0 angezeigt) |
| i | i_sys (siehe Rahmen), keins bekannt: 90° | geschätzt |
| Ω (Knoten am Himmel) | für alle Planeten gleich, nie bekannt | nicht angezeigt |
| t0Bjd | tPeriBjd: M = 0 bei T_peri; sonst Konjunktion bei J2000 | „Bahnposition geschätzt“ |
| aAu | Kepler III: a = (M★ · (P/365,25)²)^(1/3) AU | berechnet (kein Flag) |
| radiusEarth | aus der Masse nach Chen & Kipping 2017: R = M^0,279 (M ≤ 2,04 M⊕), sonst R = min(1,220 · (M/2,04)^0,589, 11,2) (stetig bei 2,04 M⊕; Deckel 1 R_J) | geschätzt |
| luminositySun | R★² · (T_eff/5772)⁴ (TRAPPIST-1: 5,55e-4) | berechnet |

### Systemrahmen und Bahnphase (`src/sim/exoplanet.ts`, M9.1)
- **Bezugsebene:** i_sys = Median der bekannten i (keins bekannt: 90°). Die Erde liegt in Richtung **d = (0, sin i_sys, cos i_sys)**.
  Ein Transitsystem hat d ≈ +y, also in der Ebene (Szene −z); ein Planet mit i = 0 (Draufsicht) hat d = +z.
- **Je Planet:** I = |i − i_sys|, Ω = 0° (i ≥ i_sys) bzw. 180°, ω = ω_exo. Daraus ϖ = Ω + ω. TRAPPIST-1: i_sys = 89,778°, I ≤ 0,12°.
- **Phase:** Transit bzw. Konjunktion bei u = ω + f = 90°. Rechnung: f_tr = 90° − ω → E_tr = 2 · atan(√((1−e)/(1+e)) · tan(f_tr/2))
  → M_tr = E_tr − e · sin E_tr; n = 360/P °/d. Elemente: `L = [ϖ + M_tr − n · (T₀ − 2451545,0), n · 36525]`, `longPeri = [ϖ, 0]`,
  `longNode = [Ω, 0]`, `I = [I, 0]`, `a = [a, 0]`, `e = [e, 0]`.
- **Korrektur (M9.1):** Für Ω = 180° kippt die Bahnebene zur anderen Seite, der erdnächste Punkt liegt bei u = Ω + 90° = 270° (mit u = 90°
  stünde der Planet beim Transit hinter dem Stern, b, f, g von TRAPPIST-1). Die Phasenrechnung ist unverändert (f_tr = 90° − ω); `longPeri` = ω
  (nicht Ω + ω), damit der Transit für beide Fälle bei T₀ liegt. Der Test prüft die Richtung gegen die Projektion von d auf die Bahnebene
  (für I = 0 ist das d selbst projiziert, der Winkel zu d beträgt 90° − i_sys = 0,22°).
- **Korrektur Testgrenze:** Übersicht TRAPPIST-1 gegen Sonnensystem ± 1,5 % statt ± 1 % (gemessen 1,03 % im ungünstigeren Maßstab): Neptuns Aphel enthält e = 0,009, das Exosystem hat e = 0.
- BJD_TDB wird als JD behandelt. Der Fehler beträgt ≤ ≈ 10 min und ist kleiner als die TTVs von TRAPPIST-1 (bis ≈ 30 min).
- **Stern:** `type: 'star'`, Radius R★ · 695 700 km, `texture: '2k_sun.jpg'`. In M9.1 ist `color` ein Platzhalter `#ffa24c`, ab M9.2 aus T_eff.
- **Planeten:** `type: 'planet'`, Radius R · 6371 km, ohne Textur, Farbe in M9.1 `#9c9690`.
- **Pol und Rotation:** Pol = RA/Dec des Ekliptik-Nordpols (270°, 66,5607°), damit steht die Achse senkrecht auf der Bezugsebene und
  `rotation.ts` bleibt unverändert. Rotation gebunden: `synchronous: true`, `rotation = { w0: 0, rate: 360/P }`.

### Maßstab je System (`src/scale.ts`, M9.1)
- λ = a_außen / 30,069923 AU (a von Neptun). Für das Sonnensystem gilt λ = 1.
- `systemScales(λ) → { compressed, real }`: komprimiert = `COMPRESSED` mit `distanceFactor = 8 · λ^−0,5` (Radien unverändert);
  real = `REAL` mit `distanceFactor = 8/λ` und `radiusFactor = 8/(λ · AU_KM)`. Für λ = 1 sind beide Konfigurationen exakt `COMPRESSED`/`REAL`.
  `main.ts` blendet mit `blendScale(scales.compressed, scales.real, t)`.
- TRAPPIST-1: λ = 0,002058. Komprimiert: Stern 0,93 Einheiten, b bei 18,9, h bei 43,9 (Neptun 43,9). Real: Stern 2,15, b bei 44,9, h bei 240,6.

### Start (M9.1)
- Uhr: jetzt. Geschwindigkeit = Preset, das P_innen/20 Tage pro Sekunde am nächsten liegt (log). TRAPPIST-1: 0,076 d/s → „1 Stunde/s“.
  Das Sonnensystem bleibt bei „1 Woche/s“.
- Liste: Stern, dann die Planeten nach P. Keine Gruppen. Die Suche findet nur die Körper des Systems.

### Look (M9.2)
- **Sternfarbe:** Schwarzkörper → sRGB nach der Näherung von Tanner Helland (T/100; R = 255 für T ≤ 6600 K, sonst 329,70 · (t−60)^−0,13320;
  G = 99,471 · ln t − 161,12 für T ≤ 6600 K, sonst 288,12 · (t−60)^−0,075515; B = 255 ab 6600 K, 0 bis 1900 K, dazwischen
  138,52 · ln(t−10) − 305,04; geklemmt auf 0–255). Ergebnis: 2566 K → `#ffa24c`, 5772 K → `#fff2e6`, 10 000 K → `#cadaff`.
  Der Stern bekommt die Sonnentextur mit `tintTexture`. Das Licht bleibt weiß, damit die Planetenfarben lesbar bleiben.
- **T_eq** = T_eff · √(R★ / 2a), Albedo 0. TRAPPIST-1: b 398, c 340, d 286, e 250, f 218, g 197, h 172 K. Erde 278 K, Venus 327 K, Mars 225 K.
- **Typ nach Radius:** Gesteinsplanet < 1,6 R⊕; neptunartig 1,6 bis < 6 R⊕; Gasriese ≥ 6 R⊕.
- **Planetenfarbe (Klasse Typ × T_eq):**

  | Typ | Band | Farbe |
  |---|---|---|
  | Gesteinsplanet | gefroren < 175 K | `#cfd8e0` |
  | Gesteinsplanet | gemäßigt 175 bis < 320 K | `#7c9a8a` |
  | Gesteinsplanet | heiß 320 bis < 1000 K | `#b89a78` |
  | Gesteinsplanet | Lava ≥ 1000 K | `#c8502a` |
  | neptunartig | kalt < 400 K | `#8fc8e0` |
  | neptunartig | warm ≥ 400 K | `#a8b8c8` |
  | Gasriese | < 1000 K | `#d2b48c` |
  | Gasriese | heißer Jupiter ≥ 1000 K | `#c8885a` |

  TRAPPIST-1: b und c heiß, d bis g gemäßigt, h gefroren.
- **Habitable Zone** nach Kopparapu et al. 2014 (ApJL 787 L29, 1 M⊕): S_eff = S₀ + a·T + b·T² + c·T³ + d·T⁴ mit T = T_eff − 5780 K
  (T_eff auf 2600–7200 K geklemmt), Abstand = √(L/S_eff) AU.
  Innen (Runaway Greenhouse): S₀ 1,107, a 1,332e-4, b 1,580e-8, c −8,308e-12, d −1,931e-15.
  Außen (Maximum Greenhouse): S₀ 0,356, a 6,171e-5, b 1,698e-9, c −3,198e-12, d −5,575e-16.
  Sonne: 0,950–1,676 AU. TRAPPIST-1: 0,0246–0,0498 AU, also liegen e, f und g innen, d knapp davor und h dahinter.
  Der Ring liegt in der Bezugsebene: `RingGeometry` von `sceneDistance(innen)` bis `sceneDistance(außen)`, 128 Segmente, `#3fa36b`,
  Deckkraft 0,15, beidseitig, `depthWrite: false`, nicht wählbar. Er wird bei Maßstabswechsel und Übergang neu gesetzt. Nur in Exosystemen.

### Größenvergleich (M9.3)
- **Geisterbahnen:** Die Bahnen von Merkur und Erde (a, e aus `bodies.json` zu J2000; ϖ = Ω = I = 0) liegen in der Bezugsebene des Systems,
  mit dessen Maßstab. Gestrichelt (`LineDashedMaterial`), `#8899aa`, Deckkraft 0,35, Label „Merkurbahn“/„Erdbahn“ (nicht wählbar).
  TRAPPIST-1 komprimiert: Merkur 110, Erde 176 Einheiten. Die Zoomgrenze ist im Exosystem 4 × Fit von max(Übersicht, Erdbahn).
- **Richtung Erde:** Ein Label „→ Erde (40,7 Lj)“ steht in Richtung d auf Höhe der Übersicht. Lj = pc · 3,26156.
- **Info-Panel Exoplanet** (`exoRows`): Typ (Gesteinsplanet/neptunartig/Gasriese), Radius und Masse in R⊕/M⊕, „Ein Jahr = 1,51 Tage“
  (`formatPeriod`), Abstand zum Stern in AU und „x % der Merkurbahn“, Einstrahlung S = L/a² („4,15 × Erde“), T_eq („398 K · Erde 278 K“),
  i zur Sichtlinie. Werte mit Flag tragen „(geschätzt)“; ein Planet ohne t0Bjd trägt „Bahnposition geschätzt“.
- **Info-Panel Stern:** Typ, Radius (R☉), Masse (M☉), T_eff, Leuchtkraft (L☉), Entfernung in Lj.
- Im Exosystem heißt die Zeile „Entfernung Stern“ statt „Entfernung Sonne“. Die Zeile „Entfernung Erde“ entfällt (es gibt keine Erde im System).

### Weitere Systeme (M9.4)
- `scripts/fetch-exoplanets.mjs`: `https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=…&format=json`, Tabelle `ps` mit `default_flag=1`
  (eine konsistente Referenz je Planet). Hosts: `Proxima Cen`, `Kepler-90`, `55 Cnc`, `HR 8799`.
- Spalten: `hostname, pl_name, pl_letter, pl_orbper, pl_orbsmax, pl_orbeccen, pl_orblper, pl_orbincl, pl_tranmid, pl_orbtper, pl_rade,
  pl_bmasse, st_teff, st_rad, st_mass, st_lum` (log₁₀ L☉), `sy_dist, pl_refname`.
- Die Zeile wird über eine reine Funktion `rowToPlanet` (in `src/sim/exoplanet.ts`, Defaults wie oben) umgesetzt. Das Skript schreibt die
  Systeme in `src/data/exoplanets.json` und lässt TRAPPIST-1 (kuratiert) stehen. Die Quelle je Planet kommt aus `pl_refname` und steht in ATTRIBUTION.
- Netz: Der Implementierungslauf fordert die Freigabe `exoplanetarchive.ipac.caltech.edu` an (`update_environment`/`create_environment`).
- Er gleicht TRAPPIST-1 gegen die Archivzeilen ab (`ps`, `default_flag=1`). Abweichungen werden im PR berichtet, nicht still überschrieben.
- Der Umschalter listet die Systeme datengetrieben. M9.4 braucht deshalb keine UI-Änderung.

## Inkremente

- **M9.1** Umschalter + TRAPPIST-1: Schema, `toBodyData` (Rahmen, Phase, Defaults), `systemScales`, `?system=`, Startgeschwindigkeit.
  Das Info-Panel zeigt vorerst die Standardzeilen (i = Inklination im Systemrahmen); M9.3 ersetzt sie.
- **M9.2** Look: Sternfarbe, Planetenklassen, habitable Zone.
- **M9.3** Größenvergleich: Geisterbahnen, Richtung Erde, Info-Panel Exo.
- **M9.4** Weitere Systeme per Fetch-Skript.
- Später (nicht M9): Sandbox für Exosysteme (Resonanzkette TRAPPIST-1), Position am Sternhimmel.

## Testgrenzen (Startwerte)

| Inkrement | Test | Grenze |
|---|---|---|
| M9.1 | Planetenrichtung bei T₀ + n·P (n = 0, ±1000) parallel zu d | < 1e-6 rad |
| M9.1 | bei T₀ + P/2 hinter dem Stern (Skalarprodukt mit d < 0) | alle 7 |
| M9.1 | Transit sichtbar: a · cos i < R★ + R_p | alle 7 |
| M9.1 | Kepler III: a³/P² gegen M★ | < 2 % |
| M9.1 | Umlaufzeit aus der L-Rate = P | rel. < 1e-9 |
| M9.1 | `systemScales(1)` = `COMPRESSED`/`REAL` | exakt |
| M9.1 | Übersicht TRAPPIST-1 gegen Sonnensystem (komprimiert und real) | ± 1 % |
| M9.1 | b außerhalb des Sterns (komprimiert, real) | Abstand > 10 R★,Szene |
| M9.1 | `systemFromSearch`: fehlt/unbekannt → Sonnensystem; `systemHref` behält `quality` | – |
| M9.1 | Defaults: e fehlt → 0 und `estimated`, i fehlt → i_sys, a fehlt → Kepler III | – |
| M9.2 | HZ Sonne 0,950/1,676 AU | ± 0,005 AU |
| M9.2 | HZ TRAPPIST-1 0,0246/0,0498 AU; e, f, g innen, d und h außen | ± 0,001 AU |
| M9.2 | T_eq b 398 K, e 250 K, Erde 278 K | ± 3 K |
| M9.2 | Helland 2566 K / 5772 K / 10 000 K wie oben | je Kanal ± 2 |
| M9.2 | Farbklassen an den Bandgrenzen (174/175, 319/320, 999/1000 K; 1,59/1,6/5,99/6 R⊕) | – |
| M9.3 | Zeilen b: „1,51 d“, „4,15 × Erde“, „398 K“; Default-Feld mit „(geschätzt)“; Stern-Zeilen; 12,47 pc → 40,7 Lj | – |
| M9.3 | Geisterbahn-Radius = `sceneDistance(a)` im Systemmaßstab | < 1e-9 |
| M9.4 | `rowToPlanet` (Fixture-Zeile) inkl. Defaults und Flags; Chen & Kipping (1 M⊕ → 1 R⊕, 317,8 M⊕ → 11,2 R⊕) | – |
| M9.4 | je System: Kepler III < 5 %, a monoton mit P, keine NaN; Proxima b ohne t0 → „Bahnposition geschätzt“ | – |
| M9.4 | TRAPPIST-1 kuratiert gegen Archiv: P | < 1e-4 d |
| M9.4 | TRAPPIST-1 kuratiert gegen Archiv: R, M | < 5 % (Abweichung berichten) |

## TRAPPIST-1 (Agol et al. 2021, PSJ 2:1, doi 10.3847/PSJ/abd022; nicht gegen die Tabelle geprüft, siehe Kernbefund)

Stern: M 0,0898 M☉, R 0,1192 R☉, T_eff 2566 K, L 5,53e-4 L☉, Entfernung 12,47 pc (40,7 Lj).

| | P [d] | T₀ [BJD_TDB − 2 450 000] | R [R⊕] | M [M⊕] | a [AU] | i [°] |
|---|---|---|---|---|---|---|
| b | 1,510826 | 7257,55044 | 1,116 | 1,374 | 0,01154 | 89,728 |
| c | 2,421937 | 7258,58728 | 1,097 | 1,308 | 0,01580 | 89,778 |
| d | 4,049219 | 7257,06768 | 0,788 | 0,388 | 0,02227 | 89,896 |
| e | 6,101013 | 7257,82771 | 0,920 | 0,692 | 0,02925 | 89,793 |
| f | 9,207540 | 7257,07426 | 1,045 | 1,039 | 0,03849 | 89,740 |
| g | 12,352446 | 7257,71462 | 1,129 | 1,321 | 0,04683 | 89,742 |
| h | 18,772866 | 7249,60676 | 0,755 | 0,326 | 0,06189 | 89,805 |

e = 0 für alle Planeten (Paper: e < 0,01). Der Wert wird ohne Flag übernommen, ω entfällt.

## Verworfen

- **Live-Wechsel ohne Neuladen:** Die gesamte Szene in `main.ts` (Labels, Picking, Linien, Gürtel, Sonden, Sandbox) müsste abbaubar werden.
  Das wäre ein großer Umbau ohne Lerngewinn (User-Entscheidung: Neuladen).
- **Stufenlose Temperaturrampe für Planetenfarben:** Gestein und Gas wären an der Farbe nicht unterscheidbar (User-Entscheidung: Klassen).
- **Ekliptik als Bezugsrahmen für Exosysteme:** Die Lage der Systeme am Himmel kommt erst mit „Position am Sternhimmel“ (später).
  Der Systemrahmen hält die Bahnebene horizontal und die Transitgeometrie exakt.
- **Tabelle `pscomppars`:** Sie mischt Referenzen je Planet und füllt Lücken mit eigenen Rechenwerten. `ps` mit `default_flag=1` plus eigene,
  markierte Defaults bleibt nachvollziehbar.
- **Lichtfarbe = Sternfarbe:** Die Planeten-Farbklassen wären unter orangem Licht nicht mehr lesbar.
