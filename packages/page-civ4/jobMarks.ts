import type { OrderMark } from '@civ-clone/ui-assets/lib/unitActionIcon';

// What each of Workers' jobs is pictured with, over the Worker: what's built, or what it's cleared with.

const colours = {
  K: '#1b222c',
  W: '#e8e2d0',
  R: '#c8503a',
  Y: '#f5c542',
  N: '#9a6a3c',
  G: '#4fa04a',
  B: '#3f8fd8',
};

/** A house. */
const house: OrderMark = {
  colours,
  small: ['..K..', '.KRK.', 'KRRRK', 'KWNWK', 'KKKKK'],
  large: [
    '.....K.....',
    '....KRK....',
    '...KRRRK...',
    '..KRRRRRK..',
    '.KRRRRRRRK.',
    'KKKKKKKKKKK',
    '.KWWWWWWWK.',
    '.KWWKKKWWK.',
    '.KWWKNKWWK.',
    '.KWWKNKWWK.',
    '.KKKKKKKKK.',
  ],
};

/** An axe. */
const axe: OrderMark = {
  colours,
  small: ['.KKK.', 'KWWNK', 'KWWNK', '.KKNK', '..KNK'],
  large: [
    '..KKK.KKK..',
    '.KWWWKNNK..',
    'KWWWWWNNK..',
    'KWWWWWNNK..',
    'KWWWWWNNK..',
    '.KWWWKNNK..',
    '..KKK.KNNK.',
    '......KNNK.',
    '......KNNK.',
    '.......KNNK',
    '.......KKKK',
  ],
};

/** A stack of logs. */
const logs: OrderMark = {
  colours,
  small: ['..K..', '.KNK.', 'KKNKK', 'KNKNK', 'KKKKK'],
  large: [
    '...........',
    '....KKK....',
    '...KNNNK...',
    '...KNWNK...',
    '...KNNNK...',
    '.KKKKKKKKK.',
    'KNNNKKKNNNK',
    'KNWNKKKNWNK',
    'KNNNKKKNNNK',
    '.KKK...KKK.',
    '...........',
  ],
};

/** A tree that's let be. */
const tree: OrderMark = {
  colours,
  small: ['.KKK.', 'KGGGK', 'KGGGK', '.KNK.', '.KKK.'],
  large: [
    '....KKK....',
    '..KKGGGKK..',
    '.KGGGGGGGK.',
    'KGGGGGGGGGK',
    'KGGGGGGGGGK',
    '.KGGGGGGGK.',
    '..KKGGGKK..',
    '....KNK....',
    '....KNK....',
    '...KKNKK...',
    '...KKKKK...',
  ],
};

/** A water wheel. */
const wheel: OrderMark = {
  colours,
  small: ['.KKK.', 'KNKNK', 'KKNKK', 'KNKNK', 'BBBBB'],
  large: [
    '...KKKKK...',
    '..KNNKNNK..',
    '.KNKKNKKNK.',
    'KNKKKNKKKNK',
    'KNKKKNKKKNK',
    'KKNNNNNNNKK',
    'KNKKKNKKKNK',
    'KNKKKNKKKNK',
    '.KNKKNKKNK.',
    'BBBBBBBBBBB',
    'BBBBBBBBBBB',
  ],
};

/** A windmill's sails. */
const sails: OrderMark = {
  colours,
  small: ['WK.KW', 'KWKWK', '.KNK.', 'KWKWK', 'WK.KW'],
  large: [
    'KKK.....KKK',
    'KWWK...KWWK',
    'KWWWK.KWWWK',
    '.KWWWKWWWK.',
    '..KWWNWWK..',
    '...KNNNK...',
    '..KWWNWWK..',
    '.KWWWKWWWK.',
    'KWWWK.KWWWK',
    'KWWK...KWWK',
    'KKK.....KKK',
  ],
};

/** A hammer. */
const hammer: OrderMark = {
  colours,
  small: ['KKKKK', 'KWWWK', 'KKNKK', '.KNK.', '.KKK.'],
  large: [
    '.KKKKKKKKK.',
    'KWWWWWWWWWK',
    'KWWWWWWWWWK',
    'KWWWWWWWWWK',
    '.KKKKNKKKK.',
    '....KNK....',
    '....KNK....',
    '....KNK....',
    '....KNK....',
    '....KNK....',
    '....KKK....',
  ],
};

/** A fence. */
const fence: OrderMark = {
  colours,
  small: ['K.K.K', 'NKNKN', 'NNNNN', 'NKNKN', 'K.K.K'],
  large: [
    '.K...K...K.',
    'KNK.KNK.KNK',
    'KNKKKNKKKNK',
    'KNNNNNNNNNK',
    'KNKKKNKKKNK',
    'KNK.KNK.KNK',
    'KNKKKNKKKNK',
    'KNNNNNNNNNK',
    'KNKKKNKKKNK',
    'KNK.KNK.KNK',
    '.K...K...K.',
  ],
};

/** A tent. */
const tent: OrderMark = {
  colours,
  small: ['..K..', '.KYK.', '.KYK.', 'KYKYK', 'KKKKK'],
  large: [
    '....K.K....',
    '.....K.....',
    '....KYK....',
    '....KYK....',
    '...KYYYK...',
    '...KYKYK...',
    '..KYYKYYK..',
    '..KYKKKYK..',
    '.KYYKKKYYK.',
    '.KYKKKKKYK.',
    'KKKKKKKKKKK',
  ],
};

/** An oil derrick. */
const derrick: OrderMark = {
  colours,
  small: ['..K..', '.KWK.', '.KWK.', 'KWKWK', 'KKKKK'],
  large: [
    '....KKK....',
    '....KWK....',
    '....KWK....',
    '...KWKWK...',
    '...KKWKK...',
    '...KWKWK...',
    '..KWKKKWK..',
    '..KKWWWKK..',
    '..KWKKKWK..',
    '.KWK...KWK.',
    '.KKKKKKKKK.',
  ],
};

/** A fish. */
const fish: OrderMark = {
  colours,
  small: ['.KK.K', 'KBBKB', 'BKBBB', 'KBBKB', '.KK.K'],
  large: [
    '...........',
    '...KKKK..KK',
    '..KBBBBKKBK',
    '.KBBBBBBBBK',
    'KBKBBBBBBK.',
    'KBBBBBBBBK.',
    '.KBBBBBBBBK',
    '..KBBBBKKBK',
    '...KKKK..KK',
    '...........',
    '...........',
  ],
};

/** A tower. */
const tower: OrderMark = {
  colours,
  small: ['K.K.K', 'KWWWK', '.KWK.', '.KWK.', 'KKKKK'],
  large: [
    'KKK.KKK.KKK',
    'KWK.KWK.KWK',
    'KWKKKWKKKWK',
    'KWWWWWWWWWK',
    'KKWWWWWWWKK',
    '.KWWWWWWWK.',
    '.KWWKKKWWK.',
    '.KWWKKKWWK.',
    '.KWWKKKWWK.',
    '.KWWKKKWWK.',
    'KKKKKKKKKKK',
  ],
};

export const jobMarks: { [action: string]: OrderMark } = {
  BuildCamp: tent,
  BuildCottage: house,
  BuildFishingBoats: fish,
  BuildForestPreserve: tree,
  BuildFort: tower,
  BuildLumbermill: logs,
  BuildOffshorePlatform: derrick,
  BuildPasture: fence,
  BuildWatermill: wheel,
  BuildWell: derrick,
  BuildWhalingBoats: fish,
  BuildWindmill: sails,
  BuildWorkshop: hammer,
  RemoveForest: axe,
  RemoveJungle: axe,
};

export default jobMarks;
