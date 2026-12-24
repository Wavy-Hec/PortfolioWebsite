// Everything the page runs. The words come first: the art starts once they are on the screen, or at
// once on a first visit, whose startup film needs it.
import './bands.js';
import './codec.js';
import './copy-email.js';
import './count.js';
import './demos/load.js';
import { reducedMotion } from './frames.js';
import './hover.js';
import './keys.js';
import './press.js';
import './reading-line.js';
import './resume.js';
import { currentRoute, land, on } from './screens.js';

const root = document.documentElement;
const ROUTES_WITH_ART = /^(?!resume$)/;

function loadArt() {
  // its files side by side, not each once another has named it
  document.head.append(document.getElementById('art-files').content);
  const stage = import(root.classList.contains('boot') ? './art/startup.js' : './art/stage.js');
  Promise.all([stage, import('./art/entries.js')]).catch(() => root.classList.add('stills'));
}

const loadWalk = () => import('./walk/walk.js').catch(() => root.classList.add('no-walk'));

function afterFirstPaint(then) {
  const painted = new PerformanceObserver(list => {
    if (!list.getEntriesByName('first-contentful-paint').length) return;
    painted.disconnect();
    setTimeout(then);
  });
  painted.observe({ type: 'paint', buffered: true });
}

// css/console.css draws its squares in whole device pixels
function measurePixel() {
  root.style.setProperty('--dpx', 1 / devicePixelRatio + 'px');
  const ratio = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
  ratio.addEventListener('change', measurePixel, { once: true });
}

measurePixel();
if (reducedMotion.matches) root.style.setProperty('--select-ms', '0ms');
land();

on('enter', ROUTES_WITH_ART, loadArt);
if (root.classList.contains('boot')) loadArt();
else if (ROUTES_WITH_ART.test(currentRoute())) afterFirstPaint(loadArt);

on('enter', 'walk', loadWalk);
if (currentRoute() === 'walk') loadWalk();
