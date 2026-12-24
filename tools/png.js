// Writes a picture as a PNG with a small palette.
import { crc32, deflateSync } from 'node:zlib';

// The palette starts as one box of all the colors. The box that is widest in a channel is cut at
// the middle of that channel until there are enough, and each box gives its mean color. Widths are
// taken between cube roots, which puts more of the palette in the dark, where a glow would
// otherwise show rings as it fades out
function paletteOf(colors, most) {
  const boxOf = held => {
    const spans = [0, 1, 2].map(channel => {
      const values = held.map(color => color.roots[channel]);
      return Math.max(...values) - Math.min(...values);
    });
    const span = Math.max(...spans);
    return { colors: held, span, channel: spans.indexOf(span) };
  };
  const boxes = [boxOf(colors)];
  while (boxes.length < most) {
    const widest = boxes.reduce((a, b) => (b.span > a.span ? b : a));
    if (!widest.span) break;
    const { span, channel } = widest;
    const sorted = widest.colors.toSorted((a, b) => a.roots[channel] - b.roots[channel]);
    const middle = sorted[0].roots[channel] + span / 2;
    const cut = sorted.findIndex(color => color.roots[channel] > middle);
    const halves = [boxOf(sorted.slice(0, cut)), boxOf(sorted.slice(cut))];
    boxes.splice(boxes.indexOf(widest), 1, ...halves);
  }
  return boxes.map(box => {
    const pixels = box.colors.reduce((sum, { count }) => sum + count, 0);
    return [0, 1, 2].map(channel => {
      const total = box.colors.reduce((sum, { levels, count }) => sum + levels[channel] * count, 0);
      return Math.round(total / pixels);
    });
  });
}

function nearest(palette, levels) {
  const distances = palette.map(entry =>
    entry.reduce((sum, level, channel) => sum + (level - levels[channel]) ** 2, 0),
  );
  return distances.indexOf(Math.min(...distances));
}

function uint32(value) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([uint32(data.length), body, uint32(crc32(body))]);
}

// rgb is a buffer of three bytes to a pixel, from the top left
export function encodePng({ width, height, rgb }, mostColors) {
  const counts = new Map();
  for (let at = 0; at < rgb.length; at += 3) {
    const color = rgb.readUIntBE(at, 3);
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  const colors = Array.from(counts, ([color, count]) => {
    const levels = [color >> 16, (color >> 8) & 255, color & 255];
    return { color, count, levels, roots: levels.map(Math.cbrt) };
  });
  const palette = paletteOf(colors, mostColors);
  const places = new Map(colors.map(({ color, levels }) => [color, nearest(palette, levels)]));

  // each row starts with its filter, 0 for none
  const rows = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rows[y * (width + 1) + 1 + x] = places.get(rgb.readUIntBE(3 * (y * width + x), 3));
    }
  }
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    // 8 bits to a pixel, which are its place in the palette
    chunk('IHDR', Buffer.concat([uint32(width), uint32(height), Buffer.from([8, 3, 0, 0, 0])])),
    chunk('PLTE', Buffer.from(palette.flat())),
    chunk('IDAT', deflateSync(rows, { level: 9, memLevel: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
