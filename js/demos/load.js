// Loads a figure's script when the figure nears the screen, so that a project's demo comes with its
// page and not before.
const DEMOS = [
  ['.reel, .clip', () => import('./clips.js')],
  ['.results', () => import('./results.js')],
  ['.search', () => import('./search.js')],
  ['.drive', () => import('./drive.js')],
  ['.discs', () => import('./discs.js')],
  ['.moves', () => import('./moves.js')],
  ['.track', () => import('./flowcount.js')],
];
const APPROACH_PX = 600;

const nearby = new IntersectionObserver(
  entries => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      nearby.unobserve(target);
      DEMOS.find(([selector]) => target.matches(selector))[1]();
    }
  },
  { rootMargin: `0px 0px ${APPROACH_PX}px 0px` },
);

for (const [selector] of DEMOS) {
  for (const figure of document.querySelectorAll(selector)) nearby.observe(figure);
}
