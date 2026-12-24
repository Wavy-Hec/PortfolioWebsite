// The two bands around a screen: the section it is in, and the ways back and on.
import { make } from './dom.js';
import { reducedMotion } from './frames.js';
import { lists, projects } from './lists.js';
import { addressOf, screens } from './routes.js';
import { back, on, PHONE, wayBack } from './screens.js';

// Firefox gives a wheel's turn in lines, each about this long
const WHEEL_LINE_PX = 40;

const scroller = document.getElementById('main');
const topBand = document.querySelector('.band.top');
const bottomBand = document.querySelector('.band.bottom');
const sectionLinks = document.querySelectorAll('.home, .band-nav a');
const where = document.querySelector('.band-where');
const keyHints = document.querySelector('.band-keys');
const pause = document.querySelector('.pause');
const backControl = make('a', { className: 'back control' }, 'Back');
const nextControl = make('a', { className: 'next control' });

// a phone's bottom band holds the sections, so Back and Pause stand in the top one there
function placeControls() {
  if (PHONE.matches) {
    document.querySelector('.band-links').prepend(pause);
    topBand.prepend(backControl);
  } else {
    bottomBand.append(pause);
    where.before(backControl);
  }
}
PHONE.addEventListener('change', placeControls);
placeControls();
where.after(nextControl);

backControl.addEventListener('click', event => {
  event.preventDefault();
  back();
});

on('enter', /^/, route => {
  const [section] = route.split('/');
  for (const link of sectionLinks) {
    const here = link.hash.slice(1) === section;
    if (here) link.setAttribute('aria-current', route === section ? 'page' : 'true');
    else link.removeAttribute('aria-current');
  }
  keyHints.classList.toggle('picks', lists.has(route) || route === 'walk');
  backControl.hidden = !route;
  backControl.href = addressOf(wayBack());
});

on('enter', /^/, route => {
  topBand.classList.remove('lit');
  if (lists.has(route)) {
    delete topBand.dataset.color;
    return;
  }
  topBand.dataset.color = route.split('/').pop();
  if (reducedMotion.matches) return;
  // measuring here makes the animation start over
  topBand.getBoundingClientRect();
  topBand.classList.add('lit');
});

// on a phone Next is a row at the foot of a project, and elsewhere a control in the bottom band
projects.slice(1).forEach((next, k) => {
  const row = make(
    'a',
    { className: 'next-project', href: next.hash },
    make('span', { className: 'next-label' }, 'Next'),
    next.querySelector('.tile-title').cloneNode(true),
    next.querySelector('.tile-line').cloneNode(true),
  );
  screens.get(projects[k].hash.slice(1)).append(row);
});
on('enter', /^/, route => {
  const row = screens.get(route).querySelector('.next-project');
  nextControl.hidden = !row;
  if (!row) return;
  nextControl.href = row.hash;
  nextControl.textContent = 'Next: ' + row.querySelector('.tile-title').textContent;
});

function scrollByWheel(event) {
  // a pinch to zoom comes as a wheel with Ctrl
  if (event.ctrlKey) return;
  let unit = 1;
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) unit = WHEEL_LINE_PX;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) unit = scroller.clientHeight;
  scroller.scrollBy({ top: event.deltaY * unit });
}
topBand.addEventListener('wheel', scrollByWheel, { passive: true });
bottomBand.addEventListener('wheel', scrollByWheel, { passive: true });
