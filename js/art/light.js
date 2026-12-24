// The one light on the art. It comes from the upper left, and follows the mouse while that is over
// the page: each object is lit from where the pointer is.
import { reducedMotion } from '../frames.js';
import { clamp } from '../math.js';
import { FINE } from '../screens.js';

export const LIGHT_FROM = unit([-0.55, 0.7, 0.45]);

// how far the light stands out toward the lens, against how far off to the side it can be, and the
// share of its old place that it keeps
const OUT = 0.5;
const KEPT = 0.25;
// a pointer far off, as over the words, would light a whole side flat, so from FAR_FROM to FAR_TO
// half sizes of the object the light keeps more of its old place, up to KEPT_FAR
const KEPT_FAR = 0.72;
const FAR_FROM = 0.9;
const FAR_TO = 1.5;
// over the middle of an object the light would come from the lens and flatten it, so from this share
// of its size inward it goes back to where it was
const INNER = 0.45;
const FOLLOW_MS = 110;
const ARRIVED = 0.01;

let pointer = null;

function unit(way) {
  const length = Math.hypot(...way);
  return way.map(value => value / length);
}

// where the light should come from for an object in this box of the window
function wanted({ x, y, w, h }, room) {
  if (!pointer || reducedMotion.matches) return LIGHT_FROM;
  const size = Math.max(w, h) / 2 / room;
  const across = (pointer.x - x - w / 2) / size;
  const up = (y + h / 2 - pointer.y) / size;
  const away = Math.hypot(across, up);
  const far = clamp((away - FAR_FROM) / (FAR_TO - FAR_FROM));
  const kept = KEPT + (KEPT_FAR - KEPT) * far;
  const side = (1 - kept) * Math.min(1, away / INNER);
  const reach = Math.max(away, 0.01);
  return unit([
    (across / reach) * side + LIGHT_FROM[0] * (1 - side),
    (up / reach) * side + LIGHT_FROM[1] * (1 - side),
    OUT,
  ]);
}

// moves an object's light on its way, and says whether it is still to arrive
export function follow(item, corner, elapsedMs) {
  const { x, y, w, h } = item.rect;
  const goal = wanted({ x: x + corner.left, y: y + corner.top, w, h }, item.room);
  const from = item.lightFrom ?? LIGHT_FROM;
  const share = 1 - Math.exp(-elapsedMs / FOLLOW_MS);
  const next = from.map((value, axis) => value + (goal[axis] - value) * share);
  const left = Math.max(...next.map((value, axis) => Math.abs(goal[axis] - value)));
  item.lightFrom = left < ARRIVED ? goal : next;
  return left >= ARRIVED;
}

// tells the stage when the light has somewhere new to go
export function onPointer(tell) {
  if (!FINE) return;
  const move = at => {
    pointer = at;
    if (!reducedMotion.matches) tell();
  };
  addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') move({ x: event.clientX, y: event.clientY });
  });
  document.documentElement.addEventListener('pointerleave', () => move(null));
}
