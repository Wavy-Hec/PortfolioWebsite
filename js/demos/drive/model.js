// The robot itself behind its skeleton, in the squares of the site's art. The lens is so long that
// the robot lies on the skeleton, and it is dim enough for the skeleton to show on it.
import { createLattice } from '../../art/lattice.js';
import { poseGo2 } from '../../art/motion.js';
import { loadSolids } from '../../art/solids.js';
import { DEG } from '../../math.js';
import { THIGH } from './go2.js';

const HEAD_DEG = 74; // how far the mesh's head is turned from the lens, in tools/solids-shapes.js
const YAW_DEG = -90 - HEAD_DEG;
const LENS_DEG = 6;
const GAIN = 0.58;
const CEILING = 0.5;

// resolves to null where the art cannot run
export async function createModel(sketch) {
  const sheet = document.createElement('canvas');
  const lattice = createLattice(sheet);
  if (!lattice) return null;
  const [linked, solids] = await Promise.all([lattice.ready, loadSolids().catch(() => null)]);
  if (!linked || !solids) {
    lattice.destroy();
    return null;
  }

  const style = getComputedStyle(sketch);
  const hue = Number(style.getPropertyValue('--hue'));
  const chroma = Number(style.getPropertyValue('--tint') || 1);
  lattice.tint([{ hue, chroma }]);

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  sketch.prepend(canvas);
  // not told that it is opaque: a browser that then leaves out what lies behind it can leave out more
  const ctx = canvas.getContext('2d');

  const mesh = solids.get('go2-side');
  // the thigh joints stand round the middle of the trunk, a thigh's length from the knees
  const thighs = [1, 3, 5, 7].map(k => mesh.joints[k].pivot);
  const middle = [0, 1, 2].map(axis => thighs.reduce((sum, at) => sum + at[axis] / 4, 0));
  const knee = mesh.joints[2].pivot;
  const perMeter = Math.hypot(...knee.map((value, axis) => value - thighs[0][axis])) / THIGH;
  const item = {
    mesh,
    rect: null,
    view: { yawDeg: YAW_DEG, pitchDeg: 0, distance: 0, fovDeg: LENS_DEG },
    tint: 1,
    gain: 0,
    ceiling: CEILING,
    settled: false,
  };

  return {
    onLost: lattice.onLost,

    // fills a sketch of this size with the thigh joints round x, y, all in px, and scale px a meter
    place(width, height, scale, x, y) {
      const ratio = devicePixelRatio;
      const box = sketch.getBoundingClientRect();
      const toWholePixel = at => `${Math.round(at * ratio) / ratio - at}px`;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      Object.assign(canvas.style, {
        left: toWholePixel(box.left),
        top: toWholePixel(box.top),
        width: `${canvas.width / ratio}px`,
        height: `${canvas.height / ratio}px`,
      });
      lattice.resize({ width, height, dpr: ratio, across: innerWidth });

      // the lens looks at the mesh's origin, so its picture is centered there and reaches past the
      // sketch's farther edges
      const pxPerUnit = scale / perMeter;
      const yaw = YAW_DEG * DEG;
      const originX = x - (Math.cos(yaw) * middle[0] + Math.sin(yaw) * middle[2]) * pxPerUnit;
      const originY = y + middle[1] * pxPerUnit;
      const w = 2 * Math.max(originX, width - originX);
      const h = 2 * Math.max(originY, height - originY);
      item.rect = { x: originX - w / 2, y: originY - h / 2, w, h };
      item.view.distance = h / (2 * pxPerUnit * Math.tan((LENS_DEG / 2) * DEG));
    },

    // leans are the legs' by name, raised is how far the trunk is up in meters, shown from 0 to 1
    draw(leans, raised, shown) {
      poseGo2(item, mesh, leans, raised * perMeter);
      item.gain = GAIN * shown;
      lattice.frame({ items: shown ? [item] : [], fog: { amount: 0, pool: null, t: 0 } });
      ctx.drawImage(sheet, 0, 0);
    },

    remove() {
      lattice.destroy();
      canvas.remove();
    },
  };
}
