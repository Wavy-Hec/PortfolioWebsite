const status = document.getElementById('live-status');
let timer = 0;

export function announce(sentence) {
  // emptied first, so that a screen reader reads the same words out a second time
  status.textContent = '';
  clearTimeout(timer);
  timer = setTimeout(() => (status.textContent = sentence), 50);
}
