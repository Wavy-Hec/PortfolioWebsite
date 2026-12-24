// The art's stage: one canvas behind the screens, which draws each screen's scene (scenes.js),
// follows the selection and fades with the words.
import { motionSetting, offFrame, onFrame, reducedMotion } from '../frames.js';
import { clamp, smoothstep } from '../math.js';
import { currentRoute, on, PHONE, POOLED, SCREEN_IN_MS, SCREEN_OUT_MS } from '../screens.js';
import {
  advance,
  aim,
  arrive,
  arriving,
  carryOn,
  choose,
  createActor,
  follow,
  itemOf,
  lively,
  restart,
  stand,
  startAfterFilm,
} from './actors.js';
import { canvas, placeCanvas } from './canvas.js';
import { fadeAt } from './fade.js';
import { affordable, FLIGHT_MS, HELD_KEY_MS, pathOf, regrid, timeTakeOff } from './flight.js';
import { createLattice } from './lattice.js';
import * as light from './light.js';
import { clockTime, moveTime, startMove } from './motion.js';
import { isPaused, isStill, pauseButton } from './pause.js';
import { hasPictures, sceneOf } from './scenes.js';
import { loadFirst, loadSolids } from './solids.js';
import { showStills } from './stills.js';
import { advanceTurn, isTurned, onDrag } from './touch.js';
import { createTrial } from './trial.js';

// as a screen fades in, its fog is whole from this level on
const FOG_WHOLE_AT = 0.5;
const MESHES_IN_MS = 250;
const DEMO_OUT_MS = 150;
const RESIZE_MS = 150;
// the stills take over once the context has been lost this long
const LOST_MS = 1000;
// makes up for rounding on the way to a moment of a recording and back
const ROUNDING_S = 1e-6;
// the program for flights is compiled this long after the first picture
const FLIGHT_LINK_MS = 300;
const TRIAL_MS = 1000;
const SLOW_FRAME_MS = 60;

const LIT = { from: 0, to: 1, since: -Infinity, ms: 1 };

const scroller = document.getElementById('main');
const trial = createTrial(
  gaps => gaps.reduce((sum, gap) => sum + gap, 0) >= TRIAL_MS,
  SLOW_FRAME_MS,
);

let lattice = null;
// the meshes that are here: at first only the menu's robot and the opening's pieces
let solids = null;
let allLanded = false;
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
// the colors the renderer has, which it numbers from 1
let tints = [];
let toldOfRobot = '';

let lightAt = 0;
let lightMoves = false;

// squares on their way to the objects now chosen: { loaded, since, progress, fogComes }
let flight = null;
// where the canvas lay as a screen whose squares are to fly started to leave
let departure = null;
let choseAt = -Infinity;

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
  if (!cloudFrom || (!flight && !going && coming.shown === 1)) cloudFrom = coming;
  return {
    pool,
    amount: smoothstep(0, FOG_WHOLE_AT, level),
    // it clears around an object that lights up
    well: scene.misty ? 0 : Math.max(0, ...items.map(item => item.gain)),
    t: fogSeconds,
    place: [...cloudFrom.cloud, ...coming.cloud],
    from: cloudFrom.item.tint,
    to: coming.item.tint,
    swap: cloudFrom === coming ? 0 : (flight?.progress ?? (1 - going + coming.shown) / 2),
  };
}

// where the chosen robot is in its recording: a time and a frame of it, the move it is at, and
// whether the visitor holds it there
export function robotNow() {
  const actor = chosenActor();
  const moves = actor?.item.mesh?.moves;
  if (!moves) return null;
  const { fps, frameCount, starts } = moves;
  const seconds = moveTime(actor.seconds) % (frameCount / fps);
  const frame = Math.floor(seconds * fps) % frameCount;
  return { seconds, frame, frameCount, fps, starts, move: actor.item.move, held: actor.held };
}

// says 'robotframe' on document when that, or the Pause button, has changed
function tellRobot() {
  const robot = robotNow();
  if (!robot) return;
  const news = `${robot.frame} ${robot.move} ${robot.held} ${isPaused()}`;
  if (news === toldOfRobot) return;
  toldOfRobot = news;
  document.dispatchEvent(new Event('robotframe'));
}

// whether the light on any of the items is still on its way to where the pointer is
function followLight(items, now) {
  const corner = canvas.getBoundingClientRect();
  const elapsed = now - lightAt;
  lightAt = now;
  const moving = items.filter(item => light.follow(item, corner, elapsed));
  for (const item of moving) item.settled = false;
  return moving.length > 0;
}

const standing = () => actors.filter(actor => actor.item.mesh && actor.box && actor.shown);

function tint(colors) {
  tints = colors;
  lattice.tint(colors);
}

const mayFly = () =>
  Boolean(lattice && allLanded) &&
  !film &&
  !isPaused() &&
  !reducedMotion.matches &&
  affordable() &&
  lattice.canFly();

// the squares of the last frame, where its grid lay, their colors, and the time it took to read them
function pickUp(corner = canvas.getBoundingClientRect()) {
  const started = performance.now();
  const squares = lattice.squares();
  const grid = { pitch: lattice.pitch, left: corner.left, top: corner.top };
  return { squares, grid, colors: tints, ms: performance.now() - started };
}

// sends squares picked up to where the chosen objects have theirs at rest
function takeOff({ squares, ms }, now, fogComes = false) {
  const started = performance.now();
  actors.forEach(stand);
  const corner = canvas.getBoundingClientRect();
  const items = standing().map(actor => {
    const item = itemOf(actor, 1);
    // the light is there at once, as the squares are to land in it
    light.follow(item, corner, Infinity);
    return item;
  });
  const loaded = lattice.load(pathOf(squares, lattice.squares(items)));
  flight = { loaded, since: now, progress: 0, fogComes };
  timeTakeOff(ms + performance.now() - started);
}

// ends a flight, if there is one: the next frame shows the objects themselves
function land() {
  if (flight) lattice.unload(flight.loaded);
  flight = null;
}

function draw(now) {
  if (flight && (flight.progress === 1 || isPaused() || reducedMotion.matches)) land();
  if (flight) flight.progress = clamp((now - flight.since) / FLIGHT_MS);
  const level = Math.min(levelAt(now), 1 - demoAt(now));
  const shown = level ? standing() : [];
  const items = shown.map(actor => itemOf(actor, Math.min(level, objectsAt(now))));
  lightMoves = followLight(items, now);
  if (shown.some(actor => actor.chosen)) tellRobot();
  const fog = fogAt(flight?.fogComes ? flight.progress : level, items);
  const picture = { above: placed.above, items, fog };
  if (film && linkedAt < Infinity) {
    if (!film(picture, now, solids)) {
      handBack();
      return;
    }
    filmed = true;
  }
  if (flight) lattice.fly(flight.loaded, flight.progress, picture);
  else lattice.frame(picture);
}

// a screen, an object or a demo is on its way in or out
function answering(now) {
  if (placed.blank) return false;
  if (flight) return true;
  if (!fade.to || now - startOf(fade.since) < fade.ms) return true;
  if (now - startOf(landedAt) < MESHES_IN_MS) return true;
  if (now - demoDrawnAt.get(scene.route) < DEMO_OUT_MS) return true;
  if (lightMoves) return true;
  if (!isPaused() && actors.some(actor => isTurned(actor.turn))) return true;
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
    for (const actor of actors) advanceTurn(actor.turn, dt);
    if (!flight && levelAt(now) === 1 && objectsAt(now) === 1) {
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
  const before = JSON.stringify([placed, lattice.pitch]);
  place();
  // a flight's squares are bound for where the objects were
  if (JSON.stringify([placed, lattice.pitch]) !== before) land();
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
  // read before anything is resized
  const carried = departure && mayFly() ? pickUp(departure) : null;
  departure = null;
  land();
  const kept = poolStays && chosenActor();
  poolStays = false;
  if (scene) resized.unobserve(scene.screen);
  scene = sceneOf(route);
  resized.observe(scene.screen);
  actors = scene.objects.map(createActor);
  const colors = actors.map(actor => actor.color);
  tint(colors);
  cloudFrom = null;
  const same = kept && actors.find(actor => actor.chosen && actor.name === kept.name);
  if (same) carryOn(same, kept);
  toldOfRobot = '';
  fade =
    same || carried || reducedMotion.matches
      ? LIT
      : { from: kept ? 0 : levelAt(now), to: 1, since: now, ms: SCREEN_IN_MS };
  place();
  if (carried && !placed.blank) {
    const corner = canvas.getBoundingClientRect();
    const onto = { pitch: lattice.pitch, left: corner.left, top: corner.top };
    const moved = regrid(carried, onto, colors.length);
    tint([...colors, ...moved.colors]);
    takeOff({ ...carried, squares: moved.squares }, now, true);
  }
  draw(now);
  pace(now);
}

// from the menu to Projects and back, in a window that shows every project's art at once
const fliesBetween = (from, to, now) =>
  mayFly() &&
  !PHONE.matches &&
  [from, to].sort().join() === ',work' &&
  !placed.blank &&
  levelAt(now) === 1;

// Where one object at a time is shown, another choice swaps it for the next one. Says which object
// goes and which squares, if they are to fly
function swapTo(key, now) {
  const going = chosenActor();
  // while a screen changes, a choice is made for the next one, whose objects are not here yet
  if (!going?.solo || going.key === key || currentRoute() !== scene.route) return null;
  const held = now - choseAt < HELD_KEY_MS;
  choseAt = now;
  const whole = levelAt(now) === 1 && objectsAt(now) === 1 && !demoDrawnAt.has(scene.route);
  const from = !held && whole && mayFly() ? pickUp() : null;
  land();
  return from && { going, from };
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
  const art = lattice && (route === 'walk' || hasPictures(route) || movesByItself());
  // the figures heed it too, so once the site is paused every page has the way back
  pauseButton.hidden = reducedMotion.matches || !(art || demo || isPaused());
}

const prepareFlights = () => setTimeout(() => lattice?.prepareFlights(), FLIGHT_LINK_MS);

function linked() {
  linkedAt = reducedMotion.matches ? -Infinity : performance.now();
  refresh();
  prepareFlights();
}

function landing(found) {
  solids = found;
  // what stood without its mesh until now comes up; what is there already stays
  if (actors.some(actor => actor.shown && !actor.item.mesh)) {
    landedAt = reducedMotion.matches ? -Infinity : performance.now();
  }
  for (const actor of actors) aim(actor, solids);
  refresh();
}

function begin() {
  lattice = createLattice(canvas);
  if (!lattice) {
    showStills();
    return;
  }
  lattice.onLost(() => {
    land();
    lostTimer = setTimeout(giveUp, LOST_MS);
  });
  lattice.onRestored(() => {
    clearTimeout(lostTimer);
    prepareFlights();
  });
  canvas.hidden = false;
  resized.observe(scroller);
  setScene(currentRoute());
  watchRatio();
  document.fonts.addEventListener('loadingdone', layout);
  lattice.ready.then(ok => (ok ? linked() : giveUp()));
  loadFirst().then(landing, giveUp);
  loadSolids().then(meshes => {
    allLanded = true;
    landing(meshes);
  }, giveUp);
}

function giveUp() {
  if (!lattice) return;
  clearTimeout(lostTimer);
  offFrame(tick);
  resized.disconnect();
  land();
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
  actor.held = false;
  refresh();
}

// stops the chosen robot at a time of its recording
export function holdAt(seconds) {
  const actor = chosenActor();
  if (!actor?.item.mesh?.moves) return;
  actor.held = true;
  actor.seconds = clockTime(seconds + ROUNDING_S);
  actor.item.crossing = null;
  refresh();
}

export function goOn() {
  const actor = chosenActor();
  if (!actor) return;
  actor.held = false;
  refresh();
}

// the turn of the object that a press may take hold of
function turnInReach() {
  const actor = chosenActor();
  const there = actor?.turnable && actor.item.mesh && actor.box;
  return lattice && !film && !flight && there ? actor.turn : null;
}

// frames at the display's rate draw a turn soon enough; otherwise it is drawn now
function turned() {
  if (rate !== 'display') refresh();
}

light.onPointer(() => {
  if (!lattice || film || lightMoves || placed.blank) return;
  lightMoves = true;
  lightAt = performance.now();
  refresh();
});
onDrag(turnInReach, turned);
on('leaving', /^/, ({ from, to }) => {
  if (reducedMotion.matches) return;
  poolStays = sharesPool(from, to);
  if (poolStays) return;
  const now = performance.now();
  if (fliesBetween(from, to, now)) {
    departure = canvas.getBoundingClientRect();
    return;
  }
  land();
  fade = { from: levelAt(now), to: 0, since: now, ms: SCREEN_OUT_MS };
  refresh();
});
on('enter', /^/, route => {
  if (lattice) setScene(route);
  showPause();
});
on('select', /^(work)?$/, key => {
  const now = performance.now();
  const swap = swapTo(key, now);
  for (const actor of actors) choose(actor, actor.key === key);
  if (swap) {
    cloudFrom = swap.going;
    takeOff(swap.from, now);
  }
  refresh();
});
POOLED.addEventListener('change', () => {
  if (lattice) setScene(currentRoute());
});

document.addEventListener('stillchange', refresh);
motionSetting.addEventListener('change', () => {
  showPause();
  if (reducedMotion.matches) {
    fade = LIT;
    actors.forEach(restart);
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
