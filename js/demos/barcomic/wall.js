// The wall: a square for each cover on a canvas, a row for each issue. A mouse looks by pointing and
// keeps by clicking, a finger taps or drags sideways, and the arrow keys walk.
import { fitCanvas, inksOf, onResize } from '../../dom.js';
import { clamp } from '../../math.js';
import { covers, places, rows } from './covers.js';

const ROW_LENGTH = Math.max(...rows.map(row => row.length));
// room in the canvas around the squares, for the ring of the chosen one
const RING_PX = 4;
const SQUARE = 0.76; // of a cell
// a finger that moves this far sideways is choosing, not scrolling
const DRAG_PX = 8;
const INKS = {
  wrong: '--accent',
  right: '--accent-dim',
  ring: '--sq-bright',
  field: '--field',
};
const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

// onLook(cover) shows one for now, onKeep(cover) for good, and onLeave() goes back to what was kept.
// takeKeys(el, keys, act) keeps the arrow keys from the page
export function createWall(canvas, { takeKeys, onLook, onKeep, onLeave }) {
  const ctx = canvas.getContext('2d');
  // from one column to the next, and from one row to the next
  let pitchX = 0;
  let pitchY = 0;
  // device pixels to a CSS pixel
  let ratio = 1;
  let inks = {};
  let chosen = [];
  // the cover the keys walk from, and the column that up and down keep to through shorter rows
  let at = null;
  let column = 0;
  let touch = null;

  // a square of light in the middle of a cell, on whole device pixels
  function square(x, y, side) {
    const snap = value => Math.round(value * ratio) / ratio;
    const left = RING_PX + (x + 0.5) * pitchX - side / 2;
    const top = RING_PX + (y + 0.5) * pitchY - side / 2;
    ctx.fillRect(snap(left), snap(top), snap(side), snap(side));
  }

  function paint() {
    if (!pitchX) return;
    const cell = Math.min(pitchX, pitchY);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const { cover, x, y } of places) {
      ctx.fillStyle = cover.wrong ? inks.wrong : inks.right;
      square(x, y, SQUARE * cell);
    }
    for (const cover of chosen) {
      const { x, y } = places[cover.index];
      // a ring of light with a gap inside it
      for (const [ink, side] of [
        [inks.field, cell + 2 * RING_PX],
        [inks.ring, cell + RING_PX + 2],
        [inks.field, cell + RING_PX - 2],
        [cover.wrong ? inks.wrong : inks.ring, SQUARE * cell],
      ]) {
        ctx.fillStyle = ink;
        square(x, y, side);
      }
    }
  }

  function layOut() {
    if (!canvas.clientWidth) return;
    inks = inksOf(canvas, INKS);
    pitchX = (canvas.clientWidth - 2 * RING_PX) / ROW_LENGTH;
    pitchY = (canvas.clientHeight - 2 * RING_PX) / rows.length;
    ({ ratio } = fitCanvas(ctx));
    paint();
  }

  // the cover under the pointer. A finger may stray past the end of a row, a mouse may not
  function under(event) {
    const box = canvas.getBoundingClientRect();
    const x = Math.floor((event.clientX - box.left - RING_PX) / pitchX);
    const y = Math.floor((event.clientY - box.top - RING_PX) / pitchY);
    const row = rows[clamp(y, 0, rows.length - 1)];
    if (event.pointerType === 'mouse' && (x > row.length || !rows[y])) return;
    return row[clamp(x, 0, row.length - 1)];
  }

  function keep(cover) {
    onKeep(cover);
    at = cover;
    column = places[cover.index].x;
  }

  function walk(key) {
    const { y } = places[at.index];
    const row = rows[y];
    const upDown = { ArrowUp: -1, ArrowDown: 1 }[key];
    if (upDown) {
      const next = rows[clamp(y + upDown, 0, rows.length - 1)];
      at = next[Math.min(column, next.length - 1)];
      onKeep(at);
      return;
    }
    const goals = {
      ArrowLeft: covers[at.index - 1],
      ArrowRight: covers[at.index + 1],
      Home: row[0],
      End: row.at(-1),
    };
    keep(goals[key] ?? at);
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button) return;
    if (event.pointerType === 'touch') {
      touch = { x: event.clientX, dragging: false };
      return;
    }
    const cover = under(event);
    if (cover) keep(cover);
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') {
      const cover = under(event);
      if (cover) onLook(cover);
    } else if (touch) {
      touch.dragging ||= Math.abs(event.clientX - touch.x) > DRAG_PX;
      if (touch.dragging) keep(under(event));
    }
  });
  canvas.addEventListener('pointerup', event => {
    if (event.pointerType !== 'touch' || !touch) return;
    keep(under(event));
    touch = null;
  });
  canvas.addEventListener('pointercancel', () => (touch = null));
  canvas.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') onLeave();
  });

  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute(
    'aria-label',
    `${covers.length} covers, a row for each issue. The arrow keys walk them.`,
  );
  takeKeys(canvas, KEYS, walk);
  onResize(canvas, layOut);
  layOut();

  return {
    light(next) {
      chosen = next;
      paint();
    },
    // the keys walk on from here
    moveTo(cover) {
      at = cover;
      column = places[cover.index].x;
    },
  };
}
