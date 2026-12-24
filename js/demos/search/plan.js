// Draws the room as one robot knows it. A dot is a cell of open floor: small at first, larger once
// the robot has seen it, and lit while it is in view.
import { clamp, smoothstep, TAU } from '../../math.js';
import {
  between,
  CELLS,
  centers,
  floorCells,
  FURNITURE,
  HALF_FOV_RAD,
  openShare,
  pointAt,
  RANGE_M,
  ROOM_H_M,
  ROOM_W_M,
  sees,
  viewFrom,
  wrapAngle,
} from './room.js';

const DPR = Math.min(2, devicePixelRatio);
const UNSEEN_M = 0.01625;
const SEEN_M = 0.025;
const LIT_M = 0.05;
const LIT_ALPHA = 0.55;
const FAN_RAYS = 36;
const HATCH_PX = 3.5;

const CHAIR_M = 0.36;
const BELIEF_M = 0.66;
const RING_M = 0.5;
// half the length of a Go2's trunk, and what it may shrink to on a small plan
const TRUNK_M = 0.3762 / 2;
const TRUNK_MIN_PX = 4.5;
const TRUNK_HALF_W_PX = 1.6;
const FOOT_OUT_PX = 4.6;
const FOOT_PX = 1.25;

const BELIEF_ALPHA = 0.9;
const STALE_ALPHA = 0.5;
const STRUCK_ALPHA = 0.3;
const BELIEF_LINE_ALPHA = 0.5;
// a belief is struck out, held for a second, and faded
const STRIKE_S = 0.3;
const FADE_S = 0.8;
export const MARK_S = STRIKE_S + 1 + FADE_S;

// every plan has this size, and this many pixels to a meter
let width = 0; // 0 until the plans are laid out
let height = 0;
let scale = 0;
const xPx = x => x * scale;
const yPx = y => (y * height) / ROOM_H_M;
const toPx = ({ x, y }) => [xPx(x), yPx(y)];
const mix = (from, to, share) => from + (to - from) * share;

const forcedColors = matchMedia('(forced-colors: active)');
let chairColor = '';

// the whole floor lit, of which each plan shows the part in view
const lit = document.createElement('canvas').getContext('2d');

export const createPlan = (canvas, robot) => ({
  robot,
  ctx: canvas.getContext('2d'),
  // furniture and dots, touched up as the robot sees more
  floor: document.createElement('canvas').getContext('2d'),
  painted: new Uint8Array(CELLS),
  gaveUp: false,
  markAge: MARK_S,
});

function addDisc(path, x, y, r) {
  path.moveTo(x + r, y);
  path.arc(x, y, r, 0, TAU);
}

function addDot(path, cell, r) {
  // in the middle of a device pixel even the smallest dot is round
  const [x, y] = toPx(centers[cell]).map(px => (Math.floor(px * DPR) + 0.5) / DPR);
  addDisc(path, x, y, r * scale);
}

export function sizePlans(plans, w, h) {
  width = w;
  height = h;
  scale = width / ROOM_W_M;
  // forced colors repaint the page but not a canvas, so the drawing takes the color of the text
  const style = getComputedStyle(plans[0].ctx.canvas);
  const { color } = style;
  chairColor = forcedColors.matches ? color : style.getPropertyValue('--accent');
  for (const ctx of [lit, ...plans.flatMap(plan => [plan.ctx, plan.floor])]) {
    ctx.canvas.width = Math.round(width * DPR);
    ctx.canvas.height = Math.round(height * DPR);
    ctx.scale(DPR, DPR);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
  }
  const dots = new Path2D();
  for (const cell of floorCells) addDot(dots, cell, LIT_M);
  lit.fill(dots);
  plans.forEach(paintFloor);
}

function paintFurniture(ctx, box) {
  const left = Math.round(xPx(box.left));
  const top = Math.round(yPx(box.top));
  const w = Math.round(xPx(box.right)) - left;
  const h = Math.round(yPx(box.bottom)) - top;
  const hatching = new Path2D();
  for (let x = HATCH_PX - h; x < w; x += HATCH_PX) {
    hatching.moveTo(left + x, top + h);
    hatching.lineTo(left + x + h, top);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.clip();
  ctx.globalAlpha = 0.32;
  ctx.stroke(hatching);
  ctx.restore();
  ctx.globalAlpha = 0.6;
  ctx.strokeRect(left + 0.5, top + 0.5, w - 1, h - 1);
}

export function paintFloor(plan) {
  const { robot, floor, painted } = plan;
  floor.clearRect(0, 0, width, height);
  floor.globalAlpha = 0.3;
  floor.strokeRect(0.5, 0.5, width - 1, height - 1);
  for (const box of FURNITURE) paintFurniture(floor, box);
  const dots = new Path2D();
  for (const cell of floorCells) if (!robot.seen[cell]) addDot(dots, cell, UNSEEN_M);
  floor.globalAlpha = 1;
  floor.fill(dots);
  painted.fill(0);
  paintSeen(plan);
}

function paintSeen({ robot, floor, painted }) {
  const dots = new Path2D();
  for (const cell of floorCells) if (robot.seen[cell] && !painted[cell]) addDot(dots, cell, SEEN_M);
  floor.fill(dots);
  painted.set(robot.seen);
}

export function updatePlan(plan, atOnce) {
  const { robot, painted } = plan;
  const gaveUp = robot.struck || (robot.found && robot.belief >= 0);
  if (gaveUp !== plan.gaveUp) {
    plan.gaveUp = gaveUp;
    plan.markAge = atOnce ? MARK_S : 0;
  }
  const startedOver = floorCells.some(cell => painted[cell] && !robot.seen[cell]);
  if (startedOver) paintFloor(plan);
  else paintSeen(plan);
}

// what the camera sees: a fan of rays, and two at each corner to give it a sharp shadow
function viewPath(view) {
  const angles = [];
  for (let i = 0; i <= FAN_RAYS; i++) {
    angles.push(-HALF_FOV_RAD + (2 * HALF_FOV_RAD * i) / FAN_RAYS);
  }
  for (const box of view.blockers) {
    for (const x of [box.left, box.right]) {
      for (const y of [box.top, box.bottom]) {
        const angle = wrapAngle(Math.atan2(y - view.y, x - view.x) - view.heading);
        if (Math.abs(angle) < HALF_FOV_RAD) angles.push(angle - 1e-4, angle + 1e-4);
      }
    }
  }
  angles.sort((a, b) => a - b);
  const path = new Path2D();
  path.moveTo(...toPx(view));
  for (const angle of angles) {
    const share = openShare(view, pointAt(view, view.heading + angle, RANGE_M));
    path.lineTo(...toPx(pointAt(view, view.heading + angle, RANGE_M * share)));
  }
  return path;
}

function drawTrail(ctx, trail, x, y) {
  const path = new Path2D();
  for (const spot of trail) path.lineTo(...toPx(spot));
  path.lineTo(x, y);
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 1.7;
  ctx.lineCap = 'round';
  ctx.setLineDash([0, 4]);
  ctx.stroke(path);
  ctx.restore();
}

// a belief that the robot has given up stays on its plan, dimmer, until the next search
function drawBelief({ robot, ctx, markAge }, robotX, robotY) {
  const { belief, struck, found, revises } = robot;
  if (belief < 0 || (found && revises && !struck)) return;
  const strike = struck ? smoothstep(0, STRIKE_S, markAge) : 0;
  let fade = 0;
  if (struck) fade = smoothstep(MARK_S - FADE_S, MARK_S, markAge);
  else if (found) fade = smoothstep(0, FADE_S, markAge);

  const [x, y] = toPx(centers[belief]);
  const half = (BELIEF_M * scale) / 2;
  const dx = x - robotX;
  const dy = y - robotY;
  const from = (RING_M * scale) / Math.hypot(dx, dy);
  const to = 1 - half / Math.max(Math.abs(dx), Math.abs(dy));
  if (from < to) {
    ctx.globalAlpha = BELIEF_LINE_ALPHA * (1 - Math.max(strike, fade));
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(robotX + dx * from, robotY + dy * from);
    ctx.lineTo(robotX + dx * to, robotY + dy * to);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.globalAlpha = mix(BELIEF_ALPHA, struck ? STRUCK_ALPHA : STALE_ALPHA, fade);
  const side = 2 * half - 1;
  ctx.strokeRect(Math.round(x - half) + 0.5, Math.round(y - half) + 0.5, side, side);
  if (!struck) return;
  const left = x - half - 3;
  const bottom = y + half + 3;
  const reach = (2 * half + 6) * strike;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left + reach, bottom - reach);
  ctx.stroke();
}

function drawRobot(ctx, { faced }, x, y, heading) {
  const inner = RING_M * scale;
  const outer = inner + Math.max(2, 0.12 * scale);
  const dim = new Path2D();
  const bright = new Path2D();
  faced.forEach((isFaced, bin) => {
    const angle = (bin * TAU) / faced.length;
    const tick = isFaced ? bright : dim;
    tick.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
    tick.lineTo(x + Math.cos(angle) * outer, y + Math.sin(angle) * outer);
  });
  ctx.globalAlpha = 0.3;
  ctx.stroke(dim);
  ctx.globalAlpha = 1;
  ctx.stroke(bright);

  const half = Math.max(TRUNK_M * scale, TRUNK_MIN_PX);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.fillRect(-half, -TRUNK_HALF_W_PX, 2 * half, 2 * TRUNK_HALF_W_PX);
  const feet = new Path2D();
  for (const along of [-0.72 * half, 0.72 * half]) {
    for (const across of [-FOOT_OUT_PX, FOOT_OUT_PX]) addDisc(feet, along, across, FOOT_PX);
  }
  ctx.fill(feet);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(inner - 3, 0);
  ctx.lineTo(outer + 3, 0);
  ctx.stroke();
  ctx.restore();
}

export function drawPlan(plan, stepShare, chair, hintBox) {
  if (!width) return;
  const { robot, ctx, floor } = plan;
  const { before } = robot;
  const heading = mix(before.heading, robot.heading, stepShare);
  const view = viewFrom({ ...between(before, robot, stepShare), heading });
  const [x, y] = toPx(view);

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(floor.canvas, 0, 0, width, height);
  ctx.save();
  ctx.clip(viewPath(view));
  ctx.globalAlpha = sees(view, chair) ? 1 : LIT_ALPHA;
  ctx.drawImage(lit.canvas, 0, 0, width, height);
  ctx.restore();
  drawTrail(ctx, robot.trail, x, y);

  // the hint and the robot stand on blank floor
  if (hintBox) ctx.clearRect(...hintBox);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(x, y, RING_M * scale - 1, 0, TAU);
  ctx.fill();
  ctx.restore();

  // color marks the chair, and where the robot thinks it is
  ctx.save();
  ctx.fillStyle = chairColor;
  ctx.strokeStyle = chairColor;
  drawBelief(plan, x, y);
  const [chairX, chairY] = toPx(chair);
  const side = CHAIR_M * scale;
  ctx.globalAlpha = 1;
  ctx.fillRect(chairX - side / 2, chairY - side / 2, side, side);
  ctx.restore();
  drawRobot(ctx, robot, x, y, heading);
}

// the free place nearest the chair or, with none close by, above or below it and over the trail
export function hintSpot({ robot }, w, h, chair) {
  const gap = ({ left, top }, spot) => {
    const [x, y] = toPx(spot);
    return Math.hypot(Math.max(left - x, 0, x - left - w), Math.max(top - y, 0, y - top - h));
  };
  const isFree = ({ left, top, away }) =>
    away >= (CHAIR_M * scale) / 2 + 6 &&
    gap({ left, top }, robot) > (RING_M + 0.15) * scale &&
    FURNITURE.every(
      box =>
        left + w + 4 < xPx(box.left) ||
        left - 4 > xPx(box.right) ||
        top + h + 4 < yPx(box.top) ||
        top - 4 > yPx(box.bottom),
    );
  const isOffTrail = place => robot.trail.every(spot => gap(place, spot) >= 6);

  const around = [];
  const column = [];
  const add = (places, left, top) => places.push({ left, top, away: gap({ left, top }, chair) });
  for (let top = 8; top + h <= height - 8; top += 4) {
    add(column, clamp(xPx(chair.x) - w / 2, 8, width - 8 - w), top);
    for (let left = 8; left + w <= width - 8; left += 4) add(around, left, top);
  }
  const byDistance = places => places.sort((a, b) => a.away - b.away);
  return (
    byDistance(around).find(
      place => place.away <= width / 4 && isFree(place) && isOffTrail(place),
    ) ??
    byDistance(column).find(isFree) ?? { left: 8, top: 8 }
  );
}
