// The passes that draw a frame, each into a texture that a later one reads:
//   tones    how light every item is, at SAMPLES x SAMPLES samples to a cell
//   cells    what stands in each cell: an item's square, fog, the startup's light, or nothing
//   glow     the light those squares cast, at a quarter of the resolution, blurred near and wide
//   squares  the squares and the glow, on the canvas
// All that is made here is lost with the context, and made again when it returns.
import { BLUE_SIZE } from './blue-noise.js';
import { depthsOf, focusOf, projection, viewOf } from './camera.js';
import { LIGHT_FROM } from './light.js';
import { MOST_JOINTS, SAMPLES } from './shaders.js';

// for an item that names no places, and one that motion.js does not move
const HERE = [{ at: [0, 0, 0], size: [1, 1, 1], gain: 1 }];
export const UNMOVED = new Float32Array(16 * MOST_JOINTS).map((_, i) => ((i % 16) % 5 ? 0 : 1));
const EVENLY = new Float32Array(MOST_JOINTS).fill(1);
const NO_FOG = { pool: null, amount: 0, t: 0 };

function uniformsOf(gl, program) {
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(program, i).name.replace('[0]', '');
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return uniforms;
}

// the middle of a mesh's bounding box, and the radius of the sphere round it that holds the mesh
function bounds(positions) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    low[i % 3] = Math.min(low[i % 3], positions[i]);
    high[i % 3] = Math.max(high[i % 3], positions[i]);
  }
  const center = low.map((value, axis) => (value + high[axis]) / 2);
  const [x, y, z] = center;
  let radius = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const away = Math.hypot(positions[i] - x, positions[i + 1] - y, positions[i + 2] - z);
    radius = Math.max(radius, away);
  }
  return { center, radius };
}

export function createPasses(gl, linked, noise) {
  const programs = {};
  const addProgram = (name, program) =>
    (programs[name] = { program, uniforms: uniformsOf(gl, program) });
  for (const [name, program] of Object.entries(linked)) addProgram(name, program);

  const RG8 = [gl.RG8, gl.RG, gl.UNSIGNED_BYTE];
  const RGBA8 = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE];
  // where the GPU cannot draw to floats 8 bits will do: they are finer than the tiers' margin
  const floats =
    gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const toneFormat = floats ? [gl.RG16F, gl.RG, gl.HALF_FLOAT] : RG8;
  const glowFormat = floats ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : RGBA8;

  const tones = target(toneFormat, gl.NEAREST);
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  // this frame's and the last one's, which change places with every frame
  const cells = [target(RG8, gl.NEAREST), target(RG8, gl.NEAREST)];
  const glow = target(glowFormat, gl.LINEAR);
  const halfBlurred = target(glowFormat, gl.LINEAR);
  const near = target(glowFormat, gl.LINEAR);
  const wide = target(glowFormat, gl.LINEAR);
  const palette = texture(RGBA8, gl.NEAREST);
  const blue = texture([gl.R8, gl.RED, gl.UNSIGNED_BYTE], gl.NEAREST);
  store(blue, BLUE_SIZE, BLUE_SIZE, noise);

  const meshes = new WeakMap();
  let layout = null;

  function texture(format, filter) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { texture: made, format };
  }

  // a texture to draw into, whose framebuffer it leaves bound
  function target(format, filter) {
    const into = texture(format, filter);
    into.framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, into.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, into.texture, 0);
    return into;
  }

  function store(into, width, height, pixels = null) {
    const [internalFormat, format, type] = into.format;
    gl.bindTexture(gl.TEXTURE_2D, into.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, pixels);
    Object.assign(into, { width, height });
  }

  // sets up a program, the target it fills, and the textures it reads by their names in its shader
  function beginPass(name, { framebuffer, width, height }, textures = {}) {
    const { program, uniforms } = programs[name];
    gl.useProgram(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    Object.entries(textures).forEach(([sampler, source], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, source.texture);
      gl.uniform1i(uniforms[sampler], unit);
    });
    return uniforms;
  }

  // whole numbers reach the shader as floats, unless they are to stay whole
  function attribute(location, values, size, type, whole = false) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    if (whole) gl.vertexAttribIPointer(location, size, type, 0, 0);
    else gl.vertexAttribPointer(location, size, type, false, 0, 0);
    return buffer;
  }

  function upload({ positions, normals, parts, indices }) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    attribute(0, positions, 3, gl.FLOAT);
    attribute(1, normals, 3, gl.FLOAT);
    // a mesh in one piece leaves this at 0, its only part
    if (parts) attribute(2, parts, 1, gl.UNSIGNED_BYTE);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: indices.length, ...bounds(positions) };
  }

  function uploaded(mesh) {
    if (!meshes.has(mesh)) meshes.set(mesh, upload(mesh));
    return meshes.get(mesh);
  }

  function inCells({ x, y, w, h }) {
    const cellsPerPx = layout.dpr / layout.pitch;
    return [x, y, w, h].map(px => px * cellsPerPx);
  }

  function scissorTo([x, y, w, h], scale) {
    const left = Math.floor(x * scale);
    const top = Math.floor(y * scale);
    gl.scissor(left, top, Math.ceil((x + w) * scale) - left, Math.ceil((y + h) * scale) - top);
  }

  function drawItem(item, uniforms) {
    const {
      places = HERE,
      joints = UNMOVED,
      lights = EVENLY,
      band = [0, 0, 0, 0],
      bandGain = 0,
      ceiling = 1,
      tint = 0,
      lightFrom = LIGHT_FROM,
      // how near and how far the lens sees, the same for all items of one world
      world = null,
    } = item;
    const mesh = uploaded(item.mesh);
    const view = viewOf(item.view);
    // a part that moves can stand out of the mesh's own sphere
    const radius = (joints === UNMOVED ? 1 : 1.6) * mesh.radius;
    const depths = world ?? depthsOf(view, mesh.center, radius, places);
    const rect = inCells(item.rect);
    scissorTo(rect, SAMPLES);
    // an item covers those before it, whatever its depth, unless they share a world
    if (!world) gl.clear(gl.DEPTH_BUFFER_BIT);
    const lens = projection(item.view.fovDeg, depths, rect, layout.cols, layout.rows);
    gl.uniformMatrix4fv(uniforms.view, false, view);
    gl.uniformMatrix4fv(uniforms.projection, false, lens);
    gl.uniformMatrix4fv(uniforms.joints, false, joints);
    gl.uniform1fv(uniforms.lights, lights);
    gl.uniform1f(uniforms.focus, focusOf(item.view));
    gl.uniform1f(uniforms.ceiling, ceiling);
    gl.uniform1f(uniforms.tint, tint / 255);
    gl.uniform4fv(uniforms.band, band);
    gl.uniform1f(uniforms.bandGain, bandGain);
    gl.uniform3fv(uniforms.lightFrom, lightFrom);
    gl.bindVertexArray(mesh.vao);
    for (const { at, size, gain } of places) {
      gl.uniform3fv(uniforms.at, at);
      gl.uniform3fv(uniforms.size, size);
      gl.uniform1f(uniforms.gain, item.gain * gain);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    }
  }

  function drawTones(items) {
    const uniforms = beginPass('tones', tones);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.SCISSOR_TEST);
    for (const item of items) drawItem(item, uniforms);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.SCISSOR_TEST);
  }

  // a settled item takes no tier from the last frame, so its cells there are emptied
  function forgetSettled(items) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, cells[1].framebuffer);
    gl.enable(gl.SCISSOR_TEST);
    for (const item of items) {
      if (!item.settled) continue;
      scissorTo(inCells(item.rect), 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  function drawCells(fog, above) {
    const { pool, place = [0, 0, 0, 0], swap = 0, from = 0, to = 0, well = 0, field = 0 } = fog;
    const uniforms = beginPass('cells', cells[0], { tones, previous: cells[1], blue });
    gl.uniform1f(uniforms.cellPx, layout.pitch / layout.dpr);
    gl.uniform1f(uniforms.time, fog.t);
    gl.uniform1i(uniforms.above, above);
    gl.uniform1f(uniforms.fogAmount, fog.amount);
    gl.uniform3fv(uniforms.pool, pool ? [pool.x, pool.y, pool.r] : [0, 0, -1]);
    gl.uniform1f(uniforms.poolStretch, pool?.stretch ?? 1);
    gl.uniform1f(uniforms.poolWell, well);
    gl.uniform4fv(uniforms.poolPlace, place);
    gl.uniform2f(uniforms.poolTint, from / 255, to / 255);
    gl.uniform1f(uniforms.poolSwap, swap);
    gl.uniform1f(uniforms.fieldAmount, field);
    if (field) {
      gl.uniform3fv(uniforms.horizon, fog.horizon);
      gl.uniform4fv(uniforms.lamp, fog.lamp);
      gl.uniform3fv(uniforms.lampLight, fog.lampLight);
      gl.uniform4fv(uniforms.feet, fog.feet);
      gl.uniform4fv(uniforms.cleared, fog.cleared);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function drawGlow() {
    const uniforms = beginPass('glow', glow, { cells: cells[0], palette });
    gl.uniform1i(uniforms.pitch, layout.pitch);
    gl.uniform1iv(uniforms.sideOf, layout.sideOf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    blur(layout.nearBlur, near);
    blur(layout.wideBlur, wide);
  }

  // the glow into another target, across and then down
  function blur({ center, taps }, into) {
    for (const [source, to, direction] of [
      [glow, halfBlurred, [1 / glow.width, 0]],
      [halfBlurred, into, [0, 1 / glow.height]],
    ]) {
      const uniforms = beginPass('blur', to, { source });
      gl.uniform2fv(uniforms.direction, direction);
      gl.uniform1f(uniforms.center, center);
      gl.uniform2fv(uniforms.taps, taps);
      gl.uniform1i(uniforms.tapCount, taps.length / 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  function drawSquares(above) {
    const { width, height, pitch, sideOf } = layout;
    const canvas = { framebuffer: null, width, height };
    const uniforms = beginPass('squares', canvas, { cells: cells[0], near, wide, palette });
    gl.uniform1i(uniforms.pitch, pitch);
    gl.uniform1iv(uniforms.sideOf, sideOf);
    gl.uniform1i(uniforms.above, above);
    gl.uniform1f(uniforms.height, height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // the squares on the canvas, or those of items at rest, each [x, y, code, tint]
  function squares(items) {
    if (items) {
      gl.clearColor(0, 0, 0, 0);
      drawTones(items);
      // no tier from the last frame
      gl.bindFramebuffer(gl.FRAMEBUFFER, cells[1].framebuffer);
      gl.clear(gl.COLOR_BUFFER_BIT);
      drawCells(NO_FOG, 0);
    }
    const { cols, rows } = layout;
    const pixels = new Uint8Array(4 * cols * rows);
    // the last frame's cells have changed places with this frame's
    gl.bindFramebuffer(gl.FRAMEBUFFER, cells[items ? 0 : 1].framebuffer);
    gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const found = [];
    for (let i = 0; i < cols * rows; i++) {
      const code = pixels[4 * i];
      // codes 0 and 1 have no square
      if (code > 1) found.push([i % cols, Math.floor(i / cols), code, pixels[4 * i + 1]]);
    }
    return found;
  }

  // a flight's path (flight.js) in buffers of its own, which unload() frees
  function load({ way, looks, count, middle }) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffers = [
      attribute(0, way, 4, gl.FLOAT),
      attribute(1, looks, 4, gl.UNSIGNED_BYTE, true),
    ];
    gl.bindVertexArray(null);
    return { vao, buffers, count, middle };
  }

  function unload({ vao, buffers }) {
    gl.deleteVertexArray(vao);
    for (const buffer of buffers) gl.deleteBuffer(buffer);
  }

  // a frame of a flight, t of the way from 0 to 1: the fog, then the squares where they are
  function fly({ vao, count, middle }, t, { fog, above = 0 }) {
    gl.clearColor(0, 0, 0, 0);
    drawTones([]);
    drawCells(fog, above);
    const uniforms = beginPass('flight', cells[0]);
    gl.uniform2f(uniforms.grid, layout.cols, layout.rows);
    gl.uniform2fv(uniforms.middle, middle);
    gl.uniform1f(uniforms.t, t);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.bindVertexArray(null);
    drawGlow();
    drawSquares(above);
    cells.reverse();
  }

  return {
    addProgram,
    squares,
    load,
    unload,
    fly,
    setPalette({ width, height, pixels }) {
      store(palette, width, height, pixels);
    },
    // new storage is zeros, so no cell holds a tier
    resize(next) {
      const same = ['width', 'height', 'cols', 'rows'].every(key => next[key] === layout?.[key]);
      layout = next;
      if (same) return;
      const { cols, rows, glowWidth, glowHeight } = layout;
      store(tones, cols * SAMPLES, rows * SAMPLES);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, tones.width, tones.height);
      for (const into of cells) store(into, cols, rows);
      for (const into of [glow, halfBlurred, near, wide]) store(into, glowWidth, glowHeight);
    },
    draw({ items, fog, above = 0 }) {
      gl.clearColor(0, 0, 0, 0);
      drawTones(items);
      forgetSettled(items);
      drawCells(fog, above);
      drawGlow();
      drawSquares(above);
      cells.reverse();
    },
  };
}
