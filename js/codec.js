// The way into the hidden game: 140.85, clicked or typed, or the Konami code rings the codec, and
// the game is fetched while it rings.
import { announce } from './announce.js';

const FREQUENCY = '140.85';
const KONAMI = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
];
const dial = document.getElementById('codec-launch');
let audio = null;
let launching = false;
let launchTimer = 0;

function ring() {
  audio = audio || new AudioContext();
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

function finishLaunch() {
  launching = false;
  clearTimeout(launchTimer);
}

async function openGame() {
  try {
    const { openGame: open } = await import('./game/game.js');
    open();
  } catch {
    finishLaunch();
    announce('Codec link failed. Reload the page to try again.');
  }
}

function launchGame() {
  if (launching || document.body.classList.contains('game-open')) return;
  launching = true;
  // a stalled fetch frees the dial after ten seconds
  launchTimer = setTimeout(finishLaunch, 10000);

  const mark = document.createElement('div');
  mark.className = 'mgs-alert';
  mark.textContent = '!';
  mark.setAttribute('aria-hidden', 'true');
  document.body.appendChild(mark);
  setTimeout(() => mark.remove(), 1600);

  announce('Incoming codec call. Opening the game.');
  // the beat before the game opens covers its fetch
  setTimeout(openGame, 650);
  ring();
}

addEventListener('gameopen', finishLaunch);
addEventListener('gameclose', () => announce(''));
dial.addEventListener('click', launchGame);

let konamiIndex = 0;
let typed = '';
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, [contenteditable]')) {
    konamiIndex = 0;
    return;
  }

  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (key === KONAMI[konamiIndex]) konamiIndex++;
  else konamiIndex = key === KONAMI[0] ? 1 : 0;
  if (konamiIndex === KONAMI.length) {
    konamiIndex = 0;
    launchGame();
  }

  if (e.key.length !== 1) return;
  typed = (typed + e.key).slice(-FREQUENCY.length);
  if (typed === FREQUENCY) {
    typed = '';
    dial.classList.add('dialed');
    setTimeout(() => dial.classList.remove('dialed'), 1300);
    launchGame();
  }
});
