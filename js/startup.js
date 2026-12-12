// The startup: about five seconds in the art's lit squares, on a first landing at the home
// address. Fog gathers; six towers rise through it, one for each role or degree, a storey for each
// calendar month, among fourteen plinths for the works; the fog clears to the seal, and the seal
// lands in the top band as the menu comes up. The gate in index.html sets html.boot, and the film
// plays on the art's own canvas (CONSOLE.direct, js/console-art.js) until it is over, a key or a
// press ends it, or its first frames run slow.
(() => {
  'use strict';

  const root = document.documentElement;
  const C = window.CONSOLE;
  if (!root.classList.contains('boot') || !C || !C.direct) return;

  // the film, in seconds
  const TOTAL_S = 5.2;
  const FOG_IN_S = [0.2, 1.2];
  const RISE_S = 0.6;
  const STOREY_S = 0.03;
  const PLINTH_STEP_S = 0.065;
  const SKIP_S = 1;
  const DRIFT_S = [0.2, 2.6];
  const CRANE_S = [0.6, 2.6];
  // the camera pushes into the fog, which thickens over the towers; then the fog holds
  const DOLLY_S = [2.6, 3.05];
  // the H and the L clear first, then the fog clears outward as the seal's disc takes the light
  const LETTERS_S = [3.45, 3.7];
  const CLEAR_S = [3.62, 4.3];
  const DISC_S = [3.68, 4.15];
  const FOG_OUT_S = [4.05, 4.3];
  const GLIDE_S = [4.6, 5.2];
  // the Go2 rises from here, or from when the seal has left its box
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
  const FOV_DEG = 50;
  // a phone's lens is wider, turned a little right and tilted up
  const PHONE_FOV_DEG = 66;
  const PHONE_TURN_DEG = 3;
  const PHONE_TILT_DEG = 2.5;
  // the lattice's fog of depth starts at 0.85 of this distance
  const FOCUS = 100;
  const DEG = Math.PI / 180;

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

  // thick, the fog's cloud has its gaps filled this far; the fog glows, at its most when thick,
  // and by this share of that before
  const THICK_FILL = 0.5;
  const FOG_GLOW = 1.8;
  const THIN_GLOW_SHARE = 0.5;
  // the fog's clearing has an edge this share of its radius wide, up to this many px
  const EDGE_SHARE = 0.15;
  const MOST_EDGE_PX = 80;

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
  const skip = document.querySelector('.boot-cover .skip');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = value => Math.min(1, Math.max(0, value));
  const lerp = (from, to, share) => from + (to - from) * share;
  const along = ([from, to], t) => clamp((t - from) / (to - from));
  const smooth = value => value * value * (3 - 2 * value);
  // slow away, slow to land, and on the last frame within a hair of the end
  const eased = share => (share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2);
  const forward = deg => [Math.sin(deg * DEG), -Math.cos(deg * DEG)];

  // a form's place on the ground, on the grid, from where it stands across and deep
  function standing(across, deep) {
    const [fx, fz] = forward(DRIFT_DEG[1]);
    const x = (deep - ORBIT) * fx - across * fz;
    const z = (deep - ORBIT) * fz + across * fx;
    return [Math.round(x / GRID) * GRID, Math.round(z / GRID) * GRID];
  }

  // every storey and every plinth, a place each for the lattice's unit box: when it starts to
  // rise and for how long, how high it stands, and its box, which grows as it rises
  const today = new Date();
  const forms = [];
  for (const { from, to, at } of TOWERS) {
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
  }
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
  const seal = {
    mesh: null,
    rect: { x: 0, y: 0, w: 0, h: 0 },
    view: { yawDeg: 0, pitchDeg: 0, distance: 0, fovDeg: 0 },
    gain: 0,
    settled: false,
  };
  const cleared = new Float32Array(4);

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
  let robotFrom = 0;

  function begin(picture, now, solids) {
    stage = picture;
    began = now;
    lastFrame = now;
    field.mesh = solids.get('tower');
    seal.mesh = solids.get('seal');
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

  // the towers and plinths as far as they have risen, through the camera of that moment, going
  // dark as the camera pushes into the fog
  function fieldAt(t) {
    const drift = along(DRIFT_S, t);
    const turn = lerp(DRIFT_DEG[0], DRIFT_DEG[1], drift * (2 - drift));
    const [fx, fz] = forward(turn + (phone ? PHONE_TURN_DEG : 0));
    const crane = smooth(along(CRANE_S, t));
    const dolly = Math.pow(along(DOLLY_S, t), 2.2);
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
    target[0] = eye[0] + FOCUS * Math.cos(tilt) * fx;
    target[1] = eye[1] + FOCUS * Math.sin(tilt);
    target[2] = eye[2] + FOCUS * Math.cos(tilt) * fz;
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

  // the seal where it is held, and from there into the band's slot as it stands on the page. It
  // moves across a little ahead of up, so that it comes up into the slot clear of the name beside
  // it; it keeps its letters through the first of the way and is the slot's size before it lands
  function sealAt(t) {
    const glide = along(GLIDE_S, t);
    const across = eased(Math.min(1, ACROSS_LEAD * glide));
    const up = eased(glide);
    const box = slot.getBoundingClientRect();
    const legible = LEGIBLE_SHARE * hold.w;
    const late = along(SHRINK_AT, glide);
    const side =
      glide < SHRINK_AT[0]
        ? lerp(hold.w, legible, glide / SHRINK_AT[0])
        : lerp(legible, box.width, late ** 3 * (10 + late * (6 * late - 15)));
    const { rect } = seal;
    rect.x = lerp(hold.x + hold.w / 2, box.left + box.width / 2 - corner.left, across) - side / 2;
    rect.y = lerp(hold.y + hold.h / 2, box.top + box.height / 2 - corner.top, up) - side / 2;
    rect.w = side;
    rect.h = side;
    seal.gain = SEAL_GAIN * smooth(along(DISC_S, t));
    seal.settled = t >= DISC_S[1] && !glide;
    return seal;
  }

  // the fog of the whole field: gathering, thick over the towers, then cleared from the seal
  // outward, first from its letters
  function fogAt(t, fog) {
    const letters = smooth(along(LETTERS_S, t));
    const disc = (DISC_SHARE * hold.w) / 2;
    const radius = lerp(1.1 * disc * letters, reach + MOST_EDGE_PX, along(CLEAR_S, t) ** 1.6);
    cleared[0] = hold.x + hold.w / 2;
    cleared[1] = hold.y + hold.h / 2;
    cleared[2] = radius;
    cleared[3] = Math.max(1, Math.min(EDGE_SHARE * radius, MOST_EDGE_PX));
    fog.cleared = cleared;
    fog.field = smooth(along(FOG_IN_S, t)) * (1 - smooth(along(FOG_OUT_S, t)));
    fog.filled = THICK_FILL * smooth(along(DOLLY_S, t));
    fog.glow = FOG_GLOW * fog.field * lerp(THIN_GLOW_SHARE, 1, smooth(along(DOLLY_S, t)));
  }

  // whether two boxes stand clear of one another, the second drawn in by a margin on each side
  function apart(a, b, margin) {
    return (
      a.x + a.w <= b.x + margin * b.w ||
      a.x >= b.x + (1 - margin) * b.w ||
      a.y + a.h <= b.y + margin * b.h ||
      a.y >= b.y + (1 - margin) * b.h
    );
  }

  // one frame of the film in the picture the art has drawn for the menu: its pool's fog, which
  // comes in under the thick fog and is what the clearing leaves, and its Go2, which rises at the
  // end, once the seal has left its box, standing at rest
  function film(picture, now, solids) {
    if (!stage) begin(picture, now, solids);
    const t = (now - began) / 1000;
    if (t >= TOTAL_S || slow(now, t)) {
      finish();
      return false;
    }
    measure(picture);
    const { items, fog } = picture;
    const robot = items[0];
    items.length = 0;
    if (t > RISE_S && t < DOLLY_S[1]) items.push(fieldAt(t));
    fogAt(t, fog);
    fog.amount *= smooth(along(DOLLY_S, t));
    if (t >= LETTERS_S[0]) sealAt(t);
    // a solid fills at most FILL of its box
    const margin = (1 - window.SOLIDS.FILL) / 2;
    if (robot && !robotFrom && t >= ROBOT_S && apart(seal.rect, robot.rect, margin)) robotFrom = t;
    const risen = robotFrom ? lerp(ROBOT_GAIN_FROM, 1, (t - robotFrom) / (TOTAL_S - robotFrom)) : 0;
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
  ];

  // the page as the film leaves it, whatever ended it: the menu
  function finish() {
    removeEventListener('keydown', onKey, true);
    for (const [target, type] of ENDINGS) target.removeEventListener(type, end, true);
    watcher.disconnect();
    if (stage) {
      stage.fog.field = 0;
      stage.fog.filled = 0;
      stage.fog.glow = 0;
      stage.fog.cleared = null;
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
