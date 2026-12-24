// Big Shell, a hidden top-down stealth game. js/codec.js fetches it the first time it is asked for.
// rules.js plays each frame, scene.js draws it, and screens.js has the screens in between.
import { endCall, tuneIn } from './call.js';
import { fitCanvas } from './canvas.js';
import { hideToast, overlay, parts } from './dialog.js';
import { onKeyDown, onKeyUp } from './input.js';
import { update } from './rules.js';
import { prepareScene, render } from './scene.js';
import { pause, startTitle } from './screens.js';
import { stopAlertMusic } from './sound.js';
import { game } from './state.js';

const page = document.querySelectorAll('body > :is(header, main, footer, .skip)');
let listeners = null; // an AbortController
let focusedBefore = null;
let lastFrame = 0;

// importing this module waits for the styles, so the game never shows without them
const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = import.meta.resolve('../../css/game.css');
await new Promise((resolve, reject) => {
  styles.onload = resolve;
  styles.onerror = reject;
  document.head.append(styles);
});

function onFrame(now) {
  if (!game.open) return;
  requestAnimationFrame(onFrame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (game.mode !== 'playing') return;
  update(dt);
  render();
}

function onResize() {
  const changed = fitCanvas();
  if (!changed) return;
  prepareScene();
  if (game.mode !== 'playing') render();
}

export function openGame() {
  if (game.open) return;
  game.open = true;
  // js/frames.js stops the page's frame loop on gameopen and starts it again on gameclose
  document.body.classList.add('game-open');
  dispatchEvent(new Event('gameopen'));
  focusedBefore = document.activeElement;
  for (const part of page) part.inert = true;

  listeners = new AbortController();
  const { signal } = listeners;
  document.addEventListener('keydown', onKeyDown, { capture: true, signal });
  document.addEventListener('keyup', onKeyUp, { capture: true, signal });
  document.addEventListener('visibilitychange', () => document.hidden && pause(), { signal });
  // an unfocused window still gets animation frames but no keys
  addEventListener('blur', pause, { signal });
  addEventListener('resize', onResize, { signal });

  overlay.hidden = false;
  overlay.classList.remove('out');
  requestAnimationFrame(() => overlay.classList.add('in'));
  parts.frame.focus();
  tuneIn(parts.frequency);
  fitCanvas();
  startTitle();
  requestAnimationFrame(onFrame);
}

function closeGame() {
  if (!game.open) return;
  game.open = false;
  listeners.abort();
  stopAlertMusic();
  hideToast();
  endCall();
  document.body.classList.remove('game-open');
  dispatchEvent(new Event('gameclose'));
  for (const part of page) part.inert = false;
  focusedBefore.focus();
  overlay.classList.replace('in', 'out');
  setTimeout(() => (overlay.hidden = !game.open), 260); // the length of its animation
}
parts.exit.addEventListener('click', closeGame);
