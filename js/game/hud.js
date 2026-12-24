import { reducedMotion } from '../frames.js';
import { TAU } from '../math.js';
import {
  black,
  ctx,
  dim,
  drawText,
  fillBox,
  grey,
  navy,
  paper,
  silver,
  steel,
  strokeCircle,
} from './canvas.js';
import { coarsePointer, parts } from './dialog.js';
import { CHOKE_WAIT_S, KNOCK_WAIT_S } from './player.js';
import { BOX_SPRITE } from './sprites.js';
import { game } from './state.js';

const { badge, frame, intel, lifeFill, lifeMeter, time } = parts;
const FRAME_CLASSES = { normal: '', caution: 'caution', evasion: 'alarm', alert: 'alarm alert' };

export const clock = seconds =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const phaseSeconds = () => Math.ceil(game.phaseLeft);

export function showPhase(phase, label) {
  frame.className = `game-frame ${FRAME_CLASSES[phase]}`;
  badge.textContent = label;
}

export function updateHud() {
  const { elapsed, hasIntel, life, phase } = game;
  if (phase === 'normal') showPhase(phase, 'NORMAL');
  else if (phase === 'alert') showPhase(phase, '! ALERT');
  else showPhase(phase, `${phase.toUpperCase()} ${phaseSeconds()}`);

  const width = `${Math.round(100 * life)}%`;
  // set only on change, or render()'s clientWidth read would force a layout every frame
  if (lifeFill.style.width !== width) lifeFill.style.width = width;
  lifeMeter.classList.toggle('half', life <= 0.5);
  lifeMeter.classList.toggle('low', life <= 0.25);
  intel.textContent = hasIntel ? '[OK]' : '[ ]';
  time.textContent = clock(elapsed);
}

const write = (text, x, y) => drawText(text, x, y, { align: 'left' });

function drawWindow(x, y, width, height, edge = steel(0.35)) {
  fillBox(ctx, navy(0.62), x, y, width, height);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
}

function drawLife(blink) {
  const { life } = game;
  drawWindow(118, 7, 212, 18);
  ctx.fillStyle = dim();
  write('LIFE', 124, 16.5);
  fillBox(ctx, black(0.38), 150, 11, 176, 10);
  ctx.strokeStyle = steel(0.55);
  ctx.strokeRect(150.5, 11.5, 175, 9);
  let color = paper();
  if (life > 0.5) color = steel();
  else if (life > 0.25) color = grey();
  if (life > 0.25 || blink) fillBox(ctx, color, 151, 12, Math.round(174 * life), 8);
  for (let x = 158; x < 325; x += 8) fillBox(ctx, navy(0.75), x, 12, 1, 8);
}

function drawPhase(blink) {
  const color = game.phase === 'caution' ? grey : paper;
  drawWindow(340, 7, 130, 18, color(game.phase === 'caution' ? 0.45 : 0.6));
  ctx.fillStyle = color();
  if (game.phase === 'alert') {
    if (blink) write('!', 346, 16.5);
    write('ALERT', 358, 16.5);
  } else {
    write(game.phase.toUpperCase(), 346, 16.5);
    write(phaseSeconds(), 404, 16.5);
  }
}

function drawCooldown(x, y, wait, fullWait) {
  ctx.lineWidth = 2;
  ctx.strokeStyle = steel(0.22);
  strokeCircle(x, y, 6);
  if (wait > 0) {
    ctx.strokeStyle = grey();
    strokeCircle(x, y, 6, -TAU / 4, -TAU / 4 + TAU * (1 - wait / fullWait));
  } else {
    ctx.strokeStyle = steel();
    strokeCircle(x, y, 6);
    fillBox(ctx, steel(), x - 1.5, y - 1.5, 3, 3);
  }
}

function drawMoves() {
  const { chokeWait, knockWait } = game.player;
  drawWindow(8, 353, 96, 28);
  drawCooldown(21, 367, chokeWait, CHOKE_WAIT_S);
  ctx.fillStyle = chokeWait > 0 ? dim() : steel();
  write('CHOKE', 31, 367.5);
  drawCooldown(63, 367, knockWait, KNOCK_WAIT_S);
  ctx.fillStyle = knockWait > 0 ? dim() : steel();
  write('KNOCK', 73, 367.5);
}

function drawItem() {
  const { boxed } = game.player;
  drawWindow(536, 353, 96, 28);
  ctx.fillStyle = dim();
  write('ITEM', 541, 367.5);
  fillBox(ctx, black(0.38), 570, 356, 22, 22);
  ctx.strokeStyle = boxed ? silver(0.6) : steel(0.3);
  ctx.strokeRect(570.5, 356.5, 21, 21);
  if (boxed) ctx.drawImage(BOX_SPRITE, 572, 358, 18, 18);
  ctx.fillStyle = boxed ? silver() : dim();
  write(boxed ? 'BOX' : 'NONE', 598, 367.5);
}

export function drawHud() {
  const blink = reducedMotion.matches || Math.sin(game.elapsed * 10) > 0;
  drawLife(blink);
  if (game.phase !== 'normal' && game.mode === 'playing') drawPhase(blink);
  if (coarsePointer.matches) return; // the touch pads cover both bottom corners
  drawMoves();
  drawItem();
}
