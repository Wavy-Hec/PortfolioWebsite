// The bars of a comic barcode with five small digits, ported from shared/bars.ts of Every Issue. Each
// digit is seven thin strips, and '1' is black.
const LEFT = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];
const RIGHT = LEFT.map(strips => strips.replace(/./g, s => (s === '1' ? '0' : '1')));
const MIRRORED = RIGHT.map(strips => [...strips].reverse().join(''));
// which small digits use the mirrored pattern (M) depends on a checksum of all five
const ORDERS = [
  'MMLLL',
  'MLMLL',
  'MLLML',
  'MLLLM',
  'LMMLL',
  'LLMML',
  'LLLMM',
  'LMLML',
  'LMLLM',
  'LLMLM',
];

// units are one thin strip
export const HEIGHT = 60;
const QUIET = 10;
const GAP = 9;

function mainStrips(digits) {
  const left = digits.slice(0, 6).map(d => LEFT[d]);
  const right = digits.slice(6).map(d => RIGHT[d]);
  return `101${left.join('')}01010${right.join('')}101`;
}

function smallStrips(digits) {
  const [a, b, c, d, e] = digits;
  const order = ORDERS[(3 * (a + c + e) + 9 * (b + d)) % 10];
  return '1011' + digits.map((digit, i) => (order[i] === 'L' ? LEFT : MIRRORED)[digit]).join('01');
}

function pathOf(strips, x, y, heightAt) {
  return [...strips]
    .map((strip, i) => (strip === '1' ? `M${x + i} ${y}h1v${heightAt(i)}h-1z` : ''))
    .join('');
}

// SVG paths of the twelve main digits and of the five small ones
export function barPaths(main, small) {
  const strips = mainStrips([...main].map(Number));
  // the first digit, the last digit and the guards in the middle are printed taller
  const isTall = i => i < 10 || i >= 85 || (i >= 45 && i < 50);
  return {
    main: pathOf(strips, QUIET, 0, i => (isTall(i) ? HEIGHT : HEIGHT - 5)),
    small: pathOf(
      smallStrips([...small].map(Number)),
      QUIET + strips.length + GAP,
      9,
      () => HEIGHT - 9,
    ),
  };
}
