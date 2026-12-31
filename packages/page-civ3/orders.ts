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
