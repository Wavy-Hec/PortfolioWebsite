// Made-up traffic for the tracker to follow: a four-lane road that passes under an overpass, seen
// from above, and a detector that finds its vehicles with some error. Lengths are in pixels of a
// 640 x 360 video, speeds in pixels a frame.
import { clamp, TAU } from '../../math.js';
import { mulberry32 } from './random.js';

export const VIDEO_W = 640;
export const VIDEO_H = 360;
export const ROAD_TOP = 86;
export const ROAD_BOTTOM = 274;
export const MEDIAN_Y = 180;
// the overpass and its shadow on the road, from left to right
export const DECK = [176, 240];
export const SHADOW = [240, 262];
// the line across the road where vehicles are counted
export const COUNT_X = 472;
export const LANES = [
  { y: 108, heading: -1, speed: 4.6, trucks: 0.35 },
  { y: 152, heading: -1, speed: 5.8, trucks: 0 },
  { y: 208, heading: 1, speed: 6, trucks: 0 },
  { y: 252, heading: 1, speed: 4.8, trucks: 0.35 },
];
// length and width
export const SIZE = { car: [42, 21], truck: [74, 25] };

// vehicles come and go this far outside the picture
const MARGIN = 8;
const FOLLOWING_GAP = 100;
const SPAWN_MIN_FRAMES = 70;
const SPAWN_SPREAD_FRAMES = 80;

// the figure opens on traffic this many frames old
export const PREROLL_FRAMES = 120;

// once a minute a car comes down the inside eastbound lane the wrong way. The lane is kept clear
// for it from before it comes until it has passed
const WRONG_WAY_LANE = 2;
const WRONG_WAY_FIRST = PREROLL_FRAMES + 40;
const WRONG_WAY_EVERY = 900;
const WRONG_WAY_SPEED = 5.6;
const LANE_CLEAR_FRAMES = 125;
const LANE_PASS_FRAMES = 130;

// the detector's boxes stand this far off a vehicle and shift by this much. With much more jitter
// the tracker starts to lose vehicles as they enter
const BOX_PAD = 6;
const JITTER = 2.5;

const traffic = mulberry32(7);
const noise = mulberry32(11);
const gaussian = () => Math.sqrt(-2 * Math.log(1 - noise())) * Math.cos(TAU * noise());

export const vehicles = [];
const nextSpawn = LANES.map(() => 0);
let spawned = 0;

// how far a vehicle's back has come into the picture
const entered = v => (v.heading > 0 ? v.x - v.length / 2 : VIDEO_W - (v.x + v.length / 2));

function spawn(kind, lane, heading, speed) {
  const [length, width] = SIZE[kind];
  const x = heading > 0 ? -length / 2 - MARGIN : VIDEO_W + length / 2 + MARGIN;
  vehicles.push({ number: spawned++, kind, lane, heading, length, width, speed, x, missed: 0 });
}

export function spawnVehicles(frame) {
  const sinceWrongWay = (frame % WRONG_WAY_EVERY) - WRONG_WAY_FIRST;
  const keptClear = sinceWrongWay >= -LANE_CLEAR_FRAMES && sinceWrongWay <= LANE_PASS_FRAMES;
  LANES.forEach(({ heading, speed, trucks }, lane) => {
    if (frame < nextSpawn[lane] || (lane === WRONG_WAY_LANE && keptClear)) return;
    if (vehicles.some(v => v.lane === lane && entered(v) <= FOLLOWING_GAP)) return;
    const kind = traffic() < trucks ? 'truck' : 'car';
    const own = speed * (kind === 'truck' ? 0.95 : 1) * (0.97 + traffic() * 0.06);
    spawn(kind, lane, heading, own);
    nextSpawn[lane] = frame + SPAWN_MIN_FRAMES + Math.floor(traffic() * SPAWN_SPREAD_FRAMES);
  });
  if (sinceWrongWay === 0) spawn('car', WRONG_WAY_LANE, -1, WRONG_WAY_SPEED);
}

export function moveVehicles() {
  // vehicles are in the order they came, so the one ahead in a lane has already moved
  const ahead = [];
  for (const v of vehicles) {
    const leader = ahead[v.lane];
    const room = leader
      ? Math.abs(leader.x - v.x) - (leader.length + v.length) / 2 - FOLLOWING_GAP
      : Infinity;
    v.x += v.heading * clamp(room, 0, v.speed);
    ahead[v.lane] = v;
  }
  for (const v of vehicles.filter(v => entered(v) > VIDEO_W + MARGIN)) {
    vehicles.splice(vehicles.indexOf(v), 1);
  }
}

// a box for each vehicle in sight. Now and then one is missed for a frame or two, and confidence is
// low in the shadow and beside the overpass
export function detect() {
  const detections = [];
  for (const v of vehicles) {
    if (v.missed > 0) {
      v.missed--;
      continue;
    }
    if (noise() < 0.005) {
      v.missed = Math.floor(noise() * 3);
      continue;
    }
    const left = v.x - v.length / 2;
    const right = v.x + v.length / 2;
    const share = (from, to) => Math.max(0, Math.min(right, to) - Math.max(left, from)) / v.length;
    const hidden = share(...DECK);
    if (share(0, VIDEO_W) < 0.5 || hidden >= 0.5) continue;
    const unsure = hidden > 0.1 || share(...SHADOW) > 0.3 || noise() < 0.06;
    const { y } = LANES[v.lane];
    detections.push({
      bbox: [
        Math.max(0, left - BOX_PAD) + gaussian() * JITTER,
        y - v.width / 2 - BOX_PAD + gaussian() * JITTER,
        Math.min(VIDEO_W, right + BOX_PAD) + gaussian() * JITTER,
        y + v.width / 2 + BOX_PAD + gaussian() * JITTER,
      ],
      classLabel: v.kind,
      confidence: unsure ? 0.15 + noise() * 0.3 : 0.55 + noise() * 0.4,
    });
  }
  return detections;
}
