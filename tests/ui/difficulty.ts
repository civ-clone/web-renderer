// The difficulty levels New Game offers (#173): labelled easiest to toughest, starting on the level the player chose
// last in this browser, or Prince, and falling back to Prince when storage can't be used. Beside it, what each game was
// last started with (#1247), kept the same way.

import {
  DifficultyStorage,
  difficultyLabels,
  preselectedDifficulty,
  rememberDifficulty,
} from '@civ-clone/ui-client/lib/difficulty';
import {
  lastNewGame,
  rememberNewGame,
  rememberWorldChoices,
} from '@civ-clone/ui-client/lib/lastNewGame';
import i18next from 'i18next';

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

const levels = [
    { name: 'King', level: 3 },
    { name: 'Chieftain', level: 0 },
    { name: 'Prince', level: 2 },
    { name: 'Emperor', level: 4 },
    { name: 'Warlord', level: 1 },
  ],
  memoryStorage = (): {
    items: { [key: string]: string };
    storage: DifficultyStorage;
  } => {
    const items: { [key: string]: string } = {};

    return {
      items,
      storage: {
        getItem: (key: string) => items[key] ?? null,
        setItem: (key: string, value: string) => {
          items[key] = value;
        },
      },
    };
  },
  blocked: DifficultyStorage = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('SecurityError');
    },
  };

(async () => {
  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });
  await import('./lib/strings');
  await import('../../translations/civ1-difficulty/en');

  expect(
    'the levels, easiest first, with the easiest and toughest marked',
    difficultyLabels(levels).map(({ label }) => label),
    ['Chieftain (easiest)', 'Warlord', 'Prince', 'King', 'Emperor (toughest)']
  );

  expect(
    'each is chosen by its class name',
    difficultyLabels(levels).map(({ value }) => value),
    ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor']
  );

  const { items, storage } = memoryStorage();

  expect(
    'Prince is preselected when nothing was chosen before',
    preselectedDifficulty(levels, () => storage),
    'Prince'
  );

  rememberDifficulty('Emperor', () => storage);

  expect('the choice is kept', items['civ.difficulty'], 'Emperor');

  expect(
    'the last choice is preselected',
    preselectedDifficulty(levels, () => storage),
    'Emperor'
  );

  rememberDifficulty('Deity', () => storage);

  expect(
    'a stored level the rules no longer offer is ignored',
    preselectedDifficulty(levels, () => storage),
    'Prince'
  );

  expect(
    'blocked storage means Prince',
    preselectedDifficulty(levels, () => blocked),
    'Prince'
  );

  expect(
    'no storage means Prince',
    preselectedDifficulty(levels, () => null),
    'Prince'
  );

  let threw = false;

  try {
    rememberDifficulty('King', () => blocked);
  } catch {
    threw = true;
  }

  expect('remembering into blocked storage does not throw', threw, false);

  // What each game was last started with (#1247).
  {
    const { items, storage } = memoryStorage();

    expect(
      'a game never started has nothing kept',
      lastNewGame('civ1-enhanced', () => storage),
      {}
    );

    rememberNewGame(
      'civ1-enhanced',
      { topologyId: 'hex-odd-r', size: 'large', players: 9 },
      () => storage
    );
    rememberNewGame(
      'civ2-enhanced',
      { topologyId: 'staggered-iso', size: 'normal', players: 7 },
      () => storage
    );

    expect(
      'each game keeps its own',
      [
        lastNewGame('civ1-enhanced', () => storage),
        lastNewGame('civ2-enhanced', () => storage),
      ],
      [
        { topologyId: 'hex-odd-r', size: 'large', players: 9 },
        { topologyId: 'staggered-iso', size: 'normal', players: 7 },
      ]
    );

    items['civ.newGame'] = JSON.stringify({
      'civ1-enhanced': { topologyId: 7, size: 'large', players: 'many' },
    });

    expect(
      'only the parts that are what they should be are kept',
      lastNewGame('civ1-enhanced', () => storage),
      { size: 'large' }
    );

    // How many city states it had (#2299), none being a number too.
    expect(
      'the number of city states is kept, unless it isn’t one',
      [0, 24, -1, 2.5, '7'].map((cityStates) => {
        items['civ.newGame'] = JSON.stringify({ civ1: { cityStates } });

        return lastNewGame('civ1', () => storage).cityStates ?? null;
      }),
      [0, 24, null, null, null]
    );

    // What was picked about its world, kept apart from the rest: neither loses the other.
    items['civ.newGame'] = JSON.stringify({ civ1: { players: 5 } });
    rememberWorldChoices('civ2', { climate: 'wet' }, () => storage);
    rememberNewGame(
      'civ2',
      { topologyId: 'square', size: 'small', players: 3 },
      () => storage
    );

    const kept = lastNewGame('civ2', () => storage);

    rememberWorldChoices('civ2', {}, () => storage);

    expect(
      'what was picked about the world is kept with the rest, until it is all random',
      [
        kept,
        lastNewGame('civ2', () => storage),
        lastNewGame('civ1', () => storage),
      ],
      [
        {
          topologyId: 'square',
          size: 'small',
          players: 3,
          worldChoices: { climate: 'wet' },
        },
        { topologyId: 'square', size: 'small', players: 3, worldChoices: {} },
        { players: 5 },
      ]
    );
    expect(
      'and only where it is what it should be',
      [['wet'], { climate: 1 }, 'wet', null].map((worldChoices) => {
        items['civ.newGame'] = JSON.stringify({ civ2: { worldChoices } });

        return lastNewGame('civ2', () => storage);
      }),
      [{}, {}, {}, {}]
    );

    items['civ.newGame'] = 'not JSON';

    expect(
      'unreadable storage keeps nothing',
      lastNewGame('civ1-enhanced', () => storage),
      {}
    );

    let threw = false;

    try {
      rememberNewGame(
        'civ1-enhanced',
        { topologyId: 'square', size: 'normal', players: 7 },
        () => blocked
      );
      lastNewGame('civ1-enhanced', () => blocked);
    } catch {
      threw = true;
    }

    expect('blocked storage neither throws nor keeps anything', threw, false);
  }

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL difficulty (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS difficulty (${checks} checks)\n`);
})();
