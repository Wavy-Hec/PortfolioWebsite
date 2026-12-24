import { clamp } from '../math.js';

export const COLS = 20;
export const ROWS = 12;
export const TILE = 32; // px
export const W = COLS * TILE;
export const H = ROWS * TILE;

const RAY_STEP = 6; // px

// A tile is its index in the map. Every map is closed in, so nothing here checks for the edge.
let map = '';
export const loadMap = rows => (map = rows.join(''));
export const isFloor = tile => map[tile] === '.';
export const tileOf = ([col, row]) => row * COLS + col;
export const tileAt = (x, y) => Math.floor(y / TILE) * COLS + Math.floor(x / TILE);
export const centerOf = tile => ({
  x: ((tile % COLS) + 0.5) * TILE,
  y: (Math.floor(tile / COLS) + 0.5) * TILE,
});

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const angleBetween = (a, b) => Math.acos(Math.cos(a - b));

export function hitsWall(x, y, radius) {
  const firstLeft = Math.floor((x - radius) / TILE) * TILE;
  const firstTop = Math.floor((y - radius) / TILE) * TILE;
  for (let left = firstLeft; left <= x + radius; left += TILE) {
    for (let top = firstTop; top <= y + radius; top += TILE) {
      if (isFloor(tileAt(left, top))) continue;
      const dx = x - clamp(x, left, left + TILE);
      const dy = y - clamp(y, top, top + TILE);
      if (dx * dx + dy * dy < radius * radius) return true;
    }
  }
  return false;
}

export function hasLineOfSight(from, to) {
  const steps = Math.ceil(distance(from, to) / RAY_STEP);
  for (let i = 1; i <= steps; i++) {
    const x = from.x + (to.x - from.x) * (i / steps);
    const y = from.y + (to.y - from.y) * (i / steps);
    if (!isFloor(tileAt(x, y))) return false;
  }
  return true;
}

export function rayEnd(x, y, angle, range) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let length = 0;
  while (length + RAY_STEP <= range) {
    const next = length + RAY_STEP;
    if (!isFloor(tileAt(x + dx * next, y + dy * next))) {
      return { x: x + dx * length, y: y + dy * length };
    }
    length = next;
  }
  return { x: x + dx * range, y: y + dy * range };
}

export function firstStepToward(from, to) {
  const cameFrom = new Map([[from, from]]);
  // a Map's iterator also visits the keys added during the loop, which makes this breadth first
  for (const tile of cameFrom.keys()) {
    if (tile === to) break;
    for (const next of [tile + 1, tile - 1, tile + COLS, tile - COLS]) {
      if (isFloor(next) && !cameFrom.has(next)) cameFrom.set(next, tile);
    }
  }
  let tile = to;
  while (cameFrom.get(tile) !== from) tile = cameFrom.get(tile);
  return tile;
}
