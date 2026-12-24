// What the art shows on each screen: its objects, and place(), which measures where they stand in
// the window, in CSS px. In index.html data-object names an element's object, and data-close one
// made to be drawn small.
import { PHONE, POOLED, selected } from '../screens.js';
import { remPx } from './canvas.js';
import { squareSizes } from './lattice.js';
import { FOV_DEG } from './solids.js';

const CHOSEN_GROWTH = 0.08;

// the renderer ends a pool's fog at one and a half radii
const FOG_REACH = 1.5;
// an object spans so many radii of its pool, and at most MOST_CELLS cells at the type's usual size,
// past which its squares read as a dithered picture: there the pool stops growing at LEAST_SPAN
const OBJECT_SPAN = 2.6;
const LEAST_SPAN = 1.95;
const MOST_CELLS = 120;
const REM_PX = 16;
// the fog stops 16 px before the menu's selection mark, which hangs 19 px left of the type, and a
// square reaches a pixel past its cell's center
const TYPE_CLEAR_PX = 36;
const EDGE_CLEAR_PX = 8;
const PHONE_CLEAR_PX = 10;
const PHONE_FLOOR_PX = 12;

// each pool is at its own place in the cloud, so that no two show the same banks and gaps
const CLOUD_STEP = [6, 10.9];
const NAMES = [
  ...new Set([...document.querySelectorAll('[data-object]')].map(el => el.dataset.object)),
];

// the menu's objects turn, but a robot is hard to make out from its front or back, and a book or a
// page is only a line from its side
const MENU_MOTIONS = { 'go2-stand': 'swings', g1: 'swings', book: 'rocks', page: 'rocks' };

const BESIDE = matchMedia('(width >= 1025px)');

const NOWHERE = { pool: null, boxes: [] };
const nothing = () => ({ objects: [] });

// from css/console.css; an object without a hue has the art's plain colors
export function colorOf(el) {
  const style = getComputedStyle(el);
  const hue = style.getPropertyValue('--hue');
  return hue && { hue: Number(hue), chroma: Number(style.getPropertyValue('--tint') || 1) };
}

const object = (el, more) => ({
  name: el.dataset.object,
  move: el.dataset.object,
  color: colorOf(el),
  cloud: CLOUD_STEP.map(step => step * NAMES.indexOf(el.dataset.object)),
  chosen: true,
  grows: 0,
  fovDeg: FOV_DEG,
  ...more,
});

function boxOf(el) {
  const box = el.getBoundingClientRect();
  return box.width && box.height ? { x: box.left, y: box.top, w: box.width, h: box.height } : null;
}

const footOf = box => box.y + box.h;

function mostSide() {
  const { pitch } = squareSizes(devicePixelRatio, innerWidth);
  return (MOST_CELLS * (remPx() / REM_PX) * pitch) / devicePixelRatio;
}

function poolAt(x, y, reach) {
  const r = Math.min(reach / FOG_REACH, mostSide() / LEAST_SPAN);
  return r > 0 ? { x, y, r } : null;
}

const poolIn = box =>
  poolAt(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) / 2 - EDGE_CLEAR_PX);

function widePool(box) {
  const across = box.w / 2 - PHONE_CLEAR_PX;
  const down = box.h / 2 - PHONE_CLEAR_PX;
  if (across <= 0 || down <= 0) return null;
  return {
    x: box.x + box.w / 2,
    y: box.y + box.h / 2,
    r: down / FOG_REACH,
    stretch: across / down,
  };
}

function squareIn(pool) {
  if (!pool) return null;
  const side = Math.min(OBJECT_SPAN * pool.r, mostSide());
  return { x: pool.x - side / 2, y: pool.y - side / 2, w: side, h: side };
}

function middleOf(box) {
  const w = Math.min(box.w, (4 / 3) * box.h);
  return { x: box.x + (box.w - w) / 2, y: box.y, w, h: box.h };
}

const aboveFloor = box => ({ ...box, h: box.h - PHONE_FLOOR_PX });

function menu(screen) {
  const type = screen.querySelector('.screen-title');
  const items = [...screen.querySelectorAll('.item')];
  return {
    objects: items.map(item => {
      const key = item.getAttribute('href').slice(1);
      const motion = MENU_MOTIONS[item.dataset.object] || 'turns';
      const chosen = key === selected();
      return object(item, { key, motion, solo: true, chosen, turnable: true });
    }),
    room: screen.querySelector('.pool'),
    place(room, area) {
      if (PHONE.matches) {
        const box = aboveFloor(room);
        return { pool: widePool(room), boxes: items.map(() => box), foot: footOf(room) };
      }
      const { left } = type.getBoundingClientRect();
      let pool;
      if (room.x + room.w > left + 1) {
        pool = poolIn(room);
      } else {
        const x = (area.left + left) / 2;
        const y = screen.getBoundingClientRect().top + area.height / 2;
        pool = poolAt(x, y, Math.min(left - TYPE_CLEAR_PX - x, area.height / 2 - EDGE_CLEAR_PX));
      }
      const box = squareIn(pool);
      return { pool, boxes: items.map(() => box) };
    },
  };
}

function work(screen) {
  const tiles = [...screen.querySelectorAll('.tile')];
  const tileObject = (tile, more) =>
    object(tile, {
      key: tile.dataset.slug,
      motion: 'rocks',
      chosen: tile.dataset.slug === selected(),
      ...more,
    });
  if (POOLED.matches) {
    return {
      objects: tiles.map(tile => tileObject(tile, { framed: true, solo: true, turnable: true })),
      room: screen.querySelector('.stage'),
      place(room) {
        const box = middleOf(room);
        return {
          pool: widePool(room),
          boxes: tiles.map(() => box),
          foot: footOf(room),
          held: true,
        };
      },
    };
  }
  return {
    objects: tiles.map(tile =>
      tileObject(tile, {
        name: tile.dataset.close || tile.dataset.object,
        grows: CHOSEN_GROWTH,
      }),
    ),
    fine: true,
    room: screen,
    place: () => ({
      pool: null,
      boxes: tiles.map(tile => boxOf(tile.querySelector('.tile-art'))),
    }),
  };
}

function project(screen) {
  const art = screen.querySelector('.project-art');
  const demo = art.matches('.demo');
  const shown = object(screen, { motion: demo ? null : 'rocks', framed: true, turnable: !demo });
  // in its figure (css/demos.css) the duck only stands
  if (BESIDE.matches && screen.querySelector('.duck-reward')) shown.move = 'microduck-stands';
  return {
    objects: [shown],
    room: art,
    place(room) {
      // a robot stands over the buttons for its moves
      const buttons = art.querySelector('.moves');
      const h = buttons ? buttons.getBoundingClientRect().top - room.y : room.h;
      if (POOLED.matches) {
        // no taller than the room over the list, so that an object opened there stays where it is
        const { height } = getComputedStyle(document.querySelector('[data-route="work"] .stage'));
        const head = { ...room, h: Math.min(h, parseFloat(height)) };
        return { pool: widePool(head), boxes: [middleOf(head)], foot: footOf(head) };
      }
      const pool = poolIn({ ...room, h });
      const held = getComputedStyle(art).position === 'sticky';
      return { pool, boxes: [squareIn(pool)], held };
    },
  };
}

// the lead paper's robot, or another entry's object while tools/make-stills.js draws its still
function entries(screen) {
  const entry = screen.querySelector('[data-live]');
  if (!entry) return nothing();
  const leads = entry.matches('.lead');
  return {
    objects: [object(entry, { motion: leads ? 'swings' : null, turnable: leads })],
    room: entry.querySelector('.entry-art'),
    place(room) {
      const foot = footOf(room);
      if (!leads) return { pool: null, boxes: [room], foot };
      if (PHONE.matches) return { pool: widePool(room), boxes: [aboveFloor(room)], foot };
      const pool = poolIn(room);
      return { pool, boxes: [squareIn(pool)], foot };
    },
  };
}

// a long lens keeps the far mountains at the sides as tall as those in the middle
const RANGE_FOV_DEG = 8;
const RANGE_ASPECT = 14;
const RANGE_TALL = 1.22;
const RANGE_RAISED = 0.08;
const SUMMIT_AT = 0.62;

function about(screen) {
  const range = screen.querySelector('.range');
  return {
    objects: [object(range, { fovDeg: RANGE_FOV_DEG })],
    misty: true,
    room: range,
    place(room) {
      const h = RANGE_TALL * room.h;
      const w = RANGE_ASPECT * h;
      const summit = room.x + room.w * (PHONE.matches ? 0.5 : SUMMIT_AT);
      return {
        pool: {
          x: room.x + room.w / 2,
          y: room.y + 0.86 * room.h,
          r: room.h / 2 / FOG_REACH,
          stretch: (1.2 * room.w) / room.h,
        },
        boxes: [{ x: summit - w / 2, y: room.y - RANGE_RAISED * room.h, w, h }],
        head: room.y,
        foot: footOf(room),
      };
    },
  };
}

const SCENES = { '': menu, work, experience: entries, research: entries, about };

export function sceneOf(route) {
  const screen = document.querySelector(`section.screen[data-route="${route}"]`);
  const describe = SCENES[route] || (route.startsWith('work/') ? project : nothing);
  const { room, place, ...scene } = describe(screen);
  return {
    ...scene,
    route,
    screen,
    place(area) {
      const box = room && boxOf(room);
      return box ? place(box, area) : NOWHERE;
    },
  };
}

// the screens whose entries have moving pictures
export const hasPictures = route => route === 'experience' || route === 'research';
