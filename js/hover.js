// A mouse lights the item it rests on, so that a sweep across a list changes nothing.
import { lists, litIn, select } from './lists.js';
import { currentRoute, FINE, on } from './screens.js';

const REST_MS = 120;
const TREMBLE_PX = 4;

const side = document.querySelector('.save-data');
let resting = null;

function stop() {
  clearTimeout(resting?.timer);
  resting = null;
}

function rest(list, item, { x, y }) {
  stop();
  const timer = setTimeout(() => {
    resting = null;
    const focused = list.includes(document.activeElement);
    select(list, item);
    if (focused) item.focus({ preventScroll: true });
  }, REST_MS);
  resting = { item, x, y, timer };
}

function leadsInto({ left, right, top, bottom }, from, to) {
  if (to.x <= from.x) return false;
  const heightAt = x => from.y + ((to.y - from.y) * (x - from.x)) / (to.x - from.x);
  const [near, far] = [heightAt(left), heightAt(right)];
  return Math.min(near, far) <= bottom && Math.max(near, far) >= top;
}

// a mouse that drifts toward the panels beside the shelves is on its way there, and not at rest
function stillRests(point) {
  const moved = Math.hypot(point.x - resting.x, point.y - resting.y);
  return moved <= TREMBLE_PX && !leadsInto(side.getBoundingClientRect(), resting, point);
}

function follow(event) {
  if (event.pointerType === 'touch') return;
  const list = lists.get(currentRoute());
  const item = list?.find(el => el.contains(event.target));
  if (!item || item === litIn(list)) {
    stop();
    return;
  }
  const point = { x: event.clientX, y: event.clientY };
  if (item !== resting?.item || !stillRests(point)) rest(list, item, point);
}

if (FINE) document.addEventListener('pointermove', follow);
on('leave', /^/, stop);
