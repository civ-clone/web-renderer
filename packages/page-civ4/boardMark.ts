import type { OrderMark } from '@civ-clone/ui-assets/lib/unitActionIcon';

/** Board a ship: one under sail. */
export const boardMark: OrderMark = {
  colours: { K: '#1b222c', W: '#e8e2d0', N: '#9a6a3c' },
  small: ['..K..', '.KWK.', 'KWWWK', 'KNNNK', '.KKK.'],
  large: [
    '.....K.....',
    '....KWK....',
    '...KWWWK...',
    '..KWWWWWK..',
    '..KWWWWWK..',
    '..KKKKKKK..',
    '.....K.....',
    'KKKKKKKKKKK',
    'KNNNNNNNNNK',
    '.KNNNNNNNK.',
    '..KKKKKKK..',
  ],
};

export default boardMark;
