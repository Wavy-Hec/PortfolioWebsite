// How the art's objects move by themselves. tools/solids-shapes.js cuts them into parts, each with
// a pivot and an axis; pose() sets where an item's parts stand, and how they are lit. At 0 seconds
// everything is at rest, as the stills have it.
import { clamp, DEG, smoothstep, TAU } from '../math.js';
import { aboutAxis, ofQuaternion, placeParts } from './joints.js';

// the robots are stored this much darker than they are lit, which leaves tools/make-solids.js room
// for their second light
export const ROBOT_LIGHT = 1.7;

const wrapped = value => value - Math.floor(value);
const bump = (at, wide, value) => Math.exp(-(((value - at) / wide) ** 2));

// the gaits, in meters and seconds. A foot runs back along the floor for half the cycle and swings
// forward over it for the other half; rest is where in the cycle the robot stands still
export const GO2 = { link: 0.213, height: 0.338, step: 0.23, lift: 0.07, rest: 0.4, period: 0.92 };
const DUCK = { link: 0.1544, height: 0.277, step: 0.13, lift: 0.055, rest: 0.72, period: 0.8 };
const GO2_LEGS = { FL: 0, FR: 0.5, RL: 0.5, RR: 0 };

// how far a foot is ahead of its hip and below it, and how high in its swing, from 0 to 1
function footAt({ height, step, lift }, phase) {
  const p = wrapped(phase);
  const swing = clamp(2 * p - 1);
  const ahead = step * (p < 0.5 ? 0.5 - 2 * p : smoothstep(0, 1, swing) - 0.5);
  const raised = Math.sin(Math.PI * swing);
  return { ahead, below: height - lift * raised, raised };
}

// how far each link of a leg leans forward from straight down, for a foot there
function leansTo(link, ahead, below) {
  const half = Math.acos(Math.hypot(ahead, below) / (2 * link));
  const lean = Math.atan2(ahead, below);
  return { thigh: lean - half, shin: lean + half };
}

// the legs a share of the way through a stride, whose steps are this much of a full one
export const go2Stride = (phase, size) => {
  const gait = { ...GO2, step: GO2.step * size, lift: GO2.lift * Math.sqrt(size) };
  return Object.fromEntries(
    Object.entries(GO2_LEGS).map(([name, on]) => {
      const { ahead, below } = footAt(gait, phase + on);
      return [name, leansTo(GO2.link, ahead, below)];
    }),
  );
};
export const go2Pose = (on = 0) => go2Stride(GO2.rest + on, 1);

// standing still, the legs away from the lens a little ahead of those near it
const farLeg = leansTo(GO2.link, 0.055, 0.3);
const nearLeg = leansTo(GO2.link, -0.015, 0.3);
export const go2Stance = { FL: farLeg, FR: nearLeg, RL: farLeg, RR: nearLeg };

function duckLeg(phase) {
  const { ahead, below, raised } = footAt(DUCK, phase);
  return { ...leansTo(DUCK.link, ahead, below), foot: -0.12 * raised };
}
export const duckPose = (on = 0) => ({
  right: duckLeg(DUCK.rest + on),
  left: duckLeg(DUCK.rest + 0.5 + on),
});

const duckStance = { ...leansTo(DUCK.link, 0.01, 0.285), foot: 0 };
const LOOKS_DOWN = { neck: 16 * DEG, head: 20 * DEG };

// what a move sets for each part: its turn about its axis and slide along it, its size and light
const makeParts = count => ({
  turn: new Float32Array(count),
  slide: new Float32Array(count),
  size: new Float32Array(count).fill(1),
  light: new Float32Array(count).fill(1),
  bandGain: 0,
});

// a band of light crosses the object along a direction, and is gone before the next one starts
function sweep(parts, along, from, to, t, period, gain) {
  parts.band = [...along, from + (to - from) * (wrapped(t / period) / 0.7)];
  parts.bandGain = gain * smoothstep(0, 0.4, t);
}

// turns a leg's links from the leans they rest in toward others. Each hangs on the one before it
function bend(parts, first, from, to, share = 1) {
  let above = 0;
  Object.keys(from).forEach((link, k) => {
    const lean = share * (to[link] - from[link]);
    parts.turn[first + k] = lean - above;
    above = lean;
  });
}

const bendGo2 = (parts, from, to, share) =>
  Object.keys(GO2_LEGS).forEach((leg, k) => bend(parts, 1 + 2 * k, from[leg], to[leg], share));

// on moves the cycle along, so that at rest the leg nearer the lens is the one that stands
const trot =
  (on, from = go2Pose(on)) =>
  (parts, t) => {
    // out of a stance the legs ease into the gait
    const share = from === go2Stance ? smoothstep(0, 0.5, t) : 1;
    bendGo2(parts, from, go2Pose(on + t / GO2.period), share);
    parts.slide[0] = 0.006 * (1 - Math.cos((2 * TAU * t) / GO2.period));
    parts.light.fill(ROBOT_LIGHT);
  };

// the beak opens twice, halfway through its turn
function quack(parts, p) {
  parts.turn[3] = -20 * DEG * (bump(0.5, 0.022, p) + bump(0.58, 0.022, p));
  parts.light.fill(ROBOT_LIGHT);
  parts.light[4] = 2.4 * ROBOT_LIGHT;
}

// the body rolls over the foot that stands, and the neck bobs with each step under a level head. The
// parts are the body, neck, head, beak and eyes, then the thigh, shin and foot of either leg
function waddle(parts, t) {
  const from = duckPose();
  const to = duckPose(t / DUCK.period);
  bend(parts, 5, from.right, to.right);
  bend(parts, 8, from.left, to.left);
  const up = smoothstep(0, 0.4, t);
  const step = TAU * (DUCK.rest + t / DUCK.period);
  parts.turn[0] = 7 * DEG * up * Math.sin(step);
  parts.turn[1] = 4 * DEG * up * Math.sin(2 * step);
  parts.turn[2] = -parts.turn[1];
  quack(parts, wrapped(t / 4.8));
}

// told to walk, it looks down at its feet and up again, and stays where it is
function standAbout(parts, t) {
  const from = duckPose();
  bend(parts, 5, from.right, duckStance);
  bend(parts, 8, from.left, duckStance);
  const p = wrapped(t / 6.4);
  const down = smoothstep(0.08, 0.2, p) - smoothstep(0.38, 0.5, p);
  parts.turn[1] = LOOKS_DOWN.neck * down;
  parts.turn[2] = LOOKS_DOWN.head * down;
  quack(parts, p - 0.14);
}

// out to one side, over to the other and back, with a rest at each end
function pan(t, one, other) {
  const p = wrapped(t);
  const there = one * smoothstep(0.03, 0.24, p) + (other - one) * smoothstep(0.34, 0.68, p);
  return there - other * smoothstep(0.78, 0.98, p);
}

const BAR_LIGHT = 1.3;
// the belt stands out from the jacket
const JACKET_LIGHT = 0.72;
const BELT_LIGHT = 1.45;
// what the team in the bubble says, 0 being nothing
const WORDS_SAID = [4, 4, 0, 2, 6, 5, 0, 1, 7, 7, 3, 0];

const MOVES = {
  'go2-stand': trot(0),
  go2: trot(0.5),
  'go2-side': trot(0.5, go2Stance),
  microduck: waddle,
  'microduck-small': waddle,
  'microduck-stands': standAbout,
  // the rotors spin, and it hovers
  drone(parts, t) {
    for (let k = 1; k <= 4; k++) parts.turn[k] = (k % 2 ? 1 : -1) * TAU * 1.35 * t;
    parts.slide[0] = 0.018 * Math.sin((TAU * t) / 2.6);
  },
  // the pin drops onto its goal, and the ring lights as it lands
  vlm(parts, t) {
    const p = wrapped(t / 2.4);
    const hop = clamp((p - 0.35) / 0.5);
    parts.slide[1] = 0.46 * hop * (1 - hop);
    parts.light[0] = 1 + 1.5 * bump(0.87, 0.05, p);
  },
  // the tracker's box draws in on the car, and locks
  flowcount(parts, t) {
    const p = wrapped(t / 2.8);
    const wide = smoothstep(0.3, 0.42, p) * (1 - smoothstep(0.5, 0.62, p));
    parts.size[1] = 1 + 0.07 * wide;
    parts.light[1] = 1 - 0.55 * wide + 1.2 * bump(0.66, 0.05, p);
  },
  // each camera looks about in its own time
  multicam(parts, t) {
    parts.turn[1] = pan(t / 7, 0.42, -0.42);
    parts.turn[2] = pan(t / 8.6, -0.42, 0.42);
  },
  // light runs down through the layers
  compression(parts, t) {
    const p = 7 * wrapped(t / 3);
    const up = smoothstep(0, 0.3, t);
    for (let k = 0; k < 5; k++) parts.light[k] = 1 + up * (1.5 * bump(k + 0.6, 0.5, p) - 0.25);
  },
  // the crossing's lamps flash by turns
  railway(parts, t) {
    const flash = Math.sin((TAU * t) / 1.3);
    const up = smoothstep(0, 0.25, t);
    const right = smoothstep(-0.25, 0.25, flash);
    parts.light[1] = 1 + up * (0.3 + 2.9 * (1 - right) - 1);
    parts.light[2] = 1 + up * (0.3 + 2.9 * right - 1);
  },
  // the plunger goes in, a drop grows at the needle's tip and falls, and the plunger comes back
  chemo(parts, t) {
    const p = 5.4 * wrapped(t / 5.4);
    parts.slide[1] = 0.145 * (smoothstep(0.3, 2.2, p) - smoothstep(3.7, 5.2, p));
    const falling = Math.max(0, p - 2);
    parts.size[2] = smoothstep(1, 1.9, p) * (1 - smoothstep(2.5, 2.68, p));
    parts.slide[2] = 1.25 * falling * falling;
  },
  // the hand closes and fans out again
  poker(parts, t) {
    const closed = 0.5 - 0.5 * Math.cos((TAU * t) / 4.2);
    parts.turn[1] = 0.26 * closed;
    parts.turn[2] = -0.26 * closed;
  },
  chess(parts, t) {
    const hop = clamp((wrapped(t / 3) - 0.3) / 0.22);
    parts.slide[0] = 0.4 * hop * (1 - hop);
  },
  planet(parts, t) {
    parts.turn[1] = 0.5 * t;
    parts.turn[2] = 1.1 * t;
  },
  desktop(parts, t) {
    parts.turn[0] = -2.6 * t;
  },
  // a scanner's line runs down the bars, and then the small ones light. The bars are so narrow that
  // each fills only a part of its squares, so they are lit more than other objects
  barcode(parts, t) {
    const p = wrapped(t / 2.8);
    sweep(parts, [0, -1, 0], -0.36, 0.4, t, 2.8, 1.8);
    parts.slide[1] = 0.05 * bump(0.72, 0.06, p);
    parts.light[0] = BAR_LIGHT;
    parts.light[1] = BAR_LIGHT + 1.4 * bump(0.76, 0.11, p);
  },
  // the ball bounces up and drops through the net, which stretches, and the board lights
  hoop(parts, t) {
    const p = 2.7 * wrapped(t / 2.7);
    const s = clamp(p - 0.2, 0, 1.1);
    parts.slide[3] = 1.55 * s * s - 0.72 * s;
    parts.turn[3] = 3 * s;
    parts.size[3] = p < 1.7 ? 1 - smoothstep(1.2, 1.3, p) : smoothstep(2.1, 2.6, p);
    if (p > 1.7) parts.slide[3] = 0;
    const scored = bump(1.1, 0.13, p);
    parts.size[2] = 1 + 0.1 * scored;
    parts.light[2] = 1 + 0.9 * scored;
    parts.light[0] = 1 + 1.3 * bump(1.35, 0.2, p);
  },
  // it lets go and feels again: the cube is still there and lights up, or it is gone
  gripper(parts, t) {
    const at = 5.2 * wrapped(t / 5.2);
    const isGone = at > 2.6;
    const p = isGone ? at - 2.6 : at;
    const open = smoothstep(0.2, 0.6, p) * (1 - smoothstep(1.3, 1.7, p));
    const shut = smoothstep(1.5, 1.8, p) * (1 - smoothstep(2.3, 2.6, p));
    parts.turn[1] = 0.3 * open - (isGone ? 0.16 * shut : 0);
    parts.turn[2] = parts.turn[1];
    parts.size[3] = isGone ? 1 - smoothstep(0.75, 0.9, p) * (1 - smoothstep(2.35, 2.6, p)) : 1;
    parts.light[3] = 1.25 + (isGone ? 0 : 1.2 * bump(1.75, 0.22, p));
  },
  // one word after another, with a pause now and then
  bubble(parts, t) {
    const at = t / 0.42;
    const word = WORDS_SAID[Math.floor(at) % WORDS_SAID.length];
    // it rests with its first word half said
    const said = t ? Math.sin(Math.PI * wrapped(at)) ** 0.6 : 0.7;
    for (let k = 1; k <= 7; k++) parts.light[k] = 0.75;
    if (!word) return;
    parts.light[word] += 2 * said;
    parts.slide[word] = 0.035 * said;
  },
  // the burst goes off
  comic(parts, t) {
    const p = wrapped(t / 2.4);
    const up = smoothstep(0, 0.2, t);
    const out = 1 - Math.exp(-9 * p) * Math.cos(15 * p);
    parts.size[1] = 1 + 0.38 * up * (out - 1);
    parts.turn[1] = 0.18 * up * Math.sin(TAU * p) * (1 - p);
    parts.light[1] = 1.45 + 1.1 * up * bump(0.05, 0.08, p);
  },
  // the belt's ends swing, and now and then it is pulled tight
  dobok(parts, t) {
    const p = 4.2 * wrapped(t / 4.2);
    const up = smoothstep(0, 0.6, t);
    const flick = p > 1 ? Math.exp(-2.4 * (p - 1)) * Math.sin(7.5 * (p - 1)) : 0;
    parts.turn[2] = up * (0.05 * Math.sin((TAU * t) / 2.1) + 0.26 * flick);
    parts.turn[3] = up * (0.05 * Math.sin((TAU * t) / 2.1 + 1.4) - 0.26 * flick);
    parts.light.fill(BELT_LIGHT);
    parts.light[0] = JACKET_LIGHT;
    parts.light[1] = BELT_LIGHT + 0.9 * bump(1.04, 0.13, p);
  },
  // current climbs the tower, and the light on its top blinks
  pylon(parts, t) {
    sweep(parts, [0, 1, 0], -0.62, 0.7, t, 2.2, 1.9);
    parts.light[1] = 1 + 1.8 * smoothstep(0.2, 0.7, -Math.cos((TAU * t) / 1.6)) * clamp(2 * t);
  },
  camera(parts, t) {
    parts.turn[1] = pan(t / 7.5, -0.72, 0.18);
  },
  // thrown up with a turn and caught; the tassel flies out, and swings until it hangs still
  cap(parts, t) {
    const p = 5 * wrapped(t / 5);
    const up = clamp((p - 0.9) / 0.95);
    const landed = Math.max(0, p - 1.8);
    parts.slide[0] = 0.62 * up * (1 - up) - 0.03 * bump(0.8, 0.12, p);
    parts.turn[0] = TAU * smoothstep(0, 1, up);
    parts.turn[1] =
      0.95 * Math.sin(Math.PI * clamp((p - 0.95) / 1.05)) ** 2 -
      (landed ? 0.55 * Math.exp(-1.9 * landed) * Math.sin(6.4 * landed) : 0);
  },
  // a leaf turns from right to left, bending as it goes
  book(parts, t) {
    const over = smoothstep(0.24, 0.72, wrapped(t / 3.8));
    parts.turn[1] = 2.32 * over;
    parts.turn[2] = 1.34 * over - 0.55 * Math.sin(Math.PI * over);
  },
  // a line of light reads down the page
  page(parts, t) {
    sweep(parts, [0, -1, 0], -0.55, 0.6, t, 3.2, 1);
  },
  // a signal crosses the package, and the die lights as it takes it in
  chip(parts, t) {
    sweep(parts, [0.86, -0.5, 0.1], -0.7, 0.75, t, 2.4, 1.1);
    parts.light[1] = 1 + 1.1 * bump(0.36, 0.09, wrapped(t / 2.4)) * smoothstep(0, 0.4, t);
  },
  // the coordinator asks each agent round it in turn, then lights with what they all saw
  swarm(parts, t) {
    const p = 11 * wrapped(t / 5.5);
    const up = smoothstep(0, 0.4, t);
    const told = 1 - smoothstep(8.3, 9, p);
    for (let k = 0; k < 8; k++) {
      const asked = 1.9 * bump(k + 0.5, 0.42, p) + 0.75 * smoothstep(k + 0.5, k + 1.3, p) * told;
      parts.light[2 + k] = 1 + up * (asked - 0.45);
    }
    parts.light[1] =
      1 + up * (2.6 * smoothstep(8.4, 8.9, p) * (1 - smoothstep(9.8, 10.8, p)) - 0.45);
  },
};

// an object in one piece is its own only part
const WHOLE = [{ on: 0, pivot: [0, 0, 0], axis: [0, 1, 0] }];

function applyMove(item, joints, { turn, slide, size, light }) {
  placeParts(
    item,
    joints,
    joints.map(({ axis }, k) => aboutAxis(axis, turn[k], size[k])),
    joints.map(({ axis }, k) => axis.map(value => value * slide[k])),
  );
  item.lights = light;
}

// the hips' slide is recorded in these steps to a unit
const SLIDE_STEPS = 16384;
const NO_SLIDE = [0, 0, 0];
const NO_TURN = [1, 0, 0, 0];
const CROSS_S = 0.3;

function unit(q) {
  const size = Math.hypot(...q) || 1;
  return q.map(value => value / size);
}

// a share of the way from one turn to another, the short way round
function between(from, to, share) {
  const side = from.reduce((sum, value, i) => sum + value * to[i], 0) < 0 ? -1 : 1;
  return unit(from.map((value, i) => value * (1 - share) + side * share * to[i]));
}

// plays the moves one after another, over and over, and notes in item.move which one it is at
function play(item, { moves, joints }, t, share) {
  const { fps, frameCount, starts, numbers } = moves;
  const at = wrapped((t * fps) / frameCount) * frameCount;
  const frame = Math.floor(at) % frameCount;
  const next = (frame + 1) % frameCount;
  const toNext = at - Math.floor(at);
  const width = 3 + 4 * joints.length;
  const read = i => numbers[frame * width + i] * (1 - toNext) + numbers[next * width + i] * toNext;

  // the move that started last; one of them runs on from the last frame to the first
  const ages = starts.map(start => (frame - start + frameCount) % frameCount);
  item.move = ages.indexOf(Math.min(...ages));

  let slide = [0, 1, 2].map(axis => (share * read(axis)) / SLIDE_STEPS);
  let turns = joints.map((_, k) => {
    const turn = unit([0, 1, 2, 3].map(i => read(3 + 4 * k + i)));
    return between(NO_TURN, turn, share);
  });
  // called to another move, it goes there from the pose it was in
  const { crossing } = item;
  const over = crossing ? smoothstep(0, CROSS_S, t - crossing.t) : 1;
  if (over < 1) {
    slide = slide.map((value, axis) => crossing.slide[axis] * (1 - over) + value * over);
    turns = turns.map((turn, k) => between(crossing.turns[k], turn, over));
  } else {
    item.crossing = null;
  }
  item.shown = { slide, turns };
  // only the hips slide: they carry the rest
  const slides = joints.map((_, k) => (k ? NO_SLIDE : slide));
  placeParts(item, joints, turns.map(ofQuaternion), slides);
  item.lights = joints.map(() => ROBOT_LIGHT);
}

// a move comes up to speed over its first moments, so its own time runs behind the clock's
const SPEED_UP_S = 0.8;
export const moveTime = seconds =>
  seconds < SPEED_UP_S ? seconds ** 2 / (2 * SPEED_UP_S) : seconds - SPEED_UP_S / 2;
export const clockTime = t =>
  t < SPEED_UP_S / 2 ? Math.sqrt(2 * SPEED_UP_S * t) : t + SPEED_UP_S / 2;

// starts a robot's kth move, or for a still stands it where that move shows best. Returns the
// seconds for pose() to go on from
export function startMove(item, { moves }, k, still) {
  const t = (still ? moves.keys : moves.starts)[k] / moves.fps;
  item.crossing = still || !item.shown ? null : { ...item.shown, t };
  return clockTime(t);
}

// share is how far from rest the item goes
export function pose(item, name, mesh, seconds, share = 1) {
  const t = moveTime(seconds);
  if (mesh.moves) {
    play(item, mesh, t, share);
    return;
  }
  const move = MOVES[name];
  if (!move) return;
  const joints = mesh.joints.length ? mesh.joints : WHOLE;
  if (!item.now) {
    item.now = makeParts(joints.length);
    item.rest = makeParts(joints.length);
    move(item.rest, 0);
  }
  const { now, rest } = item;
  move(now, t);
  const mixed = key => joints.map((_, k) => rest[key][k] + (now[key][k] - rest[key][k]) * share);
  applyMove(item, joints, {
    turn: mixed('turn'),
    slide: mixed('slide'),
    size: mixed('size'),
    light: mixed('light'),
  });
  item.band = now.band;
  item.bandGain = now.bandGain * share;
}

// the Go2 on legs that lean as given, by name, its trunk raised by so much of its mesh
export function poseGo2(item, mesh, legs, raised) {
  item.now ??= makeParts(mesh.joints.length);
  bendGo2(item.now, go2Stance, legs);
  item.now.slide[0] = raised;
  item.now.light.fill(ROBOT_LIGHT);
  applyMove(item, mesh.joints, item.now);
}
