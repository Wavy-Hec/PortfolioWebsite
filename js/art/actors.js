// The objects on the stage. An actor is one of a scene's objects with the lens it is seen through,
// how far it is lit and shown, and how long it has been moving.
import { reducedMotion } from '../frames.js';
import { DEG, smoothstep, TAU } from '../math.js';
import { pose } from './motion.js';
import { frameLens, lensDistance, ROCK_DEG } from './solids.js';

const REST_GAIN = 0.6;
// bright squares start at a tone of 0.62, give or take the dither: an object at rest has none
const REST_CEILING = 0.56;
const LIGHTS_FROM_LEVEL = 0.3;

const TURN_DEG_PER_S = 10;
// how far an object moves to either side, and the seconds it takes there and back
const SWAYS = { rocks: [ROCK_DEG, 12], swings: [36, 26] };
// motion comes up from rest over this long, and more slowly after the startup's film
const EASE_IN_S = 0.6;
const FILM_EASE_S = 1.2;

// the light closes on the selection with this time constant, and has arrived when this near
const FOLLOW_MS = 55;
const ARRIVED = 0.03;
const SWAP_OUT_MS = 100;
const SWAP_IN_MS = 200;

// a robot that leaps goes past its box, so the lens takes in this much more around it
const LEAP_ROOM = 1.3;

let heading = 0;

// a solo object is shown only while it is chosen; the others are always shown, and light up then
const lightGoal = actor => (actor.solo || actor.chosen ? 1 : 0);
const shownGoal = actor => (!actor.solo || actor.chosen ? 1 : 0);

export const arriving = actor =>
  actor.light !== lightGoal(actor) || actor.shown !== shownGoal(actor);
export const lively = actor => actor.motion && actor.chosen;

export function arrive(actor) {
  actor.light = lightGoal(actor);
  actor.shown = shownGoal(actor);
}

export function createActor(object, k) {
  const actor = {
    ...object,
    box: null,
    fitted: '',
    easeS: EASE_IN_S,
    seconds: 0,
    // the renderer numbers its colors from 1
    item: { mesh: null, tint: k + 1 },
  };
  arrive(actor);
  return actor;
}

export function choose(actor, chosen) {
  if (chosen && !(actor.light && actor.shown)) actor.seconds = 0;
  actor.chosen = chosen;
}

export function startAfterFilm(actor) {
  actor.seconds = 0;
  if (actor.motion !== 'rocks') actor.easeS = FILM_EASE_S;
}

const roomOf = mesh => (mesh.moves ? LEAP_ROOM : 1);

export const widened = (fovDeg, times) =>
  (2 / DEG) * Math.atan(Math.tan((fovDeg / 2) * DEG) * times);

// this reads the whole mesh, so it is done again only when the size of the box changes
export function aim(actor, solids) {
  const { box, item, motion, fovDeg } = actor;
  if (!solids || !box) return;
  const fit = `${box.w} x ${box.h}`;
  if (actor.fitted === fit) return;
  actor.fitted = fit;
  const mesh = solids.get(actor.name);
  // lensDistance() takes the degrees to either side, or true for a whole turn
  const around = motion === 'turns' || SWAYS[motion]?.[0];
  const { distance, dx, dy } = actor.framed
    ? frameLens(mesh, box.w, box.h, around)
    : { distance: lensDistance(mesh, box.w, box.h, around, fovDeg), dx: 0, dy: 0 };
  actor.offset = { x: -dx, y: -dy };
  item.mesh = mesh;
  item.view = {
    yawDeg: 0,
    pitchDeg: mesh.pitchDeg,
    distance,
    fovDeg: widened(fovDeg, roomOf(mesh)),
  };
}

function yawOf({ motion, seconds, light, easeS }) {
  if (motion === 'turns') return heading;
  if (!motion) return 0;
  const [most, period] = SWAYS[motion];
  return most * smoothstep(0, easeS, seconds) * light * Math.sin((TAU * seconds) / period);
}

export function follow(actors, elapsedMs) {
  const closing = 1 - Math.exp(-elapsedMs / FOLLOW_MS);
  const leaving = actors.some(actor => actor.shown > shownGoal(actor));
  for (const actor of actors) {
    const goal = lightGoal(actor);
    actor.light += (goal - actor.light) * closing;
    if (Math.abs(goal - actor.light) < ARRIVED) actor.light = goal;
    if (actor.shown > shownGoal(actor)) {
      actor.shown = Math.max(0, actor.shown - elapsedMs / SWAP_OUT_MS);
    } else if (actor.shown < shownGoal(actor) && !leaving) {
      actor.shown = Math.min(1, actor.shown + elapsedMs / SWAP_IN_MS);
    }
  }
}

export function advance(actor, dt) {
  actor.seconds += dt;
  if (actor.motion === 'turns') {
    heading += TURN_DEG_PER_S * smoothstep(0, actor.easeS, actor.seconds) * dt;
  }
}

export function itemOf(actor, level) {
  const { box, item, light, offset } = actor;
  const size = (1 + actor.grows * light) * roomOf(item.mesh);
  item.rect = {
    x: box.x - ((size - 1) * box.w) / 2 + offset.x,
    y: box.y - ((size - 1) * box.h) / 2 + offset.y,
    w: box.w * size,
    h: box.h * size,
  };
  item.view.yawDeg = yawOf(actor);
  pose(item, actor.name, item.mesh, actor.seconds, light);
  item.gain =
    (REST_GAIN + (1 - REST_GAIN) * light) * smoothstep(LIGHTS_FROM_LEVEL, 1, level) * actor.shown;
  item.ceiling = REST_CEILING + (1 - REST_CEILING) * light;
  item.settled = level === 1 && (reducedMotion.matches || !(lively(actor) || arriving(actor)));
  return item;
}
