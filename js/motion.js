// How the art's objects move by themselves. tools/solids-shapes.js cuts an object into parts and
// gives each the point and the axis it moves about; here are the moves. MOTION.pose(item, name,
// mesh, seconds, share) sets where an item's parts stand, how brightly each is lit, and the band
// of light that runs through it. At 0 seconds everything is at rest, as the stills have it, and
// share is how far from rest it goes.
(() => {
  'use strict';

  const MOST_JOINTS = 12;
  const TAU = 2 * Math.PI;
  const DEG = Math.PI / 180;
  // a move comes up to speed over this long
  const SPEED_UP_S = 0.8;

  const clamp = value => Math.min(1, Math.max(0, value));
  const smoothstep = (from, to, value) => {
    const t = clamp((value - from) / (to - from));
    return t * t * (3 - 2 * t);
  };
  const bump = (at, wide, value) => Math.exp(-(((value - at) / wide) ** 2));
  const wrapped = value => value - Math.floor(value);

  // the Go2's trot, in meters and radians: each foot runs back along the floor for half the cycle
  // and swings forward over it for the other, and its two links reach from the hip to the foot
  const GO2 = { link: 0.213, height: 0.268, step: 0.19, lift: 0.075, rest: 0.4, period: 0.92 };
  const GO2_LEGS = [
    { name: 'FL', behind: 0 },
    { name: 'FR', behind: 0.5 },
    { name: 'RL', behind: 0.5 },
    { name: 'RR', behind: 0 },
  ];
  function go2Leg(phase) {
    const p = wrapped(phase);
    const swing = p < 0.5 ? 0 : 2 * p - 1;
    const x = GO2.step * (p < 0.5 ? 0.5 - 2 * p : smoothstep(0, 1, swing) - 0.5);
    const z = GO2.lift * Math.sin(Math.PI * swing) - GO2.height;
    const half = Math.acos(Math.hypot(x, z) / (2 * GO2.link));
    return { thigh: Math.atan2(-x, -z) + half, calf: -2 * half };
  }
  // the legs' angles by name, a share of the cycle on from rest
  const go2Pose = (on = 0) =>
    Object.fromEntries(GO2_LEGS.map(leg => [leg.name, go2Leg(GO2.rest + leg.behind + on)]));

  // the G1's walk: how far each part leans from hanging straight down, forward being positive. A
  // leg's cycle starts as its heel lands, and an arm swings with the leg across from it
  const G1 = { rest: 0.96, period: 1.24, thigh: 0.235, shin: 0.225 };
  function g1Leg(phase) {
    const p = wrapped(phase);
    const thigh = (4 + 23 * Math.cos(TAU * p)) * DEG;
    const bend = (6 + 11 * bump(0.13, 0.07, p) + 54 * bump(0.73, 0.11, p)) * DEG;
    const heel = 14 * (bump(0, 0.06, p) + bump(1, 0.06, p)) - 34 * bump(0.61, 0.09, p);
    return { thigh, shin: thigh - bend, foot: heel * DEG };
  }
  function g1Arm(phase) {
    const swing = Math.cos(TAU * phase);
    const upper = (22 * swing - 4) * DEG;
    return { upper, fore: upper + (34 + 12 * swing) * DEG };
  }
  const g1Pose = (on = 0) => {
    const at = G1.rest + on;
    return {
      right: { ...g1Leg(at), ...g1Arm(at + 0.5) },
      left: { ...g1Leg(at + 0.5), ...g1Arm(at) },
    };
  };
  // how far under the hips the lower foot stands, which the body rises and falls to keep on the floor
  const g1Reach = pose =>
    Math.max(
      ...[pose.right, pose.left].map(
        leg => G1.thigh * Math.cos(leg.thigh) + G1.shin * Math.cos(leg.shin),
      ),
    );

  // what a move writes: each part's turn in radians, slide, size and light, and the band
  const make = () => ({
    turn: new Float32Array(MOST_JOINTS),
    slide: new Float32Array(MOST_JOINTS),
    size: new Float32Array(MOST_JOINTS),
    light: new Float32Array(MOST_JOINTS),
    band: { along: [0, 1, 0], at: -9, gain: 0 },
  });
  const now = make();
  const atRest = make();
  function clear(into) {
    into.turn.fill(0);
    into.slide.fill(0);
    into.size.fill(1);
    into.light.fill(1);
    into.band.gain = 0;
  }

  // a band of light from one end to the other, and gone while the next one waits
  function sweep(into, along, from, to, t, period, gain) {
    into.band.along = along;
    into.band.at = from + (to - from) * (wrapped(t / period) / 0.7);
    into.band.gain = gain * smoothstep(0, 0.4, t);
  }

  function trot(into, t) {
    const from = go2Pose();
    const to = go2Pose(t / GO2.period);
    GO2_LEGS.forEach(({ name }, k) => {
      into.turn[1 + 2 * k] = to[name].thigh - from[name].thigh;
      into.turn[2 + 2 * k] = to[name].calf - from[name].calf;
    });
    into.slide[0] = 0.006 * (1 - Math.cos((2 * TAU * t) / GO2.period));
  }

  // a part of the G1 turns with what carries it, and by the rest of its lean on its own
  function walk(into, t) {
    const from = g1Pose();
    const to = g1Pose(t / G1.period);
    ['right', 'left'].forEach((side, k) => {
      const lean = part => to[side][part] - from[side][part];
      into.turn[1 + 3 * k] = lean('thigh');
      into.turn[2 + 3 * k] = lean('shin') - lean('thigh');
      into.turn[3 + 3 * k] = lean('foot') - lean('shin');
      into.turn[7 + 2 * k] = lean('upper');
      into.turn[8 + 2 * k] = lean('fore') - lean('upper');
    });
    into.slide[0] = g1Reach(to) - g1Reach(from);
    // the visor is dark glass
    into.light[11] = 0.55;
  }

  // out to one side and over to the other, a rest at either end, and back
  const pan = (t, one, other) => {
    const p = wrapped(t);
    const there = one * smoothstep(0.03, 0.24, p) + (other - one) * smoothstep(0.34, 0.68, p);
    return there - other * smoothstep(0.78, 0.98, p);
  };

  const MOVES = {
    'go2-stand': trot,
    go2: trot,
    g1: walk,
    // the rotors spin, and it hovers
    drone(into, t) {
      for (let k = 1; k <= 4; k++) into.turn[k] = (k % 2 ? 1 : -1) * TAU * 1.35 * t;
      into.slide[0] = 0.018 * Math.sin((TAU * t) / 2.6);
    },
    // the pin drops onto its goal again, and the ring lights as it lands
    vlm(into, t) {
      const p = wrapped(t / 2.4);
      const hop = clamp((p - 0.35) / 0.5);
      into.slide[1] = 0.46 * hop * (1 - hop);
      into.light[0] = 1 + 1.5 * bump(0.87, 0.05, p);
    },
    // light climbs the stairs
    isaaclab(into, t) {
      sweep(into, [0.74, 0.64, -0.2], -0.7, 0.75, t, 2.6, 1.4);
    },
    // the tracker's box draws in on the car, and locks
    flowcount(into, t) {
      const p = wrapped(t / 2.8);
      const wide = smoothstep(0.3, 0.42, p) * (1 - smoothstep(0.5, 0.62, p));
      into.size[1] = 1 + 0.07 * wide;
      into.light[1] = 1 - 0.55 * wide + 1.2 * bump(0.66, 0.05, p);
    },
    // each camera looks about in its own time
    multicam(into, t) {
      into.turn[1] = pan(t / 7, 0.42, -0.42);
      into.turn[2] = pan(t / 8.6, -0.42, 0.42);
    },
    // a pulse runs along the signal
    denoise(into, t) {
      sweep(into, [0.94, 0.08, 0.32], -0.65, 0.65, t, 2.6, 1.3);
    },
    // what goes in at the top comes out below, through the code in the middle
    compression(into, t) {
      const p = 7 * wrapped(t / 3);
      const up = smoothstep(0, 0.3, t);
      for (let k = 0; k < 5; k++) into.light[k] = 1 + up * (1.5 * bump(k + 0.6, 0.5, p) - 0.25);
    },
    // the crossing's lamps, one and then the other
    railway(into, t) {
      const flash = Math.sin((TAU * t) / 1.3);
      const up = smoothstep(0, 0.25, t);
      const right = smoothstep(-0.25, 0.25, flash);
      into.light[1] = 1 + up * (0.3 + 2.9 * (1 - right) - 1);
      into.light[2] = 1 + up * (0.3 + 2.9 * right - 1);
    },
    // the plunger goes in, a drop grows at the needle's tip and falls, and the plunger comes back
    chemo(into, t) {
      const p = 5.4 * wrapped(t / 5.4);
      into.slide[1] = 0.145 * (smoothstep(0.3, 2.2, p) - smoothstep(3.7, 5.2, p));
      const falling = Math.max(0, p - 2);
      into.size[2] = smoothstep(1, 1.9, p) * (1 - smoothstep(2.5, 2.68, p));
      into.slide[2] = 1.25 * falling * falling;
    },
    // the hand closes and fans out again
    poker(into, t) {
      const closed = 0.5 - 0.5 * Math.cos((TAU * t) / 4.2);
      into.turn[1] = 0.26 * closed;
      into.turn[2] = -0.26 * closed;
    },
    chess(into, t) {
      const hop = clamp((wrapped(t / 3) - 0.3) / 0.22);
      into.slide[0] = 0.4 * hop * (1 - hop);
    },
    planet(into, t) {
      into.turn[1] = 0.5 * t;
      into.turn[2] = 1.1 * t;
    },
    desktop(into, t) {
      into.turn[0] = -2.6 * t;
    },
    // current climbs the tower, and the light on its top blinks
    pylon(into, t) {
      sweep(into, [0, 1, 0], -0.62, 0.7, t, 2.2, 1.9);
      into.light[1] = 1 + 1.8 * smoothstep(0.2, 0.7, -Math.cos((TAU * t) / 1.6)) * clamp(2 * t);
    },
    camera(into, t) {
      into.turn[1] = pan(t / 7.5, -0.72, 0.18);
    },
    // thrown up with a turn and caught; the tassel flies out, and swings until it hangs still
    cap(into, t) {
      const p = 5 * wrapped(t / 5);
      const up = clamp((p - 0.9) / 0.95);
      const landed = Math.max(0, p - 1.8);
      into.slide[0] = 0.62 * up * (1 - up) - 0.03 * bump(0.8, 0.12, p);
      into.turn[0] = TAU * smoothstep(0, 1, up);
      into.turn[1] =
        0.95 * Math.sin(Math.PI * clamp((p - 0.95) / 1.05)) ** 2 -
        (landed ? 0.55 * Math.exp(-1.9 * landed) * Math.sin(6.4 * landed) : 0);
    },
    // a leaf turns from the right to the left, bending as it goes
    book(into, t) {
      const over = smoothstep(0.24, 0.72, wrapped(t / 3.8));
      into.turn[1] = 2.32 * over;
      into.turn[2] = 1.34 * over - 0.55 * Math.sin(Math.PI * over);
    },
    // a line reads down the page
    page(into, t) {
      sweep(into, [0, -1, 0], -0.55, 0.6, t, 3.2, 1);
    },
    // a signal crosses the package, and the die lights as it takes it in
    chip(into, t) {
      sweep(into, [0.86, -0.5, 0.1], -0.7, 0.75, t, 2.4, 1.1);
      into.light[1] = 1 + 1.1 * bump(0.36, 0.09, wrapped(t / 2.4)) * smoothstep(0, 0.4, t);
    },
    // the coordinator asks each agent round it in turn, and lights with what they all saw
    swarm(into, t) {
      const p = 11 * wrapped(t / 5.5);
      const up = smoothstep(0, 0.4, t);
      const told = 1 - smoothstep(8.3, 9, p);
      for (let k = 0; k < 8; k++) {
        const asked = 1.9 * bump(k + 0.5, 0.42, p) + 0.75 * smoothstep(k + 0.5, k + 1.3, p) * told;
        into.light[2 + k] = 1 + up * (asked - 0.45);
      }
      into.light[1] =
        1 + up * (2.6 * smoothstep(8.4, 8.9, p) * (1 - smoothstep(9.8, 10.8, p)) - 0.45);
    },
  };

  const HERE = [{ on: 0, pivot: [0, 0, 0], axis: [0, 1, 0] }];

  // a part's matrix, column-major: sized and turned about its pivot and slid along its axis, then
  // carried by the part it hangs from
  function set(out, k, joint, turn, slide, size) {
    const [x, y, z] = joint.axis;
    const [px, py, pz] = joint.pivot;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const d = 1 - c;
    // prettier-ignore
    const own = [
      size * (c + x * x * d), size * (y * x * d + z * s), size * (z * x * d - y * s),
      size * (x * y * d - z * s), size * (c + y * y * d), size * (z * y * d + x * s),
      size * (x * z * d + y * s), size * (y * z * d - x * s), size * (c + z * z * d),
    ];
    const to = [px + x * slide, py + y * slide, pz + z * slide].map(
      (value, i) => value - own[i] * px - own[3 + i] * py - own[6 + i] * pz,
    );
    own.push(...to);
    const at = 16 * k;
    const by = 16 * joint.on;
    for (let column = 0; column < 4; column++) {
      for (let row = 0; row < 3; row++) {
        let value = own[3 * column + row];
        if (k) {
          value = column === 3 ? out[by + 12 + row] : 0;
          for (let i = 0; i < 3; i++) value += out[by + 4 * i + row] * own[3 * column + i];
        }
        out[at + 4 * column + row] = value;
      }
      out[at + 4 * column + 3] = column === 3 ? 1 : 0;
    }
  }

  function pose(item, name, mesh, seconds, share = 1) {
    const move = MOVES[name];
    if (!move) return;
    clear(now);
    clear(atRest);
    move(atRest, 0);
    const t = seconds < SPEED_UP_S ? seconds ** 2 / (2 * SPEED_UP_S) : seconds - SPEED_UP_S / 2;
    move(now, t);
    const from = (part, k) => atRest[part][k] + (now[part][k] - atRest[part][k]) * share;
    const joints = mesh.joints.length ? mesh.joints : HERE;
    item.joints = item.joints || new Float32Array(16 * MOST_JOINTS);
    item.lights = item.lights || new Float32Array(MOST_JOINTS);
    joints.forEach((joint, k) => {
      set(item.joints, k, joint, from('turn', k), from('slide', k), from('size', k));
      item.lights[k] = from('light', k);
    });
    item.band = item.band || new Float32Array(4);
    item.band.set(now.band.along);
    item.band[3] = now.band.at;
    item.bandGain = now.band.gain * share;
  }

  window.MOTION = { MOST_JOINTS, pose, go2Pose, g1Pose, G1 };
})();
