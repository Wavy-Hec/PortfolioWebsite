// What the art shows on each screen: the selected section's object on the menu, the projects in
// their slots, an object beside each entry of Experience and Research, and an opened project's in
// its box. An element names its object in data-object, and a slot the one it shows in its place,
// drawn to be small, in data-close. SCENES.of(route) measures the boxes from the page, in CSS px.
(() => {
  'use strict';

  const C = window.CONSOLE;
  // a chosen save stands this much larger about its center
  const CHOSEN_GROWTH = 0.08;
  // the lattice ends a pool's fog at one and a half radii
  const FOG_REACH = 1.5;
  // an object's square in its pool, in radii, and in cells at most where the frame stands at its
  // own size, 1rem to 16 px: drawn larger, the squares read as a dithered picture. A pool grows no
  // further than MOST_SPAN of its radii in as many cells
  const OBJECT_SPAN = 2.6;
  const MOST_SPAN = 1.95;
  const MOST_CELLS = 120;
  const REM_PX = 16;
  // the fog stops 16 px before the selection mark, which hangs 19 px left of the type, and a
  // square reaches a pixel past its cell's center
  const TYPE_CLEAR_PX = 36;
  const EDGE_CLEAR_PX = 8;
  // on a phone the Go2 stands this far over the foot of its pool, and the fog's cells stop this far
  // inside it, since a square reaches half a cell past its cell's center
  const FLOOR_PX = 12;
  const PHONE_CLEAR_PX = 10;
  // each pool stands at its own place in the cloud, so that no two draw the same banks and gaps
  const CLOUD_STEP = [6, 10.9];
  const NAMES = [
    ...new Set([...document.querySelectorAll('[data-object]')].map(el => el.dataset.object)),
  ];
  // seen edge-on these are a line, so they rock where the others turn, and from its front or its back
  // a robot is hard to make out, so it swings between its sides
  const FLAT = ['book', 'page'];
  const ROBOTS = ['go2-stand', 'g1'];
  const how = name => ({
    swings: ROBOTS.includes(name),
    rocks: FLAT.includes(name),
    turns: !ROBOTS.includes(name) && !FLAT.includes(name),
  });

  // an object wears its element's color, a hue and a share of the art's chroma in css/console.css,
  // or the art's own where the element names none
  function colorOf(el) {
    const style = getComputedStyle(el);
    const hue = style.getPropertyValue('--hue');
    return hue && { hue: Number(hue), chroma: Number(style.getPropertyValue('--tint') || 1) };
  }

  const object = (el, more) => ({
    name: el.dataset.object,
    key: null,
    color: colorOf(el),
    place: CLOUD_STEP.map(step => step * NAMES.indexOf(el.dataset.object)),
    turns: false,
    swings: false,
    rocks: false,
    grows: 0,
    chosen: true,
    framed: false,
    ...more,
  });

  function boxOf(el) {
    const box = el.getBoundingClientRect();
    return box.width && box.height
      ? { x: box.left, y: box.top, w: box.width, h: box.height }
      : null;
  }

  function mostSide() {
    const { pitch } = window.LATTICE.table(devicePixelRatio, innerWidth);
    const grown = parseFloat(getComputedStyle(document.documentElement).fontSize) / REM_PX;
    return (MOST_CELLS * grown * pitch) / devicePixelRatio;
  }

  function poolAt(x, y, room) {
    const r = Math.min(room / FOG_REACH, mostSide() / MOST_SPAN);
    return r > 0 ? { x, y, r } : null;
  }

  const poolIn = box =>
    poolAt(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) / 2 - EDGE_CLEAR_PX);

  function poolAcross(box) {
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
    const side = Math.min(OBJECT_SPAN * pool.r, mostSide());
    return { x: pool.x - side / 2, y: pool.y - side / 2, w: side, h: side };
  }

  function objectIn(box) {
    const w = Math.min(box.w, (4 / 3) * box.h);
    return { x: box.x + (box.w - w) / 2, y: box.y, w, h: box.h };
  }

  function menu(screen) {
    const room = screen.querySelector('.pool');
    const type = screen.querySelector('.screen-h');
    const items = [...screen.querySelectorAll('.item')];
    const selected = C.selected();
    return {
      objects: items.map(item => {
        const key = item.getAttribute('href').slice(1);
        return object(item, { key, ...how(item.dataset.object), chosen: key === selected });
      }),
      solo: true,
      place(area) {
        const box = boxOf(room);
        const left = type.getBoundingClientRect().left;
        let pool = null;
        if (box && C.PHONE.matches) {
          pool = poolAcross(box);
          const floor = pool && { ...box, h: box.h - FLOOR_PX };
          return { pool, boxes: items.map(() => floor), foot: box.y + box.h };
        }
        if (box && box.x + box.w > left + 1) {
          pool = poolIn(box);
        } else if (box) {
          const x = (area.left + left) / 2;
          const y = screen.getBoundingClientRect().top + area.height / 2;
          pool = poolAt(x, y, Math.min(left - TYPE_CLEAR_PX - x, area.height / 2 - EDGE_CLEAR_PX));
        }
        const square = pool && squareIn(pool);
        return { pool, boxes: items.map(() => square) };
      },
    };
  }

  function work(screen) {
    const slots = [...screen.querySelectorAll('.slot')];
    const stage = screen.querySelector('.stage');
    const selected = C.selected();
    if (C.POOLED.matches) {
      return {
        objects: slots.map(slot =>
          object(slot, {
            key: slot.dataset.slug,
            rocks: true,
            framed: true,
            chosen: slot.dataset.slug === selected,
          }),
        ),
        solo: true,
        lid: stage,
        place() {
          const box = boxOf(stage);
          const rect = box && objectIn(box);
          return {
            pool: box && poolAcross(box),
            boxes: slots.map(() => rect),
            foot: box && box.y + box.h,
          };
        },
      };
    }
    return {
      objects: slots.map(slot =>
        object(slot, {
          name: slot.dataset.close || slot.dataset.object,
          key: slot.dataset.slug,
          rocks: true,
          grows: CHOSEN_GROWTH,
          chosen: slot.dataset.slug === selected,
        }),
      ),
      fine: true,
      place: () => ({
        pool: null,
        boxes: slots.map(slot => boxOf(slot.querySelector('.slot-art'))),
      }),
    };
  }

  // the lead paper's robot walks beside it, or over it on a phone; js/console-entries.js draws the
  // other entries' pictures
  function entries(screen) {
    const entry = screen.querySelector('[data-live]');
    const leads = Boolean(entry) && entry.matches('.lead');
    return {
      objects: entry ? [object(entry, { swings: leads })] : [],
      place() {
        const room = entry && boxOf(entry.querySelector('.entry-art'));
        if (!room) return { pool: null, boxes: [null] };
        if (leads && C.PHONE.matches) {
          const floor = { ...room, h: room.h - FLOOR_PX };
          return { pool: poolAcross(room), boxes: [floor], foot: room.y + room.h };
        }
        const pool = leads ? poolIn(room) : null;
        return { pool, boxes: [pool ? squareIn(pool) : room], foot: room.y + room.h };
      },
    };
  }

  function save(screen) {
    const art = screen.querySelector('.save-art');
    const stage = document.querySelector('[data-route="work"] .stage');
    return {
      objects: [
        object(screen, {
          rocks: !art.classList.contains('demo'),
          framed: true,
        }),
      ],
      sticky: art,
      place() {
        const box = boxOf(art);
        // the art stands over its row of buttons
        const row = art.querySelector('.moves');
        if (box && row) box.h = row.getBoundingClientRect().top - box.y;
        if (box && C.POOLED.matches) {
          const head = { ...box, h: Math.min(box.h, parseFloat(getComputedStyle(stage).height)) };
          return { pool: poolAcross(head), boxes: [objectIn(head)], foot: head.y + head.h };
        }
        const pool = box && poolIn(box);
        return { pool, boxes: [pool && squareIn(pool)] };
      },
    };
  }

  // the range at the foot of About, through a long lens, which keeps its far sides as tall as its
  // middle. Its height is its strip's whatever the window's width; its foot stands below the strip's,
  // in mist
  const RANGE_FOV_DEG = 8;
  const RANGE_ASPECT = 14;
  const RANGE_TALL = 1.22;
  const RANGE_RAISED = 0.08;
  // the summit stands under the words, or in the middle of a phone
  const SUMMIT_AT = 0.62;
  function about(screen) {
    const strip = screen.querySelector('.range');
    return {
      objects: [object(strip, { fovDeg: RANGE_FOV_DEG })],
      misty: true,
      place() {
        const box = boxOf(strip);
        const h = RANGE_TALL * box.h;
        const w = RANGE_ASPECT * h;
        const summit = box.x + box.w * (C.PHONE.matches ? 0.5 : SUMMIT_AT);
        const r = box.h / 2 / FOG_REACH;
        return {
          pool: {
            x: box.x + box.w / 2,
            y: box.y + 0.86 * box.h,
            r,
            stretch: (1.2 * box.w) / box.h,
          },
          boxes: [{ x: summit - w / 2, y: box.y - RANGE_RAISED * box.h, w, h }],
          head: box.y,
          foot: box.y + box.h,
        };
      },
    };
  }

  function sceneOf(route) {
    if (route === '') return menu;
    if (route === 'work') return work;
    if (route === 'experience' || route === 'research') return entries;
    if (route === 'about') return about;
    if (route.startsWith('work/')) return save;
    return null;
  }

  window.SCENES = {
    has: route => Boolean(sceneOf(route)),
    of(route) {
      const screen = document.querySelector(`section.screen[data-route="${route}"]`);
      const scene = sceneOf(route);
      const made = scene
        ? scene(screen)
        : { objects: [], place: () => ({ pool: null, boxes: [] }) };
      return { ...made, route, screen };
    },
  };
})();
