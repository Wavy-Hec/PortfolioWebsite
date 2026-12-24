// startLevel() resets this for each floor. Then player.js moves the player, guards.js the guards
// and cameras, alarm.js the phase, rules.js the rest; screens.js sets the mode and the totals.
import { centerOf, loadMap, tileOf } from './grid.js';
import { LEVELS } from './levels.js';

export const BODY_R = 9; // px, player and guards alike
export const NOISE_S = 0.6; // how long the rings of a noise and of a pulse last
export const PULSE_S = 0.45;

export const game = {
  open: false,
  mode: 'title', // or briefing, playing, paused, clear, complete, over
  op: 0,
  missionTime: 0,
  missionAlerts: 0,
  held: new Set(), // keys, touch pads, and 'run' for Shift
  shake: 0, // seconds left
};

export const isHunted = () => game.phase === 'alert' || game.phase === 'evasion';

const place = colAndRow => centerOf(tileOf(colAndRow));

function makeGuard({ from, to, offset = 0, speed, fov, range }) {
  const start = place(from);
  const end = place(to);
  return {
    x: start.x + (end.x - start.x) * offset,
    y: start.y + (end.y - start.y) * offset,
    facing: Math.atan2(end.y - start.y, end.x - start.x),
    speed,
    moving: false,
    walk: 0, // phase of the stride

    route: [tileOf(from), tileOf(to)],
    goal: 1, // the end of the route it walks to
    waitLeft: 0, // seconds of looking around there
    waitFacing: 0,
    clue: null, // { tile, left }, something to investigate for so many seconds
    search: null, // { facing, time }, looking around at a clue or on the hunt

    fov,
    range,
    calmFov: fov,
    calmRange: range,
    seeing: false,
    lastSeen: 0, // the player's tile
    suspicion: 0, // 1 raises the alarm

    down: false,
    mark: '', // ! or ?
    markedAt: 0,
  };
}

const makeCamera = ({ at, facing, arc, speed, fov, range }) => ({
  ...place(at),
  facing,
  center: facing,
  arc,
  speed,
  fov,
  range,
  seeing: false,
  suspicion: 0,
});

export function startLevel() {
  const level = LEVELS[game.op];
  loadMap(level.map);
  Object.assign(game, {
    level,
    exit: place(level.exit),
    intel: place(level.intel),
    hasIntel: false,
    boxHinted: false,
    elapsed: 0, // seconds
    life: 1,

    player: {
      ...place(level.start),
      facing: -Math.PI / 2,
      moving: false,
      walk: 0,
      boxed: false,
      sinceStep: 0, // seconds of running since the last step that made a noise
      knockWait: 0, // seconds until it can knock again
      chokeWait: 0,
    },
    guards: level.guards.map(makeGuard),
    cameras: level.cameras.map(makeCamera),

    phase: 'normal', // or alert, evasion, caution
    phaseLeft: 0, // seconds
    lastKnown: 0, // the tile the guards hunt for the player on
    alerts: 0,

    noises: [], // { x, y, radius, age }
    pulses: [], // { x, y, color, age }
    hitFlash: 0, // seconds left
    hitBeepWait: 0,
  });
}
