// Draws the kicks as thick bones in squares on a floor of 1 m tiles, seen a little from above, and the
// line of the body's height under each.
import { clamp, DEG } from '../../math.js';
import { BONES, POINTS } from './data.js';
import { CLIP_S, heightAt } from './motion.js';

const TILT = 17 * DEG;
const ROBOT_M = 1.32;
// what a panel must hold, in meters: the width of the kick, and floor to the top of the highest jump
const WIDE_M = 1.7;
const TALL_M = 2.5;
const FLOOR_M = 1.05;
const FLOOR_DOT_M = 0.125;
// the floor lies this far above the lower edge, so that its near tiles fit
const UNDER_M = 0.3;
// the lowest and highest the body's height line shows, in centimeters
const TRACE_CM = [60, 165];
const TRACE_PITCH = 3;

// half the thickness of a bone in meters, by the parts it joins
const THICK = [
  [/pelvis chest/, 0.095],
  [/hip.*knee/, 0.068],
  [/hip/, 0.075],
  [/knee.*ankle/, 0.054],
  [/toe/, 0.045],
  [/elbow.*hand/, 0.037],
  [/shoulder.*elbow/, 0.043],
  [/./, 0.048],
];
const at = name => 3 * POINTS.indexOf(name);
const CAPSULES = [
  ...BONES.map(([a, b]) => [at(a), at(b), THICK.find(([parts]) => parts.test(`${a} ${b}`))[1]]),
  [at('head'), at('head'), 0.105],
];

// tones from the back to the front: shadow and floor, then a body's far, middle and near parts
const FLOOR = 1;
const SHADOW = 2;
const FAR = 3;
const SIDES = [0, 0.48, 0.6, 0.7, 0.8, 0.86];

// the grid of squares over the whole stage
export function createGrid(width, height, panels) {
  const k = Math.min(height / TALL_M, width / panels / WIDE_M);
  const pitch = Math.max(3, Math.round(k / 32));
  const cols = Math.ceil(width / pitch);
  const rows = Math.ceil(height / pitch);
  const tone = new Uint8Array(cols * rows);
  const depth = new Float32Array(cols * rows);
  return { width, height, panels, k, pitch, cols, rows, tone, depth };
}

// how far above the lower edge the floor under a body is, in pixels
const groundOf = ({ height, k }) => height - UNDER_M * k;
export const robotMarkY = grid => groundOf(grid) - ROBOT_M * Math.cos(TILT) * grid.k;

function mark(grid, x, y, tone) {
  const col = Math.floor(x / grid.pitch);
  const row = Math.floor(y / grid.pitch);
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return;
  grid.tone[row * grid.cols + col] = tone;
}

// calls fn for every cell whose middle is within r of the line from a to b, with the share of the way
// along it and the distance as a share of r
function eachCell(grid, [ax, ay], [bx, by], r, squash, fn) {
  const { pitch, cols, rows } = grid;
  const dx = bx - ax;
  const dy = (by - ay) / squash;
  const length = dx * dx + dy * dy || 1;
  const bottom = Math.min(rows - 1, Math.floor((Math.max(ay, by) + r * squash) / pitch));
  const right = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + r) / pitch));
  for (
    let row = Math.max(0, Math.floor((Math.min(ay, by) - r * squash) / pitch));
    row <= bottom;
    row++
  ) {
    for (let col = Math.max(0, Math.floor((Math.min(ax, bx) - r) / pitch)); col <= right; col++) {
      const x = (col + 0.5) * pitch - ax;
      const y = ((row + 0.5) * pitch - ay) / squash;
      const share = clamp((x * dx + y * dy) / length);
      const away = Math.hypot(x - share * dx, y - share * dy) / r;
      if (away <= 1) fn(row * cols + col, share, away);
    }
  }
}

// one kick in the panel around the middle x: its floor, its shadow and its body, turned by yaw
function drawPanel(grid, pose, middle, yaw) {
  const { k, width, panels } = grid;
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const [rise, lean] = [Math.cos(TILT), Math.sin(TILT)];
  const ground = groundOf(grid);
  const half = width / panels / 2 - 5;
  // the camera follows the pelvis, so the tiles pass under it
  const [px, py] = [pose[0] / 100, pose[1] / 100];
  // meters right of the middle, away from the eye, and up
  const turn = (x, y, z) => [cos * (x - px) + sin * (y - py), cos * (y - py) - sin * (x - px), z];
  const project = ([u, away, z]) => [middle + u * k, ground - (z * rise + away * lean) * k];

  // every other tile is dotted
  const first = m => Math.ceil((m - FLOOR_M) / FLOOR_DOT_M) * FLOOR_DOT_M;
  for (let x = first(px); x <= px + FLOOR_M; x += FLOOR_DOT_M) {
    for (let y = first(py); y <= py + FLOOR_M; y += FLOOR_DOT_M) {
      if ((Math.floor(x) + Math.floor(y)) & 1 || Math.hypot(x - px, y - py) > FLOOR_M) continue;
      const [sx, sy] = project(turn(x, y, 0));
      if (Math.abs(sx - middle) < half) mark(grid, sx, sy, FLOOR);
    }
  }

  const points = i => turn(pose[i] / 100, pose[i + 1] / 100, pose[i + 2] / 100);
  const bones = CAPSULES.map(([a, b, r]) => [points(a), points(b), r]);
  for (const [a, b, r] of bones) {
    const onFloor = ([u, away]) => project([u, away, 0]);
    eachCell(grid, onFloor(a), onFloor(b), r * k, lean * 1.6, i => {
      grid.tone[i] = SHADOW;
    });
  }
  for (const [a, b, r] of bones) {
    eachCell(grid, project(a), project(b), r * k, 1, (i, share, away) => {
      const behind = a[1] + (b[1] - a[1]) * share;
      // round, so that where two bones cross, the nearer one is in front
      const surface = behind - r * Math.sqrt(1 - away * away);
      if (surface >= grid.depth[i]) return;
      grid.depth[i] = surface;
      const front = behind < -0.09 ? 2 : behind < 0.09 ? 1 : 0;
      // the rim is a step darker, which keeps crossing limbs apart
      grid.tone[i] = Math.max(FAR, FAR + front - (away > 0.72 ? 1 : 0));
    });
  }
}

function fillSquare(path, x, y, side) {
  path.rect(x - side / 2, y - side / 2, side, side);
}

// inks: the colors of the floor, the shadow, and a body's far, middle and near parts
export function paintStage(ctx, grid, poses, yaw, inks) {
  const { width, height, pitch, cols, tone, depth } = grid;
  tone.fill(0);
  depth.fill(Infinity);
  const wide = width / poses.length;
  poses.forEach((pose, i) => drawPanel(grid, pose, wide * (i + 0.5), yaw));

  const paths = SIDES.map(() => new Path2D());
  const y = robotMarkY(grid);
  for (let x = 2; x < width; x += 3 * pitch) fillSquare(paths[FLOOR], x, y, 0.4 * pitch);
  tone.forEach((t, i) => {
    if (!t) return;
    const x = ((i % cols) + 0.5) * pitch;
    fillSquare(paths[t], x, (Math.floor(i / cols) + 0.5) * pitch, SIDES[t] * pitch);
  });
  ctx.clearRect(0, 0, width, height);
  [inks.floor, inks.shadow, inks.far, inks.middle, inks.near].forEach((ink, i) => {
    ctx.fillStyle = ink;
    ctx.fill(paths[FLOOR + i]);
  });
}

// the body's height through the clip: lit up to second t, faint after it
export function paintTrace(ctx, width, height, kick, t, inks) {
  const [low, high] = TRACE_CM;
  const rows = Math.floor(height / TRACE_PITCH);
  const cols = Math.floor(width / TRACE_PITCH);
  const rowAt = second =>
    Math.round((rows - 2) * clamp((heightAt(kick, second) - low) / (high - low)));
  const [dim, lit, head] = [new Path2D(), new Path2D(), new Path2D()];
  const square = (path, col, row, side) =>
    fillSquare(path, (col + 0.5) * TRACE_PITCH, height - (row + 0.5) * TRACE_PITCH, side);
  let last = rowAt(0);
  for (let col = 0; col < cols; col++) {
    const second = (col / (cols - 1)) * CLIP_S;
    const row = rowAt(second);
    // no gaps where the height changes fast
    const from = row > last ? last + 1 : row < last ? last - 1 : row;
    for (let r = Math.min(from, row); r <= Math.max(from, row); r++) {
      square(second <= t ? lit : dim, col, r, 2);
    }
    last = row;
  }
  square(head, Math.round((t / CLIP_S) * (cols - 1)), rowAt(t), 5);
  ctx.clearRect(0, 0, width, height);
  for (const [path, ink] of [
    [dim, inks.floor],
    [lit, inks.middle],
    [head, inks.near],
  ]) {
    ctx.fillStyle = ink;
    ctx.fill(path);
  }
}
