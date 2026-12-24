// The clip as three kicks: as recorded, with gravity for the recorded time in the air, and with the
// jumps cut as the converter cuts them.
import { FPS, FRAMES, POINTS } from './data.js';

export const CLIP_S = (FRAMES.length - 1) / FPS;
// the two jumps of the clip: the second of each take-off, and how long it is in the air
const TAKEOFFS_S = [2.07, 4.67];
const AIR_S = 0.8;
// convert.py: m/s², and the meters that the body may rise in a jump
const GRAVITY = 9.81;
const HIGHEST_JUMP_M = 0.36;
const CUT_AIR_S = Math.sqrt((8 * HIGHEST_JUMP_M) / GRAVITY);
const PELVIS_Z = 3 * POINTS.indexOf('pelvis') + 2;

// A kick's clock says which second of the recording it shows at second t. With a shorter jump it is
// ahead after landing, and then runs a little slower so that all take off together again
function kick(airS, falls) {
  const jumps = TAKEOFFS_S.flatMap(up => [
    [up, up],
    [up + airS, up + AIR_S],
  ]);
  return { airS, falls, clock: [[0, 0], ...jumps, [CLIP_S, CLIP_S]] };
}

// as recorded, with real gravity, converted
export const KICKS = [kick(AIR_S, false), kick(AIR_S, true), kick(CUT_AIR_S, true)];

export const inAir = t => TAKEOFFS_S.some(up => t > up && t < up + AIR_S);

function recordedAt(second) {
  const at = Math.min(second * FPS, FRAMES.length - 1.001);
  const i = Math.floor(at);
  const share = at - i;
  return FRAMES[i].map((value, k) => value + (FRAMES[i + 1][k] - value) * share);
}

function clockAt(keys, t) {
  const next = keys.findIndex(([at]) => at > t);
  if (next < 0) return keys.at(-1)[1];
  const [from, shown] = keys[next - 1];
  const [to, shownNext] = keys[next];
  return shown + ((t - from) / (to - from)) * (shownNext - shown);
}

// how far a throw is above the straight line from take-off to landing, as convert.py shapes a jump
function liftAt({ airS }, t, recordedZ) {
  const up = TAKEOFFS_S.find(start => t > start && t < start + airS);
  if (up === undefined) return 0;
  const s = t - up;
  const [from, to] = [up, up + AIR_S].map(second => recordedAt(second)[PELVIS_Z]);
  const arcCm = 100 * (GRAVITY / 2) * s * (airS - s);
  return from + ((to - from) * s) / airS + arcCm - recordedZ;
}

// the points of a kick's body at second t: x, y, z in centimeters
export function poseAt(kick, t) {
  const points = recordedAt(clockAt(kick.clock, t));
  const lift = kick.falls ? liftAt(kick, t, points[PELVIS_Z]) : 0;
  return lift ? points.map((value, k) => (k % 3 === 2 ? value + lift : value)) : points;
}

export const heightAt = (kick, t) => poseAt(kick, t)[PELVIS_Z];
