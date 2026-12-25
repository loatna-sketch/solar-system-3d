"""Prüft nach dem Build die Auffindbarkeit (M15.1): Meta-Tags in dist/index.html, robots.txt, sitemap.xml, Vorschaubild, Körper-Seiten (M15.2)."""

import re
import struct
import sys
from html.parser import HTMLParser
from pathlib import Path

SITE = "https://loatna-sketch.github.io/solar-system-3d/"
IMAGE = "og-image.jpg"
MAX_IMAGE_BYTES = 200_000
MAX_DESCRIPTION = 160
MAX_PAGE_BYTES = 10_000


class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.lang = None
        self.tags = {}
        self.title = ""
        self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data

    def handle_endtag(self, tag):
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.in_title = tag == "title"
        if tag == "html":
            self.lang = a.get("lang")
        elif tag == "meta" and "content" in a:
            self.tags[a.get("name") or a.get("property")] = a["content"]
        elif tag == "link" and a.get("rel") == "canonical":
            self.tags["canonical"] = a.get("href")


def jpeg_size(data):
    """(Breite, Höhe) aus dem ersten SOF-Segment, sonst None"""
    i = 2
    while data[:2] == b"\xff\xd8" and i + 9 <= len(data):
        marker, length = data[i + 1], struct.unpack(">H", data[i + 2 : i + 4])[0]
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack(">HH", data[i + 5 : i + 9])
            return width, height
        i += 2 + length
    return None


def check(dist):
    errors = []

    def read(name):
        path = dist / name
        if not path.is_file():
            errors.append(f"{name} fehlt")
            return b""
        return path.read_bytes()

    head = Head()
    head.feed(read("index.html").decode("utf-8"))
    if head.lang != "de":
        errors.append('lang="de" fehlt')
    if not head.title or head.title != head.tags.get("og:title"):
        errors.append(f"<title> fehlt oder weicht von og:title ab: {head.title!r}")
    expected = {
        "canonical": SITE,
        "og:url": SITE,
        "og:image": SITE + IMAGE,
        "og:type": "website",
        "twitter:card": "summary_large_image",
    }
    for key, value in expected.items():
        if head.tags.get(key) != value:
            errors.append(f"{key}: erwartet {value}, gefunden {head.tags.get(key)}")
    for key in ("description", "og:title", "og:description"):
        if not head.tags.get(key):
            errors.append(f"{key} fehlt")
    if len(head.tags.get("description", "")) > MAX_DESCRIPTION:
        errors.append(f"description länger als {MAX_DESCRIPTION} Zeichen")

    if f"Sitemap: {SITE}sitemap.xml" not in read("robots.txt").decode("utf-8"):
        errors.append("robots.txt ohne Sitemap-Zeile")
    urls = re.findall(r"<loc>(.*?)</loc>", read("sitemap.xml").decode("utf-8"))
    if SITE not in urls:
        errors.append("sitemap.xml ohne Startseite")
    pages = [u.removeprefix(SITE) for u in urls if u.startswith(SITE + "k/")]
    if not pages:
        errors.append("sitemap.xml ohne Körper-Seiten")
    for page in pages:  # M15.2: jede Seite aus der Sitemap liegt im Build
        if len(read(page + "index.html")) > MAX_PAGE_BYTES:
            errors.append(f"{page}: größer als {MAX_PAGE_BYTES} Bytes")
    image = read(IMAGE)
    if len(image) > MAX_IMAGE_BYTES:
        errors.append(f"{IMAGE}: {len(image)} Bytes > {MAX_IMAGE_BYTES}")
    if jpeg_size(image) != (1200, 630):
        errors.append(f"{IMAGE}: nicht 1200 × 630 ({jpeg_size(image)})")
    return errors


if __name__ == "__main__":
    found = check(Path(__file__).resolve().parents[2] / "dist")
    print("\n".join(found) or "dist ok")
    sys.exit(1 if found else 0)
