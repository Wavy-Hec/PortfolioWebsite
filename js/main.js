// Everything the page runs. The words come first: the art starts once they are on the screen, or at
// once on a first visit, whose startup film needs it.
import './codec.js';
import './demos/load.js';
import './resume.js';
import { currentRoute, on } from './screens.js';

const root = document.documentElement;
// the résumé alone has no art
const PICTURED = /^(?!resume$)/;

function loadArt() {
  // its files side by side, not each once another has named it
  document.head.append(document.getElementById('art-files').content);
  const stage = import(root.classList.contains('boot') ? './art/startup.js' : './art/stage.js');
  Promise.all([stage, import('./art/entries.js')]).catch(() => root.classList.add('stills'));
}

// some browsers report no first contentful paint; the next frame stands in for it
function afterFirstPaint(then) {
  if (!(PerformanceObserver.supportedEntryTypes || []).includes('paint')) {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(then)));
    return;
  }
  const painted = new PerformanceObserver(list => {
    if (!list.getEntriesByName('first-contentful-paint').length) return;
    painted.disconnect();
    setTimeout(then);
  });
  painted.observe({ type: 'paint', buffered: true });
}

on('enter', PICTURED, loadArt);
if (root.classList.contains('boot')) loadArt();
else if (PICTURED.test(currentRoute())) afterFirstPaint(loadArt);
