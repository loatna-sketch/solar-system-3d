#!/usr/bin/env python3
"""Milchstraße für den Himmel (ADR 0013, M16.5) aus der Sternentextur (Solar System Scope, CC BY 4.0).

Ohne Einzelsterne (Medianfilter 9 px), 1024 × 512, grau (das dunkeladaptierte Auge sieht keine Farbe), Helligkeit × 5,
weich gezeichnet (Gauß 3 px), WebP q 92.
Ausrichtung wie die Quelle: galaktisch, Süden oben.
Aufruf: python3 scripts/build-milky-way-sky.py (braucht Pillow)
"""
from pathlib import Path

from PIL import Image, ImageFilter

TEXTURES = Path(__file__).resolve().parent.parent / "public" / "textures"
SIZE = (1024, 512)
MEDIAN_PX = 9
BRIGHTNESS = 5
# glättet die Blöcke der Quellkompression, die die Verstärkung sichtbar macht
BLUR_PX = 3

source = Image.open(TEXTURES / "2k_stars_milky_way.webp").convert("RGB")
image = source.filter(ImageFilter.MedianFilter(MEDIAN_PX)).resize(SIZE, Image.LANCZOS)
image = image.convert("L").point(lambda v: min(255, v * BRIGHTNESS)).filter(ImageFilter.GaussianBlur(BLUR_PX))
target = TEXTURES / "milky-way-sky.webp"
image.save(target, "WEBP", quality=92, method=6)
print(f"{target.name}: {target.stat().st_size} Bytes, Maximum {image.getextrema()[1]}")
