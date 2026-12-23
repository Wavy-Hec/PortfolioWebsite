// Project footage: the drone's reel, four clips that play in turn, and the projects of one clip.
(() => {
  'use strict';

  const S = window.SUMI;
  const saveData = navigator.connection && navigator.connection.saveData;
  const autoplay = !S.REDUCED && !saveData;
  // a link to a later section smooth-scrolls past the reel: it must stay on screen this long to start
  const DWELL_MS = 300;

  function setUpReel(reel) {
    const video = reel.querySelector('video');
    const hold = reel.querySelector('.hold');
    const steps = [...reel.querySelectorAll('.step')];
    let current = 0;
    let held = !autoplay;
    let onScreen = false;
    let dwellTimer = 0;

    function trackProgress() {
      const played = video.duration ? video.currentTime / video.duration : 0;
      steps[current].style.setProperty('--played', played.toFixed(3));
    }

    function sync() {
      hold.firstElementChild.textContent = held ? 'Play' : 'Pause';
      if (onScreen && !held) {
        if (!video.src) load(current);
        // pause and a new clip reject a pending play() too; only refused autoplay holds the reel
        video.play().catch(error => {
          if (error.name !== 'NotAllowedError') return;
          held = true;
          sync();
        });
        S.add(trackProgress);
      } else {
        video.pause();
        S.remove(trackProgress);
      }
    }

    function load(index) {
      const step = steps[index];
      video.poster = `media/${step.dataset.clip}.jpg`;
      video.src = `media/${step.dataset.clip}.mp4`;
      video.width = step.dataset.w;
      video.height = step.dataset.h;
      video.setAttribute('aria-label', step.dataset.label);
    }

    function show(index) {
      steps[current].style.removeProperty('--played');
      steps[current].setAttribute('aria-pressed', 'false');
      current = index;
      steps[current].setAttribute('aria-pressed', 'true');
      load(current);
      sync();
    }

    steps.forEach((step, index) => {
      step.disabled = false;
      step.addEventListener('click', () => show(index));
    });
    video.addEventListener('ended', () => show((current + 1) % steps.length));
    hold.addEventListener('click', () => {
      held = !held;
      sync();
    });

    new IntersectionObserver(
      entries => {
        clearTimeout(dwellTimer);
        if (entries[entries.length - 1].isIntersecting) {
          dwellTimer = setTimeout(() => {
            onScreen = true;
            sync();
          }, DWELL_MS);
        } else {
          onScreen = false;
          sync();
        }
      },
      { threshold: 0.35 },
    ).observe(reel.querySelector('.screen'));

    video.poster = `media/${steps[0].dataset.clip}.jpg`;
    hold.firstElementChild.textContent = held ? 'Play' : 'Pause';
    reel.classList.add('live');
  }

  // one clip plays while it is on the screen, until a hand stops it
  function setUpClip(clip) {
    const video = clip.querySelector('video');
    const hold = clip.querySelector('.hold');
    let held = !autoplay;
    let onScreen = false;

    function sync() {
      hold.firstElementChild.textContent = held ? 'Play' : 'Pause';
      if (!onScreen || held) {
        video.pause();
        return;
      }
      if (!video.src) video.src = video.dataset.src;
      video.play().catch(error => {
        if (error.name !== 'NotAllowedError') return;
        held = true;
        sync();
      });
    }

    hold.addEventListener('click', () => {
      held = !held;
      sync();
    });
    new IntersectionObserver(
      entries => {
        onScreen = entries[entries.length - 1].isIntersecting;
        sync();
      },
      { threshold: 0.35 },
    ).observe(video);
    clip.classList.add('live');
    sync();
  }

  const reel = document.querySelector('.reel');
  if (reel) setUpReel(reel);
  document.querySelectorAll('.clip').forEach(setUpClip);
})();
