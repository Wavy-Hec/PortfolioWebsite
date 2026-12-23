// The drawings tools/make-solids.js builds: each save's object and the seal as a distance field,
// below 0 inside and turned to show its designed side to the lens, and the Go2's two poses.
'use strict';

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
    box((mx - mz) * Math.SQRT1_2, y + 0.02, (mx + mz) * Math.SQRT1_2, 0.09, 0.012, 0.015, 0.006),
    cylinder(mx, y + 0.015, mz, 0.028, 0.035, 0.008),
    box(x, y + 0.05, z - 0.14, 0.045, 0.03, 0.04, 0.012),
  );
}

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
function waypoint(x, y, z) {
  const ring = roundRect(Math.hypot(x, z) - 0.38, y - 0.03, 0.06, 0.03, 0.012);
  return Math.min(leaningPin(x, y, z), ring);
}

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
  return Math.min(body, cabin, wheels, leaningBrackets(x, y - 0.28, z));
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
const leaningBrackets = tipped(brackets, -12);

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

// a toy humanoid mid-stride toward +x, its right side toward +z: right leg and left arm forward
function humanoid(x, y, z) {
  const az = Math.abs(z);
  // the visor: a band around the head that slopes in under its brow
  const band = Math.max(y - 0.94, 0.88 - y, -x - 0.03);
  const brow = Math.max(Math.abs(x), az) - 0.12 + 0.4 * (0.94 - y);
  const head = Math.max(box(x, y - 0.88, z, 0.12, 0.11, 0.12, 0.03), -Math.max(band, -brow));
  // the torso is wider at the shoulders than at the waist
  const taper = (az - 0.15 - 0.17 * (y - 0.45)) * 0.986;
  const torso = Math.max(box(x, y - 0.6, z, 0.11, 0.15, 0.21, 0.03), taper);
  return Math.min(
    head,
    box(x, y - 0.76, z, 0.06, 0.03, 0.06, 0.01),
    torso,
    box(x, y - 0.43, z, 0.1, 0.05, 0.15, 0.03),
    cylinder(x, az - 0.3, y - 0.69, 0.045, 0.045, 0.01),
    cylinder(x, az - 0.14, y - 0.4, 0.05, 0.05, 0.01),
    bar(x, y, z, [0, 0.69, 0.27], [-0.08, 0.55, 0.27], 0.12, 0.12),
    bar(x, y, z, [-0.08, 0.55, 0.27], [-0.12, 0.42, 0.27], 0.11, 0.11),
    bar(x, y, z, [0, 0.69, -0.27], [0.09, 0.56, -0.27], 0.12, 0.12),
    bar(x, y, z, [0.09, 0.56, -0.27], [0.21, 0.47, -0.27], 0.11, 0.11),
    bar(x, y, z, [0, 0.4, 0.095], [0.14, 0.25, 0.095], 0.15, 0.15),
    bar(x, y, z, [0.14, 0.25, 0.095], [0.2, 0.1, 0.095], 0.14, 0.14),
    box(x - 0.27, y - 0.045, z - 0.095, 0.13, 0.045, 0.08, 0.02),
    bar(x, y, z, [0, 0.4, -0.095], [-0.06, 0.25, -0.095], 0.15, 0.15),
    bar(x, y, z, [-0.06, 0.25, -0.095], [-0.21, 0.13, -0.095], 0.14, 0.14),
    box(x + 0.2, y - 0.055, z + 0.095, 0.13, 0.045, 0.08, 0.02),
  );
}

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
function hand(x, y, z) {
  return Math.min(frontCard(x, y, z), ...CARDS_BEHIND.map(behind => behind(x, y, z)));
}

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
const ringOf = rolled(
  tipped((x, y, z) => roundRect(Math.hypot(x, z) - 0.45, y, 0.05, 0.03, 0.012), 12),
  14,
);
function planet(x, y, z) {
  const n =
    noise3(x * 7 + 3.1, y * 7 + 1.7, z * 7 + 4.3) * 0.75 +
    noise3(x * 16 + 1, y * 16 + 2, z * 16 + 3) * 0.25;
  const land = n > 0.5 ? 0.028 * (n - 0.5) : 0;
  return Math.min(Math.hypot(x, y, z) - 0.29 - land, ringOf(x, y, z));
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
function hourglass(x, y, z) {
  let d = Infinity;
  LAYERS.forEach((half, k) => {
    d = Math.min(d, box(x, y - 0.66 + 0.33 * k, z, half, 0.1, half, 0.03));
  });
  return d;
}

// a crossbuck on its post, square to the lens, over a short piece of track
const BUCK = [33, -33].map(a => [Math.cos(a * DEG), Math.sin(a * DEG)]);
function crossbuck(x, y, z) {
  const boards = BUCK.map(([c, s], k) => {
    const by = y - 0.66;
    const board = roundRect(c * x + s * by, -s * x + c * by, 0.48, 0.1, 0.015);
    return beveled(board, z - 0.07 - 0.05 * k, 0.06, 0.055);
  });
  return Math.min(...boards, box(x, y - 0.37, z, 0.075, 0.33, 0.06, 0.012));
}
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

// a cone along x from radius r0 at x0 to r1 at x1, r the distance from its axis
function cone(x, r, x0, r0, x1, r1) {
  const t = clamp((x - x0) / (x1 - x0), 0, 1);
  const slope = Math.cos(Math.atan2(r0 - r1, x1 - x0));
  return Math.max((r - (r0 + (r1 - r0) * t)) * slope, x0 - x, x - x1);
}

// a syringe along x, its needle toward +x: thumb pad, plunger, flange, barrel, hub and needle cone
function syringe(x, y, z) {
  const r = Math.hypot(y, z);
  return Math.min(
    cylinder(y, x + 0.45, z, 0.18, 0.05, 0.015),
    cylinder(y, x + 0.3, z, 0.056, 0.12, 0.01),
    box(x + 0.19, y, z, 0.05, 0.23, 0.12, 0.03),
    cylinder(y, x - 0.05, z, 0.13, 0.2, 0.02),
    cone(x, r, 0.24, 0.13, 0.31, 0.065),
    cylinder(y, x - 0.32, z, 0.065, 0.02, 0.008),
    cone(x, r, 0.33, 0.055, 0.5, 0.014),
  );
}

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
  return Math.min(d, box(x, y - 1.01, z, 0.05, 0.05, 0.05, 0.02));
}

// a camera on its wall bracket, its hood out over the lens toward +x
function camera(x, y, z) {
  const r = Math.hypot(y, z);
  const body = box(x, y, z, 0.36, 0.15, 0.155, 0.05);
  const hood = box(x - 0.06, y - 0.175, z, 0.43, 0.025, 0.19, 0.015);
  const barrel = Math.max(cylinder(y, x - 0.4, z, 0.125, 0.08, 0.02), 0.085 - r - 2 * (0.42 - x));
  const glass = Math.hypot((x - 0.4) * 1.6, r) - 0.07;
  const neck = bar(x, y, z, [-0.12, -0.1, 0], [-0.3, -0.38, 0], 0.09, 0.09);
  const foot = cylinder(x + 0.34, y + 0.43, z, 0.15, 0.03, 0.012);
  return Math.min(body, hood, barrel, glass, neck, foot);
}

// a graduate's cap: a square board on its corner over the cap, and a tassel off the front corner
function mortarboard(x, y, z) {
  const across = (x + z) * Math.SQRT1_2;
  const along = (x - z) * Math.SQRT1_2;
  const r = Math.hypot(x, z);
  const band = Math.max(r - 0.27 - 0.12 * (0.12 - y), Math.abs(y + 0.02) - 0.15);
  const cord = Math.min(
    bar(x, y, z, [0, 0.16, 0.0], [0.42, 0.14, 0.0], 0.035, 0.035),
    box(x - 0.43, y + 0.02, z, 0.018, 0.16, 0.018, 0.008),
  );
  return Math.min(
    box(across, y - 0.13, along, 0.4, 0.022, 0.4, 0.012),
    band * 0.9,
    cylinder(x, y - 0.165, z, 0.05, 0.025, 0.01),
    cord,
    cylinder(x - 0.43, y + 0.24, z, 0.05, 0.09, 0.02),
  );
}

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
  const die = box(x, y, z - 0.05, 0.16, 0.16, 0.06, 0.012);
  return Math.min(Math.max(body, -well), die, legs(x, y), legs(y, x));
}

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
function disc() {
  const positions = [];
  const normals = [];
  const triangles = [];
  const cy = Math.cos(DISC_FACE.yawDeg * DEG);
  const sy = Math.sin(DISC_FACE.yawDeg * DEG);
  const cl = Math.cos(DISC_FACE.leanDeg * DEG);
  const sl = Math.sin(DISC_FACE.leanDeg * DEG);
  // turned toward the light, then leaned back
  const faced = ([x, y, z]) => {
    const deep = -x * sy + z * cy;
    return [x * cy + z * sy, y * cl + deep * sl, -y * sl + deep * cl];
  };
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

// each object turned to show its designed side to the lens at yaw 0, from its pitch
const FIELDS = {
  drone: { field: tipped(turned(drone, 8), 10), pitchDeg: 60 },
  vlm: { field: turned(waypoint, -28), pitchDeg: 17 },
  flowcount: { field: turned(car, -3), pitchDeg: 12 },
  g1: { field: turned(humanoid, -120), pitchDeg: 10 },
  isaaclab: { field: turned(stairs, 15), pitchDeg: 12 },
  poker: { field: tipped(hand, -22), pitchDeg: 12 },
  chess: { field: turned(knight, -25), pitchDeg: 20 },
  planet: { field: planet, pitchDeg: 15 },
  denoise: { field: turned(tipped(ribbon, -25), -20), pitchDeg: 15 },
  compression: { field: turned(hourglass, -30), pitchDeg: 12 },
  railway: { field: turned(crossing, -6), pitchDeg: 10 },
  chemo: { field: turned(rolled(syringe, 15), -12), pitchDeg: 8 },
  pylon: { field: turned(pylon, 24), pitchDeg: 8 },
  camera: { field: turned(camera, -34), pitchDeg: 12 },
  cap: { field: turned(mortarboard, 20), pitchDeg: 24 },
  book: { field: turned(book, 18), pitchDeg: 42 },
  page: { field: tipped(turned(page, -24), -8), pitchDeg: 8 },
  peak: { field: peak, pitchDeg: 16 },
  chip: { field: tipped(turned(chip, -30), -8), pitchDeg: 14 },
};
// drawn as a mesh, normals and all
const MESHES = {
  desktop: { mesh: disc, pitchDeg: 10 },
  range: { mesh: range, pitchDeg: RANGE_PITCH_DEG, centered: true },
};
const SEAL = { field: seal, pitchDeg: 15 };

// thigh and calf angles in radians: one diagonal pair planted and pushing back, one swinging
const TROT = {
  FR: { thigh: 0.7, calf: -2.1 },
  RL: { thigh: 0.7, calf: -2.1 },
  FL: { thigh: 1.15, calf: -1.75 },
  RR: { thigh: 1.15, calf: -1.75 },
};
// each Go2's heading at yaw 0 from the lens toward +x, and how far its skin stands out in meters
const GO2 = {
  'go2-stand': { headDeg: -60, pitchDeg: 8, skinOut: 0.004 },
  // which keeps the trot's legs two squares thick in Work's slot
  go2: { pose: TROT, headDeg: 80, pitchDeg: 14, skinOut: 0.01 },
};

// the startup's two boxes
const BOX_PITCH_DEG = 15;

module.exports = { FIELDS, MESHES, SEAL, GO2, BOX_PITCH_DEG };
