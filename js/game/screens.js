import { bestTime, saveIfBest } from './best-times.js';
import { endCall, startCall, tuneIn } from './call.js';
import { coarsePointer, hideToast, parts, restartAnimation, showToast } from './dialog.js';
import { clock, showPhase, updateHud } from './hud.js';
import { LEVELS } from './levels.js';
import { prepareScene, render } from './scene.js';
import { clearSound, gameOverSound, startAlertMusic, stopAlertMusic } from './sound.js';
import { game, isHunted, startLevel } from './state.js';

const S_RANK_S = 55; // a floor

const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
const promptTo = verb => `${coarsePointer.matches ? 'TAP' : 'PRESS ENTER'} TO ${verb}`;

function showScreen({
  kind = '',
  badge,
  caller = '',
  title,
  verdict = '',
  stats = [],
  record = '',
  message,
  hint = '',
  prompt,
  canRetry = false,
}) {
  hideToast();
  showPhase('normal', badge);
  parts.screen.className = `game-screen ${kind}`;
  restartAnimation(parts.screen, 'show');
  parts.caller.textContent = caller;
  parts.title.textContent = title;
  parts.verdict.textContent = verdict;
  parts.record.textContent = record;
  parts.hint.textContent = hint;
  parts.prompt.textContent = prompt;
  parts.retry.hidden = !canRetry;
  parts.stats.replaceChildren(
    ...stats.flat().map(text => {
      const cell = document.createElement('span');
      cell.textContent = text;
      return cell;
    }),
  );
  endCall();
  if (caller) startCall(message);
  else parts.message.textContent = message;
  parts.live.textContent = `${title}. ${record && `${record}. `}${message}`;
}

function hideScreen() {
  parts.screen.className = 'game-screen';
  parts.retry.hidden = true;
  endCall();
}

function prepareLevel() {
  startLevel();
  stopAlertMusic();
  parts.op.textContent = `${game.op + 1}/${LEVELS.length}`;
  updateHud();
  prepareScene();
  render();
}

export function startTitle() {
  Object.assign(game, { mode: 'title', op: 0, missionTime: 0, missionAlerts: 0 });
  prepareLevel();
  showScreen({
    kind: 'title',
    badge: 'NORMAL',
    caller: 'INCOMING CALL',
    title: 'BIG SHELL',
    message:
      'Raiden, this is the Colonel. The Big Shell is in enemy hands. Three areas. In each one: get the intel, reach the exit, stay out of sight.',
    prompt: coarsePointer.matches ? 'TAP TO CONTINUE' : 'PRESS ENTER',
  });
  tuneIn(parts.number);
}

export function startBriefing() {
  game.mode = 'briefing';
  prepareLevel();
  const { name, brief } = game.level;
  const best = bestTime(`op${game.op + 1}`);
  showScreen({
    kind: 'brief',
    badge: 'NORMAL',
    caller: '▸ COLONEL',
    title: `OP ${game.op + 1} · ${name}`,
    stats: best ? [['PERSONAL BEST', clock(best)]] : [],
    message: brief,
    prompt: promptTo('INFILTRATE'),
  });
}

function play(message) {
  hideScreen();
  game.held.clear();
  game.mode = 'playing';
  showToast(message, 900);
}

export function pause() {
  if (game.mode !== 'playing') return;
  game.mode = 'paused';
  stopAlertMusic();
  render();
  showScreen({
    badge: 'PAUSED',
    title: 'PAUSED',
    message: 'Codec on hold, Raiden. Your position is safe.',
    hint: coarsePointer.matches ? 'TAP EXIT TO DISCONNECT' : 'ESC AGAIN TO DISCONNECT',
    prompt: promptTo('RESUME'),
    canRetry: true,
  });
}

function resume() {
  play('Resumed.');
  updateHud();
  if (isHunted()) startAlertMusic();
}

function rankOf(seconds, alerts, floors) {
  if (alerts > 2) return 'C';
  if (alerts) return 'B';
  return seconds < floors * S_RANK_S ? 'S' : 'A';
}

function summarize(name, seconds, alerts, floors) {
  const best = bestTime(name);
  const isRecord = saveIfBest(name, seconds);
  const total = floors > 1 ? 'TOTAL ' : '';
  const stats = [
    [`${total}TIME`, clock(seconds)],
    [`${total}ALERTS`, alerts],
  ];
  if (!isRecord) stats.push(['BEST', clock(best)]);
  return {
    badge: 'CLEAR',
    verdict: rankOf(seconds, alerts, floors),
    stats,
    record: isRecord ? 'NEW RECORD' : '',
  };
}

export function showResults() {
  const { alerts, elapsed, op } = game;
  game.missionTime += elapsed;
  game.missionAlerts += alerts;
  stopAlertMusic();
  clearSound();
  const summary = summarize(`op${op + 1}`, elapsed, alerts, 1);
  if (op + 1 < LEVELS.length) {
    game.mode = 'clear';
    showScreen({
      ...summary,
      title: `OP ${op + 1} CLEAR`,
      message: alerts
        ? `Extracted, with ${plural(alerts, 'alert')} raised.`
        : 'Clean extraction. No alerts.',
      prompt: promptTo('CONTINUE'),
    });
  } else {
    game.mode = 'complete';
    showMissionResults();
  }
}

function showMissionResults() {
  const { missionAlerts, missionTime } = game;
  const outcome = missionAlerts
    ? `with ${plural(missionAlerts, 'alert')} across the mission`
    : 'and not one alert';
  showScreen({
    ...summarize('total', missionTime, missionAlerts, LEVELS.length),
    title: 'MISSION COMPLETE',
    message: `All three areas clear, ${outcome}. Good work, Raiden. Colonel out.`,
    prompt: promptTo('REPLAY'),
  });
}

export function showGameOver() {
  game.mode = 'over';
  stopAlertMusic();
  gameOverSound();
  restartAnimation(parts.flash, 'on');
  updateHud();
  showScreen({
    kind: 'fail',
    badge: 'NO SIGNAL',
    title: 'GAME OVER',
    verdict: 'SIGNAL LOST',
    stats: [
      ['OP', `${game.op + 1}/${LEVELS.length}`],
      ['TIME', clock(game.elapsed)],
    ],
    message: `Raiden? Raiden, respond! ${game.level.lost}`,
    prompt: coarsePointer.matches ? 'TAP TO RETRY' : 'PRESS ENTER / R TO RETRY',
  });
}

export function leaveScreen() {
  switch (game.mode) {
    case 'title':
    case 'over':
      startBriefing();
      break;
    case 'briefing':
      restartAnimation(parts.canvas, 'on');
      play('Go.');
      break;
    case 'paused':
      resume();
      break;
    case 'clear':
      game.op++;
      startBriefing();
      break;
    case 'complete':
      startTitle();
      break;
  }
}
