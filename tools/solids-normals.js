// The normals of a mesh. The site reads a normal's length as how light that corner is.
import { DEG } from '../js/math.js';
import { dot, faceNormal, facesAround } from './solids-mesh.js';

// faces that meet at more than this keep their own normals
const CREASE_COS = Math.cos(55 * DEG);

const cosine = (a, b) => dot(a, b) / (Math.hypot(...a) * Math.hypot(...b));

// splits each vertex into one for every smooth side of it. The site lights both sides of a face, so
// two that face opposite ways count as smooth
export function withNormals(mesh) {
  const positions = [];
  const normals = [];
  const groups = [];
  const triangles = mesh.triangles.map(corners => [...corners]);
  const faceNormals = mesh.triangles.map(corners =>
    faceNormal(corners.map(v => mesh.positions[v])),
  );

  facesAround(mesh).forEach((faces, v) => {
    const sides = [];
    for (const f of faces) {
      const normal = faceNormals[f];
      const side = sides.find(({ sum }) => Math.abs(cosine(normal, sum)) >= CREASE_COS);
      if (side) {
        const sign = Math.sign(dot(normal, side.sum));
        side.sum = side.sum.map((value, axis) => value + sign * normal[axis]);
        side.faces.push(f);
      } else {
        sides.push({ sum: normal, faces: [f] });
      }
    }
    const tone = mesh.tones?.[v] ?? 1;
    for (const { sum, faces } of sides) {
      const size = Math.hypot(...sum);
      for (const f of faces) triangles[f][mesh.triangles[f].indexOf(v)] = positions.length;
      positions.push(mesh.positions[v]);
      normals.push(sum.map(value => (tone * value) / size));
      groups.push(mesh.groups[v]);
    }
  });
  return { ...mesh, positions, normals, triangles, groups };
}
