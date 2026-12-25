// Read the barcode yourself: a wall of the covers of Absolute Batman, lit where the last digit does not
// say which printing it is. Under it the chosen cover's barcode, and what its digits say next to what
// the list says.
import { atOnce } from '../art/pause.js';
import { make } from '../dom.js';
import { offFrame, onFrame } from '../frames.js';
import { clamp } from '../math.js';
import { on } from '../screens.js';
import { barPaths } from './every-issue/bars.js';
import { covers, ORDINALS } from './every-issue/covers.js';
import { MAIN } from './every-issue/data.js';
import { createWall } from './every-issue/wall.js';

const DIGIT_NAMES = [
  'First issue digit',
  'Second issue digit',
  'Third issue digit',
  'Cover digit',
  'Printing digit',
];
const BEAM_S = 0.45;
const BEAM = 9; // the height of the line of light, in percent of the small bars

const wrongOnes = covers.filter(cover => cover.wrong);
const root = document.querySelector('.every-issue');
const digits = [...root.querySelectorAll('.bc-digit')];
const usual = root.querySelector('.bc-usual');
const listed = root.querySelector('.bc-listed');
const listedLabel = listed.previousElementSibling;
const [mainBars, smallBars, beam] = root.querySelectorAll('.bc-code path');

// the five digits shown, and the ones to go back to when a mouse leaves the wall
let code = root.dataset.start;
let kept = code;
let swept = 0;

// the words for the printing, marked where the digit and the list differ
const printed = (text, differs, className) =>
  make('span', { className: differs ? className : '' }, text);

function inList({ issue, printing, name, date, wrong }) {
  const day = new Date(date).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  const rest = [name, day].filter(Boolean).join(', ');
  const which = printed(`${ORDINALS[printing - 1]} printing`, wrong, 'bc-right');
  return make('p', {}, `issue ${issue}, `, which, `, ${rest}`);
}

function writeLines(found) {
  const issue = Number(code.slice(0, 3));
  const wrong = found.some(cover => cover.wrong);
  usual.replaceChildren(
    `issue ${issue}, cover ${code[3]}, `,
    printed(`printing ${code[4]}`, wrong, 'bc-wrong'),
  );
  if (found.length) {
    listed.replaceChildren(...found.map(inList));
  } else {
    const answer = `Not in the list. The first three digits say issue ${issue}. The app would ask comics.org.`;
    listed.replaceChildren(make('p', {}, answer));
  }
  listedLabel.textContent = found.length > 1 ? 'Two in the list' : 'In the list';
  digits[4].classList.toggle('bc-off', wrong);
}

function sweep(dt) {
  swept += dt / BEAM_S;
  if (swept >= 1) return stopBeam();
  const top = swept * (100 - BEAM);
  beam.style.clipPath = `inset(${top}% 0 ${100 - BEAM - top}% 0)`;
}

function stopBeam() {
  offFrame(sweep);
  beam.style.clipPath = '';
  beam.classList.remove('on');
}

function runBeam() {
  stopBeam();
  if (atOnce()) return;
  swept = 0;
  beam.classList.add('on');
  sweep(0);
  onFrame(sweep, { rate: 'display' });
}

function show(next) {
  if (next === code) return;
  code = next;
  const paths = barPaths(MAIN, code);
  mainBars.setAttribute('d', paths.main);
  smallBars.setAttribute('d', paths.small);
  beam.setAttribute('d', paths.small);
  digits.forEach((digit, i) => {
    digit.textContent = code[i];
    digit.setAttribute('aria-valuenow', code[i]);
  });
  const found = covers.filter(cover => cover.code === code);
  writeLines(found);
  wall.light(found);
  runBeam();
}

// the arrows belong to the wall and the digits here, not to the page
function takeKeys(el, keys, act) {
  el.addEventListener('keydown', event => {
    if (!keys.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    act(event.key);
  });
}

function keep(next) {
  kept = next;
  show(next);
}

const wall = createWall(root.querySelector('.bc-wall'), {
  takeKeys,
  onLook: cover => show(cover.code),
  onKeep: cover => keep(cover.code),
  onLeave: () => show(kept),
});

function jumpTo(cover) {
  keep(cover.code);
  wall.moveTo(cover);
}

// one up or down, and past 9 comes 0
function turn(i, by) {
  const value = (Number(code[i]) + by + 10) % 10;
  const next = code.slice(0, i) + value + code.slice(i + 1);
  const cover = covers.find(cover => cover.code === next);
  if (cover) jumpTo(cover);
  else keep(next);
}

digits.forEach((digit, i) => {
  digit.tabIndex = 0;
  digit.setAttribute('role', 'spinbutton');
  digit.setAttribute('aria-label', DIGIT_NAMES[i]);
  digit.setAttribute('aria-valuemin', 0);
  digit.setAttribute('aria-valuemax', 9);
  digit.setAttribute('aria-valuenow', code[i]);
  takeKeys(digit, ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], key => {
    if (key === 'ArrowUp' || key === 'ArrowDown') turn(i, key === 'ArrowUp' ? 1 : -1);
    else digits[clamp(i + (key === 'ArrowRight' ? 1 : -1), 0, digits.length - 1)].focus();
  });
  // the upper half counts up and the lower half down
  digit.addEventListener('click', event => {
    const box = digit.getBoundingClientRect();
    turn(i, event.clientY < box.top + box.height / 2 ? 1 : -1);
  });
});

root.querySelector('.bc-another').addEventListener('click', () => {
  const others = wrongOnes.filter(cover => cover.code !== code);
  jumpTo(others[Math.floor(Math.random() * others.length)]);
});

listed.closest('dl').setAttribute('aria-live', 'polite');
on('leave', 'work/every-issue', stopBeam);
const first = covers.find(cover => cover.code === code);
wall.moveTo(first);
wall.light([first]);
