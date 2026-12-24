import { reducedMotion } from '../frames.js';
import { TAU } from '../math.js';
import {
  addLine,
  black,
  ctx,
  drawText,
  fillBox,
  grey,
  METAL,
  navy,
  paper,
  radialGradient,
  silver,
  steel,
  strokeCircle,
} from './canvas.js';
import { rayEnd } from './grid.js';
import {
  BOX_SPRITE,
  GUARD_DOWN_SPRITE,
  GUARD_HOT_SPRITES,
  GUARD_SPRITES,
  PLAYER_SPRITES,
} from './sprites.js';
import { game, isHunted } from './state.js';

const TURN_STEP = TAU / 8; // keeps the pixel art crisp
const RAYS = 20;

function drawShadow(x, y) {
  ctx.fillStyle = black(0.35);
  ctx.beginPath();
  ctx.ellipse(x, y + 10, 9, 3.5, 0, 0, TAU);
  ctx.fill();
}

function drawSprite(sprite, x, y, angle = 0, bob = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.round(angle / TURN_STEP) * TURN_STEP);
  ctx.translate(0, bob);
  ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
  ctx.restore();
}

function drawWalker([standing, striding], { x, y, facing, moving, walk }) {
  const strides = moving && Math.floor(walk / Math.PI) % 2 === 1;
  const bob = moving && !reducedMotion.matches ? Math.sin(walk) * 1.2 : 0;
  drawShadow(x, y);
  drawSprite(strides ? striding : standing, x, y, facing + TAU / 4, bob);
}

export function drawPlayer() {
  const { player } = game;
  if (player.boxed) {
    drawShadow(player.x, player.y);
    drawSprite(BOX_SPRITE, player.x, player.y);
  } else {
    drawWalker(PLAYER_SPRITES, player);
  }
}

export function drawCone({ x, y, facing, fov, range, seeing, suspicion }) {
  const hot = seeing || isHunted();
  let color = steel;
  let edge = 0.3;
  if (hot) {
    color = paper;
    edge = 0.6;
  } else if (suspicion || game.phase === 'caution') {
    color = grey;
    edge = 0.45;
  }
  if (seeing && !reducedMotion.matches) edge = 0.45 + 0.3 * Math.abs(Math.sin(game.elapsed * 9));

  const from = facing - fov / 2;
  const to = facing + fov / 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i <= RAYS; i++) {
    const end = rayEnd(x, y, from + fov * (i / RAYS), range);
    ctx.lineTo(end.x, end.y);
  }
  ctx.closePath();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = radialGradient(ctx, x, y, 4, range, [
    [0, color(0.3)],
    [0.5, color(hot ? 0.11 : 0.09)],
    [1, color(0)],
  ]);
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 1;
  ctx.strokeStyle = color(edge);
  if (color === steel) ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = color(0.14);
  strokeCircle(x, y, range * 0.5, from, to);
  strokeCircle(x, y, range - 1.5, from, to);
  ctx.restore();

  ctx.strokeStyle = color(seeing ? 0.5 : 0.15);
  const ahead = rayEnd(x, y, facing, range);
  ctx.beginPath();
  addLine(ctx, x, y, ahead.x, ahead.y);
  ctx.stroke();
}

export function drawCamera({ x, y, facing, seeing }) {
  ctx.save();
  ctx.translate(x, y);
  fillBox(ctx, METAL.side, -2, -12, 4, 8);
  fillBox(ctx, METAL.edge, -3, -13, 6, 2);
  ctx.rotate(facing);
  ctx.fillStyle = METAL.front;
  ctx.strokeStyle = seeing ? paper() : METAL.edge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-7, -4);
  ctx.lineTo(5, -4);
  ctx.lineTo(8, -2);
  ctx.lineTo(8, 2);
  ctx.lineTo(5, 4);
  ctx.lineTo(-7, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  fillBox(ctx, seeing ? paper() : silver(), 6, -1.5, 2, 3);
  ctx.restore();

  let lamp = Math.sin(game.elapsed * 6) > 0 ? steel() : steel(0.25);
  if (seeing) lamp = paper();
  fillBox(ctx, lamp, x - 1, y - 11, 2, 2);
}

function drawDownedGuard({ x, y, facing }) {
  drawShadow(x, y);
  drawSprite(GUARD_DOWN_SPRITE, x, y, facing + Math.PI);
  const bob = reducedMotion.matches ? 0 : Math.round(Math.sin(game.elapsed * 2.2) * 1.5);
  fillBox(ctx, navy(0.7), x + 6, y - 21 + bob, 15, 10);
  ctx.fillStyle = grey();
  drawText('zz', x + 8, y - 11 + bob, { size: 9, bold: true, align: 'left', baseline: 'bottom' });
}

function drawSuspicion({ x, y, suspicion }) {
  ctx.lineWidth = 3;
  ctx.strokeStyle = navy(0.65);
  strokeCircle(x, y - 24, 7);
  ctx.strokeStyle = suspicion < 0.7 ? grey() : paper();
  strokeCircle(x, y - 24, 7, -TAU / 4, -TAU / 4 + TAU * suspicion);
}

function markSize(age) {
  if (reducedMotion.matches || age >= 0.84) return 0.62;
  if (age < 0.14) return 1 + 1.6 * (1 - age / 0.14) ** 3;
  if (age < 0.64) return 1;
  return 0.62 + 0.38 * (1 - (age - 0.64) / 0.2) ** 2;
}

function drawMark({ x, y, mark, markedAt }) {
  const size = markSize(game.elapsed - markedAt);
  const width = 14 * size;
  const height = 18 * size;
  const left = x - width / 2;
  const top = y - 20 - height;
  fillBox(ctx, mark === '!' ? paper() : grey(), left, top, width, height);
  ctx.lineWidth = size < 0.8 ? 1.5 : 2;
  ctx.strokeStyle = mark === '!' ? steel() : paper();
  ctx.strokeRect(left, top, width, height);
  ctx.fillStyle = '#141416';
  drawText(mark, x, top + height / 2 + 1, { size: Math.round(14 * size), bold: true });
}

export function drawGuard(guard) {
  if (guard.down) {
    drawDownedGuard(guard);
    return;
  }
  drawWalker(guard.seeing || isHunted() ? GUARD_HOT_SPRITES : GUARD_SPRITES, guard);
  if (!isHunted() && guard.suspicion > 0.05 && guard.suspicion < 1) drawSuspicion(guard);
  if (guard.mark) drawMark(guard);
}
