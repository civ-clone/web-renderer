// What Workers put up on a tile in Civilization III alone, drawn here, a letter a colour, for the packs that have no
//  picture of it: 16 by 16, standing in the middle of the tile.

import { Person as Drawing } from './people';

const shared = { K: '#14161c', W: '#ffffff', G: '#9aa3ad', D: '#5d6670' };

/** A lookout on its legs, under a roof. */
const outpost: Drawing = {
  colours: { ...shared, B: '#8a5a2b', L: '#c48a4a', R: '#a03c28' },
  rows: [
    '......KKKK......',
    '....KKRRRRKK....',
    '...KRRRRRRRRK...',
    '...KKKKKKKKKK...',
    '....KLWWWWLK....',
    '....KLWWWWLK....',
    '...KKKKKKKKKK...',
    '...KLBLBLBLBK...',
    '...KKKKKKKKKK...',
    '....KBK..KBK....',
    '....KBBKKBBK....',
    '....KBKBBKBK....',
    '....KBKBBKBK....',
    '...KBBBKKBBBK...',
    '...KBK....KBK...',
    '...KKK....KKK...',
  ],
};

/** A lattice mast with a dish on it. */
const radarTower: Drawing = {
  colours: { ...shared, C: '#d8dee6', R: '#d8402f' },
  rows: [
    '...KK.....KK....',
    '..KCCK...KRRK...',
    '..KCCCK.KDKK....',
    '..KCCCCKDK......',
    '...KCCCCK.......',
    '...KKCCCCK......',
    '.....KKKKKK.....',
    '......KGGK......',
    '......KGGK......',
    '.....KGKKGK.....',
    '.....KGGGGK.....',
    '.....KGKKGK.....',
    '....KGKGGKGK....',
    '....KGGKKGGK....',
    '...KKKKKKKKKK...',
    '...KDDDDDDDDK...',
  ],
};

/** A runway, with a windsock and a hangar beside it. */
const airfield: Drawing = {
  colours: { ...shared, A: '#454b54', R: '#e0662f', H: '#7f8b98' },
  rows: [
    '..........KRRRR.',
    '..KKKKKK..KRR...',
    '.KHHHHHHK.K.....',
    'KHHHHHHHHKK.....',
    'KHKKKKKKHKK.....',
    'KHKDDDDKHKK.....',
    'KKKKKKKKKKKKKKKK',
    '.KAAAAAAAAAAAAK.',
    '.KAWWAWWAWWAWAK.',
    '.KAAAAAAAAAAAAK.',
    '..KKKKKKKKKKKK..',
  ],
};

/** Crossed stakes, joined by a beam. */
const barricade: Drawing = {
  colours: { ...shared, B: '#8a5a2b', L: '#c48a4a' },
  rows: [
    'KK..KKKK..KKKKKK',
    'KLKKLKKLKKLKKLBK',
    'KBLKLBKBLKLBKLBK',
    '.KBLBK.KBLBKKBK.',
    '.KKBKKKKKBKKKBKK',
    'KLLLLLLLLLLLLLLK',
    'KBBBBBBBBBBBBBBK',
    'KKKBKKKKKBKKKBKK',
    '.KLBLK.KLBLKKLK.',
    'KLBKBLKLBKBLKLBK',
    'KBKKKBKBKKKBKKBK',
    'KK...KKK...KKKKK',
  ],
};

export const structures: { [sprite: string]: Drawing } = {
  'improvements/airfield': airfield,
  'improvements/barricade': barricade,
  'improvements/outpost': outpost,
  'improvements/radartower': radarTower,
};

/** Each pack with a tile of its own size: how wide and high that is, and how large a dot of a drawing is on it. */
export const structureTiles: [string[], number, number, number][] = [
  [['civ1'], 16, 16, 1],
  [['civ1-pixelart'], 32, 32, 2],
  [['hex-pixelart'], 32, 36, 1],
  [['iso-pixelart', 'civ2'], 64, 32, 1],
];

/** `drawing` in the middle of a tile `width` by `height`. */
export const drawStructure = (
  { colours, rows }: Drawing,
  width: number,
  height: number,
  dot: number
): Promise<CanvasImageSource> => {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d')!,
    left = Math.floor((width - 16 * dot) / 2),
    top = Math.floor((height - rows.length * dot) / 2);

  canvas.width = width;
  canvas.height = height;
  rows.forEach((row, y) =>
    [...row].forEach((letter, x) => {
      const colour = colours[letter];

      if (colour !== undefined) {
        context.fillStyle = colour;
        context.fillRect(left + x * dot, top + y * dot, dot, dot);
      }
    })
  );

  return Promise.resolve(canvas);
};
