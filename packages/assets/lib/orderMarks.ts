import type { OrderMark } from './unitActionIcon';

// The pictures on the buttons of the orders only the later games' units have: the unit, with one of these over it.

const colours = { K: '#1b222c', R: '#e2483a', Y: '#f5c542', B: '#3f8fd8' };

/** Bombard: a burst. */
export const bombardMark: OrderMark = {
  colours,
  small: ['..K..', '.KRK.', 'KRYRK', '.KRK.', '..K..'],
  large: [
    '.....K.....',
    '.K..KRK..K.',
    '.KRKKRKKRK.',
    '..KRRYRRK..',
    '.KKRYYYRKK.',
    'KRRYYYYYRRK',
    '.KKRYYYRKK.',
    '..KRRYRRK..',
    '.KRKKRKKRK.',
    '.K..KRK..K.',
    '.....K.....',
  ],
};

/** A nuclear attack: a cloud on its stem. */
export const nuclearMark: OrderMark = {
  colours,
  small: ['.KKKK.', 'KRYYRK', '.KKKK.', '..KK..', '.KYYK.', '.KKKK.'],
  large: [
    '...KKKKK...',
    '.KKRRRRRKK.',
    'KRRYYYYYRRK',
    'KRYYYYYYYRK',
    '.KKKRYRKKK.',
    '...KRYRK...',
    '...KRYRK...',
    '..KRRYRRK..',
    '.KRRYYYRRK.',
    '.KKKKKKKKK.',
  ],
};

/** Found a colony: a tent. */
export const colonyMark: OrderMark = {
  colours,
  small: ['..KK..', '.KYYK.', '.KYYK.', 'KYKKYK', 'KYKKYK', 'KKKKKK'],
  large: [
    '.....K.....',
    '....KYK....',
    '...KYYYK...',
    '...KYYYK...',
    '..KYYYYYK..',
    '..KYYKYYK..',
    '.KYYKKKYYK.',
    '.KYYKKKYYK.',
    'KYYYKKKYYYK',
    'KKKKKKKKKKK',
  ],
};

/** Rebase: an arrow to somewhere else. */
export const rebaseMark: OrderMark = {
  colours,
  small: ['...K..', 'KKKBK.', 'KBBBBK', 'KKKBK.', '...K..'],
  large: [
    '.....KK....',
    '.....KBK...',
    'KKKKKKBBK..',
    'KBBBBBBBBK.',
    'KBBBBBBBBBK',
    'KBBBBBBBBK.',
    'KKKKKKBBK..',
    '.....KBK...',
    '.....KK....',
  ],
};

/** Air superiority: a ring about what is watched over. */
export const airSuperiorityMark: OrderMark = {
  colours,
  small: ['.KKKK.', 'KBBBBK', 'KBKKBK', 'KBKKBK', 'KBBBBK', '.KKKK.'],
  large: [
    '...KKKKK...',
    '..KBBBBBK..',
    '.KBBKKKBBK.',
    'KBBK...KBBK',
    'KBK..K..KBK',
    'KBK.KYK.KBK',
    'KBK..K..KBK',
    'KBBK...KBBK',
    '.KBBKKKBBK.',
    '..KBBBBBK..',
    '...KKKKK...',
  ],
};

/** Form an army, and join one: a banner. */
export const armyMark: OrderMark = {
  colours,
  small: ['KKKKK.', 'KRRRRK', 'KRRRK.', 'KRRRRK', 'KKKKK.', 'K.....'],
  large: [
    'KK.........',
    'KRKKKKKKK..',
    'KRRRRRRRRK.',
    'KRRYYRRRK..',
    'KRYYYYRK...',
    'KRRYYRRRK..',
    'KRRRRRRRRK.',
    'KRKKKKKKK..',
    'KK.........',
    'KK.........',
    'KK.........',
  ],
};

/** Finish what a city builds: a hammer. */
export const finishMark: OrderMark = {
  colours,
  small: ['KKKKK.', 'KBBBBK', 'KKKKK.', '..KYK.', '..KYK.', '..KKK.'],
  large: [
    '.KKKKKKK...',
    'KBBBBBBBKK.',
    'KBBBBBBBBBK',
    'KBBBBBBBKK.',
    '.KKKYKKK...',
    '...KYK.....',
    '...KYK.....',
    '...KYK.....',
    '...KYK.....',
    '...KYK.....',
    '...KKK.....',
  ],
};

/** Start an age of science: a lamp. */
export const scienceMark: OrderMark = {
  colours,
  small: ['.KKKK.', 'KYYYYK', 'KYYYYK', '.KYYK.', '.KBBK.', '..KK..'],
  large: [
    '...KKKKK...',
    '..KYYYYYK..',
    '.KYYYYYYYK.',
    '.KYYYYYYYK.',
    '.KYYYYYYYK.',
    '..KYYYYYK..',
    '...KYYYK...',
    '...KBBBK...',
    '...KBBBK...',
    '....KKK....',
  ],
};

/** Build an outpost: a lookout on its legs. */
export const outpostMark: OrderMark = {
  colours,
  small: ['KKKKKK', 'KYYYYK', 'KKKKKK', '.K..K.', '.KKKK.', 'K....K'],
  large: [
    '..KKKKKKK..',
    '.KRRRRRRRK.',
    'KKKKKKKKKKK',
    '.KYYKYKYYK.',
    '.KYYYYYYYK.',
    '.KKKKKKKKK.',
    '..KY...YK..',
    '..KKYYYKK..',
    '.KY.KKK.YK.',
    '.KYKY.YKYK.',
    'KYK.....KYK',
  ],
};

/** Build a radar tower: a dish on a mast. */
export const radarTowerMark: OrderMark = {
  colours,
  small: ['KK..K.', 'KBKK.K', 'KBBK..', '.KKBK.', '..KYK.', '.KYYYK'],
  large: [
    'KKK....K...',
    'KBBK..K.K..',
    'KBBBKK...K.',
    '.KBBBK.K..K',
    '.KBBBBK.K.K',
    '..KBBBBK...',
    '...KKBBK...',
    '.....KYK...',
    '....KYYYK..',
    '....KYKYK..',
    '...KKKKKKK.',
  ],
};

/** Build an airfield: an aircraft on a runway. */
export const airfieldMark: OrderMark = {
  colours,
  small: ['..KK..', '.KBBK.', 'KBBBBK', '.KBBK.', '.KBBK.', 'KKKKKK'],
  large: [
    '.....K.....',
    '....KBK....',
    '....KBK....',
    '.KKKKBKKKK.',
    'KBBBBBBBBBK',
    '.KKKKBKKKK.',
    '....KBK....',
    '...KBBBK...',
    '...KKKKK...',
    'KYYKYYYKYYK',
    'KKKKKKKKKKK',
  ],
};

/** Build a barricade: crossed stakes. */
export const barricadeMark: OrderMark = {
  colours,
  small: ['K....K', 'YK..KY', '.YKKY.', '.KYYK.', 'KYKKYK', 'YK..KY'],
  large: [
    'KK.......KK',
    'KYK.....KYK',
    '.KYK...KYK.',
    '..KYK.KYK..',
    'KKKKYKYKKKK',
    'KYYYYYYYYYK',
    'KKKKYKYKKKK',
    '..KYK.KYK..',
    '.KYK...KYK.',
    'KYK.....KYK',
    'KK.......KK',
  ],
};

/** Fly over and look: an eye. */
export const lookMark: OrderMark = {
  colours,
  small: ['.KKKK.', 'KBBBBK', 'KBKKBK', 'KBKKBK', 'KBBBBK', '.KKKK.'],
  large: [
    '...KKKKK...',
    '.KKBBBBBKK.',
    'KBBBKKKBBBK',
    'KBBKYYYKBBK',
    'KBBKYKYKBBK',
    'KBBKYYYKBBK',
    'KBBBKKKBBBK',
    '.KKBBBBBKK.',
    '...KKKKK...',
  ],
};

/** A stealth attack: one of several picked out. */
export const stealthMark: OrderMark = {
  colours,
  small: ['KK.KK', 'KR.RK', '.....', 'KR.RK', 'KK.KK'],
  large: [
    'KKKK...KKKK',
    'KRRK...KRRK',
    'KRKK...KKRK',
    'KKK.....KKK',
    '....KKK....',
    '....KYK....',
    '....KKK....',
    'KKK.....KKK',
    'KRKK...KKRK',
    'KRRK...KRRK',
    'KKKK...KKKK',
  ],
};

/** A precision strike: a cross on its target. */
export const preciseMark: OrderMark = {
  colours,
  small: ['..KK..', '.KRRK.', 'KRKKRK', 'KRKKRK', '.KRRK.', '..KK..'],
  large: [
    '....KKK....',
    '....KRK....',
    '..KKKRKKK..',
    '.KRRKRKRRK.',
    'KKRKKKKKRKK',
    'KRRRK.KRRRK',
    'KKRKKKKKRKK',
    '.KRRKRKRRK.',
    '..KKKRKKK..',
    '....KRK....',
    '....KKK....',
  ],
};

/** Spreads a religion: a light, and what it gives out. */
export const spreadMark: OrderMark = {
  colours,
  small: ['..K..', '.KYK.', 'KYYYK', '.KYK.', '..K..'],
  large: [
    '.....K.....',
    '.K..KYK..K.',
    'KYK.KYK.KYK',
    '.KYKKKKKYK.',
    '..KKYYYKK..',
    'KKKYYYYYKKK',
    'KYKYYYYYKYK',
    'KKKYYYYYKKK',
    '..KKYYYKK..',
    '.KYKKKKKYK.',
    'KYK.KYK.KYK',
    '.K..KYK..K.',
    '.....K.....',
  ].slice(1, 12),
};
