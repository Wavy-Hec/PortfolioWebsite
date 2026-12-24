// How the robots look for the chair. All three move by the same rules. One remembers nothing, one
// never revises what it remembers, and one strikes out a memory that turns out to be wrong.
import { clamp, mulberry32, TAU, wrapAngle } from '../../math.js';
import {
  canWalkStraight,
  cellAt,
  cellOf,
  CELLS,
  centers,
  cheapestCell,
  clearOfWalls,
  COS_HALF_FOV,
  distance,
  floorCells,
  NEIGHBORS,
  openShare,
  pointAt,
  RANGE_M,
  ROOM_W_M,
  sees,
  viewFrom,
  wayFrom,
} from './room.js';

export const STEP_S = 0.2;
const SUBSTEPS = 4;
export const MAX_STEPS = 450;
const MAX_SPEED_MPS = 1;
const MAX_TURN_RADPS = 1.6;
// how far one step takes a robot, walking or turning
export const STEP_M = MAX_SPEED_MPS * STEP_S;
export const STEP_RAD = MAX_TURN_RADPS * STEP_S;
const ALIGNED_RAD = 0.5;
const STANDOFF_M = 0.9;
const AWAY_M = 1.5;
const HOP_M = 2;
const REGION_M = 2;
const HEADING_BINS = 24;

const START = { x: 1.25, y: 3, heading: 0.3 };
const FIRST_CHAIR = cellOf(17, 16);
// "Move the chair" takes these in turn, each hidden from where the one before leaves the robots
const PRESETS = [cellOf(31, 13), cellOf(34, 29), cellOf(34, 14), cellOf(23, 27)];
const SEED = 281;

export const MEMORIES = {
  none: { remembers: false, revises: false },
  kept: { remembers: true, revises: false },
  revised: { remembers: true, revises: true },
};
const createRobot = memory => ({
  ...memory,
  seen: new Uint8Array(CELLS),
  faced: new Uint8Array(HEADING_BINS),
});
export const robots = Object.values(MEMORIES).map(createRobot);
let chair;
let random;
let nextPreset;

export const chairCell = () => chair;

function startSearch(robot, found) {
  robot.seen.fill(0);
  robot.faced.fill(0);
  Object.assign(robot, {
    found,
    steps: 0,
    staleRevisits: 0,
    trail: [],
    // where it thinks the chair is as the search begins
    belief: found ? -1 : robot.lastSeen,
    struck: false,
    returning: true,
    away: false,
    region: -1,
    sweep: TAU,
  });
}

export function reset() {
  chair = FIRST_CHAIR;
  nextPreset = 0;
  for (const robot of robots) {
    Object.assign(robot, START, { before: START, lastSeen: -1 });
    startSearch(robot, true);
  }
}
reset();

const isSearching = robot => !robot.found && robot.steps < MAX_STEPS;

export function step() {
  let busy = false;
  for (const robot of robots) {
    const command = navigate(robot);
    move(robot, command);
    if (isSearching(robot) || command.speed !== 0 || command.turn !== 0) busy = true;
  }
  return busy;
}

const STOP = { speed: 0, turn: 0 };
const TURN = { speed: 0, turn: MAX_TURN_RADPS };

function navigate(robot) {
  const view = viewFrom(robot);
  robot.found = sees(view, centers[chair]);
  if (robot.found) {
    if (robot.remembers) robot.lastSeen = chair;
    return approachChair(robot);
  }
  robot.steps = Math.min(MAX_STEPS, robot.steps + 1);
  if (robot.steps === MAX_STEPS) return STOP;
  return robot.remembers ? searchFromMemory(robot, view) : wander(robot, view);
}

function move(robot, { speed, turn }) {
  const { x, y, heading } = robot;
  robot.before = { x, y, heading };
  if (speed > 0) robot.trail.push(robot.before);
  const dt = STEP_S / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) {
    robot.x += speed * Math.cos(robot.heading) * dt;
    robot.y += speed * Math.sin(robot.heading) * dt;
    robot.heading += turn * dt;
  }
}

// turns toward a goal, and walks once it faces the goal to within `slack`
function steer(robot, goal, speed, slack) {
  const error = wrapAngle(Math.atan2(goal.y - robot.y, goal.x - robot.x) - robot.heading);
  return {
    speed: Math.abs(error) < slack ? speed : 0,
    turn: clamp(error / STEP_S, -MAX_TURN_RADPS, MAX_TURN_RADPS),
  };
}

function follow(robot, way) {
  const aim = way.findLast(cell => canWalkStraight(robot, cell)) ?? way[0];
  return steer(robot, centers[aim], MAX_SPEED_MPS, ALIGNED_RAD);
}

function approachChair(robot) {
  const gap = distance(robot, centers[chair]) - STANDOFF_M;
  const speed = gap > 0.01 ? Math.min(MAX_SPEED_MPS, gap / STEP_S) : 0;
  const command = steer(robot, centers[chair], speed, 1e-6);
  // close enough: it would never come to rest otherwise
  if (Math.abs(command.turn) < 1e-6) command.turn = 0;
  return command;
}

// without a memory: a full turn, a walk of up to 2 m in a random direction, and again
function wander(robot, view) {
  if (robot.sweep > 0) {
    robot.sweep -= MAX_TURN_RADPS * STEP_S;
    if (robot.sweep <= 0) chooseHop(robot, view);
    return TURN;
  }
  const speed = Math.min(MAX_SPEED_MPS, robot.hop / STEP_S);
  const command = steer(robot, pointAt(robot, robot.bearing, RANGE_M), speed, 1e-6);
  robot.hop -= command.speed * STEP_S;
  if (robot.hop < 1e-6) robot.sweep = TAU;
  return command;
}

function chooseHop(robot, view) {
  for (let hop = HOP_M; ; hop *= 0.9) {
    const bearing = random() * TAU;
    const end = pointAt(robot, bearing, hop);
    if (!clearOfWalls(end) || openShare(view, end) < 1) continue;
    Object.assign(robot, { hop, bearing });
    return;
  }
}

// With a memory: back to where it last saw the chair, then through the room one region at a time. A
// memory that is never revised calls the robot back after each region.
function searchFromMemory(robot, view) {
  look(robot, view);
  return revisit(robot, view) ?? explore(robot);
}

function look(robot, view) {
  for (const cell of floorCells) {
    if (!robot.seen[cell] && sees(view, centers[cell])) robot.seen[cell] = 1;
  }
  // the camera cannot see the floor at the robot's feet
  const here = cellAt(robot);
  for (const offset of [0, ...NEIGHBORS]) robot.seen[here + offset] = 1;
  for (let bin = 0; bin < HEADING_BINS; bin++) {
    if (Math.cos(robot.heading - (bin * TAU) / HEADING_BINS) >= COS_HALF_FOV) robot.faced[bin] = 1;
  }
}

const wayBack = robot => wayFrom(robot, cell => cell === robot.lastSeen);

function revisit(robot, view) {
  if (robot.lastSeen < 0) return null;
  const spot = centers[robot.lastSeen];
  const gap = distance(robot, spot);
  if (gap > AWAY_M) robot.away = true;
  if (!robot.returning) return null;
  const inView = sees(view, spot);
  if (inView && robot.revises) {
    robot.struck = true;
    robot.lastSeen = -1;
    return null;
  }
  if (inView && gap <= STANDOFF_M + 0.01) {
    if (robot.away) robot.staleRevisits++;
    robot.away = false;
    robot.returning = false;
    return null;
  }
  return follow(robot, wayBack(robot));
}

const regionOf = cell => {
  const { x, y } = centers[cell];
  return Math.floor(y / REGION_M) * (ROOM_W_M / REGION_M) + Math.floor(x / REGION_M);
};

function explore(robot) {
  if (robot.faced.includes(0)) return TURN;
  const unseen = cell => !robot.seen[cell];
  let way = wayFrom(robot, cell => unseen(cell) && regionOf(cell) === robot.region);
  if (way) return follow(robot, way);
  if (robot.region >= 0 && robot.lastSeen >= 0) {
    robot.region = -1;
    robot.returning = true;
    return follow(robot, wayBack(robot));
  }
  way = wayFrom(robot, unseen);
  if (way) {
    robot.region = regionOf(way.at(-1));
    return follow(robot, way);
  }
  // every cell seen and still no chair: start the room over
  robot.seen.fill(0);
  return STOP;
}

// returns whether the robots that had come to rest start a new search
export function moveChair(cell) {
  chair = cell;
  // seeded by the cell, so that the same move always plays out the same way
  random = mulberry32(SEED + cell);
  const seesChair = robot => sees(viewFrom(robot), centers[chair]);
  const resting = robots.filter(robot => !isSearching(robot));
  if (resting.every(robot => robot.found && seesChair(robot))) return false;
  for (const robot of resting) startSearch(robot, seesChair(robot));
  return true;
}

// One search from `start` by a robot of its own, told the chair was at the cell `note`. The robots and
// the chair above are left as they were.
export function race(memory, { start, note, chair: cell }, seed) {
  const saved = { chair, random };
  chair = cell;
  random = mulberry32(seed);
  const robot = Object.assign(createRobot(memory), start, { before: start, lastSeen: note });
  startSearch(robot, false);
  while (isSearching(robot)) move(robot, navigate(robot));
  ({ chair, random } = saved);
  const { found, steps, x, y, trail } = robot;
  return { found, steps, way: [...trail, { x, y }] };
}

const isHidden = spot =>
  robots.every(robot => distance(robot, spot) > RANGE_M || openShare(viewFrom(robot), spot) < 1);

export function pickSpot() {
  for (let i = 0; i < PRESETS.length; i++) {
    const cell = PRESETS[(nextPreset + i) % PRESETS.length];
    if (cell === chair || !isHidden(centers[cell])) continue;
    nextPreset += i + 1;
    return cell;
  }
  // no preset will do: the hidden cell farthest from the chair
  return cheapestCell(cell => {
    const away = distance(centers[cell], centers[chair]);
    return isHidden(centers[cell]) ? -away - ROOM_W_M : -away;
  });
}
