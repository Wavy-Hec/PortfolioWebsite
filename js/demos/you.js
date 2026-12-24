// "Be the model": the visitor finds the chair with what one camera sees and a note of where it was, in
// the room of the day, and is then measured against the three robots above.
import { announce } from '../announce.js';
import { atOnce } from '../art/pause.js';
import { colorOf } from '../art/scenes.js';
import { onResize } from '../dom.js';
import { motionSetting, offFrame, onFrame } from '../frames.js';
import { currentRoute, on } from '../screens.js';
import { createEyes } from './search/eyes.js';
import { MAX_STEPS } from './search/robots.js';
import { centers, sees, viewFrom } from './search/room.js';
import { canWalk, noteOf, press, raceAll, roomOf, startVisit } from './search/visit.js';
import { drawWays, lengthOf } from './search/ways.js';

const ROUTE = 'work/vlm';
const GLIDE_S = 0.18;
// how long the chair stays in view before the plan opens over it
const FOUND_MS = 1200;
const DRAW_S = 2;
const COPIED_MS = 2000;
const DAY_MS = 864e5;
const KEYS = { ArrowLeft: 'left', ArrowUp: 'walk', ArrowRight: 'right' };

const root = document.querySelector('.you');
const find = name => root.querySelector(`.you-${name}`);
const frameBox = find('frame');
const map = find('map');
const play = find('play');
const note = find('note');
const clue = find('clue');
const gone = find('gone');
const moves = find('moves');
const walkButton = moves.querySelector('[data-move="walk"]');
const stepCount = find('steps').querySelector('b');
const end = find('end');
const result = find('result');
const counts = find('counts');
const another = find('another');
const copy = find('copy');

const dayOf = time => new Date(time).toISOString().slice(0, 10);

// the room the address asks for, or else today's
function askedDay() {
  const asked = new URLSearchParams(location.search).get('room') ?? '';
  const isDay = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked));
  return isDay ? asked : dayOf(Date.now());
}

let canvas = find('eyes');
let eyes = null;
let opening = false;
let day = askedDay();
let visit = null;
// the pose on the screen, which lags the visit's while the view glides
let drawn = null;
let glide = null;
let plan = null;
let drawnS = 0;
let foundTimer = 0;
let copiedTimer = 0;
let repeatedAt = 0;

const bringIn = el =>
  el.scrollIntoView({ block: 'nearest', behavior: atOnce() ? 'instant' : 'smooth' });

function render(pose) {
  drawn = pose;
  const chair = centers[visit.room.chair];
  // only once found: between two steps the glide could show what no step saw
  eyes.show(pose, visit.found && sees(viewFrom(pose), chair) ? chair : null);
}

function tell() {
  clue.textContent = noteOf(visit);
  gone.textContent = visit.struck ? 'Not there.' : '';
  note.classList.toggle('struck', visit.struck);
  stepCount.textContent = visit.steps;
  walkButton.setAttribute('aria-disabled', !canWalk(visit));
}

function glideOn(dt) {
  glide.t = Math.min(1, glide.t + dt / GLIDE_S);
  // fastest at first, so that a press is answered at once
  const share = 1 - (1 - glide.t) ** 2;
  const { from } = glide;
  const to = visit.pose;
  const mix = key => from[key] + (to[key] - from[key]) * share;
  render({ x: mix('x'), y: mix('y'), heading: mix('heading') });
  if (glide.t === 1) arrive();
}

function arrive() {
  offFrame(glideOn);
  glide = null;
  render(visit.pose);
  if (!visit.found) return;
  announce(`You found the chair in ${visit.steps} steps.`);
  if (atOnce()) endVisit();
  else foundTimer = setTimeout(endVisit, FOUND_MS);
}

function move(name) {
  if (!eyes || visit.found) return;
  press(visit, name);
  tell();
  glide = { from: drawn, t: 0 };
  if (atOnce()) arrive();
  else onFrame(glideOn, { rate: 'display' });
}

const draw = () => drawWays(map, plan, (drawnS / DRAW_S) * plan.longest);

function drawOn(dt) {
  drawnS = Math.min(DRAW_S, drawnS + dt);
  draw();
  if (drawnS === DRAW_S) offFrame(drawOn);
}

// the fewest steps first
function rank(runs) {
  const stepsOf = row => runs[row.dataset.who].steps;
  const rows = [...counts.children].sort((a, b) => stepsOf(a) - stepsOf(b));
  for (const row of rows) {
    const { found, steps } = runs[row.dataset.who];
    row.lastElementChild.textContent = found ? steps : `${MAX_STEPS}+`;
  }
  counts.append(...rows);
}

function openPlan() {
  const runs = raceAll(visit.room);
  const others = Object.values(runs).map(run => run.way);
  plan = {
    revisedSteps: runs.revised.steps,
    way: visit.way,
    others,
    note: centers[visit.room.note],
    chair: centers[visit.room.chair],
    longest: Math.max(...[visit.way, ...others].map(lengthOf)),
  };
  result.textContent = `You found the chair in ${visit.steps} steps`;
  rank({ you: visit, ...runs });
  showEnd(true);
  drawnS = atOnce() ? DRAW_S : 0;
  draw();
  if (drawnS < DRAW_S) onFrame(drawOn);
}

function endVisit() {
  const hadFocus = play.contains(document.activeElement);
  openPlan();
  if (hadFocus) another.focus({ preventScroll: true });
  bringIn(end);
}

function showEnd(ended) {
  map.hidden = end.hidden = !ended;
  play.hidden = ended;
}

function enterRoom() {
  offFrame(drawOn);
  plan = null;
  visit = startVisit(roomOf(day));
  showEnd(false);
  tell();
  render(visit.pose);
}

// from when the game nears the screen until the page is left. A game that was left goes on
async function open() {
  if (eyes || opening) return;
  opening = true;
  const made = await createEyes(canvas, colorOf(root));
  opening = false;
  if (!made) {
    root.hidden = true;
    document.querySelector('a[href="#you"]').hidden = true;
    return;
  }
  eyes = made;
  if (currentRoute() !== ROUTE) {
    close();
  } else if (!visit) {
    enterRoom();
    // from now on its changes are read out, but not the note as the page is read
    note.setAttribute('role', 'status');
  } else if (!visit.found) {
    render(visit.pose);
  } else if (!plan) {
    openPlan();
  }
}

function close() {
  clearTimeout(foundTimer);
  offFrame(glideOn);
  offFrame(drawOn);
  glide = null;
  // layOut() draws the plan when it shows again
  drawnS = DRAW_S;
  if (!eyes) return;
  eyes.destroy();
  eyes = null;
  // a canvas whose context was released cannot have another
  const fresh = canvas.cloneNode();
  canvas.replaceWith(fresh);
  canvas = fresh;
}

// ends whatever is still moving, once motion is no longer wanted
function settle() {
  if (!atOnce()) return;
  if (glide) arrive();
  if (plan && drawnS < DRAW_S) drawOn(DRAW_S);
}

function layOut() {
  eyes?.resize();
  if (plan) draw();
}

function copyResult() {
  const address = `${location.origin}${location.pathname}?room=${day}#you`;
  const text = `I found the chair in ${visit.steps} steps. The robot that revises its memory took ${plan.revisedSteps}. Same room for you: ${address}`;
  navigator.clipboard.writeText(text).then(
    () => answerCopy('Copied', 'The result is copied.'),
    () => answerCopy('Not copied', 'The result could not be copied.'),
  );
}

function answerCopy(label, sentence) {
  copy.textContent = label;
  announce(sentence);
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copy.textContent = 'Copy result'), COPIED_MS);
}

for (const button of moves.children) {
  button.addEventListener('click', () => move(button.dataset.move));
}
another.addEventListener('click', () => {
  day = dayOf(Date.parse(day) + DAY_MS);
  enterRoom();
  walkButton.focus({ preventScroll: true });
  bringIn(root);
});
copy.hidden = !navigator.clipboard;
copy.addEventListener('click', copyResult);

// the arrows are the site's everywhere else, and the game's while the focus is in it
root.addEventListener('keydown', event => {
  const name = KEYS[event.key];
  if (!name || !eyes || visit.found) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  event.stopPropagation();
  // a key held down goes on at the pace of the view, with or without a glide to show it
  if (event.repeat && event.timeStamp - repeatedAt < GLIDE_S * 1000) return;
  repeatedAt = event.timeStamp;
  move(name);
});

document.addEventListener('stillchange', settle);
motionSetting.addEventListener('change', settle);
new IntersectionObserver(
  entries => {
    if (entries.at(-1).isIntersecting) open();
  },
  { root: document.getElementById('main'), rootMargin: '0px 0px 300px 0px' },
).observe(root);
on('leave', ROUTE, close);
onResize(frameBox, layOut);
