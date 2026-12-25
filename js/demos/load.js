// Loads a figure's script when the figure nears the screen.
const DEMOS = [
  ['.reel, .clip', () => import('./clips.js')],
  ['.results', () => import('./results.js')],
  ['.search', () => import('./search.js')],
  ['.you', () => import('./you.js')],
  ['.drive', () => import('./drive.js')],
  ['.discs', () => import('./discs.js')],
  ['.moves', () => import('./moves.js')],
  ['.track', () => import('./flowcount.js')],
  ['.table', () => import('./poker.js')],
  ['.duck-reward', () => import('./microduck.js')],
  ['.every-issue', () => import('./every-issue.js')],
  ['.talk', () => import('./fighters.js')],
  ['.tkd', () => import('./taekwondo.js')],
  ['.fc', () => import('./fullcourt.js')],
];
// main is what scrolls: measured from the window, a figure below its edge would count as out of sight
const APPROACH = { root: document.getElementById('main'), rootMargin: '0px 0px 600px 0px' };

for (const [selector, load] of DEMOS) {
  const nearby = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    nearby.disconnect();
    load();
  }, APPROACH);
  for (const figure of document.querySelectorAll(selector)) nearby.observe(figure);
}
