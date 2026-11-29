// The art's stage: one lattice canvas behind the screens, drawing what js/console-scenes.js lays
// out for the screen shown, with one clock for what moves by itself and the squares' light for
// what answers a press. CONSOLE.paused() and CONSOLE.setPaused(on) hold the clock.
(() => {
  'use strict';

  const S = window.SUMI;
  const C = window.CONSOLE;
  const canvas = document.querySelector('canvas.lattice');
  if (!C || !canvas) return;

  const REST_GAIN = 0.6;
  const LIT_GAIN = 1;
  const TURN_DEG_PER_S = 10;
  const ROCK_S = 12;
  // the turn and the rock ease in from rest
  const EASE_IN_S = 0.6;
  // the screens' own fade (js/console.js), which the light follows down and up
  const SCREEN_OUT_MS = 150;
  const SCREEN_IN_MS = 250;
  // coming up, the fog is whole by this level and the objects start to light from this one
  const FOG_WHOLE_AT = 0.5;
  const OBJECTS_FROM = 0.3;
  // an object rises as its mesh lands, and leaves as the demo of its save comes in
  const MESH_IN_MS = 250;
  const DEMO_OUT_MS = 150;
  // what follows the selection closes on it with this time constant, and is there this near it
  const FOLLOW_MS = 55;
  const ARRIVED = 0.03;
  const FOG_AMOUNT = 1;
  const MOST_DEVICE_PX = 4096;
  const PAUSED_KEY = 'ambient-paused';
  // the address js/solids.js fetches, so that the browser answers it from this request
  const SOLIDS_FILE = 'media/solids.bin?v=2';
  const SCRIPTS = ['js/lattice.js?v=1', 'js/solids.js?v=1', 'js/console-scenes.js?v=1'];

  const scroller = document.getElementById('main');
  const pause = document.querySelector('.band.bottom .pause');

  // the light of the whole canvas through a screen change: down from where it stood to 0 as the
  // old screen fades out, and up to 1 as the new one fades in
  const DARK = { from: 0, to: 0, since: 0, ms: 1 };
  const LIT = { from: 0, to: 1, since: -Infinity, ms: 1 };

  let lattice = null;
  let solids = null;
  let landed = -Infinity;
  // the screen shown: its scene, its objects as they stand, its pool from the canvas's corner
  let scene = null;
  let actors = [];
  let pool = null;
  let level = LIT;
  // when each demo drew its first frame, by its save's route
  const handed = new Map();
  let clock = 0;
  let heading = 0;
  let followed = 0;
  let rate = '';
  let paused = false;
  const picture = { items: [], fog: { amount: 0, pool: null, t: 0 } };

  const clamp = value => Math.min(1, Math.max(0, value));

  function smoothstep(from, to, value) {
    const t = clamp((value - from) / (to - from));
    return t * t * (3 - 2 * t);
  }

  // CSS's ease-in, cubic-bezier(0.42, 0, 1, 1): the curve a screen fades out on, and turned
  // about, the one it fades in on
  function easeIn(x) {
    if (x <= 0 || x >= 1) return clamp(x);
    let low = 0;
    let high = 1;
    for (let k = 0; k < 20; k++) {
      const s = (low + high) / 2;
      if (s * (1.26 + s * (0.48 - 0.74 * s)) < x) low = s;
      else high = s;
    }
    return low * low * (3 - 2 * low);
  }

  function levelAt(now) {
    const done = clamp((now - level.since) / level.ms);
    return level.to ? 1 - easeIn(1 - done) : level.from * (1 - easeIn(done));
  }

  const risenAt = now => (solids ? 1 - easeIn(1 - clamp((now - landed) / MESH_IN_MS)) : 0);

  // 1 while a save's object stands in its box, down to 0 once its demo has drawn
  function standingAt(now) {
    const since = handed.get(scene.route);
    return since === undefined ? 1 : 1 - clamp((now - since) / DEMO_OUT_MS);
  }

  // an object as it stands: its light runs from 0 at rest to 1 when chosen, and awake counts the
  // seconds it has turned or rocked since it last stood at rest
  function actorOf(object) {
    return {
      ...object,
      mesh: solids && solids.get(object.name),
      box: null,
      light: object.chosen ? 1 : 0,
      target: object.chosen ? 1 : 0,
      awake: 0,
      fitted: '',
      item: {
        mesh: null,
        rect: { x: 0, y: 0, w: 0, h: 0 },
        view: { yawDeg: 0, pitchDeg: 0, distance: 0, fovDeg: 0 },
        gain: 0,
        settled: false,
      },
    };
  }

  // an actor's lens: its mesh from its own pitch, far enough to fill its box through its rock,
  // or through its whole turn
  function aim(actor) {
    const { box, item } = actor;
    if (!actor.mesh || !box) return;
    const fit = box.w + ' x ' + box.h;
    if (item.mesh && actor.fitted === fit) return;
    actor.fitted = fit;
    item.mesh = actor.mesh;
    item.view.pitchDeg = actor.mesh.pitchDeg;
    item.view.fovDeg = window.SOLIDS.FOV_DEG;
    item.view.distance = window.SOLIDS.distance(actor.mesh, box.w, box.h, actor.turns);
  }

  // the canvas's box, set from whole device pixels so that its store is exactly its box: held
  // between the bands where the screen fits or holds its art still, else riding with the screen,
  // as tall as it; then the scene is measured from the canvas's corner and one frame drawn
  function layout() {
    if (!lattice) return;
    const dpr = devicePixelRatio;
    // layout keeps sizes to 1/64 px, so at a whole ratio the box keeps to whole CSS pixels too
    const step = Number.isInteger(dpr) ? dpr : 1;
    const whole = px => Math.floor(px / step) * step;
    const area = scroller.getBoundingClientRect();
    const content = scene.screen.getBoundingClientRect();
    const sticks = scene.sticky && getComputedStyle(scene.sticky).position === 'sticky';
    const held = sticks || content.height <= area.height + 0.5;
    // the box stays inside the scroller, clear of the bands, which do not hide it
    const top = Math.ceil((area.top * dpr) / step) * step;
    // riding, its top is this far from the scroller's own
    const inset = top / dpr - area.top;
    const width = whole(scroller.clientWidth * dpr);
    const space = whole(area.bottom * dpr - top);
    const tall = Math.min(whole((content.height - inset) * dpr), whole(MOST_DEVICE_PX));
    const height = held ? space : tall;
    canvas.style.position = held ? 'fixed' : 'absolute';
    canvas.style.top = (held ? top / dpr : inset) + 'px';
    canvas.style.width = width / dpr + 'px';
    canvas.style.height = height / dpr + 'px';

    const corner = canvas.getBoundingClientRect();
    const placed = scene.place(area);
    const fromCorner = box => box && { ...box, x: box.x - corner.left, y: box.y - corner.top };
    pool = fromCorner(placed.pool);
    actors.forEach((actor, k) => {
      actor.box = fromCorner(placed.boxes[k]);
      aim(actor);
    });
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    lattice.resize();
    draw(performance.now());
  }

  // whether an actor turns, rocks, or is on its way between rest and chosen
  const moves = actor =>
    actor.turns || (actor.rocks && actor.target === 1) || actor.light !== actor.target;

  const rockOf = actor =>
    window.SOLIDS.ROCK_DEG *
    smoothstep(0, EASE_IN_S, actor.awake) *
    Math.sin((2 * Math.PI * actor.awake) / ROCK_S);

  function draw(now) {
    const up = Math.min(levelAt(now), standingAt(now));
    const lit = Math.min(up, risenAt(now));
    const { items, fog } = picture;
    items.length = 0;
    // an object that is off is left out, since even unlit it would cut its shape from the fog
    for (const actor of up ? actors : []) {
      const { box, item } = actor;
      if (!item.mesh || !box) continue;
      const grown = actor.grows * actor.light;
      item.rect.x = box.x - (grown * box.w) / 2;
      item.rect.y = box.y - (grown * box.h) / 2;
      item.rect.w = box.w * (1 + grown);
      item.rect.h = box.h * (1 + grown);
      item.view.yawDeg = actor.turns ? heading : rockOf(actor) * actor.light;
      item.gain =
        (REST_GAIN + (LIT_GAIN - REST_GAIN) * actor.light) * smoothstep(OBJECTS_FROM, 1, lit);
      // an object that nothing moves shows its rest picture, whatever it showed on the way
      item.settled = lit === 1 && (S.REDUCED || !moves(actor));
      items.push(item);
    }
    fog.pool = pool;
    fog.amount = pool ? FOG_AMOUNT * smoothstep(0, FOG_WHOLE_AT, up) : 0;
    fog.t = clock;
    lattice.frame(picture);
  }

  // whether something still answers a press: a screen change until the new screen is lit, a mesh
  // or a demo arriving, the selection. A screen with no art has nothing to light
  function answering(now) {
    if (!actors.length && !pool) return false;
    if (!level.to || now - level.since < level.ms || now - landed < MESH_IN_MS) return true;
    if (now - handed.get(scene.route) < DEMO_OUT_MS) return true;
    return actors.some(actor => actor.light !== actor.target);
  }

  // whether something moves by itself: the fog's drift, the Go2's turn, a chosen save's rock
  function ambient(now) {
    if (paused || !standingAt(now)) return false;
    return Boolean(pool) || actors.some(actor => actor.box && moves(actor));
  }

  // asks the frame loop for the display's rate while something answers a press, for its own
  // 30 fps while something only moves by itself, and for nothing when all is still
  function pace(now) {
    let wanted = '';
    if (ambient(now)) wanted = 'steady';
    if (answering(now)) wanted = 'display';
    if (wanted === rate) return;
    rate = wanted;
    if (wanted === 'display') S.add(tick, { rate: 'display' });
    else if (wanted) S.add(tick);
    else S.remove(tick);
  }

  function wake(dt) {
    for (const actor of actors) {
      if (actor.turns || (actor.rocks && actor.target === 1)) actor.awake += dt;
      if (actor.turns) heading += TURN_DEG_PER_S * smoothstep(0, EASE_IN_S, actor.awake) * dt;
    }
  }

  function tick(dt, now) {
    if (!paused) {
      clock += dt;
      // an object holds its rest pose until it is fully lit
      if (levelAt(now) === 1 && risenAt(now) === 1) wake(dt);
    }
    const closing = 1 - Math.exp(-Math.max(0, now - followed) / FOLLOW_MS);
    followed = now;
    for (const actor of actors) {
      actor.light += (actor.target - actor.light) * closing;
      if (Math.abs(actor.target - actor.light) < ARRIVED) actor.light = actor.target;
    }
    draw(now);
    pace(now);
  }

  // after a change: the loop is asked for what now moves, and where nothing does, or nothing
  // may, one frame is drawn here
  function refresh() {
    if (!lattice) return;
    const now = performance.now();
    followed = now;
    if (S.REDUCED) {
      for (const actor of actors) actor.light = actor.target;
    } else {
      pace(now);
    }
    if (!rate) draw(now);
  }

  // a screen comes on at the dark frame of its change: its scene is laid out, then lit
  function stage(route) {
    scene = window.SCENES.of(route);
    actors = scene.objects.map(actorOf);
    level = S.REDUCED ? LIT : DARK;
    layout();
    if (S.REDUCED) return;
    level = { from: 0, to: 1, since: performance.now(), ms: SCREEN_IN_MS };
    refresh();
  }

  function landing(found) {
    solids = found;
    landed = S.REDUCED ? -MESH_IN_MS : performance.now();
    for (const actor of actors) {
      actor.mesh = solids.get(actor.name);
      aim(actor);
    }
    refresh();
  }

  // without the objects nothing is drawn: the page is left as it was before the art
  function quit() {
    S.remove(tick);
    lattice.destroy();
    lattice = null;
    canvas.hidden = true;
    pause.hidden = true;
  }

  // a new pixel ratio (zoom, another display) lays the art out again
  function watchRatio() {
    const ratio = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    ratio.addEventListener(
      'change',
      () => {
        layout();
        watchRatio();
      },
      { once: true },
    );
  }

  function begin() {
    lattice = window.LATTICE.create(canvas);
    if (!lattice) return;
    canvas.hidden = false;
    pause.hidden = S.REDUCED;
    stage(C.route());
    new ResizeObserver(() => layout()).observe(scroller);
    watchRatio();
    document.fonts.addEventListener('loadingdone', () => layout());
    window.SOLIDS.load().then(landing, quit);
  }

  // the renderer, the scenes, the objects' reader and the objects' file are asked for together
  function load() {
    const file = document.createElement('link');
    file.rel = 'preload';
    file.as = 'fetch';
    file.crossOrigin = 'anonymous';
    file.href = SOLIDS_FILE;
    document.head.append(file);
    let waiting = SCRIPTS.length;
    for (const src of SCRIPTS) {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => {
        waiting--;
        if (!waiting) begin();
      };
      document.body.append(script);
    }
  }

  const hasArt = route => route === '' || route.startsWith('work');
  let asked = false;

  function arrive(route) {
    if (lattice) {
      stage(route);
    } else if (!asked && hasArt(route)) {
      asked = true;
      load();
    }
  }

  function showPaused() {
    document.documentElement.classList.toggle('paused', paused);
    pause.firstElementChild.textContent = paused ? 'Play' : 'Pause';
  }

  C.paused = () => paused;
  C.setPaused = on => {
    paused = on;
    showPaused();
    try {
      if (on) localStorage.setItem(PAUSED_KEY, '1');
      else localStorage.removeItem(PAUSED_KEY);
    } catch {
      // where storage is blocked the choice lasts for the visit
    }
    refresh();
  };
  pause.addEventListener('click', () => C.setPaused(!paused));

  try {
    paused = localStorage.getItem(PAUSED_KEY) === '1';
  } catch {
    // blocked storage remembers nothing
  }
  showPaused();

  C.on('leaving', /^/, () => {
    const now = performance.now();
    level = { from: levelAt(now), to: 0, since: now, ms: SCREEN_OUT_MS };
    refresh();
  });
  C.on('enter', /^/, arrive);
  C.on('select', 'work', slug => {
    for (const actor of actors) {
      const chosen = actor.name === slug;
      // a save that stood at rest starts its rock from rest
      if (chosen && !actor.light) actor.awake = 0;
      actor.target = chosen ? 1 : 0;
    }
    refresh();
  });

  // a save's demo says when it has drawn its first frame, and the object in its box leaves
  document.addEventListener('demodrawn', event => {
    const { route } = event.target.closest('section.screen').dataset;
    handed.set(route, S.REDUCED ? -DEMO_OUT_MS : performance.now());
    refresh();
  });

  arrive(C.route());
})();
