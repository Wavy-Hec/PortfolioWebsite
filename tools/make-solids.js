// Builds media/solids.bin: the Go2 standing and mid-trot from go2-home.json.gz (MuJoCo Menagerie's
// unitree_go2 meshes posed in its home keyframe, vertices clustered at 4 mm), and the saves'
// objects, the seal and the startup's two boxes from distance fields.
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const GO2 = path.join(__dirname, 'go2-home.json.gz');
const OUT = path.join(__dirname, '..', 'media', 'solids.bin');
const DEG = Math.PI / 180;
// the lens looks down on every solid from this, which the file carries for each
const PITCH_DEG = 15;
// samples along each axis of the marching cubes grid
const GRID = 96;
// these keep the file under 400 KB
const MOST_GO2_TRIANGLES = 4500;
const MOST_FIELD_TRIANGLES = 1800;
// faces meeting past this angle keep their own normals; the Go2's rougher mesh needs a wider one
const CREASE_DEG = 55;
const GO2_CREASE_DEG = 70;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function sphere(x, y, z, r) {
  return Math.hypot(x, y, z) - r;
}

// half sizes bx, by, bz, edges rounded by r
function box(x, y, z, bx, by, bz, r) {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  const qz = Math.abs(z) - bz + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  return outside + Math.min(Math.max(qx, qy, qz), 0) - r;
}

function capsule(x, y, z, a, b, r) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const ez = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const t = clamp((px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez), 0, 1);
  return Math.hypot(px - ex * t, py - ey * t, pz - ez * t) - r;
}

// a capsule whose radius runs from ra at a to rb at b
function roundCone(x, y, z, a, b, ra, rb) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const ez = b[2] - a[2];
  const l2 = ex * ex + ey * ey + ez * ez;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const along = px * ex + py * ey + pz * ez;
  const past = along - l2;
  const qx = px * l2 - ex * along;
  const qy = py * l2 - ey * along;
  const qz = pz * l2 - ez * along;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = along * along * l2;
  const z2 = past * past * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(past) * a2 * z2 > k) return Math.sqrt(x2 + z2) / l2 - rb;
  if (Math.sign(along) * a2 * y2 < k) return Math.sqrt(x2 + y2) / l2 - ra;
  return (Math.sqrt((x2 * a2) / l2) + along * rr) / l2 - ra;
}

// radial over (a, c), axial along b: radius r, half length h, edges rounded by e
function cylinder(a, b, c, r, h, e) {
  const dx = Math.hypot(a, c) - r + e;
  const dy = Math.abs(b) - h + e;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - e;
}

// a ring around the y axis: radius r, tube t
function torus(x, y, z, r, t) {
  return Math.hypot(Math.hypot(x, z) - r, y) - t;
}

// a flat 2D distance d2 given thickness along z, half thickness h
function extrude(d2, z, h) {
  const dz = Math.abs(z) - h;
  return Math.min(Math.max(d2, dz), 0) + Math.hypot(Math.max(d2, 0), Math.max(dz, 0));
}

function roundRect(x, y, bx, by, r) {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

// signed distance to a polygon given as flat [x0, y0, x1, y1, ...]
function polygon(px, py, v) {
  const n = v.length / 2;
  let d = (px - v[0]) ** 2 + (py - v[1]) ** 2;
  let sign = 1;
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n;
    const vx = v[2 * i];
    const vy = v[2 * i + 1];
    const ex = v[2 * j] - vx;
    const ey = v[2 * j + 1] - vy;
    const wx = px - vx;
    const wy = py - vy;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    const above = py >= vy;
    const below = py < v[2 * j + 1];
    const left = ex * wy > ey * wx;
    if ((above && below && left) || (!above && !below && !left)) sign = -sign;
  }
  return sign * Math.sqrt(d);
}

// distance to a polyline given as flat [x0, y0, x1, y1, ...]
function polyline(px, py, v) {
  let d = Infinity;
  for (let i = 0; i + 3 < v.length; i += 2) {
    const ex = v[i + 2] - v[i];
    const ey = v[i + 3] - v[i + 1];
    const wx = px - v[i];
    const wy = py - v[i + 1];
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
  }
  return Math.sqrt(d);
}

function hash3(i, j, k) {
  let h = Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise3(x, y, z) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const smooth = t => t * t * (3 - 2 * t);
  const u = smooth(x - i);
  const v = smooth(y - j);
  const w = smooth(z - k);
  const mix = (a, b, t) => a + (b - a) * t;
  const layer = kk =>
    mix(
      mix(hash3(i, j, kk), hash3(i + 1, j, kk), u),
      mix(hash3(i, j + 1, kk), hash3(i + 1, j + 1, kk), u),
      v,
    );
  return mix(layer(k), layer(k + 1), w);
}

// a field turned about y by deg, carrying +z toward +x
function turned(field, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return (x, y, z) => field(x * c - z * s, y, x * s + z * c);
}

// a field tipped about x by deg, its top toward +z
function tipped(field, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return (x, y, z) => field(x, y * c + z * s, -y * s + z * c);
}

// the seal: index.html's #seal as a coin, the H and the L cut through
const SEAL = (() => {
  const curves = [
    [32.4, 2.2, 48.6, 1.3, 62.6, 14.6, 62, 31.4],
    [62, 31.4, 61.5, 47.9, 49.2, 61.4, 32.6, 62],
    [32.6, 62, 16, 62.6, 2.2, 49.4, 2, 32.8],
    [2, 32.8, 1.8, 16.6, 16, 3, 32.4, 2.2],
  ];
  const rim = [];
  for (const c of curves) {
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      const u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      rim.push(w[0] * c[0] + w[1] * c[2] + w[2] * c[4] + w[3] * c[6]);
      rim.push(w[0] * c[1] + w[1] * c[3] + w[2] * c[5] + w[3] * c[7]);
    }
  }
  // the symbol's 64 units across to about 2, y up
  const scaled = points => points.map((v, i) => (i % 2 ? 32 - v : v - 32) / 30);
  return {
    rim: scaled(rim),
    cuts: [
      [14.2, 14.4, 23, 14, 23.6, 50.2, 14.6, 50.6],
      [22, 29.2, 32.6, 28.8, 32.8, 36, 22.2, 36.4],
      [31.4, 14.2, 40.4, 13.8, 40.8, 42.6, 51.6, 42.2, 52, 49.6, 31.8, 50.6],
    ].map(scaled),
  };
})();

function seal(x, y, z) {
  // a flat face and a fully rounded rim, which takes the light at the upper left
  const ROUND = 0.14;
  const coin = extrude(polygon(x, y, SEAL.rim) + ROUND, z, 0) - ROUND;
  const letters = Math.min(...SEAL.cuts.map(cut => polygon(x, y, cut)));
  return Math.max(coin, -extrude(letters, z, 1));
}

// a quadrotor, tipped toward the eye so its four rotors show
const ARM = 0.56;
const BLADES = [0.5, 2.1].map(a => [Math.cos(a), Math.sin(a)]);
function drone(x, y, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const mx = ax - ARM;
  const mz = az - ARM;
  const [c, s] = x * z > 0 ? BLADES[0] : BLADES[1];
  return Math.min(
    box(x, y, z, 0.3, 0.09, 0.21, 0.07),
    box(x + 0.03, y - 0.11, z, 0.17, 0.05, 0.13, 0.04),
    capsule(ax, y, az, [0.1, 0.02, 0.08], [ARM, 0.05, ARM], 0.06),
    cylinder(mx, y - 0.08, mz, 0.085, 0.08, 0.02),
    torus(mx, y - 0.17, mz, 0.3, 0.04),
    box(c * mx + s * mz, y - 0.18, -s * mx + c * mz, 0.27, 0.018, 0.06, 0.012),
    sphere(x - 0.25, y + 0.11, z, 0.08),
    capsule(x, y, az, [-0.22, -0.22, 0.16], [0.2, -0.22, 0.16], 0.035),
    capsule(ax, y, az, [0.1, -0.06, 0.11], [0.13, -0.21, 0.16], 0.03),
  );
}

// a four-legged robot walking, its camera on the front of its head
const DOG_LEGS = [
  [0.3, 0.2, true],
  [0.3, -0.2, false],
  [-0.3, 0.2, false],
  [-0.3, -0.2, true],
].map(([hx, hz, swing]) => [
  [hx, 0, hz],
  swing ? [hx + 0.02, -0.24, hz] : [hx - 0.13, -0.22, hz],
  swing ? [hx + 0.17, -0.4, hz] : [hx - 0.02, -0.5, hz],
]);
function dog(x, y, z) {
  let d = Math.min(
    box(x, y - 0.08, z, 0.42, 0.11, 0.17, 0.08),
    box(x - 0.5, y - 0.2, z, 0.13, 0.11, 0.15, 0.05),
    cylinder(y - 0.2, x - 0.65, z, 0.09, 0.05, 0.015),
  );
  for (const [hip, knee, foot] of DOG_LEGS) {
    d = Math.min(
      d,
      sphere(x - hip[0], y - hip[1], z - hip[2], 0.08),
      roundCone(x, y, z, hip, knee, 0.075, 0.055),
      capsule(x, y, z, knee, foot, 0.048),
      sphere(x - foot[0], y - foot[1], z - foot[2], 0.055),
    );
  }
  return d;
}

// a car seen from above, as a traffic camera sees it, inside the corners of the box that tracks it
const CABIN = [-0.6, 0, 0.3, 0, 0.1, 0.27, -0.46, 0.27];
function car(x, y, z) {
  const body = Math.min(
    box(x, y + 0.12, z, 0.4, 0.13, 0.65, 0.1),
    extrude(polygon(z, y, CABIN) + 0.05, x, 0.33 - 0.05) - 0.05,
    cylinder(Math.abs(z) - 0.42, Math.abs(x) - 0.36, y + 0.24, 0.16, 0.07, 0.03),
  );
  // three arms at each corner of the box
  const cx = Math.abs(x) - 0.5;
  const cy = Math.abs(y + 0.065) - 0.41;
  const cz = Math.abs(z) - 0.72;
  const ARM_LENGTH = 0.22;
  const T = 0.045;
  const corners = Math.min(
    box(cx + ARM_LENGTH / 2, cy, cz, ARM_LENGTH / 2, T, T, 0.012),
    box(cx, cy + ARM_LENGTH / 2, cz, T, ARM_LENGTH / 2, T, 0.012),
    box(cx, cy, cz + ARM_LENGTH / 2, T, T, ARM_LENGTH / 2, 0.012),
  );
  return Math.min(body, corners);
}

// a humanoid robot walking on a treadmill, facing -x, toward its handrails
function humanoid(x, y, z) {
  const rails = Math.min(
    capsule(x, y, Math.abs(z), [-0.68, -0.74, 0.34], [-0.62, 0.04, 0.34], 0.045),
    capsule(x, y, Math.abs(z), [-0.62, 0.04, 0.34], [-0.12, 0.04, 0.34], 0.04),
    box(x + 0.64, y - 0.08, z, 0.1, 0.15, 0.36, 0.03),
  );
  return Math.min(
    box(x + 0.02, y - 0.66, z, 0.11, 0.12, 0.1, 0.06),
    capsule(x, y, z, [0, 0.46, 0], [0, 0.56, 0], 0.055),
    box(x, y - 0.3, z, 0.14, 0.2, 0.22, 0.09),
    box(x, y - 0.02, z, 0.11, 0.08, 0.16, 0.05),
    capsule(x, y, z, [0, 0.44, 0.29], [-0.13, 0.22, 0.3], 0.08),
    capsule(x, y, z, [-0.13, 0.22, 0.3], [-0.22, 0.04, 0.3], 0.07),
    capsule(x, y, z, [0, 0.44, -0.29], [0.12, 0.22, -0.3], 0.08),
    capsule(x, y, z, [0.12, 0.22, -0.3], [0.17, 0.02, -0.3], 0.07),
    capsule(x, y, z, [0, -0.06, 0.11], [0.12, -0.36, 0.11], 0.1),
    capsule(x, y, z, [0.12, -0.36, 0.11], [0.2, -0.62, 0.11], 0.085),
    box(x - 0.15, y + 0.68, z - 0.11, 0.12, 0.04, 0.07, 0.02),
    capsule(x, y, z, [0, -0.06, -0.11], [-0.14, -0.34, -0.11], 0.1),
    capsule(x, y, z, [-0.14, -0.34, -0.11], [-0.16, -0.62, -0.11], 0.085),
    box(x + 0.1, y + 0.68, z + 0.11, 0.12, 0.04, 0.07, 0.02),
    box(x, y + 0.81, z, 0.74, 0.14, 0.42, 0.05),
    rails,
  );
}

// a flight of stairs, the kind legged policies learn to climb
const STEPS = 5;
function stairs(x, y, z) {
  let d = Infinity;
  for (let k = 0; k < STEPS; k++) {
    const rise = (k + 1) / STEPS;
    const run = 1 - k / STEPS;
    d = Math.min(d, box(x, y - rise / 2, z - run / 2, 0.45, rise / 2, run / 2, 0.015));
  }
  return d;
}

// three cards fanned, each turned to take the light its own way, a diamond on the front one, a chip
const FAN = [
  [46, 0.35, 0.06],
  [0, 0, 0.14, true],
  [-32, -0.55, 0],
].map(([a, turn, depth, pip]) => ({
  c: Math.cos(a * DEG),
  s: Math.sin(a * DEG),
  ct: Math.cos(turn),
  st: Math.sin(turn),
  depth,
  pip,
}));
function cards(x, y, z) {
  let d = Infinity;
  for (const { c, s, ct, st, depth, pip } of FAN) {
    const tx = x * ct + (z - depth) * st;
    const tz = -x * st + (z - depth) * ct;
    const qx = c * tx + s * (y + 0.7);
    const qy = -s * tx + c * (y + 0.7);
    d = Math.min(d, extrude(roundRect(qx, qy - 0.7, 0.23, 0.36, 0.06), tz, 0.035));
    if (pip) {
      const facets = Math.abs(qx) / 0.13 + Math.abs(qy - 0.7) / 0.19 + Math.abs(tz - 0.035) / 0.07;
      d = Math.min(d, (facets - 1) * 0.05);
    }
  }
  return Math.min(d, cylinder(x - 0.42, z - 0.2, y + 0.52, 0.2, 0.06, 0.025));
}

// a knight on a square base, its head in profile
const KNIGHT = [
  0.26, 0, 0.3, 0.22, 0.28, 0.42, 0.22, 0.6, 0.14, 0.76, 0.12, 0.98, 0.02, 0.86, -0.04, 0.96, -0.1,
  0.84, -0.26, 0.76, -0.44, 0.62, -0.56, 0.48, -0.56, 0.38, -0.46, 0.34, -0.3, 0.38, -0.16, 0.32,
  -0.12, 0.2, -0.2, 0.08, -0.22, 0,
];
function knight(x, y, z) {
  const head = extrude(polygon(x, y, KNIGHT) + 0.04, z, 0.14 - 0.04) - 0.04;
  return Math.min(
    head,
    cylinder(x, y + 0.08, z, 0.3, 0.08, 0.03),
    box(x, y + 0.22, z, 0.44, 0.06, 0.44, 0.02),
  );
}

// a small planet with raised land, and a moon
function planet(x, y, z) {
  const n =
    noise3(x * 2.6 + 3.1, y * 2.6 + 1.7, z * 2.6 + 4.3) * 0.75 +
    noise3(x * 6 + 1, y * 6 + 2, z * 6 + 3) * 0.25;
  const land = n > 0.5 ? 0.07 * (n - 0.5) : 0;
  return Math.min(Math.hypot(x, y, z) - 0.7 - land, sphere(x - 0.82, y - 0.5, z + 0.12, 0.12));
}

// a small screen, a noisy wave on its left and the same wave clean on its right
const WAVE = (noisy, from) => {
  const points = [];
  const steps = noisy ? 10 : 32;
  for (let i = 0; i <= steps; i++) {
    const u = (0.5 * i) / steps;
    const jitter = noisy ? (i % 2 ? 1 : -1) * (0.08 + 0.06 * hash3(i, 7, 3)) : 0;
    points.push(from + u, 0.18 * Math.sin(9 * u) + jitter);
  }
  return points;
};
const NOISY = WAVE(true, -0.6);
const CLEAN = WAVE(false, 0.08);
function screen(x, y, z) {
  const frame = box(x, y, z, 0.72, 0.5, 0.12, 0.05);
  const glass = box(x, y, z - 0.12, 0.64, 0.42, 0.05, 0.01);
  const traces = Math.min(polyline(x, y, NOISY), polyline(x, y, CLEAN));
  return Math.min(
    Math.max(frame, -glass),
    Math.hypot(traces, Math.max(Math.abs(z - 0.09) - 0.02, 0)) - 0.085,
    box(x, y + 0.56, z + 0.03, 0.1, 0.07, 0.06, 0.03),
    box(x, y + 0.63, z + 0.03, 0.34, 0.03, 0.2, 0.02),
  );
}

// an autoencoder's layers: wide, narrowing to the code, wide again
const LAYERS = [0.62, 0.42, 0.22, 0.42, 0.62];
function hourglass(x, y, z) {
  let d = Infinity;
  LAYERS.forEach((half, k) => {
    d = Math.min(d, box(x, y - 0.66 + 0.33 * k, z, half, 0.06, half, 0.03));
  });
  return d;
}

// a crossbuck beside a pair of rails on their ties
const BUCK = [38, -38].map(a => [Math.cos(a * DEG), Math.sin(a * DEG)]);
function crossing(x, y, z) {
  const signs = BUCK.map(([c, s], k) => {
    const bx = x - 0.36;
    const by = y - 0.25;
    return box(c * bx + s * by, -s * bx + c * by, z + 0.3 - 0.06 * k, 0.66, 0.17, 0.035, 0.015);
  });
  const tx = x - 0.32 * clamp(Math.round(x / 0.32), -2, 2);
  return Math.min(
    ...signs,
    box(x - 0.36, y + 0.2, z + 0.38, 0.065, 0.62, 0.065, 0.015),
    box(x, y + 0.76, Math.abs(z) - 0.22, 0.8, 0.05, 0.045, 0.012),
    box(tx, y + 0.85, z, 0.1, 0.04, 0.46, 0.012),
  );
}

// a capsule and a scored tablet
const PILL_AXIS = (() => {
  const v = [Math.cos(30 * DEG), Math.sin(30 * DEG), 0.3];
  const length = Math.hypot(...v);
  return v.map(a => a / length);
})();
function pills(x, y, z) {
  const t = clamp(x * PILL_AXIS[0] + y * PILL_AXIS[1] + z * PILL_AXIS[2], -0.4, 0.4);
  const capsuleBody =
    Math.hypot(x - PILL_AXIS[0] * t, y - PILL_AXIS[1] * t, z - PILL_AXIS[2] * t) - 0.25;
  const tx = x - 0.42;
  const ty = y + 0.5;
  const tz = z - 0.32;
  const tablet = Math.max(
    cylinder(tx, ty, tz, 0.25, 0.065, 0.032),
    -box(tx, ty - 0.065, tz, 0.3, 0.024, 0.016, 0),
  );
  return Math.min(capsuleBody, tablet);
}

// each turned to show its designed side to an orbit lens at yaw 0
const FIELDS = {
  drone: turned(tipped(drone, 50), 30),
  vlm: turned(dog, -135),
  flowcount: turned(tipped(car, 30), -15),
  g1: humanoid,
  isaaclab: turned(stairs, -30),
  poker: turned(cards, -30),
  chess: turned(knight, -30),
  planet: turned(planet, 18),
  denoise: turned(screen, 30),
  compression: turned(hourglass, 25),
  railway: crossing,
  chemo: turned(pills, 24),
  seal,
};

// the box around where a field is below 0, from a coarse grid
function boundsOf(field) {
  const REACH = 2;
  const STEPS = 40;
  const step = (2 * REACH) / STEPS;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k <= STEPS; k++) {
    for (let j = 0; j <= STEPS; j++) {
      for (let i = 0; i <= STEPS; i++) {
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

// marching cubes, each cell's triangles found from the segments its six faces cut
function polygonize(field) {
  const { low, high } = boundsOf(field);
  const step = Math.max(...high.map((h, axis) => h - low[axis])) / (GRID - 1);
  const [nx, ny, nz] = high.map((h, axis) => Math.min(GRID, Math.ceil((h - low[axis]) / step) + 1));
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
  const positions = [];
  const triangles = [];
  // a vertex for each grid edge the surface crosses, keyed by the edge's lower point and axis
  const onEdge = new Map();
  const cornerOffsets = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];

  function vertexOn(a, b) {
    const [from, to] = a < b ? [a, b] : [b, a];
    const axis = to - from === 1 ? 0 : to - from === nx ? 1 : 2;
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
          for (let n = 1; n + 1 < loop.length; n++) triangles.push(loop[0], loop[n], loop[n + 1]);
        }
      }
    }
  }
  const mesh = { positions: Float64Array.from(positions), triangles: Int32Array.from(triangles) };
  faceOutward(mesh, field, step);
  return mesh;
}

function gradient(field, p, h) {
  const g = [0, 1, 2].map(axis => {
    const a = [...p];
    const b = [...p];
    a[axis] += h;
    b[axis] -= h;
    return field(...a) - field(...b);
  });
  const length = Math.hypot(...g) || 1;
  return g.map(value => value / length);
}

function faceNormal(positions, a, b, c) {
  const e1 = [0, 1, 2].map(axis => positions[3 * b + axis] - positions[3 * a + axis]);
  const e2 = [0, 1, 2].map(axis => positions[3 * c + axis] - positions[3 * a + axis]);
  return [
    e1[1] * e2[2] - e1[2] * e2[1],
    e1[2] * e2[0] - e1[0] * e2[2],
    e1[0] * e2[1] - e1[1] * e2[0],
  ];
}

// winds every triangle so it faces the way the field grows
function faceOutward(mesh, field, step) {
  const { positions, triangles } = mesh;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = triangles.subarray(t, t + 3);
    const n = faceNormal(positions, a, b, c);
    const center = [0, 1, 2].map(
      axis => (positions[3 * a + axis] + positions[3 * b + axis] + positions[3 * c + axis]) / 3,
    );
    const g = gradient(field, center, step / 4);
    if (n[0] * g[0] + n[1] * g[1] + n[2] * g[2] < 0) {
      triangles[t + 1] = c;
      triangles[t + 2] = b;
    }
  }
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
      const across = [
        along[1] * n[2] - along[2] * n[1],
        along[2] * n[0] - along[0] * n[2],
        along[0] * n[1] - along[1] * n[0],
      ];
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
        const after = [
          e1[1] * e2[2] - e1[2] * e2[1],
          e1[2] * e2[0] - e1[0] * e2[2],
          e1[0] * e2[1] - e1[1] * e2[0],
        ];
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
      .sort()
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
      // where the mesh was not a clean surface, a face can land on one a already has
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
  const out = { positions: Float64Array.from(kept), triangles: Int32Array.from(faces) };
  if (mesh.groups) {
    out.groups = new Int32Array(kept.length / 3);
    remap.forEach((to, from) => {
      if (to >= 0) out.groups[to] = mesh.groups[from];
    });
  }
  return out;
}

// normals split at creases; a face counts the same either way, as the lattice lights both sides
function withNormals(mesh, creaseDeg) {
  const creaseCos = Math.cos(creaseDeg * DEG);
  const { positions, triangles } = mesh;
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
      outNormals.push(...set.sum.map(value => value / size));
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
    positions: Float64Array.from(outPositions),
    normals: Float64Array.from(outNormals),
    triangles: Int32Array.from(kept),
  };
}

// the legs' joints from go2.xml, in meters; the hips stand 0.287 m above go2.json's floor
const HIP_FORWARD = 0.1934;
const HIP_OUT = 0.142;
const HIP_UP = 0.287;
const LINK = 0.213;
const HOME = { thigh: 0.9, calf: -1.8 };
const LEGS = [
  { name: 'FL', fore: 1, side: 1 },
  { name: 'FR', fore: 1, side: -1 },
  { name: 'RL', fore: -1, side: 1 },
  { name: 'RR', fore: -1, side: -1 },
];
// mid-trot: one diagonal pair planted and pushing back, the other swinging forward, feet lifted
const TROT = {
  FL: { thigh: 0.94, calf: -2.4 },
  RR: { thigh: 0.94, calf: -2.4 },
  FR: { thigh: 1.0, calf: -1.78 },
  RL: { thigh: 1.0, calf: -1.78 },
};
// the thigh links and the calves hang outboard of the hip motors
const LEG_OUT = 0.118;
const KNEE_REACH = 0.03;
// go2.json's materials are white, metal, gray and black
const METAL = 1;

// a point turned about the y axis through center by angle, as MuJoCo turns a positive angle
function aboutY(p, center, angle) {
  const x = p[0] - center[0];
  const z = p[2] - center[2];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [center[0] + x * c + z * s, p[1], center[2] - x * s + z * c];
}

function legJoints(leg, pose) {
  const hip = [leg.fore * HIP_FORWARD, leg.side * HIP_OUT, HIP_UP];
  const knee = aboutY([hip[0], hip[1], hip[2] - LINK], hip, pose.thigh);
  const foot = aboutY(
    aboutY([hip[0], hip[1], hip[2] - 2 * LINK], hip, pose.thigh),
    knee,
    pose.calf,
  );
  return { hip, knee, foot };
}

function toSegment(px, pz, a, b) {
  const ex = b[0] - a[0];
  const ez = b[2] - a[2];
  const t = clamp(((px - a[0]) * ex + (pz - a[2]) * ez) / (ex * ex + ez * ez), 0, 1);
  return Math.hypot(px - a[0] - ex * t, pz - a[2] - ez * t);
}

// each face's part: 0 the body, then a thigh and a calf for each leg, the knee decided by material
function partsOf(positions, triangles, materials) {
  const parts = new Int32Array(triangles.length / 3);
  for (let f = 0; f < parts.length; f++) {
    const c = [0, 1, 2].map(
      axis =>
        (positions[3 * triangles[3 * f] + axis] +
          positions[3 * triangles[3 * f + 1] + axis] +
          positions[3 * triangles[3 * f + 2] + axis]) /
        3,
    );
    LEGS.forEach((leg, k) => {
      if (c[0] * leg.fore <= 0 || c[1] * leg.side < LEG_OUT) return;
      const { hip, knee, foot } = legJoints(leg, HOME);
      const toThigh = toSegment(c[0], c[2], hip, knee);
      const toCalf = toSegment(c[0], c[2], knee, foot);
      const nearKnee = Math.hypot(c[0] - knee[0], c[2] - knee[2]) < KNEE_REACH;
      const calf = nearKnee ? materials[f] !== METAL : toCalf < toThigh;
      parts[f] = 1 + 2 * k + (calf ? 1 : 0);
    });
  }
  return parts;
}

// a copy of every vertex for each part its faces belong to, so the parts can move apart
function splitByPart(positions, triangles, parts) {
  const copies = new Map();
  const split = [];
  const groups = [];
  const faces = new Int32Array(triangles.length);
  for (let f = 0; f < parts.length; f++) {
    for (let k = 0; k < 3; k++) {
      const v = triangles[3 * f + k];
      const key = v * 16 + parts[f];
      let copy = copies.get(key);
      if (copy === undefined) {
        copy = split.length / 3;
        split.push(positions[3 * v], positions[3 * v + 1], positions[3 * v + 2]);
        groups.push(parts[f]);
        copies.set(key, copy);
      }
      faces[3 * f + k] = copy;
    }
  }
  return { positions: Float64Array.from(split), triangles: faces, groups: Int32Array.from(groups) };
}

// a thigh turns about its hip; a calf about its hip, then its knee
function posed(mesh, pose) {
  const positions = Float64Array.from(mesh.positions);
  for (let v = 0; v < mesh.groups.length; v++) {
    const part = mesh.groups[v];
    if (!part) continue;
    const leg = LEGS[(part - 1) >> 1];
    const to = pose[leg.name];
    const home = legJoints(leg, HOME);
    let p = Array.from(positions.subarray(3 * v, 3 * v + 3));
    p = aboutY(p, home.hip, to.thigh - HOME.thigh);
    if (!((part - 1) & 1)) {
      positions.set(p, 3 * v);
      continue;
    }
    const knee = aboutY(home.knee, home.hip, to.thigh - HOME.thigh);
    positions.set(aboutY(p, knee, to.calf - HOME.calf), 3 * v);
  }
  return { ...mesh, positions };
}

// MuJoCo's x forward, y left, z up turned to y up, the head toward +z turned deg toward +x
function yUp(mesh, deg) {
  const positions = new Float64Array(mesh.positions.length);
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  for (let v = 0; v < positions.length; v += 3) {
    const [x, y, z] = mesh.positions.subarray(v, v + 3);
    positions.set([y * c + x * s, z, -y * s + x * c], v);
  }
  return { ...mesh, positions };
}

// in the Go2 file, v: x forward, y left, z up in tenths of a millimeter; f: triangles; m: materials
function go2Meshes() {
  const { v, f, m } = JSON.parse(zlib.gunzipSync(fs.readFileSync(GO2)));
  const positions = Float64Array.from(v, value => value / 10000);
  const triangles = Int32Array.from(f);
  const parts = partsOf(positions, triangles, m);
  const thin = decimate(splitByPart(positions, triangles, parts), MOST_GO2_TRIANGLES);
  // the head 24 and 20 degrees left of the lens at yaw 0
  return { stand: yUp(thin, -24), trot: yUp(posed(thin, TROT), -20) };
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

// centered on the origin, its largest side 1
function fitted(mesh) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  mesh.positions.forEach((value, i) => {
    low[i % 3] = Math.min(low[i % 3], value);
    high[i % 3] = Math.max(high[i % 3], value);
  });
  const scale = 1 / Math.max(...high.map((value, axis) => value - low[axis]));
  const positions = mesh.positions.map(
    (value, i) => (value - (low[i % 3] + high[i % 3]) / 2) * scale,
  );
  return { ...mesh, positions };
}

// u32 count, then each mesh's name, i8 pitch, u32 vertex and index counts, i16 xyz, i8 normals and
// u16 indices
function write(meshes) {
  const names = Object.keys(meshes);
  let bytes = 4;
  for (const name of names) {
    const { positions, triangles } = meshes[name];
    bytes += 2 + Buffer.byteLength(name) + 8 + positions.length * 3 + triangles.length * 2;
  }
  const out = Buffer.alloc(bytes);
  let at = out.writeUInt32LE(names.length, 0);
  for (const name of names) {
    const { positions, normals, triangles } = meshes[name];
    at = out.writeUInt8(Buffer.byteLength(name), at);
    at += out.write(name, at);
    at = out.writeInt8(PITCH_DEG, at);
    at = out.writeUInt32LE(positions.length / 3, at);
    at = out.writeUInt32LE(triangles.length, at);
    for (const value of positions) at = out.writeInt16LE(Math.round(value * 32767), at);
    for (const value of normals) at = out.writeInt8(Math.round(value * 127), at);
    for (const index of triangles) at = out.writeUInt16LE(index, at);
  }
  fs.writeFileSync(OUT, out);
  return bytes;
}

function main() {
  const go2 = go2Meshes();
  const meshes = { 'go2-stand': go2.stand, go2: go2.trot };
  for (const [name, field] of Object.entries(FIELDS)) {
    meshes[name] = withNormals(
      fitted(decimate(polygonize(field), MOST_FIELD_TRIANGLES)),
      CREASE_DEG,
    );
  }
  meshes['go2-stand'] = withNormals(fitted(meshes['go2-stand']), GO2_CREASE_DEG);
  meshes.go2 = withNormals(fitted(meshes.go2), GO2_CREASE_DEG);
  meshes.tower = unitBox();
  meshes.plinth = unitBox();
  const bytes = write(meshes);
  const triangles = Object.values(meshes).reduce((sum, mesh) => sum + mesh.triangles.length / 3, 0);
  process.stdout.write(
    `${path.relative(process.cwd(), OUT)}: ${bytes} bytes, ${triangles} triangles\n`,
  );
}

main();
