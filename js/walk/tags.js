// The names over the projects and the gates, which follow them over the screen. A project's name is
// a link to its page.
import { make } from '../dom.js';
import { clamp } from '../math.js';
import { projected, size } from './view.js';
import { gates, stands } from './world.js';

// a name can be read from this far away, and is whole from a little nearer
const READ_FROM = 13;
const FADES_OVER = 3.5;
const EDGE_PX = 8;
// what is nearer to the lens than this has been passed
const PASSED = 2.5;

const layer = make('div', { className: 'walk-tags' });
const names = [
  ...stands.map(stand => ({ stand, el: tagOf(stand), at: () => [stand.x, stand.top, stand.z] })),
  ...gates.map(({ name, at }) => ({
    el: make('span', { className: 'walk-gate' }, name),
    at: () => at,
  })),
];
layer.append(...names.map(({ el }) => el));
let lit = null;

function tagOf({ href, title, line, color }) {
  const words = make('span', { className: 'walk-line' }, line);
  const tag = make('a', { className: 'walk-tag', href }, make('b', {}, title), words);
  tag.dataset.color = color;
  return tag;
}

function measure(name) {
  name.w = name.el.offsetWidth;
  name.h = name.el.offsetHeight;
}

export function hangIn(screen) {
  screen.append(layer);
  names.forEach(measure);
}
export const tagAt = stand => names.find(name => name.stand === stand).el;
export const measureAll = () => names.forEach(measure);

function light(near) {
  const changed = names.filter(({ stand }) => stand && (stand === near || stand === lit));
  lit = near;
  for (const { stand, el } of changed) el.classList.toggle('is-near', stand === near);
  changed.forEach(measure);
}

// Where a name is on the screen. What the dog stands at keeps its words in sight, and any other name
// goes when its thing does, but none is cut by an edge
function spotOf(name) {
  const { w, h } = size;
  const isLit = name.stand !== undefined && name.stand === lit;
  const { x, y, ahead } = projected(name.at());
  const inSight = ahead > PASSED && x > 0 && x < w && y > 0 && y < h;
  if (!isLit && !inSight) return null;
  const half = name.w / 2 + EDGE_PX;
  return {
    name,
    ahead: isLit ? 0 : ahead,
    shown: isLit ? 1 : clamp((READ_FROM - ahead) / FADES_OVER),
    // what is behind the camera is on the other side of the picture
    x: clamp(ahead > 0 ? x : w - x, half, w - half),
    foot: clamp(y, name.h + EDGE_PX, h - EDGE_PX),
  };
}

const apart = (a, b) =>
  Math.abs(a.x - b.x) > (a.name.w + b.name.w) / 2 ||
  a.foot - a.name.h > b.foot ||
  b.foot - b.name.h > a.foot;

export function place(near) {
  if (near !== lit) light(near);
  const spots = names.map(spotOf).filter(spot => spot?.shown);
  // of two names in one place the nearer one stays
  const kept = [];
  for (const spot of spots.sort((a, b) => a.ahead - b.ahead)) {
    if (kept.every(other => apart(spot, other))) kept.push(spot);
  }
  for (const name of names) {
    const spot = kept.find(spot => spot.name === name);
    name.el.classList.toggle('is-away', !spot);
    name.el.style.opacity = spot?.shown ?? 0;
    if (!spot) continue;
    const at = `${spot.x.toFixed(1)}px, ${spot.foot.toFixed(1)}px`;
    name.el.style.transform = `translate(${at}) translate(-50%, -100%)`;
  }
}
