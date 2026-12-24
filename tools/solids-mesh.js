// What the other solids-*.js files share. A point is [x, y, z], and a mesh has positions, a list of
// points, and triangles, each the three positions it joins.
import { DEG } from '../js/math.js';

export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// [a, b] turned by deg, the first axis toward the second
export function rotate(a, b, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return [a * c - b * s, a * s + b * c];
}

// its length is twice the face's area
export const faceNormal = ([a, b, c]) => cross(minus(b, a), minus(c, a));

// the numbers of the triangles around each position
export function facesAround({ positions, triangles }) {
  const faces = positions.map(() => []);
  triangles.forEach((corners, f) => corners.forEach(v => faces[v].push(f)));
  return faces;
}

// the box around some points
export function boundsOf(points) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], point[axis]);
      high[axis] = Math.max(high[axis], point[axis]);
    }
  }
  return { low, high };
}

// several meshes as one, with the number of the one that each position came from in groups
export function merged(meshes) {
  const positions = [];
  const triangles = [];
  const groups = [];
  meshes.forEach((mesh, k) => {
    const first = positions.length;
    positions.push(...mesh.positions);
    triangles.push(...mesh.triangles.map(corners => corners.map(v => first + v)));
    groups.push(...mesh.positions.map(() => k));
  });
  return { positions, triangles, groups };
}
