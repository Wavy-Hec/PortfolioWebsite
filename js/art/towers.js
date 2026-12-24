// The field that the startup's camera moves through: a tower for each role and degree, with a
// storey 1 high for each month, and low plinths for the projects among them.
import { clamp, DEG } from '../math.js';

// it is laid out as the camera sees it after its drift around the origin: at is across and deep
export const LAST_HEADING_DEG = 36;
export const ORBIT = 82;
const GRID = 6;

const TOWERS = [
  // B.S. Computer Science, UTRGV
  { from: [2020, 8], to: [2024, 5], at: [-40, 104], size: [10, 10] },
  // research at UTRGV
  { from: [2023, 1], to: [2026, 8], at: [34, 128], size: [9, 11] },
  // University of California, Riverside
  { from: [2023, 6], to: [2023, 8], at: [-50, 80], size: [9, 8] },
  // teaching at UTRGV, still growing
  { from: [2024, 1], to: null, at: [-4, 70], size: [9, 9] },
  // Idaho National Laboratory
  { from: [2025, 5], to: [2026, 6], at: [22, 48], size: [10, 9] },
  // Air Force Research Laboratory
  { from: [2026, 5], to: [2026, 8], at: [-14, 38], size: [9, 9] },
];
const PLINTHS = [
  { at: [-17, 26], size: [8, 6], storeys: 2.5 },
  { at: [18, 28], size: [7, 7], storeys: 3 },
  { at: [6, 44], size: [8, 6], storeys: 3 },
  { at: [-30, 56], size: [9, 7], storeys: 3.5 },
  { at: [40, 62], size: [8, 7], storeys: 2.5 },
  { at: [16, 66], size: [7, 7], storeys: 3.5 },
  { at: [-18, 88], size: [9, 8], storeys: 3 },
  { at: [54, 96], size: [10, 8], storeys: 3.5 },
  { at: [8, 100], size: [8, 7], storeys: 2.5 },
  { at: [-64, 118], size: [10, 9], storeys: 3.5 },
  { at: [22, 112], size: [8, 7], storeys: 3 },
  { at: [-30, 140], size: [10, 8], storeys: 3.5 },
  { at: [64, 150], size: [9, 8], storeys: 3 },
  { at: [-6, 160], size: [10, 7], storeys: 3 },
];

export const RISE_S = 0.6;
const STOREY_S = 0.03;
const PLINTH_STEP_S = 0.065;
// a storey fills this much of its height, which leaves a line between it and the next
const STOREY_FILL = 0.8;
// every other year of a tower is darker, and so is the month that is not over yet
const ODD_YEAR_GAIN = 0.86;
const GROWING_GAIN = 0.6;

export const forward = deg => [Math.sin(deg * DEG), -Math.cos(deg * DEG)];

function standing([across, deep]) {
  const [fx, fz] = forward(LAST_HEADING_DEG);
  const x = (deep - ORBIT) * fx - across * fz;
  const z = (deep - ORBIT) * fz + across * fx;
  return [Math.round(x / GRID) * GRID, Math.round(z / GRID) * GRID];
}

export const footprints = TOWERS.map(({ at, size: [wide] }) => {
  const [x, z] = standing(at);
  return { x, z, wide };
});

const today = new Date();
function storeysOf({ from, to }) {
  const last = to || [today.getFullYear(), today.getMonth() + 1];
  return (last[0] - from[0]) * 12 + last[1] - from[1] + 1;
}
// the height of each tower, for the skyline of the walk (js/walk/)
export const heights = TOWERS.map(storeysOf);

const forms = [];
for (const tower of TOWERS) {
  const { to, at, size } = tower;
  const storeys = storeysOf(tower);
  for (let k = 0; k < storeys; k++) {
    const shade = Math.floor(k / 12) % 2 ? ODD_YEAR_GAIN : 1;
    forms.push({
      start: RISE_S + k * STOREY_S,
      span: STOREY_S,
      base: k,
      high: STOREY_FILL,
      at: standing(at),
      size,
      gain: !to && k === storeys - 1 ? shade * GROWING_GAIN : shade,
    });
  }
}
PLINTHS.forEach(({ at, size, storeys }, k) => {
  forms.push({
    start: RISE_S + ((5 * k) % PLINTHS.length) * PLINTH_STEP_S,
    span: storeys * STOREY_S,
    base: 0,
    high: storeys,
    at: standing(at),
    size,
    gain: 1,
  });
});

export function boxesAt(t) {
  const rising = forms.filter(({ start }) => t > start);
  return rising.map(({ start, span, base, high, at: [x, z], size: [wide, long], gain }) => {
    const risen = high * clamp((t - start) / span);
    return { at: [x, base + risen / 2, z], size: [wide, risen, long], gain };
  });
}
