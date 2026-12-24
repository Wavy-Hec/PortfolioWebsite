// Every object of the art but the robots, and how each is drawn. An object that moves is in parts,
// each with the pivot and the axis that js/art/motion.js moves it about.
import { clamp, DEG, TAU } from '../js/math.js';
import { decimate } from './solids-decimate.js';
import {
  bar,
  beveled,
  box,
  cone,
  cylinder,
  extrude,
  hash3,
  noise3,
  polygon,
  rolled,
  roundRect,
  shifted,
  tipped,
  turned,
} from './solids-fields.js';
import { dot, merged, rotate } from './solids-mesh.js';
import { polygonize } from './solids-surface.js';
import { disc, range, RANGE_PITCH_DEG, unitBox } from './solids-triangles.js';

// index.html's #seal as a coin with the H and the L cut through it. The symbol is 64 units across and
// the coin about 2, with y up
const fromSymbol = points => points.map((value, i) => (i % 2 ? 32 - value : value - 32) / 30);
const SEAL_RIM = fromSymbol(
  [
    [32.4, 2.2, 48.6, 1.3, 62.6, 14.6, 62, 31.4],
    [62, 31.4, 61.5, 47.9, 49.2, 61.4, 32.6, 62],
    [32.6, 62, 16, 62.6, 2.2, 49.4, 2, 32.8],
    [2, 32.8, 1.8, 16.6, 16, 3, 32.4, 2.2],
  ].flatMap(bezier),
);
const SEAL_LETTERS = [
  [14.2, 14.4, 23, 14, 23.6, 50.2, 14.6, 50.6],
  [22, 29.2, 32.6, 28.8, 32.8, 36, 22.2, 36.4],
  [31.4, 14.2, 40.4, 13.8, 40.8, 42.6, 51.6, 42.2, 52, 49.6, 31.8, 50.6],
].map(fromSymbol);

// 24 points along a cubic Bézier curve
function bezier([x0, y0, x1, y1, x2, y2, x3, y3]) {
  return Array.from({ length: 24 }, (_, k) => {
    const t = k / 24;
    const u = 1 - t;
    const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3];
  }).flat();
}

function seal(x, y, z) {
  // the face is flat and the rim fully round, so it catches the light at the upper left
  const ROUND = 0.14;
  const coin = extrude(polygon(x, y, SEAL_RIM) + ROUND, z, 0) - ROUND;
  const letters = Math.min(...SEAL_LETTERS.map(letter => polygon(x, y, letter)));
  return Math.max(coin, -extrude(letters, z, 1));
}

// a quadrotor from above: a hub, and four arms out to a guard ring around each rotor
const ROTOR_AT = 0.3;
function drone(x, y, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const mx = ax - ROTOR_AT;
  const mz = az - ROTOR_AT;
  // along an arm, and across it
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
  field(x, y, z) {
    const mx = x - sx * ROTOR_AT;
    const mz = z - sz * ROTOR_AT;
    const along = (mx - mz) * Math.SQRT1_2;
    const across = (mx + mz) * Math.SQRT1_2;
    return box(along, y + 0.01, across, 0.1, 0.014, 0.024, 0.008);
  },
  pivot: [sx * ROTOR_AT, 0, sz * ROTOR_AT],
  most: 100,
}));

// a map's waypoint pin: a heavy teardrop with a small hole through its head. It leans back on its tip,
// in a flat ring wider than its head
const PIN_HEAD_AT = 0.7;
const PIN = [0, 0.02];
for (let k = 0; k <= 32; k++) {
  const angle = (-24.3 + (228.6 * k) / 32) * DEG;
  PIN.push(0.28 * Math.cos(angle), PIN_HEAD_AT + 0.28 * Math.sin(angle));
}
const pin = tipped((x, y, z) => {
  const hole = Math.hypot(x, y - PIN_HEAD_AT) - 0.075;
  return beveled(Math.max(polygon(x, y, PIN), -hole), z, 0.06, 0.04);
}, -25);
const goal = (x, y, z) => roundRect(Math.hypot(x, z) - 0.38, y - 0.03, 0.06, 0.03, 0.012);

// a toy hatchback, its nose toward +x
const CABIN = [-0.47, 0.35, 0.19, 0.35, 0, 0.56, -0.44, 0.56];
const WINDOW = [-0.385, 0.4, 0.095, 0.4, -0.005, 0.51, -0.385, 0.51];
const CAR_LEAN = [Math.cos(12 * DEG), Math.sin(12 * DEG)];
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
// the corners of the box a tracker draws around the car, leaning back as the car's sides do
const BRACKET_ARM = 0.16;
const BRACKET_HALF = 0.04;
function brackets(x, y, z) {
  const cx = Math.abs(x) - 0.63;
  const cy = Math.abs(y) - 0.38;
  return Math.min(
    box(cx + BRACKET_ARM / 2, cy, z, BRACKET_ARM / 2, BRACKET_HALF, BRACKET_HALF, 0.01),
    box(cx, cy + BRACKET_ARM / 2, z, BRACKET_HALF, BRACKET_ARM / 2, BRACKET_HALF, 0.01),
  );
}

// a hand of three cards fanned about a point below them. A large diamond is cut through the front
// one, and a small one in two of its corners
const CARD = [0.16, 0.26];
const FAN_DEG = 20;
const FAN_PIVOT_Y = -0.86;
const card = (x, y, z) => beveled(roundRect(x, y, ...CARD, 0.035), z, 0.05, 0.08);
function frontCard(x, y, z) {
  const corner = [Math.abs(x + Math.sign(y) * 0.1), Math.abs(y) - 0.18];
  return Math.max(
    card(x, y, z),
    (1 - Math.abs(x) / 0.09 - Math.abs(y) / 0.135) * 0.05,
    (1 - corner[0] / 0.025 - Math.abs(corner[1]) / 0.035) * 0.02,
  );
}
const cardBehind = side => ({
  field: shifted(rolled(shifted(card, 0, -FAN_PIVOT_Y, 0), FAN_DEG * side), 0, FAN_PIVOT_Y, -0.08),
  pivot: [0, FAN_PIVOT_Y, -0.08],
  axis: [0, 0, 1],
  most: 300,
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

// a small planet with raised land, a tilted ring, and a moon that runs round in the gap between them
const ring = rolled(
  tipped((x, y, z) => roundRect(Math.hypot(x, z) - 0.45, y, 0.05, 0.03, 0.012), 12),
  14,
);
// the ring's axis, which the moon turns about
const RING_UP = [Math.sin(-14 * DEG), Math.cos(14 * DEG) * Math.cos(12 * DEG), Math.sin(12 * DEG)];
const MOON_OUT = [-0.355, 0, 0];
const MOON_AT = MOON_OUT.map((value, axis) => value - dot(MOON_OUT, RING_UP) * RING_UP[axis]);
const moon = (x, y, z) => Math.hypot(x - MOON_AT[0], y - MOON_AT[1], z - MOON_AT[2]) - 0.043;
function globe(x, y, z) {
  const n =
    noise3(x * 7 + 3.1, y * 7 + 1.7, z * 7 + 4.3) * 0.75 +
    noise3(x * 16 + 1, y * 16 + 2, z * 16 + 3) * 0.25;
  const land = n > 0.5 ? 0.028 * (n - 0.5) : 0;
  return Math.hypot(x, y, z) - 0.29 - land;
}

// an autoencoder's layers: wide, narrowing to the code, wide again
const LAYERS = [0.62, 0.42, 0.22, 0.42, 0.62].map((half, k) => ({
  field: (x, y, z) => box(x, y - 0.66 + 0.33 * k, z, half, 0.1, half, 0.03),
  most: 260,
}));

// a railway crossing's crossbuck on its post, with a pair of lamps, over a short piece of track. The
// sign leans back past the lens's pitch, so its face catches the light
const SIGN_TIP_DEG = -15;
const LAMP_AT = [0.215, 0.262];
const BOARDS = [33, -33].map(deg => [Math.cos(deg * DEG), Math.sin(deg * DEG)]);
const crossbuck = tipped((x, y, z) => {
  const boards = BOARDS.map(([c, s], k) => {
    const by = y - 0.66;
    const board = roundRect(c * x + s * by, -s * x + c * by, 0.48, 0.1, 0.015);
    return beveled(board, z - 0.07 - 0.05 * k, 0.06, 0.055);
  });
  return Math.min(
    ...boards,
    box(x, y - 0.37, z, 0.075, 0.33, 0.06, 0.012),
    box(x, y - LAMP_AT[1], z, 0.2, 0.032, 0.04, 0.012),
  );
}, SIGN_TIP_DEG);
function crossing(x, y, z) {
  const tie = x - 0.26 * clamp(Math.round(x / 0.26), -1, 1);
  return Math.min(
    crossbuck(x, y, z),
    box(x, y - 0.115, Math.abs(z) - 0.1, 0.36, 0.035, 0.04, 0.02),
    box(tie, y - 0.04, z, 0.07, 0.04, 0.17, 0.02),
  );
}
const lamp = side => ({
  field: tipped(
    (x, y, z) => cylinder(x - side * LAMP_AT[0], z - 0.07, y - LAMP_AT[1], 0.1, 0.06, 0.02),
    SIGN_TIP_DEG,
  ),
  most: 150,
});

// a syringe along x, its needle toward +x, with its plunger and a drop at the needle's tip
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

// a power line's tower: four legs that lean in to the top, two pairs of arms, and braces
const PYLON_BRACES = [
  [-0.23, 0.02, 0.17, 0.3],
  [0.23, 0.02, -0.17, 0.3],
  [-0.17, 0.3, 0.12, 0.54],
  [0.17, 0.3, -0.12, 0.54],
];
// how high each pair of arms is, and how far it reaches
const PYLON_ARMS = [
  [0.6, 0.42],
  [0.84, 0.32],
];
function pylon(x, y, z) {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  // a leg's distance from the middle at this height
  const lean = 0.25 - 0.2 * clamp(y / 0.98);
  return Math.min(
    box(ax - lean, y - 0.49, az - lean, 0.034, 0.49, 0.034, 0.01),
    ...PYLON_BRACES.map(([x0, y0, x1, y1]) =>
      bar(x, y, az, [x0, y0, lean], [x1, y1, lean], 0.036, 0.04),
    ),
    ...PYLON_ARMS.flatMap(([height, half]) => {
      const arm = polygon(ax, y - height, [0, -0.045, half, -0.012, half, 0.03, 0, 0.085]);
      const insulator = cylinder(ax - half + 0.035, y - height + 0.075, z, 0.032, 0.06, 0.01);
      return [extrude(arm, z, 0.05) - 0.008, insulator];
    }),
  );
}
const beacon = (x, y, z) => box(x, y - 1.02, z, 0.06, 0.055, 0.06, 0.03);

// a security camera, its hood out over the lens toward +x, and the wall bracket it turns on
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

// two of those cameras on a pole, the upper looking out to the right and the lower to the left
const MAST_SCALE = 0.78;
const MAST_CAMERAS = [
  [0.02, 0.88, 0.05, -44],
  [-0.02, 0.44, 0.05, -160],
].map(([ax, ay, az, deg]) => {
  const small = (x, y, z) =>
    camera((x - 0.12) / MAST_SCALE, y / MAST_SCALE, z / MAST_SCALE) * MAST_SCALE;
  return {
    field: shifted(turned(rolled(small, -5), deg), ax, ay, az),
    pivot: [ax, ay, az],
    most: 520,
  };
});
const mast = (x, y, z) =>
  Math.min(
    cylinder(x, y - 0.54, z + 0.14, 0.055, 0.56, 0.02),
    cylinder(x, y, z + 0.14, 0.2, 0.035, 0.015),
  );

// a wall of nine monitors on a stand, its sides drawn in toward the lens. The coordinator is in the
// middle, and round it, from the upper left, is what each agent watches
const MONITORS = [
  [0, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
  [-1, 0],
].map(([column, row]) => {
  const monitor = (x, y, z) => {
    const frame = box(x, y, z, 0.158, 0.122, 0.035, 0.02);
    const screen = Math.max(roundRect(x, y, 0.134, 0.098, 0.01), 0.018 - z);
    return Math.max(frame, -screen);
  };
  return {
    field: shifted(
      turned(monitor, -24 * column),
      0.338 * column,
      0.272 * row,
      0.075 * Math.abs(column),
    ),
    most: 170,
  };
});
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
const tassel = (x, y, z) =>
  Math.min(
    box(x - 0.43, y + 0.02, z, 0.018, 0.16, 0.018, 0.008),
    cylinder(x - 0.43, y + 0.24, z, 0.05, 0.09, 0.02),
  );

// a column of text on a book's page: lines 0.115 apart
function textAt(x, z) {
  const line = Math.abs(((((z + 0.3) % 0.115) + 0.115) % 0.115) - 0.0575) - 0.017;
  return Math.max(line, Math.abs(x - 0.27) - 0.15, Math.abs(z) - 0.27);
}
// an open book over its cover, its pages curving up from the spine, with text cut into them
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
  const text = Math.max(textAt(ax, z), swell * 0.75 + 0.02 - y);
  return Math.min(Math.max(pages * 0.8, -text), cover * 0.9);
}
// the leaf that turns lies on the right-hand page, in two flat halves hinged where the page swells
const LEAF = [
  [0, 0.062],
  [0.25, 0.168],
  [0.49, 0.11],
];
const leaf = k => {
  const [a, b] = [LEAF[k], LEAF[k + 1]];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [ex, ey] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  return {
    field(x, y, z) {
      const along = (x - a[0]) * ex + (y - a[1]) * ey - length / 2;
      const across = (y - a[1]) * ex - (x - a[0]) * ey;
      return Math.max(box(along, across, z, length / 2 + 0.004, 0.009, 0.33, 0.004), -textAt(x, z));
    },
    pivot: [...a, 0],
    axis: [0, 0, 1],
    on: k,
    most: 150,
  };
};

// a printed page with one corner folded, a name and lines cut through it
const PAGE = [-0.37, -0.5, 0.37, -0.5, 0.37, 0.3, 0.17, 0.5, -0.37, 0.5];
const PAGE_FOLD = [0.17, 0.5, 0.17, 0.3, 0.37, 0.3];
const PAGE_LINES = [
  [-0.12, 0.31, 0.16, 0.05],
  [0, 0.1, 0.26, 0.032],
  [-0.05, -0.06, 0.21, 0.032],
  [0, -0.22, 0.26, 0.032],
  [-0.09, -0.38, 0.17, 0.032],
];
function page(x, y, z) {
  const words = Math.min(
    ...PAGE_LINES.map(([cx, cy, halfX, halfY]) => roundRect(x - cx, y - cy, halfX, halfY, 0.01)),
  );
  const sheet = extrude(Math.max(polygon(x, y, PAGE), -words), z, 0.035) - 0.012;
  const fold = extrude(polygon(x, y, PAGE_FOLD), z - 0.06, 0.025) - 0.008;
  return Math.min(sheet, fold);
}

// a mountain with two lower ones before it, each a few flat faces that lean in to its top
function mountain(x, y, z, { at: [cx, cz], height, width, turn, faces }) {
  let out = -Infinity;
  for (let k = 0; k < faces; k++) {
    const angle = turn + (TAU * k) / faces;
    const reach = width * (0.82 + 0.36 * hash3(k, faces, 5));
    const along = (x - cx) * Math.cos(angle) + (z - cz) * Math.sin(angle);
    const steep = Math.hypot(1, height / reach);
    out = Math.max(out, (y - height + (along * height) / reach) / steep);
  }
  return out;
}
function peak(x, y, z) {
  const range = Math.min(
    mountain(x, y, z, { at: [-0.05, -0.05], height: 0.86, width: 0.42, turn: 0.5, faces: 6 }),
    mountain(x, y, z, { at: [0.3, 0.02], height: 0.52, width: 0.34, turn: 1.1, faces: 5 }),
    mountain(x, y, z, { at: [-0.36, 0.08], height: 0.42, width: 0.3, turn: 0.2, faces: 5 }),
  );
  return Math.max(range, -y, Math.hypot(x * 0.82, z) - 0.56);
}

// a processor on its corner: a square package with three legs to a side, and its die raised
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

// a barcode as a comic has it: the main bars, the guards at either end longer than the rest, and to
// the right the small ones that name the issue. Each is given by its middle and its width
const GUARDS = [-1.68, -1.4, 0.38, 0.66].map(at => [at, 0.14]);
const MAIN_BARS = [
  [-0.98, 0.36],
  [-0.54, 0.16],
  [-0.09, 0.28],
];
const SMALL_BARS = [
  [1.12, 0.14],
  [1.46, 0.26],
  [1.8, 0.14],
];
const barsOf = (list, middle, half) => (x, y, z) =>
  Math.min(...list.map(([at, wide]) => box(x - at, y - middle, z, wide / 2, half, 0.05, 0.01)));
const guards = barsOf(GUARDS, 0, 1.15);
const longBars = barsOf(MAIN_BARS, 0.12, 1.03);
const mainBars = (x, y, z) => Math.min(guards(x, y, z), longBars(x, y, z));
const smallBars = barsOf(SMALL_BARS, -0.22, 0.75);

// a basketball hoop: the board, the rim, the net and a ball over them
const BOARD_Z = -0.45;
const boardFrame = (x, y, half, high, wide) =>
  Math.max(roundRect(x, y, half, high, 0.03), -roundRect(x, y, half - wide, high - wide, 0.01));
function backboard(x, y, z) {
  const frame = boardFrame(x, y - 0.4, 0.8, 0.5, 0.11);
  const square = boardFrame(x, y - 0.26, 0.29, 0.22, 0.09);
  return Math.min(
    extrude(Math.min(frame, square), z - BOARD_Z, 0.05),
    box(x, y, z - BOARD_Z - 0.09, 0.12, 0.06, 0.1, 0.01),
  );
}
const rim = (x, y, z) => Math.hypot(Math.hypot(x, z) - 0.33, y) - 0.045;
// strings that cross one another on their way down and in
const NET_DEEP = 0.62;
const NET_STRINGS = 8;
function net(x, y, z) {
  const down = clamp(-y / NET_DEEP);
  const r = 0.32 - 0.13 * down;
  const away = Math.hypot(x, z) - r;
  const strings = [1, -1].map(way => {
    const at = (NET_STRINGS * (Math.atan2(z, x) + 0.8 * way * down)) / TAU;
    return Math.hypot((0.85 * (at - Math.round(at)) * TAU * r) / NET_STRINGS, away) - 0.028;
  });
  return Math.max(...[Math.min(...strings), y, -y - NET_DEEP]);
}
const BALL_Y = 0.62;
function ball(x, y, z) {
  const up = y - BALL_Y;
  const seams = [x, up, Math.hypot(Math.abs(x) - 0.27, up) - 0.2];
  const cut = Math.min(...seams.map(Math.abs)) < 0.022 ? 0.03 : 0;
  return Math.hypot(x, up, z) - 0.24 + cut;
}

// a robot's gripper, its two bent fingers around a cube
const CUBE_Y = -0.56;
const wrist = (x, y, z) =>
  Math.min(cylinder(x, y - 0.86, z, 0.16, 0.2, 0.03), cylinder(x, y - 0.53, z, 0.37, 0.14, 0.04));
const finger = side => ({
  field: (x, y, z) =>
    Math.min(
      bar(side * x, y, z, [0.3, 0.42, 0], [0.64, 0.02, 0], 0.17, 0.22),
      bar(side * x, y, z, [0.64, 0.02, 0], [0.37, -0.44, 0], 0.15, 0.22),
    ),
  pivot: [0.3 * side, 0.42, 0],
  axis: [0, 0, side],
  most: 260,
});
const cube = turned((x, y, z) => box(x, y - CUBE_Y, z, 0.235, 0.235, 0.235, 0.025), 28);

// a speech bubble with seven words in it, a block for each
const WORD_COUNT = 7;
function bubble(x, y, z) {
  const tail = polygon(x, y, [-0.75, -0.3, -0.2, -0.3, -0.85, -0.95]);
  const outside = Math.min(roundRect(x, y - 0.28, 1.25, 0.66, 0.3), tail);
  return extrude(Math.max(outside, -roundRect(x, y - 0.28, 1.1, 0.51, 0.18)), z, 0.1);
}
const WORDS = Array.from({ length: WORD_COUNT }, (_, k) => ({
  field: (x, y, z) => box(x - 0.29 * (k - 3), y - 0.28, z, 0.095, 0.27, 0.08, 0.02),
  most: 60,
}));

// a comic with a burst at its corner, and a gap in the cover around that
const BURST_AT = [0.42, 0.5];
const starPoints = (count, inner, outer) =>
  Array.from({ length: 2 * count }, (_, k) => {
    // points of uneven length
    const r = (k % 2 ? inner : outer) * (1 + 0.1 * Math.sin(5.1 * k + 0.6));
    const angle = (Math.PI * (k + 0.5)) / count;
    return [r * Math.cos(angle), r * Math.sin(angle)];
  }).flat();
const BURST = starPoints(8, 0.32, 0.6);
const BURST_GAP = starPoints(8, 0.41, 0.69);
function comic(x, y, z) {
  const [cx, cy] = [x + 0.18, y + 0.1];
  const title = roundRect(cx, cy - 0.42, 0.45, 0.045, 0.005);
  const frame = Math.abs(roundRect(cx, cy + 0.18, 0.4, 0.44, 0.02)) - 0.028;
  const cover = Math.max(roundRect(cx, cy, 0.54, 0.8, 0.02), -title, -frame);
  const gap = polygon(x - BURST_AT[0], y - BURST_AT[1], BURST_GAP);
  return Math.max(extrude(cover, z, 0.09) - 0.004, -gap);
}
const burst = (x, y, z) =>
  beveled(polygon(x - BURST_AT[0], y - BURST_AT[1], BURST), z - 0.06, 0.11, 0.05);

// a martial artist's jacket, and over it the belt with its two ends hanging from the knot
const BELT_Y = -0.1;
const JACKET = [
  -0.21, 0.98, -0.62, 0.88, -1.08, 0.24, -0.78, 0.02, -0.55, 0.3, -0.6, -0.92, 0.6, -0.92, 0.55,
  0.3, 0.78, 0.02, 1.08, 0.24, 0.62, 0.88, 0.21, 0.98, 0, 0.4,
];
const BELT_ENDS = [
  [-0.06, -0.28, 0.14, -0.28, 0.44, -0.86, 0.2, -0.97],
  [0.06, -0.28, -0.14, -0.28, -0.4, -0.97, -0.17, -1.03],
];
// the jacket is cut away under the belt, a little wider than that is
const UNDER_ENDS = [
  [-0.1, -0.2, 0.2, -0.2, 0.52, -1, 0.12, -1],
  [0.1, -0.2, -0.2, -0.2, -0.5, -1, -0.1, -1],
];
function jacket(x, y, z) {
  const collar = bar(Math.abs(x), y, 0, [0.4, 0.95, 0], [0.03, 0.2, 0], 0.06, 1);
  const cuts = [
    collar,
    roundRect(x, y - BELT_Y, 0.8, 0.185, 0.01),
    ...UNDER_ENDS.map(end => polygon(x, y, end)),
  ];
  return extrude(Math.max(polygon(x, y, JACKET), -Math.min(...cuts)), z, 0.1) - 0.004;
}
function belt(x, y, z) {
  const middle = [x, y - BELT_Y - 0.01];
  const band = extrude(roundRect(x, y - BELT_Y, 0.64, 0.125, 0.02), z - 0.04, 0.12) - 0.004;
  const knot = beveled(roundRect(...middle, 0.18, 0.165, 0.05), z - 0.14, 0.12, 0.05);
  return Math.min(Math.max(band, -roundRect(...middle, 0.235, 0.215, 0.05)), knot);
}
const beltEnd = points => ({
  field: (x, y, z) => extrude(polygon(x, y, points), z - 0.08, 0.07) - 0.004,
  pivot: [0, BELT_Y, 0.08],
  axis: [0, 0, 1],
  most: 140,
});

// pitchDeg: how far down the lens looks at it
// rollDeg, turnDeg, tipDeg: the turns, in that order, that show its designed side at yaw 0
// field, or mesh: how it is drawn, if it is in one piece
// parts: its pieces, if they move. Each turns about its axis at its pivot, or slides along it, and
//   goes along with the first part or the one it is on. An upright axis is not turned with the object
// most: the triangles of an object or a part, at most, to keep the file small
// centered: placed by the middle of its own box, not fitted to the boxes the site shows it in
export const SHAPES = {
  drone: {
    pitchDeg: 60,
    turnDeg: 8,
    tipDeg: 10,
    parts: [{ field: drone, most: 1300 }, ...ROTORS],
  },
  vlm: {
    pitchDeg: 17,
    turnDeg: -28,
    parts: [
      { field: goal, most: 500 },
      { field: pin, most: 1000 },
    ],
  },
  multicam: { pitchDeg: 10, turnDeg: 8, parts: [{ field: mast, most: 260 }, ...MAST_CAMERAS] },
  compression: { pitchDeg: 12, turnDeg: -30, parts: LAYERS },
  railway: {
    pitchDeg: 10,
    turnDeg: -6,
    parts: [{ field: crossing, most: 1400 }, lamp(-1), lamp(1)],
  },
  chemo: {
    pitchDeg: 8,
    rollDeg: 15,
    turnDeg: -12,
    parts: [
      { field: syringe, most: 1100 },
      { field: plunger, axis: [1, 0, 0], most: 420 },
      { field: drop, pivot: NEEDLE_TIP, axis: [0, -1, 0], upright: true, most: 80 },
    ],
  },
  flowcount: {
    pitchDeg: 12,
    turnDeg: -3,
    parts: [
      { field: car, most: 1440 },
      { field: shifted(tipped(brackets, -12), 0, 0.28, 0), pivot: [0, 0.28, 0], most: 260 },
    ],
  },
  poker: {
    pitchDeg: 12,
    tipDeg: -22,
    parts: [{ field: frontCard, most: 900 }, cardBehind(-1), cardBehind(1)],
  },
  chess: { pitchDeg: 20, turnDeg: -25, field: knight, most: 1700 },
  planet: {
    pitchDeg: 15,
    parts: [
      { field: ring, most: 500 },
      { field: globe, most: 1000 },
      { field: moon, axis: RING_UP, most: 100 },
    ],
  },
  pylon: {
    pitchDeg: 8,
    turnDeg: 24,
    parts: [
      { field: pylon, most: 1640 },
      { field: beacon, most: 60 },
    ],
  },
  camera: {
    pitchDeg: 12,
    turnDeg: -34,
    parts: [
      { field: bracket, most: 260 },
      { field: camera, pivot: [-0.12, -0.1, 0], most: 1300 },
    ],
  },
  swarm: { pitchDeg: 8, turnDeg: -24, parts: [{ field: stand, most: 180 }, ...MONITORS] },
  cap: {
    pitchDeg: 24,
    turnDeg: 20,
    parts: [
      { field: mortarboard, most: 1200 },
      { field: tassel, pivot: [0.43, 0.14, 0], axis: [0, 0, 1], most: 160 },
    ],
  },
  book: { pitchDeg: 42, turnDeg: 18, parts: [{ field: book, most: 1500 }, leaf(0), leaf(1)] },
  page: { pitchDeg: 8, turnDeg: -24, tipDeg: -8, field: page, most: 1700, centered: true },
  peak: { pitchDeg: 16, field: peak, most: 1700, centered: true },
  chip: {
    pitchDeg: 14,
    turnDeg: -30,
    tipDeg: -8,
    parts: [
      { field: chip, most: 1620 },
      { field: die, most: 80 },
    ],
  },
  barcode: {
    pitchDeg: 6,
    turnDeg: -14,
    parts: [
      { field: mainBars, most: 900 },
      { field: smallBars, most: 240 },
    ],
  },
  hoop: {
    pitchDeg: 14,
    turnDeg: -20,
    parts: [
      { field: backboard, most: 420 },
      { field: rim, most: 300 },
      { field: net, most: 900 },
      { field: ball, pivot: [0, BALL_Y, 0], axis: [0, -1, 0], upright: true, most: 700 },
    ],
  },
  gripper: {
    pitchDeg: 12,
    turnDeg: -20,
    parts: [
      { field: wrist, most: 560 },
      finger(-1),
      finger(1),
      { field: cube, pivot: [0, CUBE_Y, 0], most: 150 },
    ],
  },
  bubble: { pitchDeg: 8, turnDeg: -16, parts: [{ field: bubble, most: 700 }, ...WORDS] },
  comic: {
    pitchDeg: 8,
    turnDeg: -16,
    parts: [
      { field: comic, most: 700 },
      { field: burst, pivot: [...BURST_AT, 0.06], axis: [0, 0, 1], most: 420 },
    ],
  },
  dobok: {
    pitchDeg: 8,
    turnDeg: -10,
    parts: [{ field: jacket, most: 760 }, { field: belt, most: 420 }, ...BELT_ENDS.map(beltEnd)],
  },
  desktop: {
    pitchDeg: 10,
    turnDeg: -24,
    tipDeg: -8,
    mesh: disc,
    parts: [{ axis: [0, 0, 1] }],
  },
  range: { pitchDeg: RANGE_PITCH_DEG, mesh: range, centered: true },
  // the startup docks the seal by the middle of its box
  seal: { pitchDeg: 15, field: seal, most: 1700, centered: true },
  tower: { pitchDeg: 15, mesh: unitBox, centered: true },
};

export function shapeMesh(shape) {
  const { mesh, parts = [], rollDeg = 0, turnDeg = 0, tipDeg = 0 } = shape;
  const turnedPoint = ([x, y, z]) => {
    [x, y] = rotate(x, y, rollDeg);
    [z, x] = rotate(z, x, turnDeg);
    [y, z] = rotate(y, z, tipDeg);
    return [x, y, z];
  };
  const joints = parts.map(({ pivot = [0, 0, 0], axis = [0, 1, 0], upright, on = 0 }) => ({
    on,
    pivot: turnedPoint(pivot),
    axis: upright ? axis : turnedPoint(axis),
  }));
  if (mesh) {
    const { positions, normals, triangles } = mesh();
    return {
      positions: positions.map(turnedPoint),
      normals: normals.map(turnedPoint),
      triangles,
      groups: positions.map(() => 0),
      joints,
    };
  }
  const meshes = (shape.field ? [shape] : parts).map(({ field, most }) =>
    decimate(polygonize(tipped(turned(rolled(field, rollDeg), turnDeg), tipDeg)), most),
  );
  return { ...merged(meshes), joints };
}
