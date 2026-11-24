// The fold's moon: a 1-bit Bayer screen behind the fighter, drawn once and again after a resize.
// It also gives the stacked fold its height (--sh). Nothing here moves.
(() => {
  'use strict';
  const hero = document.querySelector('.hero');
  const scene = hero && hero.querySelector('.scene');
  if (!scene) return;
  const TAU = Math.PI * 2;
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  // mulberry32, seeded so every visit gets the same moon
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // the moon is a Bayer 4 x 4 screen, one dot to a css pixel
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const PAPER_RGBA = [233, 231, 226, 255];
  const moonC = scene.querySelector('canvas.moon');
  // back to the stylesheet's size, which a resize follows (blurred) until the moon is drawn again
  function freeMoon() {
    moonC.style.width = '';
    moonC.style.height = '';
    moonC.style.imageRendering = '';
  }
  function drawMoon() {
    freeMoon();
    // nearest sampling keeps the dots exact where the box does not start on a device pixel (125 %)
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const N = Math.round(moonC.getBoundingClientRect().width * dpr);
    if (!N) return;
    moonC.width = N;
    moonC.height = N;
    moonC.style.width = N / dpr + 'px';
    moonC.style.height = N / dpr + 'px';
    moonC.style.imageRendering = 'pixelated';
    const DOT = Math.max(1, Math.round(dpr));
    const g = moonC.getContext('2d');
    const im = g.createImageData(N, N);
    const px = im.data;
    const c = N / DOT / 2;
    const R = c - 1;
    const r0 = rng(1985);
    const ph = [r0() * TAU, r0() * TAU, r0() * TAU];
    const wob = a =>
      0.7 *
      (0.55 * Math.sin(3 * a + ph[0]) +
        0.3 * Math.sin(5 * a + ph[1]) +
        0.15 * Math.sin(8 * a + ph[2])); // the limb, out of true by under a dot
    // darker toward the limb and under four seas; the jitter frays the steps between levels
    const SEAS = [
      [-0.28, -0.22, 0.3, 1],
      [0.22, -0.02, 0.22, 0.8],
      [0.02, 0.34, 0.2, 0.7],
      [-0.4, 0.28, 0.14, 0.55],
    ];
    const jit = (x, y) => {
      let h = Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      return (h & 1023) / 1023 - 0.5;
    };
    const ink = (x, y) => {
      for (let py = y * DOT; py < Math.min(N, (y + 1) * DOT); py++)
        for (let qx = x * DOT; qx < Math.min(N, (x + 1) * DOT); qx++)
          px.set(PAPER_RGBA, (py * N + qx) * 4);
    };
    for (let y = 0; y < N / DOT; y++)
      for (let x = 0; x < N / DOT; x++) {
        const dx = x + 0.5 - c;
        const dy = y + 0.5 - c;
        const d = Math.hypot(dx, dy);
        // atan2 only in the limb's ring
        if (d > R + 1 || (d > R - 1 && d > R + wob(Math.atan2(dy, dx)))) continue;
        const u = dx / R;
        const v = dy / R;
        const r2 = u * u + v * v;
        let sea = 0;
        for (const [sx, sy, sg, w] of SEAS)
          sea += w * Math.exp(-((u - sx) * (u - sx) + (v - sy) * (v - sy)) / (2 * sg * sg));
        const level =
          7.5 * (1 - 0.45 * r2) * (1 - 0.38 * Math.min(1, sea)) * smooth(R, R * 0.96, d) +
          0.9 * jit(x, y);
        if (BAYER[(y & 3) * 4 + (x & 3)] + 0.5 < level) ink(x, y);
      }
    g.putImageData(im, 0, 0);
  }

  // the stacked fold sizes the ring to the scene
  const measure = () => hero.style.setProperty('--sh', scene.clientHeight + 'px');
  const idle = cb =>
    'requestIdleCallback' in window
      ? requestIdleCallback(cb, { timeout: 300 })
      : setTimeout(cb, 50);
  let rt = 0;
  let lastW = -1;
  let lastH = -1;
  requestAnimationFrame(() => {
    lastW = scene.clientWidth;
    lastH = scene.clientHeight;
    measure();
    idle(drawMoon);
  });
  // the observer's first call reports the size the first frame laid out, and is ignored
  new ResizeObserver(() => {
    if (lastW < 0) return;
    const w = scene.clientWidth;
    const h = scene.clientHeight;
    if (w === lastW && h === lastH) return;
    lastW = w;
    lastH = h;
    measure();
    freeMoon();
    clearTimeout(rt);
    rt = setTimeout(drawMoon, 120);
  }).observe(scene);
})();
