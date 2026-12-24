#!/usr/bin/env python3
"""Makes img/about-hike.jpg, the photograph on About, in grayscale at the original's full height.

    python3 tools/make-about-photo.py path/to/photo.jpg

Needs Pillow.
"""

import sys
from pathlib import Path

from PIL import Image, ImageEnhance, ImageOps

OUT = Path(__file__).parent.parent / "img" / "about-hike.jpg"
# the crop's width over its height, and the share of the photograph to its left
ASPECT = 528 / 746
LEFT = 0.02


def main():
    photo = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert("L")
    left = round(photo.width * LEFT)
    photo = photo.crop((left, 0, left + round(photo.height * ASPECT), photo.height))
    photo = ImageOps.autocontrast(photo, cutoff=0.5)
    photo = ImageEnhance.Contrast(photo).enhance(1.08)
    photo.save(OUT, quality=84, optimize=True, progressive=True)
    print(f"{OUT.name}: {photo.width} x {photo.height}, {OUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
