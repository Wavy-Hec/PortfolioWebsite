// The art's stage: one canvas behind the screens, which draws each screen's scene (scenes.js),
// follows the selection and fades with the words.
import { offFrame, onFrame, reducedMotion } from '../frames.js';
import { clamp, smoothstep } from '../math.js';
import { currentRoute, on, POOLED, SCREEN_IN_MS, SCREEN_OUT_MS } from '../screens.js';
import {
  advance,
  aim,
  arrive,
  arriving,
  choose,
  createActor,
  follow,
  itemOf,
  lively,
  startAfterFilm,
} from './actors.js';
import { canvas, placeCanvas } from './canvas.js';
import { fadeAt } from './fade.js';
import { createLattice } from './lattice.js';
import { startMove } from './motion.js';
import { isPaused, isStill, pauseButton } from './pause.js';
import { hasPictures, sceneOf } from './scenes.js';
import { loadSolids } from './solids.js';
import { showStills } from './stills.js';
import { createTrial } from './trial.js';

export { isStill };

// as a screen fades in, its fog is whole from this level on
const FOG_WHOLE_AT = 0.5;
const MESHES_IN_MS = 250;
const DEMO_OUT_MS = 150;
const RESIZE_MS = 150;
// the stills take over once the context has been lost this long
const LOST_MS = 1000;
const TRIAL_MS = 1000;
const SLOW_FRAME_MS = 60;

const LIT = { from: 0, to: 1, since: -Infinity, ms: 1 };

const scroller = document.getElementById('main');
const trial = createTrial(
  gaps => gaps.reduce((sum, gap) => sum + gap, 0) >= TRIAL_MS,
  SLOW_FRAME_MS,
);

let lattice = null;
let solids = null;
let scene = null;
let actors = [];
let placed = null;
let poolStays = false;

let fade = { from: 0, to: 0, since: 0, ms: 1 };
let linkedAt = Infinity;
let landedAt = -Infinity;
const demoDrawnAt = new Map();

let rate = '';
let fogSeconds = 0;
let followedAt = 0;
let cloudFrom = null;
let currentRobotMove;

let film = null;
let filmed = false;
let lostTimer = 0;

const chosenActor = () => actors.find(actor => actor.chosen);

// nothing comes up before the renderer's programs are linked
const startOf = since => Math.max(since, linkedAt);

const levelAt = now => fadeAt({ ...fade, since: startOf(fade.since) }, now);

const objectsAt = now =>
  solids ? fadeAt({ from: 0, to: 1, since: startOf(landedAt), ms: MESHES_IN_MS }, now) : 0;

// how far a project's demo has taken the place of its object
const demoAt = now => clamp((now - (demoDrawnAt.get(scene.route) ?? Infinity)) / DEMO_OUT_MS);

// where one object gives way to another, the fog goes over to its color and its place in the cloud
function fogAt(level, items) {
  const { pool } = placed;
  if (!pool) return { pool, amount: 0, well: 0, t: fogSeconds };
  const coming = chosenActor() || actors[0];
  const others = actors.filter(actor => actor !== coming);
  const going = Math.max(0, ...others.map(actor => actor.shown));
  if (!cloudFrom || (!going && coming.shown === 1)) cloudFrom = coming;
  return {
    pool,
    amount: smoothstep(0, FOG_WHOLE_AT, level),
    // it clears around an object that lights up
    well: scene.misty ? 0 : Math.max(0, ...items.map(item => item.gain)),
    t: fogSeconds,
    place: [...cloudFrom.cloud, ...coming.cloud],
    from: cloudFrom.item.tint,
    to: coming.item.tint,
    swap: cloudFrom === coming ? 0 : (1 - going + coming.shown) / 2,
  };
}

function tellMove(robotMove) {
  if (robotMove === currentRobotMove) return;
  currentRobotMove = robotMove;
  document.dispatchEvent(new CustomEvent('robotmove', { detail: robotMove }));
}

function draw(now) {
  const level = Math.min(levelAt(now), 1 - demoAt(now));
  const shown = level ? actors.filter(actor => actor.item.mesh && actor.box && actor.shown) : [];
  const items = shown.map(actor => itemOf(actor, Math.min(level, objectsAt(now))));
  const chosen = shown.find(actor => actor.chosen);
  if (chosen) tellMove(chosen.item.move);
  const picture = { above: placed.above, items, fog: fogAt(level, items) };
  if (film && linkedAt < Infinity) {
    if (!film(picture, now, solids)) {
      handBack();
      return;
    }
    filmed = true;
  }
  lattice.frame(picture);
}

// a screen, an object or a demo is on its way in or out
function answering(now) {
  if (placed.blank) return false;
  if (!fade.to || now - startOf(fade.since) < fade.ms) return true;
  if (now - startOf(landedAt) < MESHES_IN_MS) return true;
  if (now - demoDrawnAt.get(scene.route) < DEMO_OUT_MS) return true;
  return actors.some(arriving);
}

const movesByItself = () => placed.pool || actors.some(actor => actor.box && lively(actor));

// what moves by itself gets about 30 frames a second, once the trial is over
function rateAt(now) {
  if (linkedAt === Infinity || reducedMotion.matches) return '';
  if (film || answering(now)) return 'display';
  if (isStill() || demoAt(now) === 1 || !movesByItself()) return '';
  return trial.running && solids ? 'display' : 'steady';
}

function pace(now) {
  const wanted = rateAt(now);
  if (wanted === rate) return;
  rate = wanted;
  trial.skip();
  if (rate) onFrame(tick, { rate });
  else offFrame(tick);
}

function tick(dt, now) {
  if (solids && rate === 'display') trial.time(now);
  // the trial may have ended the art
  if (!lattice) return;
  if (!isPaused()) {
    fogSeconds += dt;
    if (levelAt(now) === 1 && objectsAt(now) === 1) {
      for (const actor of actors.filter(lively)) advance(actor, dt);
    }
  }
  follow(actors, Math.max(0, now - followedAt));
  followedAt = now;
  draw(now);
  pace(now);
}

// after a change the frames go on from here, or where there are none, one picture shows it
function refresh() {
  if (!lattice) return;
  const now = performance.now();
  followedAt = now;
  if (reducedMotion.matches) actors.forEach(arrive);
  pace(now);
  if (!rate) draw(now);
}

function place() {
  placed = placeCanvas(scene, Boolean(film));
  actors.forEach((actor, k) => {
    actor.box = placed.boxes[k];
    aim(actor, solids);
  });
  lattice.resize(null, scene.fine);
}

// a resized canvas is empty until it is drawn again
function layout() {
  if (!lattice) return;
  place();
  draw(performance.now());
}

let resizeTimer = 0;
const resized = new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(layout, RESIZE_MS);
});

function watchRatio() {
  const ratio = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  ratio.addEventListener(
    'change',
    () => {
      layout();
      watchRatio();
    },
    { once: true },
  );
}

function setScene(route) {
  const now = performance.now();
  const kept = poolStays && chosenActor();
  poolStays = false;
  if (scene) resized.unobserve(scene.screen);
  scene = sceneOf(route);
  resized.observe(scene.screen);
  actors = scene.objects.map(createActor);
  lattice.tint(actors.map(actor => actor.color));
  cloudFrom = null;
  const same = kept && actors.find(actor => actor.chosen && actor.name === kept.name);
  if (same) same.seconds = kept.seconds;
  fade =
    same || reducedMotion.matches
      ? LIT
      : { from: kept ? 0 : levelAt(now), to: 1, since: now, ms: SCREEN_IN_MS };
  place();
  draw(now);
  pace(now);
}

// on a phone Projects and a project's page have one pool, so the object holds still between them
function sharesPool(from, to) {
  if (!lattice || !POOLED.matches || (from === 'work') === (to === 'work')) return false;
  const opened = from === 'work' ? to : from;
  if (!opened.startsWith('work/')) return false;
  // a page that opens on its footage has no pool of its own
  if (document.querySelector(`[data-route="${opened}"] > :is(.reel, .clip)`)) return false;
  if (from === 'work') {
    const actor = actors.find(({ key }) => `work/${key}` === opened);
    return actor.chosen && actor.shown === 1 && !demoDrawnAt.has(opened);
  }
  return demoAt(performance.now()) === 0 && Math.abs(scroller.scrollTop) < 1;
}

function showPause() {
  const route = currentRoute();
  const demo = document.querySelector(`[data-route="${route}"] .project-art.demo`);
  const art = lattice && (hasPictures(route) || movesByItself());
  pauseButton.hidden = reducedMotion.matches || !(art || demo);
}

function linked() {
  linkedAt = reducedMotion.matches ? -Infinity : performance.now();
  refresh();
}

function landing(found) {
  solids = found;
  landedAt = reducedMotion.matches ? -Infinity : performance.now();
  for (const actor of actors) aim(actor, solids);
  refresh();
}

function begin() {
  lattice = createLattice(canvas);
  if (!lattice) {
    showStills();
    return;
  }
  lattice.onLost(() => (lostTimer = setTimeout(giveUp, LOST_MS)));
  lattice.onRestored(() => clearTimeout(lostTimer));
  canvas.hidden = false;
  resized.observe(scroller);
  setScene(currentRoute());
  watchRatio();
  document.fonts.addEventListener('loadingdone', layout);
  lattice.ready.then(ok => (ok ? linked() : giveUp()));
  loadSolids().then(landing, giveUp);
}

function giveUp() {
  if (!lattice) return;
  clearTimeout(lostTimer);
  offFrame(tick);
  resized.disconnect();
  lattice.destroy();
  lattice = null;
  canvas.hidden = true;
  document.dispatchEvent(new Event('artgone'));
  showStills();
  showPause();
}

function handBack() {
  film = null;
  if (!lattice) return;
  if (filmed) {
    fade = LIT;
    linkedAt = -Infinity;
    landedAt = -Infinity;
    actors.forEach(startAfterFilm);
  }
  layout();
  refresh();
}

// For the startup's film: director(picture, now, solids) changes each picture before it is drawn,
// and returns false once the film is over. direct(null) ends it from outside.
export function direct(director) {
  if (!director) {
    handBack();
  } else if (lattice) {
    film = director;
    layout();
  }
  return artRuns();
}

export const artRuns = () => Boolean(lattice);

// the chosen robot starts its kth move, or stands in the middle of it where nothing moves by itself
export function perform(k) {
  const actor = chosenActor();
  if (!actor?.item.mesh?.moves) return;
  actor.seconds = startMove(actor.item, actor.item.mesh, k, isPaused() || reducedMotion.matches);
  refresh();
}

export const currentMove = () => currentRobotMove;

on('leaving', /^/, ({ from, to }) => {
  if (reducedMotion.matches) return;
  poolStays = sharesPool(from, to);
  if (poolStays) return;
  const now = performance.now();
  fade = { from: levelAt(now), to: 0, since: now, ms: SCREEN_OUT_MS };
  refresh();
});
on('enter', /^/, route => {
  if (lattice) setScene(route);
  showPause();
});
on('select', /^(work)?$/, key => {
  for (const actor of actors) choose(actor, actor.key === key);
  refresh();
});
POOLED.addEventListener('change', () => {
  if (lattice) setScene(currentRoute());
});

document.addEventListener('stillchange', refresh);
reducedMotion.addEventListener('change', () => {
  showPause();
  if (reducedMotion.matches) {
    fade = LIT;
    for (const actor of actors) actor.seconds = 0;
  }
  document.dispatchEvent(new Event('stillchange'));
});

document.addEventListener('demodrawn', event => {
  const { route } = event.target.closest('section.screen').dataset;
  if (demoDrawnAt.has(route)) return;
  demoDrawnAt.set(route, reducedMotion.matches ? -Infinity : performance.now());
  refresh();
});

addEventListener('framesslow', giveUp);
document.addEventListener('visibilitychange', trial.skip);
addEventListener('gameopen', trial.skip);

begin();
showPause();
