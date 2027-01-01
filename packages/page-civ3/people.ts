// The faces of the two kinds of specialist only Civilization III has, drawn here, a letter a colour, as the interface's
//  own citizens are: 16 by 32, standing on the bottom edge.

export type Person = { colours: { [letter: string]: string }; rows: string[] };

const shared = { K: '#14161c', S: '#e0a878', W: '#ffffff' };

/** A policeman: a peaked cap and a dark blue uniform, with a badge. */
export const policeman: Person = {
  colours: { ...shared, B: '#24408c', L: '#3f66c8', Y: '#f5c542' },
  rows: [
    '....KKKKKKKK....',
    '...KBBBBBBBBK...',
    '...KBBBYYBBBK...',
    '...KKKKKKKKKK...',
    '....KSSSSSSK....',
    '....KSKSSKSK....',
    '....KSSSSSSK....',
    '....KSSKKSSK....',
    '.....KSSSSK.....',
    '...KKKKKKKKKK...',
    '..KBBBLWWLBBBK..',
    '.KBBBBBKKBBBBBK.',
    '.KBBKBBBBBBKBBK.',
    '.KBBKBYYBBBKBBK.',
    '.KBBKBYYBYBKBBK.',
    '.KBBKBBBBBBKBBK.',
    '.KBBKBBBBYBKBBK.',
    '.KSSKKKKKKKKSSK.',
    '.KSSKKYYYYKKSSK.',
    '..KKKBBBBBBKKK..',
    '....KBBBBBBK....',
    '....KBBKKBBK....',
    '....KBBKKBBK....',
    '....KBBKKBBK....',
    '....KBBKKBBK....',
    '....KBBKKBBK....',
    '....KBBKKBBK....',
    '....KBBKKBBK....',
    '...KKKKKKKKKK...',
    '...KKKKKKKKKK...',
  ],
};

/** A civil engineer: a hard hat, a working jacket, and a rolled plan under one arm. */
export const civilEngineer: Person = {
  colours: { ...shared, Y: '#f5c542', O: '#e07b28', G: '#6b7280' },
  rows: [
    '......KKKK......',
    '....KKYYYYKK....',
    '...KYYYWWYYYK...',
    '..KKKKKKKKKKKK..',
    '....KSSSSSSK....',
    '....KSKSSKSK....',
    '....KSSSSSSK....',
    '....KSSKKSSK....',
    '.....KSSSSK.....',
    '...KKKKKKKKKK...',
    '..KOOYWWWWYOOK..',
    '.KOOOYWWWWYOOOK.',
    '.KOOKYOOOOYKOOK.',
    '.KOOKYOOOOYKOOK.',
    '.KOOKYOOOOYKOKKK',
    '.KOOKYYYYYYKKWWK',
    '.KOOKYOOOOYKWWK.',
    '.KSSKYOOOOYWWKK.',
    '.KSSKKKKKKWWKSK.',
    '..KKKGGGGKKKKK..',
    '....KGGGGGGK....',
    '....KGGKKGGK....',
    '....KGGKKGGK....',
    '....KGGKKGGK....',
    '....KGGKKGGK....',
    '....KGGKKGGK....',
    '....KGGKKGGK....',
    '....KGGKKGGK....',
    '...KKKKKKKKKK...',
    '...KKKKKKKKKK...',
  ],
};

/** A boundary stone, and the way out past it: somebody told to leave. */
export const wayOut: Person = {
  colours: { ...shared, G: '#8b93a0', L: '#b9c0ca', R: '#e2483a' },
  rows: [
    '................',
    '..KKKK..........',
    '.KLLLGK.........',
    '.KLGGGK...KK....',
    '.KLGGGK...KRK...',
    '.KLGGGKKKKKRRK..',
    '.KLGGGKRRRRRRRK.',
    '.KLGGGKRRRRRRRRK',
    '.KLGGGKRRRRRRRK.',
    '.KLGGGKKKKKRRK..',
    '.KLGGGK...KRK...',
    '.KLGGGK...KK....',
    '.KLGGGK.........',
    'KKKKKKKK........',
    'KGGGGGGK........',
    'KKKKKKKK........',
  ],
};

/** `person` as a picture, 16 wide and standing on the bottom edge. */
export const drawPerson = (
  { colours, rows }: Person,
  height = 32
): Promise<CanvasImageSource> => {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d')!;

  canvas.width = 16;
  canvas.height = height;
  rows.forEach((row, y) =>
    [...row].forEach((letter, x) => {
      const colour = colours[letter];

      if (colour !== undefined) {
        context.fillStyle = colour;
        context.fillRect(x, canvas.height - rows.length + y, 1, 1);
      }
    })
  );

  return Promise.resolve(canvas);
};
