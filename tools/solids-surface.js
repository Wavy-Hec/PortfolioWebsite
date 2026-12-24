// Marching cubes: a mesh of the surface where a field is 0. The field is below 0 inside.
import { boundsOf, dot, faceNormal, minus, plus } from './solids-mesh.js';

// samples along the longest side of a field
const GRID = 96;

// the corners around each face of a cell; a corner's number is x + 2y + 4z
const CELL_FACES = [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
];

// the x, y and z of every sample in a grid
function* samples([nx, ny, nz]) {
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) yield [i, j, k];
    }
  }
}

// the box a field is below 0 in, found on a coarse grid from -2 to 2
function boxAround(field) {
  const step = 0.1;
  const near = [];
  for (const sample of samples([41, 41, 41])) {
    const point = sample.map(n => -2 + n * step);
    if (field(...point) <= step) near.push(point);
  }
  const { low, high } = boundsOf(near);
  return { low: low.map(value => value - step), high: high.map(value => value + step) };
}

export function polygonize(field) {
  const { low, high } = boxAround(field);
  const sides = minus(high, low);
  const step = Math.max(...sides) / (GRID - 1);
  const counts = sides.map(side => Math.min(GRID, Math.ceil(side / step) + 1));
  const values = Array.from(samples(counts), sample =>
    field(...sample.map((n, axis) => low[axis] + n * step)),
  );
  return surfaceOf(values, { low, step, counts });
}

// the edges of a face that the surface crosses, in pairs that it runs between. The face has a value
// at each corner, and edge n goes from corner n to the next
function crossingsOf(values) {
  const inside = values.map(value => value < 0);
  const crossed = [0, 1, 2, 3].filter(n => inside[n] !== inside[(n + 1) % 4]);
  if (crossed.length < 4) return crossed;
  // the corners alternate, so the middle of the face decides which two are cut off
  const [a, b, c, d] = values;
  const middle = (a * c - b * d) / (a + c - b - d);
  return middle < 0 === inside[0] ? crossed : [3, 0, 1, 2];
}

// the closed loops in a map of each vertex to its two neighbors
function loopsOf(neighbors) {
  const loops = [];
  const visited = new Set();
  for (const start of neighbors.keys()) {
    if (visited.has(start)) continue;
    const loop = [];
    let previous = null;
    let vertex = start;
    while (!visited.has(vertex)) {
      visited.add(vertex);
      loop.push(vertex);
      const [one, other] = neighbors.get(vertex);
      [previous, vertex] = [vertex, one === previous ? other : one];
    }
    loops.push(loop);
  }
  return loops;
}

// the surface through a grid of values, its triangles facing out
export function surfaceOf(values, { low, step, counts }) {
  const [nx, ny, nz] = counts;
  const strides = [1, nx, nx * ny];
  const cornerOffsets = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const positions = [];
  const triangles = [];
  // the vertex on each edge of the grid that the surface crosses, and which way along it is out
  const vertices = new Map();
  const outward = [];

  function vertexBetween(a, b) {
    const [from, to] = a < b ? [a, b] : [b, a];
    const axis = strides.indexOf(to - from);
    const key = 3 * from + axis;
    if (!vertices.has(key)) {
      const sample = [from % nx, Math.floor(from / nx) % ny, Math.floor(from / (nx * ny))];
      const position = sample.map((n, k) => low[k] + n * step);
      position[axis] += (values[from] / (values[from] - values[to])) * step;
      const out = [0, 0, 0];
      out[axis] = values[from] < 0 ? 1 : -1;
      vertices.set(key, positions.length);
      positions.push(position);
      outward.push(out);
    }
    return vertices.get(key);
  }

  for (const cell of samples([nx - 1, ny - 1, nz - 1])) {
    const first = dot(cell, strides);
    const corners = cornerOffsets.map(offset => first + offset);
    const inside = corners.filter(corner => values[corner] < 0).length;
    if (inside === 0 || inside === 8) continue;

    const neighbors = new Map();
    const join = (a, b) => neighbors.set(a, [...(neighbors.get(a) ?? []), b]);
    for (const face of CELL_FACES) {
      const around = face.map(corner => corners[corner]);
      const crossings = crossingsOf(around.map(corner => values[corner])).map(n =>
        vertexBetween(around[n], around[(n + 1) % 4]),
      );
      for (let n = 0; n < crossings.length; n += 2) {
        join(crossings[n], crossings[n + 1]);
        join(crossings[n + 1], crossings[n]);
      }
    }

    // a fan of triangles fills each loop
    for (const loop of loopsOf(neighbors)) {
      const out = loop.map(v => outward[v]).reduce(plus);
      for (let n = 1; n + 1 < loop.length; n++) {
        const [a, b, c] = [loop[0], loop[n], loop[n + 1]];
        const facesOut = dot(faceNormal([a, b, c].map(v => positions[v])), out) >= 0;
        triangles.push(facesOut ? [a, b, c] : [a, c, b]);
      }
    }
  }
  return { positions, triangles };
}
