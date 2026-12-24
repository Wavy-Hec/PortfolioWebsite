// The Pause button holds everything that moves by itself, and so do three minutes without a key,
// a pointer, a touch or a scroll. 'stillchange' on document says that something is held or let go.
const REST_AFTER_MS = 180000;
const PAUSED_KEY = 'ambient-paused';

export const pauseButton = document.querySelector('.band .pause');

let paused = false;
let resting = false;
let restTimer = 0;

export const isPaused = () => paused;
export const isStill = () => paused || resting;

const tell = () => document.dispatchEvent(new Event('stillchange'));

function labelButton() {
  pauseButton.firstElementChild.textContent = paused ? 'Play' : 'Pause';
}

function rest(on) {
  resting = on;
  tell();
}

function stir() {
  clearTimeout(restTimer);
  restTimer = setTimeout(rest, REST_AFTER_MS, true);
  if (resting) rest(false);
}

try {
  paused = localStorage.getItem(PAUSED_KEY) === '1';
} catch {}
labelButton();

pauseButton.addEventListener('click', () => {
  paused = !paused;
  labelButton();
  try {
    if (paused) localStorage.setItem(PAUSED_KEY, '1');
    else localStorage.removeItem(PAUSED_KEY);
  } catch {}
  tell();
});

for (const type of ['keydown', 'pointermove', 'pointerdown', 'wheel', 'touchstart']) {
  addEventListener(type, stir, { passive: true });
}
document.getElementById('main').addEventListener('scroll', stir, { passive: true });
stir();
