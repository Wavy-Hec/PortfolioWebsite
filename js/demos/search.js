// The search figure: three robots look for the same chair in the same room, and only their memory
// differs. A toy: rays stand in for the camera and fixed rules for the vision-language model.
import { offFrame, onFrame, reducedMotion } from '../frames.js';
import { smoothstep } from '../math.js';
import {
  createPlan,
  drawPlan,
  hintSpot,
  MARK_S,
  paintFloor,
  sizePlans,
  updatePlan,
} from './search/plan.js';
import {
  chairCell,
  MAX_STEPS,
  moveChair,
  pickSpot,
  reset,
  robots,
  step,
  STEP_S,
} from './search/robots.js';
import { between, cellNear, cellOf, centers, distance, ROOM_H_M, ROOM_W_M } from './search/room.js';

const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;

// simulated seconds in a second
const SIM_SPEED = 3;
// the story it tells by itself: the robots find the chair, and after a pause it moves here
const STORY_PAUSE_S = 1.2;
const STORY_CHAIR = cellOf(42, 5);
const SLIDE_S = 0.8;
// once the chair lands, time for the eye to come back to the robots
const HOLD_S = 0.6;
const GRAB_PX = 16;
const DRAG_PX = 4;

const root = document.querySelector('.search');
const hint = root.querySelector('.search-hint');
const result = root.querySelector('.search-result');
const rooms = [...root.querySelectorAll('.search-room')].map((el, i) => {
  const canvas = el.querySelector('canvas');
  const [steps, stale] = el.querySelectorAll('dd');
  return { el, canvas, robot: robots[i], plan: createPlan(canvas, robots[i]), steps, stale };
});
const plans = rooms.map(room => room.plan);

let width = 0;
let height = 0;
let hintRoom = null;
let hintBox = null;

let slide = null;
let drag = null;
let untilStory = 0;
let hold = 0;
let stepClock = 0;
let settled = false;
let searching = false;

let handedOver = false;
let onScreen = false;
let began = false;
let paused = false;
// under reduced motion and while paused, a search plays out at once
const atOnce = () => reducedMotion.matches || paused;

function chairAt() {
  if (drag) return centers[drag.cell];
  if (slide) return between(slide.from, centers[slide.cell], smoothstep(0, 1, slide.t));
  return centers[chairCell()];
}

function paint() {
  const chair = chairAt();
  for (const room of rooms) {
    drawPlan(room.plan, stepClock / STEP_S, chair, room === hintRoom && hintBox);
  }
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function outcome({ found, steps, staleRevisits }) {
  let text = 'not found';
  if (found) text = steps ? count(steps, 'step') : 'in view';
  return staleRevisits ? `${text}, ${count(staleRevisits, 'stale revisit')}` : text;
}

function report() {
  const names = ['No memory', 'Never revised', 'Revised'];
  const [blind, kept, revised] = robots.map((robot, i) => {
    const line = document.createElement('span');
    line.className = 'line';
    line.textContent = `${names[i]}: ${outcome(robot)}.`;
    return line;
  });
  result.replaceChildren(blind, ' ', kept, ' ', revised);
}

function placeHint() {
  const { offsetWidth: w, offsetHeight: h } = hint;
  const { left, top } = hintSpot(hintRoom.plan, w, h, chairAt());
  hintBox = [left - 4, top - 3, w + 8, h + 6];
  hint.style.left = left + 'px';
  hint.style.top = top + 'px';
}

function sync() {
  for (const { robot, plan, steps, stale } of rooms) {
    updatePlan(plan, atOnce());
    steps.textContent = robot.steps === MAX_STEPS ? `${MAX_STEPS}+` : robot.steps;
    stale.textContent = robot.remembers ? robot.staleRevisits : '–';
  }
  if (!searching || !settled) return;
  searching = false;
  report();
  if (handedOver) return;
  hint.classList.add('on');
  placeHint();
}

function wake() {
  if (onScreen && began && !atOnce()) onFrame(frame);
}

const marksAreDone = () => plans.every(plan => plan.markAge >= MARK_S);

function frame(dt) {
  const isMoving = slide || drag || (hold <= 0 && !settled) || !marksAreDone();
  if (slide) {
    slide.t += dt / SLIDE_S;
    if (slide.t >= 1) place(slide.cell);
  } else if (!drag) {
    runRobots(dt);
  }
  for (const plan of plans) plan.markAge += dt;
  if (isMoving) paint();
  if (settled && !slide && !drag && untilStory <= 0 && marksAreDone()) offFrame(frame);
}

function runRobots(dt) {
  if (hold > 0) {
    hold -= dt;
  } else if (!settled) {
    stepClock += dt * SIM_SPEED;
    if (stepClock < STEP_S) return;
    stepClock -= STEP_S;
    settled = !step();
    if (settled) stepClock = 0;
    sync();
  } else if (untilStory > 0) {
    untilStory -= dt;
    if (untilStory <= 0) startSlide(STORY_CHAIR);
  }
}

function startSlide(cell) {
  slide = { from: chairAt(), cell, t: 0 };
  wake();
}

function settle() {
  while (step());
  settled = true;
}

function place(cell) {
  slide = null;
  settled = false;
  if (moveChair(cell)) {
    searching = true;
    result.replaceChildren();
  }
  if (atOnce()) {
    settle();
    sync();
    paint();
  } else {
    hold = HOLD_S;
    sync();
    wake();
  }
}

const sendTo = cell => (atOnce() ? place(cell) : startSlide(cell));

function restart() {
  reset();
  slide = null;
  drag = null;
  untilStory = STORY_PAUSE_S;
  hold = 0;
  stepClock = 0;
  settled = false;
  searching = false;
  result.replaceChildren();
  plans.forEach(paintFloor);
  if (reducedMotion.matches) {
    settle();
    moveChair(STORY_CHAIR);
    settle();
    untilStory = 0;
    searching = true;
  }
  sync();
  paint();
  wake();
}

function handOver() {
  handedOver = true;
  began = true;
  untilStory = 0;
  hint.classList.remove('on');
  hintBox = null;
  // the results of the visitor's own moves are read out, and not that of the story
  result.setAttribute('role', 'status');
}

function layout() {
  const { canvas } = rooms[0];
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  sizePlans(plans, width, height);
  hintRoom = rooms[rooms[2].el.offsetTop > rooms[0].el.offsetTop ? 2 : 0];
  hintRoom.el.append(hint);
  if (hintBox) placeHint();
  paint();
}

function pointIn(canvas, e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * ROOM_W_M,
    y: ((e.clientY - rect.top) / rect.height) * ROOM_H_M,
  };
}

const isOnChair = (canvas, e) =>
  distance(pointIn(canvas, e), chairAt()) * (width / ROOM_W_M) <= GRAB_PX;

// a press on the chair drags it once the pointer moves, and a press on the floor sends it there
let press = null;
for (const { canvas } of rooms) {
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const grab = e.pointerType !== 'touch' && isOnChair(canvas, e);
    press = { canvas, grab, x: e.clientX, y: e.clientY };
    if (grab) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag && press?.grab && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= DRAG_PX) {
      handOver();
      slide = null;
      drag = { cell: chairCell() };
      canvas.style.cursor = 'grabbing';
      wake();
    }
    if (drag) {
      drag.cell = cellNear(pointIn(canvas, e));
      if (atOnce()) paint();
    } else if (FINE) {
      canvas.style.cursor = isOnChair(canvas, e) ? 'grab' : '';
    }
  });
  const release = e => {
    if (drag) {
      const { cell } = drag;
      drag = null;
      canvas.style.cursor = 'grab';
      if (cell === chairCell()) paint();
      else place(cell);
    } else if (press?.canvas === canvas && e.type === 'pointerup' && !isOnChair(canvas, e)) {
      handOver();
      sendTo(cellNear(pointIn(canvas, e)));
    }
    press = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  // like a button: a press that leaves the room does nothing
  canvas.addEventListener('pointerleave', () => {
    if (!drag) press = null;
  });
}

root.querySelector('.search-move').addEventListener('click', () => {
  handOver();
  sendTo(pickSpot());
});
root.querySelector('.search-reset').addEventListener('click', () => {
  handOver();
  restart();
});
const pauseButton = root.querySelector('.search-pause');
pauseButton.addEventListener('click', () => {
  paused = !paused;
  pauseButton.firstElementChild.textContent = paused ? 'Play' : 'Pause';
  if (paused) offFrame(frame);
  else wake();
});

const whileOnScreen = new IntersectionObserver(entries => {
  onScreen = entries.at(-1).isIntersecting;
  if (onScreen) wake();
  else offFrame(frame);
});
// the story starts once the last room is whole on the screen, or fills a screen too short for it
const untilWhole = new IntersectionObserver(
  entries => {
    const isWhole = entry =>
      entry.intersectionRatio >= 0.99 ||
      entry.intersectionRect.height >= 0.9 * entry.rootBounds.height;
    if (!entries.some(isWhole)) return;
    untilWhole.disconnect();
    began = true;
    wake();
  },
  // 0.99, not 1: a canvas's height is fractional
  { threshold: [0, 0.9, 0.99] },
);

hint.textContent = FINE ? 'Drag the chair' : 'Tap a spot';
root.classList.add('ready');
// reduced motion starts with a whole search, which gets a task of its own
setTimeout(() => {
  layout();
  restart();
  // a press then writes its result at once: the region has to be there before it
  if (reducedMotion.matches) result.setAttribute('role', 'status');
  whileOnScreen.observe(root.querySelector('.search-rooms'));
  untilWhole.observe(rooms[2].canvas);
});

matchMedia('(forced-colors: active)').addEventListener('change', layout);
// the hint's font can arrive after the hint is placed
document.fonts.addEventListener('loadingdone', () => {
  if (!hintBox) return;
  placeHint();
  paint();
});

let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    // a phone's toolbar resizes the window, but not the rooms
    const { canvas } = rooms[0];
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) layout();
  }, 150);
});
