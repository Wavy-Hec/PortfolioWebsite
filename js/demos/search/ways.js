// The room from above once the chair is found: the visitor's way bright, the robots' ways dim, the
// spot in the note struck out and the chair. The ways draw themselves in, all at the same speed.
import { TAU } from '../../math.js';
import { centers, distance, floorCells, FURNITURE, ROOM_W_M } from './room.js';

const GROUND = '#07060c';
const CHAIR_M = 0.4;
const NOTE_M = 0.66;
const START_M = 0.16;

// the points every `gap` meters along a way, up to `far` meters of it
function along(way, gap, far) {
  const points = [];
  let walked = 0;
  let next = 0;
  for (let i = 1; i < way.length && next <= far; i++) {
    const [from, to] = [way[i - 1], way[i]];
    const leg = distance(from, to);
    for (; next <= Math.min(walked + leg, far); next += gap) {
      const share = leg && (next - walked) / leg;
      points.push({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share });
    }
    walked += leg;
  }
  return points;
}

export const lengthOf = way =>
  way.slice(1).reduce((sum, spot, i) => sum + distance(way[i], spot), 0);

export function drawWays(canvas, { way, others, note, chair }, far) {
  const width = canvas.clientWidth;
  if (!width) return;
  const dpr = Math.min(2, devicePixelRatio);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
  const ctx = canvas.getContext('2d');
  const scale = canvas.width / ROOM_W_M;
  const style = getComputedStyle(canvas);
  const colorOf = name => style.getPropertyValue(name);

  // a square of a side in meters, or at least so many CSS px, at a spot
  const square = ({ x, y }, side, leastPx = 0) => {
    const px = Math.round(Math.max(side * scale, leastPx * dpr));
    ctx.fillRect(Math.round(x * scale - px / 2), Math.round(y * scale - px / 2), px, px);
  };

  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = colorOf('--fog');
  for (const cell of floorCells) square(centers[cell], 0.04, 1);
  ctx.fillStyle = colorOf('--sq-dim');
  for (const { left, top, right, bottom } of FURNITURE) {
    for (let x = left + 0.08; x < right; x += 0.16) {
      for (let y = top + 0.08; y < bottom; y += 0.16) square({ x, y }, 0.08, 2);
    }
  }

  ctx.fillStyle = colorOf('--sq-mid');
  ctx.globalAlpha = 0.55;
  for (const other of others) {
    for (const spot of along(other, 0.2, far)) square(spot, 0.07, 2);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = colorOf('--sq-bright');
  for (const spot of along(way, 0.14, far)) square(spot, 0.1, 3);
  // where the visit began
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 1.5 * dpr;
  ctx.beginPath();
  ctx.arc(way[0].x * scale, way[0].y * scale, START_M * scale + 2 * dpr, 0, TAU);
  ctx.stroke();

  const accent = colorOf('--accent');
  ctx.strokeStyle = accent;
  const half = (NOTE_M / 2) * scale;
  const [x, y] = [note.x * scale, note.y * scale];
  ctx.strokeRect(x - half, y - half, 2 * half, 2 * half);
  ctx.beginPath();
  ctx.moveTo(x - 1.4 * half, y + 1.4 * half);
  ctx.lineTo(x + 1.4 * half, y - 1.4 * half);
  ctx.stroke();
  ctx.fillStyle = accent;
  square(chair, CHAIR_M, 8);
}
