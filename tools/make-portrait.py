#!/usr/bin/env python3
"""Makes img/raiden-night.png, the portrait in the hidden game's codec: the paper of Yoji Shinkawa's
ink painting where it shows through the figure, cut out of the rest.

    git show 1d2e5eb:img/ink-raiden.png > img/ink-raiden.png
    python3 tools/make-portrait.py
    oxipng -o4 --strip safe img/raiden-night.png

Needs numpy and Pillow. The painting itself is only kept in the history.
"""

import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from PIL.ImageFilter import BoxBlur, GaussianBlur, MaxFilter, MinFilter

IMG = Path(__file__).parent.parent / "img"
PAPER = (233, 231, 226)

# what is left of the painting's background around the head, as x and y from and to
CLEARED = [
    ((0, 640), (0, 31)),
    ((0, 47), (0, 66)),
    ((468, 640), (150, 380)),
    ((505, 640), (0, 380)),
    ((548, 640), (0, 560)),
    ((406, 436), (186, 234)),
    ((130, 147), (248, 253)),
    ((357, 358), (273, 274)),
]
# a thin lock of hair on the left
LOCK = [(0, 129), (97, 129), (104, 140), (128, 236), (128, 253), (0, 253)]


def filtered(mask, *filters):
    """A mask after some of Pillow's filters, from 0 to 255."""
    image = Image.fromarray(mask.astype(np.uint8) * 255)
    for each in filters:
        image = image.filter(each)
    return np.array(image)


def figure(ink):
    """Everything inside the outline: the ink grown until it closes, flooded from the edges of the
    painting, and shrunk back."""
    wall = Image.fromarray(filtered(ink, MaxFilter(23)))
    # the head is open to the sky between strands of hair
    ImageDraw.Draw(wall).ellipse([200, 150, 430, 380], fill=255)
    w, h = wall.size
    for x in (0, w // 2, w - 1):
        for y in (0, h // 2, h - 1):
            if wall.getpixel((x, y)) == 0:
                ImageDraw.floodfill(wall, (x, y), 128)
    return filtered(np.array(wall) != 128, MinFilter(23), GaussianBlur(7)) >= 128


def blotches(w, h):
    """Smooth noise from 0 to 1, in blotches about 9 pixels wide."""
    rng = random.Random(31)
    size = (w // 9 + 2, h // 9 + 2)
    levels = bytes(min(255, max(0, int(rng.gauss(128, 64)))) for _ in range(size[0] * size[1]))
    grain = Image.frombytes("L", size, levels).resize((size[0] * 9, size[1] * 9), Image.BILINEAR)
    return np.array(grain.crop((0, 0, w, h)).filter(GaussianBlur(3))) / 255


def pieces(mask):
    """The rows and the columns of each group of pixels that touch by their sides."""
    left = np.pad(mask, 1)
    for start in np.argwhere(left):
        if not left[tuple(start)]:
            continue
        left[tuple(start)] = False
        piece = [tuple(start)]
        for y, x in piece:
            for near in ((y, x + 1), (y, x - 1), (y + 1, x), (y - 1, x)):
                if left[near]:
                    left[near] = False
                    piece.append(near)
        yield np.transpose(piece) - 1


def portrait(painting):
    r, g, b, a = np.moveaxis(np.array(painting).astype(int), -1, 0)
    h, w = r.shape
    # the red petals count as ink, and the dither in the paper does not
    red = (r > 150) & (g < 90)
    ink = filtered((a > 8) & ((r < 60) | red), MinFilter(3), MaxFilter(3)) > 0
    paper = (a >= 8) & (r >= 60) & ~red
    # thin paper would fray into dots along its edge
    plate = paper & figure(ink) & (filtered(paper, BoxBlur(12)) >= 77)

    # it breaks up from 60% of the way down, and is gone at 72%
    t = np.clip((np.arange(h) / h - 0.6) / 0.12, 0, 1)[:, None]
    plate &= blotches(w, h) < 1 - t * t * (3 - 2 * t)
    legs = plate[int(0.6 * h) - 4 :]
    for piece in pieces(legs):
        if len(piece[0]) < 14:
            legs[tuple(piece)] = False

    for (left, right), (top, bottom) in CLEARED:
        plate[top:bottom, left:right] = False
    # stray hairs on the right of the head
    for y, x in pieces(filtered(plate, MaxFilter(5)) > 0):
        if len(y) < 450 and ((y >= 40) & (y < 340) & (x >= 400) & (x < 548)).any():
            plate[y, x] = False
    # the ink left of the raised hand is cut along a ragged line, so the sleeve doesn't end on a
    # straight edge
    rng = random.Random(72)
    edge = 0
    for y in range(520, 643):
        edge = max(-6, min(12, edge * 0.82 + rng.gauss(0, 3.2)))
        plate[y, : 72 + round(edge)] = False
    plate[626:643, :106] = False

    image = Image.fromarray(plate.astype(np.uint8))
    ImageDraw.Draw(image).polygon(LOCK, fill=0)
    image.putpalette([0, 0, 0, *PAPER])
    return image


def main():
    out = IMG / "raiden-night.png"
    portrait(Image.open(IMG / "ink-raiden.png").convert("RGBA")).save(out, optimize=True, transparency=0)
    print(f"{out.name}: {out.stat().st_size} bytes")


if __name__ == "__main__":
    main()
