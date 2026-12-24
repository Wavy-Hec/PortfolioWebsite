// The G1's recorded moves, from robot-moves.py. The mesh, made in a T-pose, is put in the first frame.
// Each frame says how far the hips have gone from there, and how each part has turned since,
// relative to the part it hangs on.
import { cross, minus, plus } from './solids-mesh.js';

// the parts of the G1, as robot-sources.py numbers them
const THIGHS = [2, 5];
const FEET = [4, 7];

// a point turned by a quaternion [w, x, y, z]
function turnedBy([w, ...axis], point) {
  const t = cross(axis, point).map(value => 2 * value);
  return plus(
    point.map((value, k) => value + w * t[k]),
    cross(axis, t),
  );
}
const times = ([a, b, c, d], [e, f, g, h]) => [
  a * e - b * f - c * g - d * h,
  a * f + b * e + c * h - d * g,
  a * g - b * h + c * e + d * f,
  a * h + b * g - c * f + d * e,
];
const inverse = ([w, x, y, z]) => [w, -x, -y, -z];

export function withMoves(mesh, { fps, turn, at, lift, starts, keys }) {
  const { positions, groups, joints } = mesh;
  // the hips turn about the middle of the legs' joints
  const [right, left] = THIGHS.map(k => joints[k].pivot);
  const hips = right.map((value, axis) => (value + left[axis]) / 2);
  const pivots = joints.map(({ pivot }, k) => (k ? pivot : hips));

  // where a point of part k is in a frame, from where the joints are in it
  const carried = (frame, places, k, point) =>
    plus(places[k], turnedBy(turn[frame][k], minus(point, pivots[k])));

  // where the joints are in a frame, with the lower foot as high off the floor as in the recording
  const soles = [...groups.keys()].filter(v => FEET.includes(groups[v]));
  function placesIn(frame) {
    const places = [];
    joints.forEach(({ on }, k) => {
      places.push(k ? carried(frame, places, on, pivots[k]) : [...at[frame], 0]);
    });
    const heights = soles.map(v => carried(frame, places, groups[v], positions[v])[2]);
    const up = lift[frame] - Math.min(...heights);
    return places.map(([x, y, z]) => [x, y, z + up]);
  }

  // The room it needs is taken from every seventh vertex in every third frame. It may leave its box
  // in a jump, so frames within 8 of one don't count
  const jumps = frame => lift.slice(Math.max(0, frame - 8), frame + 9).some(up => up > 0.05);
  const room = [];
  const first = placesIn(0);
  const frames = turn.map((parts, frame) => {
    const places = placesIn(frame);
    if (frame % 3 === 0 && !jumps(frame)) {
      for (let v = frame % 7; v < groups.length; v += 7) {
        room.push(carried(frame, places, groups[v], positions[v]));
      }
    }
    const since = parts.map((q, k) => times(q, inverse(turn[0][k])));
    return {
      slide: minus(places[0], first[0]),
      turns: since.map((q, k) => (k ? times(inverse(since[joints[k].on]), q) : q)),
    };
  });
  return {
    ...mesh,
    positions: positions.map((position, v) => carried(0, first, groups[v], position)),
    joints: joints.map((joint, k) => ({ ...joint, pivot: first[k] })),
    moves: { fps, starts, keys, frames },
    room,
  };
}

// adds the points that the moves need room for, as vertices in no triangle, which the site's lens
// leaves room for as well
export function withRoom(mesh) {
  const { positions, normals, groups, room } = mesh;
  return {
    ...mesh,
    positions: [...positions, ...room],
    normals: [...normals, ...room.map(() => [0, 0, 0])],
    groups: [...groups, ...room.map(() => 0)],
  };
}
