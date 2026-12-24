// Lights what a finger taps, but not what it touches on its way to scroll.
const TAP_DELAY_MS = 100;
const TAP_SLOP_PX = 10;

let press = null;

function unpress() {
  if (!press) return;
  clearTimeout(press.timer);
  press.target.classList.remove('pressed');
  press = null;
}

document.addEventListener('pointerdown', event => {
  if (!event.isPrimary) return;
  unpress();
  const target = event.target.closest('.item, .tile, .next-project, .control');
  if (event.pointerType !== 'touch' || !target) return;
  const timer = setTimeout(() => target.classList.add('pressed'), TAP_DELAY_MS);
  press = { id: event.pointerId, target, timer, x: event.clientX, y: event.clientY };
});

document.addEventListener('pointermove', event => {
  if (event.pointerId !== press?.id) return;
  if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > TAP_SLOP_PX) unpress();
});

document.addEventListener('pointerup', event => {
  if (event.pointerId !== press?.id) return;
  const { target } = press;
  unpress();
  target.classList.add('pressed');
  requestAnimationFrame(() => requestAnimationFrame(() => target.classList.remove('pressed')));
});

document.addEventListener('pointercancel', event => {
  if (event.pointerId === press?.id) unpress();
});
document.addEventListener('contextmenu', unpress);
