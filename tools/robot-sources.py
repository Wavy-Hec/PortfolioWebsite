#!/usr/bin/env python3
"""The robots' own meshes, by moving part, for tools/make-solids.js.

    python3 tools/robot-sources.py <mujoco_menagerie> <microduck_rl>

Checkouts of https://github.com/google-deepmind/mujoco_menagerie and
https://github.com/pollen-robotics/microduck_rl. Needs mujoco and numpy. Writes go2-home.json.gz,
g1-home.json.gz and microduck-home.json.gz beside this file. In each, v holds the corners, x forward,
y left and z up in tenths of a millimeter; f the triangles; p the part each belongs to; and t how
light its material is, in hundredths. Each of parts turns about its pivot and axis with the part it
hangs on, and leans forward by lean from straight down.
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


def part(on, joint, side, bodies, tip=None):
    return {"on": on, "joint": joint, "bodies": [f"{side}_{body}" for body in bodies], "tip": tip}


def g1_limbs():
    legs, arms = [], []
    for side in ("right", "left"):
        first = 1 + len(legs)
        legs += [
            part(0, f"{side}_hip_pitch_joint", side, ["hip_pitch_link", "hip_roll_link", "hip_yaw_link"]),
            part(first, f"{side}_knee_joint", side, ["knee_link"]),
            part(first + 1, f"{side}_ankle_pitch_joint", side, ["ankle_pitch_link", "ankle_roll_link"]),
        ]
    for side in ("right", "left"):
        first = 7 + len(arms)
        shoulder = ["shoulder_pitch_link", "shoulder_roll_link", "shoulder_yaw_link"]
        wrist = ["elbow_link", "wrist_roll_link", "wrist_pitch_link", "wrist_yaw_link"]
        arms += [
            part(0, f"{side}_shoulder_pitch_joint", side, shoulder),
            part(first, f"{side}_elbow_joint", side, wrist, tip=f"{side}_wrist_yaw_joint"),
        ]
    return legs + arms


def duck_leg(first, side):
    return [
        {"on": 0, "joint": f"{side}_hip_pitch", "bodies": [f"upper_leg_{side}"]},
        {"on": first, "joint": f"{side}_knee", "bodies": [f"leg_{side}"]},
        {"on": first + 1, "joint": f"{side}_ankle", "bodies": [f"ankle_{side}"]},
    ]


def go2_legs():
    legs = []
    for leg in ("FL", "FR", "RL", "RR"):
        legs += [
            {"on": 0, "joint": f"{leg}_thigh_joint", "bodies": [f"{leg}_thigh"]},
            # the foot is a link's length under the knee
            {"on": 1 + len(legs), "joint": f"{leg}_calf_joint", "bodies": [f"{leg}_calf"], "foot": 0.213},
        ]
    return legs


def go2_tone(_, rgba):
    # black, gray, metal and white
    return {0: 42, 0.67: 90, 0.9: 80}.get(round(float(rgba[0]), 2), 100)


def g1_tone(name, rgba):
    """How light a mesh is drawn, or None for one that is left out."""
    if "logo" in name:
        return None
    return 100 if rgba[0] > 0.5 or name == "head_link" else 60


DUCK_TONES = [
    ("eye", 100),
    ("flash_lens", 100),
    ("prt0001", 10),
    ("face_part", 12),
    ("soft_mouth_top", 82),
    ("jaw_soft", 82),
    ("sole", 45),
    ("foot", 80),
    ("xl330", 38),
    ("np_f550", 38),
    ("power_support", 38),
]


def duck_tone(name, _):
    return next((tone for start, tone in DUCK_TONES if name.startswith(start)), 82)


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
        "parts": [{"on": 0, "axis": UP}] + go2_legs(),
    },
    "g1": {
        "file": "unitree_g1/scene.xml",
        # its arms hang a little out from its sides, the forearms straight down
        "pose": {
            "left_shoulder_roll_joint": 0.17,
            "right_shoulder_roll_joint": -0.17,
            "left_elbow_joint": 1.42,
            "right_elbow_joint": 1.42,
        },
        "grid": 0.005,
        "tone": g1_tone,
        "parts": [{"on": 0, "axis": UP}] + g1_limbs() + [{"on": 0, "meshes": ["head_link"]}],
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
        "tone": duck_tone,
        "parts": [
            {"on": 0, "axis": ROLL},
            {"on": 0, "joint": "neck_pitch", "bodies": ["cable_guide"]},
            {
                "on": 1,
                "joint": "head_pitch",
                "bodies": ["neck_pitch", "yaw_bearing_surface", "bottom_head_shell"],
            },
            {"on": 2, "joint": "mouth", "bodies": ["jaw"]},
            {"on": 2, "joint": "head_pitch", "meshes": ["eye", "flash_lens"]},
        ]
        + duck_leg(5, "right")
        + duck_leg(8, "left"),
    },
}


def lean_of(from_, to):
    return float(np.arctan2(to[0] - from_[0], from_[2] - to[2]))


def source(path, robot):
    model = mujoco.MjModel.from_xml_path(str(path))
    data = mujoco.MjData(model)
    for joint, angle in robot["pose"].items():
        data.qpos[model.joint(joint).qposadr[0]] = angle
    mujoco.mj_kinematics(model, data)
    parts = robot["parts"]
    by_mesh = {name: k for k, p in enumerate(parts) for name in p.get("meshes", [])}
    by_body = {name: k for k, p in enumerate(parts) for name in p.get("bodies", [])}

    corners, owners, tones = [], [], []
    for g in range(model.ngeom):
        seen = not (model.geom_contype[g] or model.geom_conaffinity[g])
        if model.geom_type[g] != mujoco.mjtGeom.mjGEOM_MESH or not seen:
            continue
        i = model.geom_dataid[g]
        name = model.mesh(i).name
        material = model.geom_matid[g]
        tone = robot["tone"](name, model.mat_rgba[material] if material >= 0 else model.geom_rgba[g])
        if tone is None:
            continue
        at, count = model.mesh_vertadr[i], model.mesh_vertnum[i]
        points = model.mesh_vert[at : at + count] @ data.geom_xmat[g].reshape(3, 3).T + data.geom_xpos[g]
        at, count = model.mesh_faceadr[i], model.mesh_facenum[i]
        triangles = points[model.mesh_face[at : at + count]]
        body = model.body(model.geom_bodyid[g]).name
        corners.append(triangles)
        owners.append(np.full(len(triangles), by_mesh.get(name, by_body.get(body, 0))))
        tones.append(np.full(len(triangles), tone))
    corners, owners, tones = map(np.concatenate, (corners, owners, tones))
    floor = corners[..., 2].min()

    # corners snapped to a grid, and the faces that leaves flat or twice over dropped
    snapped = np.round(corners.reshape(-1, 3) / robot["grid"]).astype(int)
    vertices, index = np.unique(snapped, axis=0, return_inverse=True)
    faces = index.reshape(-1, 3)
    whole = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 2] != faces[:, 0])
    key = np.column_stack([np.sort(faces, axis=1), owners])
    first = np.zeros(len(faces), bool)
    first[np.unique(key, axis=0, return_index=True)[1]] = True
    keep = whole & first
    used, faces = np.unique(faces[keep], return_inverse=True)
    vertices = vertices[used] * robot["grid"] - [0, 0, floor]

    def pivot(joint):
        return data.xanchor[model.joint(joint).id] - [0, 0, floor]

    described = []
    for k, p in enumerate(parts):
        at = pivot(p["joint"]) if "joint" in p else np.zeros(3)
        after = next((q for q in parts[k + 1 :] if q["on"] == k and q.get("bodies")), None)
        tip = p.get("tip") or (after and after["joint"])
        end = None
        if "foot" in p:
            body = data.body(p["bodies"][0])
            end = at + body.xmat.reshape(3, 3) @ [0, 0, -p["foot"]]
        elif k and tip:
            end = pivot(tip)
        described.append(
            {
                "on": p["on"],
                "pivot": np.round(at, 5).tolist(),
                "axis": p.get("axis", FORWARD),
                "lean": 0 if end is None else round(lean_of(at, end), 5),
            }
        )
    return {
        "v": np.round(vertices * 10000).astype(int).ravel().tolist(),
        "f": faces.reshape(-1).tolist(),
        "p": owners[keep].tolist(),
        "t": tones[keep].tolist(),
        "parts": described,
    }


def main():
    menagerie, microduck = map(Path, sys.argv[1:3])
    for name, repo in (("go2", menagerie), ("g1", menagerie), ("microduck", microduck)):
        robot = source(repo / ROBOTS[name]["file"], ROBOTS[name])
        out = Path(__file__).parent / f"{name}-home.json.gz"
        out.write_bytes(gzip.compress(json.dumps(robot, separators=(",", ":")).encode(), 9, mtime=0))
        print(f"{out.name}: {len(robot['p'])} triangles, {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
