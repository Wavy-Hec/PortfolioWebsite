#!/usr/bin/env python3
"""The G1's routine, for tools/make-solids.js: it kicks, dances the Charleston, flips and walks.

    python3 tools/robot-moves.py <cmu-mocap>

A checkout of https://github.com/una-dinosauria/cmu-mocap, the CMU Graphics Lab Motion Capture
Database as .bvh files. Needs numpy. Writes g1-moves.json.gz beside this file: at fps frames a
second, for each frame, turn, how each of the G1's parts is turned from its T-pose (w, x, y, z; x
forward, y left, z up); at, where its hips are over the floor, in meters; and lift, how high its lower
foot is off the ground. The last frame leads into the first. For each move, starts has the frame it
begins at and keys the one that shows it best.
"""

import gzip
import json
import sys
from pathlib import Path

import numpy as np

FPS = 30
BLEND_S = 0.45
# a person's hips stand this much higher than the G1's
SMALLER = 0.76 / 0.95

# the bone each part follows, in the order of robot-sources.py's parts, and the bone at its far end
PARTS = [
    ("Hips", None),
    ("Spine1", None),
    ("RightUpLeg", "RightLeg"),
    ("RightLeg", "RightFoot"),
    ("RightFoot", None),
    ("LeftUpLeg", "LeftLeg"),
    ("LeftLeg", "LeftFoot"),
    ("LeftFoot", None),
    ("RightArm", "RightForeArm"),
    ("RightForeArm", "RightHand"),
    ("LeftArm", "LeftForeArm"),
    ("LeftForeArm", "LeftHand"),
]
DOWN, LEFT = np.array([0.0, 0, -1]), np.array([0.0, 1, 0])
# which way each limb points in the G1's T-pose
POINTS = {"UpLeg": DOWN, "Leg": DOWN, "Arm": LEFT, "ForeArm": LEFT}

# a recording, and the seconds of it that are used. It faces so many degrees to the left of the way the
# robot walks. What repeats starts at a second, lasts a period and is done so many times. The key is
# the second that shows it best. The files say 120 frames a second for all, but subject 88 falls at
# 9.8 m/s2 only at 60
KICK = {"file": "135/135_07", "from": 5.4, "to": 8.1, "key": 6.43, "faces": 45, "by": "kick"}
CHARLESTON = {"file": "093/93_03", "from": 0.45, "key": 1.72, "faces": 0, "repeats": (1.16, 1.33, 3)}
BACKFLIP = {"file": "088/88_01", "fps": 60, "from": 0.0, "to": 3.0, "key": 1.0, "faces": 5}
WALK = {"file": "007/07_01", "from": 0.3, "key": 1.1, "faces": 0, "repeats": (1.02, 1.07, 2)}
ROUTINE = [KICK, CHARLESTON, BACKFLIP, WALK]


def about(axis, degrees):
    angle = np.radians(degrees)
    c, s, o, i = np.cos(angle), np.sin(angle), np.zeros_like(angle), np.ones_like(angle)
    rows = {
        "X": [[i, o, o], [o, c, -s], [o, s, c]],
        "Y": [[c, o, s], [o, i, o], [-s, o, c]],
        "Z": [[c, -s, o], [s, c, o], [o, o, i]],
    }
    return np.moveaxis(np.array(rows[axis]), 2, 0)


def read(path):
    """Every bone's turn and place in every frame, in the G1's axes. The first frame is a T-pose."""
    lines = iter(path.read_text().split("\n"))
    names, parents, offsets, channels, stack = [], [], [], [], []
    for line in lines:
        words = line.split()
        if not words:
            continue
        if words[0] in ("ROOT", "JOINT", "End"):
            names.append(words[1] if words[0] != "End" else names[stack[-1]] + "End")
            parents.append(stack[-1] if stack else None)
            offsets.append(None)
            channels.append([])
        elif words[0] == "{":
            stack.append(len(names) - 1)
        elif words[0] == "}":
            stack.pop()
        elif words[0] == "OFFSET":
            offsets[stack[-1]] = [float(word) for word in words[1:]]
        elif words[0] == "CHANNELS":
            channels[stack[-1]] = words[2:]
        elif words[0] == "MOTION":
            break
    count = int(next(lines).split()[1])
    fps = round(1 / float(next(lines).split()[2]))
    values = np.array([[float(word) for word in next(lines).split()] for _ in range(count)])
    turns, places, column = {}, {}, 0
    for name, parent, offset, own in zip(names, parents, offsets, channels):
        turn = np.tile(np.eye(3), (count, 1, 1))
        place = np.tile(offset, (count, 1)).astype(float)
        for channel in own:
            if channel.endswith("rotation"):
                turn = turn @ about(channel[0], values[:, column])
            elif parent is None:
                place[:, "XYZ".index(channel[0])] = values[:, column]
            column += 1
        if parent is not None:
            up = names[parent]
            place = places[up] + np.einsum("nij,nj->ni", turns[up], place)
            turn = turns[up] @ turn
        turns[name], places[name] = turn, place
    # its x is the left, its y is up and its z the front
    axes = np.array([[0.0, 0, 1], [1, 0, 0], [0, 1, 0]])
    meters = 0.0564
    turns = {name: axes @ turn @ axes.T for name, turn in turns.items()}
    return turns, {name: meters * place @ axes.T for name, place in places.items()}, fps


def onto(a, b):
    """The smallest turn that takes direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v = np.cross(a, b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + a @ b)


def quaternions(turns):
    w = np.sqrt(np.maximum(0, 1 + turns[..., 0, 0] + turns[..., 1, 1] + turns[..., 2, 2])) / 2
    candidates = []
    for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
        d = np.sqrt(np.maximum(1e-12, 1 + turns[..., i, i] - turns[..., j, j] - turns[..., k, k])) * 2
        q = np.zeros(turns.shape[:-2] + (4,))
        q[..., 0] = (turns[..., k, j] - turns[..., j, k]) / d
        q[..., 1 + i] = d / 4
        q[..., 1 + j] = (turns[..., j, i] + turns[..., i, j]) / d
        q[..., 1 + k] = (turns[..., k, i] + turns[..., i, k]) / d
        candidates.append(q)
    d = np.maximum(4 * w, 1e-6)
    main = np.stack(
        [
            w,
            (turns[..., 2, 1] - turns[..., 1, 2]) / d,
            (turns[..., 0, 2] - turns[..., 2, 0]) / d,
            (turns[..., 1, 0] - turns[..., 0, 1]) / d,
        ],
        -1,
    )
    diagonal = np.stack([turns[..., i, i] for i in range(3)], -1).argmax(-1)
    other = np.take_along_axis(np.stack(candidates, -2), diagonal[..., None, None], -2)[..., 0, :]
    return np.where((w > 0.3)[..., None], main, other)


def clip(folder, job):
    """One recording on the G1: its parts' turns, its hips over the floor, and its lower foot's height."""
    turns, places, fps = read(folder / "data" / f"{job['file']}.bvh")
    fps = job.get("fps", fps)
    parts = []
    for bone, end in PARTS:
        turn = turns[bone] @ turns[bone][0].T
        if end:
            limb = POINTS[bone.replace("Right", "").replace("Left", "")]
            limb = -limb if "RightArm" in bone or "RightForeArm" in bone else limb
            turn = turn @ onto(limb, places[end][0] - places[bone][0])
        parts.append(turn)
    parts = np.stack(parts, 1)
    toes = np.stack([places[f"{side}ToeBase"][1:, 2] for side in ("Left", "Right")], 1).min(1)
    feet = np.stack([places[f"{side}Foot"][1:, 2] for side in ("Left", "Right")], 1).min(1)
    # the ground is where the lower foot rests, and nothing under a stride's lift counts as a jump
    lower = np.minimum(toes - np.percentile(toes, 10), feet - np.percentile(feet, 10))
    lift = np.maximum(0, lower - 0.05) * SMALLER

    # the frames that are used, by their place in the recording after its T-pose
    start, period, times = job.get("repeats", (0, 0, 0))
    seconds = np.arange(job["from"], job.get("to", start + period), 1 / FPS)
    again = np.arange(start, start + period, 1 / FPS)
    seconds = np.concatenate([seconds] + [again] * max(0, times - 1))
    frames = np.minimum(np.round(seconds * fps).astype(int) + 1, len(parts) - 1)

    # turned to face its way: the way the hips face as it starts, or for the kick, the way it goes
    front = parts[frames[: FPS // 5], 0, :2, 0].mean(0)
    if job.get("by") == "kick":
        peak = frames[places["RightFoot"][frames, 2].argmax()]
        front = (places["RightFoot"] - places["Hips"])[peak, :2]
    turn = about("Z", np.array([np.degrees(-np.arctan2(front[1], front[0])) + job["faces"]]))[0]
    hips = level(places["Hips"][:, :2] * SMALLER, fps)[frames] @ turn[:2, :2].T
    return quaternions(turn @ parts[frames]), hips, lift[frames - 1]


def level(hips, fps):
    """Hips that stay in place: what is left of their path when its slow part is taken away."""
    half = round(0.45 * fps)
    window = np.hanning(2 * half + 3)[1:-1]
    # the T-pose stands elsewhere
    path = np.vstack([hips[1:2], hips[1:]])
    padded = np.pad(path, ((half, half), (0, 0)), mode="edge")
    slow = np.stack([np.convolve(padded[:, k], window / window.sum(), "valid") for k in range(2)], 1)
    return path - slow


def steady(turn):
    """The same turns, each quaternion on the side of the one before it."""
    turn = turn.copy()
    for k in range(1, len(turn)):
        turn[k] *= np.where((turn[k] * turn[k - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    return turn


def between(a, b, share):
    mix = a * (1 - share) + b * share
    return mix / np.linalg.norm(mix, axis=-1, keepdims=True)


def cross_over(a, b, ease):
    """From the frames of a into those of b, each part the shorter way round."""
    a, b = steady(a), steady(b)
    sides = np.sign((a * b).sum((0, 2)))
    return between(a, b * np.where(sides < 0, -1, 1)[None, :, None], ease[:, None, None])


def smooth(turn, hips, lift):
    """Seams between repeats, where a pose jumps by a few degrees, spread over the frames around them."""
    step = np.degrees(2 * np.arccos(np.clip(np.abs((turn[1:] * turn[:-1]).sum(-1)), 0, 1))).max(1)
    seams = [k + 1 for k in range(3, len(step) - 4) if step[k] > 2.2 * max(step[k - 2], step[k + 2], 2)]
    for seam in seams:
        a, b = seam - 4, seam + 3
        for k in range(a + 1, b):
            share = (k - a) / (b - a)
            turn[k] = cross_over(turn[a][None], turn[b][None], np.array([share]))[0]
            hips[k] = hips[a] * (1 - share) + hips[b] * share
    return turn, hips, lift


def routine(folder):
    """The clips one after the other, each crossing over into the next, and the last into the first."""
    clips = [smooth(*clip(folder, job)) for job in ROUTINE]
    cross = round(BLEND_S * FPS)
    ease = np.linspace(0, 1, cross + 2)[1:-1]
    ease = ease * ease * (3 - 2 * ease)
    turn, at, lift, starts, keys = [], [], [], [], []
    for job, (q, h, up), (q2, h2, up2) in zip(ROUTINE, clips, clips[1:] + clips[:1]):
        starts.append(sum(map(len, turn)))
        keys.append(starts[-1] + round((job["key"] - job["from"]) * FPS) - cross)
        turn += [q[cross:-cross], cross_over(q[-cross:], q2[:cross], ease)]
        at += [h[cross:-cross], h[-cross:] * (1 - ease[:, None]) + h2[:cross] * ease[:, None]]
        lift += [up[cross:-cross], up[-cross:] * (1 - ease) + up2[:cross] * ease]
    turn, at, lift = map(np.concatenate, (turn, at, lift))
    return steady(turn), at, lift, starts, keys


def main():
    turn, at, lift, starts, keys = routine(Path(sys.argv[1]))
    # it rests at the height of the kick, which shows best: where the right thigh and shin point highest
    names = [bone for bone, _ in PARTS]
    leg = turn[:, [names.index("RightUpLeg"), names.index("RightLeg")]]
    foot = -(1 - 2 * (leg[..., 1] ** 2 + leg[..., 2] ** 2)).sum(1)
    peak = int(np.where(lift < 0.05, foot, -9).argmax())
    turn, at, lift = (np.roll(track, -peak, axis=0) for track in (turn, at, lift))
    out = Path(__file__).parent / "g1-moves.json.gz"
    moves = {
        "fps": FPS,
        "turn": np.round(turn, 4).tolist(),
        "at": np.round(at, 4).tolist(),
        "lift": np.round(lift, 4).tolist(),
        "starts": [(frame - peak) % len(turn) for frame in starts],
        "keys": [(frame - peak) % len(turn) for frame in keys],
    }
    out.write_bytes(gzip.compress(json.dumps(moves, separators=(",", ":")).encode(), 9, mtime=0))
    print(f"{out.name}: {len(turn)} frames, {len(turn) / FPS:.1f} s, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
