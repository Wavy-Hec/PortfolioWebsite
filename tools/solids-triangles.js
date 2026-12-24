// The objects drawn triangle by triangle, with normals of their own: a box, a disc and mountains.
import { clamp, DEG, smoothstep, TAU } from '../js/math.js';
import { hash3 } from './solids-fields.js';
import { dot, faceNormal, rotate } from './solids-mesh.js';

// a box with sides of 1
export function unitBox() {
  const positions = [];
  const normals = [];
  const triangles = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      const first = positions.length;
      for (const [u, v] of [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ]) {
        const corner = [];
        corner[axis] = sign / 2;
        corner[(axis + 1) % 3] = u;
        corner[(axis + 2) % 3] = v;
        positions.push(corner);
        normals.push([0, 0, 0].with(axis, sign));
      }
      const [a, b, c, d] = [first, first + 1, first + 2, first + 3];
      if (sign > 0) triangles.push([a, b, c], [a, c, d]);
      else triangles.push([a, c, b], [a, d, c]);
    }
  }
  return { positions, normals, triangles };
}

// a disc shines by its normals: two wedges turned to the light, and two between them turned away
function shine(deg) {
  const wedge = (middle, half) => {
    const off = Math.abs(((deg - middle + 540) % 360) - 180);
    return clamp((half - off) / 5);
  };
  const mix = (a, b, share) => a.map((value, axis) => value * (1 - share) + b[axis] * share);
  const bright = Math.max(wedge(62, 17), wedge(242, 17));
  const dark = 0.8 * Math.max(wedge(152, 24), wedge(332, 24));
  return mix(mix([0, 0, 1], [-0.2, 0.62, 0.62], bright), [0.75, -0.45, 0.45], dark);
}

const DISC_SIDES = 72;
// how far the rim stands out to either side
const DISC_RIM = 0.014;
// from the hole out: a hub, a dark ring, the wide band a drive reads and the edge
const DISC_BANDS = [
  { radii: [0.085, 0.155], normalAt: () => [0, 0, 1] },
  { radii: [0.156, 0.2], normalAt: () => [0.9, -0.3, 0.3] },
  { radii: [0.201, 0.33, 0.465], normalAt: shine },
  { radii: [0.466, 0.5], normalAt: () => [0, 0, 1] },
];

// a compact disc: one sheet, which the site lights on both sides, and a rim to be seen by edge on
export function disc() {
  const positions = [];
  const normals = [];
  const triangles = [];
  const ring = (r, z, normalAt) =>
    Array.from({ length: DISC_SIDES }, (_, k) => {
      const deg = (360 * k) / DISC_SIDES;
      const normal = normalAt(deg);
      const size = Math.hypot(...normal);
      normals.push(normal.map(value => value / size));
      return positions.push([r * Math.cos(deg * DEG), r * Math.sin(deg * DEG), z]) - 1;
    });
  const join = (inner, outer) => {
    for (let k = 0; k < DISC_SIDES; k++) {
      const next = (k + 1) % DISC_SIDES;
      triangles.push([inner[k], outer[k], outer[next]], [inner[k], outer[next], inner[next]]);
    }
  };

  const rings = DISC_BANDS.flatMap(({ radii, normalAt }) => radii.map(r => ring(r, 0, normalAt)));
  for (let k = 1; k < rings.length; k++) join(rings[k - 1], rings[k]);
  const outward = deg => [Math.cos(deg * DEG), Math.sin(deg * DEG), 0];
  join(ring(0.5, DISC_RIM, outward), ring(0.5, -DISC_RIM, outward));
  return { positions, normals, triangles };
}

// the range at the foot of About, with the hills before it, out past both sides of the widest
// window. Each mountain is given by the x and z it stands at, its height and its width
const MOUNTAINS = [
  [0, -0.1, 1.3, 1.0],
  [-0.82, 0.08, 0.84, 0.72],
  [-1.62, -0.2, 1.04, 0.84],
  [-2.46, 0.06, 0.7, 0.72],
  [-3.3, -0.18, 0.88, 0.84],
  [-4.2, 0.04, 0.56, 0.74],
  [-5.05, -0.15, 0.7, 0.84],
  [-5.95, 0.05, 0.46, 0.76],
  [-6.8, -0.1, 0.56, 0.8],
  [0.78, 0.1, 0.76, 0.68],
  [1.5, -0.2, 0.96, 0.78],
  [2.32, 0.05, 0.6, 0.72],
  [3.12, -0.16, 0.76, 0.8],
  [4.02, 0.04, 0.48, 0.74],
  [4.88, -0.14, 0.62, 0.82],
  [5.8, 0.05, 0.42, 0.76],
  [6.7, -0.1, 0.5, 0.8],
  [-5.5, 0.62, 0.36, 0.86],
  [-3.75, 0.6, 0.42, 0.9],
  [-2.02, 0.64, 0.44, 0.84],
  [-0.4, 0.62, 0.48, 0.86],
  [1.16, 0.64, 0.42, 0.84],
  [2.8, 0.6, 0.4, 0.88],
  [4.5, 0.62, 0.36, 0.86],
];
const MOUNTAIN_SIDES = 14;
// the rings down a mountain, by their share of its height and of its width
const MOUNTAIN_RINGS = [
  [0.8, 0.13],
  [0.55, 0.36],
  [0.28, 0.66],
  [0, 1.04],
];
export const RANGE_PITCH_DEG = 7;

// a low sun from the left lights the snow, which lies above about SNOW_FROM on the faces turned to
// it. Below MIST_TO the range fades out
const LOW_SUN = [-0.77, 0.45, 0.45];
const SNOW_FROM = 0.42;
const MIST_TO = 0.42;

// the site's own light (js/art/lattice.js), and the way to the lens square to it
const LIGHT = [-0.55, 0.7, 0.45].map(value => value / Math.hypot(0.55, 0.7, 0.45));
const toLens = [0, 0, 1].map((value, axis) => value - LIGHT[2] * LIGHT[axis]);
const TO_LENS = toLens.map(value => value / Math.hypot(...toLens));

// the normal that the site's light gives a tone from 0.16 to 0.82, times length to darken it more
function normalFor(tone, length) {
  const lit = clamp((tone - 0.16) / 0.66);
  const unlit = Math.sqrt(1 - lit * lit);
  const [x, y, z] = LIGHT.map((value, axis) => length * (value * lit + TO_LENS[axis] * unlit));
  // the light goes with the lens, which looks down on the range
  return [x, ...rotate(y, z, -RANGE_PITCH_DEG)];
}

export function range() {
  const positions = [];
  const normals = [];
  const triangles = [];

  // chance, from 0 to 1, moves the snow line up or down
  function addFace(corners, chance) {
    const across = faceNormal(corners);
    // all faces look up
    const size = Math.hypot(...across) * Math.sign(across[1]);
    const normal = across.map(value => value / size);
    // the lens never sees the back of a mountain
    if (normal[2] + normal[1] * Math.tan(RANGE_PITCH_DEG * DEG) < 0) return;
    const lit = Math.max(0, dot(normal, LOW_SUN));
    const height = (corners[0][1] + corners[1][1] + corners[2][1]) / 3;
    const snow = lit > 0.6 && height > SNOW_FROM + 0.36 * (chance - 0.5);
    const tone = snow ? 0.82 : 0.2 + 0.42 * smoothstep(0.1, 0.7, lit);
    triangles.push(
      corners.map(corner => {
        normals.push(normalFor(tone, smoothstep(0, MIST_TO, corner[1])));
        return positions.push(corner) - 1;
      }),
    );
  }

  MOUNTAINS.forEach(([cx, cz, height, width], m) => {
    const rings = MOUNTAIN_RINGS.map(([up, out], ring) =>
      Array.from({ length: MOUNTAIN_SIDES }, (_, k) => {
        const angle = (TAU * (k + 0.6 * hash3(k, m, 1))) / MOUNTAIN_SIDES;
        // every other corner is a ridge that stands out over the gullies beside it
        const fold = up ? (k % 2 ? 0.78 : 1.18) : 1;
        const reach = width * out * fold * (0.86 + 0.28 * hash3(k, m, 2 + ring));
        const y = height * up * (0.86 + 0.28 * hash3(k, m, 6 + ring));
        return [cx + reach * Math.cos(angle), y, cz + 0.8 * reach * Math.sin(angle)];
      }),
    );
    for (let k = 0; k < MOUNTAIN_SIDES; k++) {
      const next = (k + 1) % MOUNTAIN_SIDES;
      addFace([[cx, height, cz], rings[0][k], rings[0][next]], hash3(k, m, 11));
      for (let ring = 1; ring < rings.length; ring++) {
        const [above, below] = [rings[ring - 1], rings[ring]];
        addFace([above[k], below[k], below[next]], hash3(k, m, 11 + ring));
        addFace([above[k], below[next], above[next]], hash3(k, m, 14 + ring));
      }
    }
  });
  return { positions, normals, triangles };
}
