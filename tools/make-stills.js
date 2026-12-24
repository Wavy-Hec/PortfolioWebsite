// Draws img/stills/ with the site's own renderer (js/art/lattice.js), at rest: the menu with each
// section chosen, the projects, the objects beside the entries of Experience and Research, and the
// range at the foot of About. The site shows them where the art can't run, and always beside the
// entries and on the small discs.
//
//   npm install && npx playwright install chromium    once, with Node 22
//   node tools/make-stills.js
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { encodePng } from './png.js';

const SITE = path.join(import.meta.dirname, '..');
// pixels to a CSS px
const DPR = 2;
// a laptop, and a phone under its browser's bars
const DESKTOP = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true };
// colors in a still, enough for its glow to show no steps. The menu's objects glow the most
const COLORS = 24;
const MENU_COLORS = 40;
const RANGE_COLORS = 72;
// an entry's still goes this far past its box, for the glow to fade out in (css/stills.css)
const MARGIN_PX = 24;
// on a phone the art fades out this far below its pool
const FADE_REM = 1.5;

// These run in the page, which can't see anything else in this file.

// lets the art run on a software renderer, which the site refuses, keeps what it draws for readArt()
// and counts the objects it has drawn
function forceArt() {
  const { getContext } = HTMLCanvasElement.prototype;
  HTMLCanvasElement.prototype.getContext = function (type, attributes) {
    if (type !== 'webgl2' || !attributes) return getContext.call(this, type, attributes);
    return getContext.call(this, type, {
      ...attributes,
      failIfMajorPerformanceCaveat: false,
      preserveDrawingBuffer: true,
    });
  };
  addEventListener('framesslow', event => event.stopImmediatePropagation(), true);
  window.objectsDrawn = 0;
  const { drawElements } = WebGL2RenderingContext.prototype;
  WebGL2RenderingContext.prototype.drawElements = function (...given) {
    window.objectsDrawn++;
    return drawElements.apply(this, given);
  };
}

// the art's pixels in a box of CSS px, as rows of RGB from the top
function readArt({ x, y, w, h }) {
  const canvas = document.querySelector('canvas.lattice');
  const gl = canvas.getContext('webgl2');
  const corner = canvas.getBoundingClientRect();
  const left = Math.round((x - corner.left) * devicePixelRatio);
  const top = Math.round((y - corner.top) * devicePixelRatio);
  // a box can reach a fraction of a pixel past the canvas
  const width = Math.min(Math.round(w * devicePixelRatio), canvas.width - left);
  const height = Math.min(Math.round(h * devicePixelRatio), canvas.height - top);
  const rgba = new Uint8Array(width * height * 4);
  gl.readPixels(left, canvas.height - top - height, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  let binary = '';
  for (let row = height - 1; row >= 0; row--) {
    for (let i = row * width * 4; i < (row + 1) * width * 4; i += 4) {
      binary += String.fromCharCode(rgba[i], rgba[i + 1], rgba[i + 2]);
    }
  }
  return { width, height, rgb: btoa(binary) };
}

// the menu's sections, the projects, and those whose page shows the object with nothing in its place
function namesOf() {
  const slugs = [...document.querySelectorAll('.tile')].map(tile => tile.dataset.slug);
  return {
    sections: [...document.querySelectorAll('.item')].map(item => item.hash.slice(1)),
    slugs,
    pooled: slugs.filter(
      slug => !document.querySelector(`[data-route="work/${slug}"] > .project-figure`),
    ),
  };
}

function boxOf(selector) {
  const { left, top, width, height } = document.querySelector(selector).getBoundingClientRect();
  return { x: left, y: top, w: width, h: height };
}

// the menu's art goes from the window's edge to the type
function menuBox() {
  const area = document.querySelector('main').getBoundingClientRect();
  const type = document.getElementById('headline').getBoundingClientRect();
  return { x: area.left, y: area.top, w: type.left - area.left, h: area.height };
}

// a phone's art goes from edge to edge, and below its box to where it has faded out
function phoneBox([selector, fadeRem]) {
  const area = document.querySelector('main').getBoundingClientRect();
  const box = document.querySelector(selector).getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return { x: area.left, y: box.top, w: area.width, h: box.height + fadeRem * rem };
}

// the names of the stills beside a screen's entries
function entriesOf(route) {
  const entries = document.querySelectorAll(`[data-route="${route}"] [data-object]`);
  return Array.from(entries, entry =>
    entry.matches('.lead') ? 'lead' : `entry-${entry.dataset.object}`,
  );
}

// leaves the kth of a screen's entries at the head of the page, and the one the art draws
function showEntry([route, k]) {
  document.querySelectorAll(`[data-route="${route}"] [data-object]`).forEach((entry, at) => {
    entry.toggleAttribute('data-live', at === k);
    entry.style.display = at === k ? '' : 'none';
  });
}

// a phone's lead paper has the menu's robot in Research's color
function colorAsLead() {
  const lead = getComputedStyle(document.querySelector('.lead'));
  const { style } = document.querySelector('.item');
  for (const name of ['--hue', '--tint']) style.setProperty(name, lead.getPropertyValue(name));
}

async function open(browser, device) {
  const context = await browser.newContext({
    ...device,
    deviceScaleFactor: DPR,
    reducedMotion: 'reduce',
  });
  await context.route('**/*', route => {
    const { hostname, pathname } = new URL(route.request().url());
    // the fonts aren't needed, and FlowCount's figure would take its object's place
    if (hostname !== 'localhost' || pathname.endsWith('/demos/flowcount.js')) return route.abort();
    const file = path.join(SITE, pathname);
    // the page asks for stills that may not be drawn yet
    return existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
  });
  await context.addInitScript(forceArt);
  const page = await context.newPage();
  await page.goto('http://localhost/index.html');
  await page.waitForFunction(() => window.objectsDrawn);
  return page;
}

// does something that makes the art draw again, and waits until it has
async function redraw(page, act) {
  const before = await page.evaluate(() => window.objectsDrawn);
  await act();
  await page.waitForFunction(n => window.objectsDrawn > n, before);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))));
}
const go = (page, route) => redraw(page, () => page.evaluate(to => (location.hash = to), route));
const press = (page, key) => redraw(page, () => page.keyboard.press(key));

async function save(page, name, box, colors = COLORS) {
  const { width, height, rgb } = await page.evaluate(readArt, box);
  const png = encodePng({ width, height, rgb: Buffer.from(rgb, 'base64') }, colors);
  writeFileSync(path.join(SITE, 'img', 'stills', `${name}.png`), png);
  console.log(`${name}.png  ${width / DPR} x ${height / DPR}  ${png.length} bytes`);
}

const menuName = route => (route === 'work' ? 'menu' : `menu-${route}`);

async function desktopStills(browser) {
  const page = await open(browser, DESKTOP);
  const { sections, slugs, pooled } = await page.evaluate(namesOf);
  const boxAt = selector => page.evaluate(boxOf, selector);

  const menu = await page.evaluate(menuBox);
  for (const [k, route] of sections.entries()) {
    if (k) await press(page, 'ArrowDown');
    await save(page, menuName(route), menu, MENU_COLORS);
  }

  // each project on the shelf without the light of the chosen one, which starts on the first
  await go(page, 'work');
  for (const slug of slugs.slice(1)) {
    await save(page, `work-${slug}`, await boxAt(`.tile[data-slug="${slug}"] .tile-art`));
  }
  await press(page, 'ArrowRight');
  await save(page, `work-${slugs[0]}`, await boxAt('.tile-art'));

  for (const slug of pooled) {
    await go(page, `work/${slug}`);
    await save(page, slug, await boxAt(`[data-route="work/${slug}"] .project-art`));
  }

  // some objects are beside entries of both screens
  const drawn = new Set();
  for (const route of ['experience', 'research']) {
    for (const [k, name] of (await page.evaluate(entriesOf, route)).entries()) {
      if (drawn.has(name)) continue;
      drawn.add(name);
      await go(page, '');
      await page.evaluate(showEntry, [route, k]);
      await go(page, route);
      const { x, y, w, h } = await boxAt(`[data-route="${route}"] [data-live] .entry-art`);
      const by = name === 'lead' ? 0 : MARGIN_PX;
      await save(page, name, { x: x - by, y: y - by, w: w + 2 * by, h: h + 2 * by });
    }
  }

  await go(page, 'about');
  await save(page, 'range', await boxAt('.range'), RANGE_COLORS);
}

async function phoneStills(browser) {
  const page = await open(browser, PHONE);
  const { sections, slugs } = await page.evaluate(namesOf);
  const boxAt = selector => page.evaluate(phoneBox, [selector, FADE_REM]);

  for (const [k, route] of sections.entries()) {
    if (k) await press(page, 'ArrowDown');
    await save(page, `${menuName(route)}-phone`, await boxAt('.pool'));
  }

  // the shelf's picture of a project is also the one at the head of its page
  await go(page, 'work');
  for (const [k, slug] of slugs.entries()) {
    if (k) await press(page, 'ArrowDown');
    await save(page, `${slug}-phone`, await boxAt('.stage'));
  }

  await page.evaluate(colorAsLead);
  await go(page, '');
  await save(page, 'lead-phone', await boxAt('.pool'));
}

const browser = await chromium.launch();
await Promise.all([desktopStills(browser), phoneStills(browser)]);
await browser.close();
