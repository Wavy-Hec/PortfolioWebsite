// The pictures beside Experience's entries and Research's papers, moving. One lattice off the page
// draws the ones on the screen, each in a cell of its own, and each cell is copied to a canvas
// beside its entry, which scrolls with the words. The stills stand there first, and wherever the
// art cannot run or motion is unwelcome.
(() => {
  'use strict';

  const S = window.SUMI;
  const C = window.CONSOLE;
  const scroller = document.getElementById('main');
  if (!C || !scroller) return;

  // the screens whose entries have pictures
  const PICTURED = /^(experience|research)$/;
  // a cell is a picture's box and room round it for the glow to die away in (css/stills.css)
  const ROOM = { x: 0.10345, y: 0.125 };
  // and this much stands between two cells, so that neither's glow reaches the other
  const GAP_PX = 48;
  const COLUMNS = 2;
  const ROCK_SHARE = 0.7;
  const ROCK_S = 11;
  const RESIZE_MS = 150;
  // the middle gap between the first frames, past which this machine is too slow for the art
  const TRIAL_FRAMES = 24;
  const SLOW_GAP_MS = 90;
  const DEG = Math.PI / 180;
  const NO_FOG = { amount: 0, pool: null, t: 0 };

  const sheet = document.createElement('canvas');
  // every picture seen so far, so that one scrolled away and back goes on from where it was
  const known = new Map();
  let lattice = null;
  let solids = null;
  let up = false;
  let pictures = [];
  let ratio = 1;
  let trial = { last: 0, gaps: [] };

  function pictureOf(art) {
    const entry = art.closest('[data-object]');
    const canvas = document.createElement('canvas');
    canvas.className = 'moving';
    art.append(canvas);
    return {
      art,
      canvas,
      ink: canvas.getContext('2d', { alpha: false }),
      name: entry.dataset.object,
      style: getComputedStyle(entry),
      seen: false,
      seconds: 0,
      item: {
        mesh: null,
        rect: { x: 0, y: 0, w: 0, h: 0 },
        view: { yawDeg: 0, pitchDeg: 0, distance: 0, fovDeg: 0 },
        gain: 1,
        ceiling: 1,
        settled: false,
      },
    };
  }

  // each picture's cell on the sheet, in CSS px and in whole squares, and the lens that frames the
  // object to its box while the cell's room is drawn too
  function layout() {
    if (!pictures.length) return;
    ratio = devicePixelRatio;
    const { pitch } = window.LATTICE.table(ratio, innerWidth);
    const whole = px => (Math.ceil((px * ratio) / pitch) * pitch) / ratio;
    for (const picture of pictures) {
      const { width, height } = picture.art.getBoundingClientRect();
      const { item, canvas } = picture;
      item.mesh = solids.get(picture.name);
      const w = whole(width * (1 + 2 * ROOM.x));
      const h = whole(height * (1 + 2 * ROOM.y));
      const { FOV_DEG, distance } = window.SOLIDS;
      item.rect.w = w;
      item.rect.h = h;
      item.view.pitchDeg = item.mesh.pitchDeg;
      item.view.distance = distance(item.mesh, width, height);
      item.view.fovDeg = (2 / DEG) * Math.atan(Math.tan((FOV_DEG / 2) * DEG) * (h / height));
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      const snapped = px => Math.round(px * ratio) / ratio + 'px';
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      canvas.style.left = snapped((width - w) / 2);
      canvas.style.top = snapped((height - h) / 2);
    }
    const across = Math.max(...pictures.map(({ item }) => item.rect.w)) + whole(GAP_PX);
    const down = Math.max(...pictures.map(({ item }) => item.rect.h)) + whole(GAP_PX);
    pictures.forEach(({ item }, k) => {
      item.rect.x = (k % COLUMNS) * across;
      item.rect.y = Math.floor(k / COLUMNS) * down;
      item.tint = k + 1;
    });
    lattice.resize({
      width: COLUMNS * across,
      height: Math.ceil(pictures.length / COLUMNS) * down,
      dpr: ratio,
      across: innerWidth,
    });
    // an entry's color is the one its words have
    lattice.tint(
      pictures.map(({ style }) => {
        const hue = style.getPropertyValue('--hue');
        const chroma = Number(style.getPropertyValue('--tint') || 1);
        return hue && { hue: Number(hue), chroma };
      }),
    );
  }

  function draw() {
    const seen = pictures.filter(picture => picture.seen);
    if (!seen.length || !up) return;
    for (const { item, name, seconds } of seen) {
      const ease = Math.min(1, seconds);
      const swing = Math.sin((2 * Math.PI * seconds) / ROCK_S);
      item.view.yawDeg = window.SOLIDS.ROCK_DEG * ROCK_SHARE * ease * swing;
      window.MOTION.pose(item, name, item.mesh, seconds);
    }
    lattice.frame({ items: seen.map(({ item }) => item), fog: NO_FOG });
    for (const { item, canvas, ink, art } of seen) {
      const { width, height } = canvas;
      const [x, y] = [item.rect.x, item.rect.y].map(px => Math.round(px * ratio));
      ink.drawImage(sheet, x, y, width, height, 0, 0, width, height);
      art.classList.add('live');
    }
  }

  // the main art times only its own frames, and Experience has none of those
  function timeFrame(now) {
    if (trial.last) trial.gaps.push(now - trial.last);
    trial.last = now;
    if (trial.gaps.length < TRIAL_FRAMES) return;
    const gaps = trial.gaps.sort((a, b) => a - b);
    trial = null;
    if (gaps[gaps.length >> 1] > SLOW_GAP_MS) dispatchEvent(new Event('framesslow'));
  }

  function tick(dt, now) {
    if (trial) timeFrame(now);
    for (const picture of pictures) if (picture.seen) picture.seconds += dt;
    draw();
  }

  function sync() {
    const run = up && !S.REDUCED && !C.still() && pictures.some(picture => picture.seen);
    if (trial) trial.last = 0;
    if (run) S.add(tick);
    else S.remove(tick);
  }

  const watcher = new IntersectionObserver(
    entries => {
      for (const { target, isIntersecting } of entries) known.get(target).seen = isIntersecting;
      sync();
    },
    { root: scroller },
  );

  function leave() {
    watcher.disconnect();
    for (const picture of pictures) picture.seen = false;
    pictures = [];
    sync();
  }

  function enter(route) {
    leave();
    if (!up || !PICTURED.test(route) || S.REDUCED) return;
    const screen = document.querySelector(`section.screen[data-route="${route}"]`);
    // the lead paper's robot stands in its own pool, which the main art draws
    pictures = [...screen.querySelectorAll('.entry-art')]
      .filter(art => !art.closest('[data-live]'))
      .map(art => {
        if (!known.has(art)) known.set(art, pictureOf(art));
        return known.get(art);
      });
    layout();
    for (const { art } of pictures) watcher.observe(art);
  }

  function showStills() {
    for (const { art } of known.values()) art.classList.remove('live');
  }

  function stop() {
    leave();
    up = false;
    showStills();
    lattice?.destroy();
    lattice = null;
  }

  async function begin() {
    lattice = window.LATTICE.create(sheet);
    if (!lattice) return;
    const [linked, found] = await Promise.all([
      lattice.ready,
      window.SOLIDS.load().catch(() => null),
    ]);
    if (!lattice || !linked || !found) return;
    solids = found;
    up = true;
    lattice.onLost(() => {
      up = false;
      showStills();
      sync();
    });
    lattice.onRestored(() => {
      up = true;
      enter(C.route());
    });
    enter(C.route());
  }

  // the first of these screens to be opened with the art running brings this up
  function arrive(route) {
    if (up) enter(route);
    else if (!lattice && C.artRuns && C.artRuns() && PICTURED.test(route) && !S.REDUCED) begin();
  }

  let resizing = 0;
  addEventListener('resize', () => {
    clearTimeout(resizing);
    resizing = setTimeout(() => {
      if (!up || !pictures.length) return;
      layout();
      draw();
    }, RESIZE_MS);
  });

  C.on('leave', PICTURED, leave);
  C.on('enter', PICTURED, arrive);
  C.picturesMove = route => PICTURED.test(route);
  document.addEventListener('stillchange', () => {
    if (S.REDUCED) {
      leave();
      showStills();
    } else if (!pictures.length) {
      arrive(C.route());
    }
    sync();
  });
  document.addEventListener('artready', () => arrive(C.route()));
  document.addEventListener('artgone', stop);
})();
