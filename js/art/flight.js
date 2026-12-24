// Squares on their way from one picture to the next: each square of the one is paired with a square
// of the other, and the shader moves it there over the grid. A square is [x, y, code, tint].

export const FLIGHT_MS = 420;
// a choice this soon after another is a key held down, which wants speed
export const HELD_KEY_MS = 140;
// on a machine where taking off has twice taken longer than this, there are no more flights
const SLOW_MS = 24;
// codes from here on are fog (shaders.js)
const FOG_CODE = 5;
// the curve covers this many cells across and down
const CURVE_SIDE = 1024;

let slowTakeOffs = 0;

export const affordable = () => slowTakeOffs < 2;

export function timeTakeOff(ms) {
  if (ms > SLOW_MS) slowTakeOffs++;
}

// where a cell comes on a Hilbert curve, which keeps neighbors together, so that parts of the one
// object become parts of the other
function placeOnCurve(x, y) {
  let place = 0;
  for (let side = CURVE_SIDE / 2; side; side >>= 1) {
    const right = x & side ? 1 : 0;
    const down = y & side ? 1 : 0;
    place += side * side * ((3 * right) ^ down);
    if (!down) {
      const across = right ? CURVE_SIDE - 1 - x : x;
      x = right ? CURVE_SIDE - 1 - y : y;
      y = across;
    }
  }
  return place;
}

// a typed array sorts much faster than a list, so a square's place on the curve and its number are
// kept in one number
const NUMBERED = 2 ** 20;
function inCurveOrder(squares) {
  const wrapped = cell => cell & (CURVE_SIDE - 1);
  const keys = Float64Array.from(
    squares,
    ([x, y], k) => placeOnCurve(wrapped(x), wrapped(y)) * NUMBERED + k,
  );
  return Array.from(keys.sort(), key => squares[key % NUMBERED]);
}

// each pair's way and looks, as the shader takes them. Those of the smaller picture are used more
// than once; fog has no goal, and goes out where it is
export function pathOf(from, to) {
  const isFog = ([, , code]) => code >= FOG_CODE;
  const fog = from.filter(isFog);
  const starts = inCurveOrder(from.filter(square => !isFog(square)));
  const goals = inCurveOrder(to);
  const pairs = starts.length && goals.length ? Math.max(starts.length, goals.length) : 0;
  const count = pairs + fog.length;
  const way = new Float32Array(4 * count);
  const looks = new Uint8Array(4 * count);
  const put = (k, [x, y, code, tint], [toX, toY, toCode, toTint]) => {
    way.set([x, y, toX, toY], 4 * k);
    looks.set([code, tint, toCode, toTint], 4 * k);
  };
  for (let k = 0; k < pairs; k++) {
    const start = starts[Math.floor((k * starts.length) / pairs)];
    put(k, start, goals[Math.floor((k * goals.length) / pairs)]);
  }
  fog.forEach((square, k) => put(pairs + k, square, [square[0], square[1], 0, 0]));
  // what the squares go round
  const middle = [0, 1].map(
    axis => starts.reduce((sum, square) => sum + square[axis], 0) / (starts.length || 1),
  );
  return { way, looks, count, middle };
}

// Squares read from one grid, in the cells of another. A grid is { pitch, left, top } in CSS px. The
// colors they use, of `colors`, are numbered anew from `first` + 1, so as to come after the other
// grid's own
export function regrid({ squares, grid, colors }, onto, first) {
  const used = [...new Set(squares.map(([, , , tint]) => tint))].filter(Boolean);
  const moved = (cell, edge) =>
    Math.floor(((cell + 0.5) * grid.pitch + grid[edge] - onto[edge]) / onto.pitch);
  return {
    squares: squares.map(([x, y, code, tint]) => [
      moved(x, 'left'),
      moved(y, 'top'),
      code,
      tint && first + used.indexOf(tint) + 1,
    ]),
    colors: used.map(tint => colors[tint - 1]),
  };
}
