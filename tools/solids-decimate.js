// Simplifies a mesh by edge collapse, after Garland and Heckbert: the two ends of an edge become one
// vertex, and the edge that changes the shape least goes first. A vertex has a quadric, which gives
// how far a point is, squared, from the planes of all the faces the vertex stands for.
import { cross, dot, faceNormal, facesAround, minus } from './solids-mesh.js';

// a quadric is a symmetric 4 x 4 matrix, kept as its 10 different terms, row by row
const planeQuadric = ([a, b, c], d, weight) =>
  [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].map(term => term * weight);

const sum = (p, q) => p.map((term, k) => term + q[k]);

const errorAt = (q, [x, y, z]) =>
  q[0] * x * x +
  2 * q[1] * x * y +
  2 * q[2] * x * z +
  2 * q[3] * x +
  q[4] * y * y +
  2 * q[5] * y * z +
  2 * q[6] * y +
  q[7] * z * z +
  2 * q[8] * z +
  q[9];

const determinant = ([a, b, c]) => dot(a, cross(b, c));

// the point where a quadric is least, by Cramer's rule, or null if it hardly changes along some line
function lowestPoint(q) {
  const rows = [
    [q[0], q[1], q[2]],
    [q[1], q[4], q[5]],
    [q[2], q[5], q[7]],
  ];
  const whole = determinant(rows);
  if (Math.abs(whole) <= 1e-9 * Math.max(q[0], q[4], q[7]) ** 3) return null;
  const right = [-q[3], -q[6], -q[8]];
  return [0, 1, 2].map(
    column => determinant(rows.map((row, k) => row.with(column, right[k]))) / whole,
  );
}

// the best point for the ends of an edge to meet at, and the cost: one of the ends, the middle, or
// the lowest point of their quadric if that is near
function meetingPoint(quadric, from, to) {
  const middle = from.map((value, axis) => (value + to[axis]) / 2);
  const points = [from, to, middle];
  const lowest = lowestPoint(quadric);
  const length = Math.hypot(...minus(from, to));
  if (lowest && Math.hypot(...minus(lowest, middle)) < 2 * length + 1e-9) points.push(lowest);
  const errors = points.map(point => errorAt(quadric, point));
  const least = Math.min(...errors);
  return { point: points[errors.indexOf(least)], cost: Math.max(least, 0) };
}

// a binary heap, the lowest cost first
function heap() {
  const items = [];
  return {
    push(item) {
      let k = items.length;
      while (k > 0) {
        const parent = (k - 1) >> 1;
        if (items[parent].cost <= item.cost) break;
        items[k] = items[parent];
        k = parent;
      }
      items[k] = item;
    },
    pop() {
      const top = items[0];
      const last = items.pop();
      if (!items.length) return top;
      let k = 0;
      for (;;) {
        let child = 2 * k + 1;
        if (child + 1 < items.length && items[child + 1].cost < items[child].cost) child++;
        if (child >= items.length || items[child].cost >= last.cost) break;
        items[k] = items[child];
        k = child;
      }
      items[k] = last;
      return top;
    },
  };
}

// a vertex starts with the planes of the faces around it, weighted by their areas
function quadricsOf({ positions, triangles }) {
  const quadrics = positions.map(() => Array(10).fill(0));
  for (const corners of triangles) {
    const normal = faceNormal(corners.map(v => positions[v]));
    const size = Math.hypot(...normal);
    const unit = normal.map(value => value / size);
    const plane = planeQuadric(unit, -dot(unit, positions[corners[0]]), size / 2);
    for (const v of corners) quadrics[v] = sum(quadrics[v], plane);
  }
  return quadrics;
}

// each edge once, its lower vertex first
function edgesOf({ positions, triangles }) {
  const count = positions.length;
  const keys = new Set();
  for (const corners of triangles) {
    corners.forEach((v, k) => {
      const next = corners[(k + 1) % 3];
      keys.add(Math.min(v, next) * count + Math.max(v, next));
    });
  }
  return Array.from(keys, key => [Math.floor(key / count), key % count]);
}

// a mesh with only the vertices its triangles use
function compact({ positions, triangles }) {
  const places = new Map();
  const renumbered = triangles.map(corners =>
    corners.map(v => {
      if (!places.has(v)) places.set(v, places.size);
      return places.get(v);
    }),
  );
  return { positions: Array.from(places.keys(), v => positions[v]), triangles: renumbered };
}

export function decimate(mesh, most) {
  const positions = [...mesh.positions];
  // null once removed
  const triangles = [...mesh.triangles];
  let left = triangles.length;
  const quadrics = quadricsOf(mesh);
  const facesOf = facesAround(mesh);
  // counted at each vertex, as a queued collapse is out of date once either end has changed
  const changes = positions.map(() => 0);
  const queue = heap();

  function offer(a, b) {
    const quadric = sum(quadrics[a], quadrics[b]);
    const { point, cost } = meetingPoint(quadric, positions[a], positions[b]);
    queue.push({ cost, point, a, b, changesA: changes[a], changesB: changes[b] });
  }

  // whether v can move to a point without flipping or flattening a face around it. A face that has
  // the other end too is about to go
  function canMove(v, other, point) {
    return facesOf[v].every(f => {
      const corners = triangles[f];
      if (corners.includes(other)) return true;
      const before = faceNormal(corners.map(c => positions[c]));
      const after = faceNormal(corners.map(c => (c === v ? point : positions[c])));
      const lengths = Math.hypot(...before) * Math.hypot(...after);
      return lengths > 0 && dot(before, after) / lengths >= 0.3;
    });
  }

  function remove(f) {
    for (const v of triangles[f]) facesOf[v] = facesOf[v].filter(other => other !== f);
    triangles[f] = null;
    left--;
  }

  const keyOf = f => triangles[f].toSorted((a, b) => a - b).join();

  for (const [a, b] of edgesOf(mesh)) offer(a, b);
  while (left > most) {
    const { point, a, b, changesA, changesB } = queue.pop();
    if (changes[a] !== changesA || changes[b] !== changesB) continue;
    if (!canMove(a, b, point) || !canMove(b, a, point)) continue;
    for (const f of facesOf[a].filter(f => facesOf[b].includes(f))) remove(f);
    // b's faces become a's, except any that now has the same corners as one of a's
    const keys = new Set(facesOf[a].map(keyOf));
    for (const f of facesOf[b]) {
      triangles[f] = triangles[f].map(v => (v === b ? a : v));
      const key = keyOf(f);
      if (keys.has(key)) {
        remove(f);
      } else {
        keys.add(key);
        facesOf[a].push(f);
      }
    }
    positions[a] = point;
    quadrics[a] = sum(quadrics[a], quadrics[b]);
    changes[a]++;
    changes[b]++;
    const around = new Set(facesOf[a].flatMap(f => triangles[f]));
    around.delete(a);
    for (const v of around) offer(a, v);
  }
  return compact({ positions, triangles: triangles.filter(Boolean) });
}
