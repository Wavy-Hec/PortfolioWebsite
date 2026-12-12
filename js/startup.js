// The startup: five seconds of the art on a first landing at the home address, which the gate in
// index.html's head lets play on the art's own canvas (CONSOLE.direct, js/console-art.js). His
// record rises out of a lit fog, the fog clears to his seal, and the seal lands in the top band.
(() => {
  'use strict';

  const root = document.documentElement;
  const C = window.CONSOLE;
  if (!root.classList.contains('boot') || !C || !C.direct) return;

  // the film, in seconds
  const TOTAL_S = 5.2;
  const FOG_IN_S = [0.2, 1.2];
  // each footprint lights in the order its record began, flares, and keeps a softer glow
  const FOOT_S = 0.3;
  const FOOT_STEP_S = 0.05;
  const FLARE_S = 0.12;
  const FLARE_FADE_S = 0.3;
  const RISE_S = 0.6;
  const STOREY_S = 0.03;
  const PLINTH_STEP_S = 0.065;
  const SKIP_S = 1;
  const DRIFT_S = [0.2, 2.6];
  const CRANE_S = [0.6, 2.6];
  // the camera pushes into the fog, and the light spreads into one cloud round the seal's place
  const DOLLY_S = [2.6, 3.05];
  const SPREAD_S = [2.75, 3.05];
  // the H and the L clear first, then the fog clears outward as the seal's disc takes the light
  const LETTERS_S = [3.45, 3.7];
  const CLEAR_S = [3.62, 4.3];
  const DISC_S = [3.68, 4.15];
  const FOG_OUT_S = [4.05, 4.3];
  const GLIDE_S = [4.6, 5.2];
  const ROBOT_S = 4.9;
  // frames further apart than this through the first half second end the film
  const TRIAL_S = 0.5;
  const SLOW_FRAME_MS = 20;

  // the camera stands ORBIT from a pivot deep in the field and drifts round it; a storey is 1 high
  const DRIFT_DEG = [31, 36];
  const ORBIT = 82;
  const GRID = 6;
  const EYE_UP = [2, 3];
  const TILT_DEG = [2, 9];
  const DOLLY = 26;
  const DOLLY_UP = 0.7;
  const DOLLY_TILT_DEG = 1;
  // the push starts slowly: its share of the way is raised to this power
  const DOLLY_EASE = 2.2;
  const FOV_DEG = 50;
  // a phone's lens is wider, turned a little right and tilted up
  const PHONE_FOV_DEG = 66;
  const PHONE_TURN_DEG = 3;
  const PHONE_TILT_DEG = 2.5;
  // the lattice's fog of depth starts at 0.85 of this distance
  const FOCUS = 100;
  const DEG = Math.PI / 180;

  // the one light: a low band of glowing haze behind the field, fixed in the world at this heading
  // and height, its spread each way, and its light at its core; a form before it lets this through
  const LAMP_DEG = [42.5, 7];
  const LAMP_SPREAD_DEG = [40, 8];
  const LAMP_LIGHT = 0.46;
  const THROUGH_FORM = 0.2;
  // the haze thins with the angle from the horizon, as this many radians over it
  const HAZE_RAD = 0.035;
  // a footprint lights the floor's fog this high, as wide as this share of its tower, at this
  // light, fainter by half this far away, and keeps this share of it once it has flared
  const FOOT_HIGH = 0.8;
  const FOOT_WIDTH = 0.75;
  const FOOT_LIGHT = 0.85;
  const FOOT_FAR = 110;
  const FOOT_KEPT = 0.4;
  // held, the light is a cloud round the seal, its radii these shares of the window's shorter
  // side, at this light everywhere and this more at its core
  const HOLD_RADII = [0.45, 0.27];
  const HOLD_LIGHT = [0.04, 0.4];

  // one tower for each role or degree with both its dates, in the order they began, each from its
  // first month to its last, and where it stands from the camera at the end of its drift: across,
  // deep, wide, long
  const TOWERS = [
    // B.S. Computer Science, UTRGV
    { from: [2020, 8], to: [2024, 5], at: [-40, 104, 10, 10] },
    // Machine Intelligence Lab, UTRGV
    { from: [2023, 1], to: [2026, 8], at: [34, 128, 9, 11] },
    // University of California, Riverside
    { from: [2023, 6], to: [2023, 8], at: [-50, 80, 9, 8] },
    // teaching at UTRGV, still growing
    { from: [2024, 1], to: null, at: [-4, 70, 9, 9] },
    // Idaho National Laboratory
    { from: [2025, 5], to: [2026, 6], at: [22, 48, 10, 9] },
    // Air Force Research Laboratory
    { from: [2026, 5], to: [2026, 8], at: [-14, 38, 9, 9] },
  ];
  // the fourteen works, as low plinths among the towers: across, deep, wide, long, storeys
  const PLINTHS = [
    [-17, 26, 8, 6, 2.5],
    [18, 28, 7, 7, 3],
    [6, 44, 8, 6, 3],
    [-30, 56, 9, 7, 3.5],
    [40, 62, 8, 7, 2.5],
    [16, 66, 7, 7, 3.5],
    [-18, 88, 9, 8, 3],
    [54, 96, 10, 8, 3.5],
    [8, 100, 8, 7, 2.5],
    [-64, 118, 10, 9, 3.5],
    [22, 112, 8, 7, 3],
    [-30, 140, 10, 8, 3.5],
    [64, 150, 9, 8, 3],
    [-6, 160, 10, 7, 3],
  ];
  // a storey fills this much of its height, which leaves a floor line under the next
  const STOREY_FILL = 0.8;
  // no form is brighter than this, under the bright tier's lowest dithered threshold
  const FORM_CEILING = 0.56;
  const FORM_GAIN = 0.55;
  // every other year of a tower is a shade down, and the storey a tower is still growing
  const ODD_YEAR_GAIN = 0.86;
  const GROWING_GAIN = 0.6;
  // the fog's clearing has an edge this share of its radius wide, up to this many px, and runs
  // out slowly at first: its share of the way is raised to this power
  const EDGE_SHARE = 0.15;
  const MOST_EDGE_PX = 80;
  const CLEAR_EASE = 1.6;

  // the seal is held this wide, in the middle of the window and this far down it
  const SEAL_REM = 8;
  const PHONE_SEAL_REM = 6;
  const SEAL_DOWN = 0.46;
  const PHONE_SEAL_DOWN = 0.43;
  // the disc's share of the symbol's box in index.html, which the band's slot is
  const DISC_SHARE = 60 / 64;
  // gliding, it keeps this share of its width while its letters still read, then comes down to the
  // slot's size between these shares of the glide; and it is this much ahead across
  const LEGIBLE_SHARE = 0.78;
  const SHRINK_AT = [0.4, 0.85];
  const ACROSS_LEAD = 1.15;
  // lit so that its face stays in mid squares and the rim toward the light is bright
  const SEAL_GAIN = 1.2;
  const ROBOT_GAIN_FROM = 0.15;

  const canvas = document.querySelector('canvas.lattice');
  const menu = document.querySelector('section.screen[data-route=""]');
  const slot = document.getElementById('seal-slot');
  const skip = document.querySelector('.boot-skip');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = value => Math.min(1, Math.max(0, value));
  const lerp = (from, to, share) => from + (to - from) * share;
  const along = ([from, to], t) => clamp((t - from) / (to - from));
  const smooth = value => value * value * (3 - 2 * value);
  const smoother = value => value ** 3 * (10 + value * (6 * value - 15));
  // slow away, slow to land, and on the last frame within a hair of the end
  const eased = share => (share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2);
  const forward = deg => [Math.sin(deg * DEG), -Math.cos(deg * DEG)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  // a form's place on the ground, on the grid, from where it stands across and deep
  function standing(across, deep) {
    const [fx, fz] = forward(DRIFT_DEG[1]);
    const x = (deep - ORBIT) * fx - across * fz;
    const z = (deep - ORBIT) * fz + across * fx;
    return [Math.round(x / GRID) * GRID, Math.round(z / GRID) * GRID];
  }

  // every storey and every plinth, a place each for the lattice's unit box: when it starts to
  // rise and for how long, how high it stands, and its box, which grows as it rises; and each
  // tower's footprint, when it lights
  const today = new Date();
  const forms = [];
  const footprints = TOWERS.map(({ from, to, at }, i) => {
    const [across, deep, wide, long] = at;
    const [x, z] = standing(across, deep);
    const last = to || [today.getFullYear(), today.getMonth() + 1];
    const storeys = (last[0] - from[0]) * 12 + last[1] - from[1] + 1;
    for (let k = 0; k < storeys; k++) {
      const shade = Math.floor(k / 12) % 2 ? ODD_YEAR_GAIN : 1;
      forms.push({
        from: RISE_S + k * STOREY_S,
        span: STOREY_S,
        base: k,
        high: STOREY_FILL,
        place: {
          at: [x, 0, z],
          size: [wide, 0, long],
          gain: !to && k === storeys - 1 ? shade * GROWING_GAIN : shade,
        },
      });
    }
    return { at: [x, FOOT_HIGH, z], wide, from: FOOT_S + i * FOOT_STEP_S };
  });
  PLINTHS.forEach(([across, deep, wide, long, storeys], k) => {
    const [x, z] = standing(across, deep);
    forms.push({
      // one after another, in an order that crosses the field
      from: RISE_S + ((5 * k) % PLINTHS.length) * PLINTH_STEP_S,
      span: storeys * STOREY_S,
      base: 0,
      high: storeys,
      place: { at: [x, 0, z], size: [wide, 0, long], gain: 1 },
    });
  });

  const field = {
    mesh: null,
    rect: { x: 0, y: 0, w: 0, h: 0 },
    view: { eye: [0, 0, 0], target: [0, 0, 0], fovDeg: 0 },
    places: [],
    gain: 0,
    ceiling: FORM_CEILING,
    settled: false,
  };
  // the way the camera looks, its across and up, and its heading along the ground
  const lens = { ahead: [0, 0, 0], across: [0, 0, 0], up: [0, 0, 0], heading: [0, 0, 0] };
  const seal = {
    mesh: null,
    rect: { x: 0, y: 0, w: 0, h: 0 },
    view: { yawDeg: 0, pitchDeg: 0, distance: 0, fovDeg: 0 },
    gain: 0,
    settled: false,
  };
  const light = {
    horizon: new Float32Array(3),
    lamp: new Float32Array(4),
    lampLight: new Float32Array(3),
    feet: new Float32Array(4 * TOWERS.length),
    cleared: new Float32Array(4),
  };

  // the picture the film plays in and when it began; then the window as the last frame found it:
  // the canvas's corner, where the seal is held, and how far the fog has to clear
  let stage = null;
  let began = 0;
  let phone = false;
  let corner = null;
  const hold = { x: 0, y: 0, w: 0, h: 0 };
  let reach = 0;
  // the gaps between the frames of the first half second
  let trial = [];
  let lastFrame = 0;

  function begin(picture, now) {
    stage = picture;
    began = now;
    lastFrame = now;
    seal.view.fovDeg = window.SOLIDS.FOV_DEG;
    // face on, the seal's disc is 1 across: here its disc is the symbol's in the box
    seal.view.distance = 1 / (2 * Math.tan((seal.view.fovDeg / 2) * DEG) * DISC_SHARE);
    dispatchEvent(new Event('startupdrawn'));
    try {
      localStorage.setItem('startup-seen', String(Date.now()));
    } catch {
      // where storage fills up the film may play again
    }
  }

  // the window is measured for every frame, so that the film stays with it if it changes
  function measure(picture) {
    phone = C.PHONE.matches;
    corner = canvas.getBoundingClientRect();
    const { pitch } = window.LATTICE.table(devicePixelRatio, corner.width);
    // the film has the canvas under the top band's rows
    const band = (picture.above * pitch) / devicePixelRatio;
    field.rect.y = band;
    field.rect.w = corner.width;
    field.rect.h = corner.height - band;
    field.view.fovDeg = phone ? PHONE_FOV_DEG : FOV_DEG;
    const rem = parseFloat(getComputedStyle(root).fontSize);
    const side = (phone ? PHONE_SEAL_REM : SEAL_REM) * rem;
    hold.x = innerWidth / 2 - side / 2 - corner.left;
    hold.y = innerHeight * (phone ? PHONE_SEAL_DOWN : SEAL_DOWN) - side / 2 - corner.top;
    hold.w = side;
    hold.h = side;
    reach = Math.hypot(corner.width, corner.height);
  }

  // whether the frames of the first half second came too far apart, asked once it is over
  function slow(now, t) {
    if (!trial) return false;
    if (t < TRIAL_S) {
      if (now > lastFrame) trial.push(now - lastFrame);
      lastFrame = now;
      return false;
    }
    const gaps = trial.sort((a, b) => a - b);
    trial = null;
    return Math.round(gaps[gaps.length >> 1]) > SLOW_FRAME_MS;
  }

  // the camera of a moment: drifting round, craning up, then pushing into the fog
  function cameraAt(t) {
    const drift = along(DRIFT_S, t);
    const turn = lerp(DRIFT_DEG[0], DRIFT_DEG[1], drift * (2 - drift));
    const [fx, fz] = forward(turn + (phone ? PHONE_TURN_DEG : 0));
    const crane = smooth(along(CRANE_S, t));
    const dolly = along(DOLLY_S, t) ** DOLLY_EASE;
    const up = lerp(lerp(EYE_UP[0], EYE_UP[1], crane), DOLLY_UP, dolly);
    const tilt =
      lerp(
        lerp(TILT_DEG[0], TILT_DEG[1], crane) + (phone ? PHONE_TILT_DEG : 0),
        DOLLY_TILT_DEG,
        dolly,
      ) * DEG;
    const { eye, target } = field.view;
    eye[0] = (DOLLY * dolly - ORBIT) * fx;
    eye[1] = up;
    eye[2] = (DOLLY * dolly - ORBIT) * fz;
    lens.ahead = [Math.cos(tilt) * fx, Math.sin(tilt), Math.cos(tilt) * fz];
    lens.across = [-fz, 0, fx];
    lens.up = [-Math.sin(tilt) * fx, Math.cos(tilt), -Math.sin(tilt) * fz];
    lens.heading = [fx, 0, fz];
    for (let k = 0; k < 3; k++) target[k] = eye[k] + FOCUS * lens.ahead[k];
  }

  // the lens's focal length in CSS px
  const focal = () => field.rect.h / 2 / Math.tan((field.view.fovDeg / 2) * DEG);

  // where a way from the eye meets the picture, in CSS px from the canvas's corner, and how far
  // ahead of the lens it runs
  function sight(way) {
    const { rect } = field;
    const ahead = dot(way, lens.ahead);
    return [
      rect.x + rect.w / 2 + (focal() * dot(way, lens.across)) / ahead,
      rect.y + rect.h / 2 - (focal() * dot(way, lens.up)) / ahead,
      ahead,
    ];
  }

  // the towers and plinths as far as they have risen, going dark as the camera pushes into the fog
  function fieldAt(t) {
    field.gain = FORM_GAIN * (1 - smooth(along(DOLLY_S, t)));
    field.places.length = 0;
    for (const { from, span, base, high, place } of forms) {
      const risen = high * clamp((t - from) / span);
      if (!risen) continue;
      place.size[1] = risen;
      place.at[1] = base + risen / 2;
      field.places.push(place);
    }
    return field;
  }

  // a footprint's light, from when it lights: up over its flare, then down to what it keeps
  function flare(since) {
    if (since <= 0) return 0;
    if (since < FLARE_S) return smooth(since / FLARE_S);
    return FOOT_KEPT + (1 - FOOT_KEPT) * Math.exp(-(since - FLARE_S) / FLARE_FADE_S);
  }

  // the seal where it is held, and from there into the band's slot as it stands on the page,
  // across a little ahead of up so that it comes in clear of the name, its letters kept a while
  function sealAt(t) {
    const glide = along(GLIDE_S, t);
    const across = eased(Math.min(1, ACROSS_LEAD * glide));
    const up = eased(glide);
    const box = slot.getBoundingClientRect();
    const legible = LEGIBLE_SHARE * hold.w;
    const side =
      glide < SHRINK_AT[0]
        ? lerp(hold.w, legible, glide / SHRINK_AT[0])
        : lerp(legible, box.width, smoother(along(SHRINK_AT, glide)));
    const { rect } = seal;
    rect.x = lerp(hold.x + hold.w / 2, box.left + box.width / 2 - corner.left, across) - side / 2;
    rect.y = lerp(hold.y + hold.h / 2, box.top + box.height / 2 - corner.top, up) - side / 2;
    rect.w = side;
    rect.h = side;
    seal.gain = SEAL_GAIN * smooth(along(DISC_S, t));
    seal.settled = t >= DISC_S[1] && !glide;
    return seal;
  }

  // the fog of the whole field: a haze thickest along the horizon, lit by the band behind the
  // field and by the footprints; in the push the light spreads into one cloud round the seal, and
  // then the fog clears from the seal outward, first from its letters
  function fogAt(t, fog) {
    const shown = smooth(along(FOG_IN_S, t)) * (1 - smooth(along(FOG_OUT_S, t)));
    const spread = smooth(along(SPREAD_S, t));
    const middle = [hold.x + hold.w / 2, hold.y + hold.h / 2];
    const [yaw, height] = LAMP_DEG.map(deg => deg * DEG);
    const [x, y] = sight([
      Math.sin(yaw) * Math.cos(height),
      Math.sin(height),
      -Math.cos(yaw) * Math.cos(height),
    ]);
    const spreadPx = LAMP_SPREAD_DEG.map(deg => focal() * Math.tan(deg * DEG));
    const { horizon, lamp, lampLight, feet, cleared } = light;
    horizon[0] = sight(lens.heading)[1];
    horizon[1] = HAZE_RAD * focal();
    horizon[2] = spread;
    lamp[0] = lerp(x, middle[0], spread);
    lamp[1] = lerp(y, middle[1], spread);
    const side = Math.min(innerWidth, innerHeight);
    lamp[2] = lerp(spreadPx[0], HOLD_RADII[0] * side, spread);
    lamp[3] = lerp(spreadPx[1], HOLD_RADII[1] * side, spread);
    lampLight[0] = shown * HOLD_LIGHT[0] * spread;
    lampLight[1] = shown * lerp(LAMP_LIGHT, HOLD_LIGHT[1], spread);
    lampLight[2] = lerp(THROUGH_FORM, 1, spread);
    const { eye } = field.view;
    footprints.forEach(({ at, wide, from }, k) => {
      const [fx, fy, ahead] = sight(at.map((value, axis) => value - eye[axis]));
      const lit = flare(t - from) * (1 - spread);
      const width = (FOOT_WIDTH * wide * focal()) / ahead;
      feet.set([fx, fy, width, (lit * FOOT_LIGHT) / (1 + ahead / FOOT_FAR)], 4 * k);
    });
    const letters = smooth(along(LETTERS_S, t));
    const disc = (DISC_SHARE * hold.w) / 2;
    const radius = lerp(
      1.1 * disc * letters,
      reach + MOST_EDGE_PX,
      along(CLEAR_S, t) ** CLEAR_EASE,
    );
    cleared[0] = middle[0];
    cleared[1] = middle[1];
    cleared[2] = radius;
    cleared[3] = Math.max(1, Math.min(EDGE_SHARE * radius, MOST_EDGE_PX));
    Object.assign(fog, light);
    fog.field = shown;
    fog.glow = 1;
  }

  // one frame of the film in the picture the art has drawn for the menu: its pool's fog, which
  // comes in under the field's and is what the clearing leaves, and its Go2, which rises at the end
  function film(picture, now, solids) {
    if (!stage) begin(picture, now);
    let t = (now - began) / 1000;
    if (t >= TOTAL_S || slow(now, t)) {
      finish();
      return false;
    }
    if (!field.mesh && solids) {
      field.mesh = solids.get('tower');
      seal.mesh = solids.get('seal');
    }
    // the fog plays from the first frame, and the film holds where the towers rise until they come
    if (!field.mesh && t > RISE_S) {
      began = now - RISE_S * 1000;
      t = RISE_S;
    }
    measure(picture);
    cameraAt(t);
    const { items, fog } = picture;
    const robot = items[0];
    items.length = 0;
    if (t > RISE_S && t < DOLLY_S[1]) items.push(fieldAt(t));
    fogAt(t, fog);
    fog.amount *= smooth(along(DOLLY_S, t));
    if (t >= LETTERS_S[0]) sealAt(t);
    const risen =
      robot && t >= ROBOT_S ? lerp(ROBOT_GAIN_FROM, 1, along([ROBOT_S, TOTAL_S], t)) : 0;
    fog.well *= risen;
    if (risen) {
      robot.gain *= risen;
      robot.view.yawDeg = 0;
      items.push(robot);
    }
    if (t >= LETTERS_S[0]) items.push(seal);
    if (t >= SKIP_S) skip.hidden = false;
    // the words come up slowly at first, while the seal still stands over them
    if (t >= GLIDE_S[0]) menu.style.opacity = along(GLIDE_S, t) ** 2;
    return true;
  }

  const ENDINGS = [
    [window, 'click'],
    [window, 'hashchange'],
    [calm, 'change'],
    [canvas, 'webglcontextlost'],
  ];

  // the page as the film leaves it, whatever ended it: the menu
  function finish() {
    removeEventListener('keydown', onKey, true);
    for (const [target, type] of ENDINGS) target.removeEventListener(type, end, true);
    watcher.disconnect();
    if (stage) {
      stage.fog.field = 0;
      stage.fog.glow = 0;
    }
    menu.style.opacity = '';
    skip.hidden = true;
    root.classList.remove('boot');
  }

  function end() {
    finish();
    C.direct(null);
  }

  // the key that ends the film does nothing else on the page
  function onKey(event) {
    event.stopPropagation();
    end();
  }

  // the gate takes html.boot away where the first frame is late
  const watcher = new MutationObserver(() => {
    if (!root.classList.contains('boot')) end();
  });

  addEventListener('keydown', onKey, true);
  for (const [target, type] of ENDINGS) target.addEventListener(type, end, true);
  watcher.observe(root, { attributes: true, attributeFilter: ['class'] });
  // where the art has no lattice there is no film
  if (!C.direct(film)) finish();
})();
