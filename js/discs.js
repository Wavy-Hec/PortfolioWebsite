// The disc browser on the desktop project's page: a small copy of the one on the desktop. The discs
// are links to the projects, so it works as a list of links before this script and without it.
(() => {
  'use strict';

  const figure = document.querySelector('.discs');
  if (!figure) return;
  const machine = figure.querySelector('.machine');
  const rows = [...machine.querySelectorAll('ul')].map(row => [...row.querySelectorAll('.disc')]);
  const discs = rows.flat();
  const title = machine.querySelector('.tray-title');
  const line = machine.querySelector('.tray-line');
  const clock = machine.querySelector('.clock');
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the disc is away before the project opens
  const LOAD_MS = 460;

  let chosen = null;

  function choose(disc) {
    if (disc === chosen) return;
    chosen?.classList.remove('on');
    chosen = disc;
    disc.classList.add('on');
    machine.dataset.color = disc.dataset.color;
    const slot = document.querySelector(`.slot[data-slug="${disc.dataset.color}"]`);
    title.textContent = slot.querySelector('.slot-title').textContent;
    line.textContent = slot.querySelector('.slot-line').textContent;
    for (const other of discs) other.tabIndex = other === disc ? 0 : -1;
    paint();
  }

  // the disc over or under this one is the one nearest across
  function next(disc, key) {
    const row = rows.findIndex(list => list.includes(disc));
    const at = rows[row].indexOf(disc);
    if (key === 'ArrowRight' || key === 'l') return rows[row][at + 1];
    if (key === 'ArrowLeft' || key === 'h') return rows[row][at - 1];
    const over = { ArrowUp: -1, k: -1, ArrowDown: 1, j: 1 }[key];
    const list = over && rows[row + over];
    return list && list[Math.min(at, list.length - 1)];
  }

  const MOVES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'h', 'j', 'k', 'l']);
  machine.addEventListener('keydown', event => {
    if (!MOVES.has(event.key) || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    next(chosen, event.key)?.focus();
  });
  machine.addEventListener('focusin', event => {
    const disc = event.target.closest('.disc');
    if (disc) choose(disc);
  });
  machine.addEventListener('pointerover', event => {
    const disc = event.pointerType === 'mouse' && event.target.closest('.disc');
    if (disc) choose(disc);
  });
  machine.addEventListener('click', event => {
    const disc = event.target.closest('.disc');
    if (!disc || REDUCED || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    choose(disc);
    disc.classList.add('loads');
    setTimeout(() => {
      disc.classList.remove('loads');
      location.hash = disc.hash;
    }, LOAD_MS);
  });

  /* ---------- the wallpaper: silver towers in fog, in the color of the chosen disc ---------- */
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  machine.prepend(canvas);
  const ctx = canvas.getContext('2d');

  // the same towers at every visit
  let seed = 43;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // far rows first: how far down the screen a row's feet are, a tower's width, and how clear it is
  const ROWS = [
    { feet: 0.46, wide: 0.026, clear: 0.2 },
    { feet: 0.62, wide: 0.04, clear: 0.38 },
    { feet: 0.84, wide: 0.066, clear: 0.62 },
    { feet: 1.2, wide: 0.11, clear: 0.9 },
  ];
  const towers = ROWS.map(({ wide }) => {
    const row = [];
    for (let x = -wide * random(); x < 1; x += wide * (1.25 + 0.9 * random())) {
      row.push({ x, tall: wide * (1.2 + 5.2 * random() ** 1.8) });
    }
    return row;
  });

  function paint() {
    const box = machine.getBoundingClientRect();
    if (!box.width) return;
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    const { width: w, height: h } = canvas;
    const color = getComputedStyle(machine).getPropertyValue('--accent');
    const fog = part => `color-mix(in oklab, ${color} ${part}%, #0a0b10)`;
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#07080c');
    sky.addColorStop(0.45, fog(20));
    sky.addColorStop(1, fog(7));
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ROWS.forEach(({ feet, wide, clear }, k) => {
      const side = wide * w;
      const slope = side * 0.27;
      for (const { x, tall } of towers[k]) {
        const left = x * w;
        const top = feet * h - tall * w;
        const wall = (from, to, lit) => {
          const fill = ctx.createLinearGradient(0, top, 0, top + tall * w);
          const silver = `color-mix(in oklab, #c3cad6 ${clear * lit * 100}%, ${fog(16)})`;
          fill.addColorStop(0, silver);
          fill.addColorStop(1, fog(13));
          ctx.fillStyle = fill;
          ctx.beginPath();
          ctx.moveTo(left + from * side, top + (from === 0.5 ? slope : 0));
          ctx.lineTo(left + to * side, top + (to === 0.5 ? slope : 0));
          ctx.lineTo(left + to * side, h);
          ctx.lineTo(left + from * side, h);
          ctx.fill();
        };
        wall(0, 0.5, 0.46);
        wall(0.5, 1, 0.2);
        ctx.fillStyle = `color-mix(in oklab, #e6ebf3 ${clear * 78}%, ${fog(18)})`;
        ctx.beginPath();
        ctx.moveTo(left, top);
        ctx.lineTo(left + side / 2, top - slope);
        ctx.lineTo(left + side, top);
        ctx.lineTo(left + side / 2, top + slope);
        ctx.fill();
      }
      // fog lies between one row and the next
      const mist = ctx.createLinearGradient(0, feet * h - 0.3 * h, 0, feet * h + 0.1 * h);
      mist.addColorStop(0, 'transparent');
      mist.addColorStop(1, fog(26 - 4 * k));
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = mist;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    });
  }

  function tell() {
    const now = new Date();
    clock.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setTimeout(tell, 60000 - (now % 60000));
  }

  tell();
  choose(discs[0]);
  new ResizeObserver(paint).observe(machine);
  figure.classList.add('ready');
})();
