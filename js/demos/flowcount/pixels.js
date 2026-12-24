// Drawing in whole pixels, so that nothing is blurred: dashed boxes, an arrow, and type.

// these canvases stay in memory: the first frames do not wait for the GPU, and a sheet of type can
// be read back at once
const IN_MEMORY = { willReadFrequently: true };
export const contextOf = canvas => canvas.getContext('2d', IN_MEMORY);

export function offscreen(width, height) {
  const g = contextOf(document.createElement('canvas'));
  g.canvas.width = width;
  g.canvas.height = height;
  return g;
}

function dashes(g, x, y, w, h, on, off) {
  const across = w >= h;
  const length = across ? w : h;
  for (let s = 0; s < length; s += on + off) {
    const run = Math.min(on, length - s);
    if (across) g.fillRect(x + s, y, run, h);
    else g.fillRect(x, y + s, w, run);
  }
}

// a box's outline, solid unless its dashes are given: how long they are on and off
export function outline(g, [x1, y1, x2, y2], thickness, on = Infinity, off = 0) {
  const side = y2 - y1 - 2 * thickness;
  dashes(g, x1, y1, x2 - x1, thickness, on, off);
  dashes(g, x1, y2 - thickness, x2 - x1, thickness, on, off);
  dashes(g, x1, y1 + thickness, thickness, side, on, off);
  dashes(g, x2 - thickness, y1 + thickness, thickness, side, on, off);
}

// an arrow to the left (-1) or the right (1), its tip at x, y
export function arrow(g, x, y, direction, length, head, thickness) {
  for (let i = 0; i < head; i++) {
    g.fillRect(direction < 0 ? x + i : x - 1 - i, y - i, 1, 2 * i + 1);
  }
  g.fillRect(direction < 0 ? x : x - length, y - Math.floor(thickness / 2), length, thickness);
}

const MONO = '"Share Tech Mono", ui-monospace, Menlo, Consolas, monospace';
// every character the labels use
const GLYPHS = '·0123456789CTacgknoruwy';
// a pixel is filled where a letter covers this much of it. A higher cut loses the arm of an r and
// the top of an o at 11 px
const COVERAGE_CUT = 0.3 * 255;
const ruler = offscreen(1, 1);

// resolves to the font's faces, or to none while the stylesheet that names them is on its way
export const loadFont = () => document.fonts.load(`10px ${MONO}`);

// type at one size: a row of its characters in each of two colors
export function cutType(size, lit, dark) {
  ruler.font = `${size}px ${MONO}`;
  const digit = ruler.measureText('0');
  const step = Math.round(digit.width + size * 0.08);
  const width = GLYPHS.length * step;
  const height = size + Math.ceil(size / 4);
  const g = offscreen(width, height);
  g.font = ruler.font;
  for (let i = 0; i < GLYPHS.length; i++) g.fillText(GLYPHS[i], i * step, size);
  const mask = g.getImageData(0, 0, width, height);
  for (let p = 3; p < mask.data.length; p += 4) {
    mask.data[p] = mask.data[p] < COVERAGE_CUT ? 0 : 255;
  }
  const sheet = color => {
    const s = offscreen(width, height);
    s.putImageData(mask, 0, 0);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = color;
    s.fillRect(0, 0, width, height);
    return s.canvas;
  };
  // the row that digits and capitals are centered on
  const middle = size - Math.round(digit.actualBoundingBoxAscent / 2);
  return { size, step, middle, lit: sheet(lit), dark: sheet(dark) };
}

export function print(g, sheet, text, x, top) {
  const { width, height } = sheet;
  const step = width / GLYPHS.length;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ') continue;
    const from = GLYPHS.indexOf(text[i]) * step;
    g.drawImage(sheet, from, 0, step, height, x + i * step, top, step, height);
  }
}
