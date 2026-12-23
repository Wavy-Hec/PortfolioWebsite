// The art's stage: one canvas behind the screens, drawing what js/console-scenes.js lays out, on
// one clock that Pause holds. Where the art cannot run the page shows its stills (html.stills).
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
  const SWING_DEG = 36;
  const SWING_S = 26;
  const DEG = Math.PI / 180;
  // a robot that leaps goes past its box, so it is drawn on this much more, at the same size
  const LEAP_ROOM = 1.3;
  // the turn and the rock ease in from rest, the turn more slowly as the startup's film ends
  const EASE_IN_S = 0.6;
  const FILM_EASE_S = 1.2;
  // coming up, the fog is whole by this level and the objects start to light from this one
  const FOG_WHOLE_AT = 0.5;
  const OBJECTS_FROM = 0.3;
  const MESH_IN_MS = 250;
  const DEMO_OUT_MS = 150;
  // what follows the selection closes on it with this time constant, and is there this near it
  const FOLLOW_MS = 55;
  const ARRIVED = 0.03;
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
  const STILLS =
    '.pool .still, .slot-art .still, .entry-art .still, .save-art > picture .still, .stage .still';
  const PAUSED_KEY = 'ambient-paused';
  // the addresses js/solids.js and the gate in index.html ask for, so that nothing loads twice
  const SOLIDS_FILE = 'media/solids.bin?v=6';
  const SCRIPTS = ['js/lattice.js?v=12', 'js/solids.js?v=7', 'js/motion.js?v=4'];
  // js/lattice.js must ask for the same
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

  const DARK = { from: 0, to: 0, since: 0, ms: 1 };
  const LIT = { from: 0, to: 1, since: -Infinity, ms: 1 };

  let lattice = null;
  let solids = null;
  let landed = -Infinity;
  let scene = null;
  let actors = [];
  let pool = null;
  let level = DARK;
  const handed = new Map();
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
  let film = null;
  let filmed = false;
  let coming = false;
  let lostTimer = 0;
  let trial = null;
  let stageStill = null;
  let atMove;
  const picture = {
    items: [],
    fog: { amount: 0, pool: null, t: 0, well: 0, place: new Float32Array(4), swap: 0 },
  };

  const clamp = value => Math.min(1, Math.max(0, value));

  function smoothstep(from, to, value) {
    const t = clamp((value - from) / (to - from));
    return t * t * (3 - 2 * t);
  }

  // CSS's ease-in, cubic-bezier(0.42, 0, 1, 1), the curve a screen fades out on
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

  function standingAt(now) {
    const since = handed.get(scene.route);
    return since === undefined ? 1 : 1 - clamp((now - since) / DEMO_OUT_MS);
  }

  // light runs from 0 at rest to 1 when chosen; awake is its seconds of motion since its last rest
  function actorOf(object, k) {
    // the art's colors are numbered from 1, in the order the scene gives its objects
    const tint = k + 1;
    return {
      ...object,
      tint,
      mesh: solids && solids.get(object.name),
      box: null,
      shift: { x: 0, y: 0 },
      light: object.chosen || scene.solo ? 1 : 0,
      shown: object.chosen || !scene.solo ? 1 : 0,
      target: object.chosen ? 1 : 0,
      awake: 0,
      fitted: '',
      room: 1,
      item: {
        mesh: null,
        rect: { x: 0, y: 0, w: 0, h: 0 },
        view: { yawDeg: 0, pitchDeg: 0, distance: 0, fovDeg: 0 },
        tint,
        gain: 0,
        ceiling: 1,
        settled: false,
      },
    };
  }

  function aim(actor) {
    const { box, item } = actor;
    if (!actor.mesh || !box) return;
    const fit = box.w + ' x ' + box.h;
    if (item.mesh && actor.fitted === fit) return;
    actor.fitted = fit;
    item.mesh = actor.mesh;
    item.view.pitchDeg = actor.mesh.pitchDeg;
    const fov = actor.fovDeg || window.SOLIDS.FOV_DEG;
    actor.room = actor.mesh.moves ? LEAP_ROOM : 1;
    item.view.fovDeg = (2 / DEG) * Math.atan(Math.tan((fov / 2) * DEG) * actor.room);
    if (actor.framed) {
      const framed = window.SOLIDS.frame(actor.mesh, box.w, box.h, wayOf(actor));
      item.view.distance = framed.distance;
      actor.shift = { x: -framed.dx, y: -framed.dy };
    } else {
      const { distance } = window.SOLIDS;
      item.view.distance = distance(actor.mesh, box.w, box.h, wayOf(actor), fov);
    }
  }

  // the box is set in whole device pixels, so that the store is exactly its size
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
    const foot = !film && draws && placed.foot;
    const fromTop = y => y - area.top + scroller.scrollTop;
    const lid = Boolean(foot && scene.lid);
    const held = film || !draws || sticks || lid || (!foot && content.height <= area.height + 0.5);
    const top = Math.ceil((area.top * dpr) / step) * step;
    // the scroller's top comes back a hair off a device pixel, which would drop the box by one
    const inset = Math.round((top - area.top * dpr) * 64) / 64 / dpr;
    const width = whole(scroller.clientWidth * dpr);
    const space = whole(area.bottom * dpr - top);
    const tall = Math.min(whole((content.height - inset) * dpr), whole(MOST_DEVICE_PX));
    let height = held ? space : tall;
    // a strip starts at its own top; the rest start at the screen's
    const strip = Boolean(foot && placed.head);
    const head = strip ? whole((fromTop(placed.head) - inset) * dpr) : 0;
    if (strip) {
      height = whole((fromTop(foot) - inset) * dpr) - head;
    } else if (foot) {
      const rem = parseFloat(getComputedStyle(root).fontSize);
      const below = (lid ? foot - area.top : fromTop(foot)) + LID_FADE_REM * rem;
      height = whole((below - inset) * dpr);
    }
    // whole cells above the screens' own, so that no square moves when the menu's takes its place
    const { pitch } = window.LATTICE.table(dpr, width / dpr, scene.fine);
    const lead = film ? Math.ceil(top / pitch) * pitch : 0;
    height += lead;
    picture.above = lead / pitch;
    canvas.style.position = held ? 'fixed' : 'absolute';
    canvas.classList.toggle('pool-only', Boolean(foot) && !strip);
    canvas.classList.toggle('lid', lid);
    canvas.classList.toggle('blank', !film && !draws);
    canvas.style.top = (held ? (top - lead) / dpr : inset + head / dpr) + 'px';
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
    lattice.resize(null, scene.fine);
    draw(now);
  }

  const lightGoal = actor => (scene.solo ? 1 : actor.target);
  const shownGoal = actor => (scene.solo ? actor.target : 1);
  const arriving = actor => actor.light !== lightGoal(actor) || actor.shown !== shownGoal(actor);

  const lively = actor => (actor.turns || actor.swings || actor.rocks) && actor.target === 1;
  const moves = actor => lively(actor) || arriving(actor);

  function yawOf(actor) {
    if (actor.turns) return heading;
    const [most, period] = actor.swings ? [SWING_DEG, SWING_S] : [window.SOLIDS.ROCK_DEG, ROCK_S];
    const ease = smoothstep(0, actor.swings ? turnEase : EASE_IN_S, actor.awake);
    return most * ease * actor.light * Math.sin((2 * Math.PI * actor.awake) / period);
  }
  const wayOf = actor => (actor.swings ? SWING_DEG : actor.turns);

  function placeFog(fog) {
    const coming = (scene.solo && actors.find(actor => actor.target === 1)) || actors[0];
    if (!coming) return;
    const going = Math.max(0, ...actors.map(actor => (actor === coming ? 0 : actor.shown)));
    if (!cloudFrom || (!going && coming.shown === 1)) cloudFrom = coming;
    fog.place.set(cloudFrom.place);
    fog.place.set(coming.place, 2);
    fog.from = cloudFrom.tint;
    fog.to = coming.tint;
    fog.swap = cloudFrom === coming ? 0 : (1 - going + coming.shown) / 2;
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
      const size = (1 + actor.grows * actor.light) * actor.room;
      item.rect.x = box.x - ((size - 1) * box.w) / 2 + actor.shift.x;
      item.rect.y = box.y - ((size - 1) * box.h) / 2 + actor.shift.y;
      item.rect.w = box.w * size;
      item.rect.h = box.h * size;
      item.view.yawDeg = yawOf(actor);
      window.MOTION.pose(item, actor.name, item.mesh, actor.awake, actor.light);
      item.gain = (REST_GAIN + (LIT_GAIN - REST_GAIN) * actor.light) * glow * actor.shown;
      item.ceiling = REST_CEILING + (1 - REST_CEILING) * actor.light;
      item.settled = lit === 1 && (S.REDUCED || !moves(actor));
      items.push(item);
      if (!scene.misty) fog.well = Math.max(fog.well, glow * actor.shown);
      if (actor.target === 1 && item.move !== atMove) {
        atMove = item.move;
        document.dispatchEvent(new CustomEvent('robotmove', { detail: atMove }));
      }
    }
    fog.pool = pool;
    fog.amount = pool ? FOG_AMOUNT * smoothstep(0, FOG_WHOLE_AT, up) : 0;
    fog.t = clock;
    if (pool) placeFog(fog);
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

  function answering(now) {
    if (!pool && !actors.some(actor => actor.box)) return false;
    if (!level.to || now - fromLink(level.since) < level.ms) return true;
    if (now - fromLink(landed) < MESH_IN_MS) return true;
    if (now - handed.get(scene.route) < DEMO_OUT_MS) return true;
    return actors.some(arriving);
  }

  const still = () => paused || resting;

  function ambient(now) {
    if (still() || !standingAt(now)) return false;
    return Boolean(pool) || actors.some(actor => actor.box && moves(actor));
  }

  // until the trial has its second, everything is drawn at the display's rate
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
    for (const actor of actors.filter(lively)) {
      actor.awake += dt;
      if (actor.turns) heading += TURN_DEG_PER_S * smoothstep(0, turnEase, actor.awake) * dt;
    }
  }

  function tick(dt, now) {
    if (trial && solids && rate === 'display') timeFrame(now);
    if (!lattice) return;
    if (!paused) {
      clock += dt;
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

  function stage(route) {
    const now = performance.now();
    const kept = keeping && actors.find(actor => actor.shown && actor.target === 1);
    keeping = false;
    if (scene) resized.unobserve(scene.screen);
    scene = window.SCENES.of(route);
    resized.observe(scene.screen);
    actors = scene.objects.map(actorOf);
    lattice.tint(actors.map(actor => actor.color));
    cloudFrom = null;
    turnEase = EASE_IN_S;
    const same = kept && actors.find(actor => actor.name === kept.name && actor.target === 1);
    if (same) same.awake = kept.awake;
    const from = kept && !same ? 0 : levelAt(now);
    level = S.REDUCED || same ? LIT : { from, to: 1, since: now, ms: C.SCREEN_IN_MS };
    layout(now);
    if (!S.REDUCED) refresh();
  }

  let keeping = false;

  function sharesPool(from, to) {
    if (!lattice || !C.POOLED.matches) return false;
    const save = from === 'work' ? to : from;
    if ((from === 'work') === (to === 'work') || !save.startsWith('work/')) return false;
    // a page that opens on its footage has no pool of its own
    if (document.querySelector(`[data-route="${save}"] > :is(.reel, .clip)`)) return false;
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
    document.dispatchEvent(new Event('artgone'));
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

  function showStills(route) {
    const screen = document.querySelector(`section.screen[data-route="${route}"]`);
    for (const still of screen.querySelectorAll(STILLS)) {
      if (still.getClientRects().length) still.loading = 'eager';
    }
    showStage();
  }

  function showStage() {
    const slug = C.selected();
    if (!stageStill || C.route() !== 'work' || !C.POOLED.matches || !slug) return;
    const { srcset } = document.querySelector(`[data-route="work/${slug}"] .save-art source`);
    if (stageStill.getAttribute('srcset') === srcset) return;
    workStage.classList.remove('bare');
    stageStill.srcset = srcset;
  }

  document.addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLImageElement && target.matches(STILLS)) {
        target.closest('.pool, .stage, .save-art, .slot-art, .entry-art').classList.add('bare');
      }
    },
    true,
  );

  let resizing = 0;
  const resized = new ResizeObserver(() => {
    clearTimeout(resizing);
    resizing = setTimeout(layout, RESIZE_MS);
  });

  C.POOLED.addEventListener('change', () => {
    if (lattice) stage(C.route());
    else if (onStills()) showStills(C.route());
  });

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
    resized.observe(scroller);
    stage(C.route());
    showPause();
    watchRatio();
    document.fonts.addEventListener('loadingdone', () => layout());
    lattice.ready.then(linked);
    window.SOLIDS.load().then(landing, toStills);
    document.dispatchEvent(new Event('artready'));
  }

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

  // some browsers do not report a first contentful paint; the next frame stands in for it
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

  // Pause stands only where something moves by itself
  function showPause() {
    const demo = document.querySelector(`[data-route="${C.route()}"] .save-art.demo`);
    const art =
      lattice &&
      scene &&
      (pool || C.picturesMove(C.route()) || actors.some(actor => actor.box && lively(actor)));
    pause.hidden = S.REDUCED || !(art || demo);
  }

  function arrive(route) {
    if (lattice) stage(route);
    showPause();
    if (lattice) return;
    if (onStills()) {
      showStills(route);
    } else if (!asked && window.SCENES.has(route)) {
      asked = true;
      // the startup's film needs the art at once; any other visit has its words on the screen first
      if (root.classList.contains('boot')) load();
      else afterPaint(load);
    }
  }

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

  const tellDemos = () => document.dispatchEvent(new Event('stillchange'));

  function showPaused() {
    root.classList.toggle('paused', paused);
    pause.firstElementChild.textContent = paused ? 'Play' : 'Pause';
    tellDemos();
  }

  // the lit robot does its kth move now, or stands in the middle of it where nothing moves by itself
  C.perform = k => {
    const actor = actors.find(({ target, item }) => target === 1 && item.mesh && item.mesh.moves);
    if (!actor) return;
    actor.awake = window.MOTION.call(actor.item, actor.item.mesh, k, paused || S.REDUCED);
    refresh();
  };
  C.atMove = () => atMove;
  C.artRuns = () => Boolean(lattice);
  C.paused = () => paused;
  C.still = still;
  C.setPaused = on => {
    paused = on;
    showPaused();
    try {
      if (on) localStorage.setItem(PAUSED_KEY, '1');
      else localStorage.removeItem(PAUSED_KEY);
    } catch {}
    refresh();
  };
  pause.addEventListener('click', () => C.setPaused(!paused));

  function rest(on) {
    resting = on;
    refresh();
    tellDemos();
  }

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
  } catch {}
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
  C.on('select', /^(work)?$/, key => {
    for (const actor of actors) {
      const chosen = actor.key === key;
      if (chosen && !(scene.solo ? actor.shown : actor.light)) actor.awake = 0;
      actor.target = chosen ? 1 : 0;
    }
    refresh();
    showStage();
  });

  addEventListener('framesslow', () => {
    if (lattice) toStills();
  });

  document.addEventListener('demodrawn', event => {
    const { route } = event.target.closest('section.screen').dataset;
    if (handed.has(route)) return;
    handed.set(route, S.REDUCED ? -DEMO_OUT_MS : performance.now());
    refresh();
  });

  arrive(C.route());
})();
