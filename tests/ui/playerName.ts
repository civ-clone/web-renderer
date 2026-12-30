// The name a person types for themself in a game with other people (#162): how it is cleaned, what the worker reads of
//  the names the host's page says, and what this browser keeps for next time.

import {
  NAME_LENGTH,
  cleanPlayerName,
  sameName,
  playerNames,
} from '@civ-clone/ui-protocol/lib/playerName';
import {
  givePlayerNameHere,
  playerNameGivenHere,
  rememberPlayerName,
  rememberedPlayerName,
} from '@civ-clone/ui-client/lib/playerName';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

expect(
  'a name is kept as typed',
  cleanPlayerName('Zoë Ångström'),
  'Zoë Ångström'
);
expect(
  'without space round it, and with runs of space as one',
  cleanPlayerName('  Ann \t\n of   Cleves '),
  'Ann of Cleves'
);
expect(
  'without what can’t be seen: tag, control and direction characters',
  cleanPlayerName('A\u{E0041}n\u0000n\u202E\u200B\u2028'),
  'Ann'
);
expect(
  'no longer than a name is, counted in characters and not halves of one',
  [...cleanPlayerName('😀'.repeat(NAME_LENGTH + 5))].length,
  NAME_LENGTH
);
expect(
  'and not ending in the space the cut left',
  cleanPlayerName(`${'a'.repeat(NAME_LENGTH - 1)} b`),
  'a'.repeat(NAME_LENGTH - 1)
);
expect(
  'the joiners some scripts and emoji are written with stay',
  [cleanPlayerName('می\u200Cخواهم'), cleanPlayerName('👨\u200D👩\u200D👧')],
  ['می\u200Cخواهم', '👨\u200D👩\u200D👧']
);
expect(
  'what is drawn as nothing is no name: blank letters, joiners or accents alone',
  ['\u3164\u2800\u115F\uFFA0', '\u200D\u200C', '\u0301\u0302', 'A\u3164'].map(
    cleanPlayerName
  ),
  ['', '', '', 'A']
);
expect(
  'a letter keeps the accents a language writes on it, and no tall stack of them',
  [
    cleanPlayerName('Việt e\u0301'),
    // Burmese, with five marks on one letter, one of them taking room of its own.
    cleanPlayerName('\u101C\u103B\u103E\u102D\u102F\u1037'),
    cleanPlayerName(`Z${'\u0301'.repeat(30)}o`),
    // Nor by putting between them what is taken out, or a joiner.
    cleanPlayerName(`Z${'\u0301\u0301\u0301\u0301\u3164'.repeat(6)}o`),
    cleanPlayerName(`Z${'\u0301\u0301\u0301\u0301\u200C'.repeat(6)}o`).replace(
      /[\u200C]/g,
      ''
    ),
    // Or a mark that takes room, which some of them don't start a new letter with.
    cleanPlayerName(`Z${`${'\u0301'.repeat(6)}\u{1D165}`.repeat(4)}o`),
    // Six of them, and a joiner after, is as it was.
    cleanPlayerName(`x${'\u0301'.repeat(6)}\u200Da`),
  ],
  [
    'Việt e\u0301',
    '\u101C\u103B\u103E\u102D\u102F\u1037',
    `Z${'\u0301'.repeat(6)}o`,
    `Z${'\u0301'.repeat(6)}o`,
    `Z${'\u0301'.repeat(6)}o`,
    `Z${'\u0301'.repeat(6)}\u{1D165}o`,
    `x${'\u0301'.repeat(6)}\u200Da`,
  ]
);
expect(
  'a line break or a tab between words is a space, and a very long text is cut before it is read',
  [cleanPlayerName('Ann\nBob\tCat'), cleanPlayerName('x'.repeat(100000))],
  ['Ann Bob Cat', 'x'.repeat(NAME_LENGTH)]
);
expect(
  'what is no text is no name',
  [undefined, null, 7, {}, ['Ann'], '   '].map(cleanPlayerName),
  ['', '', '', '', '', '']
);

expect(
  'the names the host’s page says are each cleaned, and what isn’t a name is left out',
  playerNames({
    host: ' Hattie ',
    guests: { a: 'Ann\u0007', b: 7, c: '', d: { name: 'Dee' } },
  }),
  { host: 'Hattie', guests: { a: 'Ann' } }
);
expect(
  'what can’t be read names nobody',
  [null, 'names', [], { guests: ['Ann'] }, { host: {}, guests: null }].map(
    playerNames
  ),
  Array(5).fill({ host: '', guests: {} })
);

expect(
  'and nobody is named by what every object answers to',
  ['constructor', '__proto__', 'toString'].map(
    (id) => typeof playerNames({ guests: { a: 'Ann' } }).guests[id]
  ),
  ['undefined', 'undefined', 'undefined']
);
expect(
  'though somebody called that by the page is',
  playerNames({ guests: JSON.parse('{"constructor":"Con","__proto__":"Pro"}') })
    .guests.constructor,
  'Con'
);

// Whether two names read as the same one.
expect(
  'names that look alike are the same, whatever their case, letters, spaces and joiners',
  (
    [
      ['Ann', ' aNN '],
      ['Ann \u200D Bob', 'Ann Bob'],
      ['A\u200Cnn', 'Ann'],
      ['Gro\u00DF', 'GROSS'],
      ['\u039F\u03A3', '\u03BF\u03C3'],
      ['\u01F0an', 'J\u030CAN'],
      ['\uFF21nn', 'Ann'],
      ['Zo\u00EB', 'Zoe\u0308'],
    ] as const
  ).filter(([one, other]) => !sameName(one, other)),
  []
);
expect(
  'others aren’t, and no name is nobody’s',
  (
    [
      ['Ann', 'Anna'],
      ['Zoe', 'Zo\u00EB'],
      ['Ann Bob', 'AnnBob'],
      ['', ''],
      ['\u200D', ' '],
    ] as const
  ).filter(([one, other]) => sameName(one, other)),
  []
);

// Kept for next time, in this browser.
const kept: { [key: string]: string } = {},
  storage = () => ({
    getItem: (key: string) => kept[key] ?? null,
    setItem: (key: string, value: string) => void (kept[key] = value),
  }),
  blocked = () => {
    throw new Error('blocked');
  };

expect('nothing is remembered at first', rememberedPlayerName(storage), '');

rememberPlayerName('  Ann  ', storage);

expect('a name given is kept, cleaned', kept, { 'civ.playerName': 'Ann' });
expect('and offered the next time', rememberedPlayerName(storage), 'Ann');

rememberPlayerName('   ', storage);

expect('no name at all replaces nothing', rememberedPlayerName(storage), 'Ann');

kept['civ.playerName'] = 'A\u{E0041}nn\u202E';

expect(
  'what is read back is cleaned too, whatever put it there',
  rememberedPlayerName(storage),
  'Ann'
);

rememberPlayerName('Bob', blocked);

expect('storage that is blocked means none', rememberedPlayerName(blocked), '');

// And for this tab, apart from the browser's.
const tab: { [key: string]: string } = {},
  here = () => ({
    getItem: (key: string) => tab[key] ?? null,
    setItem: (key: string, value: string) => void (tab[key] = value),
  });

expect('nothing is given in a tab at first', playerNameGivenHere(here), '');

givePlayerNameHere(' Cat ', here);

expect(
  'what is given in a tab is its own, and not the browser’s',
  [playerNameGivenHere(here), rememberedPlayerName(storage)],
  ['Cat', 'Ann']
);

if (failures.length) {
  process.stderr.write(
    `FAIL playerName (${failures.length} of ${checks}):\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS playerName (${checks} checks)\n`);
