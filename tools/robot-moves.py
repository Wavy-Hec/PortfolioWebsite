#!/usr/bin/env python3
"""Puts recordings of people on the G1, for tools/make-solids.js: it kicks, dances the Charleston,
flips and walks, over and over.

    python3 tools/robot-moves.py <cmu-mocap>

Needs numpy, and a checkout of https://github.com/una-dinosauria/cmu-mocap, the CMU Graphics Lab
Motion Capture Database as .bvh files. Writes g1-moves.json.gz beside this file:

    fps     frames a second
    turn    for each frame, how each part is turned from its T-pose, as a quaternion w, x, y, z
    at      where the hips are over the floor, in meters
    lift    how high the lower foot is off the ground, in meters
    starts  the frame each move starts at
    keys    the frame that shows each move best

x is forward, y left and z up.
"""

import gzip
import json
import sys
from pathlib import Path

import numpy as np

FPS = 30
# each move blends into the next over this long
BLEND_S = 0.45
# the G1's hips stand this much lower than a person's
SMALLER = 0.76 / 0.95
# the recordings' unit of length, in meters
UNIT_M = 0.0564

DOWN, LEFT, RIGHT = [0, 0, -1], [0, 1, 0], [0, -1, 0]
# the bone each part follows, in the order of robot-sources.py's parts. A limb also has the bone at
# its far end, and the way it points in the G1's T-pose
PARTS = [
    ("Hips", None, None),
    ("Spine1", None, None),
    ("RightUpLeg", "RightLeg", DOWN),
    ("RightLeg", "RightFoot", DOWN),
    ("RightFoot", None, None),
    ("LeftUpLeg", "LeftLeg", DOWN),
    ("LeftLeg", "LeftFoot", DOWN),
    ("LeftFoot", None, None),
    ("RightArm", "RightForeArm", RIGHT),
    ("RightForeArm", "RightHand", RIGHT),
    ("LeftArm", "LeftForeArm", LEFT),
    ("LeftForeArm", "LeftHand", LEFT),
]

# A recording and the seconds of it that are used, the second that shows it best, and how many
# degrees to the left of the robot's way it faces. A move that repeats goes back to a second, a
# number of times
KICK = {"file": "135/135_07", "from": 5.4, "to": 8.1, "key": 6.43, "faces": 45}
CHARLESTON = {
    "file": "093/93_03",
    "from": 0.45,
    "to": 2.49,
    "key": 1.72,
    "faces": 0,
    "back": (1.16, 2),
}
# the files all say 120 frames a second, but this one falls at 9.8 m/s2 only at 60
BACKFLIP = {"file": "088/88_01", "fps": 60, "from": 0, "to": 3, "key": 1, "faces": 5}
WALK = {"file": "007/07_01", "from": 0.3, "to": 2.09, "key": 1.1, "faces": 0, "back": (1.02, 1)}
MOVES = [KICK, CHARLESTON, BACKFLIP, WALK]


def skew(v):
    """The matrix whose product with a vector is the cross product of v and that vector."""
    x, y, z = v
    return np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])


def about(axis, degrees):
    """The turns about an axis by each of some angles."""
    k = skew(np.eye(3)["XYZ".index(axis)])
    angles = np.radians(degrees)[:, None, None]
    return np.eye(3) + np.sin(angles) * k + (1 - np.cos(angles)) * (k @ k)


def onto(a, b):
    """The smallest turn that takes direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    k = skew(np.cross(a, b))
    return np.eye(3) + k + k @ k / (1 + a @ b)


def quaternions(turns):
    (a, b, c), (d, e, f), (g, h, i) = np.moveaxis(turns, (-2, -1), (0, 1))
    # each row is the quaternion times four times one of its own numbers
    rows = np.array(
        [
            [1 + a + e + i, h - f, c - g, d - b],
            [h - f, 1 + a - e - i, b + d, c + g],
            [c - g, b + d, 1 - a + e - i, f + h],
            [d - b, c + g, f + h, 1 - a - e + i],
        ]
    )
    rows = np.moveaxis(rows, (0, 1), (-2, -1))
    largest = np.linalg.norm(rows, axis=-1).argmax(-1)
    q = np.take_along_axis(rows, largest[..., None, None], -2)[..., 0, :]
    q = q / np.linalg.norm(q, axis=-1, keepdims=True)
    return np.where(q[..., :1] < 0, -q, q)


def read(path):
    """Every bone's turn and place in every frame of a recording, which starts with a T-pose."""
    skeleton, motion = path.read_text().split("MOTION")
    values = np.array([line.split() for line in motion.strip().splitlines()[2:]], float)
    turns, places, above, column = {}, {}, [], 0
    for line in skeleton.splitlines():
        match line.split():
            case ["ROOT" | "JOINT", name]:
                above.append(name)
            case ["End", _]:
                above.append(None)
            case ["}"]:
                above.pop()
            case ["OFFSET", *offset] if above[-1]:
                place = np.tile(np.array(offset, float), (len(values), 1))
            case ["CHANNELS", _, *channels]:
                turn = np.eye(3)
                for channel in channels:
                    if channel.endswith("rotation"):
                        turn = turn @ about(channel[0], values[:, column])
                    else:
                        place[:, "XYZ".index(channel[0])] = values[:, column]
                    column += 1
                if len(above) > 1:
                    on = above[-2]
                    place = places[on] + np.einsum("nij,nj->ni", turns[on], place)
                    turn = turns[on] @ turn
                turns[above[-1]], places[above[-1]] = turn, place
    # its x is left, its y up and its z forward
    axes = np.array([[0, 0, 1], [1, 0, 0], [0, 1, 0]])
    turns = {name: axes @ turn @ axes.T for name, turn in turns.items()}
    return turns, {name: UNIT_M * place @ axes.T for name, place in places.items()}


def in_place(path, fps):
    """A path without its slow part, so that it stays where it is."""
    half = round(0.45 * fps)
    window = np.hanning(2 * half + 3)[1:-1]
    padded = np.pad(path, ((half, half), (0, 0)), mode="edge")
    slow = [np.convolve(track, window / window.sum(), "valid") for track in padded.T]
    return path - np.stack(slow, 1)


def clip(folder, move):
    """A move on the G1: its parts' turns, its hips over the floor, and its lower foot's height."""
    turns, places = read(folder / "data" / f"{move['file']}.bvh")
    fps = move.get("fps", 120)
    parts = []
    for bone, end, points in PARTS:
        turn = turns[bone] @ turns[bone][0].T
        if end:
            turn = turn @ onto(points, places[end][0] - places[bone][0])
        parts.append(turn[1:])
    parts = np.stack(parts, 1)
    places = {bone: place[1:] for bone, place in places.items()}

    # the ground is where the lower foot rests, and a stride's lift doesn't count as a jump
    toes = np.minimum(places["LeftToeBase"], places["RightToeBase"])[:, 2]
    feet = np.minimum(places["LeftFoot"], places["RightFoot"])[:, 2]
    lower = np.minimum(toes - np.percentile(toes, 10), feet - np.percentile(feet, 10))
    lift = np.maximum(0, lower - 0.05) * SMALLER

    seconds = np.arange(move["from"], move["to"], 1 / FPS)
    back, times = move.get("back", (0, 0))
    seconds = np.concatenate([seconds] + times * [np.arange(back, move["to"], 1 / FPS)])
    frames = np.round(seconds * fps).astype(int)

    # it is turned to face its way from where its hips face at the start, or from where the kick goes
    front = parts[frames[: FPS // 5], 0, :2, 0].mean(0)
    if move is KICK:
        peak = frames[places["RightFoot"][frames, 2].argmax()]
        front = (places["RightFoot"] - places["Hips"])[peak, :2]
    turn = about("Z", np.array([move["faces"] - np.degrees(np.arctan2(front[1], front[0]))]))[0]
    hips = in_place(places["Hips"][:, :2] * SMALLER, fps)[frames] @ turn[:2, :2].T
    return *without_seams(quaternions(turn @ parts[frames]), hips), lift[frames]


def steady(track):
    """The same turns, each quaternion on the side of the one before it."""
    flips = np.where((track[1:] * track[:-1]).sum(-1, keepdims=True) < 0, -1, 1)
    return np.concatenate([track[:1], track[1:] * np.cumprod(flips, axis=0)])


def blend(a, b, share):
    """From the turns in a to those in b, each part the shorter way round."""
    a, b = steady(a), steady(b)
    sides = np.where((a * b).sum((0, 2)) < 0, -1, 1)
    mix = a * (1 - share[:, None, None]) + b * sides[:, None] * share[:, None, None]
    return mix / np.linalg.norm(mix, axis=-1, keepdims=True)


def without_seams(turn, hips):
    """A pose jumps by a few degrees where a move goes back; this spreads it over the frames around."""
    step = np.degrees(2 * np.arccos(np.clip(np.abs((turn[1:] * turn[:-1]).sum(-1)), 0, 1))).max(1)
    share = np.linspace(0, 1, 8)[1:-1]
    for k in range(3, len(step) - 4):
        if step[k] > 2.2 * max(step[k - 2], step[k + 2], 2):
            a, b = k - 3, k + 4
            turn[a + 1 : b] = blend(turn[[a]], turn[[b]], share)
            hips[a + 1 : b] = hips[a] * (1 - share[:, None]) + hips[b] * share[:, None]
    return turn, hips


def routine(folder):
    """The moves one after the other, each blended into the next and the last into the first."""
    clips = [clip(folder, move) for move in MOVES]
    n = round(BLEND_S * FPS)
    share = np.linspace(0, 1, n + 2)[1:-1]
    share = share * share * (3 - 2 * share)
    turn, at, lift, starts, keys = [], [], [], [], []
    for move, one, other in zip(MOVES, clips, clips[1:] + clips[:1]):
        starts.append(sum(map(len, turn)))
        keys.append(starts[-1] + round((move["key"] - move["from"]) * FPS) - n)
        turn += [one[0][n:-n], blend(one[0][-n:], other[0][:n], share)]
        at += [one[1][n:-n], one[1][-n:] * (1 - share[:, None]) + other[1][:n] * share[:, None]]
        lift += [one[2][n:-n], one[2][-n:] * (1 - share) + other[2][:n] * share]
    turn, at, lift = map(np.concatenate, (turn, at, lift))
    return steady(turn), at, lift, starts, keys


def main():
    turn, at, lift, starts, keys = routine(Path(sys.argv[1]))
    # the first frame is the one it rests in: the height of the kick, where the right thigh and shin
    # point highest with a foot on the ground
    names = [bone for bone, *_ in PARTS]
    leg = turn[:, [names.index("RightUpLeg"), names.index("RightLeg")]]
    height = -(1 - 2 * (leg[..., 1] ** 2 + leg[..., 2] ** 2)).sum(1)
    peak = int(np.where(lift < 0.05, height, -9).argmax())
    turn, at, lift = (np.roll(track, -peak, axis=0) for track in (turn, at, lift))
    moves = {
        "fps": FPS,
        "turn": np.round(turn, 4).tolist(),
        "at": np.round(at, 4).tolist(),
        "lift": np.round(lift, 4).tolist(),
        "starts": [(frame - peak) % len(turn) for frame in starts],
        "keys": [(frame - peak) % len(turn) for frame in keys],
    }
    out = Path(__file__).parent / "g1-moves.json.gz"
    out.write_bytes(gzip.compress(json.dumps(moves, separators=(",", ":")).encode(), 9, mtime=0))
    print(
        f"{out.name}: {len(turn)} frames, {len(turn) / FPS:.1f} s, {out.stat().st_size // 1024} KB"
    )


if __name__ == "__main__":
    main()
