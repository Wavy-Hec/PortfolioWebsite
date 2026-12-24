// Wraps a part of a robot, which is thousands of loose faces, in one closed skin. A face is
// { corners, tone }.
import { boundsOf, minus } from './solids-mesh.js';
import { surfaceOf } from './solids-surface.js';

// the squared distance from each sample of a grid to the nearest face, as far as reach
function squaredDistances(faces, { low, step, counts: [nx, ny, nz] }, reach) {
  const squared = new Float32Array(nx * ny * nz).fill(reach * reach);
  const span = Math.ceil(reach / step);

  function stamp(point) {
    const [x, y, z] = point;
    const [ci, cj, ck] = point.map((value, axis) => Math.round((value - low[axis]) / step));
    for (let k = ck - span; k <= ck + span; k++) {
      const dz = low[2] + k * step - z;
      for (let j = cj - span; j <= cj + span; j++) {
        const dy = low[1] + j * step - y;
        const row = (k * ny + j) * nx;
        for (let i = ci - span; i <= ci + span; i++) {
          const dx = low[0] + i * step - x;
          const distance = dx * dx + dy * dy + dz * dz;
          if (distance < squared[row + i]) squared[row + i] = distance;
        }
      }
    }
  }

  // each face is covered with points half a step apart
  for (const { corners } of faces) {
    const [a, b, c] = corners;
    const sides = [minus(b, a), minus(c, b), minus(a, c)].map(side => Math.hypot(...side));
    const n = Math.ceil((2 * Math.max(...sides)) / step);
    for (let i = 0; i <= n; i++) {
      for (let j = 0; i + j <= n; j++) {
        const [u, v] = [i / n, j / n];
        stamp(a.map((value, axis) => value + (b[axis] - value) * u + (c[axis] - value) * v));
      }
    }
  }
  return squared;
}

// the samples that can be reached from outside without coming within out of a face
function outsideOf(squared, [nx, ny], out) {
  const outside = new Uint8Array(squared.length);
  const reached = [0];
  while (reached.length) {
    const index = reached.pop();
    // Going past the end of a row leads into the next one. That does no harm, as all sides of the
    // grid are outside
    if (squared[index] > out * out && !outside[index]) {
      outside[index] = 1;
      for (const stride of [1, nx, nx * ny]) reached.push(index - stride, index + stride);
    }
  }
  return outside;
}

// a skin that stands out meters off the faces, with nothing inside it
export function skinOf(faces, out, step) {
  const reach = out + 2 * step;
  const margin = Math.ceil(reach / step) + 1;
  const { low, high } = boundsOf(faces.flatMap(({ corners }) => corners));
  const from = low.map(value => value - margin * step);
  const counts = high.map((value, axis) => Math.ceil((value - from[axis]) / step) + margin + 1);
  const grid = { low: from, step, counts };
  const squared = squaredDistances(faces, grid, reach);
  const outside = outsideOf(squared, counts, out);
  const values = Array.from(squared, (value, index) => {
    const beyond = Math.sqrt(value) - out;
    return outside[index] ? beyond : Math.min(beyond, -1e-6);
  });
  return surfaceOf(values, grid);
}

// how light a skin is at each position: as light as the face whose corner or middle is nearest
export function tonesOf(positions, faces) {
  const tones = new Map();
  for (const { corners, tone } of faces) {
    const [a, b, c] = corners;
    const middle = a.map((value, axis) => (value + b[axis] + c[axis]) / 3);
    for (const point of [a, b, c, middle]) if (!tones.has(point)) tones.set(point, tone);
  }
  const samples = [...tones];
  return positions.map(([x, y, z]) => {
    let least = Infinity;
    let nearest = 0;
    for (const [[px, py, pz], tone] of samples) {
      const squared = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
      if (squared < least) [least, nearest] = [squared, tone];
    }
    return nearest;
  });
}
