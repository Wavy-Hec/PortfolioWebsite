// Where the parts of an object stand. Matrices go column by column, as WebGL takes them.

// the first part hangs on nothing
const UNMOVED = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);

// a turn about an axis, grown by size, as a 3 x 3 matrix
export function aboutAxis([x, y, z], turn, size) {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const d = 1 - c;
  return [
    [size * (c + x * x * d), size * (y * x * d + z * s), size * (z * x * d - y * s)],
    [size * (x * y * d - z * s), size * (c + y * y * d), size * (z * y * d + x * s)],
    [size * (x * z * d + y * s), size * (y * z * d - x * s), size * (c + z * z * d)],
  ];
}

// the turn that a unit quaternion stands for, as a 3 x 3 matrix
export function ofQuaternion([w, x, y, z]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
    [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
    [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
  ];
}

// sets item.joints to each part's 4 x 4 matrix: turned about its joint's pivot, slid, and carried
// by the part it hangs on, which comes before it
export function placeParts(item, joints, turns, slides) {
  item.joints ??= new Float32Array(16 * joints.length);
  joints.forEach(({ on, pivot }, k) => {
    const [a, b, c] = turns[k];
    const moved = pivot.map(
      (value, i) => value + slides[k][i] - a[i] * pivot[0] - b[i] * pivot[1] - c[i] * pivot[2],
    );
    const carrier = k ? item.joints : UNMOVED;
    const by = 16 * on;
    [a, b, c, moved].forEach(([x, y, z], column) => {
      for (let row = 0; row < 3; row++) {
        item.joints[16 * k + 4 * column + row] =
          (column === 3 ? carrier[by + 12 + row] : 0) +
          carrier[by + row] * x +
          carrier[by + 4 + row] * y +
          carrier[by + 8 + row] * z;
      }
    });
    item.joints[16 * k + 15] = 1;
  });
}

// the same matrices with the whole object turned after its parts, by a 3 x 3 matrix, and written to out
export function turnParts(joints, [a, b, c], out) {
  for (let i = 0; i < joints.length; i += 4) {
    const [x, y, z] = [joints[i], joints[i + 1], joints[i + 2]];
    for (let row = 0; row < 3; row++) out[i + row] = a[row] * x + b[row] * y + c[row] * z;
    out[i + 3] = joints[i + 3];
  }
  return out;
}
