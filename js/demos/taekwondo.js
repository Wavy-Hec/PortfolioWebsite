// The taekwondo figure: one clip of two jumping spin kicks, played by three figures that take off
// together. Dragging across turns them, and the time line scrubs.
import { atOnce } from '../art/pause.js';
import { fitCanvas, inksOf, onResize } from '../dom.js';
import { motionSetting, offFrame, onFrame } from '../frames.js';
import { DEG } from '../math.js';
import { createGrid, paintStage, paintTrace, robotMarkY } from './taekwondo/draw.js';
import { CLIP_S, inAir, KICKS, poseAt } from './taekwondo/motion.js';

// the top of the first jump, where it rests, and where it starts over before coming back there
const REST_S = 2.45;
const LEAD_S = 1.2;
const SLOW = 0.3;
const FIRST_YAW = 130 * DEG;
const TURN_PER_PX = 0.6 * DEG;
const TURN_PER_KEY = 15 * DEG;
const INKS = {
  floor: '--fog-lit',
  shadow: '--fog',
  far: '--accent-mid',
  middle: '--accent',
  near: '--sq-bright',
};

const root = document.querySelector('.tkd');
const stage = root.querySelector('.tkd-stage');
const canvas = stage.querySelector('canvas');
const ctx = canvas.getContext('2d');
const markLabel = stage.querySelector('.tkd-mark');
const slow = stage.querySelector('.tkd-slow');
const hint = stage.querySelector('.tkd-hint');
const traces = [...root.querySelectorAll('.tkd-lanes canvas')].map(line => line.getContext('2d'));
const play = root.querySelector('.hold');
const time = root.querySelector('input');

let t = REST_S;
let yaw = FIRST_YAW;
let grid = null;
let inks = {};
let playing = false;
// whether a play has been through the end, so that it stops at the next rest
let wrapped = false;
let onScreen = false;
let dragX = null;

function paint() {
  if (!grid) return;
  const poses = KICKS.map(kick => poseAt(kick, t));
  paintStage(ctx, grid, poses, yaw, inks);
  traces.forEach((trace, i) => {
    const { clientWidth, clientHeight } = trace.canvas;
    paintTrace(trace, clientWidth, clientHeight, KICKS[i], t, inks);
  });
  time.value = t;
  slow.classList.toggle('on', playing && inAir(t));
  // not while it plays, or a screen reader would talk all the way through
  if (!playing) say();
}

function layOut() {
  const { clientWidth: width, clientHeight: height } = stage;
  if (!width) return;
  grid = createGrid(width, height, KICKS.length);
  for (const drawing of [ctx, ...traces]) fitCanvas(drawing);
  markLabel.style.top = `${robotMarkY(grid)}px`;
  paint();
}

function say() {
  const air = inAir(t) ? ', in the air' : '';
  time.setAttribute('aria-valuetext', `${t.toFixed(1)} seconds${air}`);
}

function run() {
  const moves = playing && onScreen;
  (moves ? onFrame : offFrame)(step);
  play.textContent = playing ? 'Pause' : 'Play';
}

function setPlaying(on) {
  playing = on;
  wrapped = false;
  run();
  paint();
}

function step(dt) {
  t += dt * (inAir(t) ? SLOW : 1);
  if (t >= CLIP_S) {
    t = LEAD_S;
    wrapped = true;
  }
  if (wrapped && t >= REST_S) {
    t = REST_S;
    setPlaying(false);
  } else {
    paint();
  }
}

// the site's Pause and reduced motion hold it where it is. Its own Play still works after Pause
function heedStill() {
  if (playing && atOnce()) setPlaying(false);
}

function turn(by) {
  yaw += by;
  const degrees = Math.round(yaw / DEG) % 360;
  stage.setAttribute('aria-valuenow', (degrees + 360) % 360);
  hint.hidden = true;
  paint();
}

function listen() {
  play.addEventListener('click', () => setPlaying(!playing));
  time.addEventListener('input', () => {
    t = Number(time.value);
    setPlaying(false);
  });

  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button) return;
    dragX = event.clientX;
    stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (dragX === null || !event.isPrimary) return;
    const by = event.clientX - dragX;
    dragX = event.clientX;
    if (by) turn(by * TURN_PER_PX);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    stage.addEventListener(type, () => {
      dragX = null;
    });
  }
  // the arrows turn the figures here, and do not move through the page
  stage.addEventListener('keydown', event => {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    turn(by * TURN_PER_KEY);
  });

  document.addEventListener('stillchange', heedStill);
  motionSetting.addEventListener('change', heedStill);
}

function start() {
  stage.tabIndex = 0;
  stage.setAttribute('role', 'slider');
  stage.setAttribute('aria-label', 'Turn the figures, in degrees');
  stage.setAttribute('aria-valuemin', 0);
  stage.setAttribute('aria-valuemax', 359);
  stage.setAttribute('aria-valuenow', Math.round(yaw / DEG));
  time.max = CLIP_S;
  root.classList.add('ready');
  inks = inksOf(root, INKS);
  listen();
  heedStill();
  layOut();
  onResize(stage, layOut);

  // it starts by itself the first time most of it is seen
  let begun = false;
  new IntersectionObserver(
    entries => {
      const { isIntersecting, intersectionRatio } = entries.at(-1);
      onScreen = isIntersecting;
      if (!begun && intersectionRatio >= 0.6) {
        begun = true;
        if (!atOnce()) playing = true;
      }
      run();
    },
    { threshold: [0, 0.6] },
  ).observe(stage);
}

start();
