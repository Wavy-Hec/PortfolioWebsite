// The lens an item is seen through, as 4 x 4 matrices, column by column. It stands at eye and looks
// at target, or stands at a distance from an object turned by yawDeg and looks down by pitchDeg.
import { DEG } from '../math.js';

const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize = a => {
  const length = Math.hypot(...a);
  return a.map(value => value / length);
};

function lookAt(eye, target) {
  const forward = normalize(subtract(target, eye));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  // prettier-ignore
  return new Float32Array([
    right[0], up[0], -forward[0], 0,
    right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0,
    -dot(right, eye), -dot(up, eye), dot(forward, eye), 1,
  ]);
}

function orbit(yawDeg, pitchDeg, distance) {
  const cy = Math.cos(yawDeg * DEG);
  const sy = Math.sin(yawDeg * DEG);
  const cp = Math.cos(pitchDeg * DEG);
  const sp = Math.sin(pitchDeg * DEG);
  // prettier-ignore
  return new Float32Array([
    cy, sp * sy, -cp * sy, 0,
    0, cp, sp, 0,
    sy, -sp * cy, cp * cy, 0,
    0, 0, -distance, 1,
  ]);
}

export const viewOf = ({ eye, target, yawDeg, pitchDeg, distance }) =>
  eye ? lookAt(eye, target) : orbit(yawDeg, pitchDeg, distance);

// how far away what the lens looks at is
export const focusOf = ({ eye, target, distance }) =>
  eye ? Math.hypot(...subtract(target, eye)) : distance;

// how near and how far the sphere round a mesh reaches, over all the places it stands in
export function depthsOf(view, center, radius, places) {
  let near = Infinity;
  let far = 0;
  for (const { at, size } of places) {
    const [x, y, z] = center.map((value, axis) => at[axis] + size[axis] * value);
    const ahead = -(view[2] * x + view[6] * y + view[10] * z + view[14]);
    const reach = radius * Math.max(...size);
    near = Math.min(near, ahead - reach);
    far = Math.max(far, ahead + reach);
  }
  return [Math.max(near, far / 1000), far];
}

// frames the lens to a rect of a grid. Rows count from the top, so the picture is upside down
export function projection(fovDeg, [near, far], [x, y, w, h], cols, rows) {
  const f = 1 / Math.tan((fovDeg * DEG) / 2);
  const depth = near - far;
  // prettier-ignore
  return new Float32Array([
    (f * h) / cols, 0, 0, 0,
    0, (-f * h) / rows, 0, 0,
    1 - (2 * x + w) / cols, 1 - (2 * y + h) / rows, (far + near) / depth, -1,
    0, 0, (2 * far * near) / depth, 0,
  ]);
}
