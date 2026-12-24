// What a frame of the walk is made of: the items for the site's own renderer (js/art/lattice.js).
import { aboutAxis, turnParts } from '../art/joints.js';
import { pose } from '../art/motion.js';
import { UNMOVED } from '../art/passes.js';
import { smoothstep } from '../math.js';
import { floorAt, projected, size, sky, skylineView, view } from './view.js';
import { stands } from './world.js';

const SEES = [0.3, 170];
// between these distances ahead a thing gives way to the lens, so that nothing fills the screen, and
// a gate does so sooner. From FARTHEST on they are lost in the fog
const GIVES_WAY = [1.8, 3.2];
const GATE_GIVES_WAY = [2, 5.5];
const FARTHEST = 40;
// a thing farther than this is too small to point at
const CAN_POINT_AT = 16;

// what is not lit is as dark as an object at rest on the shelves (js/art/actors.js)
const FAR_GAIN = 0.62;
const DIM_CEILING = 0.56;
const PLINTH_GAIN = 0.34;

const HERE = [0, 0, 0];
const WHOLE = [1, 1, 1];
const UPRIGHT = [0, 1, 0];

const gives = (ahead, [gone, whole] = GIVES_WAY) =>
  ahead > FARTHEST ? 0 : smoothstep(gone, whole, ahead);

function inSight({ places, ...item }, way) {
  const shown = places.map(place => ({ ...place, gain: gives(projected(place.at).ahead, way) }));
  return { ...item, places: shown.filter(({ gain }) => gain) };
}

const lying = (mesh, step) => ({
  mesh,
  gain: 0.5,
  ceiling: 0.5,
  places: [{ at: floorAt(step), size: WHOLE, gain: 1 }],
});

function standing(stand, seconds) {
  const share = gives(projected([stand.x, 1, stand.z]).ahead);
  if (!share) return [];
  const { item, plinth, object, yaw, light } = stand;
  pose(item, object, item.mesh, seconds);
  stand.joints ??= new Float32Array(UNMOVED.length);
  const joints = turnParts(item.joints ?? UNMOVED, aboutAxis(UPRIGHT, yaw, 1), stand.joints);
  const gain = (FAR_GAIN + (1 - FAR_GAIN) * light) * share;
  return [
    { ...plinth, gain: PLINTH_GAIN * share, ceiling: DIM_CEILING },
    { ...item, joints, gain, ceiling: DIM_CEILING + (1 - DIM_CEILING) * light },
  ];
}

// a simple picture leaves out what a slow machine can spare
export function pictureOf(world, walker, { seconds, isSimple }) {
  const near = [
    lying(world.floor, 4),
    ...(isSimple ? [] : [lying(world.grain, 1)]),
    inSight(world.lamps),
    inSight(world.gates, GATE_GIVES_WAY),
    ...stands.flatMap(stand => standing(stand, seconds)),
    walker.item,
  ];
  const far = {
    mesh: world.skyline,
    gain: 0.6,
    ceiling: 0.5,
    places: [{ at: HERE, size: WHOLE, gain: 1 }],
  };
  const items = near.map(item => ({ ...item, view: view() }));
  if (!isSimple) items.unshift({ ...far, view: skylineView() });
  const rect = { x: 0, y: 0, ...size };
  return { items: items.map(item => ({ ...item, rect, world: SEES })), fog: sky(seconds) };
}

// the nearest thing under a point of the picture, as a box as wide as it is tall
export function standUnder({ x, y }) {
  const boxes = stands.map(stand => {
    const foot = projected([stand.x, 0, stand.z]);
    const top = projected([stand.x, stand.top, stand.z]);
    return { stand, ahead: foot.ahead, middle: foot.x, foot: foot.y, top: top.y };
  });
  return boxes
    .filter(({ ahead }) => ahead > GIVES_WAY[1] && ahead < CAN_POINT_AT)
    .filter(
      ({ middle, foot, top }) => y > top && y < foot && Math.abs(x - middle) < (foot - top) / 2,
    )
    .reduce((best, box) => (!best || box.ahead < best.ahead ? box : best), null)?.stand;
}
