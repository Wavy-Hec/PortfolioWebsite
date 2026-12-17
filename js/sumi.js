// The page's one frame loop (about 30 fps, or the display's rate for what answers input; asleep
// while nothing is subscribed), which says in a 'framesslow' event on the window when its first
// second of frames came too far apart; the scripts that load on approach, the dial that opens the
// hidden game, and SUMI.announce(sentence), the page's one voice for screen readers.
(() => {
  'use strict';

  // followed, not read once: a visitor may ask for less motion in the middle of a visit
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const FRAME_MS = 1000 / 30;
  // frames over budget: the middle gap of the loop's first second of running past this
  const TRIAL_MS = 1000;
  const SLOW_FRAME_MS = 60;
  const gameOpen = () => document.body.classList.contains('game-open');

  const subscribers = [];
  const everyFrame = [];
  let frame = 0;
  let timer = 0;
  let last = 0;
  let lastSteady = 0;
  // the gaps between the frames of the loop's first second, counted while it runs
  let trial = [];
  let trialFrom = 0;

  const secondsSince = (then, now) => Math.min(0.05, (now - then) / 1000 || 0.016);

  function timeTrial(now) {
    if (trialFrom) trial.push(now - trialFrom);
    trialFrom = now;
    if (trial.reduce((sum, gap) => sum + gap, 0) < TRIAL_MS) return;
    const gaps = trial.sort((a, b) => a - b);
    trial = null;
    if (gaps[gaps.length >> 1] > SLOW_FRAME_MS) dispatchEvent(new Event('framesslow'));
  }

  // a subscriber that throws is reported, and stops neither the loop nor the others
  function call(fn, dt, now) {
    try {
      fn(dt, now);
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }

  // frame stays set until a tick has run its subscribers, so one added inside it starts no
  // second loop
  function tick(now) {
    if (trial) timeTrial(now);
    // beside a subscriber at the display's rate the others still run about 30 times a second
    const due = !everyFrame.length || now - lastSteady > FRAME_MS - 4;
    if (subscribers.length && due) {
      const dt = secondsSince(lastSteady, now);
      lastSteady = now;
      // a copy, because a drawing may unsubscribe inside its own tick
      for (const fn of subscribers.slice()) call(fn, dt, now);
    }
    const dt = secondsSince(last, now);
    last = now;
    for (const fn of everyFrame.slice()) call(fn, dt, now);
    frame = 0;
    if (everyFrame.length) {
      frame = requestAnimationFrame(tick);
    } else if (subscribers.length) {
      const wait = Math.max(0, FRAME_MS - (performance.now() - now));
      timer = setTimeout(() => {
        timer = 0;
        frame = requestAnimationFrame(tick);
      }, wait);
    }
  }

  function start() {
    if (reduced.matches || frame || document.hidden || gameOpen()) return;
    if (timer) {
      // a subscriber at the display's rate does not wait out the 30 fps pause
      if (!everyFrame.length) return;
      clearTimeout(timer);
      timer = 0;
    } else {
      last = performance.now();
      lastSteady = last;
      trialFrom = 0;
    }
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = 0;
    timer = 0;
  }

  function remove(fn) {
    for (const list of [subscribers, everyFrame]) {
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    }
  }

  window.SUMI = {
    get REDUCED() {
      return reduced.matches;
    },
    // fn(dt, now) about 30 times a second, or with { rate: 'display' } on every animation frame
    add(fn, { rate } = {}) {
      remove(fn);
      (rate === 'display' ? everyFrame : subscribers).push(fn);
      start();
    },
    remove,
  };

  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  reduced.addEventListener('change', () => (reduced.matches ? stop() : start()));
  addEventListener('gameopen', stop);
  addEventListener('gameclose', start);

  // each script loads when its element nears the screen, so a save's demo loads when it opens
  const LAZY_SCRIPTS = [
    ['.reel', 'js/sumi-clips.js?v=2'],
    ['.watch', 'js/sumi-clips.js?v=2'],
    ['.results', 'js/sumi-results.js?v=2'],
    ['.search', 'js/sumi-search.js?v=2'],
    ['.xray', 'js/sumi-xray.js?v=17'],
    ['.track', 'js/sumi-track.js?v=6'],
    ['.ridge', 'js/sumi-ridge.js?v=3'],
  ];
  const waiting = new Map();
  for (const [selector, src] of LAZY_SCRIPTS) {
    const el = document.querySelector(selector);
    if (el) waiting.set(el, src);
  }

  const nearby = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) loadScriptFor(entry.target);
      }
    },
    { rootMargin: '0px 0px 600px 0px' },
  );

  function loadScriptFor(el) {
    const src = waiting.get(el);
    if (!src) return;
    // the reel and the poker clip share one script
    for (const [other, otherSrc] of waiting) {
      if (otherSrc !== src) continue;
      waiting.delete(other);
      nearby.unobserve(other);
    }
    const script = document.createElement('script');
    script.src = src;
    document.body.appendChild(script);
  }

  for (const el of waiting.keys()) nearby.observe(el);

  // 140.85, clicked or typed, or the Konami code rings the codec and opens the game
  const FREQUENCY = '140.85';
  const KONAMI = [
    'ArrowUp',
    'ArrowUp',
    'ArrowDown',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'ArrowLeft',
    'ArrowRight',
    'b',
    'a',
  ];
  const dial = document.getElementById('codec-launch');
  const liveStatus = document.getElementById('live-status');
  let statusTimer = 0;
  let audio = null;
  let launching = false;
  let launchTimer = 0;
  let gameRequested = false;

  function announce(message) {
    // emptied first, so the same words are read out a second time
    liveStatus.textContent = '';
    clearTimeout(statusTimer);
    if (message) statusTimer = setTimeout(() => (liveStatus.textContent = message), 50);
  }
  window.SUMI.announce = announce;

  function ring() {
    audio = audio || new AudioContext();
    audio.resume();
    const start = audio.currentTime;
    [0, 0.12, 0.32, 0.44].forEach((offset, i) => {
      const beep = audio.createOscillator();
      const gain = audio.createGain();
      const at = start + offset;
      beep.type = 'square';
      beep.frequency.value = i % 2 ? 1245 : 1660;
      gain.gain.setValueAtTime(0.05, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
      beep.connect(gain).connect(audio.destination);
      beep.start(at);
      beep.stop(at + 0.09);
    });
  }

  function finishLaunch() {
    launching = false;
    clearTimeout(launchTimer);
  }

  function openGame() {
    if (window.MGSGame) {
      window.MGSGame.open();
      return;
    }
    if (gameRequested) return;
    gameRequested = true;
    const script = document.createElement('script');
    script.src = 'js/game.js?v=25';
    script.onload = () => window.MGSGame.open();
    script.onerror = () => {
      gameRequested = false;
      finishLaunch();
      announce('Codec link failed. Try again.');
    };
    document.body.appendChild(script);
  }

  function launchGame() {
    if (launching || gameOpen()) return;
    launching = true;
    // a stalled fetch frees the dial after ten seconds
    launchTimer = setTimeout(finishLaunch, 10000);

    const mark = document.createElement('div');
    mark.className = 'mgs-alert';
    mark.textContent = '!';
    mark.setAttribute('aria-hidden', 'true');
    document.body.appendChild(mark);
    setTimeout(() => mark.remove(), 1600);

    announce('Incoming codec call. Opening the game.');
    // the beat before the game opens covers its fetch
    setTimeout(openGame, 650);
    ring();
  }

  addEventListener('gameopen', finishLaunch);
  addEventListener('gameclose', () => announce(''));
  dial.addEventListener('click', launchGame);

  let konamiIndex = 0;
  let typed = '';
  document.addEventListener('keydown', e => {
    if (e.target.matches('input, textarea, [contenteditable]')) {
      konamiIndex = 0;
      return;
    }

    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === KONAMI[konamiIndex]) konamiIndex++;
    else konamiIndex = key === KONAMI[0] ? 1 : 0;
    if (konamiIndex === KONAMI.length) {
      konamiIndex = 0;
      launchGame();
    }

    if (e.key.length !== 1) return;
    typed = (typed + e.key).slice(-FREQUENCY.length);
    if (typed === FREQUENCY) {
      typed = '';
      dial.classList.add('dialed');
      setTimeout(() => dial.classList.remove('dialed'), 1300);
      launchGame();
    }
  });
})();
