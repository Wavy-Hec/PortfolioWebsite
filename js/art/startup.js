// The startup: five seconds of the art on a first visit to the home address, which the script in
// index.html's head asks for with html.boot. A tower for each role and degree rises out of a lit
// fog, the fog clears to the seal, and the seal lands in the top band.
import { reducedMotion } from '../frames.js';
import { clamp, DEG, smoothstep } from '../math.js';
import { PHONE } from '../screens.js';
import { canvas, remPx } from './canvas.js';
import { squareSizes } from './lattice.js';
import { FOV_DEG } from './solids.js';
import { direct } from './stage.js';
import { boxesAt, footprints, forward, LAST_HEADING_DEG, ORBIT, RISE_S } from './towers.js';
import { middleOf } from './trial.js';

// the film, in seconds
const TOTAL_S = 5.2;
const FOG_IN_S = [0.2, 1.2];
// each tower's footprint flares up in the order its record began, and keeps a softer glow
const FOOT_S = 0.3;
const FOOT_STEP_S = 0.05;
const FLARE_S = 0.12;
const FLARE_FADE_S = 0.3;
const SKIP_S = 1;
const DRIFT_S = [0.2, 2.6];
const CRANE_S = [0.6, 2.6];
// the camera pushes into the fog, and the light spreads into one cloud around the seal's place
const DOLLY_S = [2.6, 3.05];
const SPREAD_S = [2.75, 3.05];
// the H and the L clear first, then the fog clears outward as the seal's disc takes the light
const LETTERS_S = [3.45, 3.7];
const CLEAR_S = [3.62, 4.3];
const DISC_S = [3.68, 4.15];
const FOG_OUT_S = [4.05, 4.3];
const GLIDE_S = [4.6, 5.2];
const ROBOT_S = [4.9, TOTAL_S];
const ROBOT_GAIN_FROM = 0.15;
// the film ends if the middle frame of its first half second takes longer than this
const TRIAL_S = 0.5;
const SLOW_FRAME_MS = 20;

const root = document.documentElement;
const slot = document.getElementById('seal-slot');
const skip = document.querySelector('.boot-skip');

const lerp = (from, to, share) => from + (to - from) * share;
const along = ([from, to], t) => clamp((t - from) / (to - from));
const smoother = share => share ** 3 * (10 + share * (6 * share - 15));
const eased = share => (share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// the camera drifts around the field and rises as it tilts up, then pushes in, slowly at first
const FIRST_HEADING_DEG = 31;
const EYE_UP = [2, 3];
const TILT_DEG = [2, 9];
const DOLLY = 26;
const DOLLY_UP = 0.7;
const DOLLY_TILT_DEG = 1;
const DOLLY_EASE = 2.2;
const CAMERA_FOV_DEG = 50;
// a phone's lens is wider, turned a little right and tilted up
const PHONE_FOV_DEG = 66;
const PHONE_TURN_DEG = 3;
const PHONE_TILT_DEG = 2.5;
// the renderer's fog of depth starts at 0.85 of this distance
const FOCUS = 100;

function cameraAt(t, phone) {
  const drift = along(DRIFT_S, t);
  const headingDeg = lerp(FIRST_HEADING_DEG, LAST_HEADING_DEG, drift * (2 - drift));
  const [fx, fz] = forward(headingDeg + (phone ? PHONE_TURN_DEG : 0));
  const crane = smoothstep(...CRANE_S, t);
  const dolly = along(DOLLY_S, t) ** DOLLY_EASE;
  const craned = lerp(...TILT_DEG, crane) + (phone ? PHONE_TILT_DEG : 0);
  const tilt = lerp(craned, DOLLY_TILT_DEG, dolly) * DEG;
  const out = DOLLY * dolly - ORBIT;
  return {
    eye: [out * fx, lerp(lerp(...EYE_UP, crane), DOLLY_UP, dolly), out * fz],
    heading: [fx, 0, fz],
    ahead: [Math.cos(tilt) * fx, Math.sin(tilt), Math.cos(tilt) * fz],
    across: [-fz, 0, fx],
    up: [-Math.sin(tilt) * fx, Math.cos(tilt), -Math.sin(tilt) * fz],
  };
}

// the seal is held at this width, in the middle of the window and this far down it
const SEAL_REM = 8;
const PHONE_SEAL_REM = 6;
const SEAL_DOWN = 0.46;
const PHONE_SEAL_DOWN = 0.43;

function measure(above) {
  const phone = PHONE.matches;
  const corner = canvas.getBoundingClientRect();
  const { pitch } = squareSizes(devicePixelRatio, corner.width);
  const band = (above * pitch) / devicePixelRatio;
  const rect = { x: 0, y: band, w: corner.width, h: corner.height - band };
  const fovDeg = phone ? PHONE_FOV_DEG : CAMERA_FOV_DEG;
  return {
    phone,
    corner,
    rect,
    fovDeg,
    focal: rect.h / 2 / Math.tan((fovDeg / 2) * DEG),
    hold: {
      x: innerWidth / 2 - corner.left,
      y: innerHeight * (phone ? PHONE_SEAL_DOWN : SEAL_DOWN) - corner.top,
      side: (phone ? PHONE_SEAL_REM : SEAL_REM) * remPx(),
    },
  };
}

// bright squares start at a tone of 0.62, give or take the dither: the towers have none
const FORM_CEILING = 0.56;
const FORM_GAIN = 0.55;

function fieldAt(t, { rect, fovDeg }, { eye, ahead }, mesh) {
  return {
    mesh,
    rect,
    view: { eye, target: eye.map((value, axis) => value + FOCUS * ahead[axis]), fovDeg },
    places: boxesAt(t),
    gain: FORM_GAIN * (1 - smoothstep(...DOLLY_S, t)),
    ceiling: FORM_CEILING,
  };
}

// the one light is a low band of haze behind the field; a tower in front lets some of it through
const LAMP_DEG = [42.5, 7];
const LAMP_SPREAD_DEG = [40, 8];
const LAMP_LIGHT = 0.46;
const THROUGH_FORM = 0.2;
// the haze thins away from the horizon: it is this many radians over the angle from there
const HAZE_RAD = 0.035;
// a footprint's light is half as strong at FOOT_FAR, and keeps this share of it after its flare
const FOOT_HIGH = 0.8;
const FOOT_WIDTH = 0.75;
const FOOT_LIGHT = 0.85;
const FOOT_FAR = 110;
const FOOT_KEPT = 0.4;
// around the seal the light is a cloud, whose radii are shares of the window's shorter side
const HOLD_RADII = [0.45, 0.27];
const HOLD_LIGHT = [0.04, 0.4];
// the clearing's soft edge is this share of its radius wide
const EDGE_SHARE = 0.5;
const MOST_EDGE_PX = 240;
const CLEAR_EASE = 1.6;
// the disc's share of the seal's box in index.html
const DISC_SHARE = 60 / 64;

function flare(since) {
  if (since <= 0) return 0;
  if (since < FLARE_S) return smoothstep(0, FLARE_S, since);
  return FOOT_KEPT + (1 - FOOT_KEPT) * Math.exp(-(since - FLARE_S) / FLARE_FADE_S);
}

function projected({ rect, focal }, camera, way) {
  const ahead = dot(way, camera.ahead);
  return {
    x: rect.x + rect.w / 2 + (focal * dot(way, camera.across)) / ahead,
    y: rect.y + rect.h / 2 - (focal * dot(way, camera.up)) / ahead,
    ahead,
  };
}

function lightAt(t, sizes, camera) {
  const { corner, focal, hold } = sizes;
  const { eye } = camera;
  const shown = smoothstep(...FOG_IN_S, t) * (1 - smoothstep(...FOG_OUT_S, t));
  const spread = smoothstep(...SPREAD_S, t);
  const [yaw, height] = LAMP_DEG.map(deg => deg * DEG);
  const lamp = projected(sizes, camera, [
    Math.sin(yaw) * Math.cos(height),
    Math.sin(height),
    -Math.cos(yaw) * Math.cos(height),
  ]);
  const shorter = Math.min(innerWidth, innerHeight);
  const radii = LAMP_SPREAD_DEG.map((deg, k) =>
    lerp(focal * Math.tan(deg * DEG), HOLD_RADII[k] * shorter, spread),
  );
  const feet = footprints.flatMap(({ x, z, wide }, k) => {
    const foot = projected(sizes, camera, [x - eye[0], FOOT_HIGH - eye[1], z - eye[2]]);
    const lit = flare(t - (FOOT_S + k * FOOT_STEP_S)) * (1 - spread);
    const width = (FOOT_WIDTH * wide * focal) / foot.ahead;
    return [foot.x, foot.y, width, (lit * FOOT_LIGHT) / (1 + foot.ahead / FOOT_FAR)];
  });
  const disc = (DISC_SHARE * hold.side) / 2;
  const cleared = lerp(
    1.1 * disc * smoothstep(...LETTERS_S, t),
    Math.hypot(corner.width, corner.height) + MOST_EDGE_PX,
    along(CLEAR_S, t) ** CLEAR_EASE,
  );
  return {
    field: shown,
    glow: 1,
    horizon: [projected(sizes, camera, camera.heading).y, HAZE_RAD * focal, spread],
    lamp: [lerp(lamp.x, hold.x, spread), lerp(lamp.y, hold.y, spread), ...radii],
    lampLight: [
      shown * HOLD_LIGHT[0] * spread,
      shown * lerp(LAMP_LIGHT, HOLD_LIGHT[1], spread),
      lerp(THROUGH_FORM, 1, spread),
    ],
    feet,
    cleared: [hold.x, hold.y, cleared, Math.max(1, Math.min(EDGE_SHARE * cleared, MOST_EDGE_PX))],
  };
}

// the seal stays this large while its letters still read, then shrinks in this part of its glide
const LEGIBLE_SHARE = 0.78;
const SHRINK_AT = [0.4, 0.85];
const ACROSS_LEAD = 1.15;
// its face stays in mid squares, and its rim is bright toward the light
const SEAL_GAIN = 1.2;
// the mesh is a disc 1 across, which from here fills the same share of the box as in index.html
const SEAL_VIEW = {
  yawDeg: 0,
  pitchDeg: 0,
  distance: 1 / (2 * Math.tan((FOV_DEG / 2) * DEG) * DISC_SHARE),
  fovDeg: FOV_DEG,
};

function sealAt(t, { corner, hold }, mesh) {
  const glide = along(GLIDE_S, t);
  const box = slot.getBoundingClientRect();
  const legible = LEGIBLE_SHARE * hold.side;
  const side =
    glide < SHRINK_AT[0]
      ? lerp(hold.side, legible, glide / SHRINK_AT[0])
      : lerp(legible, box.width, smoother(along(SHRINK_AT, glide)));
  const across = eased(Math.min(1, ACROSS_LEAD * glide));
  const x = lerp(hold.x, box.left + box.width / 2 - corner.left, across);
  const y = lerp(hold.y, box.top + box.height / 2 - corner.top, eased(glide));
  return {
    mesh,
    rect: { x: x - side / 2, y: y - side / 2, w: side, h: side },
    view: SEAL_VIEW,
    gain: SEAL_GAIN * smoothstep(...DISC_S, t),
    settled: t >= DISC_S[1] && !glide,
  };
}

let began = 0;
let lastFrame = 0;
let gaps = [];

function begin(now) {
  began = now;
  lastFrame = now;
  dispatchEvent(new Event('startupdrawn'));
  try {
    localStorage.setItem('startup-seen', String(Date.now()));
  } catch {}
}

function slow(now, t) {
  if (!gaps) return false;
  if (t < TRIAL_S) {
    if (now > lastFrame) gaps.push(now - lastFrame);
    lastFrame = now;
    return false;
  }
  const middle = middleOf(gaps);
  gaps = null;
  return Math.round(middle) > SLOW_FRAME_MS;
}

function film(picture, now, solids) {
  if (!began) begin(now);
  let t = (now - began) / 1000;
  if (t >= TOTAL_S || slow(now, t)) {
    finish();
    return false;
  }
  // the towers wait for their mesh
  if (!solids && t > RISE_S) {
    began = now - RISE_S * 1000;
    t = RISE_S;
  }
  const sizes = measure(picture.above);
  const camera = cameraAt(t, sizes.phone);
  const { items, fog } = picture;
  const [robot] = items;
  items.length = 0;
  if (t > RISE_S && t < DOLLY_S[1]) items.push(fieldAt(t, sizes, camera, solids.get('tower')));
  Object.assign(fog, lightAt(t, sizes, camera));
  // the menu's fog comes up as the camera pushes in, and its robot as the seal lands
  fog.amount *= smoothstep(...DOLLY_S, t);
  const risen = robot && t >= ROBOT_S[0] ? lerp(ROBOT_GAIN_FROM, 1, along(ROBOT_S, t)) : 0;
  fog.well *= risen;
  if (risen) {
    robot.gain *= risen;
    robot.view.yawDeg = 0;
    items.push(robot);
  }
  if (t >= LETTERS_S[0]) items.push(sealAt(t, sizes, solids.get('seal')));
  skip.hidden = t < SKIP_S || t >= GLIDE_S[0];
  if (t >= GLIDE_S[0]) root.style.setProperty('--menu-in', along(GLIDE_S, t) ** 2);
  return true;
}

const listening = new AbortController();
const watcher = new MutationObserver(() => {
  if (!root.classList.contains('boot')) end();
});

function finish() {
  listening.abort();
  watcher.disconnect();
  root.style.removeProperty('--menu-in');
  skip.hidden = true;
  root.classList.remove('boot');
}

function end() {
  finish();
  direct(null);
}

function listen() {
  const options = { capture: true, signal: listening.signal };
  for (const [target, type] of [
    [window, 'click'],
    [window, 'hashchange'],
    [reducedMotion, 'change'],
    [canvas, 'webglcontextlost'],
    [document, 'artgone'],
  ]) {
    target.addEventListener(type, end, options);
  }
  addEventListener(
    'keydown',
    event => {
      // it does nothing else on the page
      event.stopPropagation();
      end();
    },
    options,
  );
  watcher.observe(root, { attributes: true, attributeFilter: ['class'] });
}

// if this file came too late, html.boot is gone and the menu is on the screen
if (root.classList.contains('boot')) {
  if (direct(film)) listen();
  else finish();
}
