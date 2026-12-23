// The art's objects in media/solids.bin, written by tools/make-solids.js: SOLIDS.load() fetches it
// once and resolves to { get(name) }, each mesh its largest side 1 and its designed side toward a
// lens at yaw 0 from its pitchDeg, in parts where js/motion.js moves it. distance() and frame() fit
// that lens to a box.
(() => {
  'use strict';

  const FOV_DEG = 30;
  const ROCK_DEG = 20;
  const DEG = Math.PI / 180;
  // the share of a box a solid may fill at most
  const FILL = 0.9;
  // a response stalled this long is given up, so a later load() asks again
  const GIVE_UP_MS = 20000;

  let loading = null;

  // u32 count; then u8 name length, name, i8 pitch, u8 joints, u32 counts, then for each joint u8
  // the one it hangs on, f32 its pivot and its axis; i16 xyz, i8 normals, u8 parts if there are
  // joints, u16 indices
  const JOINT_BYTES = 25;
  // a count of frames that stands for the moves of the mesh before
  const SAME = 65535;
  function read(buffer) {
    const bytes = new DataView(buffer);
    const utf8 = new TextDecoder();
    const meshes = new Map();
    const count = bytes.getUint32(0, true);
    if (!count) throw new Error('media/solids.bin holds no meshes');
    let at = 4;
    let moves = null;
    for (let k = 0; k < count; k++) {
      const nameLength = bytes.getUint8(at);
      const name = utf8.decode(new Uint8Array(buffer, at + 1, nameLength));
      const pitchDeg = bytes.getInt8(at + 1 + nameLength);
      const jointCount = bytes.getUint8(at + 2 + nameLength);
      at += 3 + nameLength;
      const vertexCount = bytes.getUint32(at, true);
      const indexCount = bytes.getUint32(at + 4, true);
      const frameCount = bytes.getUint16(at + 8, true);
      const fps = bytes.getUint8(at + 10);
      at += 11;
      // a vertex takes 6 bytes of position, 3 of normal and 1 for its part, an index 2
      const vertexBytes = jointCount ? 10 : 9;
      if (
        at + JOINT_BYTES * jointCount + vertexBytes * vertexCount + 2 * indexCount >
        buffer.byteLength
      ) {
        throw new Error(`media/solids.bin ends inside ${name}`);
      }
      const joints = [];
      for (let j = 0; j < jointCount; j++) {
        const three = from => [0, 4, 8].map(by => bytes.getFloat32(from + by, true));
        joints.push({ on: bytes.getUint8(at), pivot: three(at + 1), axis: three(at + 13) });
        at += JOINT_BYTES;
      }
      if (frameCount && frameCount !== SAME) {
        const starts = [];
        const keys = [];
        for (let left = bytes.getUint8(at++); left > 0; left--) {
          starts.push(bytes.getUint16(at, true));
          keys.push(bytes.getUint16(at + 2, true));
          at += 4;
        }
        const numbers = new Int16Array(frameCount * (3 + 4 * jointCount));
        for (let i = 0; i < numbers.length; i++) numbers[i] = bytes.getInt16(at + 2 * i, true);
        at += 2 * numbers.length;
        moves = { fps, frameCount, starts, keys, numbers };
      }
      const positions = new Float32Array(3 * vertexCount);
      for (let i = 0; i < positions.length; i++) {
        positions[i] = bytes.getInt16(at + 2 * i, true) / 32767;
      }
      at += 2 * positions.length;
      const normals = new Float32Array(3 * vertexCount);
      for (let i = 0; i < normals.length; i++) normals[i] = bytes.getInt8(at + i) / 127;
      at += normals.length;
      const parts = jointCount ? new Uint8Array(buffer.slice(at, at + vertexCount)) : null;
      if (parts) at += vertexCount;
      const indices = new Uint16Array(indexCount);
      for (let i = 0; i < indexCount; i++) indices[i] = bytes.getUint16(at + 2 * i, true);
      at += 2 * indexCount;
      const own = frameCount ? moves : null;
      meshes.set(name, { positions, normals, indices, parts, joints, pitchDeg, moves: own });
    }
    if (at !== buffer.byteLength) {
      throw new Error(`media/solids.bin goes on ${buffer.byteLength - at} bytes past its meshes`);
    }
    return { get: name => meshes.get(name) };
  }

  // the yaws a solid is drawn at as it rocks or swings, or through a whole turn
  function yawsOf(around) {
    if (around === true) return Array.from({ length: 24 }, (_, k) => 15 * k);
    return [-1, -0.5, 0, 0.5, 1].map(share => share * (around || ROCK_DEG));
  }

  // each vertex at each yaw as the orbit lens sees it from the solid's pitch, z toward the lens
  function eachTurned(mesh, yaws, visit) {
    const cp = Math.cos(mesh.pitchDeg * DEG);
    const sp = Math.sin(mesh.pitchDeg * DEG);
    const p = mesh.positions;
    for (const yaw of yaws) {
      const cy = Math.cos(yaw * DEG);
      const sy = Math.sin(yaw * DEG);
      for (let i = 0; i < p.length; i += 3) {
        visit(
          cy * p[i] + sy * p[i + 2],
          sp * sy * p[i] + cp * p[i + 1] - sp * cy * p[i + 2],
          -cp * sy * p[i] + sp * p[i + 1] + cp * cy * p[i + 2],
        );
      }
    }
  }

  // the lens distance at which the solid fills at most FILL of a w x h box as it rocks, swings around
  // so many degrees to either side, or turns, where around is true
  function distance(mesh, w, h, around = false, fovDeg = FOV_DEG) {
    if (!(w > 0 && h > 0)) throw new RangeError(`no solid fits a ${w} x ${h} box`);
    const reach = FILL * Math.tan((fovDeg / 2) * DEG);
    let farthest = 0;
    eachTurned(mesh, yawsOf(around), (x, y, z) => {
      farthest = Math.max(farthest, z + Math.max(Math.abs(y), (Math.abs(x) * h) / w) / reach);
    });
    return farthest;
  }

  // that distance, and how far right and down of the box's middle the picture at yaw 0 sits, in px
  function frame(mesh, w, h, around = false) {
    const lens = distance(mesh, w, h, around);
    let left = Infinity;
    let right = -Infinity;
    let bottom = Infinity;
    let top = -Infinity;
    eachTurned(mesh, [0], (x, y, z) => {
      left = Math.min(left, x / (lens - z));
      right = Math.max(right, x / (lens - z));
      bottom = Math.min(bottom, y / (lens - z));
      top = Math.max(top, y / (lens - z));
    });
    // a slope of tan(FOV_DEG / 2) from the lens reaches the box's edge, h / 2 px from its middle
    const pxPerSlope = h / 2 / Math.tan((FOV_DEG / 2) * DEG);
    return {
      distance: lens,
      dx: ((left + right) / 2) * pxPerSlope,
      dy: (-(bottom + top) / 2) * pxPerSlope,
    };
  }

  window.SOLIDS = {
    FOV_DEG,
    ROCK_DEG,
    FILL,
    distance,
    frame,
    load() {
      if (loading) return loading;
      // Safari before 16 has no AbortSignal.timeout, and waits as long as the response does
      const signal = AbortSignal.timeout ? AbortSignal.timeout(GIVE_UP_MS) : null;
      loading = fetch('media/solids.bin?v=6', { signal })
        .then(response => {
          if (!response.ok) throw new Error(`media/solids.bin: ${response.status}`);
          return response.arrayBuffer();
        })
        .then(read)
        .catch(error => {
          // a later load() tries again
          loading = null;
          throw error;
        });
      return loading;
    },
  };
})();
