// The buttons under a robot that plays recorded moves: one for each, lit while the robot is at it.
import { currentMove, perform } from '../art/stage.js';

const buttons = [...document.querySelectorAll('.moves button')];
const light = move => buttons.forEach((button, k) => button.classList.toggle('on', k === move));

buttons.forEach((button, k) => button.addEventListener('click', () => perform(k)));
document.addEventListener('robotmove', ({ detail }) => light(detail));
light(currentMove());
