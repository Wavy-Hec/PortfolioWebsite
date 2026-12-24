// The robots, from their makers' own models. robot-sources.py cuts a model into its moving parts, and
// here each part gets a closed skin and the lean it has in the robot's pose.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { duckPose, go2Pose, go2Stance, ROBOT_LIGHT } from '../js/art/motion.js';
import { decimate } from './solids-decimate.js';
import { cross, dot, merged, minus, rotate } from './solids-mesh.js';
import { withMoves } from './solids-moves.js';
import { skinOf, tonesOf } from './solids-skin.js';

const go2Leans = pose => [
  undefined,
  ...['FL', 'FR', 'RL', 'RR'].flatMap(leg => [pose[leg].thigh, pose[leg].shin]),
];
const duckLeans = ({ right, left }) => [
  ...Array(5),
  ...[right, left].flatMap(({ thigh, shin, foot }) => [thigh, shin, foot]),
];

// leans: how far each part leans forward from straight down, in radians. One that is undefined stays
//   as it is in the model
// headDeg: where the head points at yaw 0, from the lens toward +x
// pitchDeg: how far down the lens looks at it
// step, skinOut: the grid its skin is made on, and how far off its parts the skin is, in meters
// most: the triangles of each part, at most
export const ROBOTS = {
  'go2-stand': {
    file: 'go2-home.json.gz',
    leans: go2Leans(go2Pose()),
    headDeg: -60,
    pitchDeg: 8,
    allRound: true,
    step: 0.004,
    skinOut: 0.004,
    most: [2300, ...Array(8).fill(270)],
  },
  // its thicker skin keeps the legs two squares wide beside an entry
  go2: {
    file: 'go2-home.json.gz',
    leans: go2Leans(go2Pose(0.5)),
    headDeg: 80,
    pitchDeg: 14,
    step: 0.004,
    skinOut: 0.008,
    most: [1900, ...Array(8).fill(240)],
  },
  // side on, for Work's shelf
  'go2-side': {
    file: 'go2-home.json.gz',
    leans: go2Leans(go2Stance),
    headDeg: 74,
    pitchDeg: 6,
    step: 0.004,
    skinOut: 0.008,
    most: [1000, ...Array(8).fill(140)],
  },
  // it turns every way as it moves, so it is made lighter all over instead of on its dark side
  g1: {
    file: 'g1-home.json.gz',
    moves: 'g1-moves.json.gz',
    light: 1.3,
    headDeg: 40,
    pitchDeg: 7,
    step: 0.0065,
    skinOut: 0.007,
    most: [420, 1500, 420, 380, 220, 420, 380, 220, 300, 420, 300, 420],
  },
  // for Work's shelf, where it is 30 squares tall and needs thicker limbs
  'g1-small': {
    file: 'g1-home.json.gz',
    moves: 'g1-moves.json.gz',
    // which the file has once, with the g1
    sameMoves: true,
    light: 1.65,
    headDeg: 40,
    pitchDeg: 7,
    step: 0.012,
    skinOut: 0.03,
    most: [140, 400, 120, 120, 90, 120, 120, 90, 90, 110, 90, 110],
  },
  microduck: {
    file: 'microduck-home.json.gz',
    leans: duckLeans(duckPose()),
    headDeg: 40,
    pitchDeg: 7,
    step: 0.0014,
    skinOut: 0.0015,
    most: [900, 300, 1300, 240, 260, 420, 340, 360, 420, 340, 360],
  },
  // for Work's shelf
  'microduck-small': {
    file: 'microduck-home.json.gz',
    leans: duckLeans(duckPose()),
    headDeg: 25,
    pitchDeg: 7,
    step: 0.002,
    skinOut: 0.004,
    most: [240, 120, 420, 120, 140, 140, 120, 120, 140, 120, 120],
  },
};

const load = file => JSON.parse(gunzipSync(readFileSync(new URL(file, import.meta.url))));

const inThrees = list =>
  Array.from({ length: list.length / 3 }, (_, k) => list.slice(3 * k, 3 * k + 3));

// points turned about an axis through a pivot, by an angle in radians
function turnedAbout(points, { pivot, axis }, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return points.map(point => {
    const p = minus(point, pivot);
    const along = dot(p, axis) * (1 - c);
    const across = cross(axis, p);
    return pivot.map((value, k) => value + c * p[k] + s * across[k] + along * axis[k]);
  });
}

// from MuJoCo's x forward, y left, z up to y up, with the head turned from the lens (+z) toward +x
function yUp(mesh, headDeg) {
  const up = ([x, y, z]) => {
    const [front, side] = rotate(x, y, headDeg);
    return [side, z, front];
  };
  return {
    ...mesh,
    positions: mesh.positions.map(up),
    joints: mesh.joints.map(({ on, pivot, axis }) => ({ on, pivot: up(pivot), axis: up(axis) })),
    room: mesh.room?.map(up),
    moves: mesh.moves && {
      ...mesh.moves,
      frames: mesh.moves.frames.map(({ slide, turns }) => ({
        slide: up(slide),
        turns: turns.map(([w, ...axis]) => [w, ...up(axis)]),
      })),
    },
  };
}

export function robotMesh(robot) {
  const { file, moves, light = 1, leans = [], headDeg, step, skinOut, most } = robot;
  // these are described in robot-sources.py
  const { v, f, p, t, parts } = load(file);
  const corners = inThrees(v.map(value => value / 10000));
  const faces = inThrees(f).map((face, k) => ({
    part: p[k],
    corners: face.map(corner => corners[corner]),
    // the site draws a robot ROBOT_LIGHT times lighter than this, as a tone can't be over 1
    tone: ((t[k] / 100) * light) / ROBOT_LIGHT,
  }));
  // how much further a part leans than in its model, and how much of that it turns by itself, as the
  // part it hangs on takes it along
  const further = k => (leans[k] === undefined ? 0 : leans[k] - parts[k].lean);
  const turns = parts.map(({ on }, k) => further(k) - further(on));

  // points of a part after its own turn and those of the parts it hangs on
  function posed(points, k) {
    const turned = turnedAbout(points, parts[k], turns[k]);
    const { on } = parts[k];
    return on === k ? turned : posed(turned, on);
  }

  const skins = parts.map((_, k) => {
    const own = faces.filter(({ part }) => part === k);
    const { positions, triangles } = decimate(skinOf(own, skinOut, step), most[k]);
    return { positions: posed(positions, k), triangles, tones: tonesOf(positions, own) };
  });
  const mesh = {
    ...merged(skins),
    tones: skins.flatMap(({ tones }) => tones),
    joints: parts.map(({ on, pivot, axis }, k) => ({ on, pivot: posed([pivot], k)[0], axis })),
  };
  return yUp(moves ? withMoves(mesh, load(moves)) : mesh, headDeg);
}

// The site's one light is at the upper left, and shades as js/art/shaders.js does. A robot that
// stands has a second, softer one from the right baked in, as longer normals on its dark side
const KEY_LIGHT = [-0.552, 0.703, 0.452];
const FILL_LIGHT = [0.86, 0.13, 0.49];
export function withFillLight(mesh) {
  const normals = mesh.normals.map(normal => {
    const tone = Math.hypot(...normal);
    const facing = light => Math.max(0, dot(normal, light)) / tone;
    const more = 1 + (0.2 * facing(FILL_LIGHT)) / (0.16 + 0.66 * facing(KEY_LIGHT));
    return normal.map(value => value * Math.min(more, 1 / tone));
  });
  return { ...mesh, normals };
}
