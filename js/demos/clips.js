// Project footage: the drone's reel, five clips that play in turn, and the projects with one clip.
import { offFrame, onFrame, reducedMotion } from '../frames.js';

const autoplay = !reducedMotion.matches && !navigator.connection?.saveData;
// a link to a later section scrolls past the reel, so the reel starts once it has stayed this long
const DWELL_MS = 300;
const IN_VIEW = { threshold: 0.35 };

// plays a figure's video while it is on the screen, until the visitor holds it with the button
function setUpPlayer(figure, load) {
  const video = figure.querySelector('video');
  const button = figure.querySelector('.clip-pause');
  let held = !autoplay;
  let onScreen = false;

  function sync() {
    button.firstElementChild.textContent = held ? 'Play' : 'Pause';
    if (!onScreen || held) {
      video.pause();
      return;
    }
    if (!video.src) load();
    // a pause or a new clip rejects a play() that has not begun; only refused autoplay holds it
    video.play().catch(error => {
      if (error.name !== 'NotAllowedError') return;
      held = true;
      sync();
    });
  }

  button.addEventListener('click', () => {
    held = !held;
    sync();
  });
  sync();
  figure.classList.add('live');
  return {
    sync,
    show(on) {
      onScreen = on;
      sync();
    },
  };
}

function setUpReel(reel) {
  const video = reel.querySelector('video');
  const steps = [...reel.querySelectorAll('.step')];
  let current = 0;
  let dwellTimer = 0;

  function load() {
    const { clip, w, h, label } = steps[current].dataset;
    video.poster = `media/${clip}.jpg`;
    video.src = `media/${clip}.mp4`;
    video.width = w;
    video.height = h;
    video.setAttribute('aria-label', label);
  }

  function trackProgress() {
    const played = video.duration ? video.currentTime / video.duration : 0;
    steps[current].style.setProperty('--played', played.toFixed(3));
  }

  video.poster = `media/${steps[0].dataset.clip}.jpg`;
  const player = setUpPlayer(reel, load);

  function choose(index) {
    steps[current].style.removeProperty('--played');
    steps[current].setAttribute('aria-pressed', 'false');
    current = index;
    steps[current].setAttribute('aria-pressed', 'true');
    load();
    player.sync();
  }

  steps.forEach((step, index) => {
    step.disabled = false;
    step.addEventListener('click', () => choose(index));
  });
  video.addEventListener('ended', () => choose((current + 1) % steps.length));
  video.addEventListener('play', () => onFrame(trackProgress));
  video.addEventListener('pause', () => offFrame(trackProgress));

  new IntersectionObserver(entries => {
    clearTimeout(dwellTimer);
    if (entries.at(-1).isIntersecting) dwellTimer = setTimeout(player.show, DWELL_MS, true);
    else player.show(false);
  }, IN_VIEW).observe(reel.querySelector('.screen'));
}

function setUpClip(clip) {
  const video = clip.querySelector('video');
  const player = setUpPlayer(clip, () => (video.src = video.dataset.src));
  new IntersectionObserver(entries => player.show(entries.at(-1).isIntersecting), IN_VIEW).observe(
    video,
  );
}

document.querySelectorAll('.reel').forEach(setUpReel);
document.querySelectorAll('.clip').forEach(setUpClip);
