// The page's screens by their routes: 'work/drone' is the screen at #work/drone, '' is the menu.
const NAME = 'Hector Lugo III';

export const screens = new Map();
for (const screen of document.querySelectorAll('section.screen')) {
  screens.set(screen.dataset.route, screen);
}

export const headingOf = route => screens.get(route).querySelector('.screen-title');
export const parentOf = route => route.split('/').slice(0, -1).join('/');
export const addressOf = route => (route ? '#' + route : location.pathname + location.search);

export function titleOf(route) {
  if (!route) return NAME;
  // the résumé's own heading is the name
  const title = route === 'resume' ? 'Résumé' : headingOf(route).textContent;
  return `${title} · ${NAME}`;
}

// Apps escape and capitalize a URL's fragment, and some links name an element on a screen (#contact).
// An unknown project leads to Projects, and anything else unknown to the menu.
export function routeOf(fragment) {
  let route;
  try {
    route = decodeURIComponent(fragment.split('?')[0]).toLowerCase();
  } catch {
    return '';
  }
  const screen = document.getElementById(route)?.closest('section.screen');
  if (screen) return screen.dataset.route;
  while (!screens.has(route)) route = parentOf(route);
  return route;
}

export function placeOf(fragment) {
  const el = document.getElementById(fragment);
  return el?.closest('section.screen') && !el.matches('.screen-title') ? el : null;
}
