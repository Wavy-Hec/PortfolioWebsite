// Builds media/solids.bin from the drawings in solids-shapes.js: the saves' objects, the seal and
// the startup's boxes by marching cubes, and the robots from their own meshes, which
// robot-sources.py keeps here by moving part. An object in parts keeps, for each, the point and the
// axis js/motion.js moves it about.
//
//   node tools/make-solids.js              every object, some at a time
//   node tools/make-solids.js desktop page    those alone; the others stay as the file has them
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const zlib = require('zlib');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { FIELDS, MESHES, SEAL, ROBOTS, ROBOT_LIGHT, BOX_PITCH_DEG } = require('./solids-shapes.js');

const LOADER = path.join(__dirname, '..', 'js', 'solids.js');
const OUT = path.join(__dirname, '..', 'media', 'solids.bin');
const DEG = Math.PI / 180;
// the lens the site frames a solid with, as js/solids.js sets it
const { FOV_DEG, ROCK_DEG, FILL } = (() => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(LOADER, 'utf8'), { window }, { filename: LOADER });
  return window.SOLIDS || {};
})();
if (![FOV_DEG, ROCK_DEG, FILL].every(Number.isFinite)) {
  throw new Error('js/solids.js must give SOLIDS.FOV_DEG, ROCK_DEG and FILL as numbers');
}
// the boxes the site gives a save as it rocks, Work's slot and a phone's row, and the menu's Go2
const SAVE_VIEWS = {
  boxes: [
    [184, 100],
    [64, 64],
  ],
  yaws: [-1, -0.5, 0, 0.5, 1].map(share => share * ROCK_DEG),
  axes: 2,
};
const POOL_VIEWS = {
  boxes: [[600, 600]],
  yaws: Array.from({ length: 24 }, (_, k) => 15 * k),
  axes: 3,
};
// samples along each axis of the marching cubes grid
const GRID = 96;
// these keep the file small
const MOST_FIELD_TRIANGLES = 1700;
const MOST_PART_TRIANGLES = 100;
// faces meeting past this angle keep their own normals
const CREASE_DEG = 55;

// the corners of the box around a mesh's positions
function boxOf(positions) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  positions.forEach((value, i) => {
    low[i % 3] = Math.min(low[i % 3], value);
    high[i % 3] = Math.max(high[i % 3], value);
  });
  return { low, high };
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function faceNormal(positions, a, b, c) {
  const e1 = [0, 1, 2].map(axis => positions[3 * b + axis] - positions[3 * a + axis]);
  const e2 = [0, 1, 2].map(axis => positions[3 * c + axis] - positions[3 * a + axis]);
  return cross(e1, e2);
}

// the box around where a field is below 0, from a coarse grid over -2 to 2
function boundsOf(field) {
  const REACH = 2;
  const COARSE_STEPS = 40;
  const step = (2 * REACH) / COARSE_STEPS;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k <= COARSE_STEPS; k++) {
    for (let j = 0; j <= COARSE_STEPS; j++) {
      for (let i = 0; i <= COARSE_STEPS; i++) {
        const p = [i, j, k].map(n => -REACH + n * step);
        if (field(...p) > step) continue;
        for (let axis = 0; axis < 3; axis++) {
          low[axis] = Math.min(low[axis], p[axis] - step);
          high[axis] = Math.max(high[axis], p[axis] + step);
        }
      }
    }
  }
  return { low, high };
}

// each face of a cell as its four corners in order around it; a corner's index is x + 2y + 4z
const CELL_FACES = [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
];

// marching cubes: each cell's triangles close the segments its faces cut, wound the way out
function surfaceOf(values, [nx, ny, nz], low, step) {
  const positions = [];
  const triangles = [];
  // a vertex for each grid edge the surface crosses, and the way out of the solid along that edge
  const onEdge = new Map();
  const wayOut = [];
  const cornerOffsets = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];

  function vertexOn(a, b) {
    const [from, to] = a < b ? [a, b] : [b, a];
    const axis = [1, nx, nx * ny].indexOf(to - from);
    const key = from * 3 + axis;
    let index = onEdge.get(key);
    if (index !== undefined) return index;
    const t = values[from] / (values[from] - values[to]);
    const i = from % nx;
    const j = Math.floor(from / nx) % ny;
    const k = Math.floor(from / (nx * ny));
    const p = [low[0] + i * step, low[1] + j * step, low[2] + k * step];
    p[axis] += t * step;
    index = positions.length / 3;
    positions.push(...p);
    const out = [0, 0, 0];
    out[axis] = values[from] < 0 ? 1 : -1;
    wayOut.push(...out);
    onEdge.set(key, index);
    return index;
  }

  for (let k = 0; k + 1 < nz; k++) {
    for (let j = 0; j + 1 < ny; j++) {
      for (let i = 0; i + 1 < nx; i++) {
        const base = (k * ny + j) * nx + i;
        const corners = cornerOffsets.map(offset => base + offset);
        const inside = corners.map(corner => values[corner] < 0);
        if (inside.every(Boolean) || !inside.some(Boolean)) continue;
        const partners = new Map();
        const link = (a, b) => {
          if (!partners.has(a)) partners.set(a, []);
          if (!partners.has(b)) partners.set(b, []);
          partners.get(a).push(b);
          partners.get(b).push(a);
        };
        for (const face of CELL_FACES) {
          const q = face.map(c => corners[c]);
          const s = face.map(c => inside[c]);
          const crossed = [0, 1, 2, 3].filter(n => s[n] !== s[(n + 1) % 4]);
          const edge = n => vertexOn(q[n], q[(n + 1) % 4]);
          if (crossed.length === 2) {
            link(edge(crossed[0]), edge(crossed[1]));
          } else if (crossed.length === 4) {
            const [d0, d1, d2, d3] = q.map(corner => values[corner]);
            const saddle = (d0 * d2 - d1 * d3) / (d0 + d2 - d1 - d3);
            // when the middle of the face is on corners 0 and 2's side, 1 and 3 are cut off
            if (saddle < 0 === s[0]) {
              link(edge(0), edge(1));
              link(edge(2), edge(3));
            } else {
              link(edge(3), edge(0));
              link(edge(1), edge(2));
            }
          }
        }
        const visited = new Set();
        for (const start of partners.keys()) {
          if (visited.has(start)) continue;
          const loop = [start];
          visited.add(start);
          let previous = start;
          let current = partners.get(start)[0];
          while (current !== start) {
            loop.push(current);
            visited.add(current);
            const [first, second] = partners.get(current);
            const next = first === previous ? second : first;
            previous = current;
            current = next;
          }
          const out = [0, 1, 2].map(axis => loop.reduce((sum, v) => sum + wayOut[3 * v + axis], 0));
          for (let n = 1; n + 1 < loop.length; n++) {
            const normal = faceNormal(positions, loop[0], loop[n], loop[n + 1]);
            const outward = normal[0] * out[0] + normal[1] * out[1] + normal[2] * out[2] >= 0;
            triangles.push(loop[0], loop[outward ? n : n + 1], loop[outward ? n + 1 : n]);
          }
        }
      }
    }
  }
  return { positions: Float64Array.from(positions), triangles: Int32Array.from(triangles) };
}

function polygonize(field) {
  const { low, high } = boundsOf(field);
  const step = Math.max(...high.map((h, axis) => h - low[axis])) / (GRID - 1);
  const counts = high.map((h, axis) => Math.min(GRID, Math.ceil((h - low[axis]) / step) + 1));
  const [nx, ny, nz] = counts;
  const values = new Float64Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        values[(k * ny + j) * nx + i] = field(
          low[0] + i * step,
          low[1] + j * step,
          low[2] + k * step,
        );
      }
    }
  }
  return surfaceOf(values, counts, low, step);
}

// a binary heap of [cost, ...] arrays, cheapest first
function heap() {
  const items = [];
  return {
    get size() {
      return items.length;
    },
    push(item) {
      items.push(item);
      let k = items.length - 1;
      while (k > 0) {
        const parent = (k - 1) >> 1;
        if (items[parent][0] <= item[0]) break;
        items[k] = items[parent];
        k = parent;
      }
      items[k] = item;
    },
    pop() {
      const top = items[0];
      const last = items.pop();
      if (items.length) {
        let k = 0;
        for (;;) {
          const left = 2 * k + 1;
          if (left >= items.length) break;
          const right = left + 1;
          const child = right < items.length && items[right][0] < items[left][0] ? right : left;
          if (items[child][0] >= last[0]) break;
          items[k] = items[child];
          k = child;
        }
        items[k] = last;
      }
      return top;
    },
  };
}

// a plane's error quadric, the 10 terms of its symmetric 4 x 4 matrix, times weight
function planeQuadric(n, d, weight) {
  const [a, b, c] = n;
  return [a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d].map(
    term => term * weight,
  );
}

function quadricError(q, x, y, z) {
  return (
    q[0] * x * x +
    2 * q[1] * x * y +
    2 * q[2] * x * z +
    2 * q[3] * x +
    q[4] * y * y +
    2 * q[5] * y * z +
    2 * q[6] * y +
    q[7] * z * z +
    2 * q[8] * z +
    q[9]
  );
}

// quadric edge collapse (Garland and Heckbert), cheapest first, never folding a face over
function decimate(mesh, most) {
  const positions = Float64Array.from(mesh.positions);
  const triangles = Int32Array.from(mesh.triangles);
  const vertexCount = positions.length / 3;
  let faceCount = triangles.length / 3;
  const faceAlive = new Uint8Array(faceCount).fill(1);
  const facesOf = Array.from({ length: vertexCount }, () => []);
  const quadrics = new Float64Array(vertexCount * 10);
  const version = new Uint32Array(vertexCount);
  const gone = new Uint8Array(vertexCount);
  const addQuadric = (v, q) => {
    for (let k = 0; k < 10; k++) quadrics[10 * v + k] += q[k];
  };

  const edgeFaces = new Map();
  const edgeKey = (a, b) => (a < b ? a * vertexCount + b : b * vertexCount + a);
  for (let f = 0; f < faceCount; f++) {
    const corners = triangles.subarray(3 * f, 3 * f + 3);
    const n = faceNormal(positions, ...corners);
    const area = Math.hypot(...n);
    if (area > 0) {
      const unit = n.map(value => value / area);
      const d = -(
        unit[0] * positions[3 * corners[0]] +
        unit[1] * positions[3 * corners[0] + 1] +
        unit[2] * positions[3 * corners[0] + 2]
      );
      const q = planeQuadric(unit, d, area / 2);
      for (const v of corners) addQuadric(v, q);
    }
    for (let k = 0; k < 3; k++) {
      facesOf[corners[k]].push(f);
      const key = edgeKey(corners[k], corners[(k + 1) % 3]);
      edgeFaces.set(key, (edgeFaces.get(key) || 0) + 1);
    }
  }
  for (let f = 0; f < faceCount; f++) {
    const corners = triangles.subarray(3 * f, 3 * f + 3);
    const n = faceNormal(positions, ...corners);
    const area = Math.hypot(...n);
    if (!area) continue;
    for (let k = 0; k < 3; k++) {
      const a = corners[k];
      const b = corners[(k + 1) % 3];
      if (edgeFaces.get(edgeKey(a, b)) !== 1) continue;
      const along = [0, 1, 2].map(axis => positions[3 * b + axis] - positions[3 * a + axis]);
      const length = Math.hypot(...along);
      const across = cross(along, n);
      const size = Math.hypot(...across);
      if (!size) continue;
      const unit = across.map(value => value / size);
      const d = -(
        unit[0] * positions[3 * a] +
        unit[1] * positions[3 * a + 1] +
        unit[2] * positions[3 * a + 2]
      );
      const q = planeQuadric(unit, d, 100 * length * length);
      addQuadric(a, q);
      addQuadric(b, q);
    }
  }

  const neighbors = v => {
    const found = new Set();
    for (const f of facesOf[v]) {
      for (let k = 0; k < 3; k++) found.add(triangles[3 * f + k]);
    }
    found.delete(v);
    return found;
  };

  // the merged vertex: where the summed quadric is least, or the best of the ends and the middle
  function collapseOf(a, b) {
    const q = new Float64Array(10);
    for (let k = 0; k < 10; k++) q[k] = quadrics[10 * a + k] + quadrics[10 * b + k];
    const det =
      q[0] * (q[4] * q[7] - q[5] * q[5]) -
      q[1] * (q[1] * q[7] - q[5] * q[2]) +
      q[2] * (q[1] * q[5] - q[4] * q[2]);
    const ends = [a, b].map(v => [0, 1, 2].map(axis => positions[3 * v + axis]));
    const candidates = [
      ends[0],
      ends[1],
      ends[0].map((value, axis) => (value + ends[1][axis]) / 2),
    ];
    const scale = Math.max(q[0], q[4], q[7]) || 1;
    if (Math.abs(det) > 1e-9 * scale * scale * scale) {
      const r = [-q[3], -q[6], -q[8]];
      const solve = column => {
        const m = [
          [q[0], q[1], q[2]],
          [q[1], q[4], q[5]],
          [q[2], q[5], q[7]],
        ];
        for (let row = 0; row < 3; row++) m[row][column] = r[row];
        return (
          (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
            m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
            m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])) /
          det
        );
      };
      const best = [solve(0), solve(1), solve(2)];
      // far from both ends means the quadric is nearly flat that way; keep to the edge then
      const reach = Math.hypot(...ends[0].map((value, axis) => value - ends[1][axis]));
      const middle = candidates[2];
      if (Math.hypot(...best.map((value, axis) => value - middle[axis])) < 2 * reach + 1e-9) {
        candidates.push(best);
      }
    }
    let chosen = null;
    let cost = Infinity;
    for (const p of candidates) {
      const error = quadricError(q, ...p);
      if (error < cost) {
        cost = error;
        chosen = p;
      }
    }
    return { cost: Math.max(cost, 0), p: chosen };
  }

  const queue = heap();
  const offer = (a, b) => {
    const { cost, p } = collapseOf(a, b);
    queue.push([cost, a, b, version[a], version[b], p]);
  };
  for (const key of edgeFaces.keys()) {
    const a = Math.floor(key / vertexCount);
    offer(a, key - a * vertexCount);
  }

  // no face around a or b may flip or shrink to nothing when they meet at p
  function keepsFaces(a, b, p) {
    for (const v of [a, b]) {
      for (const f of facesOf[v]) {
        const corners = Array.from(triangles.subarray(3 * f, 3 * f + 3));
        if (corners.includes(a) && corners.includes(b)) continue;
        const before = faceNormal(positions, ...corners);
        const points = corners.map(c =>
          c === v ? p : [0, 1, 2].map(axis => positions[3 * c + axis]),
        );
        const e1 = points[1].map((value, axis) => value - points[0][axis]);
        const e2 = points[2].map((value, axis) => value - points[0][axis]);
        const after = cross(e1, e2);
        const lengths = Math.hypot(...before) * Math.hypot(...after);
        if (!lengths) return false;
        const turn = (before[0] * after[0] + before[1] * after[1] + before[2] * after[2]) / lengths;
        if (turn < 0.3) return false;
      }
    }
    return true;
  }

  const removeFace = f => {
    faceAlive[f] = 0;
    faceCount--;
    for (let k = 0; k < 3; k++) {
      const c = triangles[3 * f + k];
      facesOf[c] = facesOf[c].filter(other => other !== f);
    }
  };
  const cornersKey = f =>
    Array.from(triangles.subarray(3 * f, 3 * f + 3))
      .sort((a, b) => a - b)
      .join();

  while (faceCount > most && queue.size) {
    const [, a, b, versionA, versionB, p] = queue.pop();
    if (gone[a] || gone[b] || version[a] !== versionA || version[b] !== versionB) continue;
    const shared = facesOf[a].filter(f => facesOf[b].includes(f));
    if (!shared.length || !keepsFaces(a, b, p)) continue;
    for (const f of shared) removeFace(f);
    const around = new Set(facesOf[a].map(cornersKey));
    for (const f of facesOf[b].slice()) {
      for (let k = 0; k < 3; k++) {
        if (triangles[3 * f + k] === b) triangles[3 * f + k] = a;
      }
      // a pinch lands a face on one a has, which goes; the edge left open is under a square wide
      if (around.has(cornersKey(f))) {
        triangles[3 * f + triangles.subarray(3 * f, 3 * f + 3).indexOf(a)] = b;
        removeFace(f);
        continue;
      }
      around.add(cornersKey(f));
      facesOf[a].push(f);
    }
    facesOf[b] = [];
    gone[b] = 1;
    positions.set(p, 3 * a);
    for (let k = 0; k < 10; k++) quadrics[10 * a + k] += quadrics[10 * b + k];
    version[a]++;
    for (const v of neighbors(a)) offer(a, v);
  }

  const remap = new Int32Array(vertexCount).fill(-1);
  const kept = [];
  const faces = [];
  for (let f = 0; f < faceAlive.length; f++) {
    if (!faceAlive[f]) continue;
    for (let k = 0; k < 3; k++) {
      const v = triangles[3 * f + k];
      if (remap[v] < 0) {
        remap[v] = kept.length / 3;
        kept.push(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]);
      }
      faces.push(remap[v]);
    }
  }
  return { positions: Float64Array.from(kept), triangles: Int32Array.from(faces) };
}

// normals split at creases; a face counts the same either way, as the lattice lights both sides
function withNormals(mesh, creaseDeg) {
  const creaseCos = Math.cos(creaseDeg * DEG);
  const { positions, triangles, groups, tones } = mesh;
  const faceCount = triangles.length / 3;
  const facesOf = Array.from({ length: positions.length / 3 }, () => []);
  const units = [];
  for (let f = 0; f < faceCount; f++) {
    const n = faceNormal(positions, ...triangles.subarray(3 * f, 3 * f + 3));
    units.push(n);
    for (let k = 0; k < 3; k++) facesOf[triangles[3 * f + k]].push(f);
  }
  const outPositions = [];
  const outNormals = [];
  const outGroups = [];
  const outTriangles = new Int32Array(triangles.length);
  facesOf.forEach((faces, v) => {
    const sets = [];
    for (const f of faces) {
      const n = units[f];
      const length = Math.hypot(...n);
      if (!length) continue;
      let home = null;
      let sign = 1;
      for (const set of sets) {
        const size = Math.hypot(...set.sum) || 1;
        const along = (n[0] * set.sum[0] + n[1] * set.sum[1] + n[2] * set.sum[2]) / (length * size);
        if (Math.abs(along) >= creaseCos) {
          home = set;
          sign = Math.sign(along);
          break;
        }
      }
      if (!home) {
        home = { sum: [0, 0, 0], faces: [] };
        sets.push(home);
      }
      for (let axis = 0; axis < 3; axis++) home.sum[axis] += sign * n[axis];
      home.faces.push(f);
    }
    for (const set of sets) {
      const index = outPositions.length / 3;
      const size = Math.hypot(...set.sum) || 1;
      outPositions.push(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]);
      // a normal's length is how light its corner's material is
      const tone = tones ? tones[v] : 1;
      outNormals.push(...set.sum.map(value => (tone * value) / size));
      if (groups) outGroups.push(groups[v]);
      for (const f of set.faces) {
        for (let k = 0; k < 3; k++) {
          if (triangles[3 * f + k] === v) outTriangles[3 * f + k] = index;
        }
      }
    }
  });
  // faces of no area draw nothing
  const kept = [];
  for (let f = 0; f < faceCount; f++) {
    if (Math.hypot(...units[f])) kept.push(...outTriangles.subarray(3 * f, 3 * f + 3));
  }
  return {
    ...mesh,
    groups: groups && Int32Array.from(outGroups),
    positions: Float64Array.from(outPositions),
    normals: Float64Array.from(outNormals),
    triangles: Int32Array.from(kept),
  };
}

// one closed skin out meters outside loose triangles where the outside reaches, so nothing within
function skinOf({ positions, triangles }, out, step) {
  const reach = out + 2 * step;
  const span = Math.ceil(reach / step);
  const { low, high } = boxOf(positions);
  const from = low.map(value => value - (span + 1) * step);
  const counts = high.map((value, axis) => Math.ceil((value - from[axis]) / step) + span + 2);
  const [nx, ny, nz] = counts;

  // each sample's squared distance to the triangles, which are sampled every half step
  const near = new Float32Array(nx * ny * nz).fill(reach * reach);
  const stamp = (px, py, pz) => {
    const ci = Math.round((px - from[0]) / step);
    const cj = Math.round((py - from[1]) / step);
    const ck = Math.round((pz - from[2]) / step);
    for (let k = ck - span; k <= ck + span; k++) {
      const dz = from[2] + k * step - pz;
      for (let j = cj - span; j <= cj + span; j++) {
        const dy = from[1] + j * step - py;
        const row = (k * ny + j) * nx;
        for (let i = ci - span; i <= ci + span; i++) {
          const dx = from[0] + i * step - px;
          const squared = dx * dx + dy * dy + dz * dz;
          if (squared < near[row + i]) near[row + i] = squared;
        }
      }
    }
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => positions.subarray(3 * triangles[t + k]).subarray(0, 3));
    const longest = Math.max(
      Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]),
      Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]),
    );
    const n = Math.max(1, Math.ceil((2 * longest) / step));
    for (let i = 0; i <= n; i++) {
      for (let j = 0; i + j <= n; j++) {
        const u = i / n;
        const v = j / n;
        stamp(
          a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v,
          a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v,
          a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v,
        );
      }
    }
  }

  // the outside floods in from a corner, through samples farther than out from any triangle
  const outside = new Uint8Array(near.length);
  const strides = [1, nx, nx * ny];
  const reached = [0];
  outside[0] = 1;
  while (reached.length) {
    const index = reached.pop();
    const at = [index % nx, Math.floor(index / nx) % ny, Math.floor(index / (nx * ny))];
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [-1, 1]) {
        if (at[axis] + sign < 0 || at[axis] + sign >= counts[axis]) continue;
        const next = index + sign * strides[axis];
        if (outside[next] || near[next] <= out * out) continue;
        outside[next] = 1;
        reached.push(next);
      }
    }
  }
  const values = Float64Array.from(near, (squared, index) => {
    const beyond = Math.sqrt(squared) - out;
    return outside[index] ? beyond : Math.min(beyond, -1e-6);
  });
  return surfaceOf(values, counts, from, step);
}

// a robot that plays recordings, tools/robot-moves.py's: as robotMesh makes it in its T-pose, put in the
// first frame, with its moves. Those are, for each frame, how far its hips have gone from the first and
// how each part is turned from there, in the part it hangs on
function movingRobot(robot) {
  const mesh = robotMesh(robot);
  const file = path.join(__dirname, robot.moves);
  const { fps, turn, at, lift, starts, keys } = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)));
  const { positions, groups, joints } = mesh;
  // the hips turn about the middle of the legs' joints
  const legs = joints.filter(({ on }, k) => k > 1 && on === 0);
  joints[0].pivot = [0, 1, 2].map(axis => (legs[0].pivot[axis] + legs[1].pivot[axis]) / 2);
  const feet = joints.map((_, k) => k).filter(k => [k, joints[k].on].every(p => joints[p].on > 1));

  const turned = (q, [x, y, z]) => {
    const [w, a, b, c] = q;
    const [tx, ty, tz] = [2 * (b * z - c * y), 2 * (c * x - a * z), 2 * (a * y - b * x)];
    return [
      x + w * tx + b * tz - c * ty,
      y + w * ty + c * tx - a * tz,
      z + w * tz + a * ty - b * tx,
    ];
  };
  const times = ([a, b, c, d], [e, f, g, h]) => [
    a * e - b * f - c * g - d * h,
    a * f + b * e + c * h - d * g,
    a * g - b * h + c * e + d * f,
    a * h + b * g - c * f + d * e,
  ];
  const back = ([w, x, y, z]) => [w, -x, -y, -z];
  const from = (a, b) => a.map((value, axis) => value - b[axis]);
  const plus = (a, b) => a.map((value, axis) => value + b[axis]);

  const vertex = v => Array.from(positions.subarray(3 * v, 3 * v + 3));
  const soles = Array.from(groups.keys()).filter(v => feet.includes(groups[v]));
  // where each part's joint is in a frame, the lower foot as high off the floor as it was
  const placesIn = frame => {
    const places = [];
    joints.forEach(({ on, pivot }, k) => {
      places.push(
        k
          ? plus(places[on], turned(turn[frame][on], from(pivot, joints[on].pivot)))
          : [...at[frame], 0],
      );
    });
    const heights = soles.map(v => {
      const k = groups[v];
      return places[k][2] + turned(turn[frame][k], from(vertex(v), joints[k].pivot))[2];
    });
    const up = lift[frame] - heights.reduce((low, height) => Math.min(low, height), Infinity);
    return places.map(([x, y, z]) => [x, y, z + up]);
  };
  const inFrame = (places, frame, v) => {
    const k = groups[v];
    return plus(places[k], turned(turn[frame][k], from(vertex(v), joints[k].pivot)));
  };

  const first = placesIn(0);
  // where it reaches in all its moves, a corner in 7 of a frame in 3. In a jump, and just before and
  // after, it may go past its box
  const jumps = frame => lift.slice(Math.max(0, frame - 8), frame + 9).some(up => up > 0.05);
  const room = [];
  const moves = turn.map((parts, frame) => {
    const places = placesIn(frame);
    if (frame % 3 === 0 && !jumps(frame)) {
      for (let v = frame % 7; v < groups.length; v += 7) room.push(...inFrame(places, frame, v));
    }
    const since = parts.map((q, k) => times(q, back(turn[0][k])));
    return {
      slide: from(places[0], first[0]),
      turns: since.map((q, k) => (k ? times(back(since[joints[k].on]), q) : q)),
    };
  });
  const placed = new Float64Array(positions.length);
  for (let v = 0; v < groups.length; v++) placed.set(inFrame(first, 0, v), 3 * v);
  return {
    ...mesh,
    positions: placed,
    joints: joints.map((joint, k) => ({ ...joint, pivot: first[k] })),
    moves: { fps, starts, keys, frames: moves },
    room: Float64Array.from(room),
  };
}

// MuJoCo's x forward, y left, z up turned to y up, the head toward +z turned deg toward +x
function yUp(mesh, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  const up = ([x, y, z]) => [y * c + x * s, z, x * c - y * s];
  const all = points => {
    const out = new Float64Array(points.length);
    for (let v = 0; v < out.length; v += 3) out.set(up(points.subarray(v, v + 3)), v);
    return out;
  };
  const joints = mesh.joints.map(({ on, pivot, axis }) => ({
    on,
    pivot: up(pivot),
    axis: up(axis),
  }));
  if (!mesh.moves) return { ...mesh, positions: all(mesh.positions), joints };
  const frames = mesh.moves.frames.map(({ slide, turns }) => ({
    slide: up(slide),
    turns: turns.map(([w, ...axis]) => [w, ...up(axis)]),
  }));
  const moves = { ...mesh.moves, frames };
  return { ...mesh, positions: all(mesh.positions), room: all(mesh.room), joints, moves };
}

// how light a skin is at each corner: as the face whose corner or middle stands nearest under it
function tonesOf(skin, { positions, triangles }, faceTones) {
  const points = [];
  const pointTones = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [0, 1, 2].map(k => positions.subarray(3 * triangles[t + k]).subarray(0, 3));
    const middle = [0, 1, 2].map(
      axis => (corners[0][axis] + corners[1][axis] + corners[2][axis]) / 3,
    );
    for (const point of [...corners, middle]) {
      points.push(point[0], point[1], point[2]);
      pointTones.push(faceTones[t / 3]);
    }
  }
  return Float64Array.from({ length: skin.length / 3 }, (_, v) => {
    let nearest = Infinity;
    let tone = 1;
    for (let i = 0; i < pointTones.length; i++) {
      const dx = points[3 * i] - skin[3 * v];
      const dy = points[3 * i + 1] - skin[3 * v + 1];
      const dz = points[3 * i + 2] - skin[3 * v + 2];
      const squared = dx * dx + dy * dy + dz * dz;
      if (squared < nearest) {
        nearest = squared;
        tone = pointTones[i];
      }
    }
    return tone;
  });
}

// turns points about an axis through a pivot, by an angle in radians
function turnedAbout(points, pivot, axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const out = Float64Array.from(points);
  for (let i = 0; i < out.length; i += 3) {
    const p = [0, 1, 2].map(k => points[i + k] - pivot[k]);
    const along = (p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]) * (1 - c);
    const across = cross(axis, p);
    for (let k = 0; k < 3; k++) out[i + k] = pivot[k] + c * p[k] + s * across[k] + along * axis[k];
  }
  return out;
}

// a robot from its own meshes, each moving part in a skin of its own, leaning as leans says; or the
// parts that only names, and what of them stands above a height in meters
function robotMesh({ file, leans = [], only, above = -Infinity, skinOut, step, most }) {
  const source = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, file))));
  const all = Float64Array.from(source.v, value => value / 10000);
  const { parts } = source;
  const shown = only || parts.map((_, k) => k);
  // how far a part turns past the one it hangs on
  const past = k => (leans[k] === undefined ? 0 : leans[k] - parts[k].lean);
  const turns = parts.map(({ on }, k) =>
    leans[k] === undefined ? 0 : past(k) - (k ? past(on) : 0),
  );
  const cornersOf = face => source.f.slice(3 * face, 3 * face + 3);
  const positions = [];
  const triangles = [];
  const groups = [];
  const tones = [];
  const joints = [];
  shown.forEach((part, k) => {
    const faces = source.p.flatMap((owner, face) =>
      owner === part && cornersOf(face).every(v => all[3 * v + 2] > above) ? [face] : [],
    );
    const loose = compact({
      positions: all,
      triangles: Int32Array.from(faces.flatMap(cornersOf)),
    });
    const mesh = decimate(skinOf(loose, skinOut, step), most[k]);
    const made = tonesOf(
      mesh.positions,
      loose,
      faces.map(face => source.t[face] / 100),
    );
    // the part's own turn, then those of all it hangs on
    let placed = mesh.positions;
    let { pivot } = parts[part];
    for (let at = part; ; at = parts[at].on) {
      placed = turnedAbout(placed, parts[at].pivot, parts[at].axis, turns[at]);
      if (at !== part) pivot = turnedAbout(pivot, parts[at].pivot, parts[at].axis, turns[at]);
      if (parts[at].on === at) break;
    }
    const on = shown.indexOf(parts[part].on);
    joints.push({ on: on < 0 ? k : on, pivot: Array.from(pivot), axis: parts[part].axis });
    const first = positions.length / 3;
    for (const value of placed) positions.push(value);
    for (const index of mesh.triangles) triangles.push(first + index);
    for (const tone of made) {
      tones.push(tone);
      groups.push(k);
    }
  });
  return {
    positions: Float64Array.from(positions),
    triangles: Int32Array.from(triangles),
    groups: Int32Array.from(groups),
    tones: Float64Array.from(tones),
    joints,
  };
}

// a mesh with only the corners its triangles use
function compact({ positions, triangles }) {
  const place = new Map();
  const kept = [];
  const used = triangles.map(v => {
    if (!place.has(v)) {
      place.set(v, kept.length / 3);
      kept.push(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]);
    }
    return place.get(v);
  });
  return { positions: Float64Array.from(kept), triangles: used };
}

// an object's parts, each made on a grid of its own, as one mesh
function joined(parts) {
  const spare = parts.reduce((sum, { most }, k) => sum + (k ? most || MOST_PART_TRIANGLES : 0), 0);
  const positions = [];
  const triangles = [];
  const groups = [];
  parts.forEach(({ field, most }, k) => {
    const limit = most || (k ? MOST_PART_TRIANGLES : MOST_FIELD_TRIANGLES - spare);
    const made = decimate(polygonize(field), limit);
    const first = positions.length / 3;
    for (const value of made.positions) positions.push(value);
    for (const index of made.triangles) triangles.push(first + index);
    for (let v = 0; v < made.positions.length; v += 3) groups.push(k);
  });
  return {
    positions: Float64Array.from(positions),
    triangles: Int32Array.from(triangles),
    groups: Int32Array.from(groups),
    joints: parts.map(({ joint }) => joint),
  };
}

// a box of unit size, a flat normal on each face
function unitBox() {
  const positions = [];
  const normals = [];
  const triangles = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      const first = positions.length / 3;
      const u = (axis + 1) % 3;
      const w = (axis + 2) % 3;
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const corner = [0, 0, 0];
        corner[axis] = sign / 2;
        corner[u] = a / 2;
        corner[w] = b / 2;
        const normal = [0, 0, 0];
        normal[axis] = sign;
        positions.push(...corner);
        normals.push(...normal);
      }
      if (sign > 0) triangles.push(first, first + 1, first + 2, first, first + 2, first + 3);
      else triangles.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
  }
  return {
    positions: Float64Array.from(positions),
    normals: Float64Array.from(normals),
    triangles: Int32Array.from(triangles),
  };
}

// the lens distances a w x h box's width and its height need at the yaws, added, the solid shifted
function sidesOf(positions, pitchDeg, [w, h], yaws, shift) {
  const reach = FILL * Math.tan((FOV_DEG / 2) * DEG);
  const cp = Math.cos(pitchDeg * DEG);
  const sp = Math.sin(pitchDeg * DEG);
  let across = 0;
  let up = 0;
  for (const yaw of yaws) {
    const cy = Math.cos(yaw * DEG);
    const sy = Math.sin(yaw * DEG);
    for (let i = 0; i < positions.length; i += 3) {
      const px = positions[i] + shift[0];
      const py = positions[i + 1] + shift[1];
      const pz = positions[i + 2] + shift[2];
      const x = cy * px + sy * pz;
      const y = sp * sy * px + cp * py - sp * cy * pz;
      const z = -cp * sy * px + sp * py + cp * cy * pz;
      across = Math.max(across, z + (Math.abs(x) * h) / w / reach);
      up = Math.max(up, z + Math.abs(y) / reach);
    }
  }
  return across + up;
}

// the points that stand furthest out, in directions all round
function outermost(points) {
  const found = new Set();
  const COUNT = 160;
  for (let k = 0; k < COUNT; k++) {
    const y = 1 - (2 * k + 1) / COUNT;
    const angle = k * Math.PI * (3 - Math.sqrt(5));
    const [x, z] = [Math.cos(angle), Math.sin(angle)].map(value => value * Math.sqrt(1 - y * y));
    let furthest = 0;
    let most = -Infinity;
    for (let i = 0; i < points.length; i += 3) {
      const out = points[i] * x + points[i + 1] * y + points[i + 2] * z;
      if (out > most) [most, furthest] = [out, i];
    }
    found.add(furthest);
  }
  return Float64Array.from([...found].flatMap(i => Array.from(points.subarray(i, i + 3))));
}

// its largest side 1, then moved axis by axis until its picture sits in the middle of its boxes
function fitted(mesh, pitchDeg, views) {
  // one that moves has to fit in all its moves
  const reach = mesh.room || mesh.positions;
  const { low, high } = boxOf(reach);
  const scale = 1 / Math.max(...high.map((value, axis) => value - low[axis]));
  const scaled = (value, i) => (value - (low[i % 3] + high[i % 3]) / 2) * scale;
  const positions = mesh.positions.map(scaled);
  const joints = (mesh.joints || []).map(joint => ({ ...joint, pivot: joint.pivot.map(scaled) }));
  if (!views) return { ...mesh, positions, joints };
  const room = mesh.room ? outermost(mesh.room.map(scaled)) : positions;
  const farness = shift =>
    views.boxes.reduce((sum, box) => sum + sidesOf(room, pitchDeg, box, views.yaws, shift), 0);
  let shift = [0, 0, 0];
  let least = farness(shift);
  for (let step = 0.08; step > 0.0005; step /= 2) {
    let closer = true;
    while (closer) {
      closer = false;
      for (let axis = 0; axis < views.axes; axis++) {
        for (const sign of [-1, 1]) {
          const trial = [...shift];
          trial[axis] += sign * step;
          const far = farness(trial);
          if (far < least - 1e-9) {
            least = far;
            shift = trial;
            closer = true;
          }
        }
      }
    }
  }
  const moved = (value, i) => value + shift[i % 3];
  const frames = mesh.moves && mesh.moves.frames;
  return {
    ...mesh,
    ...(frames && {
      room: room.map(moved),
      moves: {
        ...mesh.moves,
        frames: frames.map(frame => ({ ...frame, slide: frame.slide.map(value => value * scale) })),
      },
    }),
    positions: positions.map(moved),
    joints: joints.map(joint => ({ ...joint, pivot: joint.pivot.map(moved) })),
  };
}

// u32 count; then u8 name length, name, i8 pitch, u8 joints, u32 counts, u16 the frames of its moves
// and u8 how many a second, then for each joint u8 the
// one it hangs on, f32 its pivot and its axis; i16 xyz, i8 normals, u8 parts if there are joints,
// u16 indices
const JOINT_BYTES = 25;
// a mesh's moves come after its joints: u8 how many, for each u16 the frame it starts at and the one
// that shows it best, then for each frame i16 the hips' slide and each part's turn, w x y z. A mesh
// with the same moves as the one before it has SAME for its count of frames
const SAME = 65535;
const SLIDE_STEPS = 16384;
const TURN_STEPS = 32000;
const movesBytes = ({ starts, frames }, joints) =>
  1 + 4 * starts.length + frames.length * 2 * (3 + 4 * joints.length);
function write(meshes) {
  const names = Object.keys(meshes);
  const sameMoves = name => {
    const before = names
      .slice(0, names.indexOf(name))
      .reverse()
      .find(other => meshes[other].moves);
    return (
      Boolean(before) && meshes[before].moves.frames.length === meshes[name].moves.frames.length
    );
  };
  let bytes = 4;
  for (const name of names) {
    const { positions, triangles, joints } = meshes[name];
    bytes += 3 + Buffer.byteLength(name) + 11 + positions.length * 3 + triangles.length * 2;
    if (joints.length) bytes += JOINT_BYTES * joints.length + positions.length / 3;
    if (meshes[name].moves && !sameMoves(name)) bytes += movesBytes(meshes[name].moves, joints);
  }
  const out = Buffer.alloc(bytes);
  let at = out.writeUInt32LE(names.length, 0);
  for (const name of names) {
    const { positions, normals, triangles, pitchDeg, joints, groups, moves } = meshes[name];
    at = out.writeUInt8(Buffer.byteLength(name), at);
    at += out.write(name, at);
    at = out.writeInt8(pitchDeg, at);
    at = out.writeUInt8(joints.length, at);
    at = out.writeUInt32LE(positions.length / 3, at);
    at = out.writeUInt32LE(triangles.length, at);
    at = out.writeUInt16LE(!moves ? 0 : sameMoves(name) ? SAME : moves.frames.length, at);
    at = out.writeUInt8(moves ? moves.fps : 0, at);
    for (const { on, pivot, axis } of joints) {
      at = out.writeUInt8(on, at);
      for (const value of [...pivot, ...axis]) at = out.writeFloatLE(value, at);
    }
    const own = moves && !sameMoves(name);
    if (own) {
      at = out.writeUInt8(moves.starts.length, at);
      moves.starts.forEach((start, k) => {
        at = out.writeUInt16LE(start, at);
        at = out.writeUInt16LE(moves.keys[k], at);
      });
    }
    for (const { slide, turns } of own ? moves.frames : []) {
      for (const value of slide) at = out.writeInt16LE(Math.round(value * SLIDE_STEPS), at);
      for (const value of turns.flat()) at = out.writeInt16LE(Math.round(value * TURN_STEPS), at);
    }
    for (const value of positions) at = out.writeInt16LE(Math.round(value * 32767), at);
    for (const value of normals) at = out.writeInt8(Math.round(value * 127), at);
    if (joints.length) for (const part of groups) at = out.writeUInt8(part, at);
    for (const index of triangles) at = out.writeUInt16LE(index, at);
  }
  fs.writeFileSync(OUT, out);
  return bytes;
}

// the robots' second light, soft and from the right, for the sides that js/lattice.js's own light
// from the upper left leaves dark. It is baked into how light a corner is, which js/motion.js then
// multiplies by ROBOT_LIGHT, as a normal can only be shorter than 1
const KEY_LIGHT = [-0.552, 0.703, 0.452];
const FILL_LIGHT = [0.86, 0.13, 0.49];
const FILL_SHARE = 0.2;
function filled(mesh) {
  const normals = Float64Array.from(mesh.normals);
  const facing = (n, light) => Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
  for (let i = 0; i < normals.length; i += 3) {
    const tone = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (!tone) continue;
    const n = [0, 1, 2].map(k => normals[i + k] / tone);
    const key = 0.16 + 0.66 * facing(n, KEY_LIGHT);
    const share = Math.min(
      1,
      (tone * (1 + (FILL_SHARE * facing(n, FILL_LIGHT)) / key)) / ROBOT_LIGHT,
    );
    for (let k = 0; k < 3; k++) normals[i + k] = n[k] * share;
  }
  return { ...mesh, normals };
}

// a robot with moves, lit by its own light. The corners of the room it needs come with it, part of no
// triangle, for the lens to leave space for
function roomy(mesh, light) {
  const corners = mesh.room.length / 3;
  return {
    ...mesh,
    positions: Float64Array.from([...mesh.positions, ...mesh.room]),
    normals: Float64Array.from([
      ...mesh.normals.map(value => (value * light) / ROBOT_LIGHT),
      ...new Float64Array(3 * corners),
    ]),
    groups: Int32Array.from([...mesh.groups, ...new Int32Array(corners)]),
  };
}

// fitted, with its normals and the pitch its lens looks down from
function finished(mesh, pitchDeg, views) {
  return { ...withNormals(fitted(mesh, pitchDeg, views), CREASE_DEG), pitchDeg };
}

// one object, by its name in the file
function build(name) {
  if (ROBOTS[name]) {
    const { headDeg, pitchDeg, moves, light } = ROBOTS[name];
    const views = name === 'go2-stand' ? POOL_VIEWS : SAVE_VIEWS;
    const made = (moves ? movingRobot : robotMesh)(ROBOTS[name]);
    const mesh = finished(yUp(made, headDeg), pitchDeg, views);
    return moves ? roomy(mesh, light) : filled(mesh);
  }
  if (FIELDS[name]) {
    const { field, parts, pitchDeg } = FIELDS[name];
    return finished(
      parts ? joined(parts) : decimate(polygonize(field), MOST_FIELD_TRIANGLES),
      pitchDeg,
      name === 'peak' || name === 'page' ? null : SAVE_VIEWS,
    );
  }
  if (MESHES[name]) {
    const { mesh, pitchDeg, centered, axis } = MESHES[name];
    const made = mesh();
    if (axis) {
      made.joints = [{ on: 0, pivot: [0, 0, 0], axis }];
      made.groups = new Int32Array(made.positions.length / 3);
    }
    return { ...fitted(made, pitchDeg, centered ? null : SAVE_VIEWS), pitchDeg };
  }
  if (name === 'seal') {
    // the startup docks the seal by the middle of its box
    return finished(decimate(polygonize(SEAL.field), MOST_FIELD_TRIANGLES), SEAL.pitchDeg, null);
  }
  return { ...unitBox(), joints: [], pitchDeg: BOX_PITCH_DEG };
}

// the meshes the file holds now, as write() lays them out
function read() {
  const file = fs.readFileSync(OUT);
  const meshes = {};
  let last = null;
  let at = 4;
  for (let k = file.readUInt32LE(0); k > 0; k--) {
    const nameEnds = at + 1 + file.readUInt8(at);
    const name = file.toString('utf8', at + 1, nameEnds);
    const jointCount = file.readUInt8(nameEnds + 1);
    const vertices = file.readUInt32LE(nameEnds + 2);
    const corners = file.readUInt32LE(nameEnds + 6);
    const frameCount = file.readUInt16LE(nameEnds + 10);
    const fps = file.readUInt8(nameEnds + 12);
    at = nameEnds + 13;
    const values = (count, bytes, get) =>
      Array.from({ length: count }, (_, i) => get(at + bytes * i));
    const joints = values(jointCount, JOINT_BYTES, from => ({
      on: file.readUInt8(from),
      pivot: [0, 1, 2].map(axis => file.readFloatLE(from + 1 + 4 * axis)),
      axis: [3, 4, 5].map(axis => file.readFloatLE(from + 1 + 4 * axis)),
    }));
    at += JOINT_BYTES * jointCount;
    if (frameCount && frameCount !== SAME) {
      const marks = values(2 * file.readUInt8(at), 2, from => file.readUInt16LE(from + 1));
      at += 1 + 2 * marks.length;
      const perFrame = 3 + 4 * jointCount;
      const numbers = values(frameCount * perFrame, 2, from => file.readInt16LE(from));
      at += 2 * numbers.length;
      last = {
        fps,
        starts: marks.filter((_, k) => k % 2 === 0),
        keys: marks.filter((_, k) => k % 2),
        frames: Array.from({ length: frameCount }, (_, f) => {
          const own = numbers.slice(f * perFrame, (f + 1) * perFrame);
          const turns = joints.map((_, j) =>
            own.slice(3 + 4 * j, 7 + 4 * j).map(v => v / TURN_STEPS),
          );
          return { slide: own.slice(0, 3).map(value => value / SLIDE_STEPS), turns };
        }),
      };
    }
    const moves = frameCount ? last : null;
    const positions = values(3 * vertices, 2, from => file.readInt16LE(from) / 32767);
    at += 6 * vertices;
    const normals = values(3 * vertices, 1, from => file.readInt8(from) / 127);
    at += 3 * vertices;
    const groups = jointCount ? values(vertices, 1, from => file.readUInt8(from)) : null;
    if (jointCount) at += vertices;
    const triangles = values(corners, 2, from => file.readUInt16LE(from));
    at += 2 * corners;
    const pitchDeg = file.readInt8(nameEnds);
    meshes[name] = { positions, normals, triangles, groups, joints, pitchDeg, moves };
  }
  return meshes;
}

function built(name) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: name });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
}

async function main() {
  const names = [
    ...Object.keys(ROBOTS),
    ...Object.keys(FIELDS),
    ...Object.keys(MESHES),
    'seal',
    'tower',
    'plinth',
  ];
  const asked = process.argv.slice(2);
  const unknown = asked.filter(name => !names.includes(name));
  if (unknown.length) throw new Error(`no object is called ${unknown.join(' or ')}`);
  const meshes = asked.length ? read() : {};
  const waiting = asked.length ? [...asked] : [...names];
  await Promise.all(
    Array.from({ length: Math.min(waiting.length, os.availableParallelism()) }, async () => {
      while (waiting.length) {
        const name = waiting.shift();
        meshes[name] = await built(name);
      }
    }),
  );
  const ordered = {};
  for (const name of names) if (meshes[name]) ordered[name] = meshes[name];
  const bytes = write(ordered);
  const triangles = Object.values(ordered).reduce(
    (sum, mesh) => sum + mesh.triangles.length / 3,
    0,
  );
  process.stdout.write(
    `${path.relative(process.cwd(), OUT)}: ${bytes} bytes, ${triangles} triangles\n`,
  );
}

if (isMainThread) main();
else parentPort.postMessage(build(workerData));
