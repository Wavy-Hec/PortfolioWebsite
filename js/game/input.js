import { overlay, parts } from './dialog.js';
import { choke, knock, toggleBox } from './player.js';
import { leaveScreen, pause, startBriefing } from './screens.js';
import { toggleSound, wakeAudio } from './sound.js';
import { game } from './state.js';

const { exit, frame, mute, retry, screen } = parts;
const MOVE_KEYS = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'];
const ACTION_KEYS = { b: toggleBox, k: knock, f: choke };
const ACTION_PADS = { box: toggleBox, knock, choke, pause };

function moveFocus(backward) {
  const buttons = [mute, exit, retry].filter(button => !button.hidden);
  const focused = buttons.indexOf(document.activeElement);
  const next = backward ? Math.max(focused, 0) - 1 : (focused + 1) % buttons.length;
  buttons.at(next).focus();
}

function pressKey(key, shift) {
  const playing = game.mode === 'playing';
  switch (key) {
    case 'escape':
      if (playing) pause();
      else exit.click();
      return true;
    case 'tab':
      moveFocus(shift);
      return true;
    case 'enter':
    case ' ':
      leaveScreen();
      return true;
    case 'r':
      if (['playing', 'paused', 'over'].includes(game.mode)) startBriefing();
      return true;
    default:
      if (!playing || !(key in ACTION_KEYS)) return false;
      ACTION_KEYS[key]();
      return true;
  }
}

export function onKeyDown(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  const onButton = document.activeElement.matches('.game-button');
  if (onButton && (key === 'enter' || key === ' ')) return;

  event.stopImmediatePropagation();
  wakeAudio();
  if (key === 'shift') {
    game.held.add('run');
    return;
  }
  const isMove = MOVE_KEYS.includes(key);
  if (isMove) game.held.add(key);
  const handled = isMove || event.repeat || pressKey(key, event.shiftKey);
  if (handled) event.preventDefault();
}

export function onKeyUp(event) {
  event.stopImmediatePropagation();
  const key = event.key.toLowerCase();
  game.held.delete(key === 'shift' ? 'run' : key);
}

mute.addEventListener('click', event => {
  wakeAudio();
  const muted = toggleSound();
  mute.textContent = muted ? 'SND OFF' : 'SND ON';
  mute.classList.toggle('off', muted);
  // a pointer click (detail > 0) returns focus to the frame, or Enter would keep toggling sound
  if (event.detail) frame.focus();
});
screen.addEventListener('click', leaveScreen);
retry.addEventListener('click', event => {
  event.stopPropagation();
  wakeAudio();
  startBriefing();
});

function onPad(pad, types, action) {
  const listener = event => {
    event.preventDefault(); // or a touch would arrive a second time as a mouse event
    action();
  };
  for (const type of types) pad.addEventListener(type, listener, { passive: false });
}

for (const pad of overlay.querySelectorAll('[data-hold]')) {
  const { hold } = pad.dataset;
  onPad(pad, ['touchstart', 'mousedown'], () => {
    wakeAudio();
    game.held.add(hold);
  });
  onPad(pad, ['touchend', 'touchcancel', 'mouseup', 'mouseleave'], () => game.held.delete(hold));
}
for (const pad of overlay.querySelectorAll('[data-press]')) {
  onPad(pad, ['touchstart', 'mousedown'], () => {
    wakeAudio();
    ACTION_PADS[pad.dataset.press]();
  });
}
