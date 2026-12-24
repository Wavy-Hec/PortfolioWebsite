// The art's renderer: 3D meshes under one light, drawn as squares on a grid of whole device pixels,
// with fog and a soft glow (WebGL2). This file keeps the canvas and its context; passes.js draws.
import { blueNoise } from './blue-noise.js';
import { FIELD, paletteOf } from './palette.js';
import { createPasses } from './passes.js';
import { FLIGHT, GLOW_TEXEL_PX, SHADERS } from './shaders.js';

export { MOST_JOINTS } from './shaders.js';

// device px at each pixel ratio: a cell's pitch, then the side of a dim, a mid and a bright square.
// The pitch is 4 CSS px, or 3 on a page under 720 px wide, which needs its own row only at ratio 2.
// Fine is for small pictures: smaller squares, nearer one size, so that a shape shows whole
const RATIOS = [
  { dpr: 1, wide: [5, 2, 3, 4], fine: [3, 2, 2, 2] },
  { dpr: 1.25, wide: [5, 2, 3, 4], fine: [4, 3, 3, 3] },
  { dpr: 1.5, wide: [6, 2, 4, 5], fine: [4, 3, 3, 3] },
  { dpr: 2, wide: [8, 3, 5, 7], narrow: [6, 3, 4, 5], fine: [5, 3, 4, 4] },
  { dpr: 2.625, wide: [8, 3, 5, 7], fine: [7, 4, 5, 6] },
  { dpr: 3, wide: [9, 3, 6, 8], fine: [8, 4, 6, 7] },
];
const NARROW_PX = 720;

// sigma of the near and the wide glow in CSS px, and how far either reaches
const GLOW_PX = [6, 40];
const NARROW_GLOW_PX = [5, 30];
const GLOW_REACH_CELLS = 26;

const LINK_POLL_MS = 8;

let noise = null;

// from the row of the nearest pixel ratio, the higher of two that are as near
export function squareSizes(dpr, cssWidth, fine = false) {
  const off = row => Math.abs(row.dpr - dpr);
  const row = RATIOS.reduce((best, next) => (off(next) <= off(best) ? next : best));
  const sizes = cssWidth < NARROW_PX && row.narrow ? row.narrow : row.wide;
  const [pitch, dim, mid, bright] = fine ? row.fine : sizes;
  return { pitch, dim, mid, bright };
}

// half a gaussian of sigma texels, cut at reach: its center's weight, then the offset and the
// weight of each tap, which reads two texels at once by linear filtering
function gaussian(sigma, reach) {
  const radius = Math.min(Math.ceil(3 * sigma), Math.floor(reach));
  const weight = k => (k > radius ? 0 : Math.exp(-(k * k) / (2 * sigma * sigma)));
  let total = weight(0);
  for (let k = 1; k <= radius; k++) total += 2 * weight(k);
  const taps = [];
  for (let k = 1; k <= radius; k += 2) {
    const pair = weight(k) + weight(k + 1);
    taps.push((k * weight(k) + (k + 1) * weight(k + 1)) / pair, pair / total);
  }
  return { center: weight(0) / total, taps };
}

// the sizes a frame is drawn at, for a box in CSS px on a page so far across
function layoutOf(box, dpr, across, fine) {
  const { pitch, dim, mid, bright } = squareSizes(dpr, across, fine);
  const width = Math.max(1, Math.round(box.width * dpr));
  const height = Math.max(1, Math.round(box.height * dpr));
  const reach = (GLOW_REACH_CELLS * pitch) / GLOW_TEXEL_PX;
  const [nearBlur, wideBlur] = (across < NARROW_PX ? NARROW_GLOW_PX : GLOW_PX).map(sigma =>
    gaussian((sigma * dpr) / GLOW_TEXEL_PX, reach),
  );
  return {
    dpr,
    pitch,
    width,
    height,
    cols: Math.ceil(width / pitch),
    rows: Math.ceil(height / pitch),
    glowWidth: Math.ceil(width / GLOW_TEXEL_PX),
    glowHeight: Math.ceil(height / GLOW_TEXEL_PX),
    nearBlur,
    wideBlur,
    // the side of the square for each code a cell can have (shaders.js)
    sideOf: [0, 0, dim, mid, bright, dim, dim, dim, dim, mid],
  };
}

function compile(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

// null where there is no usable GPU
export function createLattice(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
    premultipliedAlpha: false,
  });
  if (!gl) return null;
  noise ??= blueNoise();

  const lostListeners = [];
  const restoredListeners = [];
  let layout = null;
  let palette = paletteOf([]);
  let lastScene = null;
  let linking = 0;
  // the program for squares in flight: { program, linked, added }
  let flightProgram = null;
  // null until the programs have linked, and again while the context is lost
  let passes = null;

  // tells without waiting whether programs have linked: an extension says so, or a fence, as asking
  // for a link any sooner stops the page
  function watch(programs) {
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    return () =>
      parallel
        ? programs.every(program => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR))
        : gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;
  }

  // links the programs, draws the scene that waits for them, and resolves to whether they work
  function start() {
    const programs = {};
    for (const [name, sources] of Object.entries(SHADERS)) programs[name] = compile(gl, ...sources);
    const linked = watch(Object.values(programs));

    return new Promise(resolve => {
      linking = setInterval(() => {
        if (!linked()) return;
        clearInterval(linking);
        const ok = Object.values(programs).every(program =>
          gl.getProgramParameter(program, gl.LINK_STATUS),
        );
        if (ok) {
          passes = createPasses(gl, programs, noise);
          passes.setPalette(palette);
          passes.resize(layout);
          if (lastScene) passes.draw(lastScene);
        }
        resolve(ok);
      }, LINK_POLL_MS);
    });
  }

  function prepareFlights() {
    if (!passes) return;
    const program = compile(gl, ...FLIGHT);
    flightProgram = { program, linked: watch([program]), added: false };
  }

  // whether squares can fly by now. It never waits for the link
  function canFly() {
    if (!passes || !flightProgram) return false;
    if (flightProgram.added) return true;
    const { program, linked } = flightProgram;
    if (!linked() || !gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    passes.addProgram('flight', program);
    flightProgram.added = true;
    return true;
  }

  // the field alone, under a black band where the rows above the screen lie
  function blank(above = 0) {
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, layout.width, layout.height - above * layout.pitch);
    gl.clearColor(...FIELD.map(level => level / 255), 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
  }

  // a canvas off the page is given its size in CSS px, its pixel ratio and the width of the page
  function resize(given, fine) {
    const box = given ?? canvas.getBoundingClientRect();
    layout = layoutOf(box, given?.dpr ?? devicePixelRatio, given?.across ?? box.width, fine);
    // to set a canvas's size clears it, even to the size it has
    if (canvas.width !== layout.width) canvas.width = layout.width;
    if (canvas.height !== layout.height) canvas.height = layout.height;
    passes?.resize(layout);
  }

  function contextLost(event) {
    // without this the browser never gives the context back
    event.preventDefault();
    clearInterval(linking);
    passes = null;
    flightProgram = null;
    for (const listener of lostListeners) listener();
  }

  async function contextRestored() {
    blank(lastScene?.above);
    if (!(await start())) return;
    for (const listener of restoredListeners) listener();
  }

  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', contextRestored);
  resize();

  return {
    ready: start(),
    resize,
    // the colors that items and pools name by number, from 1: { hue, chroma }, or null for plain
    tint(list) {
      palette = paletteOf(list);
      passes?.setPalette(palette);
    },
    // a scene has items, each a mesh in a rect in CSS px, and fog; passes.js has all they can say.
    // Until the programs have linked, a frame is the field alone
    frame(scene) {
      lastScene = scene;
      if (passes) passes.draw(scene);
      else blank(scene.above);
    },
    // for a flight (flight.js): readies the program, then reads squares, loads a path and draws it
    prepareFlights,
    canFly,
    squares: items => passes.squares(items),
    load: path => passes.load(path),
    unload: loaded => passes?.unload(loaded),
    // a frame of a flight, t of the way, over the fog of a scene
    fly(loaded, t, scene) {
      lastScene = scene;
      passes?.fly(loaded, t, scene);
    },
    // the side of a cell in CSS px
    get pitch() {
      return layout.pitch / layout.dpr;
    },
    onLost: listener => lostListeners.push(listener),
    onRestored: listener => restoredListeners.push(listener),
    destroy() {
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      clearInterval(linking);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
