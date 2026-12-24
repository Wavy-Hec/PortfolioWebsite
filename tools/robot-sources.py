#!/usr/bin/env python3
"""Cuts the robots' own models into moving parts, for tools/make-solids.js.

    python3 tools/robot-sources.py <mujoco_menagerie> <microduck_rl>

Needs mujoco, numpy, and checkouts of https://github.com/google-deepmind/mujoco_menagerie and
https://github.com/pollen-robotics/microduck_rl. Writes go2-home.json.gz, g1-home.json.gz and
microduck-home.json.gz beside this file. Each holds:

    v      corners, in tenths of a millimeter: x forward, y left, z up
    f      triangles, by their three corners
    p, t   for each triangle, its part, and how light its material is in hundredths
    parts  for each part, the part it hangs on, the pivot and the axis it turns about, and how far
           it leans forward from straight down, in radians
"""

import gzip
import json
import sys
from pathlib import Path

import mujoco
import numpy as np

FORWARD = [0, -1, 0]  # turning about this swings a hanging limb forward
ROLL = [1, 0, 0]
UP = [0, 0, 1]


def add_limb(parts, on, links):
    """Adds a chain of parts, the first hanging on a part and each other on the one before it."""
    for joint, bodies in links:
        parts.append({"on": on, "joint": joint, "bodies": bodies})
        on = len(parts) - 1


def go2_parts():
    parts = [{"on": 0, "axis": UP}]
    for leg in ("FL", "FR", "RL", "RR"):
        add_limb(
            parts,
            0,
            [(f"{leg}_thigh_joint", [f"{leg}_thigh"]), (f"{leg}_calf_joint", [f"{leg}_calf"])],
        )
        # the foot is a link's length under the knee, with no joint of its own
        parts[-1]["foot"] = 0.213
    return parts


def g1_parts():
    chest = ["waist_yaw_link", "waist_roll_link", "torso_link"]
    chest += ["left_shoulder_pitch_link", "right_shoulder_pitch_link"]
    parts = [{"on": 0}, {"on": 0, "joint": "waist_yaw_joint", "bodies": chest}]
    leg = [
        ("hip_roll_joint", ["hip_roll_link", "hip_yaw_link"]),
        ("knee_joint", ["knee_link"]),
        ("ankle_pitch_joint", ["ankle_pitch_link", "ankle_roll_link"]),
    ]
    arm = [
        ("shoulder_roll_joint", ["shoulder_roll_link", "shoulder_yaw_link"]),
        ("elbow_joint", ["elbow_link", "wrist_roll_link", "wrist_pitch_link", "wrist_yaw_link"]),
    ]
    for on, limb in ((0, leg), (1, arm)):
        for side in ("right", "left"):
            links = [(f"{side}_{joint}", [f"{side}_{b}" for b in bodies]) for joint, bodies in limb]
            add_limb(parts, on, links)
    return parts


def microduck_parts():
    head = ["neck_pitch", "yaw_bearing_surface", "bottom_head_shell"]
    parts = [
        {"on": 0, "axis": ROLL},
        {"on": 0, "joint": "neck_pitch", "bodies": ["cable_guide"]},
        {"on": 1, "joint": "head_pitch", "bodies": head},
        {"on": 2, "joint": "mouth", "bodies": ["jaw"]},
        {"on": 2, "joint": "head_pitch", "meshes": ["eye", "flash_lens"]},
    ]
    for side in ("right", "left"):
        links = [("hip_pitch", "upper_leg"), ("knee", "leg"), ("ankle", "ankle")]
        add_limb(parts, 0, [(f"{side}_{joint}", [f"{body}_{side}"]) for joint, body in links])
    return parts


def go2_tone(_, rgba):
    # black, gray, metal and white
    return {0: 42, 0.67: 90, 0.9: 80}.get(round(float(rgba[0]), 2), 100)


def g1_tone(mesh, rgba):
    if "logo" in mesh:
        return None
    return 100 if rgba[0] > 0.5 or mesh == "head_link" else 60


# by how a mesh's name starts
MICRODUCK_TONES = {
    "eye": 100,
    "flash_lens": 100,
    "prt0001": 10,
    "face_part": 12,
    "sole": 45,
    "foot": 80,
    "xl330": 38,
    "np_f550": 38,
    "power_support": 38,
}


def microduck_tone(mesh, _):
    return next((tone for start, tone in MICRODUCK_TONES.items() if mesh.startswith(start)), 82)


# each model with the pose its parts are taken in, the grid its corners are snapped to in meters, and
# how light a mesh is drawn, or None to leave it out
ROBOTS = {
    "go2": {
        "file": "unitree_go2/scene.xml",
        # standing, as in its home keyframe
        "pose": {
            f"{leg}_{joint}_joint": angle
            for leg in ("FL", "FR", "RL", "RR")
            for joint, angle in (("thigh", 0.9), ("calf", -1.8))
        },
        "grid": 0.004,
        "tone": go2_tone,
        "parts": go2_parts(),
    },
    "g1": {
        "file": "unitree_g1/scene.xml",
        # a T-pose, its arms straight out
        "pose": {
            "left_shoulder_roll_joint": 1.56,
            "right_shoulder_roll_joint": -1.56,
            "left_elbow_joint": 1.42,
            "right_elbow_joint": 1.42,
        },
        "grid": 0.005,
        "tone": g1_tone,
        "parts": g1_parts(),
    },
    "microduck": {
        "file": "src/mjlab_microduck/robot/microduck/robot_walk.xml",
        # the stance its policies start from
        "pose": {
            "left_hip_roll": -0.0873,
            "right_hip_roll": 0.0873,
            "left_hip_pitch": -0.4579,
            "right_hip_pitch": 0.4579,
            "left_knee": -0.0049,
            "right_knee": 0.0049,
            "left_ankle": 0.4530,
            "right_ankle": -0.4530,
            "neck_pitch": 0.3491,
            "head_pitch": 0.3491,
        },
        "grid": 0.0015,
        "tone": microduck_tone,
        "parts": microduck_parts(),
    },
}


def drawn_triangles(model, data, robot):
    """The corners of every triangle that is drawn, with its part and its tone."""
    parts = robot["parts"]
    by_mesh = {name: k for k, part in enumerate(parts) for name in part.get("meshes", [])}
    by_body = {name: k for k, part in enumerate(parts) for name in part.get("bodies", [])}
    corners, owners, tones = [], [], []
    for g in range(model.ngeom):
        collides = model.geom_contype[g] or model.geom_conaffinity[g]
        if model.geom_type[g] != mujoco.mjtGeom.mjGEOM_MESH or collides:
            continue
        i = model.geom_dataid[g]
        mesh = model.mesh(i).name
        material = model.geom_matid[g]
        rgba = model.mat_rgba[material] if material >= 0 else model.geom_rgba[g]
        tone = robot["tone"](mesh, rgba)
        if tone is None:
            continue
        at, count = model.mesh_vertadr[i], model.mesh_vertnum[i]
        turn = data.geom_xmat[g].reshape(3, 3)
        points = model.mesh_vert[at : at + count] @ turn.T + data.geom_xpos[g]
        at, count = model.mesh_faceadr[i], model.mesh_facenum[i]
        body = model.body(model.geom_bodyid[g]).name
        corners.append(points[model.mesh_face[at : at + count]])
        owners.append(np.full(count, by_mesh.get(mesh, by_body.get(body, 0))))
        tones.append(np.full(count, tone))
    return map(np.concatenate, (corners, owners, tones))


def snapped(corners, owners, grid):
    """Corners rounded to a grid, the triangles between them, and which of the given ones those are:
    all but the ones that end up flat, or the same as another of their part."""
    rounded = np.round(corners.reshape(-1, 3) / grid).astype(int)
    points, faces = np.unique(rounded, axis=0, return_inverse=True)
    faces = faces.reshape(-1, 3)
    keep = np.zeros(len(faces), bool)
    key = np.column_stack([np.sort(faces, axis=1), owners])
    keep[np.unique(key, axis=0, return_index=True)[1]] = True
    a, b, c = faces.T
    keep &= (a != b) & (b != c) & (c != a)
    used, faces = np.unique(faces[keep], return_inverse=True)
    return points[used] * grid, faces, keep


def described(parts, data, floor):
    def pivot(part):
        return data.joint(part["joint"]).xanchor - [0, 0, floor]

    for k, part in enumerate(parts):
        at = pivot(part) if "joint" in part else np.zeros(3)
        # a part leans toward its foot, or toward the first part that hangs on it
        hanging = [other for other in parts[k + 1 :] if other["on"] == k]
        toward = None
        if "foot" in part:
            toward = data.body(part["bodies"][0]).xmat.reshape(3, 3) @ [0, 0, -part["foot"]]
        elif k and hanging:
            toward = pivot(hanging[0]) - at
        lean = 0 if toward is None else round(float(np.arctan2(toward[0], -toward[2])), 5)
        yield {
            "on": part["on"],
            "pivot": np.round(at, 5).tolist(),
            "axis": part.get("axis", FORWARD),
            "lean": lean,
        }


def source(path, robot):
    model = mujoco.MjModel.from_xml_path(str(path))
    data = mujoco.MjData(model)
    for joint, angle in robot["pose"].items():
        data.joint(joint).qpos = angle
    mujoco.mj_kinematics(model, data)
    corners, owners, tones = drawn_triangles(model, data, robot)
    floor = corners[..., 2].min()
    points, faces, keep = snapped(corners, owners, robot["grid"])
    return {
        "v": np.round((points - [0, 0, floor]) * 10000).astype(int).ravel().tolist(),
        "f": faces.ravel().tolist(),
        "p": owners[keep].tolist(),
        "t": tones[keep].tolist(),
        "parts": list(described(robot["parts"], data, floor)),
    }


def main():
    menagerie, microduck = map(Path, sys.argv[1:3])
    for name, repo in (("go2", menagerie), ("g1", menagerie), ("microduck", microduck)):
        robot = source(repo / ROBOTS[name]["file"], ROBOTS[name])
        out = Path(__file__).parent / f"{name}-home.json.gz"
        out.write_bytes(
            gzip.compress(json.dumps(robot, separators=(",", ":")).encode(), 9, mtime=0)
        )
        print(f"{out.name}: {len(robot['p'])} triangles, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
