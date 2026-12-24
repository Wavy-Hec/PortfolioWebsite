// The sketch: the Go2's skeleton from its left, over a ground line that passes at its speed. Behind
// it stands the robot itself (model.js), or where the art cannot run its outline, dotted.
import { clamp, smoothstep, TAU } from '../../math.js';
import { DOTTED, fit } from './canvas.js';
import { jointsOf, legs, robot } from './gait.js';
import {
  BODY_H,
  BODY_L,
  CAMERA,
  FOOT_R,
  GROUND_Y,
  HIP_DROP,
  HIP_X,
  IMU,
  LIDAR,
  NOSE,
} from './go2.js';
import { createModel } from './model.js';
import { tags } from './tags.js';

const sketch = document.querySelector('.drive .sketch');
const canvas = sketch.querySelector('canvas');
const ctx = canvas.getContext('2d');
const [headTag, imuTag, lengthsTag, motorsTag] = tags;

// seconds after it comes into view, the skeleton has drawn itself and walks, and the tags are there
export const DRAWN_S = 1.2;
export const TAGGED_S = 1.5;

const HEAD = [
  [-NOSE + 0.03, -0.055],
  [-NOSE, -0.03],
  [-NOSE + 0.01, 0.08],
  [-NOSE + 0.05, 0.1],
  [-BODY_L / 2 + 0.02, 0.03],
  [-BODY_L / 2 + 0.02, -0.052],
];
const HEAD_TOP = 0.08; // at the top of a bob
const TICK_M = 0.25;
// without the robot behind them the far legs stand a little back, so that both pairs can be read
const FAR_BEHIND = 0.018;

let width = 0; // 0 until it is laid out
let height = 0;
// px for a meter, and where the middle of a standing robot's trunk is
let scale = 0;
let cx = 0;
let cy = 0;
let groundHalf = 0;
let phone = false;
let ink = '';
let groundInk = null;
let model = null;

const px = (x, y) => [cx + x * scale, cy + y * scale];

function placeTags() {
  for (const tag of tags) {
    const { el, left, at } = tag;
    el.classList.toggle('left', left && !phone);
    if (phone) {
      el.style.left = '';
      el.style.top = '';
      continue;
    }
    const w = el.offsetWidth;
    const x = clamp(cx + at[0] * scale - (left ? w : 0), 0, width - 8 - w);
    const y = cy + at[1] * scale;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    tag.from = [left ? x + w + 3 : x - 3, y + el.offsetHeight / 2];
  }
}

// the canvas covers no more than what is drawn: the ground, the robot over it and the leader lines
function fitCanvas() {
  const ends = phone ? [] : tags.map(tag => tag.from);
  const xs = [cx - groundHalf * scale, cx + groundHalf * scale, ...ends.map(([x]) => x)];
  const ys = [cy - HEAD_TOP * scale, cy + GROUND_Y * scale + 9, ...ends.map(([, y]) => y)];
  const left = Math.max(0, Math.floor(Math.min(...xs)) - 4);
  const top = Math.max(0, Math.floor(Math.min(...ys)) - 4);
  const w = Math.min(width, Math.ceil(Math.max(...xs)) + 4) - left;
  const h = Math.min(height, Math.ceil(Math.max(...ys)) + 4) - top;
  Object.assign(canvas.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${w}px`,
    height: `${h}px`,
  });
  fit(ctx, ink, w, h, left, top);
  ctx.lineJoin = 'round';
  groundInk = ctx.createLinearGradient(cx - groundHalf * scale, 0, cx + groundHalf * scale, 0);
  groundInk.addColorStop(0, 'transparent');
  groundInk.addColorStop(0.12, ink);
  groundInk.addColorStop(0.88, ink);
  groundInk.addColorStop(1, 'transparent');
}

function placeModel() {
  model.place(width, height, scale, ...px(0, HIP_DROP));
}

export function layoutSketch(color) {
  phone = matchMedia('(max-width: 720px)').matches;
  ink = color;
  const box = sketch.getBoundingClientRect();
  width = Math.round(box.width);
  height = Math.round(box.height);
  // the robot is about 0.76 m long and 0.43 m tall. On a phone its longest stride just fits
  scale = phone ? width / 0.93 : Math.min((width * 0.6) / 0.76, (height * 0.66) / 0.43);
  cx = width / 2;
  // the ground line is on the center of a pixel, so that it stays one pixel wide
  cy = Math.round(height * 0.3 + GROUND_Y * scale) + 0.5 - GROUND_Y * scale;
  groundHalf = Math.min(0.5, width / 2 / scale);
  placeTags();
  fitCanvas();
  if (model) placeModel();
}

export async function bringModel(onLost) {
  model = await createModel(sketch);
  if (!model) return;
  model.onLost(onLost);
  placeModel();
}

export function dropModel() {
  model?.remove();
  model = null;
}

function stroke(alpha, lineWidth, dash = []) {
  ctx.globalAlpha = alpha;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash(dash);
  ctx.stroke();
}

// the first share of a line, from 0 to 1
function line(a, b, share) {
  if (share <= 0) return;
  ctx.moveTo(...a);
  ctx.lineTo(a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share);
}

function ring([x, y], r) {
  if (r <= 0) return;
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, TAU);
}

function capsule(a, b, r) {
  const tilt = Math.atan2(b[1] - a[1], b[0] - a[0]);
  ctx.moveTo(a[0] - r * Math.sin(tilt), a[1] + r * Math.cos(tilt));
  ctx.arc(...a, r, tilt + Math.PI / 2, tilt - Math.PI / 2);
  ctx.arc(...b, r, tilt - Math.PI / 2, tilt + Math.PI / 2);
  ctx.closePath();
}

function drawGround(shown) {
  const y = cy + GROUND_Y * scale;
  ctx.beginPath();
  ctx.moveTo(cx - groundHalf * scale, y);
  ctx.lineTo(cx + groundHalf * scale, y);
  const { travel } = robot;
  for (let k = Math.ceil((-groundHalf - travel) / TICK_M); k * TICK_M + travel < groundHalf; k++) {
    const x = cx + (k * TICK_M + travel) * scale;
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + (k % 4 ? 4 : 8));
  }
  ctx.strokeStyle = groundInk;
  stroke(0.3 * shown, 1);
  ctx.strokeStyle = ink;
}

const sensorAt = ([ahead, over]) => px(-ahead, robot.trunkY + HIP_DROP - over);

// the camera joined to the LiDAR under the chin, and the IMU
function drawSensors(shown) {
  const lidar = sensorAt(LIDAR);
  ctx.beginPath();
  line(sensorAt(CAMERA), lidar, 1);
  ring(lidar, 4.5);
  stroke(shown * (0.6 + 0.4 * headTag.glow), 1);
  const [x, y] = sensorAt(IMU);
  ctx.beginPath();
  ctx.rect(x - 5, y - 5, 10, 10);
  stroke(shown * (0.5 + 0.5 * imuTag.glow), 1);
  ctx.beginPath();
  ctx.arc(x, y, 1.5, 0, TAU);
  ctx.fill();
}

function outlineLeg({ top, knee, foot }, alpha) {
  ctx.beginPath();
  capsule(top, knee, 0.024 * scale);
  capsule(knee, foot, 0.017 * scale);
  stroke(alpha, 1, DOTTED);
  ctx.beginPath();
  ring(foot, FOOT_R * scale);
  stroke(alpha, 1);
}

function drawOutline([frontNear, rearNear, ...far], shown) {
  ctx.beginPath();
  for (const { top, knee, foot } of far) {
    capsule(top, knee, 0.022 * scale);
    capsule(knee, foot, 0.016 * scale);
  }
  stroke(0.22 * shown, 1, DOTTED);

  const corner = px(-BODY_L / 2, robot.trunkY - BODY_H / 2);
  ctx.beginPath();
  ctx.roundRect(...corner, BODY_L * scale, BODY_H * scale, 0.03 * scale);
  stroke(0.55 * shown * (1 + 0.5 * imuTag.glow), 1, DOTTED);

  ctx.beginPath();
  for (const [x, y] of HEAD) ctx.lineTo(...px(x, robot.trunkY + y));
  ctx.closePath();
  stroke(0.55 * shown * (1 + 0.7 * headTag.glow), 1, DOTTED);

  outlineLeg(frontNear, 0.5 * shown * (1 + 0.6 * lengthsTag.glow));
  outlineLeg(rearNear, 0.5 * shown);
}

function drawSkeleton(drawn, age) {
  ctx.beginPath();
  line(px(-HIP_X, robot.trunkY), px(HIP_X, robot.trunkY), smoothstep(0, 0.12, age));
  stroke(0.85, 1.5);
  // the legs follow one after the other
  drawn.forEach(({ name, near, hip, top, knee, foot }, k) => {
    const share = smoothstep(0.12 + k * 0.18, 0.36 + k * 0.18, age);
    if (share <= 0) return;
    // the leg that a tag points at glows most
    const lengths = name === 'FL' ? lengthsTag.glow : 0;
    const motors = name === 'RL' ? motorsTag.glow : motorsTag.glow / 2;
    ctx.beginPath();
    line(hip, top, smoothstep(0, 0.15, share));
    line(top, knee, smoothstep(0.1, 0.55, share));
    line(knee, foot, smoothstep(0.5, 1, share));
    stroke(near ? 0.95 : 0.42, (near ? 1.5 : 1) + lengths);
    const r = (near ? 4.5 : 3.5) + motors * 1.5;
    ctx.beginPath();
    ring(hip, r * smoothstep(0, 0.1, share));
    ring(top, r * 0.8 * smoothstep(0.15, 0.25, share));
    ring(knee, r * smoothstep(0.55, 0.65, share));
    stroke(Math.min(1, (near ? 0.95 : 0.5) * (1 + 0.4 * motors)), 1 + motors * 0.8);
  });
}

function drawLeaders([frontNear, rearNear], age) {
  const shown = smoothstep(DRAWN_S, TAGGED_S, age);
  if (phone || shown <= 0) return;
  const { top, knee } = frontNear;
  const thigh = [(top[0] + knee[0]) / 2, (top[1] + knee[1]) / 2];
  const ends = [sensorAt(CAMERA), sensorAt(IMU), thigh, rearNear.knee];
  tags.forEach(({ from, glow }, k) => {
    const [x, y] = ends[k];
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.lineTo(x, y);
    stroke(shown * (0.3 + 0.6 * glow), 1);
    const r = 2.5 + glow;
    ctx.globalAlpha = shown * (0.7 + 0.3 * glow);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  });
}

// a leg with its joints in px
function placeLeg(leg) {
  const { hip, top, knee, foot, lean } = jointsOf(leg);
  const behind = leg.near || model ? 0 : FAR_BEHIND;
  const at = ([x, y]) => px(x + behind, y);
  return { ...leg, lean, hip: at(hip), top: at(top), knee: at(knee), foot: at(foot) };
}

// age is in seconds since the sketch came into view
export function drawSketch(age) {
  if (!width) return;
  const shown = smoothstep(0.85, DRAWN_S, age);
  const drawn = legs.map(placeLeg);
  ctx.clearRect(0, 0, width, height);
  drawGround(shown);
  if (model) {
    const leans = Object.fromEntries(drawn.map(({ name, lean }) => [name, lean]));
    model.draw(leans, -robot.trunkY, shown);
  } else {
    drawOutline(drawn, shown);
  }
  drawSensors(shown);
  drawSkeleton(drawn, age);
  drawLeaders(drawn, age);
}
