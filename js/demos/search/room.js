// The room the robots search, seen from above. Positions are { x, y } in meters, and a cell of the
// 0.25 m grid is a number, counted along the rows.
import { DEG } from '../../math.js';

export const CELL_M = 0.25;
const COLS = 48;
const ROWS = 32;
export const CELLS = COLS * ROWS;
export const ROOM_W_M = COLS * CELL_M;
export const ROOM_H_M = ROWS * CELL_M;

export const cellOf = (col, row) => row * COLS + col;
export const cellAt = ({ x, y }) => cellOf(Math.floor(x / CELL_M), Math.floor(y / CELL_M));
export const centers = Array.from({ length: CELLS }, (_, cell) => ({
  x: ((cell % COLS) + 0.5) * CELL_M,
  y: (Math.floor(cell / COLS) + 0.5) * CELL_M,
}));

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const between = (a, b, share) => ({
  x: a.x + (b.x - a.x) * share,
  y: a.y + (b.y - a.y) * share,
});
export const pointAt = (from, angle, reach) => ({
  x: from.x + Math.cos(angle) * reach,
  y: from.y + Math.sin(angle) * reach,
});

export const FURNITURE = [
  { name: 'bookshelf', left: 5, top: 0, right: 5.5, bottom: 2.5 },
  { name: 'couch', left: 7, top: 5.5, right: 9.5, bottom: 6.5 },
  { name: 'table', left: 8.5, top: 2, right: 10, bottom: 3 },
  { name: 'box', left: 2.5, top: 5.5, right: 3.25, bottom: 6.25 },
  { name: 'trash can', left: 10.25, top: 4.5, right: 10.75, bottom: 5 },
];
export const gapTo = (box, { x, y }) =>
  Math.max(box.left - x, x - box.right, box.top - y, y - box.bottom);

const CLEARANCE_M = 0.5;
export const clearOfWalls = ({ x, y }) =>
  x > CLEARANCE_M && x < ROOM_W_M - CLEARANCE_M && y > CLEARANCE_M && y < ROOM_H_M - CLEARANCE_M;

export const floorCells = [];
const walkable = new Uint8Array(CELLS);
centers.forEach((center, cell) => {
  if (FURNITURE.some(box => gapTo(box, center) < CLEARANCE_M)) return;
  floorCells.push(cell);
  if (clearOfWalls(center)) walkable[cell] = 1;
});
export const canStandOn = spot => walkable[cellAt(spot)] === 1;

export const RANGE_M = 7;
export const HALF_FOV_RAD = 35 * DEG;
export const COS_HALF_FOV = Math.cos(HALF_FOV_RAD);
const SIGHT_MARGIN_M = 0.4;

// furniture blocks a little more than itself, but never the camera
export function viewFrom({ x, y, heading }) {
  const blockers = FURNITURE.map(box => {
    const margin = Math.min(SIGHT_MARGIN_M, gapTo(box, { x, y }));
    return {
      left: box.left - margin,
      top: box.top - margin,
      right: box.right + margin,
      bottom: box.bottom + margin,
    };
  });
  return { x, y, heading, faceX: Math.cos(heading), faceY: Math.sin(heading), blockers };
}

// how much of the straight line from the camera to a spot is open, from 0 to 1
export function openShare(view, spot) {
  const dx = spot.x - view.x;
  const dy = spot.y - view.y;
  let open = 1;
  for (const box of view.blockers) {
    // a level or upright line divides by 0 here, and the results still compare right
    const left = (box.left - view.x) / dx;
    const right = (box.right - view.x) / dx;
    const top = (box.top - view.y) / dy;
    const bottom = (box.bottom - view.y) / dy;
    const enters = Math.max(0, Math.min(left, right), Math.min(top, bottom));
    const leaves = Math.min(1, Math.max(left, right), Math.max(top, bottom));
    if (enters < leaves) open = Math.min(open, enters);
  }
  return open;
}

export function sees(view, spot) {
  const dx = spot.x - view.x;
  const dy = spot.y - view.y;
  const far = Math.sqrt(dx * dx + dy * dy);
  return (
    far <= RANGE_M &&
    dx * view.faceX + dy * view.faceY >= far * COS_HALF_FOV &&
    openShare(view, spot) === 1
  );
}

export const NEIGHBORS = [1, -1, COLS, -COLS, COLS + 1, COLS - 1, 1 - COLS, -1 - COLS];

// the cells on the shortest way to the nearest cell that is wanted, or null
export function wayFrom(spot, wanted) {
  const from = cellAt(spot);
  const cameFrom = new Int16Array(CELLS).fill(-1);
  cameFrom[from] = from;
  const queue = [from];
  for (const cell of queue) {
    if (wanted(cell)) {
      const way = [cell];
      while (cameFrom[way[0]] !== from) way.unshift(cameFrom[way[0]]);
      return way;
    }
    for (const offset of NEIGHBORS) {
      const next = cell + offset;
      if (!walkable[next] || cameFrom[next] >= 0) continue;
      cameFrom[next] = cell;
      queue.push(next);
    }
  }
  return null;
}

export function canWalkStraight(from, cell) {
  const dx = centers[cell].x - from.x;
  const dy = centers[cell].y - from.y;
  const samples = Math.ceil(Math.hypot(dx, dy) / (CELL_M / 2));
  for (let i = 1; i <= samples; i++) {
    const spot = { x: from.x + (dx * i) / samples, y: from.y + (dy * i) / samples };
    if (!walkable[cellAt(spot)]) return false;
  }
  return true;
}

export function cheapestCell(costOf) {
  let cheapest = -1;
  let lowest = Infinity;
  for (const cell of floorCells) {
    const cost = walkable[cell] ? costOf(cell) : Infinity;
    if (cost < lowest) [cheapest, lowest] = [cell, cost];
  }
  return cheapest;
}
export const cellNear = spot => cheapestCell(cell => distance(spot, centers[cell]));
