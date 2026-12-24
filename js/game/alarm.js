import { parts, restartAnimation } from './dialog.js';
import { tileAt } from './grid.js';
import { spottedSound, startAlertMusic, stopAlertMusic } from './sound.js';
import { game, isHunted } from './state.js';

const PHASE_S = { alert: 2.2, evasion: 16, caution: 20 };
const NEXT_PHASE = { alert: 'evasion', evasion: 'caution', caution: 'normal' };

function enterPhase(phase) {
  game.phase = phase;
  game.phaseLeft = PHASE_S[phase];
}

function hunt() {
  enterPhase('alert');
  game.lastKnown = tileAt(game.player.x, game.player.y);
}

function raiseAlarm() {
  hunt();
  game.alerts++;
  for (const guard of game.guards) {
    guard.clue = null;
    guard.search = null;
  }
  game.shake = 0.35;
  restartAnimation(parts.flash, 'on');
  spottedSound();
  startAlertMusic();
}

export function stepAlarm(dt) {
  const watchers = [...game.guards, ...game.cameras];
  if (isHunted() && watchers.some(({ seeing }) => seeing)) {
    hunt();
  } else if (!isHunted() && watchers.some(({ suspicion }) => suspicion === 1)) {
    raiseAlarm();
  } else if (game.phase !== 'normal') {
    game.phaseLeft -= dt;
    if (game.phaseLeft > 0) return;
    if (game.phase === 'evasion') stopAlertMusic();
    enterPhase(NEXT_PHASE[game.phase]);
  }
}
