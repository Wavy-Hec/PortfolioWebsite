// Builds media/solids.bin, the 3D models of the art: the robots in solids-robots.js, made from their
// own models, and the objects drawn in solids-shapes.js. Those that a first visit shows go into
// media/solids-first.bin, which is there much sooner.
//
//   node tools/make-solids.js                 all of them
//   node tools/make-solids.js desktop page    only these, the rest staying as they are in the file
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzipSync, gzipSync } from 'node:zlib';
import { encoded, joined, split } from './solids-file.js';
import { fitted } from './solids-fit.js';
import { withRoom } from './solids-moves.js';
import { withNormals } from './solids-normals.js';
import { robotMesh, ROBOTS, withFillLight } from './solids-robots.js';
import { shapeMesh, SHAPES } from './solids-shapes.js';

const FIRST = ['go2-stand', 'seal', 'tower'];
const FIRST_OUT = new URL('../media/solids-first.bin', import.meta.url);
const OUT = new URL('../media/solids.bin', import.meta.url);

const meshesIn = file => split(gunzipSync(readFileSync(file)));

// an object's bytes for the file
function build(name) {
  const robot = ROBOTS[name];
  if (robot) {
    const mesh = withNormals(fitted(robotMesh(robot), robot));
    if (robot.moves) return encoded(name, withRoom(mesh), robot.sameMoves);
    return encoded(name, withFillLight(mesh));
  }
  const shape = SHAPES[name];
  const mesh = fitted(shapeMesh(shape), shape);
  return encoded(name, mesh.normals ? mesh : withNormals(mesh));
}

async function main() {
  const names = [...Object.keys(ROBOTS), ...Object.keys(SHAPES)];
  const asked = process.argv.slice(2);
  const unknown = asked.filter(name => !names.includes(name));
  if (unknown.length) throw new Error(`no object is called ${unknown.join(' or ')}`);

  const meshes = asked.length ? { ...meshesIn(FIRST_OUT), ...meshesIn(OUT) } : {};
  const waiting = asked.length ? asked : [...names];
  const work = async () => {
    while (waiting.length) {
      const name = waiting.shift();
      const worker = new Worker(import.meta.filename, { workerData: name });
      [meshes[name]] = await once(worker, 'message');
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() }, work));

  const write = (out, chosen) => {
    // one that has never been built is left out
    const file = gzipSync(joined(chosen.map(name => meshes[name]).filter(Boolean)), { level: 9 });
    writeFileSync(out, file);
    console.log(`${out.pathname.split('/').pop()}: ${file.length} bytes`);
  };
  write(FIRST_OUT, FIRST);
  write(
    OUT,
    names.filter(name => !FIRST.includes(name)),
  );
}

if (isMainThread) main();
else parentPort.postMessage(build(workerData));
