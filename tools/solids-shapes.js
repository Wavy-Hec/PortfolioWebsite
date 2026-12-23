// The drawings tools/make-solids.js builds: each save's object and the seal as a distance field,
// below 0 inside and turned to show its designed side to the lens, and the Go2's two headings. An
// object that moves is drawn in parts, each with the point and the axis js/motion.js moves it about.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const MOTION_FILE = path.join(__dirname, '..', 'js', 'motion.js');
const { go2Pose, g1Pose, G1 } = (() => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(MOTION_FILE, 'utf8'), { window }, { filename: MOTION_FILE });
  return window.MOTION;
})();

const DEG = Math.PI / 180;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const smoothstep = (from, to, value) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

// half sizes bx, by, bz, edges rounded by r
function box(x, y, z, bx, by, bz, r) {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  const qz = Math.abs(z) - bz + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  return outside + Math.min(Math.max(qx, qy, qz), 0) - r;
}

// radial over (a, c), axial along b: radius r, half length h, edges rounded by e
function cylinder(a, b, c, r, h, e) {
  const dx = Math.hypot(a, c) - r + e;
  const dy = Math.abs(b) - h + e;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - e;
}

// a flat 2D distance d2 given thickness along z, half thickness h
function extrude(d2, z, h) {
  const dz = Math.abs(z) - h;
  return Math.min(Math.max(d2, dz), 0) + Math.hypot(Math.max(d2, 0), Math.max(dz, 0));
}

// the same, its edges cut by a 45 degree bevel c wide
function beveled(d2, z, h, c) {
  const dz = Math.abs(z) - h;
  return Math.max(d2, dz, (d2 + dz + c) * Math.SQRT1_2);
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

// a field rolled about z by deg, carrying +x toward +y
function rolled(field, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return (x, y, z) => field(x * c + y * s, -x * s + y * c, z);
}

// a field moved by dx, dy and dz
function shifted(field, dx, dy, dz) {
  return (x, y, z) => field(x - dx, y - dy, z - dz);
}

// the seal: index.html's #seal as a coin, the H and the L cut through
const SEAL_PATHS = (() => {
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
  const coin = extrude(polygon(x, y, SEAL_PATHS.rim) + ROUND, z, 0) - ROUND;
  const letters = Math.min(...SEAL_PATHS.cuts.map(cut => polygon(x, y, cut)));
  return Math.max(coin, -extrude(letters, z, 1));
}

// a quadrotor seen from above: a hub, and four arms out to a guard ring around each rotor
const ROTOR_AT = 0.3;
function drone(x, y, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const mx = ax - ROTOR_AT;
  const mz = az - ROTOR_AT;
  // each arm runs out along its diagonal, and each two-blade bar lies across it
  const out = (ax + az) * Math.SQRT1_2;
  const off = (ax - az) * Math.SQRT1_2;
  return Math.min(
    box(x, y, z, 0.09, 0.045, 0.13, 0.03),
    box(x, y - 0.045, z + 0.01, 0.05, 0.02, 0.075, 0.012),
    box(out - 0.18, y, off, 0.09, 0.03, 0.04, 0.015),
    Math.hypot(Math.hypot(mx, mz) - 0.135, y) - 0.065,
    cylinder(mx, y + 0.015, mz, 0.028, 0.035, 0.008),
    box(x, y + 0.05, z - 0.14, 0.045, 0.03, 0.04, 0.012),
  );
}
const ROTORS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
].map(([sx, sz]) => ({
  pivot: [sx * ROTOR_AT, 0, sz * ROTOR_AT],
  field(x, y, z) {
    const mx = x - sx * ROTOR_AT;
    const mz = z - sz * ROTOR_AT;
    const along = (mx - mz) * Math.SQRT1_2;
    const across = (mx + mz) * Math.SQRT1_2;
    return box(along, y + 0.01, across, 0.1, 0.014, 0.024, 0.008);
  },
}));

// a waypoint pin as a map drops it on a goal: a heavy teardrop with a small hole through its head
const PIN_HEAD_AT = 0.7;
const PIN = (() => {
  const points = [0, 0.02];
  for (let k = 0; k <= 32; k++) {
    const angle = (-24.3 + (228.6 * k) / 32) * DEG;
    points.push(0.28 * Math.cos(angle), PIN_HEAD_AT + 0.28 * Math.sin(angle));
  }
  return points;
})();
function pin(x, y, z) {
  const hole = Math.hypot(x, y - PIN_HEAD_AT) - 0.075;
  return beveled(Math.max(polygon(x, y, PIN), -hole), z, 0.06, 0.04);
}
// the pin leans back about its tip, which stands in a flat ring wider than its head
const leaningPin = tipped(pin, -25);
const goal = (x, y, z) => roundRect(Math.hypot(x, z) - 0.38, y - 0.03, 0.06, 0.03, 0.012);

// a toy hatchback in profile, its nose toward +x, inside the corners of a tracker's box
const CABIN = [-0.47, 0.35, 0.19, 0.35, 0, 0.56, -0.44, 0.56];
const WINDOW = [-0.385, 0.4, 0.095, 0.4, -0.005, 0.51, -0.385, 0.51];
const CAR_LEAN = [Math.cos(12 * DEG), Math.sin(12 * DEG)];
const BRACKET_ARM = 0.16;
const BRACKET_HALF = 0.04;
function car(x, y, z) {
  const az = Math.abs(z);
  const wx = Math.abs(x) - 0.29;
  const fromAxle = Math.hypot(wx, y - 0.13);
  // the sides lean in toward the roof, which turns them to the lens
  const side = CAR_LEAN[0] * (az - 0.2) + CAR_LEAN[1] * (y - 0.14);
  const body = Math.max(roundRect(x, y - 0.245, 0.5, 0.105, 0.04), side, 0.185 - fromAxle);
  const cabin = Math.max(polygon(x, y, CABIN), side, -polygon(x, y, WINDOW));
  const wheels = Math.min(
    cylinder(wx, az - 0.15, y - 0.13, 0.13, 0.05, 0.02),
    cylinder(wx, az - 0.15, y - 0.13, 0.045, 0.065, 0.01),
    cylinder(wx, z, y - 0.13, 0.03, 0.15, 0.005),
  );
  return Math.min(body, cabin, wheels);
}

// the corners of the box a tracker draws around the car, which lean back as the car's sides do
function brackets(x, y, z) {
  const cx = Math.abs(x) - 0.63;
  const cy = Math.abs(y) - 0.38;
  return Math.min(
    box(cx + BRACKET_ARM / 2, cy, z, BRACKET_ARM / 2, BRACKET_HALF, BRACKET_HALF, 0.01),
    box(cx, cy + BRACKET_ARM / 2, z, BRACKET_HALF, BRACKET_ARM / 2, BRACKET_HALF, 0.01),
  );
}
const leaningBrackets = shifted(tipped(brackets, -12), 0, 0.28, 0);

// a bar from a to b at depth a[2], w wide and d deep
function bar(x, y, z, a, b, w, d) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const length = Math.hypot(ex, ey);
  const px = x - (a[0] + b[0]) / 2;
  const py = y - (a[1] + b[1]) / 2;
  const along = (px * ex + py * ey) / length;
  const across = (py * ex - px * ey) / length;
  return box(along, across, z - a[2], (length + w) / 2, w / 2, d / 2, 0.02);
}

// a field hung from the joint at [jx, jy], leaning forward by lean radians from straight down
function hung(field, [jx, jy], lean) {
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  return (x, y, z) => field((x - jx) * c + (y - jy) * s, (y - jy) * c - (x - jx) * s, z);
}

// the Unitree G1 in mid-stride toward +x, its right side toward +z: a visored head over a chest
// that narrows to the waist, round motors at its joints and tapering limbs between them. The hips
// stand as high as the lower leg reaches
const G1_PARTS = (() => {
  const { right, left } = g1Pose();
  const HIP_OUT = 0.088;
  const SHOULDER_OUT = 0.222;
  const ARM = 0.155;
  const SOLE = 0.052;
  const reach = leg => G1.thigh * Math.cos(leg.thigh) + G1.shin * Math.cos(leg.shin);
  const hipY = Math.max(reach(right), reach(left)) + SOLE;
  const shoulderY = hipY + 0.305;
  const headY = hipY + 0.445;
  const head = (x, y, z) => box(x + 0.004, y - headY, z, 0.074, 0.088, 0.068, 0.058);
  const visor = (x, y, z) =>
    Math.max(
      head(x, y, z) - 0.012,
      0.016 - x,
      (Math.hypot(z / 0.054, (y - headY + 0.006) / 0.068) - 1) * 0.05,
    );
  const torso = (x, y, z) => {
    const az = Math.abs(z);
    const up = clamp((y - hipY - 0.12) / 0.22, 0, 1);
    const chest = box(x + 0.006, y - hipY - 0.235, z, 0.082, 0.118, 0.115 + 0.06 * up, 0.045);
    return Math.min(
      head(x, y, z),
      cylinder(x, y - hipY - 0.355, z, 0.034, 0.03, 0.01),
      chest,
      cylinder(x, y - hipY - 0.1, z, 0.056, 0.05, 0.02),
      box(x, y - hipY - 0.015, z, 0.064, 0.05, 0.075, 0.035),
      cylinder(x, az - 0.185, y - shoulderY, 0.058, 0.045, 0.015),
    );
  };
  const below = ([jx, jy], length, lean) => [
    jx + length * Math.sin(lean),
    jy - length * Math.cos(lean),
  ];
  const thigh = (x, y, z) =>
    Math.min(
      limb(x, y, z, [0, 0], [0, -G1.thigh], 0.06, 0.048),
      cylinder(x, z, y, 0.066, 0.05, 0.015),
    );
  const shin = (x, y, z) =>
    Math.min(
      limb(x, y, z, [0, -0.02], [0, -G1.shin], 0.047, 0.034),
      cylinder(x, z, y, 0.056, 0.05, 0.015),
    );
  const foot = (x, y, z) => box(x - 0.042, y + 0.03, z, 0.1, 0.022, 0.043, 0.018);
  const upper = (x, y, z) => limb(x, y, z, [0, 0], [0, -ARM], 0.05, 0.042);
  const fore = (x, y, z) =>
    Math.min(
      limb(x, y, z, [0, 0], [0, -0.15], 0.043, 0.034),
      limb(x, y, z, [0, -0.165], [0.008, -0.205], 0.042, 0.036),
    );
  const parts = [{ field: torso, most: 640 }];
  const turn = (field, joint, lean, out, on, most) => {
    parts.push({
      field: shifted(hung(field, joint, lean), 0, 0, out),
      pivot: [...joint, out],
      axis: [0, 0, 1],
      on,
      most,
    });
    return parts.length - 1;
  };
  for (const [leg, side] of [
    [right, 1],
    [left, -1],
  ]) {
    const hip = [0, hipY];
    const knee = below(hip, G1.thigh, leg.thigh);
    const ankle = below(knee, G1.shin, leg.shin);
    const upperLeg = turn(thigh, hip, leg.thigh, side * HIP_OUT, 0, 170);
    const lowerLeg = turn(shin, knee, leg.shin, side * HIP_OUT, upperLeg, 170);
    turn(foot, ankle, leg.foot, side * HIP_OUT, lowerLeg, 90);
  }
  for (const [arm, side] of [
    [right, 1],
    [left, -1],
  ]) {
    const shoulder = [0, shoulderY];
    const elbow = below(shoulder, ARM, arm.upper);
    const upperArm = turn(upper, shoulder, arm.upper, side * SHOULDER_OUT, 0, 110);
    turn(fore, elbow, arm.fore, side * SHOULDER_OUT, upperArm, 170);
  }
  parts.push({ field: visor, most: 110 });
  return parts;
})();

// a flight of stairs climbing toward +x on a stringer, its stepped side toward +z
const STAIR_STEPS = 4;
const STAIR_RUN = 0.3;
const STAIR_RISE = 0.25;
// the stringer's underside runs this far under the steps' inner corners, so the side is no wedge
const STRINGER_DEPTH = 0.16;
const STRINGER = (() => {
  const length = STAIR_STEPS * STAIR_RUN;
  const points = [0, 0];
  for (let k = 0; k < STAIR_STEPS; k++) {
    points.push(k * STAIR_RUN, (k + 1) * STAIR_RISE, (k + 1) * STAIR_RUN, (k + 1) * STAIR_RISE);
  }
  points.push(length, STAIR_STEPS * STAIR_RISE - STRINGER_DEPTH);
  points.push((STRINGER_DEPTH * STAIR_RUN) / STAIR_RISE, 0);
  return points.map((value, i) => (i % 2 ? value : value - length / 2));
})();
function stairs(x, y, z) {
  let d = beveled(polygon(x, y, STRINGER), z, 0.25, 0.02);
  for (let k = 0; k < STAIR_STEPS; k++) {
    // a lip along each tread's nose
    const middle = (k + 0.5 - STAIR_STEPS / 2) * STAIR_RUN;
    const top = (k + 1) * STAIR_RISE;
    d = Math.min(
      d,
      box(x - middle + 0.015, y - top + 0.02, z, STAIR_RUN / 2 + 0.015, 0.02, 0.25, 0.008),
    );
  }
  return d;
}

// a hand of three chamfered cards fanned about a point well below them, a diamond cut through one
const CARD = [0.16, 0.26];
const FAN_DEG = 20;
const FAN_PIVOT_Y = -0.86;
function card(x, y, z) {
  return beveled(roundRect(x, y, CARD[0], CARD[1], 0.035), z, 0.05, 0.08);
}
function frontCard(x, y, z) {
  const corner = [Math.abs(x + Math.sign(y) * 0.1), Math.abs(y) - 0.18];
  return Math.max(
    card(x, y, z),
    (1 - Math.abs(x) / 0.09 - Math.abs(y) / 0.135) * 0.05,
    (1 - corner[0] / 0.025 - Math.abs(corner[1]) / 0.035) * 0.02,
  );
}
const CARDS_BEHIND = [-1, 1].map(k => {
  const fanned = shifted(rolled(shifted(card, 0, -FAN_PIVOT_Y, 0), FAN_DEG * k), 0, FAN_PIVOT_Y, 0);
  return shifted(fanned, 0, 0, -0.08);
});
// a knight on a round base, facing -x, cut from a thick slab
const KNIGHT = [
  0.27, 0.17, 0.3, 0.4, 0.29, 0.6, 0.22, 0.8, 0.14, 0.92, 0.1, 1, 0.03, 0.9, -0.04, 0.88, -0.2,
  0.76, -0.38, 0.66, -0.43, 0.58, -0.41, 0.5, -0.28, 0.48, -0.13, 0.52, -0.09, 0.44, -0.16, 0.36,
  -0.24, 0.26, -0.24, 0.17,
];
function knight(x, y, z) {
  const eye = Math.hypot(x - 0.02, y - 0.76) - 0.03;
  return Math.min(
    beveled(Math.max(polygon(x, y, KNIGHT), -eye), z, 0.13, 0.07),
    cylinder(x, y - 0.06, z, 0.36, 0.06, 0.02),
    cylinder(x, y - 0.145, z, 0.29, 0.03, 0.012),
  );
}

// a small planet with raised land, inside its ring
const ring = rolled(
  tipped((x, y, z) => roundRect(Math.hypot(x, z) - 0.45, y, 0.05, 0.03, 0.012), 12),
  14,
);
const ringUp = [Math.sin(-14 * DEG), Math.cos(14 * DEG) * Math.cos(12 * DEG), Math.sin(12 * DEG)];
// a moon in the gap within the ring, which it runs round
const moonAt = (() => {
  const out = [-0.355, 0, 0];
  const across = out[0] * ringUp[0] + out[1] * ringUp[1] + out[2] * ringUp[2];
  return out.map((value, axis) => value - across * ringUp[axis]);
})();
const moon = (x, y, z) => Math.hypot(x - moonAt[0], y - moonAt[1], z - moonAt[2]) - 0.043;
function globe(x, y, z) {
  const n =
    noise3(x * 7 + 3.1, y * 7 + 1.7, z * 7 + 4.3) * 0.75 +
    noise3(x * 16 + 1, y * 16 + 2, z * 16 + 3) * 0.25;
  const land = n > 0.5 ? 0.028 * (n - 0.5) : 0;
  return Math.hypot(x, y, z) - 0.29 - land;
}

// one thick ribbon of signal leaning back: noisy on its left half, the same wave clean on its right
const SIGNAL = (() => {
  const clean = x => 0.14 * Math.sin(4 * Math.PI * x);
  const points = [];
  for (let k = 0; k < 5; k++) {
    const x = -0.5 + k / 10;
    points.push(x, clean(x) + (k % 2 ? 1 : -1) * (0.08 + 0.03 * hash3(k, 7, 3)));
  }
  for (let k = 0; k <= 32; k++) {
    const x = k / 64;
    points.push(x, clean(x));
  }
  return points;
})();
function ribbon(x, y, z) {
  return extrude(polyline(x, y, SIGNAL) - 0.04, z, 0.1) - 0.012;
}

// an autoencoder's layers: wide, narrowing to the code, wide again
const LAYERS = [0.62, 0.42, 0.22, 0.42, 0.62];
const layer = (half, k) => (x, y, z) => box(x, y - 0.66 + 0.33 * k, z, half, 0.1, half, 0.03);

// a crossbuck on its post, square to the lens, over a pair of lamps and a short piece of track
const BUCK = [33, -33].map(a => [Math.cos(a * DEG), Math.sin(a * DEG)]);
function crossbuck(x, y, z) {
  const boards = BUCK.map(([c, s], k) => {
    const by = y - 0.66;
    const board = roundRect(c * x + s * by, -s * x + c * by, 0.48, 0.1, 0.015);
    return beveled(board, z - 0.07 - 0.05 * k, 0.06, 0.055);
  });
  return Math.min(
    ...boards,
    box(x, y - 0.37, z, 0.075, 0.33, 0.06, 0.012),
    box(x, y - LAMP_AT[1], z, 0.2, 0.032, 0.04, 0.012),
  );
}
const LAMP_AT = [0.215, 0.262];
const lamp = side =>
  tipped(
    (x, y, z) => cylinder(x - side * LAMP_AT[0], z - 0.07, y - LAMP_AT[1], 0.1, 0.06, 0.02),
    -15,
  );
// the sign leans back about the post's foot, past the lens's pitch, so its face catches the light
const leaningBuck = tipped(crossbuck, -15);
function crossing(x, y, z) {
  const tie = x - 0.26 * clamp(Math.round(x / 0.26), -1, 1);
  return Math.min(
    leaningBuck(x, y, z),
    box(x, y - 0.115, Math.abs(z) - 0.1, 0.36, 0.035, 0.04, 0.02),
    box(tie, y - 0.04, z, 0.07, 0.04, 0.17, 0.02),
  );
}

// a limb from a to b in the plane of x and y, its radius ra at one end and rb at the other
function limb(x, y, z, a, b, ra, rb) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const t = clamp(((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey), 0, 1);
  return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t, z) - ra - (rb - ra) * t;
}

// a cone along x from radius r0 at x0 to r1 at x1, r the distance from its axis
function cone(x, r, x0, r0, x1, r1) {
  const t = clamp((x - x0) / (x1 - x0), 0, 1);
  const slope = Math.cos(Math.atan2(r0 - r1, x1 - x0));
  return Math.max((r - (r0 + (r1 - r0) * t)) * slope, x0 - x, x - x1);
}

// a syringe along x, its needle toward +x: flange, barrel, hub and needle cone. The plunger is its
// own part, and so is the drop at the needle's tip
function syringe(x, y, z) {
  const r = Math.hypot(y, z);
  return Math.min(
    box(x + 0.19, y, z, 0.05, 0.23, 0.12, 0.03),
    cylinder(y, x - 0.05, z, 0.13, 0.2, 0.02),
    cone(x, r, 0.24, 0.13, 0.31, 0.065),
    cylinder(y, x - 0.32, z, 0.065, 0.02, 0.008),
    cone(x, r, 0.33, 0.055, 0.5, 0.014),
  );
}
const plunger = (x, y, z) =>
  Math.min(
    cylinder(y, x + 0.45, z, 0.18, 0.05, 0.015),
    cylinder(y, x + 0.26, z, 0.056, 0.16, 0.01),
  );
const NEEDLE_TIP = [0.53, -0.012, 0];
const drop = (x, y, z) =>
  Math.hypot(x - NEEDLE_TIP[0], y - NEEDLE_TIP[1], z - NEEDLE_TIP[2]) - 0.05;

// a power line's tower: four legs drawn in to the top, two pairs of arms, and the braces between
const PYLON_BRACES = [
  [-0.23, 0.02, 0.17, 0.3],
  [0.23, 0.02, -0.17, 0.3],
  [-0.17, 0.3, 0.12, 0.54],
  [0.17, 0.3, -0.12, 0.54],
];
function pylon(x, y, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  // a leg's distance from the middle at this height
  const lean = 0.25 - 0.2 * clamp(y / 0.98, 0, 1);
  let d = box(ax - lean, y - 0.49, az - lean, 0.034, 0.49, 0.034, 0.01);
  for (const [x0, y0, x1, y1] of PYLON_BRACES) {
    d = Math.min(d, bar(x, y, az, [x0, y0, lean], [x1, y1, lean], 0.036, 0.04));
  }
  for (const [height, half] of [
    [0.6, 0.42],
    [0.84, 0.32],
  ]) {
    const arm = polygon(ax, y - height, [0, -0.045, half, -0.012, half, 0.03, 0, 0.085]);
    d = Math.min(d, extrude(arm, z, 0.05) - 0.008);
    // the insulators its lines hang from
    d = Math.min(d, cylinder(ax - half + 0.035, y - height + 0.075, z, 0.032, 0.06, 0.01));
  }
  return d;
}
const beacon = (x, y, z) => box(x, y - 1.02, z, 0.06, 0.055, 0.06, 0.03);

// a camera, its hood out over the lens toward +x, and the wall bracket it looks about on
function camera(x, y, z) {
  const r = Math.hypot(y, z);
  const body = box(x, y, z, 0.36, 0.15, 0.155, 0.05);
  const hood = box(x - 0.06, y - 0.175, z, 0.43, 0.025, 0.19, 0.015);
  const barrel = Math.max(cylinder(y, x - 0.4, z, 0.125, 0.08, 0.02), 0.085 - r - 2 * (0.42 - x));
  const glass = Math.hypot((x - 0.4) * 1.6, r) - 0.07;
  return Math.min(body, hood, barrel, glass);
}
function bracket(x, y, z) {
  const neck = bar(x, y, z, [-0.12, -0.1, 0], [-0.3, -0.38, 0], 0.09, 0.09);
  return Math.min(neck, cylinder(x + 0.34, y + 0.43, z, 0.15, 0.03, 0.012));
}

// two cameras on one pole, the upper looking out to the right and the lower to the left, each with
// its lens toward the lens the site sees it with
const MAST_SCALE = 0.78;
const MAST_CAMERAS = [
  [0.02, 0.88, 0.05, -44],
  [-0.02, 0.44, 0.05, -160],
].map(([ax, ay, az, deg]) => ({
  pivot: [ax, ay, az],
  field: shifted(
    turned(
      rolled((x, y, z) => {
        const seen = camera((x - 0.12) / MAST_SCALE, y / MAST_SCALE, z / MAST_SCALE);
        return seen * MAST_SCALE;
      }, -5),
      deg,
    ),
    ax,
    ay,
    az,
  ),
}));
const mast = (x, y, z) =>
  Math.min(
    cylinder(x, y - 0.54, z + 0.14, 0.055, 0.56, 0.02),
    cylinder(x, y, z + 0.14, 0.2, 0.035, 0.015),
  );

// a wall of nine monitors on a stand, its sides drawn in toward the lens: the coordinator in the
// middle, and round it, from the upper left, the feed each agent watches
const WALL = [
  [0, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
];
const monitor = ([column, row]) =>
  shifted(
    turned((x, y, z) => {
      const frame = box(x, y, z, 0.158, 0.122, 0.035, 0.02);
      const screen = Math.max(roundRect(x, y, 0.134, 0.098, 0.01), 0.018 - z);
      return Math.max(frame, -screen);
    }, -24 * column),
    0.338 * column,
    0.272 * row,
    0.075 * Math.abs(column),
  );
const stand = (x, y, z) =>
  Math.min(
    box(x, y + 0.08, z + 0.07, 0.05, 0.46, 0.03, 0.012),
    box(x, y, z + 0.06, 0.34, 0.03, 0.02, 0.01),
    cylinder(x, y + 0.53, z + 0.04, 0.24, 0.028, 0.012),
  );

// a graduate's cap: a square board on its corner over the cap, and a tassel off the front corner
function mortarboard(x, y, z) {
  const across = (x + z) * Math.SQRT1_2;
  const along = (x - z) * Math.SQRT1_2;
  const r = Math.hypot(x, z);
  const band = Math.max(r - 0.27 - 0.12 * (0.12 - y), Math.abs(y + 0.02) - 0.15);
  return Math.min(
    box(across, y - 0.13, along, 0.4, 0.022, 0.4, 0.012),
    band * 0.9,
    cylinder(x, y - 0.165, z, 0.05, 0.025, 0.01),
    bar(x, y, z, [0, 0.16, 0.0], [0.42, 0.14, 0.0], 0.035, 0.035),
  );
}
const TASSEL_FROM = [0.43, 0.14, 0];
const tassel = (x, y, z) =>
  Math.min(
    box(x - 0.43, y + 0.02, z, 0.018, 0.16, 0.018, 0.008),
    cylinder(x - 0.43, y + 0.24, z, 0.05, 0.09, 0.02),
  );

// an open book, its pages curving up from the spine, over its cover
function book(x, y, z) {
  const ax = Math.abs(x);
  const swell = 0.12 * Math.sin(Math.min(1, ax / 0.5) * Math.PI) + 0.12 * ax;
  const pages = Math.max(
    Math.abs(y - swell * 0.75) - 0.045,
    ax - 0.5,
    Math.abs(z) - 0.34,
    0.012 - ax,
  );
  const cover = Math.max(Math.abs(y + 0.075 - 0.16 * ax) - 0.018, ax - 0.55, Math.abs(z) - 0.39);
  // two columns of lines, cut into the pages
  const line = Math.abs(((((z + 0.3) % 0.115) + 0.115) % 0.115) - 0.0575) - 0.017;
  const text = Math.max(
    line,
    Math.abs(ax - 0.27) - 0.15,
    Math.abs(z) - 0.27,
    swell * 0.75 + 0.02 - y,
  );
  return Math.min(Math.max(pages * 0.8, -text), cover * 0.9);
}

// the leaf that turns, lying on the right-hand page: two flat halves, hinged where the page swells
const LEAF = [
  [0, 0.062],
  [0.25, 0.168],
  [0.49, 0.11],
];
const leaf = k => {
  const [a, b] = [LEAF[k], LEAF[k + 1]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ex, ey] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  return (x, y, z) => {
    const along = (x - a[0]) * ex + (y - a[1]) * ey - length / 2;
    const across = (y - a[1]) * ex - (x - a[0]) * ey;
    const line = Math.abs(((((z + 0.3) % 0.115) + 0.115) % 0.115) - 0.0575) - 0.017;
    const text = Math.max(line, Math.abs(x - 0.27) - 0.15, Math.abs(z) - 0.27);
    return Math.max(box(along, across, z, length / 2 + 0.004, 0.009, 0.33, 0.004), -text);
  };
};

// a printed page, one corner folded, with a name and lines cut through it
const PAGE = [-0.37, -0.5, 0.37, -0.5, 0.37, 0.3, 0.17, 0.5, -0.37, 0.5];
const PAGE_LINES = [
  [-0.12, 0.31, 0.16, 0.05],
  [0, 0.1, 0.26, 0.032],
  [-0.05, -0.06, 0.21, 0.032],
  [0, -0.22, 0.26, 0.032],
  [-0.09, -0.38, 0.17, 0.032],
];
function page(x, y, z) {
  let words = Infinity;
  for (const [cx, cy, halfX, halfY] of PAGE_LINES) {
    words = Math.min(words, roundRect(x - cx, y - cy, halfX, halfY, 0.01));
  }
  const sheet = extrude(Math.max(polygon(x, y, PAGE), -words), z, 0.035) - 0.012;
  const fold = extrude(polygon(x, y, [0.17, 0.5, 0.17, 0.3, 0.37, 0.3]), z - 0.06, 0.025) - 0.008;
  return Math.min(sheet, fold);
}

// a mountain with a lower one before it, each a few flat faces under a broken skyline
function pyramid(x, y, z, [cx, cz, height, wide, turn], faces) {
  let out = -Infinity;
  for (let k = 0; k < faces; k++) {
    const angle = turn + (2 * Math.PI * k) / faces;
    const reach = wide * (0.82 + 0.36 * hash3(k, faces, 5));
    const along = (x - cx) * Math.cos(angle) + (z - cz) * Math.sin(angle);
    const steep = Math.hypot(1, height / reach);
    out = Math.max(out, (y - height + (along * height) / reach) / steep);
  }
  return out;
}
function peak(x, y, z) {
  const range = Math.min(
    pyramid(x, y, z, [-0.05, -0.05, 0.86, 0.42, 0.5], 6),
    pyramid(x, y, z, [0.3, 0.02, 0.52, 0.34, 1.1], 5),
    pyramid(x, y, z, [-0.36, 0.08, 0.42, 0.3, 0.2], 5),
  );
  return Math.max(range, -y, Math.hypot(x * 0.82, z) - 0.56);
}

// a processor stood on its corner: a square package with three legs to a side, and its die raised
function chip(x, y, z) {
  const legs = (a, b) => {
    const at = a - 0.24 * clamp(Math.round(a / 0.24), -1, 1);
    return box(at, Math.abs(b) - 0.45, z, 0.05, 0.1, 0.03, 0.012);
  };
  const body = box(x, y, z, 0.37, 0.37, 0.08, 0.035);
  const well = Math.max(roundRect(x, y, 0.25, 0.25, 0.02), 0.05 - z);
  return Math.min(Math.max(body, -well), legs(x, y), legs(y, x));
}
const die = (x, y, z) => box(x, y, z - 0.05, 0.16, 0.16, 0.06, 0.012);

// a disc, one sheet the lattice lights on both sides and a rim to be seen by edge on. Its shine is
// drawn in its normals: two wedges turned to the light, and two between them turned away
const DISC_SIDES = 72;
// from the hole to the rim: a hub, a dark ring round it, and the wide band a drive reads
const DISC_RINGS = [0.085, 0.155, 0.156, 0.2, 0.201, 0.33, 0.465, 0.466, 0.5];
const DISC_THICK = 0.014;
const DISC_FACE = { yawDeg: -24, leanDeg: 8 };
function discNormal(r, deg) {
  const wedge = (middle, half) => {
    const off = Math.abs(((deg - middle + 540) % 360) - 180);
    return clamp((half - off) / 5, 0, 1);
  };
  let n = [0, 0, 1];
  const lean = (toward, amount) => {
    n = n.map((value, axis) => value * (1 - amount) + toward[axis] * amount);
  };
  if (r > 0.155 && r < 0.201) return [0.9, -0.3, 0.3];
  if (r > 0.2 && r < 0.466) {
    lean([-0.2, 0.62, 0.62], Math.max(wedge(62, 17), wedge(242, 17)));
    lean([0.75, -0.45, 0.45], 0.8 * Math.max(wedge(152, 24), wedge(332, 24)));
  }
  return n;
}
// turned toward the light, then leaned back
function faced([x, y, z]) {
  const cy = Math.cos(DISC_FACE.yawDeg * DEG);
  const sy = Math.sin(DISC_FACE.yawDeg * DEG);
  const cl = Math.cos(DISC_FACE.leanDeg * DEG);
  const sl = Math.sin(DISC_FACE.leanDeg * DEG);
  const deep = z * cy - x * sy;
  return [x * cy + z * sy, y * cl + deep * sl, deep * cl - y * sl];
}
const discAxis = faced([0, 0, 1]);
function disc() {
  const positions = [];
  const normals = [];
  const triangles = [];
  const add = (position, normal) => {
    const size = Math.hypot(...normal);
    positions.push(...faced(position));
    normals.push(...faced(normal.map(value => value / size)));
    return positions.length / 3 - 1;
  };
  const strip = (inner, outer) => {
    for (let k = 0; k < DISC_SIDES; k++) {
      const next = (k + 1) % DISC_SIDES;
      triangles.push(inner[k], outer[k], outer[next], inner[k], outer[next], inner[next]);
    }
  };
  const ring = (r, z, normal) =>
    Array.from({ length: DISC_SIDES }, (_, k) => {
      const deg = (360 * k) / DISC_SIDES;
      const [x, y] = [Math.cos(deg * DEG), Math.sin(deg * DEG)];
      return add([r * x, r * y, z], normal ? normal(x, y) : discNormal(r, deg));
    });
  const rings = DISC_RINGS.map(r => ring(r, 0));
  for (let k = 1; k < rings.length; k++) strip(rings[k - 1], rings[k]);
  const outward = (x, y) => [x, y, 0];
  strip(ring(0.5, DISC_THICK, outward), ring(0.5, -DISC_THICK, outward));
  return {
    positions: Float64Array.from(positions),
    normals: Float64Array.from(normals),
    triangles: Int32Array.from(triangles),
  };
}

// the range at the foot of About: flat-faced mountains and the hills before them, out past both sides
// of the widest window. Each is given by where it stands, x and z, its height and its width
const RANGE = [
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
const RANGE_PITCH_DEG = 7;
const RANGE_SIDES = 14;
// rings down a mountain's side: the share of its height each stands at, and of its width
const RANGE_RINGS = [
  [0.8, 0.13],
  [0.55, 0.36],
  [0.28, 0.66],
  [0, 1.04],
];
// a low sun from the left. Snow lies on the faces turned to it from about this height up, and the
// mist takes the foot
const LOW_SUN = [-0.77, 0.45, 0.45];
const SNOW_FROM = 0.42;
const MIST_TO = 0.42;
// the lattice's light, and the way from it to the lens
const SUN = [-0.55, 0.7, 0.45].map(value => value / Math.hypot(0.55, 0.7, 0.45));
const TO_LENS = (() => {
  const across = [0, 0, 1].map((value, axis) => value - SUN[2] * SUN[axis]);
  return across.map(value => value / Math.hypot(...across));
})();
// the normal the lattice lights at a tone from 0.16 to 0.82. One shorter than 1 darkens it further
function tonedNormal(tone, length) {
  const toSun = clamp((tone - 0.16) / 0.66, 0, 1);
  const toLens = Math.sqrt(1 - toSun * toSun);
  const [x, y, z] = SUN.map((value, axis) => length * (value * toSun + TO_LENS[axis] * toLens));
  // the lens looks down on the range, and the light is the lens's own
  const cp = Math.cos(RANGE_PITCH_DEG * DEG);
  const sp = Math.sin(RANGE_PITCH_DEG * DEG);
  return [x, y * cp + z * sp, z * cp - y * sp];
}
function range() {
  const positions = [];
  const normals = [];
  const triangles = [];
  const face = (corners, chance) => {
    const [a, b, c] = corners;
    const [u, v] = [b, c].map(p => p.map((value, axis) => value - a[axis]));
    const across = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    // a mountain's faces all look up, and those behind it are never seen
    const size = Math.hypot(...across) * (across[1] < 0 ? -1 : 1);
    const n = across.map(value => value / size);
    if (n[2] + n[1] * Math.tan(RANGE_PITCH_DEG * DEG) < 0) return;
    const lit = Math.max(0, n[0] * LOW_SUN[0] + n[1] * LOW_SUN[1] + n[2] * LOW_SUN[2]);
    const middle = (a[1] + b[1] + c[1]) / 3;
    const snow = lit > 0.6 && middle > SNOW_FROM + 0.36 * (chance - 0.5);
    const tone = snow ? 0.82 : 0.2 + 0.42 * smoothstep(0.1, 0.7, lit);
    for (const corner of corners) {
      triangles.push(positions.length / 3);
      positions.push(...corner);
      normals.push(...tonedNormal(tone, smoothstep(0, MIST_TO, corner[1])));
    }
  };
  RANGE.forEach(([cx, cz, height, wide], m) => {
    const rings = RANGE_RINGS.map(([up, out], ring) =>
      Array.from({ length: RANGE_SIDES }, (_, k) => {
        const angle = (2 * Math.PI * (k + 0.6 * hash3(k, m, 1))) / RANGE_SIDES;
        // every other side is a ridge, and stands out over the gullies beside it
        const fold = up ? (k % 2 ? 0.78 : 1.18) : 1;
        const reach = wide * out * fold * (0.86 + 0.28 * hash3(k, m, 2 + ring));
        const y = height * up * (0.86 + 0.28 * hash3(k, m, 6 + ring));
        return [cx + reach * Math.cos(angle), y, cz + 0.8 * reach * Math.sin(angle)];
      }),
    );
    const top = [cx, height, cz];
    for (let k = 0; k < RANGE_SIDES; k++) {
      const next = (k + 1) % RANGE_SIDES;
      face([top, rings[0][k], rings[0][next]], hash3(k, m, 11));
      for (let ring = 1; ring < rings.length; ring++) {
        const [above, below] = [rings[ring - 1], rings[ring]];
        face([above[k], below[k], below[next]], hash3(k, m, 11 + ring));
        face([above[k], below[next], above[next]], hash3(k, m, 14 + ring));
      }
    }
  });
  return {
    positions: Float64Array.from(positions),
    normals: Float64Array.from(normals),
    triangles: Int32Array.from(triangles),
  };
}

// a point or a direction carried along by the same turns
const CARRIED = new Map([
  [turned, ([x, y, z], c, s) => [x * c + z * s, y, z * c - x * s]],
  [tipped, ([x, y, z], c, s) => [x, y * c - z * s, y * s + z * c]],
  [rolled, ([x, y, z], c, s) => [x * c - y * s, x * s + y * c, z]],
]);
const stood = (field, stands) => stands.reduce((f, [turn, deg]) => turn(f, deg), field);
const carried = (v, stands) =>
  stands.reduce(
    (p, [turn, deg]) => CARRIED.get(turn)(p, Math.cos(deg * DEG), Math.sin(deg * DEG)),
    v,
  );

// an object in parts, turned to its designed side by stands. The first part carries the others,
// unless one names another it hangs on. Each turns about its axis at its pivot, or slides along it;
// an upright axis keeps its way whatever the stands. most is a part's share of the triangles
function kit(pitchDeg, stands, parts) {
  return {
    pitchDeg,
    parts: parts.map(({ field, pivot = [0, 0, 0], axis = [0, 1, 0], upright, on = 0, most }) => ({
      field: stood(field, stands),
      joint: { on, pivot: carried(pivot, stands), axis: upright ? axis : carried(axis, stands) },
      most,
    })),
  };
}

// each object turned to show its designed side to the lens at yaw 0, from its pitch
const FIELDS = {
  drone: kit(
    60,
    [
      [turned, 8],
      [tipped, 10],
    ],
    [{ field: drone }, ...ROTORS],
  ),
  vlm: kit(
    17,
    [[turned, -28]],
    [
      { field: goal, most: 500 },
      { field: leaningPin, most: 1000 },
    ],
  ),
  g1: kit(10, [[turned, -122]], G1_PARTS),
  isaaclab: { field: turned(stairs, 15), pitchDeg: 12 },
  multicam: kit(
    10,
    [[turned, 8]],
    [{ field: mast, most: 260 }, ...MAST_CAMERAS.map(part => ({ ...part, most: 520 }))],
  ),
  denoise: { field: turned(tipped(ribbon, -25), -20), pitchDeg: 15 },
  compression: kit(
    12,
    [[turned, -30]],
    LAYERS.map((half, k) => ({ field: layer(half, k), most: 260 })),
  ),
  railway: kit(
    10,
    [[turned, -6]],
    [{ field: crossing }, { field: lamp(-1), most: 150 }, { field: lamp(1), most: 150 }],
  ),
  chemo: kit(
    8,
    [
      [rolled, 15],
      [turned, -12],
    ],
    [
      { field: syringe, most: 1100 },
      { field: plunger, axis: [1, 0, 0], most: 420 },
      { field: drop, pivot: NEEDLE_TIP, axis: [0, -1, 0], upright: true, most: 80 },
    ],
  ),
  flowcount: kit(
    12,
    [[turned, -3]],
    [{ field: car }, { field: leaningBrackets, pivot: [0, 0.28, 0], most: 260 }],
  ),
  poker: kit(
    12,
    [[tipped, -22]],
    [
      { field: frontCard, most: 900 },
      ...CARDS_BEHIND.map(field => ({
        field,
        pivot: [0, FAN_PIVOT_Y, -0.08],
        axis: [0, 0, 1],
        most: 300,
      })),
    ],
  ),
  chess: { field: turned(knight, -25), pitchDeg: 20 },
  planet: kit(
    15,
    [],
    [
      { field: ring, most: 500 },
      { field: globe, most: 1000 },
      { field: moon, axis: ringUp, most: 100 },
    ],
  ),
  pylon: kit(8, [[turned, 24]], [{ field: pylon }, { field: beacon, most: 60 }]),
  camera: kit(
    12,
    [[turned, -34]],
    [
      { field: bracket, most: 260 },
      { field: camera, pivot: [-0.12, -0.1, 0], most: 1300 },
    ],
  ),
  swarm: kit(
    8,
    [[turned, -24]],
    [{ field: stand, most: 180 }, ...WALL.map(at => ({ field: monitor(at), most: 170 }))],
  ),
  cap: kit(
    24,
    [[turned, 20]],
    [
      { field: mortarboard, most: 1200 },
      { field: tassel, pivot: TASSEL_FROM, axis: [0, 0, 1], most: 160 },
    ],
  ),
  book: kit(
    42,
    [[turned, 18]],
    [
      { field: book, most: 1500 },
      { field: leaf(0), pivot: [...LEAF[0], 0], axis: [0, 0, 1], most: 150 },
      { field: leaf(1), pivot: [...LEAF[1], 0], axis: [0, 0, 1], on: 1, most: 150 },
    ],
  ),
  page: { field: tipped(turned(page, -24), -8), pitchDeg: 8 },
  peak: { field: peak, pitchDeg: 16 },
  chip: kit(
    14,
    [
      [turned, -30],
      [tipped, -8],
    ],
    [{ field: chip }, { field: die, most: 80 }],
  ),
};
// drawn as a mesh, normals and all
const MESHES = {
  desktop: { mesh: disc, pitchDeg: 10, axis: discAxis },
  range: { mesh: range, pitchDeg: RANGE_PITCH_DEG, centered: true },
};
const SEAL = { field: seal, pitchDeg: 15 };

// each Go2's heading at yaw 0 from the lens toward +x, and how far its skin stands out in meters.
// Both stand in mid-trot, one diagonal pair planted and pushing back and the other swinging
const GO2 = {
  'go2-stand': { pose: go2Pose(), headDeg: -60, pitchDeg: 8, skinOut: 0.004 },
  // which keeps the trot's legs two squares thick in Work's slot
  go2: { pose: go2Pose(), headDeg: 80, pitchDeg: 14, skinOut: 0.01 },
};

// the startup's two boxes
const BOX_PITCH_DEG = 15;

module.exports = { FIELDS, MESHES, SEAL, GO2, BOX_PITCH_DEG };
