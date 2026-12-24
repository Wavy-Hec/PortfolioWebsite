// The basic shapes and turns the objects are drawn with. A field gives the distance from a point to
// a shape's surface, below 0 inside it.
import { clamp, DEG, smoothstep } from '../js/math.js';

// half sizes bx, by and bz, edges rounded by r
export function box(x, y, z, bx, by, bz, r) {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  const qz = Math.abs(z) - bz + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  return outside + Math.min(Math.max(qx, qy, qz), 0) - r;
}

// a bar from a to b at depth a[2], w wide and d deep
export function bar(x, y, z, a, b, w, d) {
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const length = Math.hypot(ex, ey);
  const px = x - (a[0] + b[0]) / 2;
  const py = y - (a[1] + b[1]) / 2;
  const along = (px * ex + py * ey) / length;
  const across = (py * ex - px * ey) / length;
  return box(along, across, z - a[2], (length + w) / 2, w / 2, d / 2, 0.02);
}

// the distance from the corner between two sides, given the distance past each
const corner = (a, b) => Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0));

export const roundRect = (x, y, bx, by, r) =>
  corner(Math.abs(x) - bx + r, Math.abs(y) - by + r) - r;

// around the b axis: radius r, half length h, edges rounded by e
export const cylinder = (a, b, c, r, h, e) => roundRect(Math.hypot(a, c), b, r, h, e);

// along x, from radius r0 at x0 to r1 at x1, r being the distance from its axis
export function cone(x, r, x0, r0, x1, r1) {
  const t = clamp((x - x0) / (x1 - x0));
  const slope = Math.cos(Math.atan2(r0 - r1, x1 - x0));
  return Math.max((r - (r0 + (r1 - r0) * t)) * slope, x0 - x, x - x1);
}

// a polygon given as [x0, y0, x1, y1, ...]
export function polygon(px, py, v) {
  const n = v.length / 2;
  let d = (px - v[0]) ** 2 + (py - v[1]) ** 2;
  let sign = 1;
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n;
    const vx = v[2 * i];
    const vy = v[2 * i + 1];
    const ex = v[2 * j] - vx;
    const ey = v[2 * j + 1] - vy;
    const wx = px - vx;
    const wy = py - vy;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2);
    const above = py >= vy;
    const below = py < v[2 * j + 1];
    const left = ex * wy > ey * wx;
    if ((above && below && left) || (!above && !below && !left)) sign = -sign;
  }
  return sign * Math.sqrt(d);
}

// a flat shape at distance d2, given half thickness h along z
export const extrude = (d2, z, h) => corner(d2, Math.abs(z) - h);

// the same with its edges cut at 45 degrees, c wide
export function beveled(d2, z, h, c) {
  const dz = Math.abs(z) - h;
  return Math.max(d2, dz, (d2 + dz + c) * Math.SQRT1_2);
}

// turned about y, +z toward +x
export function turned(field, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return (x, y, z) => field(x * c - z * s, y, x * s + z * c);
}

// tipped about x, the top toward +z
export function tipped(field, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return (x, y, z) => field(x, y * c + z * s, -y * s + z * c);
}

// rolled about z, +x toward +y
export function rolled(field, deg) {
  const c = Math.cos(deg * DEG);
  const s = Math.sin(deg * DEG);
  return (x, y, z) => field(x * c + y * s, -x * s + y * c, z);
}

export const shifted = (field, dx, dy, dz) => (x, y, z) => field(x - dx, y - dy, z - dz);

// a number from 0 to 1 that looks random, the same each time for the same integers
export function hash3(i, j, k) {
  let h = Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// hash3 at the integer points, blended smoothly between them
export function noise3(x, y, z) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const u = smoothstep(0, 1, x - i);
  const v = smoothstep(0, 1, y - j);
  const w = smoothstep(0, 1, z - k);
  const mix = (a, b, t) => a + (b - a) * t;
  const layer = kk =>
    mix(
      mix(hash3(i, j, kk), hash3(i + 1, j, kk), u),
      mix(hash3(i, j + 1, kk), hash3(i + 1, j + 1, kk), u),
      v,
    );
  return mix(layer(k), layer(k + 1), w);
}
