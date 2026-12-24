// The moving pictures beside Experience's entries and Research's papers. One renderer off the page
// draws those in view, each in a cell of its own, and each cell is copied to a canvas over the
// entry's still, so that it scrolls with the words. The still stays wherever nothing can move.
import { offFrame, onFrame, reducedMotion } from '../frames.js';
import { TAU } from '../math.js';
import { currentRoute, on } from '../screens.js';
import { widened } from './actors.js';
import { createLattice, squareSizes } from './lattice.js';
import { pose } from './motion.js';
import { isStill } from './pause.js';
import { colorOf, hasPictures } from './scenes.js';
import { FOV_DEG, lensDistance, loadSolids, ROCK_DEG } from './solids.js';
import { artRuns } from './stage.js';
import { createTrial } from './trial.js';

// the share of its box that a picture has more on each side, for its glow (css/stills.css)
const MARGIN = { x: 0.10345, y: 0.125 };
// this far apart, no cell's glow reaches the next
const GAP_PX = 48;
const COLUMNS = 2;
const ROCK_SHARE = 0.7;
const ROCK_S = 11;
const RESIZE_MS = 150;
// Experience has no other art to time, so these frames get a trial of their own
const TRIAL_FRAMES = 24;
const SLOW_FRAME_MS = 90;

const trial = createTrial(gaps => gaps.length >= TRIAL_FRAMES, SLOW_FRAME_MS);
const sheet = document.createElement('canvas');
let ratio = 1;
let lattice = null;
let solids = null;
let up = false;
// every picture made so far, by its box: one that comes back into view goes on from where it was
const made = new Map();
let pictures = [];

function pictureIn(box) {
  const entry = box.closest('[data-object]');
  const name = entry.dataset.object;
  const canvas = document.createElement('canvas');
  canvas.className = 'moving';
  box.append(canvas);
  return {
    box,
    entry,
    name,
    canvas,
    ink: canvas.getContext('2d', { alpha: false }),
    inView: false,
    seconds: 0,
    item: { mesh: solids.get(name), gain: 1 },
  };
}

function layout() {
  ratio = devicePixelRatio;
  const { pitch } = squareSizes(ratio, innerWidth);
  const whole = px => (Math.ceil((px * ratio) / pitch) * pitch) / ratio;
  const snapped = px => `${Math.round(px * ratio) / ratio}px`;
  const cells = pictures.map(({ box, canvas, item }) => {
    const { width, height } = box.getBoundingClientRect();
    const w = whole(width * (1 + 2 * MARGIN.x));
    const h = whole(height * (1 + 2 * MARGIN.y));
    item.view = {
      yawDeg: 0,
      pitchDeg: item.mesh.pitchDeg,
      distance: lensDistance(item.mesh, width, height),
      fovDeg: widened(FOV_DEG, h / height),
    };
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    canvas.style.left = snapped((width - w) / 2);
    canvas.style.top = snapped((height - h) / 2);
    return { w, h };
  });
  const across = Math.max(...cells.map(({ w }) => w)) + whole(GAP_PX);
  const down = Math.max(...cells.map(({ h }) => h)) + whole(GAP_PX);
  pictures.forEach(({ item }, k) => {
    item.rect = { x: (k % COLUMNS) * across, y: Math.floor(k / COLUMNS) * down, ...cells[k] };
    item.tint = k + 1;
  });
  lattice.resize({
    width: COLUMNS * across,
    height: Math.ceil(pictures.length / COLUMNS) * down,
    dpr: ratio,
    across: innerWidth,
  });
  lattice.tint(pictures.map(({ entry }) => colorOf(entry)));
}

function draw() {
  const seen = pictures.filter(picture => picture.inView);
  // a last frame can come after the art has gone
  if (!seen.length) return;
  for (const { item, name, seconds } of seen) {
    const swing = Math.sin((TAU * seconds) / ROCK_S);
    item.view.yawDeg = ROCK_DEG * ROCK_SHARE * Math.min(1, seconds) * swing;
    pose(item, name, item.mesh, seconds);
  }
  lattice.frame({ items: seen.map(({ item }) => item), fog: { amount: 0, pool: null, t: 0 } });
  for (const { box, canvas, ink, item } of seen) {
    const { width, height } = canvas;
    const [x, y] = [item.rect.x, item.rect.y].map(px => Math.round(px * ratio));
    ink.drawImage(sheet, x, y, width, height, 0, 0, width, height);
    box.classList.add('live');
  }
}

function tick(dt, now) {
  trial.time(now);
  for (const picture of pictures) if (picture.inView) picture.seconds += dt;
  draw();
}

function sync() {
  trial.skip();
  if (!isStill() && pictures.some(picture => picture.inView)) onFrame(tick);
  else offFrame(tick);
}

const watcher = new IntersectionObserver(
  entries => {
    for (const { target, isIntersecting } of entries) made.get(target).inView = isIntersecting;
    sync();
  },
  { root: document.getElementById('main') },
);

function leave() {
  watcher.disconnect();
  for (const picture of pictures) picture.inView = false;
  pictures = [];
  sync();
}

function backToStills() {
  leave();
  for (const { box } of made.values()) box.classList.remove('live');
}

function enter(route) {
  if (!artRuns() || !hasPictures(route) || reducedMotion.matches) return;
  if (!lattice) begin();
  if (!up) return;
  const screen = document.querySelector(`section.screen[data-route="${route}"]`);
  // the lead paper's robot is on the stage
  const boxes = [...screen.querySelectorAll('.entry-art:not([data-live] *)')];
  pictures = boxes.map(box => {
    if (!made.has(box)) made.set(box, pictureIn(box));
    return made.get(box);
  });
  layout();
  for (const box of boxes) watcher.observe(box);
}

async function begin() {
  lattice = createLattice(sheet);
  if (!lattice) return;
  const [linked, found] = await Promise.all([lattice.ready, loadSolids().catch(() => null)]);
  if (!lattice || !linked || !found) return;
  solids = found;
  up = true;
  lattice.onLost(() => {
    up = false;
    backToStills();
  });
  lattice.onRestored(() => {
    up = true;
    enter(currentRoute());
  });
  enter(currentRoute());
}

let resizing = 0;
addEventListener('resize', () => {
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    if (!pictures.length) return;
    layout();
    draw();
  }, RESIZE_MS);
});

on('leave', /^/, leave);
on('enter', /^/, enter);

document.addEventListener('stillchange', () => {
  if (reducedMotion.matches) backToStills();
  else if (pictures.length) sync();
  else enter(currentRoute());
});

document.addEventListener('artgone', () => {
  up = false;
  backToStills();
  lattice?.destroy();
  lattice = null;
});

enter(currentRoute());
