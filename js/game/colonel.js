import { reducedMotion } from '../frames.js';
import { silver } from './canvas.js';
import { parts } from './dialog.js';

const SIZE = 48;
const LIT = [143, 166, 192, 255];
const DARK = [8, 14, 26, 255];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; // 4 by 4, for dithering

const canvas = parts.colonel;
canvas.width = SIZE;
canvas.height = SIZE;
const ctx = canvas.getContext('2d');
const face = drawFace();
let glitching = 0;

function brightnessAt(x, y) {
  const offCenter = Math.abs(x - 24);
  const inHead = Math.hypot((x - 24) / 9.5, (y - 19) / 12) <= 1;
  const inNeck = y >= 28 && y <= 38 && offCenter <= 5;
  const inBody = Math.hypot((x - 24) / 23, (y - 52) / 17) <= 1;
  if (inHead) {
    let brightness = 0.98 - 0.6 * Math.hypot((x - 19) / 12, (y - 14) / 14);
    if (y < 11) brightness *= 0.5; // hair
    if (y >= 17 && y <= 19 && offCenter >= 2 && offCenter <= 7) brightness *= 0.3; // eyes
    if (y >= 26) brightness *= 0.7; // jaw
    return brightness;
  }
  if (inNeck) return 0.26;
  if (inBody) {
    const collar = offCenter < 3 && y < 44 ? 0.3 : 0;
    return 0.66 - 0.5 * Math.hypot((x - 14) / 30, (y - 38) / 18) - collar;
  }
  return 0;
}

function drawFace() {
  const picture = document.createElement('canvas');
  picture.width = SIZE;
  picture.height = SIZE;
  const image = new ImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const lit = brightnessAt(x, y) * 16 > BAYER[(y % 4) * 4 + (x % 4)] + 0.5;
      image.data.set(lit ? LIT : DARK, (y * SIZE + x) * 4);
    }
  }
  picture.getContext('2d').putImageData(image, 0, 0);
  return picture;
}

const randomInt = limit => Math.floor(Math.random() * limit);

function shiftBands(count, maxHeight, spread) {
  for (let i = 0; i < count; i++) {
    const y = randomInt(SIZE);
    const height = 1 + randomInt(maxHeight);
    const shift = Math.trunc((Math.random() - 0.5) * spread);
    ctx.fillStyle = '#08101c';
    ctx.fillRect(0, y, SIZE, height);
    ctx.drawImage(face, 0, y, SIZE, height, shift, y, SIZE, height);
  }
}

function drawStatic(rows) {
  for (let i = 0; i < rows; i++) {
    const y = randomInt(SIZE);
    ctx.fillStyle = silver((0.15 + Math.random() * 0.5).toFixed(2));
    for (let x = 0; x < SIZE; x += 2) if (Math.random() < 0.5) ctx.fillRect(x, y, 2, 1);
  }
}

function draw(badSignal) {
  ctx.drawImage(face, 0, 0);
  if (reducedMotion.matches) return;
  if (badSignal) {
    shiftBands(6, 6, 20);
    drawStatic(16);
  } else {
    shiftBands(Math.random() < 0.55 ? 1 : 2, 3, 6);
    drawStatic(3);
  }
}
draw(false);

export function startGlitches() {
  if (reducedMotion.matches) return;
  let frame = 0;
  glitching = setInterval(() => {
    frame++;
    draw(frame % 27 < 3); // the signal turns bad for a moment every three seconds
  }, 110);
}

export function stopGlitches() {
  clearInterval(glitching);
  draw(false);
}
