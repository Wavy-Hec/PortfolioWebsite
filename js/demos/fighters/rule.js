// The arena of the project (games/arena.py), the word its game says to a team that is told where the
// rival is (games/team_doom.py), and a place for the next rival.
import { DEG } from '../../math.js';

const DRAWING = `
################
#S....S..S....S#
#..............#
#..##..##..##..#
#..#...##...#..#
#......##......#
#......##......#
#..#...##...#..#
#..##..##..##..#
#..............#
#S....S..S....S#
################`;
const ROWS = DRAWING.trim().split('\n');
export const WIDE = ROWS[0].length;
export const TALL = ROWS.length;
export const WORDS = 7;
export const SECTOR = 360 / WORDS;

// places are in map characters from the lower left corner, and angles in degrees, counterclockwise
export const START = { x: 6, y: 6 };
// the first rival stands to the player's left, in plain sight
export const FIRST_RIVAL = { x: 3, y: 6 };
export const isWall = (x, y) => (ROWS[TALL - 1 - Math.floor(y)]?.[Math.floor(x)] ?? '#') === '#';

export const distance = (from, to) => Math.hypot(to.x - from.x, to.y - from.y);
export const angle = (from, to) => Math.atan2(to.y - from.y, to.x - from.x) / DEG;
// from -180 to 180
export const wrap = degrees => ((((degrees + 180) % 360) + 360) % 360) - 180;

// 4 is straight ahead, 3 to 1 further and further to the left, 5 to 7 further and further right
const sectorsLeft = (from, facing, rival) => wrap(angle(from, rival) - facing) / SECTOR;
export const wordFor = (from, facing, rival) => 4 - Math.round(sectorsLeft(from, facing, rival));
export const turnFor = word => (4 - word) * SECTOR;

// whether nothing stands between two places, looked at every tenth of a character
export function isSeen(from, to) {
  const steps = Math.ceil(distance(from, to) * 10);
  for (let i = 1; i <= steps; i++) {
    const share = i / steps;
    if (isWall(from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share)) return false;
  }
  return true;
}

export const HALF_RIVAL = 0.32;
const cornersOf = ({ x, y }) =>
  [-HALF_RIVAL, HALF_RIVAL].flatMap(dx =>
    [-HALF_RIVAL, HALF_RIVAL].map(dy => ({ x: x + dx, y: y + dy })),
  );
// every half character where a whole rival stands on the floor, but for those right at the arena's
// edge: the player runs there, and the numbers around it need room
const PLACES = [];
for (let x = 2; x <= WIDE - 2; x += 0.5) {
  for (let y = 2; y <= TALL - 2; y += 0.5) {
    if (cornersOf({ x, y }).every(corner => !isWall(corner.x, corner.y))) PLACES.push({ x, y });
  }
}

const NEAREST = 1.5;
// degrees a rival may be off the middle of its word's direction, so that no word is a close call
const OFF_MAX = 20;
const pick = list => list[Math.floor(Math.random() * list.length)];

function isGood(from, facing, place) {
  const sectors = sectorsLeft(from, facing, place);
  return (
    distance(from, place) >= NEAREST &&
    Math.abs(sectors - Math.round(sectors)) * SECTOR <= OFF_MAX &&
    cornersOf(place).every(corner => isSeen(from, corner))
  );
}

// A place whose word is not the last one, every such word as likely as the others. From every place on
// this map, in each of the seven directions a player can face, there are at least two words
export function nextRival(from, facing, last) {
  const byWord = Map.groupBy(
    PLACES.filter(place => isGood(from, facing, place)),
    place => wordFor(from, facing, place),
  );
  byWord.delete(last);
  return pick(pick([...byWord.values()]));
}
