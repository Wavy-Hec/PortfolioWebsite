// "Projects, 3 of 13" in the bottom band, and on a tall phone "3 of 13" over the project's art.
import { make } from './dom.js';
import { litIn, projectAt, projects } from './lists.js';
import { screens } from './routes.js';
import { currentRoute, fadeOut, on, POOLED } from './screens.js';

const where = document.querySelector('.band-where');
const count = make('p', { className: 'count', hidden: true });
document.querySelector('canvas.lattice').after(count);
let counted = null;
let fade = null;

const projectOn = route => (route === 'work' ? litIn(projects) : projectAt(route));

function projectOverArt(route) {
  const demo = screens.get(route).querySelector('.project-art.demo');
  return POOLED.matches && !demo ? projectOn(route) : null;
}

function words(project, lead) {
  const n = projects.indexOf(project) + 1;
  const ofAll = ` of ${projects.length}`;
  const number = make('span', { className: 'number' }, n);
  // a screen reader can stop at the number's own span, so it gets the words in one piece
  return [
    make('span', { className: 'sr-only' }, `Projects, ${n}${ofAll}`),
    make('span', { ariaHidden: 'true' }, lead, number, ofAll),
  ];
}

function update() {
  const route = currentRoute();
  const project = projectOn(route);
  const section = document.querySelector(`.band-nav a[href="#${route}"]`);
  where.replaceChildren(...(project ? words(project, 'Projects, ') : [section?.textContent ?? '']));

  const before = counted;
  counted = projectOverArt(route);
  count.hidden = !counted;
  count.classList.toggle('held', route === 'work');
  // new words come in with an animation, so the same ones are left alone
  if (counted && counted !== before) count.replaceChildren(...words(counted, ''));
}

on('leaving', /^/, ({ to }) => {
  if (projectOverArt(to) !== counted) fade = fadeOut(count);
});
on('enter', /^/, () => {
  fade?.cancel();
  update();
});
on('select', 'work', update);
POOLED.addEventListener('change', update);
