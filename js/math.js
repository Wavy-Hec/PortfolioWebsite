export const DEG = Math.PI / 180;
export const TAU = 2 * Math.PI;

export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));

// 0 up to `from`, 1 past `to`, and an S-curve between
export function smoothstep(from, to, value) {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}
