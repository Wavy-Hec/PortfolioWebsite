import { reducedMotion } from '../frames.js';
import { startGlitches, stopGlitches } from './colonel.js';
import { parts } from './dialog.js';

const { message, needle } = parts;
let typing = 0;

export function startCall(text) {
  startGlitches();
  needle.style.left = '42.5%'; // 140.85 on a dial from 140 to 142
  if (reducedMotion.matches) {
    message.textContent = text;
    return;
  }
  let typed = 0;
  message.textContent = '';
  typing = setInterval(() => {
    typed += 2;
    message.textContent = text.slice(0, typed);
    if (typed >= text.length) clearInterval(typing);
  }, 16);
}

export function endCall() {
  clearInterval(typing);
  stopGlitches();
}

export function tuneIn(element) {
  if (reducedMotion.matches) return;
  let step = 0;
  element.textContent = '140.00';
  const timer = setInterval(() => {
    step++;
    element.textContent = (140 + (0.85 * step) / 8).toFixed(2);
    if (step === 8) clearInterval(timer);
  }, 50);
}
