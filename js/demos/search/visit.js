// The game in which the visitor takes the model's place: the room of a day, the moves, and the note.
// A move is made of the robots' own steps, and the chair is looked for after each, as they do.
import { mulberry32, TAU, wrapAngle } from '../../math.js';
import { MEMORIES, race, STEP_M, STEP_RAD } from './robots.js';
import {
  canStandOn,
  CELL_M,
  centers,
  distance,
  floorCells,
  FURNITURE,
  gapTo,
  openShare,
  pointAt,
  RANGE_M,
  ROOM_H_M,
  ROOM_W_M,
  sees,
  viewFrom,
  wayFrom,
} from './room.js';

const HEADINGS = 12;
// the visit begins facing the middle of the room, not a wall
const MIDDLE = { x: ROOM_W_M / 2, y: ROOM_H_M / 2 };
const APART_M = 4;
// the steps the revising robot may need: a room is neither given away nor hopeless
const FEWEST_STEPS = 40;
const MOST_STEPS = 160;
// one press: 37 degrees of turning, or up to 1 m
const MOVES = {
  left: { steps: 2, turn: -STEP_RAD },
  walk: { steps: 5, walk: STEP_M },
  right: { steps: 2, turn: STEP_RAD },
};

// a date as 2026-12-24 gives the number 20261224
const seedOf = day => Number(day.replaceAll('-', ''));

// whether a camera at one spot could see the other, turned the right way
const inSight = (from, to) =>
  distance(from, to) <= RANGE_M && openShare(viewFrom({ ...from, heading: 0 }), to) === 1;

const walkingM = (from, cell) => (wayFrom(from, reached => reached === cell)?.length ?? 0) * CELL_M;

// to the nearest twelfth of a turn
const headingTo = (from, to) =>
  Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (TAU / HEADINGS)) * (TAU / HEADINGS);

export function roomOf(day) {
  const seed = seedOf(day);
  const random = mulberry32(seed);
  const spots = floorCells.filter(cell => canStandOn(centers[cell]));
  const pick = () => spots[Math.floor(random() * spots.length)];
  for (;;) {
    const [from, note, chair] = [pick(), pick(), pick()];
    const start = { ...centers[from], heading: headingTo(centers[from], MIDDLE) };
    const isFair =
      !inSight(start, centers[chair]) &&
      !inSight(centers[note], centers[chair]) &&
      !sees(viewFrom(start), centers[note]) &&
      // the first press of Walk goes the whole way
      canStandOn(pointAt(start, start.heading, MOVES.walk.steps * STEP_M)) &&
      walkingM(start, note) >= APART_M &&
      walkingM(centers[note], chair) >= APART_M;
    if (!isFair) continue;
    const room = { start, note, chair, seed };
    const { steps } = race(MEMORIES.revised, room, seed);
    if (steps >= FEWEST_STEPS && steps <= MOST_STEPS) return room;
  }
}

export const raceAll = room =>
  Object.fromEntries(
    Object.entries(MEMORIES).map(([name, memory]) => [name, race(memory, room, room.seed)]),
  );

export const startVisit = room => ({
  room,
  pose: room.start,
  steps: 0,
  struck: false,
  found: false,
  way: [room.start],
});

function stepFrom({ x, y, heading }, { turn = 0, walk = 0 }) {
  const next = { ...pointAt({ x, y }, heading, walk), heading: heading + turn };
  return walk && !canStandOn(next) ? null : next;
}

export const canWalk = ({ pose }) => stepFrom(pose, MOVES.walk) !== null;

export function press(visit, name) {
  const { room } = visit;
  const move = MOVES[name];
  for (let i = 0; i < move.steps && !visit.found; i++) {
    const next = stepFrom(visit.pose, move);
    if (!next) break;
    visit.pose = next;
    visit.steps++;
    if (move.walk) visit.way.push(next);
    const view = viewFrom(next);
    visit.found = sees(view, centers[room.chair]);
    visit.struck ||= sees(view, centers[room.note]);
  }
}

function directionTo(pose, spot) {
  // the floor's y runs down, so a positive angle is to the right
  const angle = wrapAngle(Math.atan2(spot.y - pose.y, spot.x - pose.x) - pose.heading);
  const eighths = Math.round(Math.abs(angle) / (TAU / 8));
  const side = angle < 0 ? 'left' : 'right';
  const ways = ['ahead', `ahead on your ${side}`, `on your ${side}`, `behind you on your ${side}`];
  return ways[eighths] ?? 'behind you';
}

// where the chair was, and on a second line how to get there from here
export function noteOf({ room, pose }) {
  const spot = centers[room.note];
  const [nearest] = [...FURNITURE].sort((a, b) => gapTo(a, spot) - gapTo(b, spot));
  const meters = Math.round(distance(pose, spot));
  const far = meters ? `${meters} m` : 'Under 1 m';
  return `Chair: by the ${nearest.name}.\n${far}, ${directionTo(pose, spot)}.`;
}
