// The page's sections as screens, one at a time, each at its own address in the hash: the menu
// (''), work, work/<slug>, experience, research and about. CONSOLE reads and changes the screen and
// the selection; CONSOLE.on tells other scripts of 'leaving', 'leave', 'enter' and 'select', and
// CONSOLE.PHONE and CONSOLE.POOLED are the windows of a phone and of one that holds Work's pool.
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
  // the screens scroll between the bands, never the page
  const scroller = document.getElementById('main');

  // an unknown route shows its closest parent: work/zzz shows work, anything else the menu
  function closest(route) {
    while (!screens.has(route)) {
      const cut = route.lastIndexOf('/');
      if (cut < 0) return '';
      route = route.slice(0, cut);
    }
    return route;
  }

  // the screen an address or a link asks for, however an app escaped or capitalized it; the id of
  // an element on a screen (#contact) asks for that screen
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
  const titleOf = route => (route ? textOf(headingOf(route)) + ' · ' + NAME : NAME);
  const savedY = () => (history.state && history.state.y) || 0;

  function notify(event, route, value = route) {
    for (const [test, fn] of handlers[event]) {
      const hit = typeof test === 'string' ? test === route : test.test(route);
      if (!hit) continue;
      // a handler that throws is reported, and stops neither the change nor the handlers after it
      try {
        fn(value);
      } catch (error) {
        queueMicrotask(() => {
          throw error;
        });
      }
    }
  }

  function spanOf(el, className) {
    const span = document.createElement('span');
    span.className = className;
    span.append(...el.childNodes);
    return span;
  }

  // each role's title, place and dates become one button. On touch, and on a window under 720 px,
  // its description opens in place; beside the list, with a fine pointer, one panel holds every
  // description and shows the selected one, so it keeps its height and no row moves when the
  // selection does
  const descriptions = new Map();
  const copies = new Map();
  const roleData = document.createElement('aside');
  roleData.className = 'role-data';
  roleData.id = 'role-data';
  roleData.hidden = true;
  const inPlace = () => !FINE || PHONE.matches;

  function makeRoles() {
    return [...document.querySelectorAll('.jobs > li')].map((job, i) => {
      const heading = job.querySelector('h3');
      const place = job.querySelector('.org');
      const text = document.createElement('div');
      text.className = 'role-text';
      text.id = 'role-' + (i + 1);
      text.hidden = true;
      text.append(
        ...[...heading.parentElement.children].filter(el => el !== heading && el !== place),
      );
      const role = document.createElement('button');
      role.type = 'button';
      role.className = 'role';
      role.append(spanOf(heading, 'role-title'), ' ', spanOf(place, 'org'), ' ');
      role.append(job.querySelector('.when'));
      heading.replaceChildren(role);
      job.replaceChildren(heading, text);
      descriptions.set(role, text);
      role.addEventListener('click', () => {
        if (inPlace()) setOpen(role, role.getAttribute('aria-expanded') !== 'true');
        else select(roles, role);
      });
      return role;
    });
  }

  function setOpen(role, open) {
    role.setAttribute('aria-expanded', String(open));
    descriptions.get(role).hidden = !open;
  }

  // beside the list the chosen role is the panel's current one, not a disclosure that cannot close
  function showRole(chosen) {
    if (inPlace()) {
      for (const role of roles.items) setOpen(role, role === chosen);
      return;
    }
    const hadFocus = roleData.contains(document.activeElement);
    for (const role of roles.items) {
      if (role === chosen) role.setAttribute('aria-current', 'true');
      else role.removeAttribute('aria-current');
    }
    for (const [role, copy] of copies) lightUp(copy, role === chosen);
    roleData.hidden = false;
    if (hadFocus) chosen.focus({ preventScroll: true });
  }

  // in place under their titles, none lit until a key lights one, or beside the list with one chosen
  function placeRoles() {
    for (const role of roles.items) {
      const text = descriptions.get(role);
      role.removeAttribute('aria-current');
      role.removeAttribute('aria-expanded');
      text.hidden = true;
      role.setAttribute('aria-controls', inPlace() ? text.id : roleData.id);
      // the first stands open, which shows that the others can
      if (inPlace()) setOpen(role, role === roles.items[0]);
    }
    roleData.hidden = true;
    if (inPlace()) unselect(roles);
    else if (roles.selected) showRole(roles.selected);
    else select(roles, roles.items[0]);
  }

  // every save's data, written once beside the grid: its title over its year and status, Open and
  // its outside links, and its one line from the grid. One shows at a time
  const saveData = document.querySelector('.save-data');
  const panels = new Map();

  function panelOf(slot) {
    const route = 'work/' + slot.dataset.slug;
    const save = screens.get(route);
    const title = document.createElement('h3');
    title.append(...headingOf(route).cloneNode(true).childNodes);
    const open = document.createElement('a');
    open.className = 'open ctl';
    open.href = '#' + route;
    const name = document.createElement('span');
    name.className = 'sr-only';
    name.textContent = ' ' + textOf(slot.querySelector('.slot-title'));
    open.append('Open', name);
    const links = document.createElement('p');
    links.className = 'save-links';
    links.append(open);
    for (const link of save.querySelectorAll('.save-links a[href^="http"]')) {
      links.append(' ', link.cloneNode(true));
    }
    const line = document.createElement('p');
    line.className = 'save-line';
    line.append(...slot.querySelector('.slot-line').cloneNode(true).childNodes);
    const head = document.createElement('div');
    head.className = 'save-head';
    head.append(title, save.querySelector('.save-meta').cloneNode(true));
    const panel = document.createElement('div');
    panel.className = 'save-panel';
    panel.append(head, links, line);
    return panel;
  }

  function showSave(slot) {
    const hadFocus = saveData.contains(document.activeElement);
    for (const [other, panel] of panels) lightUp(panel, other === slot);
    saveData.hidden = false;
    if (hadFocus) panels.get(slot).querySelector('.open').focus({ preventScroll: true });
  }

  const lightUp = (item, on) => item.classList.toggle('is-selected', on);

  // each list keeps its selection while its screen is away; on touch the menu, and Work where a
  // phone holds its pool, keep one lit, and the other lists wait for a key
  const menu = {
    items: [...document.querySelectorAll('.menu .item')],
    value: item => item.getAttribute('href').replace(/^#/, ''),
    // the menu is lit as the other lists are; with a fine pointer its light is also where the
    // visitor is, and on touch only an item opened is
    light(item, on) {
      lightUp(item, on);
      if (!FINE) return;
      if (on) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    },
  };
  const work = {
    items: [...document.querySelectorAll('.saves .slot')],
    value: slot => slot.dataset.slug,
    light: lightUp,
    // the panel beside the grid shows only to a fine pointer
    show: FINE ? showSave : null,
    panel: saveData,
  };
  const roles = {
    items: makeRoles(),
    value: role => descriptions.get(role).id,
    light: lightUp,
    show: showRole,
    panel: roleData,
  };
  if (FINE) {
    for (const role of roles.items) {
      const copy = document.createElement('div');
      copy.append(...descriptions.get(role).cloneNode(true).childNodes);
      copies.set(role, copy);
    }
    roleData.append(...copies.values());
    document.querySelector('.jobs').after(roleData);
  }
  for (const slot of work.items) panels.set(slot, panelOf(slot));
  saveData.append(...panels.values());
  const lists = new Map([
    ['', menu],
    ['work', work],
    ['experience', roles],
  ]);

  // a save's place in Work, its number in a box two digits wide, read out as one plain line
  function counted(slot, lead = 'Work, ') {
    const n = work.items.indexOf(slot) + 1;
    const total = work.items.length;
    const said = document.createElement('span');
    said.className = 'sr-only';
    said.textContent = `Work, ${n} of ${total}`;
    const number = document.createElement('span');
    number.className = 'number';
    number.textContent = n;
    const shown = document.createElement('span');
    shown.setAttribute('aria-hidden', 'true');
    shown.append(lead, number, ` of ${total}`);
    return [said, shown];
  }

  // the save a route opens, if it opens one
  const slotOf = route => work.items.find(slot => 'work/' + slot.dataset.slug === route);

  // where the visitor stands: a screen's title, or in Work and in a save, the save's place among
  // the thirteen, counted from the save itself so that a link from outside reads it right
  function whereOf(route) {
    const opened = slotOf(route);
    if (opened) return counted(opened);
    if (route !== 'work') return [route ? textOf(headingOf(route)) : ''];
    return work.selected ? counted(work.selected) : ['Work'];
  }

  const where = document.querySelector('.band-where');
  const backControl = document.createElement('a');
  backControl.className = 'back ctl';
  backControl.textContent = 'Back';
  where.before(backControl);
  // in a save, the next save by its title; it takes the save's place in history, so Back is always
  // one step to Work
  const nextControl = document.createElement('a');
  nextControl.className = 'next ctl';
  where.after(nextControl);
  const home = document.querySelector('.home');

  // over a phone's pool, the lit save's place in Work; its words change only with the save it
  // counts, so where a change of screen keeps the pool's object it holds still
  const count = document.createElement('p');
  count.className = 'count';
  count.hidden = true;
  scroller.querySelector('canvas.lattice').after(count);
  let counting = null;

  // Work's count is its lit row's, a save's its own, but where the save's art box holds a demo
  function countOf(route) {
    if (!POOLED.matches) return null;
    if (route === 'work') return work.selected;
    const opened = slotOf(route);
    return opened && !screens.get(route).querySelector('.save-art.demo') ? opened : null;
  }

  // a phone that holds Work's pool lights the open save's row, or else Work's first unless a row is
  // lit, and counts it over the pool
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

  // left and right step through a list in order; up and down go to the nearest item past the
  // selected one that way, by box centres, sideways distance counting double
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
      // only what lies past the selected box that way, give or take half a row, as boxes that abut
      // may meet a hair apart or overlap a little: a save beside the two-row lead does not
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

  // whether a pointer moving from a to b heads into the box: the ray from a through b meets it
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

  // still: within a few pixels of where the pointer came to rest, and not drifting from there
  // toward the list's panel (a drift, not one move, so a trembling hand does not aim)
  function still(list, point) {
    if (Math.hypot(point.x - resting.x, point.y - resting.y) > REST_RADIUS_PX) return false;
    return !list.panel || !headsInto(resting, point, list.panel.getBoundingClientRect());
  }

  let saveTimer = 0;

  function saveScroll() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    // while a screen fades out, the address already belongs to the next one, and while Back's
    // step through history is on its way, still to the last
    if (fadingOut() || backing) return;
    history.replaceState({ ...history.state, y: Math.round(scroller.scrollTop) }, '');
  }

  // on touch the menu comes back lit on the item last opened, which on a phone is also the one
  // current, so a screen reader hears where the visitor has been and not a light it never chose
  let lastOpened = null;

  function lightOpened() {
    for (const item of menu.items) {
      if (item === lastOpened && PHONE.matches) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
    select(menu, lastOpened);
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
    // a screen's pictures load once it shows, wherever it is scrolled to: through the scroller's
    // fade the browser does not look ahead for them. The art's stills load only where the art
    // cannot run (js/console-art.js)
    for (const picture of screens.get(route).querySelectorAll('img[loading="lazy"]')) {
      if (!picture.closest('.later') && !picture.matches(ART_STILLS)) picture.loading = 'eager';
    }
    // Work comes back to the save that was open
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
    scroller.scrollTo({ top: y, behavior: 'instant' });
    // a phone's Work, back from a save, stands where its reading line meets that save's row; where
    // the browser kept its place, it stays there and lights the row the line meets; entered afresh,
    // it starts at its first row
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

  // the latest screen change: the old screen fades to black, then the new one fades in
  let fading = null;
  const fadingOut = () => Boolean(fading && !fading.in);

  function change(route, y) {
    settle();
    if (route === current) return;
    if (REDUCED) {
      show(route, y, true);
      return;
    }
    // the screen going takes nothing more: a tap on it lands nowhere, and its list's light stays
    const leaving = screens.get(current);
    leaving.inert = true;
    clearTimeout(readTimer);
    const out = leaving.animate(
      { opacity: [1, 0] },
      { duration: SCREEN_OUT_MS, easing: 'ease-in', fill: 'forwards' },
    );
    fading = { route, y, out, in: null, timer: setTimeout(fadeIn, SCREEN_OUT_MS) };
    // the count goes with the words it changes with
    if (countOf(route) !== counting) {
      fading.countOut = count.animate(
        { opacity: [1, 0] },
        { duration: SCREEN_OUT_MS, easing: 'ease-in', fill: 'forwards' },
      );
    }
    // heard once the change is under way, so that a listener going elsewhere settles it first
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

  // any new navigation first jumps a screen change under way to its end
  function settle() {
    if (!fading) return;
    // a handler of the screen shown here may start the next change
    const ending = fading;
    if (!ending.in) fadeIn();
    ending.in.cancel();
    if (fading === ending) fading = null;
  }

  // the route the address asks for, with the address replaced by that route's own
  function routeFromAddress() {
    const asked = location.hash.slice(1);
    const route = resolve(asked);
    if (route !== asked) history.replaceState(history.state, '', addressOf(route));
    return route;
  }

  // Back's step through history while it is on its way: the screen it goes to, and a change asked
  // for meanwhile, which waits for the address
  let backing = null;

  // to a screen, a new step in history, or in place of the screen shown. Each step keeps where
  // the screen before it was left, so that Back can show that screen before the address follows
  function go(route, replace = false) {
    if (backing) {
      backing.then = () => go(route, replace);
      return;
    }
    route = resolve(route);
    if (fading && fading.route === route) return;
    settle();
    if (route === current) return;
    if (replace) {
      const { prev, prevY } = history.state || {};
      history.replaceState({ prev, prevY }, '', addressOf(route));
    } else {
      saveScroll();
      history.pushState({ prev: current, prevY: savedY() }, '', addressOf(route));
    }
    change(route, 0);
  }

  // to the parent screen; through history only when the entry before is that screen, so a link
  // that arrived from elsewhere never goes back off the site. A second press while the screen it
  // leaves fades out is the same press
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
  placeRoles();
  if (FINE) PHONE.addEventListener('change', placeRoles);
  // the stylesheet times a change of selection by this
  document.documentElement.style.setProperty('--select-ms', (REDUCED ? 0 : SELECT_MS) + 'ms');

  // and draws the selection's mark in whole device pixels at the window's ratio, followed as zoom or
  // a move to another display changes it
  function followRatio() {
    document.documentElement.style.setProperty('--dpx', 1 / devicePixelRatio + 'px');
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', followRatio, {
      once: true,
    });
  }
  followRatio();

  // the address Back sent through history arrives behind its screen, which is already on its way
  addEventListener('hashchange', () => {
    const route = routeFromAddress();
    const landed = backing;
    backing = null;
    if (!landed || landed.route !== route) change(route, savedY());
    if (landed && landed.then) landed.then();
  });
  // a phone turned so that its window lets go of Work's pool has no light in Work, as it lands
  POOLED.addEventListener('change', () => {
    if (!POOLED.matches && !FINE) unselect(work);
    holdPool();
  });
  scroller.addEventListener(
    'scroll',
    () => {
      if (!saveTimer) saveTimer = setTimeout(saveScroll, SCROLL_SAVE_MS);
    },
    { passive: true },
  );

  // on a phone the light follows Work's list as it rests: a reading line runs from the first row's
  // place at the top of the scroll to the last row's at its end, and the row on it is lit. A touch
  // or a wheel sets this going, and a key stops it, so it never lights a row a key did not
  let reading = false;
  let readTimer = 0;

  // the list's full scroll, and where its first row's middle, its last row's and any row's stand
  // in the list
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

  // the row the reading line meets where the list stands
  function rowOnLine() {
    const { most, first, last, middle } = readingLine();
    const line = first + (scroller.scrollTop / most) * (last - first);
    let nearest = work.items[0];
    for (const slot of work.items) {
      if (Math.abs(middle(slot) - line) < Math.abs(middle(nearest) - line)) nearest = slot;
    }
    return nearest;
  }

  // where the list stands when the reading line meets a row
  function scrollMeeting(slot) {
    const { most, first, last, middle } = readingLine();
    return (most * (middle(slot) - first)) / (last - first);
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

  // the bands stand outside the scroller, so a wheel over them is handed on to it; a pinch to
  // zoom, which comes as a wheel with Ctrl, is the browser's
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

  // links to a screen change it here, so that every change runs the same way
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

  // a Next takes the save's place in history, so Back is always one step to Work
  function goNext(event) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(event.currentTarget.getAttribute('href').slice(1), true);
  }
  nextControl.addEventListener('click', goNext);

  // on a phone a save ends on the next one, as its row in Work's list under the word Next, one
  // target; the last save has none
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
    screens
      .get('work/' + work.items[k].dataset.slug)
      .querySelector('.save-text')
      .append(row);
  });

  // the skip link goes to the screen's heading, not to an address of its own
  document.querySelector('a.skip').addEventListener('click', event => {
    event.preventDefault();
    headingOf(current).focus();
  });

  const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  const SCROLL_KEYS = [' ', 'PageUp', 'PageDown', 'Home', 'End', ...ARROWS];

  // the keys that page through a screen reach its scroller when nothing else has the focus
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

  // a key pressed while a screen fades out is for the screen coming in, except Enter on a control
  // of the bands, or on the link to the screen coming in, which go() takes as the same press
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
      // the leaving screen's control does not take the Enter
      if (!arrow) event.preventDefault();
      settle();
    }
    const list = lists.get(current);
    if (!list) return;
    if (arrow) {
      event.preventDefault();
      reading = false;
      clearTimeout(readTimer);
      // a held key runs the selection on, and the words it brings wait for the key to rise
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
  // the address, for whoever would rather paste it, offered only where there is a clipboard to
  // write to; the control and a screen reader say whether it was copied, the control for a while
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
      // a later sentence of the page's own stays
      if (liveStatus.textContent === sentence) window.SUMI.announce('');
    }, COPY_ANSWER_MS);
  }

  copyControl.addEventListener('click', () =>
    navigator.clipboard.writeText(address).then(
      () => answerCopy('copied', 'The address is copied.'),
      () => answerCopy('refused', 'The address could not be copied.'),
    ),
  );

  // a finger lights what it presses once the touch is a tap: still for a tap's delay, or let go
  // before it. A finger that moves on, or that the browser takes for a scroll or holds for its
  // menu, lights nothing; a second finger is no press, and leaves the first one's alone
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
      const target = event.target.closest('.item, .slot, .next-save, .role, .ctl');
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
  // a tap lights for a frame, and the light goes as a button's does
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

  // on a phone Pause leaves the thumb's band for the top one, beside Menu, and stands there in the
  // reading order too
  const pause = document.querySelector('.band.bottom .pause');
  const bottomBand = pause.parentElement;
  function placePause() {
    if (PHONE.matches) document.querySelector('.band-menu').after(pause);
    else bottomBand.append(pause);
  }
  PHONE.addEventListener('change', placePause);
  placePause();

  // a fine pointer selects what it holds still on, so a sweep at any speed changes nothing, and a
  // move toward the list's panel keeps what is selected, so the panel's links belong to the item
  // meant; on touch screens nothing is selected, whatever else points
  document.addEventListener(
    'pointermove',
    event => {
      if (!FINE || event.pointerType === 'touch') return;
      const point = { x: event.clientX, y: event.clientY };
      const list = lists.get(current);
      // a role in place opens at a press
      if (list === roles && inPlace()) return;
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

  // closing the hidden game gives focus back to the screen when the one it was opened on has gone
  addEventListener('gameclose', () =>
    setTimeout(() => {
      if (!document.activeElement.closest('.band, main')) {
        headingOf(current).focus({ preventScroll: true });
      }
    }),
  );

  history.scrollRestoration = 'manual';
  const landing = routeFromAddress();
  // a deep link lands on its screen's heading; the home address starts at the top, like any page
  show(landing, savedY(), landing !== '');
  // until here the head's script kept every other screen out of the first paint
  document.getElementById('first-paint')?.remove();
})();
