// The disc browser on the desktop project's page: a small copy of the one on the desktop. The discs
// are links to the projects, so without this script it is a list of links.
import { reducedMotion } from '../frames.js';

const figure = document.querySelector('.discs');
const machine = figure.querySelector('.machine');
const rows = [...machine.querySelectorAll('ul')].map(row => [...row.querySelectorAll('.disc')]);
const discs = rows.flat();
const title = machine.querySelector('.tray-title');
const line = machine.querySelector('.tray-line');
const clock = machine.querySelector('.clock');
// the disc is away before the project opens
const LOAD_MS = 460;

let chosen = null;

function choose(disc) {
  if (disc === chosen) return;
  chosen?.classList.remove('on');
  chosen = disc;
  disc.classList.add('on');
  machine.dataset.color = disc.dataset.color;
  const slot = document.querySelector(`.slot[data-slug="${disc.dataset.color}"]`);
  title.textContent = slot.querySelector('.slot-title').textContent;
  line.textContent = slot.querySelector('.slot-line').textContent;
  for (const other of discs) other.tabIndex = other === disc ? 0 : -1;
  paint();
}

// vi's keys do what the arrows do
const VI_KEYS = { h: 'ArrowLeft', j: 'ArrowDown', k: 'ArrowUp', l: 'ArrowRight' };

// the disc an arrow leads to from the chosen one. Past the end of a shorter row that is its last
function neighbor(arrow) {
  const row = rows.findIndex(list => list.includes(chosen));
  const at = rows[row].indexOf(chosen);
  if (arrow === 'ArrowLeft') return rows[row][at - 1];
  if (arrow === 'ArrowRight') return rows[row][at + 1];
  const list = rows[arrow === 'ArrowUp' ? row - 1 : row + 1];
  return list?.[Math.min(at, list.length - 1)];
}

machine.addEventListener('keydown', event => {
  const key = VI_KEYS[event.key] ?? event.key;
  if (!key.startsWith('Arrow') || event.ctrlKey || event.metaKey || event.altKey) return;
  event.preventDefault();
  event.stopPropagation();
  neighbor(key)?.focus();
});
machine.addEventListener('focusin', event => {
  const disc = event.target.closest('.disc');
  if (disc) choose(disc);
});
machine.addEventListener('pointerover', event => {
  const disc = event.pointerType === 'mouse' && event.target.closest('.disc');
  if (disc) choose(disc);
});
machine.addEventListener('click', event => {
  const disc = event.target.closest('.disc');
  if (!disc || reducedMotion.matches || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  choose(disc);
  disc.classList.add('loads');
  setTimeout(() => {
    disc.classList.remove('loads');
    location.hash = disc.hash;
  }, LOAD_MS);
});

// the wallpaper: silver towers in fog, in the color of the chosen disc
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-hidden', 'true');
machine.prepend(canvas);
const ctx = canvas.getContext('2d');

// the same towers at every visit
let seed = 43;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
// rows of towers, the farthest first: how far down the picture their feet are, how wide a tower is
// for the picture's width, and how clear of the fog it stands
const ROWS = [
  { feet: 0.46, wide: 0.026, clear: 0.2 },
  { feet: 0.62, wide: 0.04, clear: 0.38 },
  { feet: 0.84, wide: 0.066, clear: 0.62 },
  { feet: 1.2, wide: 0.11, clear: 0.9 },
];
const towers = ROWS.map(({ wide }) => {
  const row = [];
  for (let x = -wide * random(); x < 1; x += wide * (1.25 + 0.9 * random())) {
    row.push({ x, tall: wide * (1.2 + 5.2 * random() ** 1.8) });
  }
  return row;
});

// down the picture, with its colors by how far along they are
function gradient(top, bottom, colors) {
  const fill = ctx.createLinearGradient(0, top, 0, bottom);
  for (const [at, color] of Object.entries(colors)) fill.addColorStop(at, color);
  return fill;
}

function fillPolygon(...points) {
  ctx.beginPath();
  for (const point of points) ctx.lineTo(...point);
  ctx.fill();
}

// a tower seen corner on: two walls that sink into the fog, and a roof
function drawTower(left, top, feet, side, clear, fog) {
  const slope = side * 0.27;
  const corner = at => [left + at * side, top + (at === 0.5 ? slope : 0)];
  const foot = at => [left + at * side, canvas.height];
  const wall = (from, to, light) => {
    const silver = `color-mix(in oklab, #c3cad6 ${clear * light * 100}%, ${fog(16)})`;
    ctx.fillStyle = gradient(top, feet, { 0: silver, 1: fog(13) });
    fillPolygon(corner(from), corner(to), foot(to), foot(from));
  };
  wall(0, 0.5, 0.46);
  wall(0.5, 1, 0.2);
  ctx.fillStyle = `color-mix(in oklab, #e6ebf3 ${clear * 78}%, ${fog(18)})`;
  fillPolygon(corner(0), [left + side / 2, top - slope], corner(1), corner(0.5));
}

function paint() {
  const box = machine.getBoundingClientRect();
  if (!box.width) return;
  const scale = Math.min(devicePixelRatio, 2);
  canvas.width = Math.round(box.width * scale);
  canvas.height = Math.round(box.height * scale);
  const { width: w, height: h } = canvas;
  const color = getComputedStyle(machine).getPropertyValue('--accent');
  const fog = share => `color-mix(in oklab, ${color} ${share}%, #0a0b10)`;
  ctx.fillStyle = gradient(0, h, { 0: '#07080c', 0.45: fog(20), 1: fog(7) });
  ctx.fillRect(0, 0, w, h);
  ROWS.forEach(({ feet, wide, clear }, k) => {
    for (const { x, tall } of towers[k]) {
      drawTower(x * w, feet * h - tall * w, feet * h, wide * w, clear, fog);
    }
    // fog lies between one row and the next
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = gradient((feet - 0.3) * h, (feet + 0.1) * h, {
      0: 'transparent',
      1: fog(26 - 4 * k),
    });
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  });
}

function tellTime() {
  const now = new Date();
  clock.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  setTimeout(tellTime, 60000 - (now % 60000));
}

tellTime();
choose(discs[0]);
new ResizeObserver(paint).observe(machine);
figure.classList.add('ready');
