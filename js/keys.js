// The keys: arrows move the light along a list, Enter opens what is lit, and Escape goes back.
import { middleOf } from './dom.js';
import { lists, litIn, select } from './lists.js';
import { stopReading } from './reading-line.js';
import { routeOf, screens } from './routes.js';
import { back, currentRoute, finishFade, nextRoute } from './screens.js';

const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const SCROLL_KEYS = [' ', 'PageUp', 'PageDown', 'Home', 'End', ...ARROWS];

const nothingFocused = () => document.activeElement.matches('body, main, .screen-title');

// up and down go to the nearest item that way, where a distance across counts double
function neighbor(list, item, key) {
  if (key === 'ArrowLeft') return list[list.indexOf(item) - 1];
  if (key === 'ArrowRight') return list[list.indexOf(item) + 1];
  const { x, y } = middleOf(item);
  const ahead = other => (key === 'ArrowDown' ? 1 : -1) * (middleOf(other).y - y);
  const away = other => ahead(other) + 2 * Math.abs(middleOf(other).x - x);
  return list.filter(other => ahead(other) > 1).sort((a, b) => away(a) - away(b))[0];
}

function moveLight(list, key) {
  stopReading();
  const lit = litIn(list);
  const next = lit ? neighbor(list, lit, key) : list[0];
  if (!next) return;
  select(list, next);
  next.focus();
}

// While a screen fades out, a key is meant for the next one, unless it is an Enter on something in a
// band, or a second Enter on the link that is being followed.
function isForNext(key) {
  if (nextRoute() === null) return false;
  if (key !== 'Enter') return true;
  const pressed = nothingFocused() ? litIn(lists.get(currentRoute())) : document.activeElement;
  if (!pressed) return true;
  if (!screens.get(currentRoute()).contains(pressed)) return false;
  const link = pressed.closest('a[href^="#"]');
  return !link || routeOf(link.hash.slice(1)) !== nextRoute();
}

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  // a slider takes the arrows, but Esc still goes back from it
  if (event.target.matches('input:not([type="range"]), textarea, [contenteditable]')) return;
  if (event.key === 'Escape' || event.key === 'Backspace') {
    event.preventDefault();
    back();
    return;
  }
  const arrow = ARROWS.includes(event.key);
  if (!arrow && event.key !== 'Enter') return;
  if (isForNext(event.key)) {
    if (!arrow) event.preventDefault();
    finishFade();
  }
  const list = lists.get(currentRoute());
  if (!list) return;
  if (arrow) {
    event.preventDefault();
    moveLight(list, event.key);
  } else if (nothingFocused()) {
    litIn(list)?.click();
  }
});

// only main scrolls, and only a key pressed in it scrolls it
document.addEventListener(
  'keydown',
  event => {
    if (document.activeElement === document.body && SCROLL_KEYS.includes(event.key)) {
      document.getElementById('main').focus({ preventScroll: true });
    }
  },
  true,
);
