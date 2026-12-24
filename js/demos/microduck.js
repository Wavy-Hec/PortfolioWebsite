// The Microduck figure: the share of its reward a duck collects by standing still, at each speed it
// is told to walk. Both rewards are worked out from their formulas; nothing here is a training run.
import { offFrame, onFrame } from '../frames.js';
import { isStill } from '../art/pause.js';

// Pollen's reward for speed is exp(-error² / 0.1) and weighs 2; a standing duck's error is the whole
// asked speed
const SPEED_REWARD_WEIGHT = 2;
const speedShare = asked => Math.exp(-(asked * asked) / 0.1);
// slow_start/task.py: my reward weighs 1, pays nothing for standing still, and only pays for asked
// speeds up to 0.25 m/s
const MY_WEIGHT = 1;
const MY_TOP_CM_S = 25;

const COLUMNS = 5;
const ROWS = 20;
const BLINK_EVERY_S = 4;
const BLINK_S = 0.15;

const root = document.querySelector('.duck-reward');
const input = root.querySelector('input');
const asked = root.querySelector('.held');
const [theirShare, myShare] = root.querySelectorAll('.duck-share');
const lit = root.querySelector('.duck-lit');
const lineShare = root.querySelector('.duck-line b');
const lineEnd = lineShare.nextSibling;
const add = root.querySelector('.duck-add');
const status = root.querySelector('[role="status"]');
const robot = root.querySelector('.duck-robot');

// rows of squares from the bottom up, the last one partly
function squares(count) {
  let d = '';
  for (let row = 0; row * COLUMNS < count; row++) {
    d += `M0 ${ROWS - 0.5 - row}h${Math.min(COLUMNS, count - row * COLUMNS)}`;
  }
  return d;
}

function show() {
  const cms = Number(input.value);
  const speed = (cms / 100).toFixed(2);
  const share = speedShare(cms / 100);
  const added = add.getAttribute('aria-pressed') === 'true';
  const pays = cms <= MY_TOP_CM_S;
  const both = added && pays;
  const total = both ? (SPEED_REWARD_WEIGHT * share) / (SPEED_REWARD_WEIGHT + MY_WEIGHT) : share;
  const percent = Math.round(100 * total);
  const of = both ? 'of both rewards' : 'of the speed reward';

  asked.textContent = speed;
  theirShare.textContent = `${Math.round(100 * share)}%`;
  lit.setAttribute('d', squares(Math.round(ROWS * COLUMNS * share)));
  lineShare.textContent = `${percent}%`;
  lineEnd.textContent = ` ${of}.`;
  myShare.textContent = pays ? '0%' : 'pays up to 0.25\u00a0m/s';
  root.classList.toggle('added', added);
  root.classList.toggle('past', !pays);
  input.setAttribute(
    'aria-valuetext',
    `${speed} meters per second. Standing still gets ${percent}% ${of}.`,
  );
}

input.addEventListener('input', show);
add.addEventListener('click', () => {
  add.setAttribute('aria-pressed', add.getAttribute('aria-pressed') !== 'true');
  show();
  status.textContent = root.querySelector('.duck-line').textContent;
});
// a browser may bring back the slider where it was left
show();

let sinceBlink = 0;
function blink(dt) {
  sinceBlink = isStill() ? 0 : (sinceBlink + dt) % BLINK_EVERY_S;
  robot.classList.toggle('blinking', sinceBlink > BLINK_EVERY_S - BLINK_S);
}

new IntersectionObserver(entries => {
  if (entries.at(-1).isIntersecting) onFrame(blink);
  else offFrame(blink);
}).observe(robot);
