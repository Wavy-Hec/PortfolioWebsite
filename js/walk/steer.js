// How a visitor steers the dog: with the arrow keys or WASD, with a game controller, or with the
// pointer, which it follows over the floor while that is held down, and where it goes after a tap.
import { clamp, wrapAngle } from '../math.js';
import { dog } from './dog.js';

const KEYS = {
  ArrowUp: 'ahead',
  KeyW: 'ahead',
  ArrowDown: 'back',
  KeyS: 'back',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ShiftLeft: 'run',
  ShiftRight: 'run',
};
const TAP_MS = 250;
// it has arrived when this near, runs to what is far, and turns in full for this much of an error
const ARRIVED = 0.45;
const FAR = 7;
const FULL_TURN_RAD = 0.7;
const SHARP_RAD = 1.1;

// the numbers that browsers give a controller's buttons in their standard layout
const PAD = { open: 0, back: 1, up: 12, down: 13, left: 14, right: 15 };
const DEAD_ZONE = 0.15;
// a stick pushed this far runs
const RUNS_FROM = 0.85;

const held = new Set();
let goal = null;
// the pointer that is down: { id, since, x, y }
let pressed = null;
// where in the walk a point of the window sends the dog, or null
let goalAt = null;
let padAt = -1;
let padHeld = [];

export const letGo = () => {
  held.clear();
  goal = null;
  pressed = null;
};

// the floor moves on under a pointer that is held still, so each frame asks again
function aim() {
  if (pressed) goal = goalAt(pressed.x, pressed.y) ?? goal;
}

function toGoal() {
  const [x, z] = [goal.x - dog.x, goal.z - dog.z];
  const distance = Math.hypot(x, z);
  if (distance < ARRIVED) {
    if (!pressed) goal = null;
    return { ahead: 0, turn: 0, run: false };
  }
  const off = wrapAngle(Math.atan2(x, -z) - dog.heading);
  return {
    // it turns to face the goal before it sets off
    ahead: Math.abs(off) > SHARP_RAD ? 0 : clamp(distance / 1.2, 0.35, 1),
    turn: clamp(off / FULL_TURN_RAD, -1, 1),
    run: distance > FAR,
  };
}

const past = value => (Math.abs(value) < DEAD_ZONE ? 0 : value);

// what the controller's stick and cross say, or null while both are at rest
function fromPad(answer) {
  if (padAt < 0) return null;
  const pad = navigator.getGamepads()[padAt];
  if (!pad) return null;
  const down = pad.buttons.map(button => button.pressed);
  const isNew = name => down[PAD[name]] && !padHeld[PAD[name]];
  if (isNew('open')) answer.open();
  else if (isNew('back')) answer.back();
  padHeld = down;
  const ahead = down[PAD.up] - down[PAD.down] || -past(pad.axes[1]);
  const turn = down[PAD.right] - down[PAD.left] || past(pad.axes[0]);
  return ahead || turn ? { ahead, turn, run: ahead > RUNS_FROM } : null;
}

export function padIsUsed() {
  const pad = padAt < 0 ? null : navigator.getGamepads()[padAt];
  return Boolean(pad && (pad.axes.some(past) || pad.buttons.some(button => button.pressed)));
}

export function steering(answer) {
  aim();
  const is = name => held.has(name);
  const byKeys = {
    ahead: is('ahead') - is('back'),
    turn: is('right') - is('left'),
    run: is('run'),
  };
  const asked = byKeys.ahead || byKeys.turn ? byKeys : fromPad(answer);
  if (!asked) return goal ? toGoal() : byKeys;
  goal = null;
  // backing up, it turns the way a car's wheel would
  return asked.ahead < 0 ? { ...asked, turn: -asked.turn } : asked;
}

function listenToPad(signal, tell) {
  const take = ({ gamepad }) => {
    if (gamepad.mapping !== 'standard') return;
    padAt = gamepad.index;
    // a button that is down as it comes in was not meant for the walk
    padHeld = gamepad.buttons.map(button => button.pressed);
    tell(true);
  };
  const drop = ({ gamepad }) => {
    if (gamepad.index !== padAt) return;
    padAt = -1;
    tell(false);
  };
  addEventListener('gamepadconnected', take, { signal });
  addEventListener('gamepaddisconnected', drop, { signal });
}

function listenToKeys(signal) {
  const press = event => {
    const name = KEYS[event.code];
    if (!name || event.altKey || event.ctrlKey || event.metaKey) return;
    held.add(name);
    if (name !== 'run') event.preventDefault();
  };
  document.addEventListener('keydown', press, { signal });
  document.addEventListener('keyup', event => held.delete(KEYS[event.code]), { signal });
  addEventListener('blur', letGo, { signal });
}

function listenToPointer(screen, tap, signal) {
  const press = event => {
    if (event.button || event.target.closest('a, button')) return;
    const { pointerId: id, timeStamp: since, clientX: x, clientY: y } = event;
    pressed = { id, since, x, y };
    screen.setPointerCapture(id);
    aim();
  };
  const follow = ({ pointerId, clientX: x, clientY: y }) => {
    if (pointerId === pressed?.id) Object.assign(pressed, { x, y });
  };
  const release = ({ pointerId, timeStamp, clientX, clientY }) => {
    if (pointerId !== pressed?.id) return;
    const isTap = timeStamp - pressed.since <= TAP_MS;
    pressed = null;
    // after a tap it walks on to where it was sent
    if (isTap) tap(clientX, clientY);
    else goal = null;
  };
  screen.addEventListener('pointerdown', press, { signal });
  screen.addEventListener('pointermove', follow, { signal });
  screen.addEventListener('pointerup', release, { signal });
  screen.addEventListener('pointercancel', letGo, { signal });
}

// tap(x, y) hears of a short press, and tellPad(true) that a controller is in use, or tellPad(false)
// that it is gone
export function listen({ screen, whereTo, tap, tellPad, signal }) {
  goalAt = whereTo;
  listenToKeys(signal);
  listenToPointer(screen, tap, signal);
  listenToPad(signal, tellPad);
}
