// The dial beside the heading slider: the robot from above, turned as it stands, in a ring that
// marks the heading it holds and, hollow, one that waits for its tick. Straight ahead is up.
import { DEG, TAU } from '../../math.js';
import { DOTTED, fit } from './canvas.js';
import { BODY_L, BODY_W, HIP_X, KNEE_X, LEG_Y, NOSE } from './go2.js';

const dial = document.querySelector('.drive .dial');
const ctx = dial.getContext('2d');
let size = 0; // 0 until it is laid out
let drawn = '';

export function layoutDial(ink) {
  size = dial.clientWidth;
  fit(ctx, ink, size, size);
  drawn = '';
}

function drawRobot(yaw, center, scale) {
  ctx.save();
  ctx.translate(center, center);
  ctx.rotate(yaw * DEG);
  ctx.scale(scale, scale);
  ctx.lineWidth = 1 / scale;
  ctx.beginPath();
  ctx.rect(-BODY_W / 2, -BODY_L / 2, BODY_W, BODY_L);
  for (const y of [-HIP_X, HIP_X]) {
    for (const side of [-1, 1]) {
      ctx.moveTo((side * BODY_W) / 2, y);
      ctx.lineTo(side * LEG_Y, y);
      ctx.lineTo(side * LEG_Y, y + KNEE_X);
    }
  }
  ctx.stroke();
  // the head
  ctx.beginPath();
  ctx.moveTo(-0.038, -BODY_L / 2);
  ctx.lineTo(-0.026, -NOSE);
  ctx.lineTo(0.026, -NOSE);
  ctx.lineTo(0.038, -BODY_L / 2);
  ctx.fill();
  ctx.restore();
}

// headings in degrees to the right of straight ahead. Draws only when one has changed
export function drawDial(yaw, held, wanted) {
  const headings = `${yaw} ${held} ${wanted}`;
  if (!size || headings === drawn) return;
  drawn = headings;

  const center = Math.floor(size / 2) + 0.5;
  const radius = center - 8;
  const needle = radius * 0.76;
  const spoke = (deg, from, to) => {
    const [x, y] = [Math.sin(deg * DEG), -Math.cos(deg * DEG)];
    ctx.moveTo(center + from * x, center + from * y);
    ctx.lineTo(center + to * x, center + to * y);
  };
  // the corner of a square mark on the ring
  const markAt = (deg, side) => [
    Math.round(center + radius * Math.sin(deg * DEG) - side / 2),
    Math.round(center - radius * Math.cos(deg * DEG) - side / 2),
  ];
  ctx.clearRect(0, 0, size, size);
  ctx.lineWidth = 1;

  ctx.beginPath();
  ctx.arc(center, center, radius, 0, TAU);
  for (let deg = 0; deg < 360; deg += 90) spoke(deg, radius, radius + (deg ? 3 : 6));
  ctx.globalAlpha = 0.3;
  ctx.stroke();

  if (wanted !== held) {
    const [x, y] = markAt(wanted, 7);
    ctx.beginPath();
    spoke(wanted, needle, radius);
    ctx.setLineDash(DOTTED);
    ctx.globalAlpha = 0.72;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.clearRect(x, y, 7, 7);
    ctx.strokeRect(x + 0.5, y + 0.5, 6, 6);
  }

  ctx.globalAlpha = 0.85;
  // the rear knees, farthest from the center, reach 0.72 of the way to the ring
  drawRobot(yaw, center, (0.72 * radius) / Math.hypot(HIP_X + KNEE_X, LEG_Y));

  ctx.globalAlpha = 1;
  ctx.beginPath();
  spoke(held, needle, radius);
  ctx.stroke();
  ctx.fillRect(...markAt(held, 5), 5, 5);
}
