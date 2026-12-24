import { game, isHunted } from './state.js';

let audio = null;
let muted = false;
let alertMusic = 0;

// browsers keep an AudioContext suspended until it is resumed inside a real gesture
export function wakeAudio() {
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
}

export function beep(pitch, seconds, type = 'square', volume = 0.04) {
  if (muted || !game.open) return;
  wakeAudio();
  const start = audio.currentTime;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.value = pitch;
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.0008, start + seconds);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

export function pickupSound() {
  beep(880, 0.08);
  setTimeout(beep, 70, 1320, 0.1);
}

export function spottedSound() {
  beep(1660, 0.07, 'square', 0.05);
  setTimeout(beep, 80, 1976, 0.12, 'square', 0.05);
}

export function knockSound() {
  beep(180, 0.06, 'square', 0.06);
  setTimeout(beep, 90, 150, 0.07, 'square', 0.05);
}

export const chokeSound = () => beep(120, 0.12, 'sawtooth', 0.06);

export function clearSound() {
  [523, 659, 784, 1046].forEach((pitch, i) =>
    setTimeout(beep, 90 * i, pitch, 0.12, 'square', 0.05),
  );
}

export function gameOverSound() {
  [392, 330, 262, 196].forEach((pitch, i) =>
    setTimeout(beep, 160 * i, pitch, 0.22, 'sawtooth', 0.06),
  );
}

export function startAlertMusic() {
  if (alertMusic || muted) return;
  let step = 0;
  alertMusic = setInterval(() => {
    beep(step % 2 ? 330 : 247, 0.13, 'sawtooth', 0.05);
    step++;
  }, 230);
}

export function stopAlertMusic() {
  clearInterval(alertMusic);
  alertMusic = 0;
}

export function toggleSound() {
  muted = !muted;
  if (muted) stopAlertMusic();
  else if (isHunted()) startAlertMusic();
  return muted;
}
