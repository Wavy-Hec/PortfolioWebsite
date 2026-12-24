// The walk: the projects stand along an avenue, and a visitor walks the robot dog among them. It has
// a canvas of its own, drawn with the renderer and the models that the site has already.
import { createLattice } from '../art/lattice.js';
import { isPaused, isStill, stir } from '../art/pause.js';
import { colorOf } from '../art/scenes.js';
import { loadSolids } from '../art/solids.js';
import { createTrial } from '../art/trial.js';
import { onResize } from '../dom.js';
import { offFrame, onFrame, reducedMotion } from '../frames.js';
import { back, currentRoute, on } from '../screens.js';
import { createDog, dog, lookedAt, move } from './dog.js';
import { pictureOf, standUnder } from './picture.js';
import { showSeen, visit } from './seen.js';
import { letGo, listen, padIsUsed, steering } from './steer.js';
import { hangIn, measureAll, place, tagAt } from './tags.js';
import { fit, floorUnder, follow } from './view.js';
import { furnish, keepClear, setWidth, spotBefore, standAt, stands } from './world.js';

const ROUTE = 'walk';
// the help goes once the dog has walked this far
const HELP_FOR = 5;
const ALL_LIT_S = 3;
// the dog is at a thing when it looks at a point this near to it, and only that thing is lit, which
// takes so long
const REACH = 3.9;
const LIGHTS_IN_S = 0.1;
// the dog, its legs and the camera have come to rest this long after its last step
const SETTLES_S = 1;
const TRIAL_FRAMES = 60;
const SLOW_FRAME_MS = 34;
const PAD_ASKED_MS = 250;

const screen = document.querySelector(`[data-route="${ROUTE}"]`);
const canvas = screen.querySelector('canvas');

let lattice = null;
let world = null;
let walker = null;
let near = null;
let seconds = 0;
let walked = 0;
let stoodS = 0;
let litUntil = 0;
let isSimple = false;
let trial = null;
let visiting = null;
let rate = '';

const open = () => near && tagAt(near).click();

function draw() {
  lattice.frame(pictureOf(world, walker, { seconds, isSimple }));
  place(near);
}

// brings each thing's light nearer to what it is to be
function light(dt) {
  const share = 1 - Math.exp(-dt / LIGHTS_IN_S);
  for (const stand of stands) {
    const goal = stand === near || seconds < litUntil ? 1 : 0;
    stand.light += (goal - stand.light) * share;
  }
}

function tick(dt, now) {
  trial.time(now);
  // the trial may have ended the walk
  if (!world) return;
  // nothing moves by itself while the art is paused or under reduced motion
  const isCalm = isPaused() || reducedMotion.matches;
  if (!isCalm) seconds += dt;
  move(steering({ open, back }), dt);
  if (padIsUsed()) stir();
  walker.pose(dt);
  follow(reducedMotion.matches ? 0 : dt);
  walked += Math.abs(dog.speed) * dt;
  screen.classList.toggle('underway', walked > HELP_FOR);
  near = standAt(lookedAt(), REACH);
  if (near && visit(near)) litUntil = seconds + ALL_LIT_S;
  light(isCalm ? Infinity : dt);
  stoodS = dog.speed || dog.turning ? 0 : stoodS + dt;
  const canChange = !isCalm || stoodS < SETTLES_S;
  if (currentRoute() === ROUTE && canChange) draw();
  pace();
}

// while the dog stands, what moves by itself gets about 30 frames a second, once the trial is over
function pace() {
  const wanted = trial.running || stoodS < SETTLES_S ? 'display' : 'steady';
  if (reducedMotion.matches || wanted === rate) return;
  rate = wanted;
  trial.skip();
  onFrame(tick, { rate });
}

// The page's own loop (js/frames.js) stands still under reduced motion, but here the dog still goes
// where it is led
let ownFrame = 0;
let ownLast = 0;
function ownLoop(now) {
  ownFrame = requestAnimationFrame(ownLoop);
  tick(Math.min(0.05, (now - ownLast) / 1000), now);
  ownLast = now;
}

let padAsked = 0;
function stop() {
  offFrame(tick);
  rate = '';
  cancelAnimationFrame(ownFrame);
  clearInterval(padAsked);
}

// after minutes without a key, a pointer or a touch the frames stop. A controller makes no events, so
// it is asked now and then whether it is in use again
function run() {
  stop();
  if (!visiting) return;
  const isResting = isStill() && !isPaused();
  if (isResting) padAsked = setInterval(() => padIsUsed() && stir(), PAD_ASKED_MS);
  else if (reducedMotion.matches) ownFrame = requestAnimationFrame(ownLoop);
  else pace();
}

const startTrial = () => {
  trial = createTrial(gaps => gaps.length >= TRIAL_FRAMES, SLOW_FRAME_MS, 'walkslow');
};

// a slow machine gets a simpler picture, and if that is no help, the way back to Projects
function simplify() {
  if (isSimple) {
    giveUp();
    return;
  }
  isSimple = true;
  startTrial();
}

function giveUp() {
  leave();
  world = null;
  lattice?.destroy();
  screen.classList.remove('live');
  document.documentElement.classList.add('no-walk');
}

function layOut() {
  if (!world || !screen.clientWidth) return;
  // whole device pixels, so that the squares stay sharp
  const [w, h] = [screen.clientWidth, screen.clientHeight].map(
    px => Math.floor(px * devicePixelRatio) / devicePixelRatio,
  );
  Object.assign(canvas.style, { width: `${w}px`, height: `${h}px` });
  lattice.resize({ width: w, height: h, dpr: devicePixelRatio, across: innerWidth });
  setWidth(world, fit(w, h));
  measureAll();
  follow(0);
  draw();
}

function inPicture(clientX, clientY) {
  const { left, top } = canvas.getBoundingClientRect();
  return { x: clientX - left, y: clientY - top };
}

// up to the thing that is pointed at, or else to that point of the floor
function whereTo(clientX, clientY) {
  const point = inPicture(clientX, clientY);
  const stand = standUnder(point);
  if (stand) return spotBefore(stand, dog);
  const floor = floorUnder(point.x, point.y);
  return floor && keepClear(floor);
}

function enter() {
  if (!world) return;
  visiting = new AbortController();
  const { signal } = visiting;
  listen({
    screen,
    whereTo,
    // a tap on the thing that is lit opens it, as its name does
    tap(clientX, clientY) {
      if (near && standUnder(inPicture(clientX, clientY)) === near) open();
    },
    tellPad: isThere => screen.classList.toggle('with-pad', isThere),
    signal,
  });
  document.addEventListener('stillchange', run, { signal });
  document.addEventListener(
    'keydown',
    event => {
      const { activeElement } = document;
      if (event.key === 'Enter' && activeElement.matches('body, main, .screen-title')) open();
    },
    { signal },
  );
  trial.skip();
  walker.pose(0);
  layOut();
  run();
}

function leave() {
  visiting?.abort();
  visiting = null;
  stop();
  letGo();
  Object.assign(dog, { speed: 0, turning: 0 });
}

async function start() {
  lattice = createLattice(canvas);
  const [linked, solids] = await Promise.all([lattice?.ready, loadSolids().catch(() => null)]);
  if (!linked || !solids) {
    giveUp();
    return;
  }
  world = furnish(solids);
  walker = createDog(solids);
  hangIn(screen);
  showSeen(screen);
  lattice.tint(stands.map(stand => colorOf(tagAt(stand))));
  startTrial();
  addEventListener('walkslow', simplify);
  screen.classList.add('live');
  if (currentRoute() === ROUTE) enter();
}

on('enter', ROUTE, enter);
on('leave', ROUTE, leave);
onResize(screen, layOut);
start();
