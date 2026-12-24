// The talking fighters' figure: the visitor says one of the seven words, and the player turns by what
// the project's game means by it, fires, and runs to the rival it hits. Ten rivals make a round.
import { atOnce } from '../art/pause.js';
import { fitCanvas, inksOf, onResize } from '../dom.js';
import { offFrame, onFrame } from '../frames.js';
import {
  END_S,
  SHOT_S,
  TURN_S,
  VIEW_WIDE,
  drawArena,
  lookFrom,
  reach,
} from './fighters/picture.js';
import {
  FIRST_RIVAL,
  START,
  angle,
  distance,
  nextRival,
  turnFor,
  wordFor,
  wrap,
} from './fighters/rule.js';

const RIVALS = 10;
// facing up the screen, so that the player's left is the visitor's
const START_DEG = 90;
const INKS = {
  accent: '--accent',
  mid: '--accent-mid',
  dim: '--accent-dim',
  bright: '--sq-bright',
  crate: '--fog-lit',
  wall: '--fog',
  floor: '--fog',
  void: '--void',
};

const root = document.querySelector('.talk');
const arena = root.querySelector('.talk-arena');
const canvas = arena.querySelector('canvas');
const ctx = canvas.getContext('2d');
const buttons = [...root.querySelectorAll('.talk-word')];
const meanings = root.querySelector('.talk-meanings');
const tally = root.querySelector('.talk-tally');
const end = root.querySelector('.talk-end');
const again = end.querySelector('button');
const status = root.querySelector('.talk-status');
const where = root.querySelector('.talk-where');

const state = {
  at: START,
  floor: lookFrom(START),
  facing: START_DEG,
  rival: FIRST_RIVAL,
  shot: null,
  age: END_S,
  showAll: false,
  inks: {},
  font: '',
};
let hits = 0;
let said = 0;
let cell = 0;

const isDone = () => hits === RIVALS;

// where the rival is, as a clock face around the player
function hourOf(rival) {
  const toTheRight = -wrap(angle(state.at, rival) - state.facing);
  return ((Math.round(toTheRight / 30) + 11) % 12) + 1;
}

const needed = () => `You needed ${said} words for ${RIVALS} rivals.`;
const sayWhere = () => `The rival is at ${hourOf(state.rival)} o’clock.`;

function show() {
  if (!cell) return;
  drawArena(ctx, cell, state);
  where.textContent = state.rival ? sayWhere() : '';
  // the count and the end wait for the shot to land
  const landed = !state.shot || state.age >= TURN_S + SHOT_S;
  const shown = hits - (!landed && state.shot.hit ? 1 : 0);
  [...tally.children].forEach((mark, i) => mark.classList.toggle('on', i < shown));
  const isOver = isDone() && state.age >= END_S;
  if (isOver && end.hidden) {
    const hadFocus = root.contains(document.activeElement);
    end.hidden = false;
    if (hadFocus) again.focus({ preventScroll: true });
  }
}

function finish() {
  offFrame(frame);
  state.age = END_S;
  show();
}

function frame(dt) {
  state.age += dt;
  if (state.age >= END_S || atOnce()) finish();
  else show();
}

function say(word) {
  if (isDone()) return;
  said++;
  buttons.forEach((button, i) => button.setAttribute('aria-pressed', i === word - 1));
  const turn = turnFor(word);
  state.facing = wrap(state.facing + turn);
  const { at: from, floor, facing, rival: target } = state;
  // it is hit if it now stands straight ahead
  const hit = wordFor(from, facing, target) === 4;
  // a hit flies to the rival, a miss straight on to the wall
  const aim = hit ? angle(from, target) : facing;
  const length = hit ? distance(from, target) : reach(from, facing);
  state.shot = { from, floor, facing, turn, target, hit, aim, length };
  if (hit) {
    hits++;
    state.at = target;
    state.floor = lookFrom(target);
    state.rival = isDone() ? null : nextRival(target, facing, word);
  }

  if (isDone()) end.querySelector('p').textContent = needed();
  status.textContent =
    `Word ${word}: ${hit ? 'hit' : 'missed'}. ${hits} of ${RIVALS}. ` +
    (isDone() ? needed() : sayWhere());

  state.age = 0;
  if (atOnce()) finish();
  else {
    show();
    onFrame(frame, { rate: 'display' });
  }
}

function restart() {
  hits = 0;
  said = 0;
  state.facing = START_DEG;
  state.shot = null;
  state.rival = nextRival(state.at, START_DEG, 0);
  state.age = END_S;
  end.hidden = true;
  buttons.forEach(button => button.setAttribute('aria-pressed', 'false'));
  status.textContent = `New round. ${sayWhere()}`;
  show();
  buttons[3].focus({ preventScroll: true });
}

function layOut() {
  // hidden: onResize() has it laid out when it shows
  if (!canvas.clientWidth) return;
  state.inks = inksOf(root, INKS);
  state.font = getComputedStyle(root).fontFamily;
  cell = canvas.clientWidth / VIEW_WIDE;
  fitCanvas(ctx);
  show();
}

buttons.forEach((button, i) =>
  button.addEventListener('click', () => {
    // Safari does not focus a clicked button, and the number keys work from within the figure
    button.focus({ preventScroll: true });
    say(i + 1);
  }),
);
root.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
  if (/^[1-7]$/.test(event.key)) say(Number(event.key));
});
meanings.addEventListener('click', () => {
  state.showAll = !state.showAll;
  meanings.setAttribute('aria-pressed', state.showAll);
  if (state.showAll) {
    status.textContent =
      '4 is straight ahead. 3, 2 and 1 are further and further to the left, ' +
      '5, 6 and 7 further and further to the right.';
  }
  show();
});
again.addEventListener('click', restart);

tally.append(...Array.from({ length: RIVALS }, () => document.createElement('i')));
root.classList.add('ready');
layOut();
onResize(arena, layOut);
// the numbers' font can arrive after they are drawn
document.fonts.addEventListener('loadingdone', () => show());
new IntersectionObserver(entries => {
  if (!entries.at(-1).isIntersecting && state.age < END_S) finish();
}).observe(arena);
