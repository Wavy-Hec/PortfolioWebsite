// How the Go2 in the sketch walks: a trot whose strides follow its speed, and inverse kinematics for
// the legs. An illustration, not the trained policy's own gait. In meters and seconds, from the
// middle of the trunk, x to the rear and y down.
import { clamp, smoothstep } from '../../math.js';
import { CALF, HIP_DROP, HIP_X, STAND_X, STAND_Y, THIGH } from './go2.js';

const MAX_SPEED_MPS = 1.5;
const MAX_ACCEL_MPS2 = 2;
const DUTY = 0.56; // the share of a stride that a foot spends on the ground
const MAX_STANCE_M = 0.26; // a longer one splays the legs, so near the top the cadence rises
// a robot that stands steps no more once its feet are this near to where they belong
const HOME_SLACK_M = 0.002;

const stridesPerSecond = speed => Math.max(1.5 + 0.5 * speed, (speed * DUTY) / MAX_STANCE_M);
const stanceTravel = speed => (speed * DUTY) / stridesPerSecond(speed);
const swingTravel = speed => (speed * (1 - DUTY)) / stridesPerSecond(speed);
const swingHeight = speed => 0.03 + 0.02 * speed;

// travel is how far it has walked, phase how far it is through a stride, from 0 to 1
export const robot = { speed: 0, travel: 0, phase: 0, trunkY: 0 };

// offset is a leg's place in the stride. Its foot is at x from the hip and lift above the ground:
// either planted, at spot + travel, or in a swing that began at x = from and is s of the way through
const makeLeg = (name, hipX, near, offset) => {
  return { name, hipX, near, offset, x: STAND_X, lift: 0, spot: STAND_X, swing: null };
};
// seen from the left, so the left legs are the near ones
export const legs = [
  makeLeg('FL', -HIP_X, true, 0),
  makeLeg('RL', HIP_X, true, 0.5),
  makeLeg('FR', -HIP_X, false, 0.5),
  makeLeg('RR', HIP_X, false, 0),
];

function placeFoot(leg) {
  if (!leg.swing) {
    leg.x = leg.spot + robot.travel;
    leg.lift = 0;
    return;
  }
  // it leaves the ground and lands at the ground's own speed
  const { from, s } = leg.swing;
  const to = STAND_X - stanceTravel(robot.speed) / 2;
  const carry = swingTravel(robot.speed) * s * (1 - s) * (1 - 2 * s);
  leg.x = from + (to - from) * smoothstep(0, 1, s) + carry;
  leg.lift = swingHeight(robot.speed) * Math.sin(Math.PI * s) ** 2;
}

// one frame of walking, with the speed on its way to goal
export function walk(goal, dt) {
  robot.speed += clamp(goal - robot.speed, -MAX_ACCEL_MPS2 * dt, MAX_ACCEL_MPS2 * dt);
  const { speed } = robot;
  const rate = stridesPerSecond(speed);
  const advance = rate * dt;
  robot.travel += speed * dt;
  robot.phase = (robot.phase + advance) % 1;
  robot.trunkY = -0.004 * (speed / MAX_SPEED_MPS) * Math.cos(4 * Math.PI * robot.phase);

  for (const leg of legs) {
    if (leg.swing) {
      leg.swing.s += advance / (1 - DUTY);
      if (leg.swing.s >= 1) {
        // it landed part of a frame ago and has moved with the ground since
        const since = ((leg.swing.s - 1) * (1 - DUTY)) / rate;
        leg.spot = STAND_X - stanceTravel(speed) / 2 - robot.travel + speed * since;
        leg.swing = null;
      }
    }
    const p = (robot.phase + leg.offset) % 1;
    const planted = leg.spot + robot.travel;
    const moves = speed > 0 || Math.abs(planted - STAND_X) > HOME_SLACK_M;
    if (!leg.swing && p >= DUTY && moves) {
      // lifting on time, it left the ground part of a frame ago
      const late = p - advance < DUTY ? p - DUTY : 0;
      leg.swing = { from: planted - (speed * late) / rate, s: late / (1 - DUTY) };
    }
    placeFoot(leg);
  }
}

// a stride at this speed, held at its phase. walk() can go on from it
export function holdStride(speed) {
  robot.speed = speed;
  const reach = stanceTravel(speed) / 2;
  for (const leg of legs) {
    const p = (robot.phase + leg.offset) % 1;
    if (p < DUTY || speed === 0) {
      leg.swing = null;
      leg.spot = STAND_X + reach * ((2 * p) / DUTY - 1) - robot.travel;
    } else {
      leg.swing = { from: STAND_X + reach, s: (p - DUTY) / (1 - DUTY) };
    }
    placeFoot(leg);
  }
}

export const standsStill = () =>
  robot.speed === 0 && legs.every(leg => !leg.swing && Math.abs(leg.x - STAND_X) <= HOME_SLACK_M);

// two-link inverse kinematics, the knee to the rear: a leg's joints and foot, and how far forward
// of straight down its links lean
export function jointsOf({ hipX, x, lift }) {
  const y = STAND_Y - lift - robot.trunkY;
  const reach = Math.hypot(x, y);
  const bend = Math.acos((THIGH ** 2 + reach ** 2 - CALF ** 2) / (2 * THIGH * reach));
  const thigh = Math.atan2(x, y) + bend;
  const kneeX = THIGH * Math.sin(thigh);
  const kneeY = THIGH * Math.cos(thigh);
  const topY = robot.trunkY + HIP_DROP;
  return {
    hip: [hipX, robot.trunkY],
    top: [hipX, topY],
    knee: [hipX + kneeX, topY + kneeY],
    foot: [hipX + x, topY + y],
    lean: { thigh: -thigh, shin: -Math.atan2(x - kneeX, y - kneeY) },
  };
}
