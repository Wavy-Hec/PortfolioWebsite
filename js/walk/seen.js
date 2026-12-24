// The projects that the dog has been to: a small square for each at the top of the screen, which takes
// the project's color once it has.
import { make } from '../dom.js';
import { stands } from './world.js';

const KEY = 'walk-seen';

const projects = stands.filter(stand => stand.isProject);
const seen = new Set(remembered());
const row = make('p', { className: 'walk-seen', role: 'img' });
const squares = projects.map(({ color }) => {
  const square = make('i', {});
  square.dataset.color = color;
  return square;
});
row.append(...squares);

function remembered() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch {
    return [];
  }
}

function show() {
  projects.forEach(({ color }, k) => squares[k].classList.toggle('on', seen.has(color)));
  const count = projects.filter(({ color }) => seen.has(color)).length;
  row.ariaLabel = `You have been to ${count} of ${projects.length} projects.`;
  return count === projects.length;
}

export function showSeen(screen) {
  screen.append(row);
  show();
}

// notes a visit, and says whether it was the last one missing
export function visit({ color, isProject }) {
  if (!isProject || seen.has(color)) return false;
  seen.add(color);
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen]));
  } catch {}
  return show();
}
