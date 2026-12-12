// Renders img/stills/ through the site's own art (js/lattice.js), at rest as reduced motion leaves
// it: the menu's Go2 in its pool, each save in its slot in Work and in its pool, at a desktop's
// width and at a phone's, at twice their pixels. The page shows them where the art cannot run.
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
// colors to a still: enough that the glow's steps do not show, few enough that every still
// together stays under 600 KB; the menu's Go2 is lit the brightest and its glow reaches furthest
const COLORS = 24;
const MENU_COLORS = 48;
// on a phone the art's canvas fades out this far under its pool
const FADE_REM = 1.5;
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

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const slugs = [];
  let bytes = 0;

  const desk = await open(browser, DESKTOP, false);
  slugs.push(
    ...(await desk.evaluate(() =>
      [...document.querySelectorAll('.slot')].map(slot => slot.dataset.slug),
    )),
  );
  // the menu's pool reaches past its box: from the window's edge to the type, between the bands
  const menu = await desk.evaluate(() => {
    const area = document.querySelector('main').getBoundingClientRect();
    const pool = document.querySelector('.pool').getBoundingClientRect();
    return { x: area.left, y: area.top, w: pool.right - area.left, h: area.height };
  });
  bytes += await save(desk, 'menu', menu, MENU_COLORS);
  // each save at rest in its slot: the first while the second is lit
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
  for (const slug of slugs) {
    await go(desk, 'work/' + slug);
    bytes += await save(
      desk,
      slug,
      await desk.evaluate(boxOf, `[data-route="work/${slug}"] .save-art`),
    );
  }

  // on a phone Work's pool shows each save as its lit row does, and that is its save's head
  const phone = await open(browser, PHONE, true);
  const band = selector => phone.evaluate(bandOf, [selector, FADE_REM]);
  bytes += await save(phone, 'menu-phone', await band('.pool'));
  await go(phone, 'work');
  for (const [k, slug] of slugs.entries()) {
    if (k) await press(phone, 'ArrowDown');
    bytes += await save(phone, slug + '-phone', await band('.stage'));
  }

  await browser.close();
  console.log(`${bytes} bytes in all`);
}

main();
