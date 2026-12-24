// Scales a mesh to a largest side of 1 and moves it to the middle of the picture the site takes of it.
import { FILL, FOV_DEG, ROCK_DEG } from '../js/art/solids.js';
import { DEG } from '../js/math.js';
import { boundsOf, dot, minus, plus } from './solids-mesh.js';

// what the site shows an object in: a tile on Projects and a phone's row, where it rocks, or the menu's
// pool, where it turns all the way round
const ROCKING = {
  boxes: [
    [184, 100],
    [64, 64],
  ],
  yaws: [-1, -0.5, 0, 0.5, 1].map(share => share * ROCK_DEG),
  axes: 2,
};
const TURNING = {
  boxes: [[600, 600]],
  yaws: Array.from({ length: 24 }, (_, k) => 15 * k),
  axes: 3,
};

// how far back the lens has to stand for a w x h box to hold the points at every yaw, for its width
// and for its height, added
function distancesFor(points, pitchDeg, [w, h], yaws) {
  const reach = FILL * Math.tan((FOV_DEG / 2) * DEG);
  const cp = Math.cos(pitchDeg * DEG);
  const sp = Math.sin(pitchDeg * DEG);
  let across = 0;
  let up = 0;
  for (const yaw of yaws) {
    const cy = Math.cos(yaw * DEG);
    const sy = Math.sin(yaw * DEG);
    for (const [px, py, pz] of points) {
      const x = cy * px + sy * pz;
      const y = sp * sy * px + cp * py - sp * cy * pz;
      const z = -cp * sy * px + sp * py + cp * cy * pz;
      across = Math.max(across, z + (Math.abs(x) * h) / w / reach);
      up = Math.max(up, z + Math.abs(y) / reach);
    }
  }
  return across + up;
}

// the shift that lets the lens come closest, found axis by axis in ever smaller steps
function closestShift(points, pitchDeg, { boxes, yaws, axes }) {
  const distanceAt = shift => {
    const shifted = points.map(point => plus(point, shift));
    return boxes.reduce((sum, box) => sum + distancesFor(shifted, pitchDeg, box, yaws), 0);
  };
  let shift = [0, 0, 0];
  let least = distanceAt(shift);
  for (let step = 0.08; step > 0.0005; step /= 2) {
    let closer = true;
    while (closer) {
      closer = false;
      for (let axis = 0; axis < axes; axis++) {
        for (const by of [-step, step]) {
          const trial = shift.with(axis, shift[axis] + by);
          const distance = distanceAt(trial);
          if (distance < least - 1e-9) {
            least = distance;
            shift = trial;
            closer = true;
          }
        }
      }
    }
  }
  return shift;
}

// the points that stand out furthest in 160 directions, spread evenly
function outermost(points) {
  const COUNT = 160;
  const found = new Set();
  for (let k = 0; k < COUNT; k++) {
    const y = 1 - (2 * k + 1) / COUNT;
    const angle = k * Math.PI * (3 - Math.sqrt(5));
    const [x, z] = [Math.cos(angle), Math.sin(angle)].map(value => value * Math.sqrt(1 - y * y));
    let furthest = null;
    let most = -Infinity;
    for (const point of points) {
      const out = dot(point, [x, y, z]);
      if (out > most) [most, furthest] = [out, point];
    }
    found.add(furthest);
  }
  return [...found];
}

export function fitted(mesh, { pitchDeg, centered, allRound }) {
  // a robot that moves has to fit in all its moves
  const { low, high } = boundsOf(mesh.room ?? mesh.positions);
  const scale = 1 / Math.max(...minus(high, low));
  const scaled = point =>
    point.map((value, axis) => (value - (low[axis] + high[axis]) / 2) * scale);
  const positions = mesh.positions.map(scaled);
  const room = mesh.room && outermost(mesh.room.map(scaled));
  const shift = centered
    ? [0, 0, 0]
    : closestShift(room ?? positions, pitchDeg, allRound ? TURNING : ROCKING);
  const shifted = point => plus(point, shift);
  return {
    ...mesh,
    pitchDeg,
    positions: positions.map(shifted),
    joints: mesh.joints.map(joint => ({ ...joint, pivot: shifted(scaled(joint.pivot)) })),
    room: room?.map(shifted),
    moves: mesh.moves && {
      ...mesh.moves,
      frames: mesh.moves.frames.map(frame => ({
        ...frame,
        slide: frame.slide.map(value => value * scale),
      })),
    },
  };
}
