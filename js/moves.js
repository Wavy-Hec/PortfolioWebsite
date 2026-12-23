// The buttons under a robot that plays recorded moves: one for each, lit while the robot is at it.
(() => {
  'use strict';

  const C = window.CONSOLE;
  const buttons = [...document.querySelectorAll('.moves button')];
  const light = move => buttons.forEach((button, k) => button.classList.toggle('on', k === move));

  buttons.forEach((button, k) => button.addEventListener('click', () => C.perform(k)));
  document.addEventListener('robotmove', ({ detail }) => light(detail));
  light(C.atMove());
})();
