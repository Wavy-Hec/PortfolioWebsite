// Draws the figure: the road and its vehicles in the squares of the site's art, and over them what
// the tracker and the line counters make of the traffic.
import { squareSizes } from '../../art/lattice.js';
import { mulberry32 } from '../../math.js';
import { arrow, contextOf, cutType, offscreen, outline, print } from './pixels.js';
import { TRACK_HIGH_THRESH } from './tracker.js';
import {
  COUNT_X,
  DECK,
  LANES,
  MEDIAN_Y,
  ROAD_BOTTOM,
  ROAD_TOP,
  SHADOW,
  SIZE,
  VIDEO_H,
  VIDEO_W,
} from './traffic.js';

const canvas = document.querySelector('.track canvas');
const ctx = contextOf(canvas);
const DPR = Math.min(2, devicePixelRatio);

const LANE_LINES = [130, 230];
// how far the count line runs past the road's edges
const COUNT_REACH = 16;
const CAB_LENGTH = 14;
// how much of a vehicle's length is lit behind its lamps
const LIT_SHARE = 0.25;
const PATTERNS = 2;
const NAMES = { car: 'Car', truck: 'Truck' };

// the page's grays, and the vehicles in the color of the project (css/console.css)
const COLORS = {
  field: '--field',
  fog: '--fog',
  fogLit: '--fog-lit',
  dim: '--accent-mid',
  mid: '--accent',
  bright: '--sq-bright',
  accent: '--accent',
  inkDim: '--ink-dim',
  ink: '--ink',
  inkHi: '--ink-hi',
};
const color = {};

// device pixels for a pixel of the video
let scale = 1;
let hairline = 1;
let squares = squareSizes(DPR, innerWidth);
let laidOutWidth = 0;
let bareIds = false;
let tagType = null;
let totalType = null;
let road = null;
let sprites = null;

const at = value => Math.round(value * scale);

function readColors() {
  const style = getComputedStyle(canvas);
  for (const [name, property] of Object.entries(COLORS)) {
    color[name] = style.getPropertyValue(property);
  }
}

// fits the canvas to its box and says whether that has changed. On a hidden screen the box has no
// size, and the canvas keeps its last
function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || width === laidOutWidth) return false;
  laidOutWidth = width;
  canvas.width = Math.round(width * DPR);
  canvas.height = Math.round(height * DPR);
  scale = canvas.width / VIDEO_W;
  hairline = Math.max(1, Math.round(scale));
  squares = squareSizes(DPR, innerWidth);
  bareIds = width < 400;
  return true;
}

// labels are 11 px tall where a rem is 16, so they grow with the page on a large display
export function cutLabels() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const size = Math.round((11 / 16) * rem * DPR);
  tagType = cutType(size, color.inkHi, color.field);
  totalType = cutType(Math.round(size * 1.2), color.inkHi, color.field);
}

// one square in the middle of its cell
function square(g, column, row, side) {
  const { pitch } = squares;
  const inset = Math.floor((pitch - side) / 2);
  g.fillRect(column * pitch + inset, row * pitch + inset, side, side);
}

// a straight line across or down the video, in squares
function dotted(g, x1, y1, x2, y2, side) {
  const cell = value => Math.round(at(value) / squares.pitch);
  for (let i = cell(x1); i <= cell(x2); i++) {
    for (let j = cell(y1); j <= cell(y2); j++) square(g, i, j, side);
  }
}

function paintRoad() {
  const { width, height } = canvas;
  const { pitch, dim, mid } = squares;
  const g = offscreen(width, height);
  g.fillStyle = color.field;
  g.fillRect(0, 0, width, height);
  g.fillStyle = color.fogLit;
  for (const y of [ROAD_TOP - 4, ROAD_BOTTOM + 4]) dotted(g, 0, y, VIDEO_W, y, mid);
  for (const y of LANE_LINES) {
    for (let x = 4; x < VIDEO_W; x += 36) dotted(g, x, y, x + 13, y, dim);
  }
  g.fillStyle = color.fog;
  dotted(g, 0, MEDIAN_Y, VIDEO_W, MEDIAN_Y, mid);

  // the overpass's shadow thins out away from it
  const random = mulberry32(3);
  const [near, far] = SHADOW.map(at);
  for (let i = Math.ceil(near / pitch); i * pitch < far; i++) {
    for (let j = Math.ceil(at(ROAD_TOP) / pitch); j * pitch < at(ROAD_BOTTOM); j++) {
      if (random() > (i * pitch - near) / (far - near)) square(g, i, j, dim);
    }
  }

  const [left, right] = DECK;
  g.fillStyle = color.field;
  g.fillRect(at(left), 0, at(right) - at(left), height);
  g.fillStyle = color.fog;
  const center = (left + right) / 2;
  for (let y = 6; y < VIDEO_H; y += 36) dotted(g, center, y, center, y + 13, dim);
  g.fillStyle = color.fogLit;
  for (const x of DECK) dotted(g, x, 0, x, VIDEO_H, mid);
  road = g.canvas;
}

// two bright lamps at the front, the columns behind them lit to a ragged edge, and the rest dim. A
// truck's cab stands a column clear of its load
function paintVehicle(kind, heading, seed) {
  const [length, width] = SIZE[kind];
  const { pitch } = squares;
  const columns = Math.round(at(length) / pitch);
  const rows = Math.round(at(width) / pitch);
  const gap = kind === 'truck' ? Math.round((CAB_LENGTH / length) * columns) : -1;
  const random = mulberry32(seed);
  const g = offscreen(columns * pitch, rows * pitch);
  g.fillStyle = color.field;
  g.fillRect(0, 0, columns * pitch, rows * pitch);
  for (let i = 0; i < columns; i++) {
    if (i === gap) continue;
    for (let j = 0; j < rows; j++) {
      const lit = (i + random() - 0.5) / columns < LIT_SHARE;
      const lamp = i === 0 && (j === 0 || j === rows - 1);
      const tone = lamp ? 'bright' : lit ? 'mid' : 'dim';
      g.fillStyle = color[tone];
      square(g, heading > 0 ? columns - 1 - i : i, j, squares[tone]);
    }
  }
  return g.canvas;
}

// by kind, heading and pattern
function paintVehicles() {
  sprites = {};
  for (const kind of Object.keys(SIZE)) {
    sprites[kind] = {};
    for (const heading of [-1, 1]) {
      sprites[kind][heading] = Array.from({ length: PATTERNS }, (_, i) =>
        paintVehicle(kind, heading, 40 * i + heading + 2),
      );
    }
  }
}

const painting = [cutLabels, paintRoad, paintVehicles];

// what comes before the first drawing, in parts so that no task is long
export const preparations = [readColors, resize, ...painting];

export function relayout() {
  if (!resize()) return false;
  for (const paint of painting) paint();
  return true;
}

// the detector's own boxes, the unsure ones more thinly dotted
function drawDetections(detections) {
  const dot = 2 * hairline;
  ctx.fillStyle = color.inkDim;
  for (const { bbox, confidence } of detections) {
    outline(ctx, bbox.map(at), dot, dot, confidence < TRACK_HIGH_THRESH ? 3 * dot : dot);
  }
}

// a name behind its vehicle, or null where the picture ends too soon
function placeTag(text, box, heading) {
  const pad = 2 * hairline;
  const width = text.length * tagType.step;
  const x = heading < 0 ? box[2] + 2 * pad : box[0] - 2 * pad - width;
  if (x - pad < 0 || x + width + pad > canvas.width) return null;
  return { text, x, y: Math.round((box[1] + box[3]) / 2), width };
}

function tagOf({ id, classLabel, bbox, heading, wrongWay }) {
  if (!heading) return null;
  const box = bbox.map(at);
  const name = bareIds ? String(id) : `${NAMES[classLabel]} ${id}`;
  const warning = wrongWay && placeTag(`${name} · wrong way`, box, heading);
  return warning || placeTag(name, box, heading);
}

function countLine(width) {
  const top = at(ROAD_TOP - COUNT_REACH);
  return [at(COUNT_X) - width / 2, top, width, at(ROAD_BOTTOM + COUNT_REACH) - top];
}

// the count line lies over the tags' grounds, so that no tag cuts it. In an alert it is twice as
// wide, but under them: over them it would cover a narrow letter
function drawCountLine(tags, alert) {
  const pad = 2 * hairline;
  const half = Math.round(tagType.size * 0.4) + pad;
  ctx.fillStyle = color.accent;
  if (alert) ctx.fillRect(...countLine(4 * hairline));
  ctx.fillStyle = color.field;
  for (const { x, y, width } of tags) ctx.fillRect(x - pad, y - half, width + 2 * pad, 2 * half);
  ctx.fillStyle = color.accent;
  ctx.fillRect(...countLine(2 * hairline));
}

function drawVehicles(vehicles) {
  // the overpass hides what is under it
  const left = at(DECK[0] - 2);
  const right = at(DECK[1] + 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, left, canvas.height);
  ctx.rect(right, 0, canvas.width - right, canvas.height);
  ctx.clip();
  for (const { number, kind, lane, heading, x } of vehicles) {
    const sprite = sprites[kind][heading][number % PATTERNS];
    ctx.drawImage(
      sprite,
      at(x) - Math.round(sprite.width / 2),
      at(LANES[lane].y) - Math.round(sprite.height / 2),
    );
  }
  ctx.restore();
}

// a track's box is dashed while the detector does not see its vehicle
function drawBoxes(tracks) {
  ctx.fillStyle = color.ink;
  for (const { bbox, timeSinceUpdate, wrongWay } of tracks) {
    const dashes = timeSinceUpdate ? [4 * hairline, 3 * hairline] : [];
    outline(ctx, bbox.map(at), wrongWay ? 2 * hairline : hairline, ...dashes);
  }
}

function drawTags(tags) {
  const letters = sheet => {
    for (const { text, x, y } of tags) print(ctx, sheet, text, x, y - tagType.middle);
  };
  letters(tagType.lit);
  // dark where they cross the count line
  ctx.save();
  ctx.beginPath();
  ctx.rect(...countLine(2 * hairline));
  ctx.clip();
  letters(tagType.dark);
  ctx.restore();
}

// an arrow and a count, centered on the count line
function drawTotal(count, direction, baseline) {
  const { size, step, lit } = totalType;
  const text = String(count);
  const shaft = Math.round(size * 0.7);
  const gap = Math.round(size * 0.4);
  const left = at(COUNT_X) - Math.round((shaft + gap + text.length * step) / 2);
  const tip = direction < 0 ? left : left + shaft;
  const middle = baseline - Math.round(size * 0.34);
  ctx.fillStyle = color.inkHi;
  arrow(ctx, tip, middle, direction, shaft, Math.round(size * 0.3), hairline);
  print(ctx, lit, text, left + shaft + gap, baseline - size);
}

export function draw({ vehicles, detections, tracks, west, east, alert }) {
  ctx.drawImage(road, 0, 0);
  drawDetections(detections);
  // the detector loses a vehicle that is half out of the picture, so a track that coasts out there
  // follows nothing
  const shown = tracks.filter(({ bbox, timeSinceUpdate }) => {
    const center = (bbox[0] + bbox[2]) / 2;
    return !timeSinceUpdate || (center >= 0 && center <= VIDEO_W);
  });
  const tags = shown.map(tagOf).filter(Boolean);
  drawCountLine(tags, alert);
  drawVehicles(vehicles);
  drawBoxes(shown);
  drawTags(tags);
  const { size } = totalType;
  drawTotal(west, -1, at(ROAD_TOP - COUNT_REACH) - Math.round(size * 0.55));
  drawTotal(east, 1, at(ROAD_BOTTOM + COUNT_REACH) + Math.round(size * 1.3));
}
