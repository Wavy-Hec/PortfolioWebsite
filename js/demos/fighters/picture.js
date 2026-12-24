// The arena from above in squares of light: walls and crates, the player and the cone it sees, the
// rival, the shot, and the seven directions when they are asked for.
import { DEG, clamp, smoothstep } from '../../math.js';
import {
  HALF_RIVAL,
  SECTOR,
  TALL,
  WIDE,
  WORDS,
  angle,
  distance,
  isSeen,
  isWall,
  turnFor,
  wrap,
} from './rule.js';

// seconds: the player turns, the shot flies, and the player runs to what it hit
export const TURN_S = 0.18;
export const SHOT_S = 0.1;
const RUN_S = 0.4;
const LANDS_S = TURN_S + SHOT_S;
export const END_S = LANDS_S + RUN_S;

// squares of floor or wall along one character of the map
const GRAIN = 3;
const EYE = 0.14;
// the wall around the arena is drawn one square thick: this much of each side is left out
const CROP = 1 - 1 / GRAIN;
export const VIEW_WIDE = WIDE - 2 * CROP;
const VIEW_TALL = TALL - 2 * CROP;
const PLAYER_HALF = 0.36;
// characters from the player to the number of each word
const RING = 2.2;

const SPOTS = Array.from({ length: WIDE * GRAIN * TALL * GRAIN }, (_, i) => ({
  x: ((i % (WIDE * GRAIN)) + 0.5) / GRAIN,
  y: (Math.floor(i / (WIDE * GRAIN)) + 0.5) / GRAIN,
}));
const WALLS = SPOTS.filter(({ x, y }) => isWall(x, y));
const FLOOR = SPOTS.filter(({ x, y }) => !isWall(x, y));
const isOuter = ({ x, y }) => x < 1 || y < 1 || x > WIDE - 1 || y > TALL - 1;

// every spot of floor, with its direction and distance if it can be seen from a place
export const lookFrom = place =>
  FLOOR.map(spot =>
    isSeen(place, spot)
      ? { ...spot, isSeen: true, angle: angle(place, spot), far: distance(place, spot) }
      : spot,
  );

const along = (from, degrees, far) => ({
  x: from.x + far * Math.cos(degrees * DEG),
  y: from.y + far * Math.sin(degrees * DEG),
});

// how far one sees from a place in a direction before a wall
export function reach(from, degrees) {
  let far = 0;
  let spot = from;
  while (!isWall(spot.x, spot.y)) {
    far += 0.05;
    spot = along(from, degrees, far);
  }
  return far;
}

// a square of `side` characters around a place; y goes up in the arena and down on the canvas
function square(ctx, cell, { x, y }, side) {
  ctx.fillRect((x - side / 2) * cell, (TALL - y - side / 2) * cell, side * cell, side * cell);
}

function drawWalls(ctx, cell, inks) {
  for (const spot of WALLS) {
    ctx.fillStyle = isOuter(spot) ? inks.wall : inks.crate;
    square(ctx, cell, spot, 0.76 / GRAIN);
  }
}

// the floor is faint dots, and the cone lights the ones the player sees
function drawFloor(ctx, cell, inks, floor, facing, light, showAll) {
  for (const spot of floor) {
    ctx.fillStyle = inks.floor;
    square(ctx, cell, spot, 0.24 / GRAIN);
    if (!spot.isSeen) continue;
    const sector = Math.round(wrap(spot.angle - facing) / SECTOR);
    if (sector === 0) {
      ctx.fillStyle = inks.mid;
      ctx.globalAlpha = light * clamp(1.2 - spot.far / 16, 0.6);
      square(ctx, cell, spot, 0.72 / GRAIN);
    } else if (showAll) {
      // neighbors differ, so that each direction has its edges
      ctx.fillStyle = sector % 2 ? inks.dim : inks.mid;
      ctx.globalAlpha = light * (sector % 2 ? 1 : 0.55);
      square(ctx, cell, spot, 0.58 / GRAIN);
    }
    ctx.globalAlpha = 1;
  }
}

function drawRival(ctx, cell, inks, rival, grown) {
  ctx.fillStyle = inks.accent;
  square(ctx, cell, rival, 2 * HALF_RIVAL * grown);
  ctx.fillStyle = inks.void;
  square(ctx, cell, rival, EYE * grown);
}

function drawPlayer(ctx, cell, inks, at, facing) {
  ctx.fillStyle = inks.void;
  square(ctx, cell, at, 2 * PLAYER_HALF + 0.2);
  ctx.fillStyle = inks.bright;
  square(ctx, cell, at, 2 * PLAYER_HALF);
  // the gun, which says which way it looks
  for (const far of [0.55, 0.74, 0.93]) square(ctx, cell, along(at, facing, far), 0.17);
}

// a ring around the player as it hears a word
function drawHearing(ctx, cell, inks, at, share) {
  if (share >= 1) return;
  ctx.fillStyle = inks.bright;
  ctx.globalAlpha = 1 - share;
  for (let degrees = 0; degrees < 360; degrees += 30) {
    square(ctx, cell, along(at, degrees, 0.6 + 0.5 * share), 0.12);
  }
  ctx.globalAlpha = 1;
}

// bright as it flies, and afterwards a faint trail until the next word
function drawShot(ctx, cell, inks, { from, aim, length }, age) {
  const flown = clamp((age - TURN_S) / SHOT_S);
  if (!flown) return;
  const fade = smoothstep(LANDS_S, END_S, age);
  ctx.fillStyle = fade < 1 ? inks.bright : inks.accent;
  ctx.globalAlpha = 1 - 0.65 * fade;
  for (let far = 1.2; far <= length * flown; far += 0.34) {
    square(ctx, cell, along(from, aim, far), 0.18 - 0.05 * fade);
  }
  ctx.globalAlpha = 1;
}

// a hit flies apart, and a miss leaves a spark on the wall
function drawImpact(ctx, cell, inks, { from, hit, target, aim, length }, share) {
  if (!share || (hit && share === 1)) return;
  const out = 1 - (1 - share) ** 3;
  const middle = hit ? target : along(from, aim, length - 0.1);
  const pieces = hit ? 8 : 4;
  ctx.fillStyle = share < 0.5 ? inks.bright : hit ? inks.accent : inks.crate;
  ctx.globalAlpha = hit ? 1 - share : 1;
  for (let i = 0; i < pieces; i++) {
    const degrees = (360 / pieces) * i + (hit ? 0 : 45);
    const spread = hit ? 0.25 + 0.9 * out : 0.1 + 0.25 * out;
    square(ctx, cell, along(middle, degrees, spread), 0.2 - 0.07 * share);
  }
  ctx.globalAlpha = 1;
}

// the numbers 1 to 7 around the player, each where its word would turn it, and none past the edge
function drawNumbers(ctx, cell, inks, at, facing, font) {
  ctx.font = `600 ${Math.max(13, 0.62 * cell)}px ${font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const inside = (value, size) => clamp(value, CROP + 0.4, size - CROP - 0.4);
  for (let word = 1; word <= WORDS; word++) {
    const { x, y } = along(at, facing + turnFor(word), RING);
    const place = { x: inside(x, WIDE), y: inside(y, TALL) };
    ctx.fillStyle = inks.void;
    square(ctx, cell, place, 0.8);
    ctx.fillStyle = word === 4 ? inks.bright : inks.accent;
    ctx.fillText(word, place.x * cell, (TALL - place.y) * cell + 1);
  }
}

// `shot` is the last one fired, `age` the seconds since its word was said, and `floor` what is seen
// from the player's place, `at`. A player that hits runs there from `shot.from`
export function drawArena(ctx, cell, { inks, font, at, floor, facing, rival, shot, age, showAll }) {
  ctx.clearRect(0, 0, VIEW_WIDE * cell, VIEW_TALL * cell);
  ctx.save();
  ctx.translate(-CROP * cell, -CROP * cell);
  const turned = shot ? smoothstep(0, TURN_S, age) : 1;
  const now = shot ? shot.facing - shot.turn * (1 - turned) : facing;
  // from 0 as the shot lands to 1 at the end. Only after a hit is there a run
  const landed = clamp((age - LANDS_S) / RUN_S);
  const run = shot?.hit ? landed : 1;
  const player = run < 1 ? along(shot.from, shot.aim, smoothstep(0, 0.8, run) * shot.length) : at;
  // what it sees goes out as it runs, and comes on where it arrives
  const light = run ? smoothstep(0.6, 1, run) : 1;

  drawWalls(ctx, cell, inks);
  drawFloor(ctx, cell, inks, run ? floor : shot.floor, now, light, showAll);
  if (shot) drawShot(ctx, cell, inks, shot, age);
  if (showAll && light === 1) drawNumbers(ctx, cell, inks, player, now, font);
  if (!run) drawRival(ctx, cell, inks, shot.target, 1);
  else if (rival) drawRival(ctx, cell, inks, rival, smoothstep(0.5, 1, run));
  if (shot) drawImpact(ctx, cell, inks, shot, landed);
  drawPlayer(ctx, cell, inks, player, now);
  if (shot) drawHearing(ctx, cell, inks, shot.from, age / TURN_S);
  ctx.restore();
}
