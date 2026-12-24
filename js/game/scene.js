// no shadowBlur, no filter, and only the vision cones make a gradient each frame
import { reducedMotion } from '../frames.js';
import {
  addLine,
  black,
  ctx,
  dim,
  drawText,
  fillBox,
  paper,
  radialGradient,
  silver,
  strokeCircle,
  strokeCorners,
} from './canvas.js';
import { parts } from './dialog.js';
import { drawCamera, drawCone, drawGuard, drawPlayer } from './figures.js';
import { createFloor, createGlints } from './floor.js';
import { centerOf, H, TILE, W } from './grid.js';
import { drawHud } from './hud.js';
import { drawRadar, prepareRadar } from './radar.js';
import { CARD_SPRITE } from './sprites.js';
import { game, isHunted, NOISE_S, PULSE_S } from './state.js';

const HUD_MIN_WIDTH = 520; // below it the HUD's text on the canvas is too small to read

const createGlow = (innerRadius, outerRadius, alpha) =>
  radialGradient(ctx, 0, 0, innerRadius, outerRadius, [
    [0, silver(alpha)],
    [1, silver(0)],
  ]);
const PLAYER_GLOW = createGlow(6, 130, 0.1);
const EXIT_GLOW = createGlow(3, 20, 1);
const INTEL_GLOW = createGlow(2, 18, 1);
const VIGNETTE = radialGradient(ctx, W / 2, H / 2, H * 0.32, H * 0.8, [
  [0, 'rgb(2 4 10 / 0)'],
  [1, 'rgb(2 4 10 / 1)'],
]);
const FOG = createFog();

let floor = null;
let glints = null;

function createFog() {
  const layer = document.createElement('canvas');
  layer.width = 192;
  layer.height = 64;
  const context = layer.getContext('2d');
  context.scale(1, 1 / 3);
  const fog = radialGradient(context, 96, 96, 4, 94, [
    [0, 'rgb(208 214 222 / 0.9)'],
    [0.55, 'rgb(208 214 222 / 0.35)'],
    [1, 'rgb(208 214 222 / 0)'],
  ]);
  fillBox(context, fog, 0, 0, 192, 192);
  return layer;
}

export function prepareScene() {
  floor = createFloor();
  glints = createGlints();
  prepareRadar();
}

function drawGlints() {
  const sway = reducedMotion.matches ? 0 : Math.sin(game.elapsed * 0.9) * 2;
  for (const [row, tiles] of game.level.map.entries()) {
    if (!tiles.includes('~')) continue;
    ctx.drawImage(glints, TILE - 4 + sway, row * TILE, W - 2 * TILE + 8, TILE);
  }
}

function drawGlow(gradient, radius, { x, y }) {
  ctx.save();
  ctx.translate(x, y);
  fillBox(ctx, gradient, -radius, -radius, 2 * radius, 2 * radius);
  ctx.restore();
}

function drawPlayerGlow() {
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(PLAYER_GLOW, 130, game.player);
  ctx.globalCompositeOperation = 'source-over';
}

function drawExit() {
  const { exit, hasIntel } = game;
  const wave = reducedMotion.matches ? 0 : Math.sin(game.elapsed * 4);
  if (hasIntel) {
    ctx.globalAlpha = 0.27 + 0.09 * wave;
    drawGlow(EXIT_GLOW, 20, exit);
    ctx.globalAlpha = 1;
  }
  const half = hasIntel ? 13 + 1.5 * wave : 13;
  ctx.strokeStyle = hasIntel ? silver() : dim(0.7);
  ctx.lineWidth = 2;
  strokeCorners(exit.x - half, exit.y - half, exit.x + half, exit.y + half, 6);
  ctx.fillStyle = hasIntel ? silver() : dim();
  drawText('EXIT', exit.x, exit.y, { size: 9 });
}

function drawIntel() {
  const { elapsed, intel } = game;
  const still = reducedMotion.matches;
  ctx.globalAlpha = still ? 0.45 : 0.425 + 0.125 * Math.sin(elapsed * 3);
  drawGlow(INTEL_GLOW, 18, intel);
  ctx.globalAlpha = 1;
  const bob = still ? 0 : Math.round(Math.sin(elapsed * 2.6) * 1.5);
  const { width, height } = CARD_SPRITE;
  fillBox(ctx, black(0.3), intel.x - 7, intel.y + 5, 14, 3);
  ctx.drawImage(CARD_SPRITE, intel.x - width / 2, intel.y - height / 2 + bob);
}

function drawNoise({ x, y, radius, age }) {
  const spread = age / NOISE_S;
  ctx.strokeStyle = `rgb(164 182 204 / ${0.5 * (1 - spread)})`;
  ctx.lineWidth = 1.5;
  strokeCircle(x, y, radius * spread);
  ctx.strokeStyle = `rgb(164 182 204 / ${0.3 * (1 - spread)})`;
  ctx.lineWidth = 1;
  strokeCircle(x, y, radius * spread * 0.65);
}

function drawPulse({ x, y, color, age }) {
  const spread = age / PULSE_S;
  ctx.strokeStyle = color((0.75 * (1 - spread)).toFixed(3));
  ctx.lineWidth = 2;
  strokeCircle(x, y, reducedMotion.matches ? 13 : 5 + spread * 15);
}

function drawLastKnown() {
  const { x, y } = centerOf(game.lastKnown);
  const still = reducedMotion.matches;
  const pulse = still ? 0.5 : 0.5 + 0.5 * Math.sin(game.elapsed * 5);
  const half = still ? 9 : 9 + (1 - pulse) * 3;
  ctx.strokeStyle = paper((0.3 + 0.35 * pulse).toFixed(3));
  ctx.lineWidth = 1.5;
  strokeCorners(x - half, y - half, x + half, y + half, 4);
  ctx.fillStyle = paper((0.45 + 0.35 * pulse).toFixed(3));
  drawText('!?', x, y, { size: 9, bold: true });
}

function drawShots() {
  for (const [i, { x, y, seeing }] of game.guards.entries()) {
    if (!seeing) continue;
    const flicker = 0.2 + 0.4 * Math.abs(Math.sin(game.elapsed * 47 + i * 2));
    ctx.strokeStyle = paper(reducedMotion.matches ? 0.5 : flicker.toFixed(3));
    ctx.lineWidth = 1;
    ctx.beginPath();
    addLine(ctx, x, y, game.player.x, game.player.y);
    ctx.stroke();
    fillBox(ctx, paper(0.95), x - 2, y - 2, 4, 4);
  }
}

function drawFog() {
  const time = reducedMotion.matches ? 0 : game.elapsed;
  for (let i = 0; i < 5; i++) {
    const x = ((i * 211 + time * (10 + i * 4)) % (W + 300)) - 260;
    const y = 18 + i * 74 + Math.sin(time * 0.35 + i * 1.7) * 10;
    ctx.globalAlpha = i % 2 ? 0.14 : 0.1;
    ctx.drawImage(FOG, x, y, 320, 96);
  }
  ctx.globalAlpha = 1;
}

function drawSpray() {
  const time = game.elapsed;
  const gust = 0.5 + 0.5 * Math.sin(time * 0.55);
  const drops = 8 + Math.round(gust * gust * 34);
  ctx.strokeStyle = paper(0.25);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < drops; i++) {
    const speed = 260 + (i % 5) * 40;
    const length = 5 + (i % 3) * 3;
    const x = ((i * 97.3 + time * speed) % (W + 60)) - 30;
    const y = ((i * 53.7 + time * speed * 0.3) % (H + 20)) - 10;
    addLine(ctx, x, y, x + length, y + length * 0.3);
  }
  ctx.stroke();
}

function drawVignette() {
  let alpha = Math.max(0, 0.57 * (game.hitFlash / 0.18));
  if (game.life < 0.3 && game.mode === 'playing') {
    const beat = reducedMotion.matches ? 0.21 : 0.15 + 0.12 * Math.sin(game.elapsed * 5);
    alpha = Math.max(alpha, beat);
  }
  if (!alpha) return;
  ctx.globalAlpha = alpha;
  fillBox(ctx, VIGNETTE, 0, 0, W, H);
  ctx.globalAlpha = 1;
}

export function render() {
  const { cameras, elapsed, guards, level, shake } = game;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (shake > 0 && !reducedMotion.matches) {
    const force = shake / 0.35;
    ctx.translate(Math.sin(elapsed * 87) * 3.5 * force, Math.cos(elapsed * 61) * 2.5 * force);
  }
  ctx.drawImage(floor, 0, 0, W, H);
  drawGlints();
  drawPlayerGlow();
  drawExit();
  if (!game.hasIntel) drawIntel();
  game.noises.forEach(drawNoise);
  game.pulses.forEach(drawPulse);
  guards.filter(guard => !guard.down).forEach(drawCone);
  cameras.forEach(drawCone);
  if (isHunted()) drawLastKnown();
  cameras.forEach(drawCamera);
  guards.forEach(drawGuard);
  drawPlayer();
  if (game.hitFlash > 0) drawShots();
  if (level.floor !== 'core') drawFog();
  if (level.floor === 'bridge' && !reducedMotion.matches) drawSpray();
  ctx.restore();
  drawVignette();

  // object-fit: contain letterboxes the canvas when the frame is height-capped
  const { clientWidth, clientHeight } = ctx.canvas;
  const wide = Math.min(clientWidth, (clientHeight * W) / H) >= HUD_MIN_WIDTH;
  parts.badge.classList.toggle('sr-only', wide);
  parts.lifeMeter.classList.toggle('sr-only', wide);
  drawRadar(wide);
  if (wide) drawHud();
}
