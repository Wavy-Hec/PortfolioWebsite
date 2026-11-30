// What the art shows on each screen: the Go2 in the menu's pool of fog, Work's saves in their
// slots, an opened save's object in a pool in its art box. SCENES.has(route) says whether a screen
// has art; SCENES.of(route) gives its objects and place(area), which reads the pool and their boxes
// from the page, in CSS px of the window.
(() => {
  'use strict';

  const C = window.CONSOLE;
  // a chosen save stands this much larger about its center
  const CHOSEN_GROWTH = 0.08;
  // the lattice ends a pool's fog at one and a half radii
  const FOG_REACH = 1.5;
  // an object's square in its pool, in radii, and in cells at most where the frame stands at its
  // own size, 1rem to 16 px: drawn larger, the squares read as a dithered picture
  const OBJECT_SPAN = 1.95;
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
  // each object's pool stands at a place of its own in the fog's cloud, so that no two pools draw
  // the same banks, gaps or edge: the menu's Go2 at the cloud's origin and each save this many
  // clouds on from the one before, a step that leaves every save's pool at rest about as thick as
  // the menu's, or thinner
  const CLOUD_STEP = [6, 10.9];
  const NAMES = [
    'go2-stand',
    ...[...document.querySelectorAll('.saves .slot')].map(slot => slot.dataset.slug),
  ];

  // an object the lattice draws: lit unless it stands at rest, still unless it turns or rocks, and
  // fitted to its box, or framed so that its picture stands in the box's middle
  const object = (name, how) => ({
    name,
    place: CLOUD_STEP.map(step => step * NAMES.indexOf(name)),
    turns: false,
    rocks: false,
    grows: 0,
    chosen: true,
    framed: false,
    ...how,
  });

  function boxOf(el) {
    const box = el.getBoundingClientRect();
    return box.width && box.height
      ? { x: box.left, y: box.top, w: box.width, h: box.height }
      : null;
  }

  // a pool of the radius its room allows, up to the one whose object is MOST_CELLS across, or as
  // many more as the frame has grown on a large display
  function poolAt(x, y, room) {
    const { pitch } = window.LATTICE.table(devicePixelRatio, innerWidth);
    const grown = parseFloat(getComputedStyle(document.documentElement).fontSize) / REM_PX;
    const most = (MOST_CELLS * grown * pitch) / devicePixelRatio / OBJECT_SPAN;
    const r = Math.min(room / FOG_REACH, most);
    return r > 0 ? { x, y, r } : null;
  }

  // a pool in a box: its fog ends inside the box's nearest edges
  const poolIn = box =>
    poolAt(box.x + box.w / 2, box.y + box.h / 2, Math.min(box.w, box.h) / 2 - EDGE_CLEAR_PX);

  // a phone's pool spans its box, which is wider than tall: its fog is as much wider as the box,
  // and ends inside the box's edges all round, far enough that type at an edge has 8 px clear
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
    const side = OBJECT_SPAN * pool.r;
    return { x: pool.x - side / 2, y: pool.y - side / 2, w: side, h: side };
  }

  // where a phone's pool stands its object: the box's height, a third wider at most, in its middle
  function objectIn(box) {
    const w = Math.min(box.w, (4 / 3) * box.h);
    return { x: box.x + (box.w - w) / 2, y: box.y, w, h: box.h };
  }

  // the menu: the Go2 turns in its pool. Over the type the pool has a box of its own; beside it
  // the pool is centered between the screen's left edge and the type's, on the middle of the
  // first screen
  function menu(screen) {
    const room = screen.querySelector('.pool');
    const type = screen.querySelector('.screen-h');
    return {
      objects: [object('go2-stand', { turns: true })],
      place(area) {
        const box = boxOf(room);
        const left = type.getBoundingClientRect().left;
        let pool = null;
        if (box && C.PHONE.matches) {
          pool = poolAcross(box);
          return { pool, boxes: [pool && { ...box, h: box.h - FLOOR_PX }], foot: box.y + box.h };
        }
        if (box && box.x + box.w > left + 1) {
          pool = poolIn(box);
        } else if (box) {
          const x = (area.left + left) / 2;
          const y = screen.getBoundingClientRect().top + area.height / 2;
          pool = poolAt(x, y, Math.min(left - TYPE_CLEAR_PX - x, area.height / 2 - EDGE_CLEAR_PX));
        }
        return { pool, boxes: [pool && squareIn(pool)] };
      },
    };
  }

  // Work: every save in its slot, the selected one chosen; or where a phone holds a pool over the
  // list, the lit save's object alone in it, the list passing under a lid of the art
  function work(screen) {
    const slots = [...screen.querySelectorAll('.slot')];
    const stage = screen.querySelector('.stage');
    const selected = C.selected();
    if (C.POOLED.matches) {
      return {
        objects: slots.map(slot =>
          object(slot.dataset.slug, {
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
        object(slot.dataset.slug, {
          rocks: true,
          grows: CHOSEN_GROWTH,
          chosen: slot.dataset.slug === selected,
        }),
      ),
      place: () => ({
        pool: null,
        boxes: slots.map(slot => boxOf(slot.querySelector('.slot-art'))),
      }),
    };
  }

  // an opened save: its object in a pool in the middle of its art box, rocking, or at rest where a
  // demo is to take the box. On a phone that holds Work's pool, the save's pool is the same rect,
  // at the head of its art box
  function save(screen, route) {
    const art = screen.querySelector('.save-art');
    const stage = document.querySelector('[data-route="work"] .stage');
    return {
      objects: [
        object(route.slice(5), {
          rocks: !art.querySelector(':scope > :not(.later)'),
          framed: true,
        }),
      ],
      sticky: art,
      place() {
        const box = boxOf(art);
        // the art box's own height, but where a demo makes it taller than the pool Work holds
        if (box && C.POOLED.matches) {
          const head = { ...box, h: Math.min(box.h, parseFloat(getComputedStyle(stage).height)) };
          return { pool: poolAcross(head), boxes: [objectIn(head)], foot: head.y + head.h };
        }
        const pool = box && poolIn(box);
        return { pool, boxes: [pool && squareIn(pool)] };
      },
    };
  }

  function sceneOf(route) {
    if (route === '') return menu;
    if (route === 'work') return work;
    if (route.startsWith('work/')) return save;
    return null;
  }

  window.SCENES = {
    has: route => Boolean(sceneOf(route)),
    of(route) {
      const screen = document.querySelector(`section.screen[data-route="${route}"]`);
      const scene = sceneOf(route);
      const made = scene
        ? scene(screen, route)
        : { objects: [], place: () => ({ pool: null, boxes: [] }) };
      return { ...made, route, screen };
    },
  };
})();
