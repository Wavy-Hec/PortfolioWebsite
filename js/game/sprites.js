// Each letter is a color of the palette. The figures face up and are rotated when drawn.
const PLAYER = [
  '.......WW.......',
  '.......gg.......',
  '......BggB......',
  '.....SB..BS.....',
  '.....S....S.....',
  '....LS.PP.SL....',
  '...LLSPGGPSLL...',
  '...LSSGGGGSSL...',
  '...BSSGGGPSSB...',
  '...BSSPGPPSSB...',
  '....BSSSSSSB....',
  '....BBSSSSBB....',
  '.....BSSSSB.....',
  '.....SB..BS.....',
  '.....SB..BS.....',
  '.....BB..BB.....',
];
const GUARD = [
  '.......WW.......',
  '.......gg.......',
  '.......gg.......',
  '......KggK......',
  '.....HHggHH.....',
  '.....SSggSS.....',
  '....SSSKKSSS....',
  '..SSSSKVVKSSSS..',
  '..SSSKVVVVKSSS..',
  '..SSSKGGGGKSSS..',
  '..SSSKGGGGKSSS..',
  '...SSBKGGKBSS...',
  '...SSBBKKBBSS...',
  '...SSSBBBBSSS...',
  '...SBB....BBS...',
  '....BB....BB....',
];
const BOX = [
  '................',
  '.KKKKKKKKKKKKKK.',
  '.KWWWWWWKWWWWWK.',
  '.KWWBBBBKBBBWWK.',
  '.KBBBBBBKBBBBDK.',
  '.KBBDDBBKBBBBDK.',
  '.KBBBBBBKBBBBDK.',
  '.KBBBBBBKBBBBDK.',
  '.KBBBBBBKBBBBDK.',
  '.KBBBBBBKBDDBDK.',
  '.KBBBBBBKBDDBDK.',
  '.KBBBBBBKBBBBDK.',
  '.KWWBBBBKBBBWWK.',
  '.KWWDDDDKDDDWWK.',
  '.KKKKKKKKKKKKKK.',
  '................',
];
const CARD = ['.AAAAAA.', 'ALLLLLWA', 'AAAAAAAA', 'AAAAAAAA', 'ADDAAAAA', '.AAAAAA.'];
const PLAYER_STEP = [...PLAYER.slice(0, 14), '......SBBS......', '......BB.BB.....'];
const GUARD_STEP = [...GUARD.slice(0, 14), '....KSBKKBSK....', '.....KK..KK.....'];

const PLAYER_COLORS = {
  K: '#060a12',
  S: '#5d708a',
  L: '#8496b0',
  B: '#3c4b61',
  G: '#e9e7e2',
  P: '#b4bfcc',
  g: '#262f3e',
  W: '#b8c6d6',
};
const GUARD_COLORS = {
  K: '#050912',
  S: '#566478',
  H: '#a3adba',
  B: '#364257',
  G: '#2a3445',
  g: '#6b7588',
  W: '#a9b6c6',
  V: '#9fb4cc',
};
const GUARD_HOT_COLORS = {
  K: '#050912',
  S: '#8e9bac',
  H: '#d0d6de',
  B: '#5f6c80',
  G: '#3c4759',
  g: '#a4aebe',
  W: '#e9e7e2',
  V: '#e9e7e2',
};
const GUARD_DOWN_COLORS = {
  K: '#04070e',
  S: '#3c475a',
  H: '#7c8594',
  B: '#262f3e',
  G: '#1d2433',
  g: '#4b5262',
  W: '#767f8e',
  V: '#5a6b80',
};
const BOX_COLORS = { K: '#262b33', B: '#7d8796', W: '#a7b0bc', D: '#565f6d' };
const CARD_COLORS = { A: '#6f86a3', L: '#b8c6d6', W: '#e9e7e2', D: '#2c3d55' };

const PIXEL = 2; // px
const OUTLINE = 'rgb(3 6 12 / 0.9)';

function makeSprite(art, colors, outline = OUTLINE) {
  const sprite = document.createElement('canvas');
  // a clear pixel all round keeps the edges clean when it is rotated
  sprite.width = (art[0].length + 2) * PIXEL;
  sprite.height = (art.length + 2) * PIXEL;
  const context = sprite.getContext('2d');
  const colorAt = (row, col) => colors[art[row]?.[col]];
  for (let row = 0; row < art.length; row++) {
    for (let col = 0; col < art[0].length; col++) {
      const onEdge =
        colorAt(row - 1, col) ||
        colorAt(row + 1, col) ||
        colorAt(row, col - 1) ||
        colorAt(row, col + 1);
      const color = colorAt(row, col) ?? (onEdge && outline);
      if (!color) continue;
      context.fillStyle = color;
      context.fillRect((col + 1) * PIXEL, (row + 1) * PIXEL, PIXEL, PIXEL);
    }
  }
  return sprite;
}

export const PLAYER_SPRITES = [PLAYER, PLAYER_STEP].map(art => makeSprite(art, PLAYER_COLORS));
export const GUARD_SPRITES = [GUARD, GUARD_STEP].map(art => makeSprite(art, GUARD_COLORS));
export const GUARD_HOT_SPRITES = [GUARD, GUARD_STEP].map(art => makeSprite(art, GUARD_HOT_COLORS));
export const GUARD_DOWN_SPRITE = makeSprite(GUARD, GUARD_DOWN_COLORS);
export const BOX_SPRITE = makeSprite(BOX, BOX_COLORS, 'rgb(0 0 0 / 0.5)');
export const CARD_SPRITE = makeSprite(CARD, CARD_COLORS, 'rgb(5 10 20 / 0.8)');
