// The page's one frame loop: about 30 frames a second, or the display's rate for what answers a
// visitor's input. It sleeps while nothing is subscribed, the tab is hidden or the game is open.
// a visitor may ask for less motion during a visit, so read .matches when it is needed
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const FRAME_MS = 1000 / 30;
const gameOpen = () => document.body.classList.contains('game-open');

const subscribers = [];
const everyFrame = [];
let frame = 0;
let timer = 0;
let last = 0;
let lastSteady = 0;

const secondsSince = (then, now) => Math.min(0.05, (now - then) / 1000 || 0.016);

// a subscriber that throws is reported, and stops neither the loop nor the others
function call(fn, dt, now) {
  try {
    fn(dt, now);
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
  }
}

// frame stays set until a tick has run its subscribers, so one added inside it starts no
// second loop
function tick(now) {
  // beside a subscriber at the display's rate the others still run about 30 times a second
  const due = !everyFrame.length || now - lastSteady > FRAME_MS - 4;
  if (subscribers.length && due) {
    const dt = secondsSince(lastSteady, now);
    lastSteady = now;
    // a copy, because a drawing may unsubscribe inside its own tick
    for (const fn of subscribers.slice()) call(fn, dt, now);
  }
  const dt = secondsSince(last, now);
  last = now;
  for (const fn of everyFrame.slice()) call(fn, dt, now);
  frame = 0;
  if (everyFrame.length) {
    frame = requestAnimationFrame(tick);
  } else if (subscribers.length) {
    const wait = Math.max(0, FRAME_MS - (performance.now() - now));
    timer = setTimeout(() => {
      timer = 0;
      frame = requestAnimationFrame(tick);
    }, wait);
  }
}

function start() {
  if (reducedMotion.matches || frame || document.hidden || gameOpen()) return;
  if (timer) {
    // a subscriber at the display's rate does not wait out the 30 fps pause
    if (!everyFrame.length) return;
    clearTimeout(timer);
    timer = 0;
  } else {
    last = performance.now();
    lastSteady = last;
  }
  frame = requestAnimationFrame(tick);
}

function stop() {
  cancelAnimationFrame(frame);
  clearTimeout(timer);
  frame = 0;
  timer = 0;
}

export function offFrame(fn) {
  for (const list of [subscribers, everyFrame]) {
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  }
}

// calls fn(seconds since its last call, now) about 30 times a second, or with { rate: 'display' }
// on every animation frame
export function onFrame(fn, { rate } = {}) {
  offFrame(fn);
  (rate === 'display' ? everyFrame : subscribers).push(fn);
  start();
}

document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
reducedMotion.addEventListener('change', () => (reducedMotion.matches ? stop() : start()));
addEventListener('gameopen', stop);
addEventListener('gameclose', start);
