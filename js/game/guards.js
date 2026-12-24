import { clamp } from '../math.js';
import {
  angleBetween,
  centerOf,
  distance,
  firstStepToward,
  hasLineOfSight,
  tileAt,
} from './grid.js';
import { BODY_R, game, isHunted } from './state.js';

const INVESTIGATE_S = 4;
const WAIT_S = 1.05; // at the ends of a patrol
const SIGHT_FACTORS = {
  normal: [1, 1],
  caution: [1.25, 1.12],
  evasion: [1.3, 1.2],
  alert: [1.3, 1.2],
};

function investigate(guard, tile) {
  guard.clue = { tile, left: INVESTIGATE_S };
  guard.search = null;
}

export function makeNoise(radius) {
  const { x, y } = game.player;
  game.noises.push({ x, y, radius, age: 0 });
  if (isHunted()) return;
  for (const guard of game.guards) {
    const hears = !guard.down && distance(guard, game.player) <= radius;
    if (hears && !guard.clue) investigate(guard, tileAt(x, y));
  }
}

function walkTo(guard, tile, speed, dt) {
  const here = tileAt(guard.x, guard.y);
  const next = centerOf(firstStepToward(here, tile));
  const left = distance(guard, next);
  if (here === tile && left < 2) return true;

  const step = speed * dt;
  const arrives = left <= step;
  const x = arrives ? next.x : guard.x + ((next.x - guard.x) / left) * step;
  const y = arrives ? next.y : guard.y + ((next.y - guard.y) / left) * step;
  guard.facing = Math.atan2(next.y - guard.y, next.x - guard.x);
  // a boxed player cannot be grabbed, so a guard on the search stops beside the box
  const searching = isHunted() || guard.clue;
  const stopsAtBox = searching && game.player.boxed;
  if (stopsAtBox && distance({ x, y }, game.player) < 2 * BODY_R + 2) return true;
  guard.x = x;
  guard.y = y;
  return here === tile && arrives;
}

function searchAt(guard, tile, speed, dt) {
  const arrived = walkTo(guard, tile, speed, dt);
  if (!arrived) {
    guard.search = null;
    return;
  }
  guard.search ??= { facing: guard.facing, time: 0 };
  guard.search.time += dt;
  guard.facing = guard.search.facing + Math.sin(guard.search.time * 2.4) * 1.1;
}

function patrol(guard, dt) {
  if (guard.waitLeft > 0) {
    guard.waitLeft -= dt;
    guard.facing = guard.waitFacing + Math.sin((WAIT_S - guard.waitLeft) * 4.2) * 0.7;
    if (guard.waitLeft <= 0) guard.goal = 1 - guard.goal;
    return;
  }
  const goal = guard.route[guard.goal];
  const arrived = walkTo(guard, goal, guard.speed, dt);
  if (!arrived) return;
  Object.assign(guard, centerOf(goal));
  guard.waitLeft = WAIT_S;
  guard.waitFacing = guard.facing;
}

function moveGuard(guard, dt) {
  const { x, y, clue, speed } = guard;
  if (isHunted()) {
    searchAt(guard, game.lastKnown, speed * 1.35, dt);
  } else if (clue) {
    clue.left -= dt;
    searchAt(guard, clue.tile, speed * 1.1, dt);
    if (clue.left <= 0) {
      guard.clue = null;
      guard.search = null;
      guard.waitLeft = 0;
    }
  } else {
    patrol(guard, dt);
  }
  guard.moving = guard.x !== x || guard.y !== y;
  if (guard.moving) guard.walk += dt * 9;
}

function canSee({ x, y, facing, fov, range }) {
  const { player } = game;
  if (player.boxed && !player.moving) return false;
  const direction = Math.atan2(player.y - y, player.x - x);
  return (
    distance({ x, y }, player) <= range &&
    angleBetween(direction, facing) <= fov / 2 &&
    hasLineOfSight({ x, y }, player)
  );
}

function look(watcher, dt) {
  watcher.seeing = canSee(watcher);
  const closeness = 1 - distance(watcher, game.player) / watcher.range;
  const change = watcher.seeing ? 1.4 + closeness * 2.6 : -1.4;
  watcher.suspicion = clamp(watcher.suspicion + change * dt);
}

export function stepGuards(dt) {
  const guards = game.guards.filter(guard => !guard.down);
  const [wider, farther] = SIGHT_FACTORS[game.phase];
  for (const guard of guards) {
    guard.fov = guard.calmFov * wider;
    guard.range = guard.calmRange * farther;
    moveGuard(guard, dt);
    const saw = guard.seeing;
    look(guard, dt);
    if (guard.seeing) guard.lastSeen = tileAt(game.player.x, game.player.y);
    else if (saw && !isHunted() && !guard.clue) investigate(guard, guard.lastSeen);
  }
  for (const camera of game.cameras) {
    camera.facing = camera.center + Math.sin(game.elapsed * camera.speed) * camera.arc;
    look(camera, dt);
  }
}

export function markGuards() {
  for (const guard of game.guards) {
    let mark = '';
    if (isHunted()) mark = '!';
    else if (guard.clue && !guard.seeing) mark = '?';
    if (mark === guard.mark) continue;
    guard.mark = mark;
    guard.markedAt = game.elapsed;
  }
}
