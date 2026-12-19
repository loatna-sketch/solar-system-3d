#!/usr/bin/env python3
"""
Einmalig ausführen (Cloud: Host planetarymaps.usgs.gov -> asc-pds-services.s3.us-west-2.amazonaws.com freigeben):
    SSL_CERT_FILE=/root/.ccr/ca-bundle.crt python3 scripts/fetch-moon-textures.py [id ...]

Lädt gemeinfreie USGS-Astrogeology-Globalmosaike (ADR 0003, M6.6), bringt sie auf das Textur-Format der App
(equirektangular, 2048x1024, JPG q85, Länge 0° in der Bildmitte, Osten nach rechts) und schreibt public/textures/usgs_<id>.jpg (danach scripts/convert-textures.py: WebP, M10.2).
Die Längenkonvention jedes Mosaiks (PositiveEast/West, CenterLongitude, UpperLeftCornerX) kommt aus seiner .lbl-Datei.
Die Ergebnisse werden committet; CI und Build brauchen kein Netz. Abhängigkeiten: Pillow, numpy.
"""
import io
import re
import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
BASE = "https://planetarymaps.usgs.gov/mosaic/"  # leitet auf S3 weiter
OUT = Path(__file__).resolve().parent.parent / "public" / "textures"
W, H = 2048, 1024

# id (bodies.json) -> Mosaikname ohne Endung
MOSAICS = {
    "io": "Io_GalileoSSI-Voyager_Global_Mosaic_1km",
    "europa": "Europa_Galileo_Voyager_mosaic_global_500m",
    "ganymede": "Ganymede_Voyager_GalileoSSI_global_mosaic_1km",
    "callisto": "Callisto_Voyager_GalileoSSI_global_mosaic_1km",
    "enceladus": "Enceladus_Cassini_mosaic_global_110m",
    "tethys": "Tethys_Cassini_mosaic_global_293m",
    "dione": "Dione_Cassini_Voyager_mosaic_global_154m",
    "rhea": "Rhea_Cassini_Voyager_mosaic_global_417m",
    "titan": "Titan_ISS_P19658_Mosaic_Global_4km",
    "iapetus": "Iapetus_Cassini_Voyager_mosaic_global_783m",
    "phobos": "Phobos_ME_SRC_Mosaic_Global_16ppd",
    "triton": "Triton_Voyager2_ClrMosaic_GlobalFill_600m",
    "ceres": "Ceres_Dawn_FC_DLR_global_20ppd_Oct2015",
    "pluto": "Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit",
    "charon": "Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit",
}


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "solar-system-3d-texture-script"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return r.read()


def label_value(lbl: str, key: str, default=None):
    m = re.search(rf"^\s*{key}\s*=\s*([^\s<]+)", lbl, re.M | re.I)
    return m.group(1) if m else default


def convert(bid: str, name: str) -> None:
    lbl = get(BASE + name + ".lbl").decode("latin-1")
    for key in ("CenterLongitude", "LongitudeDirection", "EquatorialRadius", "Scale"):
        if label_value(lbl, key) is None:
            raise SystemExit(f"{bid}: Schlüssel {key} fehlt im Label")
    if float(label_value(lbl, "CenterLatitude", 0)) != 0:
        raise SystemExit(f"{bid}: CenterLatitude != 0 wird nicht unterstützt")
    clon = float(label_value(lbl, "CenterLongitude"))
    west = label_value(lbl, "LongitudeDirection").lower() == "positivewest"
    ulx = float(label_value(lbl, "UpperLeftCornerX", 0))
    radius = float(label_value(lbl, "EquatorialRadius"))
    scale = float(label_value(lbl, "Scale"))  # Pixel pro Grad
    # Ostlänge am linken Bildrand. Auch bei PositiveWest-Mosaiken ist das Bild nicht gespiegelt (Westlänge nimmt nach links zu):
    # Ostlänge = -Westlänge, x wächst nach Osten. Geprüft an Callisto/Valhalla (56°W) und Titan/Xanadu (100°W).
    left = (-clon if west else clon) + np.degrees(ulx / radius)
    img = Image.open(io.BytesIO(get(BASE + name + ".tif")))
    sw, sh = img.size
    print(f"{bid}: {sw}x{sh} px, {scale:.3f} px/°, links {left:.2f}°E, Mitte {clon}° {'W' if west else 'E'}")
    rows = round(180 * scale)
    if abs(sh - rows) > 2:
        raise SystemExit(f"{bid}: {sh} Zeilen, erwartet {rows} (Breitenbereich nicht -90…90?)")
    img = img.convert("RGB" if img.mode in ("RGB", "RGBA") else "L")
    cols = round(360 * scale)
    if sw < cols - 2:
        raise SystemExit(f"{bid}: {sw} Spalten, erwartet >= {cols} (weniger als 360° Länge)")
    img = img.crop((0, 0, min(cols, sw), sh)).resize((2 * W, H * 2), Image.LANCZOS)  # 360° in 4096 Spalten
    a = np.asarray(img)
    # Ziel: Spalte j <-> Ostlänge -180 + 360 (j + 0.5) / 4096
    j = np.arange(2 * W)
    lon_e = -180 + 360 * (j + 0.5) / (2 * W)
    src = np.floor(((lon_e - left) % 360) / 360 * (2 * W)).astype(int) % (2 * W)
    out = Image.fromarray(a[:, src]).resize((W, H), Image.LANCZOS)
    path = OUT / f"usgs_{bid}.jpg"
    out.save(path, quality=85, optimize=True)
    print(f"  -> {path.name}: {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    ids = sys.argv[1:] or list(MOSAICS)
    OUT.mkdir(parents=True, exist_ok=True)
    for bid in ids:
        convert(bid, MOSAICS[bid])
