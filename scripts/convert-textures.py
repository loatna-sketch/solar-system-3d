#!/usr/bin/env python3
"""Wandelt alle public/textures/*.jpg in WebP um (ADR 0007, M10.2): Qualität 82, method=6, gleiche Auflösung.
Die JPGs werden danach gelöscht. Das Ring-PNG (Alpha) bleibt. Aufruf: python3 scripts/convert-textures.py [--keep]"""
import sys
from pathlib import Path

from PIL import Image

DIR = Path(__file__).resolve().parent.parent / "public" / "textures"
QUALITY = 82
keep = "--keep" in sys.argv

total_in = total_out = 0
for jpg in sorted(DIR.glob("*.jpg")):
    out = jpg.with_suffix(".webp")
    with Image.open(jpg) as im:
        size = im.size
        im.convert("RGB").save(out, "WEBP", quality=QUALITY, method=6)
    with Image.open(out) as im:
        assert im.size == size, f"{out.name}: Auflösung geändert"
    a, b = jpg.stat().st_size, out.stat().st_size
    total_in, total_out = total_in + a, total_out + b
    print(f"{jpg.name:32} {a / 1024:8.0f} KB -> {out.name:32} {b / 1024:8.0f} KB")
    if not keep:
        jpg.unlink()
print(f"gesamt {total_in / 1024:.0f} KB -> {total_out / 1024:.0f} KB")
