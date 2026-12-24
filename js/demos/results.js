// The results figure: the four comparisons of the ICMLA paper. Each bar is a column of squares, lit
// from the bottom up to its value. Tabs switch between the comparisons, and a table gives screen
// readers the numbers.
import { offFrame, onFrame, reducedMotion } from '../frames.js';
import { clamp, smoothstep } from '../math.js';

const DPR = Math.min(2, devicePixelRatio);
const ROWS = 40;
const BAR_GAP_COLS = 3;
const RISE_S = 0.45;
const TICKS = [50, 100];
const TICK_DOT_GAP_PX = 4;
// a value's line height in the css, its distance from the column under it, and the space it keeps
// clear of a tick's line and of unlit squares
const VALUE_PX = 14;
const VALUE_GAP_PX = 5;
const LINE_CLEAR_PX = 4;
const NOTCH_PX = 22;
// half a square's side, in pitches: lit in the first series, lit in the second, and unlit
const LIT_R = [0.36, 0.27];
const UNLIT_R = 0.12;

const GROUPS = [
  { name: 'Easy', scenarios: 18 },
  { name: 'Moderate', scenarios: 12 },
  { name: 'Hard', scenarios: 30 },
];
// percent success in each group, for both series: Figs. 4 to 7 of the paper
const VIEWS = [
  {
    series: ['Bounding box', 'Direct'],
    panels: [{ measure: 'Stopping', first: [82.2, 86.4, 78.9], second: [14.4, 8.2, 10.9] }],
  },
  {
    series: ['Continuous', 'Discrete'],
    panels: [{ measure: 'Steering', first: [100.0, 95.8, 63.3], second: [98.3, 92.5, 52.3] }],
  },
  {
    series: ['Multi-pass', 'Single-pass'],
    panels: [
      { measure: 'Steering', first: [100.0, 95.8, 63.3], second: [100.0, 93.3, 60.3] },
      { measure: 'Stopping', first: [82.2, 86.4, 78.9], second: [85.6, 94.5, 80.7] },
    ],
  },
  {
    series: ['Every 20 steps', 'Every 50 steps'],
    panels: [
      { measure: 'Steering', first: [99.7, 91.7, 62.2], second: [99.2, 94.2, 57.8] },
      { measure: 'Stopping', first: [45.7, 50.0, 51.7], second: [48.3, 48.3, 43.8] },
    ],
  },
];

const root = document.querySelector('.results');
const tabs = [...root.querySelectorAll('[role="tab"]')];
const panel = root.querySelector('[role="tabpanel"]');
const findings = [...root.querySelectorAll('.res-finding p')];
const notes = [...root.querySelectorAll('.res-note p')];
const keys = [...root.querySelectorAll('.res-key')];
const table = root.querySelector('.res-table table');

function addLabel(parent, className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  parent.append(span);
  return span;
}

// a plot's values and their labels run group by group, the first series first
const plots = [...root.querySelectorAll('.res-plot')].map(el => {
  const ctx = el.querySelector('canvas').getContext('2d');
  const groups = GROUPS.map(({ name, scenarios }, g) => {
    const group = addLabel(el, 'res-group', name);
    addLabel(group, 'res-count', g ? scenarios : `${scenarios} scenarios`);
    return group;
  });
  const labels = Array.from({ length: 2 * GROUPS.length }, () => addLabel(el, 'res-value', ''));
  const measure = addLabel(el, 'res-measure', '');
  for (const tick of TICKS) addLabel(el, 'res-tick', tick).style.top = `${100 - tick}%`;
  return { el, ctx, groups, labels, measure, values: [] };
});
const shownPlots = () => plots.filter(plot => !plot.el.hidden);

let view = 0;
// css/demos.css colors the keys and the ticks, and the squares take their colors from them
let inks = [];
let faintInk = '';
let width = 0;
let height = 0;
let pitch = 0;
let barCols = 0;
let groupWidth = 0;
let groupLeft = [];
// there are no values until the chart is seen, and then the columns rise to them, from 0 to 1
let valuesShown = false;
let progress = 0;

// in the middle of a pixel, so that a square one pixel wide stays one pixel wide
const center = i => Math.floor((i + 0.5) * pitch) + 0.5;
const barLeft = i => groupLeft[Math.floor(i / 2)] + (i % 2) * (barCols + BAR_GAP_COLS) * pitch;
const valueBottom = value => height * (1 - value / 100) - VALUE_GAP_PX;

const addSquare = (path, x, y, r) => path.rect(x - r, y - r, 2 * r, 2 * r);

function fill(ctx, path, ink) {
  ctx.fillStyle = ink;
  ctx.fill(path);
}

function sizeCanvas(ctx, w, h) {
  ctx.canvas.width = Math.round(w * DPR);
  ctx.canvas.height = Math.round(h * DPR);
  ctx.scale(DPR, DPR);
}

function addTickLines(path, values) {
  const isOnValue = (value, y) => {
    const bottom = valueBottom(value);
    return y > bottom - VALUE_PX - LINE_CLEAR_PX && y < bottom + LINE_CLEAR_PX;
  };
  for (const tick of TICKS) {
    const y = Math.round(height * (1 - tick / 100)) + 0.5;
    for (let x = 0.5; x < width; x += TICK_DOT_GAP_PX) {
      if (groupLeft.some(left => x > left - pitch && x < left + groupWidth + pitch)) continue;
      // beside a value on the line, its dots would seem to lead up to the value
      const group = groupLeft.filter(left => x > left).length;
      const beside = values.slice(Math.max(0, 2 * group - 1), 2 * group + 1);
      if (valuesShown && beside.some(value => isOnValue(value, y))) continue;
      addSquare(path, x, y, 0.5);
    }
  }
}

function addBar(lit, unlit, i, value) {
  const litRows = (value / 100) * ROWS;
  for (let row = 0; row < ROWS; row++) {
    const share = clamp(litRows - row);
    // the value stands on the column, in a notch in the unlit squares
    if (!share && valuesShown && (row - litRows) * pitch < NOTCH_PX) continue;
    const r = (UNLIT_R + (LIT_R[i % 2] - UNLIT_R) * share) * pitch;
    for (let col = 0; col < barCols; col++) {
      addSquare(share ? lit : unlit, barLeft(i) + center(col), height - center(row), r);
    }
  }
}

function paint() {
  const share = smoothstep(0, 1, progress);
  for (const { ctx, labels, values } of shownPlots()) {
    const lit = [new Path2D(), new Path2D()];
    const unlit = new Path2D();
    addTickLines(unlit, values);
    values.forEach((value, i) => {
      addBar(lit[i % 2], unlit, i, value * share);
      const y = valueBottom(value * share).toFixed(1);
      labels[i].style.transform = `translate(-50%, ${y}px)`;
    });
    ctx.clearRect(0, 0, width, height);
    fill(ctx, unlit, faintInk);
    lit.forEach((path, s) => fill(ctx, path, inks[s]));
  }
}

function paintKeys() {
  keys.forEach((key, s) => {
    const ctx = key.querySelector('canvas').getContext('2d');
    sizeCanvas(ctx, ctx.canvas.clientWidth, ctx.canvas.clientHeight);
    const sample = new Path2D();
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        addSquare(sample, center(col), center(row), LIT_R[s] * pitch);
      }
    }
    fill(ctx, sample, inks[s]);
  });
}

function layout() {
  inks = keys.map(key => getComputedStyle(key).color);
  faintInk = getComputedStyle(root.querySelector('.res-tick')).color;
  width = plots[0].el.clientWidth;
  // css sets the canvas's height to a whole number of pixels per row
  height = plots[0].ctx.canvas.clientHeight;
  pitch = height / ROWS;
  // a group has room for 3.5 bars: its two, the gap between them, and air
  const room = width / GROUPS.length;
  barCols = clamp(Math.floor(room / pitch / 3.5), 4, 11);
  groupWidth = (2 * barCols + BAR_GAP_COLS) * pitch;
  groupLeft = GROUPS.map((_, g) => Math.round(room * (g + 0.5) - groupWidth / 2));
  for (const { ctx, groups, labels } of plots) {
    // a whole number of css pixels wide, so that the bitmap is never resampled
    ctx.canvas.style.width = width + 'px';
    sizeCanvas(ctx, width, height);
    groups.forEach((el, g) => {
      el.style.left = room * (g + 0.5) + 'px';
    });
    labels.forEach((el, i) => {
      el.style.left = barLeft(i) + (barCols * pitch) / 2 + 'px';
    });
  }
  paintKeys();
  paint();
}

function renderTable({ series, panels }) {
  const addHeading = (row, scope, text) => {
    const th = document.createElement('th');
    th.scope = scope;
    th.textContent = text;
    row.append(th);
  };
  table.replaceChildren();
  table.createCaption().textContent = findings[view].textContent;
  const head = table.createTHead().insertRow();
  addHeading(head, 'col', 'Scenarios');
  for (const { measure } of panels) {
    for (const name of series) addHeading(head, 'col', `${measure} success, ${name.toLowerCase()}`);
  }
  const body = table.createTBody();
  GROUPS.forEach(({ name, scenarios }, g) => {
    const row = body.insertRow();
    addHeading(row, 'row', `${name}, ${scenarios} scenarios`);
    for (const { first, second } of panels) {
      row.insertCell().textContent = first[g].toFixed(1) + '%';
      row.insertCell().textContent = second[g].toFixed(1) + '%';
    }
  });
}

function select(index) {
  view = index;
  const { series, panels } = VIEWS[view];
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', i === view);
    tab.tabIndex = i === view ? 0 : -1;
  });
  panel.setAttribute('aria-labelledby', tabs[view].id);
  findings.forEach((p, i) => p.classList.toggle('on', i === view));
  notes.forEach((p, i) => p.classList.toggle('on', i === view));
  keys.forEach((key, s) => {
    key.lastElementChild.textContent = series[s];
  });
  plots.forEach((plot, p) => {
    plot.el.hidden = !panels[p];
    if (!panels[p]) return;
    const { measure, first, second } = panels[p];
    plot.measure.textContent = `${measure} success, %`;
    plot.values = GROUPS.flatMap((_, g) => [first[g], second[g]]);
  });
  renderTable(VIEWS[view]);
}

function writeValues() {
  valuesShown = true;
  for (const { labels, values } of shownPlots()) {
    labels.forEach((el, i) => {
      el.textContent = values[i].toFixed(1);
    });
  }
}

function rise(dt) {
  progress += dt / RISE_S;
  paint();
  if (progress >= 1) offFrame(rise);
}

function showAtOnce() {
  offFrame(rise);
  progress = 1;
  writeValues();
  paint();
}

function show(index) {
  if (index === view && valuesShown) return;
  select(index);
  // the window may have changed since the last layout
  if (plots[0].el.clientWidth !== width) layout();
  showAtOnce();
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => show(i));
  tab.addEventListener('keydown', e => {
    const goal = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: -1 }[e.key];
    if (goal === undefined) return;
    e.preventDefault();
    const next = (goal + tabs.length) % tabs.length;
    tabs[next].focus();
    show(next);
  });
});

root.querySelector('.res-table').classList.add('sr-only');
root.classList.add('ready');
select(0);
layout();

if (reducedMotion.matches) {
  showAtOnce();
} else {
  // the columns rise once, when the chart is first seen
  const untilSeen = new IntersectionObserver(
    entries => {
      if (!entries.at(-1).isIntersecting) return;
      untilSeen.disconnect();
      if (valuesShown) return;
      writeValues();
      paint();
      onFrame(rise);
    },
    { threshold: 0.4 },
  );
  untilSeen.observe(plots[0].el);
}

matchMedia('(forced-colors: active)').addEventListener('change', layout);

let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (plots[0].el.clientWidth !== width) layout();
  }, 150);
});
