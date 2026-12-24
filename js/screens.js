// The page's sections as screens, one at a time, each at its own address in the hash.
import { reducedMotion } from './frames.js';
import { addressOf, headingOf, parentOf, placeOf, routeOf, screens, titleOf } from './routes.js';

export const SCREEN_OUT_MS = 150;
export const SCREEN_IN_MS = 250;
export const PHONE = matchMedia('(width < 720px)');
// a phone tall enough to hold the lit project's art above the list
export const POOLED = matchMedia('(width < 720px) and (height >= 480px)');
export const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
// Safari refuses more than 100 history updates in 30 s
const SCROLL_SAVE_MS = 400;
const SPACE_ABOVE_PX = 24;
// lazy pictures, which load late in a scroller with a fade, but not the art's stills
const PICTURES =
  'img[loading="lazy"]:not(:is(.pool, .tile-art, .stage, .project-art > picture) .still)';

const scroller = document.getElementById('main');
const handlers = { leaving: [], leave: [], enter: [], select: [] };
let current = null;
let fading = null;
let stepBack = null;
let saveTimer = 0;

export const currentRoute = () => current;

export function selected() {
  const item = document.querySelector('section.screen:not([hidden]) :is(.item, .tile).is-selected');
  return item && (item.dataset.slug ?? item.hash.slice(1));
}

// Calls fn on the screens whose route test names or matches: at 'leaving' with { from, to }, at
// 'leave' with the route, at 'enter' with the route and { from, y }, at 'select' with the lit item.
export function on(event, test, fn) {
  handlers[event].push([test, fn]);
}

export function notify(event, route, ...news) {
  for (const [test, fn] of handlers[event]) {
    if (typeof test === 'string' ? test !== route : !test.test(route)) continue;
    try {
      fn(...news);
    } catch (error) {
      reportError(error);
    }
  }
}

function topOf(place) {
  const offset = place.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  return scroller.scrollTop + offset - SPACE_ABOVE_PX;
}

function show(route, y, place) {
  const from = current;
  if (from !== null) notify('leave', from, from);
  current = route;
  for (const [name, screen] of screens) {
    screen.hidden = name !== route;
    screen.inert = name !== route;
  }
  document.title = titleOf(route);
  for (const picture of screens.get(route).querySelectorAll(PICTURES)) picture.loading = 'eager';
  scroller.scrollTo({ top: place ? topOf(place) : y, behavior: 'instant' });
  // a visit that starts on the menu leaves the focus alone
  if (from !== null || route) headingOf(route).focus({ preventScroll: true });
  notify('enter', route, route, { from, y });
}

export const fadeOut = el =>
  el.animate({ opacity: [1, 0] }, { duration: SCREEN_OUT_MS, easing: 'ease-in', fill: 'forwards' });

function fadeIn() {
  const { route, y, place, timer, out } = fading;
  clearTimeout(timer);
  fading.in = screens
    .get(route)
    .animate({ opacity: [0, 1] }, { duration: SCREEN_IN_MS, easing: 'ease-out' });
  out.cancel();
  show(route, y, place);
}

export const nextRoute = () => (fading && !fading.in ? fading.route : null);

export function finishFade() {
  if (!fading) return;
  if (!fading.in) fadeIn();
  fading.in.cancel();
  fading = null;
}

function scrollToPlace(place) {
  scroller.scrollTo({ top: topOf(place), behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  place.tabIndex = -1;
  place.focus({ preventScroll: true });
}

function change(route, y, place) {
  finishFade();
  if (route === current) {
    if (place) scrollToPlace(place);
  } else if (reducedMotion.matches) {
    show(route, y, place);
  } else {
    const screen = screens.get(current);
    screen.inert = true;
    const timer = setTimeout(fadeIn, SCREEN_OUT_MS);
    fading = { route, y, place, timer, out: fadeOut(screen), in: null, isBack: false };
    notify('leaving', current, { from: current, to: route });
  }
}

const savedY = () => history.state?.y ?? 0;

function saveScroll() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (stepBack || nextRoute() !== null) return;
  history.replaceState({ ...history.state, y: Math.round(scroller.scrollTop) }, '');
}

function go(fragment, replace = false) {
  // history cannot change until the browser has taken its step back
  if (stepBack) {
    stepBack.next = () => go(fragment, replace);
    return;
  }
  const route = routeOf(fragment);
  const place = placeOf(fragment);
  // a second press changes nothing, but a place can be asked for as soon as its screen is there
  if (fading?.route === route && (nextRoute() !== null || !place)) return;
  finishFade();
  if (route !== current) {
    if (replace) {
      const { prev, prevY } = history.state ?? {};
      history.replaceState({ prev, prevY }, '', addressOf(route));
    } else {
      saveScroll();
      history.pushState({ prev: current, prevY: savedY() }, '', addressOf(route));
    }
  }
  change(route, 0, place);
}

// the walk, and what was opened on it, lead back to where the visitor came from, and anything else up
// a level
export function wayBack() {
  const { prev = '' } = history.state ?? {};
  return [current, prev].includes('walk') ? prev : parentOf(current);
}

// goes that way, by a step back in history only if that leads there, so never off the site
export function back() {
  if (stepBack || (nextRoute() !== null && fading.isBack)) return;
  finishFade();
  if (!current) return;
  const parent = wayBack();
  const { prev, prevY } = history.state ?? {};
  if (prev === parent) {
    saveScroll();
    stepBack = { route: parent, next: null };
    history.back();
    change(parent, prevY);
  } else {
    go(parent);
  }
  if (fading) fading.isBack = true;
}

function readAddress() {
  const fragment = location.hash.slice(1);
  const route = routeOf(fragment);
  if (route !== fragment) history.replaceState(history.state, '', addressOf(route));
  return { route, place: placeOf(fragment) };
}

export function land() {
  history.scrollRestoration = 'manual';
  const { route, place } = readAddress();
  show(route, savedY(), place);
  // as the page finishes loading, the browser scrolls to what the address now names, the heading
  if (place && document.readyState !== 'complete') {
    const stay = () => scroller.scrollTo({ top: topOf(place), behavior: 'instant' });
    addEventListener('load', () => setTimeout(stay), { once: true });
  }
  // the script in the page's head kept the other screens out of the first paint until now
  document.getElementById('first-paint')?.remove();
}

addEventListener('hashchange', () => {
  const { route, place } = readAddress();
  const taken = stepBack;
  stepBack = null;
  // back() has changed the screen already
  if (taken?.route !== route) change(route, savedY(), place);
  taken?.next?.();
});

scroller.addEventListener('scroll', () => {
  saveTimer ||= setTimeout(saveScroll, SCROLL_SAVE_MS);
});

document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  // Next replaces a project in history, so that Back is always one step to Projects
  go(link.hash.slice(1), link.matches('.next, .next-project'));
});

document.querySelector('a.skip').addEventListener('click', event => {
  event.preventDefault();
  headingOf(current).focus();
});
