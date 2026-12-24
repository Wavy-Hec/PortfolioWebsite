// The FlowCount figure: FlowCount's tracker and line counter, ported from Python, follow made-up
// traffic. It moves while its page shows, and stands still with the art (js/art/pause.js)
// and under reduced motion.
import { isStill } from '../art/pause.js';
// the stage has to be listening before the figure says that it is drawn
import '../art/stage.js';
import { offFrame, onFrame, reducedMotion } from '../frames.js';
import { currentRoute, on } from '../screens.js';
import { LineCrossingCounter } from './flowcount/line-counter.js';
import { cutLabels, draw, preparations, relayout } from './flowcount/picture.js';
import { loadFont } from './flowcount/pixels.js';
import { Tracker } from './flowcount/tracker.js';
import {
  COUNT_X,
  detect,
  MEDIAN_Y,
  moveVehicles,
  PREROLL_FRAMES,
  ROAD_BOTTOM,
  ROAD_TOP,
  spawnVehicles,
  vehicles,
} from './flowcount/traffic.js';

const FRAME_S = 1 / 15;
const ALERT_FRAMES = 30;
// a track's heading is clear once it has come this far: before that the picture's edge cuts its box
const HEADING_DISTANCE = 12;

const root = document.querySelector('.track');
const canvas = root.querySelector('canvas');
const rawButton = root.querySelector('.raw-toggle');
const summary = root.querySelector('.sr-only');
const totals = summary.querySelector('.totals');
const { route } = root.closest('section.screen').dataset;

const tracker = new Tracker();
// a line's ends are in the order that makes the legal way across it "in"
const westbound = new LineCrossingCounter([COUNT_X, ROAD_TOP], [COUNT_X, MEDIAN_Y]);
const eastbound = new LineCrossingCounter([COUNT_X, ROAD_BOTTOM], [COUNT_X, MEDIAN_Y]);
let frame = 0;
let detections = [];
let tracks = [];
let alertUntil = 0;
let showRaw = false;

function noteHeading(track) {
  const x = (track.bbox[0] + track.bbox[2]) / 2;
  track.firstX ??= x;
  const moved = x - track.firstX;
  if (!track.heading && Math.abs(moved) >= HEADING_DISTANCE) track.heading = Math.sign(moved);
}

function step() {
  frame++;
  spawnVehicles(frame);
  moveVehicles();
  detections = detect();
  tracks = tracker.update(detections);
  tracks.forEach(noteHeading);
  for (const line of [westbound, eastbound]) {
    for (const track of line.update(tracks, frame)) {
      track.wrongWay = true;
      alertUntil = frame + ALERT_FRAMES;
    }
  }
}

function show() {
  const west = westbound.counts.in + eastbound.counts.out;
  const east = eastbound.counts.in + westbound.counts.out;
  const raw = showRaw ? detections : [];
  draw({ vehicles, detections: raw, tracks, west, east, alert: frame <= alertUntil });
  const sentence = `Counted so far: ${west} westbound, ${east} eastbound.`;
  if (totals.textContent !== sentence) totals.textContent = sentence;
}

let waited = 0;

// the figure moves at the video's rate. The page's loop gives at most 50 ms at a time, less than a
// video frame, so a tick never owes two steps
function tick(dt) {
  waited += dt;
  if (waited < FRAME_S) return;
  waited -= FRAME_S;
  step();
  show();
}

// opened by its own address, the figure can be ready before the stylesheet that brings its labels'
// font: they are cut in the fallback, and again once the font is in
async function awaitFont() {
  let faces = [];
  while (!faces.length) {
    await new Promise(done => document.fonts.addEventListener('loadingdone', done, { once: true }));
    faces = await loadFont();
  }
  cutLabels();
  if (root.classList.contains('live')) show();
}

const nextTask = () => new Promise(resolve => setTimeout(resolve));

// in short tasks, so that the page never stalls
async function start() {
  for (let i = 0; i < PREROLL_FRAMES; i++) {
    if (i % 10 === 0) await nextTask();
    step();
  }
  const faces = await loadFont().catch(() => []);
  // a font that cannot be fetched leaves the fallback
  if (!faces.length) awaitFont().catch(() => {});
  for (const prepare of preparations) {
    await nextTask();
    prepare();
  }
  await nextTask();
  show();
  root.classList.add('live');
  summary.hidden = false;
  listen();
}

function listen() {
  rawButton.addEventListener('click', () => {
    showRaw = !showRaw;
    rawButton.setAttribute('aria-pressed', showRaw);
    show();
  });

  let onScreen = false;
  const run = () => {
    const moves = onScreen && !reducedMotion.matches && !isStill();
    (moves ? onFrame : offFrame)(tick);
  };
  // the art gives up its place to the figure (js/art/stage.js)
  const tellArt = () => root.dispatchEvent(new Event('demodrawn', { bubbles: true }));
  on('enter', route, () => {
    tellArt();
    run();
  });
  on('leave', route, () => offFrame(tick));
  document.addEventListener('stillchange', run);
  new IntersectionObserver(entries => {
    onScreen = entries.at(-1).isIntersecting;
    run();
  }).observe(canvas);
  if (currentRoute() === route) tellArt();

  // back from a hidden screen the picture is laid out at once, and in a window being resized once
  // that is over
  let resizeTimer = 0;
  let boxWidth = 0;
  new ResizeObserver(entries => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => relayout() && show(), boxWidth ? 150 : 0);
    boxWidth = entries.at(-1).contentRect.width;
  }).observe(canvas);
}

start();
