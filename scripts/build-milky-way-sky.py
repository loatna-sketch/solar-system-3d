#!/usr/bin/env python3
"""Milchstraße für den Himmel (ADR 0013, M16.5) aus der Sternentextur (Solar System Scope, CC BY 4.0).

Ohne Einzelsterne (Medianfilter 9 px), 1024 × 512, Helligkeit × 3 vor dem WebP-Schreiben (q 82).
Ausrichtung wie die Quelle: galaktisch, Süden oben.
Aufruf: python3 scripts/build-milky-way-sky.py (braucht Pillow)
"""
from pathlib import Path

from PIL import Image, ImageFilter

TEXTURES = Path(__file__).resolve().parent.parent / "public" / "textures"
SIZE = (1024, 512)
MEDIAN_PX = 9
BRIGHTNESS = 3

source = Image.open(TEXTURES / "2k_stars_milky_way.webp").convert("RGB")
image = source.filter(ImageFilter.MedianFilter(MEDIAN_PX)).resize(SIZE, Image.LANCZOS)
image = image.point(lambda v: min(255, v * BRIGHTNESS))
target = TEXTURES / "milky-way-sky.webp"
image.save(target, "WEBP", quality=82, method=6)
print(f"{target.name}: {target.stat().st_size} Bytes, Maximum {max(high for _, high in image.getextrema())}")
