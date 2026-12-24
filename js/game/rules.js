import { stepAlarm } from './alarm.js';
import { paper } from './canvas.js';
import { showToast } from './dialog.js';
import { distance } from './grid.js';
import { markGuards, stepGuards } from './guards.js';
import { updateHud } from './hud.js';
import { movePlayer } from './player.js';
import { showGameOver, showResults } from './screens.js';
import { beep, pickupSound } from './sound.js';
import { game, isHunted, NOISE_S, PULSE_S } from './state.js';

const PICKUP_R = 15; // px
const EXIT_R = 16;
const GRAB_R = 14;
const HARM = 0.33; // of a life, per second
const HEAL = 0.05;

function takeIntel() {
  const { player, intel } = game;
  if (game.hasIntel || distance(player, intel) >= PICKUP_R) return;
  if (!player.boxed) {
    game.hasIntel = true;
    game.pulses.push({ ...intel, color: paper, age: 0 });
    pickupSound();
    showToast('Intel acquired. Reach the exit.');
  } else if (!game.boxHinted) {
    game.boxHinted = true;
    showToast('Leave the box to take the intel.');
  }
}

function ageRings(dt) {
  for (const ring of [...game.noises, ...game.pulses]) ring.age += dt;
  game.noises = game.noises.filter(({ age }) => age <= NOISE_S);
  game.pulses = game.pulses.filter(({ age }) => age <= PULSE_S);
}

function takeHits(dt) {
  const { player, guards } = game;
  if (!player.boxed && guards.some(guard => !guard.down && distance(guard, player) < GRAB_R)) {
    game.life = 0;
  } else if (guards.some(guard => guard.seeing)) {
    game.life = Math.max(0, game.life - HARM * dt);
    game.hitFlash = 0.18;
    game.shake = Math.max(game.shake, 0.12);
    if (game.hitBeepWait <= 0) {
      game.hitBeepWait = 0.3;
      beep(196, 0.06, 'sawtooth', 0.05);
    }
  }
}

export function update(dt) {
  const { player } = game;
  player.knockWait -= dt;
  player.chokeWait -= dt;
  game.shake -= dt;
  game.hitFlash -= dt;
  game.hitBeepWait -= dt;

  movePlayer(dt);
  takeIntel();
  if (game.hasIntel && distance(player, game.exit) < EXIT_R) {
    showResults();
    return;
  }

  ageRings(dt);
  const hunted = isHunted();
  stepGuards(dt);
  stepAlarm(dt);
  if (hunted) takeHits(dt);
  else if (game.phase === 'normal') game.life = Math.min(1, game.life + HEAL * dt);
  if (!game.life) {
    showGameOver();
    return;
  }

  game.elapsed += dt;
  markGuards();
  updateHud();
}
