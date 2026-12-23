// The art's stage: one lattice canvas behind the screens, drawing what js/console-scenes.js lays
// out for the screen shown, with one clock for what moves by itself and the squares' light for
// what answers a press. CONSOLE.paused() and CONSOLE.setPaused(on) hold the clock, and
// CONSOLE.still() says whether what moves by itself stands still, paused or at rest; a
// 'stillchange' event on the document says when that may have changed. CONSOLE.direct(film) lends
// the canvas to the startup's film (js/startup.js) before the menu's own picture. Where the art
// cannot run, or stops, the page goes to its stills (html.stills).
(() => {
  'use strict';

  const S = window.SUMI;
  const C = window.CONSOLE;
  const canvas = document.querySelector('canvas.lattice');
  if (!C || !canvas) return;

  const REST_GAIN = 0.6;
  const LIT_GAIN = 1;
  // a save at rest is never brighter than this, under the bright tier's lowest dithered threshold
  const REST_CEILING = 0.56;
  const TURN_DEG_PER_S = 10;
  const ROCK_S = 12;
  // the turn and the rock ease in from rest, the turn more slowly as the startup's film ends
  const EASE_IN_S = 0.6;
  const FILM_EASE_S = 1.2;
  // coming up, the fog is whole by this level and the objects start to light from this one
  const FOG_WHOLE_AT = 0.5;
  const OBJECTS_FROM = 0.3;
  // an object rises as its mesh lands, and leaves as the demo of its save comes in
  const MESH_IN_MS = 250;
  const DEMO_OUT_MS = 150;
  // what follows the selection closes on it with this time constant, and is there this near it
  const FOLLOW_MS = 55;
  const ARRIVED = 0.03;
  // in a pool that shows one object, the old one goes out through the tiers, then the new comes up
  const SWAP_OUT_MS = 100;
  const SWAP_IN_MS = 200;
  // under a phone's pool the canvas fades in this many rem
  const LID_FADE_REM = 1.5;
  // left alone this long, the ambient motion rests until the next key, pointer, touch or scroll
  const REST_AFTER_MS = 180000;
  const FOG_AMOUNT = 1;
  const MOST_DEVICE_PX = 4096;
  const RESIZE_MS = 150;
  // a context lost this long without coming back leaves the art for the stills
  const LOST_MS = 1000;
  // so do frames over budget: the middle gap between those it draws at the display's rate, over
  // its first second of them once its objects have landed
  const TRIAL_MS = 1000;
  const SLOW_FRAME_MS = 60;
  // the stills of the art's pools and boxes (tools/make-stills.js), and not the reel's poster
  const STILLS = '.pool .still, .slot-art .still, .save-art > picture .still, .stage .still';
  const PAUSED_KEY = 'ambient-paused';
  // the address js/solids.js fetches, so that the browser answers it from this request; these and
  // the scripts' addresses are also the ones the gate in index.html preloads for the startup
  const SOLIDS_FILE = 'media/solids.bin?v=2';
  const SCRIPTS = ['js/lattice.js?v=10', 'js/solids.js?v=3'];
  // js/lattice.js's own: the context asked for here is the one the lattice gets
  const CONTEXT = {
    alpha: false,
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
    premultipliedAlpha: false,
  };

  const root = document.documentElement;
  const scroller = document.getElementById('main');
  const pause = document.querySelector('.band.top .pause, .band.bottom .pause');
  const workStage = document.querySelector('[data-route="work"] .stage');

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
  let level = DARK;
  // when each demo drew its first frame, by its save's route
  const handed = new Map();
  // nothing shows before the lattice's programs have linked, so nothing rises before then
  let linkedAt = Infinity;
  const fromLink = at => Math.max(at, linkedAt);
  let clock = 0;
  let heading = 0;
  let turnEase = EASE_IN_S;
  let followed = 0;
  let rate = '';
  let paused = false;
  let resting = false;
  let restTimer = 0;
  let cloudFrom = null;
  // the startup's film until it is over, whether it has drawn a frame, and whether the art has
  // been sent for
  let film = null;
  let filmed = false;
  let coming = false;
  let lostTimer = 0;
  // the gaps between the lattice's frames at the display's rate, and when it last drew one, until
  // the trial has its second
  let trial = null;
  // Work's pool on a phone, on the stills: the lit save's own still
  let stageStill = null;
  const picture = {
    items: [],
    fog: { amount: 0, pool: null, t: 0, well: 0, place: new Float32Array(4), swap: 0 },
  };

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
    const done = clamp((now - fromLink(level.since)) / level.ms);
    if (!level.to) return level.from * (1 - easeIn(done));
    return 1 - (1 - level.from) * easeIn(1 - done);
  }

  const risenAt = now =>
    solids ? 1 - easeIn(1 - clamp((now - fromLink(landed)) / MESH_IN_MS)) : 0;

  // 1 while a save's object stands in its box, down to 0 once its demo has drawn
  function standingAt(now) {
    const since = handed.get(scene.route);
    return since === undefined ? 1 : 1 - clamp((now - since) / DEMO_OUT_MS);
  }

  // an object as it stands: its light runs from 0 at rest to 1 when chosen, how much of it shows
  // from 0 to 1, and awake counts the seconds it has turned or rocked since it last stood at rest
  function actorOf(object) {
    return {
      ...object,
      mesh: solids && solids.get(object.name),
      box: null,
      // how far its picture is moved to stand in the middle of its box
      shift: { x: 0, y: 0 },
      light: object.chosen || scene.solo ? 1 : 0,
      shown: object.chosen || !scene.solo ? 1 : 0,
      target: object.chosen ? 1 : 0,
      awake: 0,
      fitted: '',
      item: {
        mesh: null,
        rect: { x: 0, y: 0, w: 0, h: 0 },
        view: { yawDeg: 0, pitchDeg: 0, distance: 0, fovDeg: 0 },
        gain: 0,
        ceiling: 1,
        settled: false,
      },
    };
  }

  // an actor's lens: its mesh from its own pitch, far enough to fill its box through its rock,
  // or through its whole turn, and where it is framed, its picture moved to the box's middle
  function aim(actor) {
    const { box, item } = actor;
    if (!actor.mesh || !box) return;
    const fit = box.w + ' x ' + box.h;
    if (item.mesh && actor.fitted === fit) return;
    actor.fitted = fit;
    item.mesh = actor.mesh;
    item.view.pitchDeg = actor.mesh.pitchDeg;
    item.view.fovDeg = window.SOLIDS.FOV_DEG;
    if (actor.framed) {
      const framed = window.SOLIDS.frame(actor.mesh, box.w, box.h, actor.turns);
      item.view.distance = framed.distance;
      actor.shift = { x: -framed.dx, y: -framed.dy };
    } else {
      item.view.distance = window.SOLIDS.distance(actor.mesh, box.w, box.h, actor.turns);
    }
  }

  // the canvas's box, set from whole device pixels so that its store is exactly its box: held
  // between the bands where the screen fits or holds its art still, else riding with the screen,
  // as tall as it; then the scene is measured from the canvas's corner and one frame drawn
  function layout(now = performance.now()) {
    if (!lattice) return;
    const dpr = devicePixelRatio;
    // layout keeps sizes to 1/64 px, so at a whole ratio the box keeps to whole CSS pixels too
    const step = Number.isInteger(dpr) ? dpr : 1;
    const whole = px => Math.floor(px / step) * step;
    const area = scroller.getBoundingClientRect();
    const content = scene.screen.getBoundingClientRect();
    const placed = scene.place(area);
    const draws = placed.pool || placed.boxes.some(Boolean);
    const sticks = scene.sticky && getComputedStyle(scene.sticky).position === 'sticky';
    // on a phone the canvas holds the pool alone, down to a fade under its foot: held over Work's
    // list as a lid on the words, riding at the head of the menu or a save over them
    const foot = !film && draws && placed.foot;
    const lid = Boolean(foot && scene.lid);
    const held = film || !draws || sticks || lid || (!foot && content.height <= area.height + 0.5);
    // the box stays inside the scroller, clear of the bands, which do not hide it
    const top = Math.ceil((area.top * dpr) / step) * step;
    // riding, its top is this far from the scroller's own, in the layout's sixty-fourths of a device
    // pixel: the scroller's top comes back a hair off one, which would drop the box below its pixel
    const inset = Math.round((top - area.top * dpr) * 64) / 64 / dpr;
    const width = whole(scroller.clientWidth * dpr);
    const space = whole(area.bottom * dpr - top);
    const tall = Math.min(whole((content.height - inset) * dpr), whole(MOST_DEVICE_PX));
    let height = held ? space : tall;
    if (foot) {
      // the pool's foot from the scroller's top: a lid holds it, a head scrolls with it
      const rem = parseFloat(getComputedStyle(root).fontSize);
      const below = foot - area.top + (lid ? 0 : scroller.scrollTop) + LID_FADE_REM * rem;
      height = whole((below - inset) * dpr);
    }
    // a film has the window down to the bottom band: its canvas starts whole cells above the
    // screens' own, over the top band, so that no square moves when the menu's takes its place
    const { pitch } = window.LATTICE.table(dpr, width / dpr);
    const lead = film ? Math.ceil(top / pitch) * pitch : 0;
    height += lead;
    picture.above = lead / pitch;
    canvas.style.position = held ? 'fixed' : 'absolute';
    canvas.classList.toggle('pool-only', Boolean(foot));
    canvas.classList.toggle('lid', lid);
    canvas.style.top = (held ? (top - lead) / dpr : inset) + 'px';
    canvas.style.width = width / dpr + 'px';
    canvas.style.height = height / dpr + 'px';

    const corner = canvas.getBoundingClientRect();
    const fromCorner = box => box && { ...box, x: box.x - corner.left, y: box.y - corner.top };
    pool = fromCorner(placed.pool);
    actors.forEach((actor, k) => {
      actor.box = fromCorner(placed.boxes[k]);
      aim(actor);
    });
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    lattice.resize();
    draw(now);
  }

  // what an actor's light and its showing go to: in a pool of one object the chosen one alone shows,
  // at its full light
  const lightGoal = actor => (scene.solo ? 1 : actor.target);
  const shownGoal = actor => (scene.solo ? actor.target : 1);
  const arriving = actor => actor.light !== lightGoal(actor) || actor.shown !== shownGoal(actor);

  // whether an actor turns, rocks, or is on its way between rest and chosen
  const moves = actor => actor.turns || (actor.rocks && actor.target === 1) || arriving(actor);

  const rockOf = actor =>
    window.SOLIDS.ROCK_DEG *
    smoothstep(0, EASE_IN_S, actor.awake) *
    Math.sin((2 * Math.PI * actor.awake) / ROCK_S);

  // where a pool's fog stands in the cloud: at its object's place, and in a pool of one object, the
  // place of the one last shown whole, until the next has come up. Its cells go over to the next
  // object's place as the old object goes out and the new comes up
  function placeFog(fog) {
    const coming = (scene.solo && actors.find(actor => actor.target === 1)) || actors[0];
    if (!coming) return;
    const going = Math.max(0, ...actors.map(actor => (actor === coming ? 0 : actor.shown)));
    if (!cloudFrom || (!going && coming.shown === 1)) cloudFrom = coming.place;
    fog.place.set(cloudFrom);
    fog.place.set(coming.place, 2);
    fog.swap = cloudFrom === coming.place ? 0 : (1 - going + coming.shown) / 2;
  }

  function draw(now) {
    const up = Math.min(levelAt(now), standingAt(now));
    const lit = Math.min(up, risenAt(now));
    const glow = smoothstep(OBJECTS_FROM, 1, lit);
    const { items, fog } = picture;
    items.length = 0;
    fog.well = 0;
    for (const actor of up ? actors : []) {
      const { box, item } = actor;
      if (!item.mesh || !box || !actor.shown) continue;
      const grown = actor.grows * actor.light;
      item.rect.x = box.x - (grown * box.w) / 2 + actor.shift.x;
      item.rect.y = box.y - (grown * box.h) / 2 + actor.shift.y;
      item.rect.w = box.w * (1 + grown);
      item.rect.h = box.h * (1 + grown);
      item.view.yawDeg = actor.turns ? heading : rockOf(actor) * actor.light;
      item.gain = (REST_GAIN + (LIT_GAIN - REST_GAIN) * actor.light) * glow * actor.shown;
      item.ceiling = REST_CEILING + (1 - REST_CEILING) * actor.light;
      // an object that nothing moves shows its rest picture, whatever it showed on the way
      item.settled = lit === 1 && (S.REDUCED || !moves(actor));
      items.push(item);
      // a pool's clear well opens as far as its object is lit
      fog.well = Math.max(fog.well, glow * actor.shown);
    }
    fog.pool = pool;
    fog.amount = pool ? FOG_AMOUNT * smoothstep(0, FOG_WHOLE_AT, up) : 0;
    fog.t = clock;
    if (pool) placeFog(fog);
    // a film has each picture from the frame the lattice has linked, before the objects land, and
    // nothing shows before it; when it says it is over, the menu is drawn in its place
    if (film && linkedAt === Infinity) {
      items.length = 0;
      fog.amount = 0;
    } else if (film) {
      if (!film(picture, now, solids)) {
        handBack();
        return;
      }
      filmed = true;
    }
    lattice.frame(picture);
  }

  // whether something still answers a press: a screen change until the new screen is lit, a mesh
  // or a demo arriving, the selection. A screen with no art has nothing to light
  function answering(now) {
    if (!pool && !actors.some(actor => actor.box)) return false;
    if (!level.to || now - fromLink(level.since) < level.ms) return true;
    if (now - fromLink(landed) < MESH_IN_MS) return true;
    if (now - handed.get(scene.route) < DEMO_OUT_MS) return true;
    return actors.some(arriving);
  }

  const still = () => paused || resting;

  // whether something moves by itself: the fog's drift, the Go2's turn, a chosen save's rock
  function ambient(now) {
    if (still() || !standingAt(now)) return false;
    return Boolean(pool) || actors.some(actor => actor.box && moves(actor));
  }

  // asks the frame loop for the display's rate while something answers a press, for its own
  // 30 fps while something only moves by itself, and for nothing when all is still. Until the
  // trial has its second, what moves by itself is drawn at the display's rate too
  function pace(now) {
    let wanted = '';
    if (ambient(now)) wanted = trial && solids ? 'display' : 'steady';
    if (film || answering(now)) wanted = 'display';
    // nothing before the link: asked whether it has come, since a frame's time can be from before
    // a link that ran ahead of the frame
    if (linkedAt === Infinity) wanted = '';
    if (wanted === rate) return;
    rate = wanted;
    if (trial) trial.last = 0;
    if (wanted === 'display') S.add(tick, { rate: 'display' });
    else if (wanted) S.add(tick);
    else S.remove(tick);
  }

  // a frame drawn at the display's rate once the objects have landed, timed; the trial over, its
  // middle gap says whether the frames came in time
  function timeFrame(now) {
    if (trial.last) trial.gaps.push(now - trial.last);
    trial.last = now;
    if (trial.gaps.reduce((sum, gap) => sum + gap, 0) < TRIAL_MS) return;
    const gaps = trial.gaps.sort((a, b) => a - b);
    trial = null;
    if (gaps[gaps.length >> 1] > SLOW_FRAME_MS) dispatchEvent(new Event('framesslow'));
  }

  // the loop held up while the tab is hidden or the game is open is no slow frame
  function pauseTrial() {
    if (trial) trial.last = 0;
  }
  document.addEventListener('visibilitychange', pauseTrial);
  addEventListener('gameopen', pauseTrial);

  function wake(dt) {
    for (const actor of actors) {
      if (actor.turns || (actor.rocks && actor.target === 1)) actor.awake += dt;
      if (actor.turns) heading += TURN_DEG_PER_S * smoothstep(0, turnEase, actor.awake) * dt;
    }
  }

  function tick(dt, now) {
    if (trial && solids && rate === 'display') timeFrame(now);
    // frames over budget have left the art for the stills
    if (!lattice) return;
    if (!paused) {
      clock += dt;
      // an object holds its rest pose until it is fully lit
      if (levelAt(now) === 1 && risenAt(now) === 1) wake(dt);
    }
    const elapsed = Math.max(0, now - followed);
    const closing = 1 - Math.exp(-elapsed / FOLLOW_MS);
    followed = now;
    const leaving = actors.some(actor => actor.shown > shownGoal(actor));
    for (const actor of actors) {
      actor.light += (lightGoal(actor) - actor.light) * closing;
      if (Math.abs(lightGoal(actor) - actor.light) < ARRIVED) actor.light = lightGoal(actor);
      if (actor.shown > shownGoal(actor)) {
        actor.shown = Math.max(0, actor.shown - elapsed / SWAP_OUT_MS);
      } else if (actor.shown < shownGoal(actor) && !leaving) {
        actor.shown = Math.min(1, actor.shown + elapsed / SWAP_IN_MS);
      }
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
      for (const actor of actors) {
        actor.light = lightGoal(actor);
        actor.shown = shownGoal(actor);
      }
      S.remove(tick);
      rate = '';
    } else {
      pace(now);
    }
    if (!rate) draw(now);
  }

  // a screen comes on at the dark frame of its change, or, where a new change cut the last one
  // short, at the light it had fallen to; its scene is laid out, then lit. Where the change kept a
  // phone's pool, its object goes on as it was
  function stage(route) {
    const now = performance.now();
    const kept = keeping && actors.find(actor => actor.shown && actor.target === 1);
    keeping = false;
    if (scene) resized.unobserve(scene.screen);
    scene = window.SCENES.of(route);
    resized.observe(scene.screen);
    actors = scene.objects.map(actorOf);
    cloudFrom = null;
    turnEase = EASE_IN_S;
    const same = kept && actors.find(actor => actor.name === kept.name && actor.target === 1);
    if (same) same.awake = kept.awake;
    const from = kept && !same ? 0 : levelAt(now);
    level = S.REDUCED || same ? LIT : { from, to: 1, since: now, ms: C.SCREEN_IN_MS };
    layout(now);
    if (!S.REDUCED) refresh();
  }

  // on a phone Work and every save share one pool: a change between a lit row and its own save,
  // or back from a save still at its head, keeps the pool and the object lit where they stand
  let keeping = false;

  function sharesPool(from, to) {
    if (!lattice || !C.POOLED.matches) return false;
    const save = from === 'work' ? to : from;
    if ((from === 'work') === (to === 'work') || !save.startsWith('work/')) return false;
    if (from === 'work') {
      const lit = actors.find(actor => actor.name === save.slice(5));
      return lit.target === 1 && lit.shown === 1 && !handed.has(save);
    }
    const art = scene.sticky.getBoundingClientRect().top;
    return (
      standingAt(performance.now()) === 1 &&
      Math.abs(art - scroller.getBoundingClientRect().top) < 1
    );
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

  function linked(ok) {
    if (!ok) return toStills();
    linkedAt = S.REDUCED ? -Infinity : performance.now();
    refresh();
  }

  const onStills = () => root.classList.contains('stills');

  // without a renderer, or the objects, or frames in time, the page shows its stills: the art and
  // its canvas go, and a startup under way goes with html.boot
  function toStills() {
    if (onStills()) return;
    clearTimeout(lostTimer);
    if (lattice) {
      S.remove(tick);
      resized.disconnect();
      lattice.destroy();
      lattice = null;
    }
    canvas.hidden = true;
    root.classList.add('stills');
    root.classList.remove('boot');
    stageStill = new Image();
    stageStill.className = 'still';
    stageStill.alt = '';
    stageStill.decoding = 'async';
    workStage.append(stageStill);
    showPause();
    showStills(C.route());
  }

  // a screen's stills load as it shows, where they show: behind a phone's fade the browser does not
  // look ahead for them
  function showStills(route) {
    const screen = document.querySelector(`section.screen[data-route="${route}"]`);
    for (const still of screen.querySelectorAll(STILLS)) {
      if (still.getClientRects().length) still.loading = 'eager';
    }
    showStage();
  }

  // the still in Work's pool is the lit save's, the very picture of its save's head
  function showStage() {
    const slug = C.selected();
    if (!stageStill || C.route() !== 'work' || !C.POOLED.matches || !slug) return;
    const { srcset } = document.querySelector(`[data-route="work/${slug}"] .save-art source`);
    if (stageStill.getAttribute('srcset') === srcset) return;
    workStage.classList.remove('bare');
    stageStill.srcset = srcset;
  }

  // a still that cannot be had leaves no empty box: its box goes (css/stills.css)
  document.addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLImageElement && target.matches(STILLS)) {
        target.closest('.pool, .stage, .save-art, .slot-art').classList.add('bare');
      }
    },
    true,
  );

  // the scroller and the screen shown are watched, so that a screen whose words grow or shrink is
  // laid out again; a resize lays out once it has paused
  let resizing = 0;
  const resized = new ResizeObserver(() => {
    clearTimeout(resizing);
    resizing = setTimeout(layout, RESIZE_MS);
  });

  // a window that starts or stops holding a phone's pool over Work's list shows Work another way
  C.POOLED.addEventListener('change', () => {
    if (lattice) stage(C.route());
    else if (onStills()) showStills(C.route());
  });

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
    if (!lattice) return toStills();
    trial = { gaps: [], last: 0 };
    lattice.onLost(() => {
      lostTimer = setTimeout(toStills, LOST_MS);
    });
    lattice.onRestored(() => clearTimeout(lostTimer));
    canvas.hidden = false;
    showPause();
    resized.observe(scroller);
    stage(C.route());
    watchRatio();
    document.fonts.addEventListener('loadingdone', () => layout());
    lattice.ready.then(linked);
    window.SOLIDS.load().then(landing, toStills);
  }

  // the renderer, the objects' reader and the objects' file are asked for together, and only where
  // the art can have a context
  function load() {
    if (!canvas.getContext('webgl2', CONTEXT)) return toStills();
    coming = true;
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
      script.onerror = toStills;
      document.body.append(script);
    }
  }

  // once the page's words are on the screen: its first contentful paint, or where the browser does
  // not report one, the frame after the first
  function afterPaint(then) {
    if (!(PerformanceObserver.supportedEntryTypes || []).includes('paint')) {
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(then)));
      return;
    }
    const painted = new PerformanceObserver(list => {
      if (!list.getEntriesByName('first-contentful-paint').length) return;
      painted.disconnect();
      setTimeout(then);
    });
    painted.observe({ type: 'paint', buffered: true });
  }

  let asked = false;

  // Pause shows wherever something may move by itself: with the art, and without it on a save
  // that holds a demo
  function showPause() {
    const demo = document.querySelector(`[data-route="${C.route()}"] .save-art.demo`);
    pause.hidden = S.REDUCED || !(lattice || demo);
  }

  function arrive(route) {
    showPause();
    if (lattice) {
      stage(route);
    } else if (onStills()) {
      showStills(route);
    } else if (!asked && window.SCENES.has(route)) {
      asked = true;
      // the startup's film needs the art at once; any other visit has its words on the screen first
      if (root.classList.contains('boot')) load();
      else afterPaint(load);
    }
  }

  // the film over, the canvas is the menu's again, as the startup leaves it: lit, the Go2 at rest
  // in its pool, its turn coming up slowly. A film that never drew leaves the art to arrive as on
  // any visit
  function handBack() {
    film = null;
    if (!lattice) return;
    if (filmed) {
      level = LIT;
      linkedAt = -Infinity;
      landed = -Infinity;
      heading = 0;
      turnEase = FILM_EASE_S;
      for (const actor of actors) actor.awake = 0;
    }
    layout();
    refresh();
  }

  // film(picture, now, solids) changes each picture before it is drawn, and returns false once it
  // is over; direct(null) ends it from outside. direct() says whether there is art to play on
  C.direct = director => {
    if (!director) {
      handBack();
    } else if (coming) {
      film = director;
      layout();
    }
    return coming;
  };

  // a save's demo stops and goes on with the art (js/sumi-track.js)
  const tellDemos = () => document.dispatchEvent(new Event('stillchange'));

  function showPaused() {
    root.classList.toggle('paused', paused);
    pause.firstElementChild.textContent = paused ? 'Play' : 'Pause';
    tellDemos();
  }

  C.paused = () => paused;
  C.still = still;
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

  function rest(on) {
    resting = on;
    refresh();
    tellDemos();
  }

  // any input wakes what rests, where it stood, and starts the wait again
  function stir() {
    clearTimeout(restTimer);
    restTimer = setTimeout(rest, REST_AFTER_MS, true);
    if (resting) rest(false);
  }
  for (const type of ['keydown', 'pointermove', 'pointerdown', 'wheel', 'touchstart']) {
    addEventListener(type, stir, { passive: true });
  }
  scroller.addEventListener('scroll', stir, { passive: true });
  stir();

  // a visitor who asks for less motion in the middle of a visit gets it at once: the art stands
  // still where it is, a chosen save at rest
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    showPause();
    if (S.REDUCED) {
      level = LIT;
      for (const actor of actors) actor.awake = 0;
    }
    refresh();
    tellDemos();
  });

  try {
    paused = localStorage.getItem(PAUSED_KEY) === '1';
  } catch {
    // blocked storage remembers nothing
  }
  showPaused();

  C.on('leaving', /^/, ({ from, to }) => {
    if (S.REDUCED) return;
    keeping = sharesPool(from, to);
    if (keeping) return;
    const now = performance.now();
    level = { from: levelAt(now), to: 0, since: now, ms: C.SCREEN_OUT_MS };
    refresh();
  });
  C.on('enter', /^/, arrive);
  C.on('select', 'work', slug => {
    for (const actor of actors) {
      const chosen = actor.name === slug;
      // a save that stood at rest, or out of its pool, starts its rock from rest
      if (chosen && !(scene.solo ? actor.shown : actor.light)) actor.awake = 0;
      actor.target = chosen ? 1 : 0;
    }
    refresh();
    showStage();
  });

  // frames over budget, said on the window by timeFrame, leave the art for the stills
  addEventListener('framesslow', () => {
    if (lattice) toStills();
  });

  // a save's demo says that it has drawn each time its save comes up: at the first, the object in
  // its box leaves
  document.addEventListener('demodrawn', event => {
    const { route } = event.target.closest('section.screen').dataset;
    if (handed.has(route)) return;
    handed.set(route, S.REDUCED ? -DEMO_OUT_MS : performance.now());
    refresh();
  });

  arrive(C.route());
})();
