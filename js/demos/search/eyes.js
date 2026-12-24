// What the dog's camera sees of the room, drawn in squares of light by the site's renderer: every
// thing is made of boxes, and the chair alone has the project's color.
import { createLattice } from '../../art/lattice.js';
import { loadSolids } from '../../art/solids.js';
import { FURNITURE, pointAt, ROOM_H_M, ROOM_W_M } from './room.js';

const EYE_M = 0.32;
// up and down; a 3:2 picture then takes in 70 degrees across, as sees() does
const FOV_DEG = 50;
const FOCUS_M = 6;
const DROOP_M = 0.1;
const DEPTHS_M = [0.05, 30];
const WALL_M = 2.4;
const WALL_THICK_M = 0.1;
const CHAIR_HALF_M = 0.24;
const NARROW_PX = 560;

// a box of the floor's plan, from one height to another, as a place for the unit box mesh
const box = ({ left, top, right, bottom }, low, high, gain = 1) => ({
  at: [(left + right) / 2, (low + high) / 2, (top + bottom) / 2],
  size: [right - left, high - low, bottom - top],
  gain,
});

const grow = ({ left, top, right, bottom }, x, y = x) => ({
  left: left - x,
  top: top - y,
  right: right + x,
  bottom: bottom + y,
});

// a square post in each corner of a plan
const legs = ({ left, top, right, bottom }, thick, high) =>
  [left, right - thick].flatMap(x =>
    [top, bottom - thick].map(y =>
      box({ left: x, top: y, right: x + thick, bottom: y + thick }, 0, high),
    ),
  );

// each thing of FURNITURE, from its plan
const SHAPES = {
  // two sides and five boards, open between them
  bookshelf: plan => [
    box({ ...plan, bottom: plan.top + 0.08 }, 0, 1.6),
    box({ ...plan, top: plan.bottom - 0.08 }, 0, 1.6),
    ...[0.04, 0.42, 0.8, 1.18, 1.56].map(y => box(plan, y, y + 0.06, 1.2)),
  ],
  // a dim seat between two arms, and a back over it
  couch: plan => [
    box(grow(plan, -0.3, 0), 0.1, 0.32, 0.45),
    box({ ...plan, top: plan.bottom - 0.25 }, 0.36, 0.82),
    box({ ...plan, right: plan.left + 0.3 }, 0.08, 0.6, 1.3),
    box({ ...plan, left: plan.right - 0.3 }, 0.08, 0.6, 1.3),
  ],
  table: plan => [box(plan, 0.66, 0.73, 1.2), ...legs(grow(plan, -0.05), 0.08, 0.66)],
  // its flaps shut
  box: plan => [box(plan, 0, 0.6, 0.8), box(grow(plan, 0.02), 0.6, 0.66, 1.4)],
  // under its lid
  'trash can': plan => [box(grow(plan, -0.08), 0, 0.5, 0.8), box(plan, 0.54, 0.6, 1.4)],
};

const ROOM = { left: 0, top: 0, right: ROOM_W_M, bottom: ROOM_H_M };
const SIDES = [
  { ...grow(ROOM, WALL_THICK_M), bottom: 0 },
  { ...grow(ROOM, WALL_THICK_M), top: ROOM_H_M },
  { ...ROOM, left: -WALL_THICK_M, right: 0 },
  { ...ROOM, left: ROOM_W_M, right: ROOM_W_M + WALL_THICK_M },
];
const WALLS = SIDES.map(side => box(side, 0, WALL_M));
// a line where each wall meets the floor
const SKIRTING = SIDES.map(side => box(grow(side, 0.02), 0, 0.1));
const THINGS = FURNITURE.flatMap(thing => SHAPES[thing.name](thing));
// a mark at every meter of the floor, which shows how far a walk went
const MARKS = [];
for (let x = 0.5; x < ROOM_W_M; x++) {
  for (let y = 0.5; y < ROOM_H_M; y++) {
    const mark = grow({ left: x, top: y, right: x, bottom: y }, 0.03);
    MARKS.push(box(mark, 0, 0.005, 2));
  }
}

// a seat, four legs, and a back of two posts and two rails
function chairAt({ x, y }) {
  const seat = grow({ left: x, top: y, right: x, bottom: y }, CHAIR_HALF_M);
  const back = { ...seat, bottom: seat.top + 0.06 };
  return [
    box(seat, 0.42, 0.5),
    ...legs(seat, 0.06, 0.42),
    box({ ...back, right: back.left + 0.06 }, 0.5, 0.98),
    box({ ...back, left: back.right - 0.06 }, 0.5, 0.98),
    box(back, 0.64, 0.72),
    box(back, 0.86, 0.98),
  ];
}

// null where the room cannot be drawn
export async function createEyes(canvas, color) {
  const lattice = createLattice(canvas);
  const solids = lattice && (await loadSolids().catch(() => null));
  if (!solids || !(await lattice.ready)) {
    lattice?.destroy();
    return null;
  }
  lattice.tint([color]);
  const mesh = solids.get('tower');
  let size = { w: 1, h: 1 };
  let scene = null;

  function draw() {
    if (!scene) return;
    const { pose, chair } = scene;
    const ahead = pointAt(pose, pose.heading, FOCUS_M);
    const view = {
      eye: [pose.x, EYE_M, pose.y],
      target: [ahead.x, EYE_M - DROOP_M, ahead.y],
      fovDeg: FOV_DEG,
    };
    const rect = { x: 0, y: 0, ...size };
    const item = (places, gain, ceiling, tint = 0) => ({
      mesh,
      rect,
      view,
      places,
      gain,
      ceiling,
      tint,
      world: DEPTHS_M,
    });
    lattice.frame({
      items: [
        item(WALLS, 0.3, 0.3),
        item(SKIRTING, 2.2, 0.45),
        item(MARKS, 1, 0.56),
        item(THINGS, 1, 0.56),
        ...(chair ? [item(chairAt(chair), 1.6, 1, 1)] : []),
      ],
      fog: { amount: 0.2, pool: null, t: 2 },
    });
  }

  function resize() {
    size = { w: canvas.clientWidth, h: canvas.clientHeight };
    if (!size.w) return;
    lattice.resize(
      { width: size.w, height: size.h, dpr: devicePixelRatio, across: innerWidth },
      size.w < NARROW_PX,
    );
    draw();
  }

  resize();
  return {
    resize,
    // the view from a pose, with the chair's spot if the chair is in it
    show(pose, chair) {
      scene = { pose, chair };
      draw();
    },
    destroy: lattice.destroy,
  };
}
