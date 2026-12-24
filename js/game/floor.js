import {
  addLine,
  black,
  clipTo,
  fillBox,
  grey,
  newLayer,
  pseudoRandom,
  radialGradient,
  silver,
  steel,
} from './canvas.js';
import { COLS, H, ROWS, TILE, W } from './grid.js';
import { game } from './state.js';
import { drawStructures, hatchTile } from './walls.js';

function drawCheckers(ctx, even, odd) {
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = col * TILE;
      const y = row * TILE;
      fillBox(ctx, (row + col) % 2 ? odd : even, x, y, TILE, TILE);
      const dotX = x + (row % 2 ? 5 : 13);
      const dotY = y + (col % 2 ? 5 : 13);
      for (const dx of [0, 16]) {
        for (const dy of [0, 16]) fillBox(ctx, steel(0.05), dotX + dx, dotY + dy, 2, 2);
      }
    }
  }
}

function strokeGrid(ctx, stepX, stepY) {
  ctx.beginPath();
  for (let x = stepX; x < W; x += stepX) addLine(ctx, x + 0.5, 0, x + 0.5, H);
  for (let y = stepY; y < H; y += stepY) addLine(ctx, 0, y + 0.5, W, y + 0.5);
  ctx.stroke();
}

function drawTread(ctx) {
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let row = 0; row < H / 8; row++) {
    for (let x = row % 2 ? 8 : 4; x < W; x += 8) {
      const y = 4 + row * 8;
      const lean = Math.floor((x + y) / 8) % 2 ? 1.5 : -1.5;
      addLine(ctx, x - 2, y + lean, x + 2, y - lean);
    }
  }
  ctx.strokeStyle = black(0.5);
  ctx.stroke();
  ctx.strokeStyle = silver(0.11);
  ctx.stroke();
}

function drawScratches(ctx) {
  ctx.strokeStyle = silver(0.035);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const x = pseudoRandom(500 + i * 2) * W;
    const y = pseudoRandom(501 + i * 2) * H;
    const length = 70 + pseudoRandom(700 + i) * 110;
    addLine(ctx, x, y, x + length, y + length * 0.12);
  }
  ctx.stroke();
}

function drawDrain(ctx, x, y, glint) {
  fillBox(ctx, '#030710', x, y, 20, 12);
  fillBox(ctx, steel(0.14), x + 3 + glint, y + 5, 7, 1);
  for (let bar = 2; bar < 20; bar += 3) fillBox(ctx, 'rgb(124 138 156 / 0.5)', x + bar, y, 1, 12);
  ctx.strokeStyle = 'rgb(124 138 156 / 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, 19, 11);
}

function drawWarningStripes(ctx) {
  const width = W - 2 * TILE;
  const top = (ROWS - 1) * TILE - 5;
  clipTo(ctx, TILE, top, width, 5, () => {
    fillBox(ctx, black(0.35), TILE, top, width, 5);
    ctx.strokeStyle = grey(0.3);
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = TILE - 8; x < W; x += 12) addLine(ctx, x, top + 6, x + 6, top - 1);
    ctx.stroke();
  });
}

function drawLight(ctx, x, y, radius) {
  const light = radialGradient(ctx, x, y, 4, radius, [
    [0, 'rgb(210 220 232 / 0.1)'],
    [1, 'rgb(210 220 232 / 0)'],
  ]);
  fillBox(ctx, light, x - radius, y - radius, 2 * radius, 2 * radius);
}

function drawDock(ctx) {
  drawCheckers(ctx, '#0d1523', '#0f1826');
  drawTread(ctx);
  ctx.strokeStyle = black(0.45);
  strokeGrid(ctx, 4 * TILE, 3 * TILE);
  for (let x = 4 * TILE; x < W; x += 4 * TILE) {
    for (let y = 6; y < H; y += 12) fillBox(ctx, silver(0.12), x - 2, y, 1, 1);
  }
  drawScratches(ctx);
  drawDrain(ctx, 6 * TILE + 6, 7 * TILE + 10, 0);
  drawDrain(ctx, 13 * TILE + 6, TILE + 10, 3);
  drawDrain(ctx, 15 * TILE + 6, 10 * TILE + 10, 6);
  drawWarningStripes(ctx);
  drawLight(ctx, 4.5 * TILE, TILE, 110);
  drawLight(ctx, 15.5 * TILE, H - TILE, 100);
  drawLight(ctx, W - TILE, 6.5 * TILE, 80);
}

function drawBridge(ctx) {
  fillBox(ctx, '#030812', 0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(pseudoRandom(i * 5) * W);
    const y = Math.floor(pseudoRandom(i * 5 + 1) * H);
    const width = Math.floor(6 + pseudoRandom(i * 5 + 2) * 24);
    fillBox(ctx, steel((0.05 + pseudoRandom(i * 5 + 3) * 0.11).toFixed(3)), x, y, width, 1);
  }
  ctx.strokeStyle = 'rgb(96 110 128 / 0.17)';
  ctx.lineWidth = 1;
  strokeGrid(ctx, 4, 4);

  ctx.strokeStyle = 'rgb(130 144 160 / 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 2 * TILE; x < W; x += 2 * TILE) addLine(ctx, x + 1, 0, x + 1, H);
  ctx.stroke();

  const top = TILE + 1;
  const bottom = H - TILE - 1;
  fillBox(ctx, grey(0.22), TILE, top, W - 2 * TILE, 2);
  fillBox(ctx, grey(0.22), TILE, bottom - 2, W - 2 * TILE, 2);
  for (let x = TILE + 8; x < W - TILE; x += 24) {
    fillBox(ctx, grey(0.22), x, top, 2, 5);
    fillBox(ctx, grey(0.22), x, bottom - 5, 2, 5);
  }
}

function drawChevrons(ctx, left, top, width) {
  clipTo(ctx, left, top + 4, width, TILE - 8, () => {
    ctx.strokeStyle = grey(0.26);
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = left - 6; x < left + width + 6; x += 12) {
      ctx.moveTo(x, top + 4);
      ctx.lineTo(x + 7, top + TILE / 2);
      ctx.lineTo(x, top + TILE - 4);
    }
    ctx.stroke();
  });
}

function drawCore(ctx) {
  drawCheckers(ctx, '#0c1422', '#0f1827');
  ctx.strokeStyle = steel(0.035);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = -H; x < W; x += 8) {
    addLine(ctx, x, 0, x + H, H);
    addLine(ctx, x + H, 0, x, H);
  }
  ctx.stroke();

  ctx.strokeStyle = black(0.28);
  strokeGrid(ctx, 2 * TILE, 2 * TILE);
  for (let x = 2 * TILE; x < W; x += 2 * TILE) {
    for (let y = 2 * TILE; y < H; y += 2 * TILE) fillBox(ctx, silver(0.12), x - 1, y - 1, 3, 3);
  }
  const [col, row] = game.level.cameras[0].at;
  drawChevrons(ctx, (col - 3) * TILE, (row + 1) * TILE, 7 * TILE);
}

function drawExitMat(ctx, x, y) {
  ctx.strokeStyle = silver(0.14);
  ctx.lineWidth = 3;
  clipTo(ctx, x + 2, y + 2, TILE - 4, TILE - 4, () => hatchTile(ctx, x, y, 8));
  ctx.strokeStyle = silver(0.25);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 2.5, y + 2.5, TILE - 5, TILE - 5);
}

const DRAW_GROUND = { dock: drawDock, bridge: drawBridge, core: drawCore };

export function createFloor() {
  const ctx = newLayer(W, H);
  const { exit, floor } = game.level;
  DRAW_GROUND[floor](ctx);
  drawExitMat(ctx, exit[0] * TILE, exit[1] * TILE);
  ctx.strokeStyle = steel(0.035);
  strokeGrid(ctx, TILE, TILE);
  drawStructures(ctx);

  const light = radialGradient(ctx, W / 2, H / 2, 40, 0.62 * W, [
    [0, 'rgb(164 182 204 / 0.05)'],
    [0.6, black(0)],
    [1, black(0.32)],
  ]);
  fillBox(ctx, light, 0, 0, W, H);
  return ctx.canvas;
}

export function createGlints() {
  const ctx = newLayer(W + 8, TILE);
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(pseudoRandom(i * 7) * (W + 8));
    const y = 9 + Math.floor(pseudoRandom(i * 7 + 1) * 13);
    const width = Math.floor(4 + pseudoRandom(i * 7 + 2) * 16);
    fillBox(ctx, silver((0.1 + pseudoRandom(i * 7 + 3) * 0.16).toFixed(3)), x, y, width, 1);
  }
  return ctx.canvas;
}
