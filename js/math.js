export const DEG = Math.PI / 180;
export const TAU = 2 * Math.PI;
// the same direction, as at most half a turn to either side
export const wrapAngle = angle => angle - TAU * Math.round(angle / TAU);

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

// 0 up to `from`, 1 past `to`, and an S-curve between
export function smoothstep(from, to, value) {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}

// mulberry32: numbers from 0 to 1 that look random and are the same every time for the same seed
export function mulberry32(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
