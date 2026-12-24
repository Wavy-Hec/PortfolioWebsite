// SORT's Kalman filter for one vehicle, with filterpy's names. The state x is the center, area and
// aspect ratio of its box, then how much the first three change in a frame: [x, y, s, r, vx, vy, vs].

// a matrix is a list of rows, and a vector is a matrix with one column
const diagonal = values => values.map((value, i) => values.map((_, j) => (i === j ? value : 0)));
const transpose = A => A[0].map((_, j) => A.map(row => row[j]));
const multiply = (A, B) =>
  A.map(row =>
    B[0].map((_, j) => {
      let sum = 0;
      for (let k = 0; k < row.length; k++) sum += row[k] * B[k][j];
      return sum;
    }),
  );
const add = (A, B) => A.map((row, i) => row.map((value, j) => value + B[i][j]));
const subtract = (A, B) => A.map((row, i) => row.map((value, j) => value - B[i][j]));

// Gauss-Jordan elimination on [S | I]. S is symmetric and positive definite, so it needs no pivoting
function inverse(S) {
  const n = S.length;
  const rows = S.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    const pivot = rows[i][i];
    rows[i] = rows[i].map(value => value / pivot);
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const factor = rows[k][i];
      rows[k] = rows[k].map((value, j) => value - factor * rows[i][j]);
    }
  }
  return rows.map(row => row.slice(n));
}

const I = diagonal([1, 1, 1, 1, 1, 1, 1]);
const F = [
  [1, 0, 0, 0, 1, 0, 0],
  [0, 1, 0, 0, 0, 1, 0],
  [0, 0, 1, 0, 0, 0, 1],
  [0, 0, 0, 1, 0, 0, 0],
  [0, 0, 0, 0, 1, 0, 0],
  [0, 0, 0, 0, 0, 1, 0],
  [0, 0, 0, 0, 0, 0, 1],
];
// a detection measures the first four
const H = I.slice(0, 4);
// a new track's speed is anyone's guess
const P0 = diagonal([10, 10, 10, 10, 10000, 10000, 10000]);
const Q = diagonal([1, 1, 1, 1, 0.01, 0.01, 0.0001]);
const R = diagonal([1, 1, 10, 10]);

// a box [x1, y1, x2, y2] as a measurement, and a state as a box
function toZ([x1, y1, x2, y2]) {
  const w = x2 - x1;
  const h = y2 - y1;
  return [[x1 + w / 2], [y1 + h / 2], [w * h], [w / h]];
}

function toBox([[x], [y], [s], [r]]) {
  const w = Math.sqrt(s * r);
  const h = s / w;
  return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
}

export class KalmanBoxTracker {
  static count = 0;

  constructor({ bbox, classLabel }) {
    this.id = KalmanBoxTracker.count++;
    this.classLabel = classLabel;
    this.x = [...toZ(bbox), [0], [0], [0]];
    this.P = P0;
    // the detection that starts a track is its first hit
    this.hits = 1;
    this.timeSinceUpdate = 0;
  }

  get bbox() {
    return toBox(this.x);
  }

  predict() {
    // the area shrinks no further than it can
    if (this.x[2][0] + this.x[6][0] <= 0) this.x[6][0] = 0;
    this.x = multiply(F, this.x);
    this.P = add(multiply(multiply(F, this.P), transpose(F)), Q);
    this.timeSinceUpdate++;
  }

  update({ bbox }) {
    const y = subtract(toZ(bbox), multiply(H, this.x));
    const PHt = multiply(this.P, transpose(H));
    const S = add(multiply(H, PHt), R);
    const K = multiply(PHt, inverse(S));
    this.x = add(this.x, multiply(K, y));
    // P = (I - KH) P (I - KH)' + K R K', which stays symmetric whatever the rounding
    const IKH = subtract(I, multiply(K, H));
    this.P = add(
      multiply(multiply(IKH, this.P), transpose(IKH)),
      multiply(multiply(K, R), transpose(K)),
    );
    this.hits++;
    this.timeSinceUpdate = 0;
  }
}
