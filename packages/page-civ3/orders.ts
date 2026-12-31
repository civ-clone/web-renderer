import { OrderMark } from '@civ-clone/ui-assets/lib/unitActionIcon';

// The pictures on the buttons of the orders only Civilization III's units have: the unit, with one of these over it.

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
