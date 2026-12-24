// The covers of the list, read from their digits and names, in rows of one issue each.
import { COVERS } from './data.js';

export const ORDINALS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
  'twelfth',
];

export const covers = COVERS.map(([code, fullName, date], index) => {
  // a name with no printing in it counts as a first printing
  const [, ordinal, name] = fullName.match(/^(\w+) Printing ?(.*)$/) ?? [null, 'First', fullName];
  const printing = ORDINALS.indexOf(ordinal.toLowerCase()) + 1;
  const issue = Number(code.slice(0, 3));
  return { code, index, issue, printing, name, date, wrong: Number(code[4]) !== printing };
});

export const rows = [...Map.groupBy(covers, cover => cover.issue).values()];
// where each cover stands: x along its row, y the row
export const places = rows.flatMap((row, y) => row.map((cover, x) => ({ cover, x, y })));
