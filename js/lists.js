// The menu and the Projects shelves are lists with one item lit (.is-selected), which Enter opens.
import { showPanel } from './panels.js';
import { currentRoute, FINE, notify, on, PHONE, POOLED, selected } from './screens.js';

export const menu = [...document.querySelectorAll('.item')];
export const projects = [...document.querySelectorAll('.tile')];
export const lists = new Map([
  ['', menu],
  ['work', projects],
]);
const pictures = document.querySelectorAll('.pool > picture');

export const litIn = list => list?.find(item => item.classList.contains('is-selected')) ?? null;
export const projectAt = route => projects.find(tile => tile.hash === '#' + route) ?? null;

function markCurrent(section) {
  for (const item of menu) item.removeAttribute('aria-current');
  section?.setAttribute('aria-current', 'true');
}

export function select(list, item) {
  if (item && item === litIn(list)) return;
  for (const other of list) {
    other.classList.toggle('is-selected', other === item);
    other.tabIndex = other === (item ?? list[0]) ? 0 : -1;
  }
  if (list === menu) {
    for (const picture of pictures) {
      picture.classList.toggle('on', '#' + picture.dataset.for === item.hash);
    }
  }
  if (FINE) {
    if (list === menu) markCurrent(item);
    else showPanel(item);
  }
  if (list === lists.get(currentRoute())) notify('select', currentRoute(), selected());
}

select(menu, menu[0]);
select(projects, FINE ? projects[0] : null);

// what is opened is lit when its list comes back; a touch does not light it first, as a mouse does
on('enter', /^/, (route, { from }) => {
  const section = menu.find(item => item.hash === '#' + route);
  if (section && from === '' && !FINE) {
    select(menu, section);
    markCurrent(PHONE.matches ? section : null);
  }
  const project = projectAt(route);
  if (project && (litIn(projects) || POOLED.matches)) select(projects, project);
});
