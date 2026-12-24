// The way into the hidden game: 140.85, clicked or typed, or the Konami code rings the codec.
import { announce } from './announce.js';
import { make } from './dom.js';
import { headingOf } from './routes.js';
import { currentRoute } from './screens.js';

const FREQUENCY = '140.85';
const KONAMI =
  'ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a'.split(' ');

const dial = document.getElementById('codec-launch');
let audio = null;
let launchTimer = 0;
let konamiIndex = 0;
let typed = '';

function ring() {
  audio ??= new AudioContext();
  audio.resume();
  const start = audio.currentTime;
  [0, 0.12, 0.32, 0.44].forEach((offset, i) => {
    const beep = audio.createOscillator();
    const gain = audio.createGain();
    const at = start + offset;
    beep.type = 'square';
    beep.frequency.value = i % 2 ? 1245 : 1660;
    gain.gain.setValueAtTime(0.05, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
    beep.connect(gain).connect(audio.destination);
    beep.start(at);
    beep.stop(at + 0.09);
  });
}

function endLaunch() {
  clearTimeout(launchTimer);
  launchTimer = 0;
}

async function openGame() {
  try {
    const game = await import('./game/game.js');
    game.openGame();
  } catch {
    endLaunch();
    announce('Codec link failed. Reload the page to try again.');
  }
}

function launchGame() {
  if (launchTimer || document.body.classList.contains('game-open')) return;
  // a stalled fetch frees the dial after ten seconds
  launchTimer = setTimeout(endLaunch, 10000);

  const mark = make('div', { className: 'mgs-alert', ariaHidden: 'true' }, '!');
  document.body.append(mark);
  setTimeout(() => mark.remove(), 1600);

  announce('Incoming codec call. Opening the game.');
  // the beat before the game opens covers its fetch
  setTimeout(openGame, 650);
  ring();
}

dial.addEventListener('click', launchGame);
addEventListener('gameopen', endLaunch);
addEventListener('gameclose', () => {
  announce('');
  // the game has given the focus back by then; if nothing had it, the screen's heading takes it
  setTimeout(() => {
    if (document.activeElement.closest('.band, main')) return;
    headingOf(currentRoute()).focus({ preventScroll: true });
  });
});

document.addEventListener('keydown', ({ key, target }) => {
  if (target.matches('input, textarea, [contenteditable]')) {
    konamiIndex = 0;
    return;
  }

  const letter = key.length === 1;
  const pressed = letter ? key.toLowerCase() : key;
  if (pressed === KONAMI[konamiIndex]) konamiIndex++;
  else konamiIndex = pressed === KONAMI[0] ? 1 : 0;
  if (konamiIndex === KONAMI.length) launchGame();

  if (!letter) return;
  typed = (typed + key).slice(-FREQUENCY.length);
  if (typed !== FREQUENCY) return;
  dial.classList.add('dialed');
  setTimeout(() => dial.classList.remove('dialed'), 1300);
  launchGame();
});
