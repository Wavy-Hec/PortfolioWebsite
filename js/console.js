// The page's sections as screens, one at a time, each at its own address in the hash. CONSOLE.on
// tells other scripts of 'leaving', 'leave', 'enter' and 'select'.
(() => {
  'use strict';

  const NAME = 'Hector Lugo III';
  const HOVER_REST_MS = 120;
  // a hand holding the pointer still trembles about this much
  const REST_RADIUS_PX = 4;
  const SELECT_MS = 200;
  const SCREEN_OUT_MS = 150;
  const SCREEN_IN_MS = 250;
  // Safari refuses more than 100 history updates in 30 s
  const SCROLL_SAVE_MS = 400;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FINE = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const PHONE = matchMedia('(width < 720px)');
  // a phone tall enough holds Work's pool over its list
  const POOLED = matchMedia('(width < 720px) and (height >= 480px)');
  // the list rests this long before the light follows it
  const READ_REST_MS = 120;
  // a touch held this still this long is a press, as a phone's own tap delay has it
  const TAP_DELAY_MS = 100;
  const TAP_SLOP_PX = 10;
  // a wheel that turns in lines, as Firefox's does, scrolls about this far a line
  const WHEEL_LINE_PX = 40;
  // the art's stills (css/stills.css), and not the reel's poster, which shares their class
  const ART_STILLS = ':is(.pool, .slot-art, .stage, .save-art > picture) .still';
  const COPY_ANSWER_MS = 2000;

  const screens = new Map();
  for (const screen of document.querySelectorAll('section.screen[data-route]')) {
    screens.set(screen.dataset.route, screen);
  }
  if (!screens.has('')) return;

  const handlers = { leaving: [], leave: [], enter: [], select: [] };
  let current = null;
  const scroller = document.getElementById('main');

  // work/zzz falls back to work, anything else to the menu
  function closest(route) {
    while (!screens.has(route)) {
      const cut = route.lastIndexOf('/');
      if (cut < 0) return '';
      route = route.slice(0, cut);
    }
    return route;
  }

  // apps escape and capitalize a hash, and old links name an element on a screen (#contact)
  function resolve(asked) {
    try {
      asked = decodeURIComponent(asked.split('?')[0]).toLowerCase();
    } catch {
      return '';
    }
    const holder = document.getElementById(asked);
    const screen = holder && holder.closest('section.screen[data-route]');
    return screen ? screen.dataset.route : closest(asked);
  }

  const addressOf = route => (route ? '#' + route : location.pathname + location.search);
  const parentOf = route => route.slice(0, Math.max(0, route.lastIndexOf('/')));
  const headingOf = route => screens.get(route).querySelector('.screen-h');
  const textOf = el => el.textContent.replace(/\s+/g, ' ').trim();
  // the résumé is headed by the name itself
  const titleOf = route =>
    route ? (route === 'resume' ? 'Résumé' : textOf(headingOf(route))) + ' · ' + NAME : NAME;
  const savedY = () => (history.state && history.state.y) || 0;

  function notify(event, route, value = route) {
    for (const [test, fn] of handlers[event]) {
      const hit = typeof test === 'string' ? test === route : test.test(route);
      if (!hit) continue;
      try {
        fn(value);
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }

  const saveData = document.querySelector('.save-data');
  const panels = new Map();

  // beside the shelves: what the project is, what came of it, and the way in
  function panelOf(slot) {
    const route = 'work/' + slot.dataset.slug;
    const save = screens.get(route);
    const title = document.createElement('h3');
    title.append(...headingOf(route).cloneNode(true).childNodes);
    const line = save.querySelector('.save-line').cloneNode(true);
    const open = document.createElement('a');
    open.className = 'open act main ctl';
    open.href = '#' + route;
    const name = document.createElement('span');
    name.className = 'sr-only';
    name.textContent = ': ' + textOf(slot.querySelector('.slot-title'));
    open.append('Open project', name);
    const links = document.createElement('p');
    links.className = 'save-links';
    links.append(open);
    for (const link of save.querySelectorAll('.save-links a[href^="http"]')) {
      const copy = link.cloneNode(true);
      copy.classList.remove('main');
      links.append(' ', copy);
    }
    const points = save.querySelector('.points').cloneNode(true);
    const panel = document.createElement('div');
    panel.className = 'save-panel';
    panel.dataset.color = slot.dataset.slug;
    panel.append(title, line, links, points);
    return panel;
  }

  function showSave(slot) {
    const hadFocus = saveData.contains(document.activeElement);
    for (const [other, panel] of panels) lightUp(panel, other === slot);
    saveData.hidden = false;
    if (hadFocus) panels.get(slot).querySelector('.open').focus({ preventScroll: true });
  }

  const lightUp = (item, on) => item.classList.toggle('is-selected', on);

  const menu = {
    items: [...document.querySelectorAll('.menu .item')],
    value: item => item.getAttribute('href').replace(/^#/, ''),
    light(item, on) {
      lightUp(item, on);
      if (!FINE) return;
      if (on) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    },
    show(item) {
      for (const still of document.querySelectorAll('.pool > picture')) {
        still.classList.toggle('on', still.dataset.for === menu.value(item));
      }
    },
  };
  const work = {
    items: [...document.querySelectorAll('.saves .slot')],
    value: slot => slot.dataset.slug,
    light: lightUp,
    show: FINE ? showSave : null,
    panel: saveData,
  };
  for (const slot of work.items) panels.set(slot, panelOf(slot));
  saveData.append(...panels.values());
  const lists = new Map([
    ['', menu],
    ['work', work],
  ]);

  function counted(slot, lead = 'Projects, ') {
    const n = work.items.indexOf(slot) + 1;
    const total = work.items.length;
    const said = document.createElement('span');
    said.className = 'sr-only';
    said.textContent = `Projects, ${n} of ${total}`;
    const number = document.createElement('span');
    number.className = 'number';
    number.textContent = n;
    const shown = document.createElement('span');
    shown.setAttribute('aria-hidden', 'true');
    shown.append(lead, number, ` of ${total}`);
    return [said, shown];
  }

  const slotOf = route => work.items.find(slot => 'work/' + slot.dataset.slug === route);

  function whereOf(route) {
    const opened = slotOf(route);
    if (opened) return counted(opened);
    if (route !== 'work')
      return [route ? sections.find(link => link.hash === '#' + route).textContent : ''];
    return work.selected ? counted(work.selected) : ['Projects'];
  }

  const where = document.querySelector('.band-where');
  const backControl = document.createElement('a');
  backControl.className = 'back ctl';
  backControl.textContent = 'Back';
  where.before(backControl);
  const nextControl = document.createElement('a');
  nextControl.className = 'next ctl';
  where.after(nextControl);
  const home = document.querySelector('.home');
  const topBand = document.querySelector('.band.top');
  const sections = [...document.querySelectorAll('.band-nav a')];
  const keyHints = document.querySelector('.band-keys');

  function markSection(route) {
    const [section] = route.split('/');
    for (const link of sections) {
      const here = link.hash === '#' + section;
      if (here) link.setAttribute('aria-current', section === route ? 'page' : 'true');
      else link.removeAttribute('aria-current');
    }
  }

  // opening a screen lights the top band in its color, and the light fades (css/console.css)
  function lightBand(route) {
    topBand.classList.remove('lit');
    const plain = route === '' || route === 'work';
    if (plain) delete topBand.dataset.color;
    else topBand.dataset.color = route.split('/').pop();
    if (REDUCED || plain) return;
    // read between the two, so that the animation starts over
    topBand.getBoundingClientRect();
    topBand.classList.add('lit');
  }

  const count = document.createElement('p');
  count.className = 'count';
  count.hidden = true;
  scroller.querySelector('canvas.lattice').after(count);
  let counting = null;

  function countOf(route) {
    if (!POOLED.matches) return null;
    if (route === 'work') return work.selected;
    const opened = slotOf(route);
    return opened && !screens.get(route).querySelector('.save-art.demo') ? opened : null;
  }

  function holdPool() {
    const opened = slotOf(current);
    if (POOLED.matches && (opened || (current === 'work' && !work.selected))) {
      select(work, opened || work.items[0]);
    }
    showCount(countOf(current));
  }

  function showCount(slot) {
    count.hidden = !slot;
    count.classList.toggle('held', current === 'work');
    if (slot === counting) return;
    counting = slot;
    if (slot) count.replaceChildren(...counted(slot, ''));
  }

  function unselect(list) {
    if (!list.selected) return;
    list.light(list.selected, false);
    list.selected = null;
    for (const item of list.items) item.tabIndex = item === list.items[0] ? 0 : -1;
    if (list === lists.get(current)) where.replaceChildren(...whereOf(current));
  }

  function select(list, item) {
    if (item === list.selected) return;
    if (list.selected) list.light(list.selected, false);
    list.selected = item;
    list.light(item, true);
    for (const other of list.items) other.tabIndex = other === item ? 0 : -1;
    if (list.show) list.show(item);
    if (list !== lists.get(current)) return;
    where.replaceChildren(...whereOf(current));
    showCount(countOf(current));
    notify('select', current, list.value(item));
  }

  // up and down go to the nearest box that way, sideways distance counting double
  function neighbour(list, key) {
    const at = list.items.indexOf(list.selected);
    if (key === 'ArrowLeft') return list.items[at - 1];
    if (key === 'ArrowRight') return list.items[at + 1];
    const from = list.selected.getBoundingClientRect();
    const fromX = from.left + from.width / 2;
    const fromY = from.top + from.height / 2;
    const down = key === 'ArrowDown';
    let best = null;
    let bestScore = Infinity;
    for (const item of list.items) {
      const box = item.getBoundingClientRect();
      // boxes that abut may overlap by a hair
      const slack = Math.min(box.height, from.height) / 2;
      if (down ? box.top < from.bottom - slack : box.bottom > from.top + slack) continue;
      const score =
        Math.abs(box.top + box.height / 2 - fromY) + 2 * Math.abs(box.left + box.width / 2 - fromX);
      if (score < bestScore) {
        best = item;
        bestScore = score;
      }
    }
    return best;
  }

  function headsInto(a, b, box) {
    let near = 0;
    let far = Infinity;
    for (const [start, step, low, high] of [
      [a.x, b.x - a.x, box.left, box.right],
      [a.y, b.y - a.y, box.top, box.bottom],
    ]) {
      if (step) {
        const t1 = (low - start) / step;
        const t2 = (high - start) / step;
        near = Math.max(near, Math.min(t1, t2));
        far = Math.min(far, Math.max(t1, t2));
      } else if (start < low || start > high) {
        return false;
      }
    }
    return near <= far;
  }

  let resting = null;

  function rest(list, item, point) {
    if (resting) clearTimeout(resting.timer);
    resting = null;
    if (!item) return;
    const timer = setTimeout(() => {
      resting = null;
      const keyboard = list.items.includes(document.activeElement);
      select(list, item);
      if (keyboard) item.focus({ preventScroll: true });
    }, HOVER_REST_MS);
    resting = { item, timer, x: point.x, y: point.y };
  }

  // a hand holding still drifts a few pixels; a steady drift toward the panel is aim
  function still(list, point) {
    if (Math.hypot(point.x - resting.x, point.y - resting.y) > REST_RADIUS_PX) return false;
    return !list.panel || !headsInto(resting, point, list.panel.getBoundingClientRect());
  }

  let saveTimer = 0;

  // the project a visitor is at, which the list stands at again when a phone is turned
  let passed = null;

  // the one nearest the middle of the window; of those as near, the one it was
  function middleOne() {
    const { top, height } = scroller.getBoundingClientRect();
    const away = slot => {
      const box = slot.getBoundingClientRect();
      return Math.abs(box.top + box.height / 2 - top - height / 2);
    };
    const nearer = (nearest, slot) => (away(slot) < away(nearest) - 1 ? slot : nearest);
    return work.items.reduce(nearer, passed || work.items[0]);
  }

  function saveScroll() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (fadingOut() || backing) return;
    history.replaceState({ ...history.state, y: Math.round(scroller.scrollTop) }, '');
    if (current === 'work') passed = work.selected || middleOne();
  }

  let lastOpened = null;

  function lightOpened() {
    for (const item of menu.items) {
      if (item === lastOpened && PHONE.matches) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
    select(menu, lastOpened);
  }

  // a link may name a thing on a screen: the screen comes up already scrolled to it
  let placeAsked = null;
  const PLACE_AIR_PX = 24;

  function placeOn(asked) {
    const el = asked && document.getElementById(asked);
    const inside = el && !el.matches('.screen-h') && el.closest('section.screen');
    return inside ? el : null;
  }

  function topOf(el) {
    const from = scroller.getBoundingClientRect().top - scroller.scrollTop;
    return Math.max(0, el.getBoundingClientRect().top - from - PLACE_AIR_PX);
  }

  function reach() {
    const place = placeAsked;
    placeAsked = null;
    scroller.scrollTo({ top: topOf(place), behavior: REDUCED ? 'instant' : 'smooth' });
    place.setAttribute('tabindex', '-1');
    place.focus({ preventScroll: true });
  }

  function show(route, y, focus) {
    rest();
    const from = current;
    if (from !== null) notify('leave', from);
    if (from === '' && !FINE) {
      lastOpened = menu.items.find(item => menu.value(item) === route) || lastOpened;
    }
    reading = false;
    clearTimeout(readTimer);
    current = route;
    if (!route && lastOpened) lightOpened();
    for (const [name, screen] of screens) {
      screen.hidden = name !== route;
      screen.inert = name !== route;
    }
    document.title = titleOf(route);
    // the browser does not look ahead for pictures through the scroller's fade
    for (const picture of screens.get(route).querySelectorAll('img[loading="lazy"]')) {
      if (!picture.closest('.later') && !picture.matches(ART_STILLS)) picture.loading = 'eager';
    }
    const opened = slotOf(route);
    if (opened && work.selected) select(work, opened);
    where.replaceChildren(...whereOf(route));
    backControl.hidden = !route;
    if (route) backControl.setAttribute('href', addressOf(parentOf(route)));
    const next = opened && work.items[work.items.indexOf(opened) + 1];
    nextControl.hidden = !next;
    if (next) {
      nextControl.setAttribute('href', '#work/' + next.dataset.slug);
      nextControl.textContent = 'Next: ' + textOf(next.querySelector('.slot-title'));
    }
    if (route) home.removeAttribute('aria-current');
    else home.setAttribute('aria-current', 'page');
    markSection(route);
    lightBand(route);
    keyHints.classList.toggle('picks', lists.has(route));
    const place = placeAsked;
    placeAsked = null;
    scroller.scrollTo({ top: place ? topOf(place) : y, behavior: 'instant' });
    if (route === 'work' && POOLED.matches) {
      const left = slotOf(from);
      if (left) {
        select(work, left);
        scroller.scrollTo({ top: scrollMeeting(left), behavior: 'instant' });
      } else {
        select(work, y ? rowOnLine() : work.items[0]);
      }
    }
    holdPool();
    if (focus) headingOf(route).focus({ preventScroll: true });
    notify('enter', route);
  }

  let fading = null;
  const fadingOut = () => Boolean(fading && !fading.in);

  function change(route, y) {
    settle();
    if (route === current) {
      if (placeAsked) reach();
      return;
    }
    if (REDUCED) {
      show(route, y, true);
      return;
    }
    const leaving = screens.get(current);
    leaving.inert = true;
    clearTimeout(readTimer);
    const out = leaving.animate(
      { opacity: [1, 0] },
      { duration: SCREEN_OUT_MS, easing: 'ease-in', fill: 'forwards' },
    );
    fading = { route, y, out, in: null, timer: setTimeout(fadeIn, SCREEN_OUT_MS) };
    if (countOf(route) !== counting) {
      fading.countOut = count.animate(
        { opacity: [1, 0] },
        { duration: SCREEN_OUT_MS, easing: 'ease-in', fill: 'forwards' },
      );
    }
    notify('leaving', current, { from: current, to: route });
  }

  function fadeIn() {
    const { route, y, out, timer, countOut } = fading;
    clearTimeout(timer);
    if (countOut) countOut.cancel();
    fading.in = screens
      .get(route)
      .animate({ opacity: [0, 1] }, { duration: SCREEN_IN_MS, easing: 'ease-out' });
    out.cancel();
    show(route, y, true);
  }

  function settle() {
    if (!fading) return;
    const ending = fading;
    if (!ending.in) fadeIn();
    ending.in.cancel();
    if (fading === ending) fading = null;
  }

  function routeFromAddress() {
    const asked = location.hash.slice(1);
    placeAsked = placeOn(asked);
    const route = resolve(asked);
    if (route !== asked) history.replaceState(history.state, '', addressOf(route));
    return route;
  }

  let backing = null;

  function go(route, replace = false) {
    if (backing) {
      backing.then = () => go(route, replace);
      return;
    }
    const place = placeOn(route);
    route = resolve(route);
    // a second press on the way there changes nothing, but a place on the screen can be asked for as
    // soon as the screen has come
    if (fading && fading.route === route && (fadingOut() || !place)) return;
    settle();
    placeAsked = place;
    if (route === current) {
      if (place) reach();
      return;
    }
    if (replace) {
      const { prev, prevY } = history.state || {};
      history.replaceState({ prev, prevY }, '', addressOf(route));
    } else {
      saveScroll();
      history.pushState({ prev: current, prevY: savedY() }, '', addressOf(route));
    }
    change(route, 0);
  }

  // history only where the entry before is the parent, so Back never leads off the site
  function back() {
    if (backing || (fadingOut() && fading.back)) return;
    settle();
    if (!current) return;
    const parent = parentOf(current);
    if (history.state && history.state.prev === parent) {
      const y = history.state.prevY || 0;
      saveScroll();
      backing = { route: parent, then: null };
      history.back();
      change(parent, y);
    } else {
      go(parent);
    }
    if (fading) fading.back = true;
  }

  window.CONSOLE = {
    SCREEN_OUT_MS,
    SCREEN_IN_MS,
    PHONE,
    POOLED,
    route: () => current,
    selected() {
      const list = lists.get(current);
      return list && list.selected ? list.value(list.selected) : null;
    },
    go,
    back,
    on(event, test, fn) {
      handlers[event].push([test, fn]);
    },
  };

  saveData.hidden = true;
  for (const list of lists.values()) {
    for (const item of list.items) item.tabIndex = item === list.items[0] ? 0 : -1;
    if (FINE) select(list, list.items[0]);
  }
  if (!FINE) select(menu, menu.items[0]);
  document.documentElement.style.setProperty('--select-ms', (REDUCED ? 0 : SELECT_MS) + 'ms');

  function followRatio() {
    document.documentElement.style.setProperty('--dpx', 1 / devicePixelRatio + 'px');
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', followRatio, {
      once: true,
    });
  }
  followRatio();

  addEventListener('hashchange', () => {
    const route = routeFromAddress();
    const landed = backing;
    backing = null;
    if (!landed || landed.route !== route) change(route, savedY());
    if (landed && landed.then) landed.then();
  });
  POOLED.addEventListener('change', () => {
    const slot = work.selected || passed;
    if (!POOLED.matches && !FINE) unselect(work);
    if (current === 'work' && slot) standAt(slot);
    holdPool();
  });
  scroller.addEventListener(
    'scroll',
    () => {
      if (!saveTimer) saveTimer = setTimeout(saveScroll, SCROLL_SAVE_MS);
    },
    { passive: true },
  );

  // a reading line runs down Work's list with the scroll, and the row on it is lit
  let reading = false;
  let readTimer = 0;

  function readingLine() {
    const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
    const middle = slot => {
      const box = slot.getBoundingClientRect();
      return box.top + box.height / 2 - origin;
    };
    return {
      most: scroller.scrollHeight - scroller.clientHeight,
      first: middle(work.items[0]),
      last: middle(work.items[work.items.length - 1]),
      middle,
    };
  }

  function rowOnLine() {
    const { most, first, last, middle } = readingLine();
    const line = first + (scroller.scrollTop / most) * (last - first);
    let nearest = work.items[0];
    for (const slot of work.items) {
      if (Math.abs(middle(slot) - line) < Math.abs(middle(nearest) - line)) nearest = slot;
    }
    return nearest;
  }

  function scrollMeeting(slot) {
    const { most, first, last, middle } = readingLine();
    return (most * (middle(slot) - first)) / (last - first);
  }

  function standAt(slot) {
    if (POOLED.matches) {
      select(work, slot);
      scroller.scrollTo({ top: scrollMeeting(slot), behavior: 'instant' });
    } else {
      slot.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }

  function readList() {
    if (current === 'work' && POOLED.matches && !fadingOut()) select(work, rowOnLine());
  }

  scroller.addEventListener(
    'scroll',
    () => {
      if (!reading) return;
      clearTimeout(readTimer);
      readTimer = setTimeout(readList, READ_REST_MS);
    },
    { passive: true },
  );
  for (const type of ['touchstart', 'wheel']) {
    scroller.addEventListener(type, () => (reading = true), { passive: true });
  }

  // the bands stand outside the scroller; a pinch to zoom comes as a wheel with Ctrl
  for (const band of document.querySelectorAll('.band.top, .band.bottom')) {
    band.addEventListener(
      'wheel',
      event => {
        if (event.ctrlKey) return;
        let unit = 1;
        if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) unit = WHEEL_LINE_PX;
        if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) unit = scroller.clientHeight;
        reading = true;
        scroller.scrollBy({ top: event.deltaY * unit });
      },
      { passive: true },
    );
  }

  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.button) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(link.getAttribute('href').slice(1));
  });

  backControl.addEventListener('click', event => {
    event.preventDefault();
    back();
  });

  // a Next replaces its save in history, so Back is always one step to Work
  function goNext(event) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(event.currentTarget.getAttribute('href').slice(1), true);
  }
  nextControl.addEventListener('click', goNext);

  work.items.slice(1).forEach((next, k) => {
    const row = document.createElement('a');
    row.className = 'next-save';
    row.href = '#work/' + next.dataset.slug;
    const word = document.createElement('span');
    word.className = 'next-word';
    word.textContent = 'Next';
    row.append(
      word,
      next.querySelector('.slot-title').cloneNode(true),
      next.querySelector('.slot-line').cloneNode(true),
    );
    row.addEventListener('click', goNext);
    screens.get('work/' + work.items[k].dataset.slug).append(row);
  });

  document.querySelector('a.skip').addEventListener('click', event => {
    event.preventDefault();
    headingOf(current).focus();
  });

  const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const SCROLL_KEYS = [' ', 'PageUp', 'PageDown', 'Home', 'End', ...ARROWS];

  document.addEventListener(
    'keydown',
    event => {
      if (document.activeElement === document.body && SCROLL_KEYS.includes(event.key)) {
        scroller.focus({ preventScroll: true });
      }
    },
    true,
  );

  const idle = () => document.activeElement.matches('body, main, .screen-h');

  function forIncoming(key) {
    if (!fadingOut()) return false;
    if (key !== 'Enter') return true;
    const list = lists.get(current);
    const pressed = idle() ? list && list.selected : document.activeElement;
    if (pressed && !screens.get(current).contains(pressed)) return false;
    const link = pressed && pressed.closest('a[href^="#"]');
    return !link || resolve(link.getAttribute('href').slice(1)) !== fading.route;
  }

  document.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.matches('input, textarea, [contenteditable]')) return;
    if (event.key === 'Escape' || event.key === 'Backspace') {
      event.preventDefault();
      back();
      return;
    }
    const arrow = ARROWS.includes(event.key);
    if (!arrow && event.key !== 'Enter') return;
    if (forIncoming(event.key)) {
      if (!arrow) event.preventDefault();
      settle();
    }
    const list = lists.get(current);
    if (!list) return;
    if (arrow) {
      event.preventDefault();
      reading = false;
      clearTimeout(readTimer);
      document.documentElement.classList.toggle('held', event.repeat);
      const next = list.selected ? neighbour(list, event.key) : list.items[0];
      if (!next) return;
      select(list, next);
      next.focus();
    } else if (list.selected && idle()) {
      list.selected.click();
    }
  });

  for (const type of ['keyup', 'blur']) {
    addEventListener(type, () => document.documentElement.classList.remove('held'));
  }
  const copyControl = document.querySelector('.band-copy');
  const address = document.querySelector('.band-email').getAttribute('href').replace('mailto:', '');
  const liveStatus = document.getElementById('live-status');
  let answerTimer = 0;
  copyControl.hidden = !navigator.clipboard;

  function answerCopy(state, sentence) {
    copyControl.classList.remove('copied', 'refused');
    copyControl.classList.add(state);
    window.SUMI.announce(sentence);
    clearTimeout(answerTimer);
    answerTimer = setTimeout(() => {
      copyControl.classList.remove(state);
      if (liveStatus.textContent === sentence) window.SUMI.announce('');
    }, COPY_ANSWER_MS);
  }

  copyControl.addEventListener('click', () =>
    navigator.clipboard.writeText(address).then(
      () => answerCopy('copied', 'The address is copied.'),
      () => answerCopy('refused', 'The address could not be copied.'),
    ),
  );

  // a finger lights only a tap: still for a tap's delay, or let go before it
  let press = null;

  function unpress() {
    if (!press) return;
    clearTimeout(press.timer);
    press.target.classList.remove('pressed');
    press = null;
  }

  const sameFinger = event => press && event.pointerId === press.id;

  document.addEventListener(
    'pointerdown',
    event => {
      if (!event.isPrimary) return;
      unpress();
      const target = event.target.closest('.item, .slot, .next-save, .ctl');
      if (event.pointerType !== 'touch' || !target) return;
      const timer = setTimeout(() => target.classList.add('pressed'), TAP_DELAY_MS);
      press = { id: event.pointerId, target, timer, x: event.clientX, y: event.clientY };
    },
    { passive: true },
  );
  document.addEventListener(
    'pointermove',
    event => {
      if (!sameFinger(event)) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > TAP_SLOP_PX) unpress();
    },
    { passive: true },
  );
  document.addEventListener(
    'pointercancel',
    event => {
      if (sameFinger(event)) unpress();
    },
    { passive: true },
  );
  document.addEventListener('contextmenu', unpress);
  document.addEventListener(
    'pointerup',
    event => {
      if (!sameFinger(event)) return;
      const { target } = press;
      clearTimeout(press.timer);
      press = null;
      target.classList.add('pressed');
      requestAnimationFrame(() => requestAnimationFrame(() => target.classList.remove('pressed')));
    },
    { passive: true },
  );

  // a phone's bottom bar is the sections, so Pause and Back stand in the top band there
  const pause = document.querySelector('.band.bottom .pause');
  const bottomBand = pause.parentElement;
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

  // a pointer selects where it rests, so a sweep across the list changes nothing
  document.addEventListener(
    'pointermove',
    event => {
      if (!FINE || event.pointerType === 'touch') return;
      const point = { x: event.clientX, y: event.clientY };
      const list = lists.get(current);
      const item = list && list.items.find(el => el.contains(event.target));
      if (!item || item === list.selected) {
        rest();
        return;
      }
      if (resting && resting.item === item && still(list, point)) return;
      rest(list, item, point);
    },
    { passive: true },
  );

  addEventListener('gameclose', () =>
    setTimeout(() => {
      if (!document.activeElement.closest('.band, main')) {
        headingOf(current).focus({ preventScroll: true });
      }
    }),
  );

  history.scrollRestoration = 'manual';
  const landing = routeFromAddress();
  show(landing, savedY(), landing !== '');
  // until here the head's script kept every other screen out of the first paint
  document.getElementById('first-paint')?.remove();
})();
