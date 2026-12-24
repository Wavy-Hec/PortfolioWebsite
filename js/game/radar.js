import { reducedMotion } from '../frames.js';
import {
  addLine,
  clipTo,
  ctx,
  dim,
  drawText,
  fillBox,
  grey,
  navy,
  newLayer,
  paper,
  silver,
  steel,
  strokeCorners,
} from './canvas.js';
import { COLS, isFloor, ROWS, TILE, W } from './grid.js';
import { game, isHunted } from './state.js';

const LEFT = 6; // px of the stage
const TOP = 5;
const WIDTH = 90;
const HEIGHT = 54;
const SCALE = WIDTH / W;

let map = null;
let opacity = 1;

export function prepareRadar() {
  const layer = newLayer(WIDTH, HEIGHT);
  const size = TILE * SCALE;
  fillBox(layer, 'rgb(8 16 30 / 0.72)', 0, 0, WIDTH, HEIGHT);
  for (let tile = 0; tile < COLS * ROWS; tile++) {
    if (isFloor(tile)) continue;
    const x = (tile % COLS) * size;
    const y = Math.floor(tile / COLS) * size;
    fillBox(layer, steel(0.42), x, y, size + 0.5, size + 0.5);
    if (isFloor(tile - COLS)) fillBox(layer, silver(0.7), x, y, size + 0.5, 1);
  }
  map = layer.canvas;
}

const isUnderRadar = ({ x, y }) =>
  x > LEFT - 12 && x < LEFT + WIDTH + 12 && y > TOP - 12 && y < TOP + HEIGHT + 14;
const toRadar = ({ x, y }) => [LEFT + x * SCALE, TOP + y * SCALE];
const drawDot = (color, x, y) => fillBox(ctx, color, x - 1.5, y - 1.5, 3, 3);

function drawWatcher(watcher, cone, dot) {
  const { facing, fov, range } = watcher;
  const [x, y] = toRadar(watcher);
  ctx.fillStyle = cone;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, range * SCALE, facing - fov / 2, facing + fov / 2);
  ctx.fill();
  drawDot(dot, x, y);
}

function drawExit() {
  if (!reducedMotion.matches && Math.sin(game.elapsed * 6) <= -0.3) return;
  const [x, y] = toRadar(game.exit);
  drawDot(silver(), x, y);
  ctx.strokeStyle = silver(0.55);
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 3.5, y - 3.5, 7, 7);
}

function drawPlayer() {
  const { player } = game;
  const [x, y] = toRadar(player);
  const dx = Math.cos(player.facing);
  const dy = Math.sin(player.facing);
  drawDot(silver(), x, y);
  ctx.strokeStyle = silver();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  addLine(ctx, x + dx * 3, y + dy * 3, x + dx * 7, y + dy * 7);
  ctx.stroke();
}

function drawPicture() {
  ctx.drawImage(map, LEFT, TOP, WIDTH, HEIGHT);
  for (const guard of game.guards) {
    if (guard.down) continue;
    if (guard.seeing) drawWatcher(guard, paper(0.28), paper());
    else drawWatcher(guard, steel(0.22), steel());
  }
  for (const camera of game.cameras) drawWatcher(camera, grey(0.16), grey());
  if (game.hasIntel) drawExit();
  drawPlayer();
}

function drawJam() {
  const frame = reducedMotion.matches ? 0 : Math.floor(game.elapsed * 16);
  for (let y = 0; y < HEIGHT; y += 2) {
    const value = Math.sin((y + frame * 7) * 12.9898) * 43758.5453;
    const noise = value - Math.floor(value);
    fillBox(ctx, steel((0.04 + noise * 0.2).toFixed(2)), LEFT, TOP + y, WIDTH, 2);
  }
  const x = LEFT + WIDTH / 2;
  const y = TOP + HEIGHT / 2;
  fillBox(ctx, 'rgb(5 9 18 / 0.75)', x - 22, y - 6, 44, 12);
  ctx.fillStyle = silver();
  drawText('JAMMED', x, y + 0.5, { bold: true });
}

export function drawRadar(wide) {
  const walkers = [game.player, ...game.guards.filter(guard => !guard.down)];
  const goal = walkers.some(isUnderRadar) ? 0.3 : 1;
  opacity = reducedMotion.matches ? goal : opacity + (goal - opacity) * 0.25;
  ctx.globalAlpha = opacity;

  fillBox(ctx, navy(0.6), LEFT - 4, TOP - 4, WIDTH + 8, HEIGHT + 8);
  ctx.strokeStyle = steel(0.18);
  ctx.lineWidth = 3;
  ctx.strokeRect(LEFT - 3.5, TOP - 3.5, WIDTH + 7, HEIGHT + 7);
  clipTo(ctx, LEFT, TOP, WIDTH, HEIGHT, isHunted() ? drawJam : drawPicture);

  ctx.strokeStyle = isHunted() ? silver(0.7) : steel(0.5);
  ctx.lineWidth = 1;
  ctx.strokeRect(LEFT + 0.5, TOP + 0.5, WIDTH - 1, HEIGHT - 1);
  ctx.strokeStyle = silver(0.55);
  strokeCorners(LEFT - 4, TOP - 4, LEFT + WIDTH + 4, TOP + HEIGHT + 4, 8);
  if (wide) {
    ctx.fillStyle = dim();
    drawText('RADAR', LEFT + WIDTH + 9, TOP + HEIGHT + 1, { align: 'left', baseline: 'bottom' });
  }
  ctx.globalAlpha = 1;
}
