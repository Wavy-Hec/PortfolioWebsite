// Where everything in the walk stands: an avenue with the projects on either side of it, shelf by
// shelf, each shelf behind a gate, and a skyline at its end. One unit is the length of the dog, y is
// up, and the avenue runs toward -z.
import { heights } from '../art/towers.js';
import { clamp, DEG } from '../math.js';
import { blocks, squares } from './meshes.js';

const ASIDE = 3.3;
const APART = 4.3;
const BEFORE_GATE = 1.6;
const AFTER_GATE = 4.2;
const OBJECT_SIZE = 2;
// objects turn a little toward whoever comes up the avenue
const FACING_DEG = 14;
const PLINTH = [1.5, 0.1, 1.5];
// what hangs in the air stands this far over its plinth
const HOVERS = { drone: 0.6, planet: 0.3, bubble: 0.2, cap: 0.3, book: 0.4 };

// a gate is wider than the avenue, so that its posts never stand before a project
const GATE_HALF = 4.6;
const GATE_TALL = 3.1;
const POST = 0.16;

const LAMP_X = 1.75;
const LAMP_APART = 2.15;
const LAMP = [0.1, 0.05, 0.1];

// the floor is a grid of squares, larger ones among them. Near the dog there are more, which shows
// how fast it goes
const REACH = 26;
const EVERY = 4;
const SMALL = 0.03;
const LARGE = 0.075;
const NEAR_REACH = 7;

// the skyline has the startup's towers (js/art/towers.js), a block for each month. For each: how far
// to the side it stands, how far behind the last thing on the avenue, and how wide it is
const TOWERS = [
  [-17, 46, 4],
  [15, 52, 3.6],
  [-27, 42, 3.6],
  [-6, 40, 3.6],
  [8, 36, 4],
  [25, 40, 3.6],
];
const STOREY = 0.32;
const STOREY_FILL = 0.8;

const EDGE_X = 5.6;
const START_Z = 4;
const ROOM_AROUND = 1.35;

const text = (el, selector) => el.querySelector(selector).textContent;

// the shelves of Projects, and the site's other sections after them
const shelves = [...document.querySelectorAll('#projects .shelf')].map(shelf => ({
  name: text(shelf, '.shelf-title'),
  things: [...shelf.querySelectorAll('.tile')].map(tile => ({
    object: tile.dataset.object,
    color: tile.dataset.slug,
    href: tile.hash,
    title: text(tile, '.tile-title'),
    line: text(tile, '.tile-line'),
    isProject: true,
  })),
}));
const SECTIONS = { experience: 'cap', research: 'book', about: 'peak', resume: 'page' };
shelves.push({
  name: 'About Hector',
  things: Object.entries(SECTIONS).map(([route, object]) => {
    const item = document.querySelector(`.item[href="#${route}"]`);
    const title = text(item, '.item-name');
    // the words after the name in it, which css/console.css shows where the list does not move
    const line = item.querySelector('.value-name').nextSibling.data;
    return { object, color: route, href: item.hash, title, line, isProject: false };
  }),
});

// each thing with its place, which side of the avenue it is on, and the turn it stands at
export const stands = [];
export const gates = [];
let end = -3;
for (const { name, things } of shelves) {
  end -= BEFORE_GATE;
  gates.push({ name, at: [0, GATE_TALL, end] });
  end -= AFTER_GATE - APART / 2;
  things.forEach((thing, k) => {
    const side = k % 2 ? 1 : -1;
    const yaw = -side * FACING_DEG * DEG;
    stands.push({ ...thing, side, x: side * ASIDE, z: end, yaw, light: 0 });
    end -= APART / 2;
  });
}
const LAST_Z = stands.at(-1).z;
const END_Z = LAST_Z - 5;

function grid(reach, step, halfAt) {
  const steps = Array.from({ length: (2 * reach) / step + 1 }, (_, i) => i * step - reach);
  return squares(steps.flatMap(x => steps.map(z => [x, z, halfAt(x, z)])));
}

const box = (at, size, gain = 1) => ({ at, size, gain });

export function lowest({ positions }) {
  let low = Infinity;
  for (let i = 1; i < positions.length; i += 3) low = Math.min(low, positions[i]);
  return low;
}

function setUp(stand, k, solids) {
  const mesh = solids.get(stand.object);
  const foot = PLINTH[1] + (HOVERS[stand.object] ?? 0);
  const size = [OBJECT_SIZE, OBJECT_SIZE, OBJECT_SIZE];
  const up = foot - lowest(mesh) * OBJECT_SIZE;
  const tint = k + 1;
  stand.item = { mesh, tint, places: [box([stand.x, up, stand.z], size)] };
  const under = box([stand.x, PLINTH[1] / 2, stand.z], PLINTH);
  stand.plinth = { mesh: solids.get('tower'), tint, places: [under] };
  stand.top = foot + 1.02 * OBJECT_SIZE;
}

const skyline = () =>
  blocks(
    TOWERS.flatMap(([x, behind, wide], k) =>
      Array.from({ length: heights[k] }, (_, month) => ({
        at: [x, STOREY * (month + STOREY_FILL / 2), LAST_Z - behind],
        size: [wide, STOREY * STOREY_FILL, wide],
      })),
    ),
  );

// the items that stay as they are but for their light, from the site's own models
export function furnish(solids) {
  const block = solids.get('tower');
  stands.forEach((stand, k) => setUp(stand, k, solids));
  const isLarge = (x, z) => x % EVERY === 0 && z % EVERY === 0;
  return {
    floor: grid(REACH, 1, (x, z) => (isLarge(x, z) ? LARGE : SMALL)),
    grain: grid(NEAR_REACH, 0.5, () => SMALL),
    lamps: { mesh: block, places: [], gain: 1.5 },
    gates: { mesh: block, places: [], gain: 0.8, ceiling: 0.56 },
    skyline: skyline(),
  };
}

function lampsAt(x) {
  const lamps = [];
  for (let z = 1; z > END_Z; z -= LAMP_APART) {
    lamps.push(box([-x, LAMP[1] / 2, z], LAMP), box([x, LAMP[1] / 2, z], LAMP));
  }
  return lamps;
}

const barsAt = half =>
  gates.flatMap(({ at: [, , z] }) => [
    box([-half, GATE_TALL / 2, z], [POST, GATE_TALL, POST]),
    box([half, GATE_TALL / 2, z], [POST, GATE_TALL, POST]),
    box([0, GATE_TALL, z], [2 * half + 0.9, POST, POST]),
  ]);

// brings the two sides closer together where the window is narrow
let share = 1;
export function setWidth(world, next) {
  share = next;
  world.lamps.places = lampsAt(LAMP_X * share);
  world.gates.places = barsAt(GATE_HALF * share);
  for (const stand of stands) {
    stand.x = stand.side * ASIDE * share;
    stand.item.places[0].at[0] = stand.x;
    stand.plinth.places[0].at[0] = stand.x;
  }
}

const distanceTo = (stand, { x, z }) => Math.hypot(stand.x - x, stand.z - z);

// how far behind the end of the avenue the camera still is
export const beforeEnd = z => z - LAST_Z;

// the thing nearest to a point, if it is within reach
export function standAt(point, reach) {
  const nearest = stands.reduce((best, stand) =>
    distanceTo(stand, point) < distanceTo(best, point) ? stand : best,
  );
  return distanceTo(nearest, point) < reach ? nearest : null;
}

// where to stop before a thing on the way to it from a point
export function spotBefore(stand, from) {
  const part = ROOM_AROUND / distanceTo(stand, from);
  return { x: stand.x + part * (from.x - stand.x), z: stand.z + part * (from.z - stand.z) };
}

// keeps a point on the avenue and off the plinths
export function keepClear(point) {
  point.x = clamp(point.x, -EDGE_X * share, EDGE_X * share);
  point.z = clamp(point.z, END_Z, START_Z);
  for (const stand of stands) {
    const distance = distanceTo(stand, point);
    if (distance >= ROOM_AROUND) continue;
    const push = ROOM_AROUND / Math.max(distance, 0.01);
    point.x = stand.x + (point.x - stand.x) * push;
    point.z = stand.z + (point.z - stand.z) * push;
  }
  return point;
}
