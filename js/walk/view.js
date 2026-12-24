// How the walk is seen: a camera that follows the dog, where things are in its picture, and the light
// over the end of the avenue.
import { viewOf } from '../art/camera.js';
import { DEG, smoothstep } from '../math.js';
import { dog } from './dog.js';
import { beforeEnd } from './world.js';

// It stands behind the dog, over it and to its right, and looks at the floor ahead of it. In a tall
// window it sees less to the sides, so there the avenue is narrower, by width
const LENS = { fovDeg: 50, behind: 3.35, aside: 0.9, up: 1.75, looks: 7.5, at: 0.15, width: 1 };
const TALL_LENS = { fovDeg: 72, behind: 3.9, aside: 0.25, up: 2.5, looks: 6, at: 0.1, width: 0.52 };
const SWINGS_S = 0.22;

// the fog of depth begins at 0.85 of the distance the lens looks at, so for what stands on the
// skyline it looks this far out, and further beyond the end of the avenue
const SKYLINE_FOCUS = 60;
const SKYLINE_BEYOND = 34;

// the light is that of the startup's film. Its haze is this many radians over the angle from the horizon
const HAZE_RAD = 0.045;
const SKY = { field: 0.95, light: 0.46, through: 0.2, up: 0.03, wide: 0.42, tall: 0.17 };
const NO_FEET = new Float32Array(24).map((_, i) => (i % 4 === 2 ? 1 : 0));

const camera = { x: 0, z: 0, heading: 0 };
export const size = { w: 1, h: 1 };
let lens = LENS;
let eye = [0, 0, 0];
let target = [0, 0, 0];
let matrix = null;
let focal = 1;

// fits the lens to a window, and returns how wide the avenue is to be in it
export function fit(w, h) {
  Object.assign(size, { w, h });
  lens = w < h ? TALL_LENS : LENS;
  focal = h / 2 / Math.tan((lens.fovDeg / 2) * DEG);
  return lens.width;
}

// swings the camera after the dog, or with no time puts it in its place at once
export function follow(dt) {
  const share = dt ? 1 - Math.exp(-dt / SWINGS_S) : 1;
  for (const key of ['x', 'z', 'heading']) camera[key] += (dog[key] - camera[key]) * share;
  const [fx, fz] = [Math.sin(camera.heading), -Math.cos(camera.heading)];
  const { behind, aside, up, looks, at } = lens;
  eye = [camera.x - behind * fx - aside * fz, up, camera.z - behind * fz + aside * fx];
  target = [camera.x + looks * fx, at, camera.z + looks * fz];
  matrix = viewOf(view());
}

export const view = () => ({ eye, target, fovDeg: lens.fovDeg });

export function skylineView() {
  const way = target.map((value, axis) => value - eye[axis]);
  const share = Math.max(SKYLINE_FOCUS, beforeEnd(eye[2]) + SKYLINE_BEYOND) / Math.hypot(...way);
  return { ...view(), target: eye.map((value, axis) => value + way[axis] * share) };
}

// where the floor's pattern lies, moved along in steps so that it seems to stay in its place
export const floorAt = step => [
  step * Math.round(camera.x / step),
  0,
  step * Math.round(camera.z / step),
];

// where a point is in the picture, in CSS px, and how far ahead of the camera
export function projected([x, y, z]) {
  const m = matrix;
  const ahead = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
  return {
    x: size.w / 2 + (focal * (m[0] * x + m[4] * y + m[8] * z + m[12])) / ahead,
    y: size.h / 2 - (focal * (m[1] * x + m[5] * y + m[9] * z + m[13])) / ahead,
    ahead,
  };
}

// the point of the floor that is seen at x, y in the picture, or null over the horizon
export function floorUnder(x, y) {
  const right = (x - size.w / 2) / focal;
  const up = (size.h / 2 - y) / focal;
  const way = [0, 4, 8].map(k => right * matrix[k] + up * matrix[k + 1] - matrix[k + 2]);
  if (way[1] > -0.02) return null;
  const reach = -eye[1] / way[1];
  return { x: eye[0] + reach * way[0], z: eye[2] + reach * way[2] };
}

export function sky(seconds) {
  const down = (eye[1] - target[1]) / Math.hypot(target[0] - eye[0], target[2] - eye[2]);
  const horizon = size.h / 2 - focal * down;
  // out of sight when the dog turns its back on the end of the avenue
  const facing = Math.cos(camera.heading);
  const across = facing > 0.05 ? size.w / 2 - focal * Math.tan(camera.heading) : -9 * size.w;
  return {
    pool: null,
    amount: 0,
    t: seconds,
    field: SKY.field,
    horizon: [horizon, HAZE_RAD * focal, 0],
    lamp: [across, horizon - SKY.up * size.h, SKY.wide * size.w, SKY.tall * size.h],
    lampLight: [0, SKY.light * smoothstep(0.05, 0.5, facing), SKY.through],
    feet: NO_FEET,
    cleared: [0, 0, 0, 1],
  };
}
