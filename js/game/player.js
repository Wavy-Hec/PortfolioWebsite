import { silver } from './canvas.js';
import { showToast } from './dialog.js';
import { angleBetween, distance, hitsWall } from './grid.js';
import { makeNoise } from './guards.js';
import { beep, chokeSound, knockSound } from './sound.js';
import { BODY_R, game, isHunted } from './state.js';

const WALK_SPEED = 92; // px a second
const RUN_SPEED = 152;
const BOX_SPEED = 58;
const STEP_S = 0.3; // between the running steps that make a noise
const STEP_NOISE_R = 96; // px
const KNOCK_NOISE_R = 150;
const CHOKE_R = 24;
const CHOKE_ANGLE = 2.4; // at least so far off the guard's heading, so from behind
export const KNOCK_WAIT_S = 1.1;
export const CHOKE_WAIT_S = 0.8;

function isBlocked(x, y) {
  if (hitsWall(x, y, BODY_R)) return true;
  return game.guards.some(guard => {
    const gap = distance(guard, { x, y });
    // moving away is always allowed, so a player whom a guard has walked onto can back out
    const nearer = gap < distance(guard, game.player);
    return !guard.down && gap < 2 * BODY_R && nearer;
  });
}

export function movePlayer(dt) {
  const { player, held } = game;
  const isHeld = (...names) => names.some(name => held.has(name));
  const right = isHeld('arrowright', 'd', 'right') - isHeld('arrowleft', 'a', 'left');
  const down = isHeld('arrowdown', 's', 'down') - isHeld('arrowup', 'w', 'up');
  const running = isHeld('run') && !player.boxed;
  const { x, y } = player;

  if (right || down) {
    let speed = running ? RUN_SPEED : WALK_SPEED;
    if (player.boxed) speed = BOX_SPEED;
    const length = Math.hypot(right, down);
    const nextX = x + (right / length) * speed * dt;
    if (!isBlocked(nextX, y)) player.x = nextX;
    const nextY = y + (down / length) * speed * dt;
    if (!isBlocked(player.x, nextY)) player.y = nextY;
    player.facing = Math.atan2(down, right);
    if (player.x !== x || player.y !== y) player.walk += speed * dt * 0.06;
  }
  // displaced, not just a key held: a box pushed against a wall stays hidden
  player.moving = player.x !== x || player.y !== y;

  if (running && (right || down)) player.sinceStep += dt;
  else player.sinceStep = 0;
  if (player.sinceStep >= STEP_S) {
    player.sinceStep = 0;
    makeNoise(STEP_NOISE_R);
  }
}

export function toggleBox() {
  const { player } = game;
  player.boxed = !player.boxed;
  beep(player.boxed ? 150 : 210, 0.05, 'square', 0.05);
  showToast(player.boxed ? 'In the box.' : 'Out of the box.');
}

export function knock() {
  const { player } = game;
  if (player.knockWait > 0) return;
  if (isHunted()) {
    showToast('No use: already alerted.');
    return;
  }
  player.knockWait = KNOCK_WAIT_S;
  makeNoise(KNOCK_NOISE_R);
  knockSound();
  showToast('Knocking to lure a guard.');
}

export function choke() {
  const { player, guards } = game;
  if (player.chokeWait > 0) return;
  const canChoke = guard => {
    const direction = Math.atan2(player.y - guard.y, player.x - guard.x);
    return (
      !guard.down &&
      distance(guard, player) < CHOKE_R &&
      angleBetween(direction, guard.facing) >= CHOKE_ANGLE
    );
  };
  const [guard] = guards.filter(canChoke).sort((a, b) => distance(a, player) - distance(b, player));
  if (!guard) {
    showToast('No guard to subdue.');
    return;
  }
  player.chokeWait = CHOKE_WAIT_S;
  guard.down = true;
  guard.seeing = false;
  guard.suspicion = 0;
  game.pulses.push({ x: guard.x, y: guard.y, color: silver, age: 0 });
  chokeSound();
  showToast('Guard subdued.');
}
