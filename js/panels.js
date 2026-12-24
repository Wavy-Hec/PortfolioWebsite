// With a mouse in a wide window, the lit project's words stand in a panel beside the shelves.
import { make } from './dom.js';
import { screens } from './routes.js';

const side = document.querySelector('.save-data');

function panelOf(slot) {
  const screen = screens.get(slot.hash.slice(1));
  const title = screen.querySelector('.screen-h').textContent;
  const open = make(
    'a',
    { className: 'open act main ctl', href: slot.hash },
    'Open project',
    make('span', { className: 'sr-only' }, ': ' + title),
  );
  const links = make('p', { className: 'save-links' }, open);
  for (const link of screen.querySelectorAll('.save-links a[href^="http"]')) {
    const copy = link.cloneNode(true);
    copy.classList.remove('main');
    links.append(' ', copy);
  }
  const panel = make(
    'div',
    { className: 'save-panel' },
    make('h3', {}, title),
    screen.querySelector('.save-line').cloneNode(true),
    links,
    screen.querySelector('.points').cloneNode(true),
  );
  panel.dataset.color = slot.dataset.slug;
  return panel;
}

for (const slot of document.querySelectorAll('.slot')) side.append(panelOf(slot));

export function showPanel(slot) {
  const focused = side.contains(document.activeElement);
  for (const panel of side.children) {
    panel.classList.toggle('is-selected', panel.dataset.color === slot.dataset.slug);
  }
  if (focused) side.querySelector('.is-selected .open').focus({ preventScroll: true });
}
