// The art's colors. The shaders give each cell a code for what stands in it, and the code picks its
// color here: a plain one, or its lightness and chroma (OKLCH) in the hue of an object's tint.
import { clamp, DEG } from '../math.js';

const COLORS = [
  // no square: outside every object, and in the dark of one
  { plain: '#07060c' },
  { plain: '#07060c' },
  // an object's dim, mid and bright squares
  { plain: '#3e4c63', lightness: 0.43, chroma: 0.095 },
  { plain: '#96abc6', lightness: 0.745, chroma: 0.15 },
  { plain: '#eef5ff', lightness: 0.955, chroma: 0.05 },
  // fog, the darkest first
  { plain: '#24262e', lightness: 0.27, chroma: 0.035 },
  { plain: '#363844', lightness: 0.35, chroma: 0.05 },
  { plain: '#4c5061', lightness: 0.45, chroma: 0.07 },
  // the startup's light, dim and mid
  { plain: '#3e4c63', lightness: 0.43, chroma: 0.095 },
  { plain: '#96abc6', lightness: 0.745, chroma: 0.15 },
  // the glow
  { plain: '#acd0ff', lightness: 0.78, chroma: 0.15 },
];
export const GLOW_CODE = COLORS.length - 1;

const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const FIELD = rgbOf(COLORS[0].plain);

// OKLCH to sRGB, 0 to 255. A color that sRGB does not hold loses chroma until it does
function oklch(lightness, chroma, hueDeg) {
  const a = chroma * Math.cos(hueDeg * DEG);
  const b = chroma * Math.sin(hueDeg * DEG);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  if (chroma > 0 && linear.some(level => level < -0.0005 || level > 1.0005)) {
    return oklch(lightness, chroma - 0.005, hueDeg);
  }
  return linear.map(raw => {
    const level = clamp(raw);
    return Math.round(
      255 * (level <= 0.0031308 ? 12.92 * level : 1.055 * level ** (1 / 2.4) - 0.055),
    );
  });
}

// the palette as an image: a row of plain colors, then one for each tint, { hue, chroma } with the
// chroma a share of the usual, or null for plain
export function paletteOf(tints) {
  const rows = [null, ...tints].map(tint =>
    COLORS.map(({ plain, lightness, chroma }) =>
      tint && chroma ? oklch(lightness, chroma * tint.chroma, tint.hue) : rgbOf(plain),
    ),
  );
  return {
    width: COLORS.length,
    height: rows.length,
    pixels: new Uint8Array(rows.flat().flatMap(rgb => [...rgb, 255])),
  };
}
