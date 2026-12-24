import { clamp, TAU } from '../math.js';
import { parts } from './dialog.js';
import { H, W } from './grid.js';

const { canvas } = parts;
export const ctx = canvas.getContext('2d');

function color(rgb) {
  return (alpha = 1) => `rgb(${rgb} / ${alpha})`;
}
// danger is paper white and caution a cool grey: nothing is red or amber
export const steel = color('143 166 192');
export const silver = color('184 198 214');
export const grey = color('195 203 213');
export const paper = color('233 231 226');
export const dim = color('125 147 174');
export const navy = color('4 9 18');
export const black = color('0 0 0');
export const METAL = {
  face: '#1a2433',
  top: '#34465e',
  rim: '#8a9cb3',
  front: '#121b29',
  side: '#0a101b',
  edge: '#4b5e79',
};

let pixelRatio = 0;

// 0.92 and 1080 mirror .game-frame's width in css/game.css
export function fitCanvas() {
  const width = Math.min(innerWidth * 0.92, 1080, (Math.max(200, innerHeight - 140) * W) / H);
  const ratio = Math.round(clamp((width * devicePixelRatio) / W, devicePixelRatio, 2) * 4) / 4;
  if (ratio === pixelRatio) return false;
  pixelRatio = ratio;
  canvas.width = W * ratio;
  canvas.height = H * ratio;
  ctx.scale(ratio, ratio); // resizing the canvas has reset its context
  ctx.imageSmoothingEnabled = false;
  return true;
}

export function pseudoRandom(seed) {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return value - Math.floor(value);
}

export function newLayer(width, height) {
  const layer = document.createElement('canvas');
  layer.width = Math.ceil(width * pixelRatio);
  layer.height = Math.ceil(height * pixelRatio);
  const context = layer.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  return context;
}

export function radialGradient(context, x, y, innerRadius, outerRadius, stops) {
  const gradient = context.createRadialGradient(x, y, innerRadius, x, y, outerRadius);
  for (const [offset, stopColor] of stops) gradient.addColorStop(offset, stopColor);
  return gradient;
}

export function fillBox(context, style, x, y, width, height) {
  context.fillStyle = style;
  context.fillRect(x, y, width, height);
}

export function clipTo(context, x, y, width, height, draw) {
  context.save();
  context.beginPath();
  context.rect(x, y, width, height);
  context.clip();
  draw();
  context.restore();
}

export function addLine(context, x0, y0, x1, y1) {
  context.moveTo(x0, y0);
  context.lineTo(x1, y1);
}

export function strokeCircle(x, y, radius, from = 0, to = TAU) {
  ctx.beginPath();
  ctx.arc(x, y, radius, from, to);
  ctx.stroke();
}

export function strokeCorners(left, top, right, bottom, length) {
  ctx.beginPath();
  for (const x of [left, right]) {
    for (const y of [top, bottom]) {
      ctx.moveTo(x, y === top ? y + length : y - length);
      ctx.lineTo(x, y);
      ctx.lineTo(x === left ? x + length : x - length, y);
    }
  }
  ctx.stroke();
}

export function drawText(text, x, y, options = {}) {
  const { size = 8, bold = false, align = 'center', baseline = 'middle' } = options;
  ctx.font = `${bold ? 'bold ' : ''}${size}px "Share Tech Mono", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
}
