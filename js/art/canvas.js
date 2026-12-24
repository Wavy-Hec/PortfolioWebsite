// Where the art's canvas lies: fixed behind the screens, or on a screen's content where it scrolls
// with the words, and only as deep as the art there.
import { squareSizes } from './lattice.js';

const MOST_DEVICE_PX = 4096;
// below a pool the canvas fades out over this much more (css/console.css)
const FADE_REM = 1.5;

export const canvas = document.querySelector('canvas.lattice');
const scroller = document.getElementById('main');

export const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

export function placeCanvas(scene, filming) {
  const area = scroller.getBoundingClientRect();
  const content = scene.screen.getBoundingClientRect();
  const { pool, boxes, head, foot, held } = scene.place(area);
  const blank = !pool && !boxes.some(Boolean);
  const ends = foot !== undefined && !filming;
  const strip = ends && head !== undefined;
  const fixed = filming || blank || held || (!ends && content.height <= area.height + 0.5);

  // the canvas takes whole device px, so that its squares stay sharp. Browsers round CSS sizes to
  // 1/64 px, so at a whole pixel ratio it takes whole CSS px too
  const dpr = devicePixelRatio;
  const step = Number.isInteger(dpr) ? dpr : 1;
  const whole = px => Math.floor(px / step) * step;
  const top = Math.ceil((area.top * dpr) / step) * step;
  // the scroller's top comes back a hair off a device pixel, which would cost the canvas a row
  const inset = Math.round((top - area.top * dpr) * 64) / 64 / dpr;
  const scrolled = fixed ? 0 : scroller.scrollTop;
  const down = (y, more = 0) => whole((y - area.top + scrolled + more - inset) * dpr);

  const width = whole(scroller.clientWidth * dpr);
  const start = strip ? down(head) : 0;
  let end = whole(area.bottom * dpr - top);
  if (ends) end = down(foot, strip ? 0 : FADE_REM * remPx());
  else if (!fixed) end = Math.min(whole((content.height - inset) * dpr), whole(MOST_DEVICE_PX));

  // the film covers the top band as well, in whole cells, so that no square moves as it ends
  const { pitch } = squareSizes(dpr, width / dpr);
  const above = filming ? Math.ceil(top / pitch) : 0;

  canvas.style.position = fixed ? 'fixed' : 'absolute';
  canvas.style.top = `${fixed ? (top - above * pitch) / dpr : inset + start / dpr}px`;
  canvas.style.width = `${width / dpr}px`;
  canvas.style.height = `${(end - start + above * pitch) / dpr}px`;
  canvas.classList.toggle('pool-only', ends && !strip);
  canvas.classList.toggle('lid', ends && fixed);
  canvas.classList.toggle('blank', blank && !filming);

  const corner = canvas.getBoundingClientRect();
  const onCanvas = box => box && { ...box, x: box.x - corner.left, y: box.y - corner.top };
  return { above, blank, pool: onCanvas(pool), boxes: boxes.map(onCanvas) };
}
