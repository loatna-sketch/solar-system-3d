# Texturen

## Solar System Scope (CC BY 4.0)

Alle `2k_*`-Dateien in diesem Ordner stammen von **Solar System Scope** – https://www.solarsystemscope.com/textures/
und stehen unter der Lizenz **Creative Commons Attribution 4.0 International (CC BY 4.0)** –
https://creativecommons.org/licenses/by/4.0/

Unverändert übernommen (2k-Auflösung), geladen mit `scripts/fetch-textures.mjs`.
Die Namensnennung erscheint zusätzlich in der App (Zeitsteuerungs-Panel) und in der README.

`2k_moon.jpg` (Erdmond, M6.3): gleiche Quelle und Lizenz.

## USGS Astrogeology / NASA (gemeinfrei)

Alle `usgs_*.jpg` sind Globalmosaike des **USGS Astrogeology Science Center** (https://planetarymaps.usgs.gov/), erzeugt aus Daten
von NASA/DLR-Missionen (Voyager, Galileo, Cassini, Viking, Mars Express, Dawn, New Horizons). Bundes- bzw. NASA-Daten, gemeinfrei (public domain);
die Quellenangabe ist Höflichkeit, keine Pflicht.

Bearbeitet mit `scripts/fetch-moon-textures.py`: auf den Breitenbereich −90…90° und 360° Länge gebracht, Länge 0° in der Bildmitte, Osten rechts
(die Längenkonvention steht im `.lbl` jedes Mosaiks), auf 2048×1024 verkleinert, JPG Qualität 85, Graustufen bzw. (Triton) Farbe.
Schwarze Flächen sind unkartiertes Gelände (z. B. Südpol von Pluto/Charon, Nachtseite von Europa).

| Datei | Mosaik (USGS) |
|---|---|
| `usgs_io.jpg` | Io_GalileoSSI-Voyager_Global_Mosaic_1km |
| `usgs_europa.jpg` | Europa_Galileo_Voyager_mosaic_global_500m |
| `usgs_ganymede.jpg` | Ganymede_Voyager_GalileoSSI_global_mosaic_1km |
| `usgs_callisto.jpg` | Callisto_Voyager_GalileoSSI_global_mosaic_1km |
| `usgs_enceladus.jpg` | Enceladus_Cassini_mosaic_global_110m |
| `usgs_tethys.jpg` | Tethys_Cassini_mosaic_global_293m |
| `usgs_dione.jpg` | Dione_Cassini_Voyager_mosaic_global_154m |
| `usgs_rhea.jpg` | Rhea_Cassini_Voyager_mosaic_global_417m |
| `usgs_titan.jpg` | Titan_ISS_P19658_Mosaic_Global_4km |
| `usgs_iapetus.jpg` | Iapetus_Cassini_Voyager_mosaic_global_783m |
| `usgs_phobos.jpg` | Phobos_ME_SRC_Mosaic_Global_16ppd |
| `usgs_triton.jpg` | Triton_Voyager2_ClrMosaic_GlobalFill_600m |
| `usgs_ceres.jpg` | Ceres_Dawn_FC_DLR_global_20ppd_Oct2015 |
| `usgs_pluto.jpg` | Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit |
| `usgs_charon.jpg` | Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit |

Ohne USGS-Mosaik bleiben Mimas, Deimos und die Uranusmonde bei der Grundfarbe (es gibt keine globale Karte).
