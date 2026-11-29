// The page's sections as screens, one at a time, each at its own address in the hash: the menu
// (''), work, work/<slug>, experience, research and about. window.CONSOLE reads and changes the
// screen, and tells other scripts when one is entered or left.
(() => {
  'use strict';

  const NAME = 'Hector Lugo III';
  const screens = new Map();
  for (const screen of document.querySelectorAll('section.screen[data-route]')) {
    screens.set(screen.dataset.route, screen);
  }
  if (!screens.has('')) return;

  const handlers = { enter: [], leave: [] };
  let current = null;

  // an unknown address shows its closest parent: work/zzz shows work, anything else the menu
  function closest(route) {
    while (!screens.has(route)) {
      const cut = route.lastIndexOf('/');
      if (cut < 0) return '';
      route = route.slice(0, cut);
    }
    return route;
  }

  const addressOf = route => (route ? '#' + route : location.pathname + location.search);
  const headingOf = route => screens.get(route).querySelector('.screen-h');

  function titleOf(route) {
    if (!route) return NAME;
    return headingOf(route).textContent.replace(/\s+/g, ' ').trim() + ' · ' + NAME;
  }

  function notify(event, route) {
    for (const [test, fn] of handlers[event]) {
      const hit = typeof test === 'string' ? test === route : test.test(route);
      if (hit) fn(route);
    }
  }

  function show(route, moveFocus) {
    if (route === current) return;
    if (current !== null) notify('leave', current);
    current = route;
    for (const [name, screen] of screens) {
      screen.hidden = name !== route;
      screen.inert = name !== route;
    }
    document.title = titleOf(route);
    if (moveFocus) {
      scrollTo({ top: 0, behavior: 'instant' });
      headingOf(route).focus({ preventScroll: true });
    }
    notify('enter', route);
  }

  // the route the address asks for, with an unknown address replaced by the one shown
  function routeFromAddress() {
    const asked = location.hash.slice(1);
    const route = closest(asked);
    if (route !== asked) history.replaceState(history.state, '', addressOf(route));
    return route;
  }

  window.CONSOLE = {
    route: () => current,
    go(route) {
      route = closest(route);
      if (route === current) return;
      history.pushState(null, '', addressOf(route));
      show(route, true);
    },
    on(event, test, fn) {
      handlers[event].push([test, fn]);
    },
  };

  addEventListener('hashchange', () => show(routeFromAddress(), true));

  // the skip link goes to the screen's heading, not to an address of its own
  document.querySelector('a.skip').addEventListener('click', event => {
    event.preventDefault();
    headingOf(current).focus();
  });

  // a deep link lands on its screen's heading; the home address starts at the top, like any page
  const landing = routeFromAddress();
  show(landing, landing !== '');
})();
