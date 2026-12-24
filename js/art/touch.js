// Turning an object by hand. A drag on its box turns it, after a flick it spins on, and once it has
// rested it goes back to its own pose.
import { reducedMotion } from '../frames.js';
import { clamp, smoothstep } from '../math.js';
import { isPaused } from './pause.js';

const SURFACES = '.pool, .stage, .project-art:not(.demo), .lead .entry-art';
const CONTROLS = 'a, button, input';

const DEG_PER_PX_ACROSS = 0.5;
const DEG_PER_PX_UP = 0.25;
const MOST_PITCH_DEG = 20;
// a finger turns once it has gone this far, more sideways than down
const SLOP_PX = 8;

const MOST_SPIN_DEG_PER_S = 360;
// a spin slows with this time constant, and counts as at rest when this slow
const SPIN_S = 0.7;
const REST_DEG_PER_S = 25;
// a flick's speed is taken over at least this long
const FLICK_MS = 50;
const RETURN_AFTER_S = 1.2;
const RETURN_S = 0.7;

export const createTurn = () => ({ yaw: 0, pitch: 0, spin: 0, held: false, from: null, still: 0 });

export const isTurned = turn => turn.held || Boolean(turn.spin || turn.yaw || turn.pitch);

// comes to rest where it is, from where it can go back the short way round
function rest(turn) {
  turn.yaw -= 360 * Math.round(turn.yaw / 360);
  turn.spin = 0;
  turn.from = { yaw: turn.yaw, pitch: turn.pitch };
  turn.still = 0;
}

export function advanceTurn(turn, dt) {
  if (turn.held || !isTurned(turn)) return;
  if (turn.spin) {
    turn.yaw += turn.spin * dt;
    turn.spin *= Math.exp(-dt / SPIN_S);
    if (Math.abs(turn.spin) < REST_DEG_PER_S) rest(turn);
    return;
  }
  turn.still += dt;
  const left = 1 - smoothstep(RETURN_AFTER_S, RETURN_AFTER_S + RETURN_S, turn.still);
  turn.yaw = turn.from.yaw * left;
  turn.pitch = turn.from.pitch * left;
}

// the one pointer that is down on an object
let press = null;

function grab(changed) {
  const { surface, turn, id } = press;
  press.grabbed = true;
  turn.held = true;
  turn.spin = 0;
  surface.setPointerCapture(id);
  surface.classList.add('grabbed');
  changed();
}

function drag({ clientX: x, clientY: y, timeStamp: at }, changed) {
  const { turn, mouse, trail } = press;
  const last = trail.at(-1);
  turn.yaw += DEG_PER_PX_ACROSS * (x - last.x);
  if (mouse) {
    const pitch = turn.pitch + DEG_PER_PX_UP * (y - last.y);
    turn.pitch = clamp(pitch, -MOST_PITCH_DEG, MOST_PITCH_DEG);
  }
  trail.push({ x, y, at });
  changed();
}

// degrees a second as the pointer let go
function flickOf({ clientX: x, timeStamp: at }) {
  const { trail } = press;
  const from = trail.findLast(point => at - point.at >= FLICK_MS) ?? trail[0];
  const speed = (DEG_PER_PX_ACROSS * (x - from.x) * 1000) / Math.max(at - from.at, FLICK_MS);
  return clamp(speed, -MOST_SPIN_DEG_PER_S, MOST_SPIN_DEG_PER_S);
}

function release(speed, changed) {
  const { surface, turn, grabbed } = press;
  press = null;
  if (!grabbed) return;
  surface.classList.remove('grabbed');
  turn.held = false;
  rest(turn);
  const coasts = !reducedMotion.matches && !isPaused() && Math.abs(speed) >= REST_DEG_PER_S;
  if (coasts) turn.spin = speed;
  changed();
}

// turnAt() gives the turn of the object that can be taken hold of now, if there is one, and
// changed() hears of each time it has turned
export function onDrag(turnAt, changed) {
  document.addEventListener('pointerdown', event => {
    if (press || !event.isPrimary || event.button) return;
    const surface = event.target.closest(SURFACES);
    if (!surface || event.target.closest(CONTROLS)) return;
    const turn = turnAt();
    if (!turn) return;
    const { pointerId: id, clientX: x, clientY: y, timeStamp: at } = event;
    const mouse = event.pointerType === 'mouse';
    press = { id, surface, turn, mouse, grabbed: false, trail: [{ x, y, at }] };
    if (!mouse) return;
    // or the drag selects the words beside the art
    event.preventDefault();
    grab(changed);
  });

  addEventListener('pointermove', event => {
    if (event.pointerId !== press?.id) return;
    // the button came up where the page could not hear it
    if (press.mouse && !event.buttons) {
      release(0, changed);
      return;
    }
    if (!press.grabbed) {
      const [start] = press.trail;
      const across = Math.abs(event.clientX - start.x);
      const down = Math.abs(event.clientY - start.y);
      if (Math.hypot(across, down) < SLOP_PX) return;
      // the finger is scrolling the page
      if (down >= across) {
        press = null;
        return;
      }
      grab(changed);
    }
    drag(event, changed);
  });

  addEventListener('pointerup', event => {
    if (event.pointerId === press?.id) release(flickOf(event), changed);
  });
  addEventListener('pointercancel', event => {
    if (event.pointerId === press?.id) release(0, changed);
  });
}
