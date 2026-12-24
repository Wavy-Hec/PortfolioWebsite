// The page's one frame loop. It sleeps with nothing subscribed, a hidden tab or an open game.

const REDUCED = '(prefers-reduced-motion: reduce)';
// the setting can change during a visit, so read .matches each time
export const reducedMotion = matchMedia(REDUCED);
// 'change' is heard on this one. Chrome never sends it from a list whose .matches was read after the
// change and before the next frame, as the art reads the other in every frame
export const motionSetting = matchMedia(REDUCED);

const FRAME_MS = 1000 / 30;

const steady = new Set();
const everyFrame = new Set();
let frame = 0;
let timer = 0;
let last = 0;
let lastSteady = 0;

const secondsSince = (then, now) => Math.min(0.05, (now - then) / 1000 || 0.016);

function call(fn, dt, now) {
  try {
    fn(dt, now);
  } catch (error) {
    reportError(error);
  }
}

// frame stays set until every subscriber has run, so that one added meanwhile starts no second loop
function tick(now) {
  // next to a subscriber at the display's rate, the others still run about 30 times a second
  const due = !everyFrame.size || now - lastSteady > FRAME_MS - 4;
  if (steady.size && due) {
    const dt = secondsSince(lastSteady, now);
    lastSteady = now;
    // a copy, because a subscriber may leave or move to the other set as it runs
    for (const fn of [...steady]) call(fn, dt, now);
  }
  const dt = secondsSince(last, now);
  last = now;
  for (const fn of [...everyFrame]) call(fn, dt, now);
  frame = 0;
  if (everyFrame.size) {
    frame = requestAnimationFrame(tick);
  } else if (steady.size) {
    const wait = FRAME_MS - (performance.now() - now);
    timer = setTimeout(() => {
      timer = 0;
      frame = requestAnimationFrame(tick);
    }, wait);
  }
}

function start() {
  const gameOpen = document.body.classList.contains('game-open');
  if (reducedMotion.matches || frame || document.hidden || gameOpen) return;
  if (timer) {
    // a subscriber at the display's rate does not wait out the 30 fps pause
    if (!everyFrame.size) return;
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
  steady.delete(fn);
  everyFrame.delete(fn);
}

// calls fn(seconds since its last call, now) about 30 times a second, or at the display's rate
export function onFrame(fn, { rate } = {}) {
  offFrame(fn);
  (rate === 'display' ? everyFrame : steady).add(fn);
  start();
}

document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
motionSetting.addEventListener('change', () => (reducedMotion.matches ? stop() : start()));
addEventListener('gameopen', stop);
addEventListener('gameclose', start);
