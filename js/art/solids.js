// The art's objects, from the two files that tools/make-solids.js writes, and how far away a lens
// stands to fit one in a box. An object is 1 long on its largest side, shows its designed side
// to a lens at yaw 0 from its pitchDeg, and comes in parts where motion.js moves it.
import { DEG } from '../math.js';

export const FOV_DEG = 30;
export const ROCK_DEG = 20;
// the share of a box an object may fill at most
export const FILL = 0.9;

const GIVE_UP_MS = 20000;
// in place of a count of frames: the moves are those of the mesh before
const SAME = 65535;

// the file's numbers are little-endian, as they are on every machine with a browser
function read(buffer) {
  let at = 0;
  // copied, since a typed array cannot start at just any byte
  const take = (Type, count) => {
    const bytes = new Uint8Array(buffer, at, count * Type.BYTES_PER_ELEMENT);
    at += bytes.length;
    return new Type(bytes.slice().buffer);
  };

  const meshes = new Map();
  let moves = null;
  const [meshCount] = take(Uint32Array, 1);
  for (let k = 0; k < meshCount; k++) {
    const [nameLength] = take(Uint8Array, 1);
    const name = new TextDecoder().decode(take(Uint8Array, nameLength));
    const [pitchDeg] = take(Int8Array, 1);
    const [jointCount] = take(Uint8Array, 1);
    const [vertexCount, indexCount] = take(Uint32Array, 2);
    const [frameCount] = take(Uint16Array, 1);
    const [fps] = take(Uint8Array, 1);
    // the part that each part hangs on, and the point and the axis it moves about
    const joints = Array.from({ length: jointCount }, () => {
      const [on] = take(Uint8Array, 1);
      return { on, pivot: [...take(Float32Array, 3)], axis: [...take(Float32Array, 3)] };
    });
    if (frameCount && frameCount !== SAME) {
      const [moveCount] = take(Uint8Array, 1);
      // the frame that each move starts at, and the one that shows it best
      const marks = Array.from({ length: moveCount }, () => take(Uint16Array, 2));
      moves = {
        fps,
        frameCount,
        starts: marks.map(([start]) => start),
        keys: marks.map(([, key]) => key),
        // for each frame the slide of the hips, then each part's turn as a quaternion
        numbers: take(Int16Array, frameCount * (3 + 4 * jointCount)),
      };
    }
    const positions = Float32Array.from(take(Int16Array, 3 * vertexCount), v => v / 32767);
    const normals = Float32Array.from(take(Int8Array, 3 * vertexCount), v => v / 127);
    const parts = jointCount ? take(Uint8Array, vertexCount) : null;
    const indices = take(Uint16Array, indexCount);
    const own = frameCount ? moves : null;
    meshes.set(name, { positions, normals, parts, indices, joints, pitchDeg, moves: own });
  }
  if (at !== buffer.byteLength) throw new Error('a file of meshes goes on past them');
  return meshes;
}

async function fetchMeshes(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(GIVE_UP_MS) });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  // the host sends a file of this kind as it is, so it is stored compressed
  const file = response.body.pipeThrough(new DecompressionStream('gzip'));
  return read(await new Response(file).arrayBuffer());
}

// a load that fails is forgotten, so that a later call tries again
function once(load) {
  let loading = null;
  return () => {
    loading ??= load().catch(error => {
      loading = null;
      throw error;
    });
    return loading;
  };
}

// what a first visit shows, the opening's pieces and the menu's robot, in a small file of their own
export const loadFirst = once(() =>
  fetchMeshes(import.meta.resolve('../../media/solids-first.bin')),
);

// every mesh by its name
export const loadSolids = once(async () => {
  const rest = fetchMeshes(import.meta.resolve('../../media/solids.bin'));
  const files = await Promise.all([loadFirst(), rest]);
  return new Map(files.flatMap(meshes => [...meshes]));
});

// each vertex at each yaw as a lens sees it from the mesh's pitch, z toward the lens
function eachTurned({ positions, pitchDeg }, yaws, visit) {
  const cp = Math.cos(pitchDeg * DEG);
  const sp = Math.sin(pitchDeg * DEG);
  for (const yaw of yaws) {
    const cy = Math.cos(yaw * DEG);
    const sy = Math.sin(yaw * DEG);
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i];
      const y = positions[i + 1];
      const z = positions[i + 2];
      visit(
        cy * x + sy * z,
        sp * sy * x + cp * y - sp * cy * z,
        -cp * sy * x + sp * y + cp * cy * z,
      );
    }
  }
}

// how far away a lens stands for a mesh to fill at most FILL of a w x h box as it rocks, or swings
// by around degrees to either side, or where around is true turns all the way
export function lensDistance(mesh, w, h, around = false, fovDeg = FOV_DEG) {
  const yaws =
    around === true
      ? Array.from({ length: 24 }, (_, k) => 15 * k)
      : [-1, -0.5, 0, 0.5, 1].map(share => share * (around || ROCK_DEG));
  const reach = FILL * Math.tan((fovDeg / 2) * DEG);
  let farthest = 0;
  eachTurned(mesh, yaws, (x, y, z) => {
    farthest = Math.max(farthest, z + Math.max(Math.abs(y), (Math.abs(x) * h) / w) / reach);
  });
  return farthest;
}

// that distance, and how far right and down of the box's middle the picture at yaw 0 sits, in px
export function frameLens(mesh, w, h, around) {
  const distance = lensDistance(mesh, w, h, around);
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
  eachTurned(mesh, [0], (x, y, z) => {
    left = Math.min(left, x / (distance - z));
    right = Math.max(right, x / (distance - z));
    bottom = Math.min(bottom, y / (distance - z));
    top = Math.max(top, y / (distance - z));
  });
  // a slope of tan(FOV_DEG / 2) from the lens reaches the box's edge, h / 2 px from its middle
  const pxPerSlope = h / 2 / Math.tan((FOV_DEG / 2) * DEG);
  return {
    distance,
    dx: ((left + right) / 2) * pxPerSlope,
    dy: (-(bottom + top) / 2) * pxPerSlope,
  };
}
