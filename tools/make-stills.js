// Renders img/stills/ through the site's own art (js/lattice.js), at rest as reduced motion leaves
// it and at twice the pixels: the menu with each section chosen and every project, at a desktop's
// width and at a phone's, the objects beside Experience's entries and Research's papers, and the
// range at the foot of About. The page always shows the entries' and has the projects' for the labels of its small discs; the rest
// show where the art cannot run.
//
//   node tools/make-stills.js      (Node 22; Playwright and its Chromium: npm install playwright)
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { chromium } = require('playwright');

const SITE = path.join(__dirname, '..');
const OUT = path.join(SITE, 'img', 'stills');
const DPR = 2;
// the widths the stills are shown at: a laptop's, and a phone's under its browser's bars
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 664 };
// colors to a still, enough that the glow's steps do not show; the menu's objects are lit the
// brightest and their glow reaches furthest
const COLORS = 24;
const MENU_COLORS = 40;
const RANGE_COLORS = 72;
// on a phone the art's canvas fades out this far under its pool
const FADE_REM = 1.5;
// an entry's still reaches this far past its box, for the glow to die away in (css/stills.css)
const MARGIN_PX = 24;
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.bin': 'application/octet-stream',
};

// in the page, before its scripts: the art is forced onto this browser's software renderer, which
// the site would refuse, and what it draws is kept to be read
function forceArt() {
  const getContext = HTMLCanvasElement.prototype.getContext;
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
  let lattice;
  Object.defineProperty(window, 'LATTICE', {
    configurable: true,
    get: () => lattice,
    set(value) {
      lattice = {
        ...value,
        create(canvas) {
          const made = value.create(canvas);
          const frame = made.frame;
          made.frame = scene => {
            frame(scene);
            if (scene.items.length) window.objectsDrawn++;
          };
          made.ready.then(() => (window.linked = true));
          return made;
        },
      };
    },
  });
}

// in the page: the art's pixels in a box of CSS px, as rows of RGB from the top
function readArt({ x, y, w, h }) {
  const canvas = document.querySelector('canvas.lattice');
  const gl = canvas.getContext('webgl2');
  const corner = canvas.getBoundingClientRect();
  const left = Math.round((x - corner.left) * devicePixelRatio);
  const top = Math.round((y - corner.top) * devicePixelRatio);
  // a box that reaches past the canvas by a fraction of a pixel stops at its edge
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

function boxOf(selector) {
  const box = document.querySelector(selector).getBoundingClientRect();
  return { x: box.left, y: box.top, w: box.width, h: box.height };
}

// in the page: the names of a screen's entries' stills, each under its object's
function entriesOf(route) {
  const screen = document.querySelector(`[data-route="${route}"]`);
  return [...screen.querySelectorAll('[data-object]')].map(entry =>
    entry.matches('.lead') ? 'lead' : 'entry-' + entry.dataset.object,
  );
}

// in the page: the screen's entry of that number is the one it draws, at the head of the page
function drawEntry([route, k]) {
  const screen = document.querySelector(`[data-route="${route}"]`);
  const entries = [...screen.querySelectorAll('[data-object]')];
  entries.forEach((entry, at) => {
    entry.toggleAttribute('data-live', at === k);
    entry.style.display = at === k ? '' : 'none';
  });
}

// on a phone the art reaches the window's edges and on past the foot of its box, into its fade
function bandOf([selector, fadeRem]) {
  const area = document.querySelector('main').getBoundingClientRect();
  const box = document.querySelector(selector).getBoundingClientRect();
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  return { x: area.left, y: box.top, w: area.width, h: box.height + fadeRem * rem };
}

// a palette by cutting the colors found into boxes, each time the box widest in one channel across
// that channel's middle; each box gives its mean. The cuts are made on the cube roots of the
// levels, so that the steps of the glow come closest together where it is darkest, and no ring
// shows where it fades into the field
function quantize(rgb, most) {
  const lift = level => Math.cbrt(level / 255) * 255;
  const counts = new Map();
  for (let i = 0; i < rgb.length; i += 3) {
    const key = (rgb[i] << 16) | (rgb[i + 1] << 8) | rgb[i + 2];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const colors = [...counts].map(([key, count]) => {
    const levels = [key >> 16, (key >> 8) & 255, key & 255];
    return { key, levels, lifted: levels.map(lift), count };
  });
  const widest = box => {
    let found = { channel: 0, span: 0 };
    for (let channel = 0; channel < 3; channel++) {
      const values = box.map(color => color.lifted[channel]);
      const span = Math.max(...values) - Math.min(...values);
      if (span > found.span) found = { channel, span };
    }
    return found;
  };
  const boxes = [colors];
  while (boxes.length < most) {
    let split = null;
    boxes.forEach((box, at) => {
      const { channel, span } = widest(box);
      if (box.length > 1 && (!split || span > split.span)) split = { at, channel, span };
    });
    if (!split) break;
    const box = boxes[split.at].sort((a, b) => a.lifted[split.channel] - b.lifted[split.channel]);
    const middle = box[0].lifted[split.channel] + split.span / 2;
    const cut = Math.max(
      1,
      box.findIndex(color => color.lifted[split.channel] > middle),
    );
    boxes.splice(split.at, 1, box.slice(0, cut), box.slice(cut));
  }
  const palette = boxes.map(box => {
    const total = box.reduce((sum, color) => sum + color.count, 0);
    return [0, 1, 2].map(channel =>
      Math.round(box.reduce((sum, color) => sum + color.levels[channel] * color.count, 0) / total),
    );
  });
  const indexOf = new Map();
  for (const { key, levels } of colors) {
    let nearest = 0;
    let least = Infinity;
    palette.forEach((entry, k) => {
      const distance = entry.reduce((sum, level, c) => sum + (level - levels[c]) ** 2, 0);
      if (distance < least) {
        least = distance;
        nearest = k;
      }
    });
    indexOf.set(key, nearest);
  }
  const indices = new Uint8Array(rgb.length / 3);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = indexOf.get((rgb[3 * i] << 16) | (rgb[3 * i + 1] << 8) | rgb[3 * i + 2]);
  }
  return { palette, indices };
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([length, body, crc]);
}

// an indexed PNG, a byte to a pixel and no filter on its rows
function encode(width, height, { palette, indices }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 3;
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(indices.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(palette.flat())),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9, memLevel: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function save(page, name, box, colors = COLORS) {
  const { width, height, rgb } = await page.evaluate(readArt, box);
  const png = encode(width, height, quantize(Buffer.from(rgb, 'base64'), colors));
  fs.writeFileSync(path.join(OUT, name + '.png'), png);
  console.log(`${name}.png  ${width / DPR} x ${height / DPR}  ${png.length} bytes`);
  return png.length;
}

// the page at a window's size, the art drawn and at rest
async function open(browser, viewport, phone) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: DPR,
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: 'reduce',
  });
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    // FlowCount's plate would take its object's place, and the fonts come from elsewhere
    if (url.hostname !== 'localhost' || url.pathname.endsWith('/sumi-track.js')) {
      return route.abort();
    }
    const file = path.join(SITE, url.pathname === '/' ? 'index.html' : url.pathname);
    // the page asks for the pictures this is about to make
    if (!fs.existsSync(file)) return route.fulfill({ status: 404 });
    const type = TYPES[path.extname(file)] || 'application/octet-stream';
    return route.fulfill({ contentType: type, body: fs.readFileSync(file) });
  });
  await context.addInitScript(forceArt);
  const page = await context.newPage();
  await page.goto('http://localhost/index.html');
  await page.waitForFunction(() => window.linked && window.objectsDrawn);
  return page;
}

// a new screen, or a new light, once the art has drawn it
async function settle(page, act) {
  const before = await page.evaluate(() => window.objectsDrawn);
  await act();
  await page.waitForFunction(n => window.objectsDrawn > n, before);
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done))));
}

const go = (page, route) => settle(page, () => page.evaluate(r => CONSOLE.go(r), route));
const press = (page, key) => settle(page, () => page.keyboard.press(key));

const menuStill = route => (route === 'work' ? 'menu' : 'menu-' + route);

// in the page: the menu's sections, the projects, and those shown by their object alone
function namesOf() {
  return {
    sections: [...document.querySelectorAll('.item')].map(item => item.hash.slice(1)),
    slugs: [...document.querySelectorAll('.slot')].map(slot => slot.dataset.slug),
    // the projects with footage or a figure in the large picture's place go without one
    pooled: [...document.querySelectorAll('.slot')]
      .map(slot => slot.dataset.slug)
      .filter(slug => !document.querySelector(`[data-route="work/${slug}"] > .save-show`)),
  };
}

async function desktopStills() {
  const browser = await chromium.launch();
  let bytes = 0;
  const desk = await open(browser, DESKTOP, false);
  const { sections, slugs, pooled } = await desk.evaluate(namesOf);
  // the menu's pool reaches past its box: from the window's edge to the type, between the bands
  const menu = await desk.evaluate(() => {
    const area = document.querySelector('main').getBoundingClientRect();
    const type = document.getElementById('headline').getBoundingClientRect();
    return { x: area.left, y: area.top, w: type.left - area.left, h: area.height };
  });
  for (const [k, route] of sections.entries()) {
    if (k) await press(desk, 'ArrowDown');
    bytes += await save(desk, menuStill(route), menu, MENU_COLORS);
  }
  // each project at rest in its slot: the first while the second is lit
  await go(desk, 'work');
  for (const slug of slugs.slice(1)) {
    bytes += await save(
      desk,
      'work-' + slug,
      await desk.evaluate(boxOf, `.slot[data-slug="${slug}"] .slot-art`),
    );
  }
  await press(desk, 'ArrowRight');
  bytes += await save(desk, 'work-' + slugs[0], await desk.evaluate(boxOf, '.slot-art'));
  for (const slug of pooled) {
    await go(desk, 'work/' + slug);
    bytes += await save(
      desk,
      slug,
      await desk.evaluate(boxOf, `[data-route="work/${slug}"] .save-art`),
    );
  }
  // an object that stands on both screens is drawn once
  const drawn = new Set();
  for (const route of ['experience', 'research']) {
    for (const [k, name] of (await desk.evaluate(entriesOf, route)).entries()) {
      if (drawn.has(name)) continue;
      drawn.add(name);
      await go(desk, '');
      await desk.evaluate(drawEntry, [route, k]);
      await go(desk, route);
      const box = await desk.evaluate(boxOf, `[data-route="${route}"] [data-live] .entry-art`);
      const margin = name === 'lead' ? 0 : MARGIN_PX;
      bytes += await save(desk, name, {
        x: box.x - margin,
        y: box.y - margin,
        w: box.w + 2 * margin,
        h: box.h + 2 * margin,
      });
    }
  }

  // the range's strip is the width of the window, which its box passes by the scroll bar
  await go(desk, 'about');
  const strip = await desk.evaluate(boxOf, '.range');
  bytes += await save(desk, 'range', strip, RANGE_COLORS);
  await browser.close();
  return bytes;
}

// on a phone the shelves' pool shows each project as its lit row does, and that is its page's head
async function phoneStills() {
  const browser = await chromium.launch();
  let bytes = 0;
  const phone = await open(browser, PHONE, true);
  const { sections, slugs } = await phone.evaluate(namesOf);
  const band = selector => phone.evaluate(bandOf, [selector, FADE_REM]);
  for (const [k, route] of sections.entries()) {
    if (k) await press(phone, 'ArrowDown');
    bytes += await save(phone, menuStill(route) + '-phone', await band('.pool'));
  }
  await go(phone, 'work');
  for (const [k, slug] of slugs.entries()) {
    if (k) await press(phone, 'ArrowDown');
    bytes += await save(phone, slug + '-phone', await band('.stage'));
  }

  // a phone's lead paper has the menu's robot in Research's color
  await phone.evaluate(() => {
    const lead = getComputedStyle(document.querySelector('.lead'));
    const { style } = document.querySelector('.item');
    for (const name of ['--hue', '--tint']) style.setProperty(name, lead.getPropertyValue(name));
  });
  await go(phone, '');
  bytes += await save(phone, 'lead-phone', await band('.pool'));

  await browser.close();
  return bytes;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const [desk, phone] = await Promise.all([desktopStills(), phoneStills()]);
  console.log(`${desk + phone} bytes in all`);
}

main();
