// Blue noise: a tile of thresholds where near cells never have near values, so that fog dithered
// with it shows neither clumps nor a pattern.
export const BLUE_SIZE = 64;

// a taken cell crowds the ones up to this far from it, by a gaussian of sigma 1.5
const REACH = 5;

const wrapped = at => at & (BLUE_SIZE - 1);

// mulberry32
function seeded(state) {
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// void and cluster: the least crowded cell is taken, over and over, and its threshold is its turn
export function blueNoise() {
  const kernel = [];
  for (let dy = -REACH; dy <= REACH; dy++) {
    for (let dx = -REACH; dx <= REACH; dx++) kernel.push(Math.exp(-(dx * dx + dy * dy) / 4.5));
  }
  // a trace of noise decides between cells that are equally empty
  const random = seeded(64);
  const crowding = new Float32Array(BLUE_SIZE * BLUE_SIZE).map(() => random() * 1e-3);

  // the least crowded cell of each row, so that a turn looks through only the rows it changed
  const emptiest = new Int32Array(BLUE_SIZE);
  const searchRow = y => {
    let best = y * BLUE_SIZE;
    for (let i = best + 1; i < (y + 1) * BLUE_SIZE; i++) {
      if (crowding[i] < crowding[best]) best = i;
    }
    emptiest[y] = best;
  };
  for (let y = 0; y < BLUE_SIZE; y++) searchRow(y);

  const thresholds = new Uint8Array(BLUE_SIZE * BLUE_SIZE);
  for (let turn = 0; turn < thresholds.length; turn++) {
    let taken = emptiest[0];
    for (const i of emptiest) if (crowding[i] < crowding[taken]) taken = i;
    thresholds[taken] = Math.floor((turn * 256) / thresholds.length);
    crowding[taken] = Infinity;
    const x = taken % BLUE_SIZE;
    const y = Math.floor(taken / BLUE_SIZE);
    let k = 0;
    for (let dy = -REACH; dy <= REACH; dy++) {
      const row = wrapped(y + dy);
      for (let dx = -REACH; dx <= REACH; dx++) {
        crowding[row * BLUE_SIZE + wrapped(x + dx)] += kernel[k++];
      }
      searchRow(row);
    }
  }
  return thresholds;
}
