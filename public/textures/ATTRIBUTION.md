# Texturen

## Solar System Scope (CC BY 4.0)

Alle `2k_*`-Dateien in diesem Ordner stammen von **Solar System Scope** – https://www.solarsystemscope.com/textures/
und stehen unter der Lizenz **Creative Commons Attribution 4.0 International (CC BY 4.0)** –
https://creativecommons.org/licenses/by/4.0/

Inhaltlich unverändert übernommen (2k-Auflösung), geladen mit `scripts/fetch-textures.mjs`; seit M10.2 als WebP (Qualität 82, gleiche Auflösung) umgewandelt mit `scripts/convert-textures.py`.
Die Namensnennung erscheint zusätzlich in der App (Zeitsteuerungs-Panel) und in der README.

`2k_moon.webp` (Erdmond, M6.3): gleiche Quelle und Lizenz.

`milky-way-sky.webp` (Himmel von der Erde, M16.5): **bearbeitet** aus `2k_stars_milky_way.webp` (Solar System Scope, CC BY 4.0) mit
`scripts/build-milky-way-sky.py`: Einzelsterne entfernt (Medianfilter 9 px), auf 1024 × 512 verkleinert, in Graustufen, Helligkeit × 5, Gauß-Weichzeichner 3 px, WebP (q 92).

## USGS Astrogeology / NASA (gemeinfrei)

Alle `usgs_*.webp` sind Globalmosaike des **USGS Astrogeology Science Center** (https://planetarymaps.usgs.gov/), erzeugt aus Daten
von NASA/DLR-Missionen (Voyager, Galileo, Cassini, Viking, Mars Express, Dawn, New Horizons). Bundes- bzw. NASA-Daten, gemeinfrei (public domain);
die Quellenangabe ist Höflichkeit, keine Pflicht.

Bearbeitet mit `scripts/fetch-moon-textures.py`: auf den Breitenbereich −90…90° und 360° Länge gebracht, Länge 0° in der Bildmitte, Osten rechts
(die Längenkonvention steht im `.lbl` jedes Mosaiks), auf 2048×1024 verkleinert, JPG Qualität 85 (seit M10.2 zusätzlich per `scripts/convert-textures.py` nach WebP, Qualität 82), Graustufen bzw. (Triton) Farbe.
Schwarze Flächen sind unkartiertes Gelände (z. B. Südpol von Pluto/Charon, Nachtseite von Europa).

| Datei | Mosaik (USGS) |
|---|---|
| `usgs_io.webp` | Io_GalileoSSI-Voyager_Global_Mosaic_1km |
| `usgs_europa.webp` | Europa_Galileo_Voyager_mosaic_global_500m |
| `usgs_ganymede.webp` | Ganymede_Voyager_GalileoSSI_global_mosaic_1km |
| `usgs_callisto.webp` | Callisto_Voyager_GalileoSSI_global_mosaic_1km |
| `usgs_enceladus.webp` | Enceladus_Cassini_mosaic_global_110m |
| `usgs_tethys.webp` | Tethys_Cassini_mosaic_global_293m |
| `usgs_dione.webp` | Dione_Cassini_Voyager_mosaic_global_154m |
| `usgs_rhea.webp` | Rhea_Cassini_Voyager_mosaic_global_417m |
| `usgs_titan.webp` | Titan_ISS_P19658_Mosaic_Global_4km |
| `usgs_iapetus.webp` | Iapetus_Cassini_Voyager_mosaic_global_783m |
| `usgs_phobos.webp` | Phobos_ME_SRC_Mosaic_Global_16ppd |
| `usgs_triton.webp` | Triton_Voyager2_ClrMosaic_GlobalFill_600m |
| `usgs_ceres.webp` | Ceres_Dawn_FC_DLR_global_20ppd_Oct2015 |
| `usgs_pluto.webp` | Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit |
| `usgs_charon.webp` | Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit |

Ohne USGS-Mosaik bleiben Mimas, Deimos und die Uranusmonde bei der Grundfarbe (es gibt keine globale Karte).

## Kometen-Bahnelemente

`src/data/comets.json` und `src/sim/__fixtures__/horizons-comets.json`: oskulierende Elemente bzw. Vektoren aus dem JPL-Horizons-System
(NASA/JPL, Solar System Dynamics, `ssd.jpl.nasa.gov`), erzeugt mit `scripts/fetch-comets.mjs`. NASA-Daten, gemeinfrei (public domain).

## Mondtheorie (Erdmond)

`src/sim/moon.ts`: Algorithmus und Reihenglieder (Tabellen 47.A und 47.B, gekürzte ELP-2000/82) nach Jean Meeus, *Astronomical Algorithms*, Kap. 47;
die Koeffizienten stammen aus dem npm-Paket [`astronomia`](https://github.com/commenthol/astronomia) 4.3.1 (`lib/moonposition.cjs`),
MIT-Lizenz, © 2013 Sonia Keys, © 2016 commenthol. Die Tabellen wurden per Skript aus dem Paket erzeugt; zur Laufzeit gibt es keine Abhängigkeit
(das Paket ist nur devDependency). Vergleichsdaten: `src/sim/__fixtures__/horizons-moon-theory.json` (JPL Horizons, NASA/JPL, gemeinfrei).

> The MIT License (MIT) – Copyright (c) 2013 Sonia Keys, Copyright (c) 2016 commenthol. Permission is hereby granted, free of charge, to any person
> obtaining a copy of this software and associated documentation files, to deal in the Software without restriction, including without limitation
> the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies, subject to the inclusion of this notice. The software
> is provided "as is", without warranty of any kind.

## Milchstraße (Galaxiekarte)

`milky-way.webp`: Spitzer-Illustration „The Milky Way Galaxy“ (ssc2008-10a, JPL Photojournal PIA10748, unbeschriftete Fassung), Credit: **NASA/JPL-Caltech/R. Hurt (SSC/Caltech)**.
Künstlerische Darstellung auf Grundlage von Modellen, keine Messung. Nutzung nach der JPL-Bildrichtlinie frei, Namensnennung erforderlich;
auf 2048 × 2048 skaliert und als WebP (q 82) gespeichert (`scripts/convert-textures.py`).

## Orientierungspunkte (Galaxiekarte)

`src/data/landmarks.json` (keine Textur): Parallaxen der Hipparcos-Neureduktion (van Leeuwen 2007, A&A 474, 653), Plejaden nach Gaia Collaboration 2018 (A&A 616, A10),
Orionnebel nach Kounkel et al. 2017 (ApJ 834, 142); von Hand kuratiert.

## Raumsonden- und Satelliten-Modelle (`public/models/`, NASA)

3D-Modelle von NASA (`assets.science.nasa.gov`). NASA bietet sie als „free to download and use“ an; es gelten die
NASA Images and Media Usage Guidelines (https://www.nasa.gov/nasa-brand-center/images-and-media/). Keine Billigung dieses Projekts durch NASA.
VTAD = NASA Visualization Technology Applications and Development.

| Datei | Quelle | Credit |
|---|---|---|
| `voyager.glb` (Voyager 1/2) | https://science.nasa.gov/resource/voyager-3d-model/ | NASA/VTAD |
| `pioneer.glb` (Pioneer 10/11) | https://science.nasa.gov/3d-resources/pioneer/ | NASA (die Seite nennt keinen) |
| `new-horizons.glb` | https://science.nasa.gov/resource/new-horizons-3d-model/ | NASA/VTAD |
| `cassini.glb` | https://science.nasa.gov/resource/cassini-3d-model/ | NASA/VTAD |
| `juno.glb` | https://science.nasa.gov/resource/juno-3d-model/ | NASA/VTAD |
| `jwst.glb` | `https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/james-webb-space-telescope-(b)/James%20Webb%20Space%20Telescope%20(B).glb` | NASA |
| `hubble.glb` | `https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/hubble-space-telescope-(a)/Hubble%20Space%20Telescope%20(A).glb` | NASA |
| `iss.glb` | `https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/international-space-station-(iss)-(b)/International%20Space%20Station%20(ISS)%20(B).glb` | NASA |
| `chandra.glb` | `https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/chandra-x-ray-observatory/Chandra%20X-ray%20Observatory.glb` (geladen 2026-12-25) | NASA |
| `tess.glb` | `https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model/transiting-exoplanet-survey-satellite-(tess)-(b)/Transiting%20Exoplanet%20Survey%20Satellite%20(TESS)%20(B).glb` (geladen 2026-12-25) | NASA |

Bearbeitet mit `scripts/build-models.mjs`: Hilfswürfel entfernt, Netze verbunden, Meshopt-komprimiert, Texturen als WebP (≤ 1024², Juno 512²),
Metallic ≤ 0,3 und Roughness ≥ 0,4.
Satelliten (M14.7, ADR 0011): zentriert, JWST und ISS auf ≤ 60 000 Dreiecke reduziert (Normalen neu gerechnet; ISS-Segel als vier Flügel abgetrennt und eingefärbt),
Animationen der ISS entfernt, dazu sieben abseits schwebende Scheiben der Quelle.
Chandra und TESS (M14.8): zentriert. Bei TESS hing in der Quelle bei zwei Materialien die Normal-Map als Grundfarbe; sie liegt jetzt im Normal-Kanal, die Flächen sind grau eingefärbt.

## Ortsliste (`public/data/sky/places.json`)

Orte aus [GeoNames](https://www.geonames.org/), lizenziert unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
über das npm-Paket `all-the-cities` 3.1.0 (Stand 2020). Zeitzonen aus `tz-lookup` 6.1.25 (CC0).
Bearbeitet mit `scripts/build-places.mjs`: Auswahl (AT/LI alle Orte, DE/CH ab 20 000, sonst ab 1 Mio. Einwohner, ohne Stadtteile),
deutsche Namen, Zusätze bei Doppelnamen, Koordinaten auf 0,01° gerundet.

## Sternkatalog und Sternbilder (`public/data/sky/stars.json`, `constellations.json`, `extras.json`)

Sterne bis 6 mag (Position J2000, Helligkeit, B−V, Namen bis 2 mag) aus [`d3-celestial`](https://github.com/ofrohn/d3-celestial) 0.7.35,
BSD-3-Clause; nur diese Daten werden ausgeliefert, nicht der Code. Erzeugt mit `scripts/build-sky.mjs` (RA/Dec und B−V auf 0,001 gerundet).
Aus demselben Paket: Linien und deutsche Namen der 88 Sternbilder; acht Sternnamen im Skript eingedeutscht.
`extras.json` (M16.10): Positionen, Helligkeit und deutsche Namen von fünf Deep-Sky-Objekten aus `dsos.6.json`/`dsonames.json` desselben Pakets
(Orionnebel und Praesepe anders geschrieben bzw. benannt, h und χ Persei zu einem Eintrag gemittelt, mag 3,1); das Galaktische Zentrum ist der
Ursprung der galaktischen Koordinaten (IAU), kein Katalogobjekt.

> Copyright (c) 2015, Olaf Frohn
> All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
>
> 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
>
> 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
>
> 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
