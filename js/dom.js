const RESIZE_MS = 150;

export function make(tag, properties, ...content) {
  const el = Object.assign(document.createElement(tag), properties);
  el.append(...content);
  return el;
}

export function middleOf(el) {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

// Has a figure laid out again when its size changes, which a web font can do as well as the window: at
// once when it comes out of hiding, where it has no size, and otherwise when the change is over
export function onResize(el, layOut) {
  const sizeNow = () => el.clientWidth && `${el.clientWidth} x ${el.clientHeight}`;
  let size = sizeNow();
  let timer = 0;
  const answer = () => {
    layOut();
    size = sizeNow();
  };
  new ResizeObserver(() => {
    clearTimeout(timer);
    if (!sizeNow()) size = 0;
    else if (!size) answer();
    else if (sizeNow() !== size) timer = setTimeout(answer, RESIZE_MS);
  }).observe(el);
}

// Gives a canvas a bitmap of just the pixels it covers, up to two to a CSS pixel, and draws in CSS
// pixels. With a bitmap one pixel larger or smaller the browser stretches it, and squares of light blur.
// Says how many pixels go to a CSS pixel, and where the canvas has its corner
export function fitCanvas(ctx) {
  const { canvas } = ctx;
  const ratio = Math.min(2, devicePixelRatio);
  const pixel = edge => Math.round(edge * ratio);
  const { left, top, right, bottom } = canvas.getBoundingClientRect();
  canvas.width = pixel(right) - pixel(left);
  canvas.height = pixel(bottom) - pixel(top);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ratio, left: pixel(left) / ratio, top: pixel(top) / ratio };
}

// The page's colors for a canvas: inksOf(el, { lit: '--accent' }) is { lit: 'oklch(…)' }
export function inksOf(el, names) {
  const style = getComputedStyle(el);
  return Object.fromEntries(
    Object.entries(names).map(([name, property]) => [name, style.getPropertyValue(property)]),
  );
}
