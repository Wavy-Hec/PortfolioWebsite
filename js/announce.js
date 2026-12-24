// The page's one voice for screen readers.
const status = document.getElementById('live-status');
let timer = 0;

export function announce(sentence) {
  // emptied first, so that the same words are read out a second time
  status.textContent = '';
  clearTimeout(timer);
  if (sentence) timer = setTimeout(() => (status.textContent = sentence), 50);
}

export const announced = () => status.textContent;
