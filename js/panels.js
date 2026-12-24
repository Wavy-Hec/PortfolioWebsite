// With a mouse in a wide window, the lit project's words stand in a panel beside the shelves.
import { make } from './dom.js';
import { screens } from './routes.js';

const side = document.querySelector('.panels');

function panelOf(tile) {
  const screen = screens.get(tile.hash.slice(1));
  const title = screen.querySelector('.screen-title').textContent;
  const open = make(
    'a',
    { className: 'open button primary control', href: tile.hash },
    'Open project',
    make('span', { className: 'sr-only' }, ': ' + title),
  );
  const links = make('p', { className: 'project-links' }, open);
  for (const link of screen.querySelectorAll('.project-links a[href^="http"]')) {
    const copy = link.cloneNode(true);
    copy.classList.remove('primary');
    links.append(' ', copy);
  }
  const panel = make(
    'div',
    { className: 'panel' },
    make('h3', {}, title),
    screen.querySelector('.project-line').cloneNode(true),
    links,
    screen.querySelector('.points').cloneNode(true),
  );
  panel.dataset.color = tile.dataset.slug;
  return panel;
}

for (const tile of document.querySelectorAll('.tile')) side.append(panelOf(tile));

export function showPanel(tile) {
  const focused = side.contains(document.activeElement);
  for (const panel of side.children) {
    panel.classList.toggle('is-selected', panel.dataset.color === tile.dataset.slug);
  }
  if (focused) side.querySelector('.is-selected .open').focus({ preventScroll: true });
}
