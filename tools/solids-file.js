// The format of media/solids.bin and media/solids-first.bin, which js/art/solids.js reads: the
// number of meshes, then the bytes of each, all of it in gzip. All numbers are little-endian.

const SIZES = { UInt8: 1, Int8: 1, UInt16LE: 2, Int16LE: 2, UInt32LE: 4, FloatLE: 4 };
// a mesh with the same moves as the one before it has this for its number of frames
const SAME = 65535;

// a number, or any lists of them, stored as whole steps of 1 / steps if steps is given
function pack(type, values, steps) {
  const numbers = [values].flat(Infinity);
  const bytes = Buffer.alloc(SIZES[type] * numbers.length);
  numbers.forEach((number, k) => {
    bytes[`write${type}`](steps ? Math.round(number * steps) : number, SIZES[type] * k);
  });
  return bytes;
}

export const joined = meshes => Buffer.concat([pack('UInt32LE', meshes.length), ...meshes]);

const encodedMoves = ({ starts, keys, frames }) => [
  pack('UInt8', starts.length),
  ...starts.map((start, k) => pack('UInt16LE', [start, keys[k]])),
  ...frames.flatMap(({ slide, turns }) => [
    pack('Int16LE', slide, 16384),
    pack('Int16LE', turns, 32000),
  ]),
];

export function encoded(name, mesh, sameMoves) {
  const { positions, normals, triangles, groups, joints, pitchDeg, moves } = mesh;
  return Buffer.concat([
    pack('UInt8', Buffer.byteLength(name)),
    Buffer.from(name),
    pack('Int8', pitchDeg),
    pack('UInt8', joints.length),
    pack('UInt32LE', [positions.length, 3 * triangles.length]),
    pack('UInt16LE', sameMoves ? SAME : (moves?.frames.length ?? 0)),
    pack('UInt8', moves?.fps ?? 0),
    ...joints.flatMap(({ on, pivot, axis }) => [pack('UInt8', on), pack('FloatLE', [pivot, axis])]),
    ...(moves && !sameMoves ? encodedMoves(moves) : []),
    pack('Int16LE', positions, 32767),
    pack('Int8', normals, 127),
    pack('UInt8', joints.length ? groups : []),
    pack('UInt16LE', triangles),
  ]);
}

// the bytes of each mesh in a file, by name
export function split(file) {
  const meshes = {};
  let at = 4;
  while (at < file.length) {
    const start = at;
    const nameEnds = at + 1 + file.readUInt8(at);
    const name = file.toString('utf8', at + 1, nameEnds);
    const joints = file.readUInt8(nameEnds + 1);
    const vertices = file.readUInt32LE(nameEnds + 2);
    const corners = file.readUInt32LE(nameEnds + 6);
    const frames = file.readUInt16LE(nameEnds + 10);
    at = nameEnds + 13 + 25 * joints;
    if (frames && frames !== SAME) at += 1 + 4 * file.readUInt8(at) + 2 * frames * (3 + 4 * joints);
    at += (joints ? 10 : 9) * vertices + 2 * corners;
    meshes[name] = file.subarray(start, at);
  }
  return meshes;
}
