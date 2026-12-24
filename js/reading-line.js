// On a tall phone one project is always lit, on a line that moves down the list as it scrolls.
import { middleOf } from './dom.js';
import { litIn, projectAt, projects, select } from './lists.js';
import { screens } from './routes.js';
import { currentRoute, FINE, on, POOLED } from './screens.js';

const REST_MS = 120;

const scroller = document.getElementById('main');
// whether the list is moved by a finger or a wheel, and not by a key, which lights a row itself
let reading = false;
let restTimer = 0;
let lastInMiddle = projects[0];

export function stopReading() {
  reading = false;
}

// how far the list is scrolled when the line is on a project
function scrollAt(project) {
  const [first, last, at] = [projects[0], projects.at(-1), project].map(el => middleOf(el).y);
  const most = scroller.scrollHeight - scroller.clientHeight;
  return (most * (at - first)) / (last - first);
}

function projectOnLine() {
  const away = project => Math.abs(scrollAt(project) - scroller.scrollTop);
  return projects.reduce((nearest, next) => (away(next) < away(nearest) ? next : nearest));
}

// projects in a row are all as near, so the last one is kept while its row is the nearest
function projectInMiddle() {
  const { y } = middleOf(scroller);
  const away = project => Math.abs(middleOf(project).y - y);
  const nearer = (nearest, next) => (away(next) < away(nearest) - 1 ? next : nearest);
  return projects.reduce(nearer, lastInMiddle);
}

function standAt(project) {
  select(projects, project);
  scroller.scrollTo({ top: scrollAt(project), behavior: 'instant' });
}

function rest() {
  if (screens.get('work').inert) return;
  if (!POOLED.matches) lastInMiddle = projectInMiddle();
  else if (reading) select(projects, projectOnLine());
}

scroller.addEventListener('scroll', () => {
  clearTimeout(restTimer);
  restTimer = setTimeout(rest, REST_MS);
});
for (const type of ['touchstart', 'wheel']) {
  document.addEventListener(type, () => (reading = true), { passive: true });
}

on('enter', 'work', (route, { from, y }) => {
  stopReading();
  if (!POOLED.matches) return;
  const left = projectAt(from);
  if (left) standAt(left);
  else select(projects, y ? projectOnLine() : projects[0]);
});

// a phone that is turned stays at its project
POOLED.addEventListener('change', () => {
  const route = currentRoute();
  const project = projectAt(route) ?? litIn(projects) ?? lastInMiddle;
  if (POOLED.matches) {
    if (route === 'work') standAt(project);
    else if (projectAt(route)) select(projects, project);
  } else {
    lastInMiddle = project;
    if (!FINE) select(projects, null);
    if (route === 'work') project.scrollIntoView({ block: 'center', behavior: 'instant' });
  }
});
