// The art's objects, read from media/solids.bin (written by tools/make-solids.js). SOLIDS.load()
// fetches the file once and resolves to { get(name) }, each mesh centered and one unit high.
(() => {
  'use strict';

  let loading = null;

  // u32 count, then each mesh's name, u32 vertex and index counts, i16 xyz, i8 normals, u16 indices
  function read(buffer) {
    const bytes = new DataView(buffer);
    const utf8 = new TextDecoder();
    const meshes = new Map();
    const count = bytes.getUint32(0, true);
    let at = 4;
    for (let k = 0; k < count; k++) {
      const nameLength = bytes.getUint8(at);
      const name = utf8.decode(new Uint8Array(buffer, at + 1, nameLength));
      at += 1 + nameLength;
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
      meshes.set(name, { positions, normals, indices });
    }
    return { get: name => meshes.get(name) };
  }

  window.SOLIDS = {
    load() {
      loading =
        loading ||
        fetch('media/solids.bin?v=1')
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
