// The Go2 as it is walked: how it answers the steering, and how its legs keep up with the floor.
import { aboutAxis, turnParts } from '../art/joints.js';
import { GO2, go2Stride, poseGo2 } from '../art/motion.js';
import { clamp, TAU } from '../math.js';
import { keepClear, lowest } from './world.js';

const WALK = 2.3;
const RUN = 4.6;
const BACK = 1.3;
const SPEED_UP = 7;
const TURN = 2.3;
const TURN_UP = 14;
// it leans into a turn by this much at a run
const LEAN = 0.16;
// strides in a second when it stands, and how many more for each meter a second
const CADENCE = 1.5;
const QUICKENS = 0.85;
// turning on the spot takes steps of this share of a full one
const SHUFFLE = 0.4;
const BOB = 0.012;
// it looks at the floor this far ahead of it
const LOOKS_AHEAD = 3;
const UPRIGHT = [0, 1, 0];

// it starts where it looks at the first project
export const dog = { x: 0, z: -1.7, heading: 0, speed: 0, turning: 0 };

// what stands nearest to here is what it is at
export const lookedAt = () => ({
  x: dog.x + LOOKS_AHEAD * Math.sin(dog.heading),
  z: dog.z - LOOKS_AHEAD * Math.cos(dog.heading),
});

let phase = 0;
let step = 0;

const toward = (value, goal, most) => value + clamp(goal - value, -most, most);

export function move({ ahead, turn, run }, dt) {
  const most = ahead < 0 ? BACK : run ? RUN : WALK;
  dog.speed = toward(dog.speed, ahead * most, SPEED_UP * dt);
  dog.turning = toward(dog.turning, turn * TURN, TURN_UP * dt);
  dog.heading += dog.turning * dt;
  dog.x += Math.sin(dog.heading) * dog.speed * dt;
  dog.z -= Math.cos(dog.heading) * dog.speed * dt;
  keepClear(dog);
}

// The mesh of the model that Drive the Go2 uses, and the way it faces, which its legs' joints tell
export function createDog(solids) {
  const mesh = solids.get('go2-side');
  const [front, rear] = [
    [1, 3],
    [5, 7],
  ].map(pair =>
    [0, 2].map(axis => (mesh.joints[pair[0]].pivot[axis] + mesh.joints[pair[1]].pivot[axis]) / 2),
  );
  const [fx, fz] = [front[0] - rear[0], front[1] - rear[1]];
  const faces = Math.atan2(fx, -fz);
  const { pivot: thigh } = mesh.joints[1];
  const { pivot: knee } = mesh.joints[2];
  const perMeter = Math.hypot(...thigh.map((value, axis) => value - knee[axis])) / GO2.link;
  const low = lowest(mesh);
  const itsLength = [Math.sin(faces), 0, -Math.cos(faces)];

  const posed = { joints: null };
  const item = { mesh, gain: 1.3, places: [{ at: [0, 0, 0], size: [1, 1, 1], gain: 1 }] };
  return {
    item,
    pose(dt) {
      const speed = dog.speed / perMeter;
      const pace = CADENCE + QUICKENS * Math.abs(speed);
      // a foot stands for half a stride, while the floor passes under it
      const wanted = Math.max(
        Math.abs(speed) / (2 * GO2.step * pace),
        SHUFFLE * Math.min(1, Math.abs(dog.turning)),
      );
      step = toward(step, wanted, 5 * dt);
      phase += (speed < 0 ? -1 : 1) * pace * dt * (step ? 1 : 0);
      const bob = BOB * step * Math.cos(2 * TAU * phase);
      poseGo2(posed, mesh, go2Stride(phase, step), bob);

      // about its own length first, then about the upright
      const lean = (LEAN * dog.turning * dog.speed) / (TURN * RUN);
      item.joints ??= new Float32Array(posed.joints.length);
      turnParts(posed.joints, aboutAxis(itsLength, lean, 1), item.joints);
      turnParts(item.joints, aboutAxis(UPRIGHT, faces - dog.heading, 1), item.joints);
      item.lights = posed.lights;
      item.places[0].at = [dog.x, -low, dog.z];
    },
  };
}
