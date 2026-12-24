// The meshes that only the walk has: the floor's squares, and blocks standing in one piece.

const SQUARE = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
// a side of a cube: the way it faces, and the two ways it runs
const SIDES = [
  [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 0],
  ],
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
].flatMap(([out, ...along]) => [
  [out, ...along],
  [out.map(value => -value), ...along],
]);

// a mesh of sides with four corners each. The renderer lights both faces of a triangle alike
function meshOf(sides) {
  return {
    positions: Float32Array.from(sides.flatMap(({ corners }) => corners.flat())),
    normals: Float32Array.from(sides.flatMap(({ normal }) => SQUARE.flatMap(() => normal))),
    indices: Uint16Array.from(
      sides.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map(corner => 4 * k + corner)),
    ),
  };
}

// squares that lie on the floor, each given as [x, z, half its side]
export const squares = places =>
  meshOf(
    places.map(([x, z, half]) => ({
      normal: [0, 1, 0],
      corners: SQUARE.map(([a, b]) => [x + a * half, 0, z + b * half]),
    })),
  );

// blocks, each given by its middle and its size
export const blocks = list =>
  meshOf(
    list.flatMap(({ at, size }) =>
      SIDES.map(([normal, u, v]) => ({
        normal,
        corners: SQUARE.map(([a, b]) =>
          at.map(
            (value, axis) => value + (size[axis] / 2) * (normal[axis] + a * u[axis] + b * v[axis]),
          ),
        ),
      })),
    ),
  );
