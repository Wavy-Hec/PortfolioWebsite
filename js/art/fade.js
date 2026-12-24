// The art fades on the curves that CSS fades the words on: out with ease-in, in with ease-out.
import { clamp } from '../math.js';

// cubic-bezier(0.42, 0, 1, 1)
function easeIn(x) {
  if (x <= 0 || x >= 1) return clamp(x);
  let low = 0;
  let high = 1;
  for (let k = 0; k < 20; k++) {
    const s = (low + high) / 2;
    if (s * (1.26 + s * (0.48 - 0.74 * s)) < x) low = s;
    else high = s;
  }
  return low * low * (3 - 2 * low);
}

export function fadeAt({ from, to, since, ms }, now) {
  const done = clamp((now - since) / ms);
  return to ? 1 - (1 - from) * easeIn(1 - done) : from * (1 - easeIn(done));
}
