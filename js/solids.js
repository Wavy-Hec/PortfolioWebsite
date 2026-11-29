// The art's objects, read from media/solids.bin (written by tools/make-solids.js). SOLIDS.load()
// fetches the file once and resolves to { get(name) }, each mesh with its largest side 1, its
// designed side toward an orbit lens at yaw 0 looking down from its pitchDeg, and its origin where
// its picture sits in the middle of the box distance() fits it to.
(() => {
  'use strict';

  const FOV_DEG = 30;
  const ROCK_DEG = 20;
  const DEG = Math.PI / 180;
  // the share of a box a solid may fill at most
  const FILL = 0.9;

  let loading = null;

  // u32 count, then each mesh's name, i8 pitch in degrees, u32 vertex and index counts, i16 xyz,
  // i8 normals, u16 indices
  function read(buffer) {
    const bytes = new DataView(buffer);
    const utf8 = new TextDecoder();
    const meshes = new Map();
    const count = bytes.getUint32(0, true);
    let at = 4;
    for (let k = 0; k < count; k++) {
      const nameLength = bytes.getUint8(at);
      const name = utf8.decode(new Uint8Array(buffer, at + 1, nameLength));
      const pitchDeg = bytes.getInt8(at + 1 + nameLength);
      at += 2 + nameLength;
      const vertexCount = bytes.getUint32(at, true);
      const indexCount = bytes.getUint32(at + 4, true);
      at += 8;
      const positions = new Float32Array(3 * vertexCount);
      for (let i = 0; i < positions.length; i++) {
        positions[i] = bytes.getInt16(at + 2 * i, true) / 32767;
      }
      at += 2 * positions.length;
      const normals = new Float32Array(3 * vertexCount);
      for (let i = 0; i < normals.length; i++) normals[i] = bytes.getInt8(at + i) / 127;
      at += normals.length;
      const indices = new Uint16Array(indexCount);
      for (let i = 0; i < indexCount; i++) indices[i] = bytes.getUint16(at + 2 * i, true);
      at += 2 * indexCount;
      meshes.set(name, { positions, normals, indices, pitchDeg });
    }
    return { get: name => meshes.get(name) };
  }

  // the orbit lens distance at which the solid fills at most FILL of a w x h box at each rock yaw,
  // or turn yaw: a vertex at view x, y, z (z toward the lens) needs z + max(|y|, |x| h / w) / reach
  function distance(mesh, w, h, around = false) {
    const yaws = around
      ? Array.from({ length: 24 }, (_, k) => 15 * k)
      : [-1, -0.5, 0, 0.5, 1].map(share => share * ROCK_DEG);
    const reach = FILL * Math.tan((FOV_DEG / 2) * DEG);
    const cp = Math.cos(mesh.pitchDeg * DEG);
    const sp = Math.sin(mesh.pitchDeg * DEG);
    const p = mesh.positions;
    let farthest = 0;
    for (const yaw of yaws) {
      const cy = Math.cos(yaw * DEG);
      const sy = Math.sin(yaw * DEG);
      for (let i = 0; i < p.length; i += 3) {
        const x = cy * p[i] + sy * p[i + 2];
        const y = sp * sy * p[i] + cp * p[i + 1] - sp * cy * p[i + 2];
        const z = -cp * sy * p[i] + sp * p[i + 1] + cp * cy * p[i + 2];
        farthest = Math.max(farthest, z + Math.max(Math.abs(y), (Math.abs(x) * h) / w) / reach);
      }
    }
    return farthest;
  }

  window.SOLIDS = {
    FOV_DEG,
    ROCK_DEG,
    distance,
    load() {
      loading =
        loading ||
        fetch('media/solids.bin?v=3')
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
