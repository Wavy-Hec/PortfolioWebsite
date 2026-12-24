// The row under a robot that plays recorded moves: a button for each move, lit while the robot is at
// it, and under them a range that stops the robot at any frame of the recording.
import { isPaused, pauseButton } from '../art/pause.js';
import { goOn, holdAt, perform, robotNow } from '../art/stage.js';
import { currentRoute } from '../screens.js';

const row = document.querySelector('.moves');
const buttons = [...row.querySelectorAll('.move')];
const hold = row.querySelector('.hold');
const range = row.querySelector('input');

const moving = ({ held }) => !held && !isPaused();

function show() {
  // the menu has this robot too
  const robot = currentRoute() === 'work/g1' && robotNow();
  if (!robot) return;
  const { frame, frameCount, fps, starts, move } = robot;
  buttons.forEach((button, k) => button.classList.toggle('on', k === move));
  hold.firstElementChild.textContent = moving(robot) ? 'Pause' : 'Play';
  range.max = frameCount - 1;
  range.value = frame;
  const into = ((frame - starts[move] + frameCount) % frameCount) / fps;
  const name = buttons[move]?.textContent.trim();
  range.setAttribute('aria-valuetext', `${name}, ${into.toFixed(1)} seconds`);
}

// Play lets go of the robot, and of the page's Pause too, which would still hold it
function toggle() {
  const robot = robotNow();
  if (!robot) return;
  if (moving(robot)) {
    holdAt(robot.seconds);
    return;
  }
  goOn();
  if (isPaused()) pauseButton.click();
}

buttons.forEach((button, k) => button.addEventListener('click', () => perform(k)));
hold.addEventListener('click', toggle);
range.addEventListener('input', () => {
  const robot = robotNow();
  if (robot) holdAt(range.value / robot.fps);
});
document.addEventListener('robotframe', show);
show();
