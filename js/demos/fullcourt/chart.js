// The 30 columns. A season is a square on its champion's column, and the squares get smaller as the
// columns grow. While a season is on the chart, the columns are its wins instead.
import { fitCanvas, inksOf } from '../../dom.js';

// under the columns, a dash marks each team's place
const FLOOR_PX = 4;
// over the columns of wins, their numbers, which need a slot this wide
const NUMBER_PX = 18;
// San Antonio, with 26 wins and 50 games left, could still get here
const MOST_WINS = 76;
// squares smaller than this many device pixels touch
const SMALLEST_APART_PX = 3;
const MERGED_ROW_PX = 5;
// how far up the favorite's line stands once the squares have merged, as a share of the height
const FAVORITE_AT = 0.88;
const INKS = {
  lit: '--accent',
  dim: '--accent-dim',
  best: '--sq-bright',
  line: '--ink-hi',
  quiet: '--ink-dim',
  field: '--field',
};

export function createChart(canvas, teams) {
  const ctx = canvas.getContext('2d');
  let inks = {};
  // device pixels to a CSS pixel
  let ratio = 1;
  let slot = 0;
  let height = 0;
  // the side of the first season's square, in CSS pixels, and the width of a column
  let base = 0;

  const px = x => Math.round(x * ratio);
  const left = i => i * slot + (slot - base) / 2;

  function fillBox(ink, x, y, width, tall) {
    ctx.fillStyle = ink;
    ctx.fillRect(px(x), px(y), px(x + width) - px(x), px(y + tall) - px(y));
  }

  function layOut(labels) {
    ({ ratio } = fitCanvas(ctx));
    // px() counts in the canvas's own pixels
    ctx.resetTransform();
    slot = canvas.clientWidth / teams;
    height = canvas.clientHeight - FLOOR_PX;
    base = slot - 3;
    inks = inksOf(canvas, INKS);
    labels.forEach((label, i) => {
      label.style.left = (i + 0.5) * slot + 'px';
    });
  }

  function clear() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < teams; i++) fillBox(inks.dim, left(i), height + 3, base, 1);
  }

  // count squares, `across` to a row, from the floor up
  function stack(i, count, across, ink) {
    const x = left(i);
    const side = base / across;
    const rows = Math.ceil(count / across);
    const over = rows * across - count;
    fillBox(ink, x, height - rows * side, base, rows * side);
    if (over)
      ctx.clearRect(
        px(x + base - over * side),
        px(height - rows * side),
        px(over * side),
        px(side),
      );
    const gap = Math.max(1, Math.round(side * ratio * 0.22));
    for (let col = 1; col <= across; col++) {
      ctx.clearRect(px(x + col * side) - gap, 0, gap, px(height));
    }
    for (let row = 1; row <= rows; row++) {
      ctx.clearRect(px(x), px(height - row * side), px(base) + 1, gap);
    }
  }

  // squares too small to tell apart: a column of light in thin rows
  function column(i, tall, ink) {
    fillBox(ink, left(i), height - tall, base, tall);
    for (let y = height - MERGED_ROW_PX; y > height - tall; y -= MERGED_ROW_PX) {
      ctx.clearRect(px(left(i)), px(y), px(base) + 1, 1);
    }
  }

  function forecastLine(i, tall) {
    const y = Math.min(height - 1, height - tall);
    const x = left(i) - 1;
    fillBox(inks.field, x, y - 1, base + 2, 3);
    fillBox(inks.line, x, y, base + 2, 1);
  }

  // counts: seasons won by each column's team; due: what the forecast expects of as many
  function titles(counts, due, selected) {
    const most = Math.max(...counts, ...due);
    // as few to a row as let the highest column fit
    const across = Math.ceil(Math.sqrt((most * base) / height));
    const isMerged = (base / across) * ratio < SMALLEST_APART_PX;
    // the height a season adds. Merged columns are scaled so that the forecast's lines stand still
    const step = isMerged
      ? Math.min((FAVORITE_AT * height) / due[0], height / most)
      : base / across ** 2;
    clear();
    for (let i = 0; i < teams; i++) {
      const ink = i === selected ? inks.best : inks.lit;
      if (isMerged) column(i, counts[i] * step, ink);
      else stack(i, counts[i], across, ink);
      forecastLine(i, due[i] * step);
    }
  }

  function forecast(shares, selected) {
    clear();
    shares.forEach((share, i) => {
      column(i, (FAVORITE_AT * height * share) / shares[0], i === selected ? inks.best : inks.lit);
    });
  }

  // lit: the columns of the teams still in it; best: the one the sentence is about
  function wins(totals, lit, best) {
    const row = (height - 16) / MOST_WINS;
    clear();
    ctx.font = `${px(12)}px 'Albert Sans', system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (let i = 0; i < teams; i++) {
      const tall = totals[i] * row;
      const isLit = i === best || lit.has(i);
      fillBox(
        i === best ? inks.best : isLit ? inks.lit : inks.dim,
        left(i),
        height - tall,
        base,
        tall,
      );
      for (let w = 1; w <= totals[i]; w++) {
        ctx.clearRect(px(left(i)), px(height - w * row), px(base) + 1, 1);
      }
      if (slot < NUMBER_PX) continue;
      ctx.fillStyle = isLit ? inks.line : inks.quiet;
      ctx.fillText(totals[i], px((i + 0.5) * slot), px(height - tall - 4));
    }
  }

  return { layOut, forecast, titles, wins, columnAt: x => Math.floor(x / slot) };
}
