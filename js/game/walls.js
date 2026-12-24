import {
  addLine,
  black,
  clipTo,
  fillBox,
  grey,
  METAL,
  pseudoRandom,
  radialGradient,
  silver,
  steel,
} from './canvas.js';
import { COLS, isFloor, ROWS, TILE, W } from './grid.js';
import { game } from './state.js';

export function hatchTile(ctx, left, top, step) {
  ctx.beginPath();
  for (let x = left - TILE; x < left + TILE; x += step) addLine(ctx, x, top + TILE, x + TILE, top);
  ctx.stroke();
}

function drawWall(ctx, tile, x, y) {
  const north = isFloor(tile - COLS);
  const south = isFloor(tile + COLS);
  const west = isFloor(tile - 1);
  const east = isFloor(tile + 1);
  const right = x + TILE;
  const bottom = y + TILE;

  fillBox(ctx, METAL.face, x, y, TILE, TILE);
  ctx.strokeStyle = black(0.16);
  ctx.lineWidth = 1;
  clipTo(ctx, x, y, TILE, TILE, () => hatchTile(ctx, x, y, 6));

  if (north) {
    fillBox(ctx, METAL.top, x, y, TILE, 3);
    fillBox(ctx, METAL.rim, x, y, TILE, 1);
  }
  if (west) fillBox(ctx, METAL.top, x, y, 3, TILE);
  if (south) {
    fillBox(ctx, METAL.front, x, bottom - 7, TILE, 7);
    fillBox(ctx, black(0.28), x, bottom - 7, TILE, 1);
    for (let rib = 6; rib < TILE; rib += 10) fillBox(ctx, black(0.25), x + rib, bottom - 7, 1, 7);
    fillBox(ctx, black(0.42), x, bottom, TILE, 5); // shadow
  }
  if (east) fillBox(ctx, METAL.side, right - 3, y, 3, TILE);

  ctx.strokeStyle = METAL.edge;
  ctx.beginPath();
  if (north) addLine(ctx, x, y + 0.5, right, y + 0.5);
  if (south) addLine(ctx, x, bottom - 0.5, right, bottom - 0.5);
  if (west) addLine(ctx, x + 0.5, y, x + 0.5, bottom);
  if (east) addLine(ctx, right - 0.5, y, right - 0.5, bottom);
  ctx.stroke();
}

function drawWater(ctx, row) {
  const top = row * TILE;
  const width = W - 2 * TILE;
  fillBox(ctx, '#02060e', TILE, top, width, TILE);
  for (let i = 0; i < 16; i++) {
    const x = Math.floor(TILE + pseudoRandom(900 + i + row) * width);
    const y = top + 4 + Math.floor(pseudoRandom(940 + i + row) * (TILE - 12));
    fillBox(ctx, steel(0.05), x, y, Math.floor(20 + pseudoRandom(980 + i) * 50), 1);
  }
}

function drawQuay(ctx, row) {
  const top = row * TILE;
  const width = W - 2 * TILE;
  fillBox(ctx, '#3a4658', TILE, top, width, 3);
  fillBox(ctx, black(0.5), TILE, top + 3, width, 3);
  for (let x = 3 * TILE; x < W - TILE; x += 4 * TILE) {
    fillBox(ctx, '#566478', x - 4, top - 2, 8, 7);
    fillBox(ctx, grey(0.5), x - 4, top - 2, 8, 1);
  }
}

function drawRail(ctx, row) {
  const north = row === 0;
  const width = W - 2 * TILE;
  const y = north ? TILE - 4 : row * TILE + 2;
  fillBox(ctx, black(0.45), TILE, north ? y - 5 : y + 2, width, 5);
  fillBox(ctx, grey(0.42), TILE, y, width, 2);
  for (let x = 3 * TILE; x < W - TILE; x += 2 * TILE) {
    fillBox(ctx, grey(0.55), x - 1, north ? y - 5 : y, 3, 7);
    fillBox(ctx, black(0.5), x - 1, north ? y - 6 : y + 7, 3, 1);
  }
}

function drawCargo(ctx, x, y) {
  const size = 2 * TILE;
  const front = 7;
  const top = size - front;
  fillBox(ctx, black(0.42), x + 2, y + size, size, 5);
  fillBox(ctx, '#2a3546', x, y, size, top);
  fillBox(ctx, '#131b28', x, y + top, size, front);
  for (let i = 4; i < size; i += 4) fillBox(ctx, black(0.35), x + i, y + top, 1, front);
  for (let i = 3; i < size - 2; i += 4) {
    fillBox(ctx, black(0.26), x + i, y + 2, 1, top - 4);
    fillBox(ctx, 'rgb(192 202 214 / 0.07)', x + i + 1, y + 2, 1, top - 4);
  }
  fillBox(ctx, black(0.55), x + 1, y + 28, size - 2, 1);
  fillBox(ctx, 'rgb(192 202 214 / 0.14)', x + 1, y + 29, size - 2, 1);
  for (let i = 0; i < 5; i++) fillBox(ctx, grey(0.32), x + 8 + i * 5, y + 7, 3, 2);
  for (const cornerX of [x, x + size - 4]) {
    for (const cornerY of [y, y + top - 4]) fillBox(ctx, '#566478', cornerX, cornerY, 4, 4);
  }
  ctx.strokeStyle = 'rgb(138 156 180 / 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  fillBox(ctx, silver(0.22), x + 1, y, size - 2, 1);
}

// drawn with x along the wall and y into it: the wall is above the exit, or on the bridge beside it
function drawDoor(ctx) {
  const [col, row] = game.level.exit;
  ctx.save();
  if (game.level.floor === 'bridge') ctx.transform(0, 1, 1, 0, (col + 1) * TILE, row * TILE);
  else ctx.transform(1, 0, 0, -1, col * TILE, row * TILE);

  fillBox(ctx, '#040a16', 8, 0, 16, 28);
  fillBox(ctx, silver(0.55), 10, 25, 12, 3);
  for (const y of [8, 16]) fillBox(ctx, silver(0.1), 11, y, 10, 1);
  ctx.strokeStyle = silver(0.7);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(8.5, -0.5);
  ctx.lineTo(8.5, 27.5);
  ctx.lineTo(23.5, 27.5);
  ctx.lineTo(23.5, -0.5);
  ctx.stroke();

  const light = radialGradient(ctx, TILE / 2, 0, 2, 1.1 * TILE, [
    [0, silver(0.42)],
    [0.55, silver(0.13)],
    [1, silver(0)],
  ]);
  fillBox(ctx, light, 0, -TILE, TILE, TILE);
  ctx.restore();
}

export function drawStructures(ctx) {
  const { floor, map } = game.level;
  for (let row = 0; row < ROWS; row++) {
    if (map[row].includes('~')) {
      drawWater(ctx, row);
      if (floor === 'dock') drawQuay(ctx, row);
      else drawRail(ctx, row);
    }
    for (const [col, kind] of [...map[row]].entries()) {
      const [x, y] = [col * TILE, row * TILE];
      if (kind === '#') drawWall(ctx, row * COLS + col, x, y);
      const corner = kind === 'x' && map[row][col - 1] !== 'x' && map[row - 1][col] !== 'x';
      if (corner) drawCargo(ctx, x, y);
    }
  }
  drawDoor(ctx);
}
