// The Go2 figure: a robot that walks at the speed and the heading a visitor sets, and a dial for
// the heading. A command reaches the robot at the navigator's next tick and holds until the one
// after.
import { artRuns } from '../art/stage.js';
import { onResize } from '../dom.js';
import { offFrame, onFrame, reducedMotion } from '../frames.js';
import { clamp } from '../math.js';
import { drawDial, layoutDial } from './drive/dial.js';
import { holdStride, robot, standsStill, walk } from './drive/gait.js';
import {
  bringModel,
  DRAWN_S,
  drawSketch,
  dropModel,
  layoutSketch,
  TAGGED_S,
} from './drive/sketch.js';
import { easeGlows, glowsSettled, listenToTags } from './drive/tags.js';

const CONTROL_HZ = 100; // the trained checkpoint's control rate
const MAX_YAW_DPS = 90;
const STILL_PHASE = 0.42; // three quarters through a stance
const forcedColors = matchMedia('(forced-colors: active)');

const figure = document.querySelector('.drive');
const sketch = figure.querySelector('.sketch');
const speedInput = figure.querySelector('#go2-speed');
const headingInput = figure.querySelector('#go2-heading');
const [speedHeld, headingHeld] = figure.querySelectorAll('.held');
const [speedNext, headingNext] = figure.querySelectorAll('.next');
const tickButtons = [...figure.querySelectorAll('.interval button')];
const pauseButton = figure.querySelector('.drive-pause');
const lamp = figure.querySelector('.lamp');
const rateText = lamp.nextSibling;
const status = figure.querySelector('[role="status"]');

const readSliders = () => ({ speed: +speedInput.value, heading: +headingInput.value });
// the command the visitor asks for, and the one the robot has
let wanted = readSliders();
let held = wanted;
const pending = () => wanted.speed !== held.speed || wanted.heading !== held.heading;

let stepsPerTick = +figure.querySelector('.interval [aria-pressed="true"]').value;
let sinceTick = 0;
let lastInput = 0;
let unsaid = false;
let yaw = held.heading;

let age = 0; // seconds since the sketch came into view
let entered = false;
let figureSeen = false;
let sketchSeen = false;
let paused = false;

const degrees = h => `${h > 0 ? '+' : ''}${String(h).replace('-', '−')}°`;
const degreesInWords = h => {
  if (h === 0 || Math.abs(h) === 180) return `${Math.abs(h)} degrees`;
  return `${Math.abs(h)} degrees to the ${h > 0 ? 'right' : 'left'}`;
};

function showCommand() {
  speedHeld.textContent = held.speed.toFixed(1);
  headingHeld.textContent = degrees(held.heading);
  speedNext.textContent = wanted.speed === held.speed ? '' : `→ ${wanted.speed.toFixed(1)}`;
  headingNext.textContent = wanted.heading === held.heading ? '' : `→ ${degrees(wanted.heading)}`;
}

function describeSliders() {
  speedInput.setAttribute('aria-valuetext', `${wanted.speed.toFixed(1)} meters per second`);
  headingInput.setAttribute('aria-valuetext', degreesInWords(wanted.heading));
}

function announce() {
  const course = `on a heading of ${degreesInWords(held.heading)}`;
  status.textContent = held.speed
    ? `The robot now walks at ${held.speed.toFixed(1)} meters per second ${course}.`
    : `The robot now stands ${course}.`;
}

// one pixel, which the stylesheet makes a lamp: a change of style would repaint far more of the page
lamp.width = 1;
lamp.height = 1;
const lampCtx = lamp.getContext('2d');
let lampOn = false;

function setLamp(on) {
  if (on === lampOn) return;
  lampOn = on;
  if (on) lampCtx.fillRect(0, 0, 1, 1);
  else lampCtx.clearRect(0, 0, 1, 1);
}

function layout() {
  // hidden: onResize() has it laid out when it shows
  if (!sketch.clientWidth) return;
  // forced colors repaint the page but not a canvas, so the drawings take the text's color
  const ink = getComputedStyle(sketch).color;
  layoutSketch(ink);
  layoutDial(ink);
  lampCtx.fillStyle = ink;
}

function draw() {
  drawSketch(age);
  drawDial(yaw, held.heading, wanted.heading);
}

function redraw() {
  layout();
  draw();
}

function tickNavigator(dt) {
  sinceTick += dt;
  const period = stepsPerTick / CONTROL_HZ;
  if (sinceTick < period) return;
  sinceTick %= period;
  // lit for one tick and dark for the next, so it never flashes more than three times a second
  setLamp(!lampOn);
  if (pending()) {
    held = wanted;
    showCommand();
    unsaid = true;
  }
  // one message, once the sliders have come to rest
  if (unsaid && performance.now() - lastInput > 300) {
    unsaid = false;
    announce();
  }
}

// turns the robot toward its heading, the shorter way round
function turn(dt) {
  if (yaw === held.heading) return;
  const error = ((held.heading - yaw + 540) % 360) - 180;
  if (Math.abs(error) < 0.1) yaw = held.heading;
  else yaw += clamp(error * 4, -MAX_YAW_DPS, MAX_YAW_DPS) * dt;
}

const showTags = () => figure.classList.add('resolved');

const steering = () => held.speed > 0 || robot.speed > 0 || yaw !== held.heading || pending();
const resting = () =>
  !steering() && !unsaid && standsStill() && glowsSettled() && (age > TAGGED_S || !entered);

function frame(dt) {
  if (entered) age += dt;
  if (age > TAGGED_S) showTags();
  tickNavigator(dt);
  walk(age < DRAWN_S ? 0 : held.speed, dt);
  turn(dt);
  easeGlows(dt);
  // the lamp keeps the navigator's time while it steers, not while a tag lights up
  if (!steering()) setLamp(false);
  if (sketchSeen && entered) drawSketch(age);
  drawDial(yaw, held.heading, wanted.heading);
  if (resting()) sleep();
}

function wake() {
  if (figureSeen && !paused) onFrame(frame);
}

function sleep() {
  offFrame(frame);
  setLamp(false);
}

// a stride held as it is, with the command in force at once: how the robot answers while it is
// paused and under reduced motion
function hold() {
  held = wanted;
  yaw = held.heading;
  showCommand();
  easeGlows(Infinity);
  holdStride(held.speed);
  draw();
}

function answer() {
  if (reducedMotion.matches || paused) hold();
  else wake();
}

function command() {
  wanted = readSliders();
  lastInput = performance.now();
  describeSliders();
  showCommand();
  answer();
}

for (const input of [speedInput, headingInput]) {
  input.addEventListener('input', command);
  // a touch that turns out to be a scroll puts the slider and the command back
  let before = null;
  input.addEventListener('pointerdown', ({ pointerType }) => {
    before = pointerType === 'touch' ? { value: input.value, held, unsaid } : null;
  });
  input.addEventListener('pointercancel', () => {
    if (!before) return;
    input.value = before.value;
    ({ held, unsaid } = before);
    before = null;
    command();
  });
}

for (const button of tickButtons) {
  button.addEventListener('click', () => {
    stepsPerTick = +button.value;
    for (const other of tickButtons) other.setAttribute('aria-pressed', other === button);
    rateText.data = `every ${stepsPerTick} steps`;
  });
}

// shows the sketch whole at once
function finish() {
  entered = true;
  age = Math.max(age, TAGGED_S);
  showTags();
}

pauseButton.addEventListener('click', () => {
  paused = !paused;
  pauseButton.firstElementChild.textContent = paused ? 'Play' : 'Pause';
  if (paused) {
    finish();
    sleep();
    hold();
  } else {
    wake();
  }
});

// a focused tag is never left invisible
listenToTags({ onFocus: finish, onChange: answer });

layout();
// the browser may have restored the sliders from history
describeSliders();
showCommand();
figure.classList.add('live');

if (reducedMotion.matches) {
  robot.phase = STILL_PHASE;
  finish();
  hold();
} else {
  draw();
  new IntersectionObserver(entries => {
    figureSeen = entries.at(-1).isIntersecting;
    if (figureSeen) wake();
    else sleep();
  }).observe(figure);
  new IntersectionObserver(
    entries => {
      const { isIntersecting, intersectionRatio } = entries.at(-1);
      sketchSeen = isIntersecting;
      // to draw itself, or to show a robot that came to rest off the screen
      if (sketchSeen) wake();
      if (entered || intersectionRatio < 0.15) return;
      entered = true;
      // the tags come even where frames are throttled or the sketch has already scrolled away
      setTimeout(() => {
        if (age >= TAGGED_S) return;
        finish();
        drawSketch(age);
      }, 1600);
    },
    { threshold: [0, 0.15] },
  ).observe(sketch);
}

function dropRobot() {
  dropModel();
  draw();
}

if (artRuns() && !forcedColors.matches) bringModel(dropRobot).then(draw);
document.addEventListener('artgone', dropRobot);
forcedColors.addEventListener('change', () => {
  if (forcedColors.matches) dropModel();
  redraw();
});

// the tags are placed by their width, which changes when the web font arrives
document.fonts.addEventListener('loadingdone', redraw);
onResize(sketch, redraw);
