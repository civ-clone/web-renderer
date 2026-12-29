#!/usr/bin/env node

// `tools/soak.js` plays the games it is asked for and reports them truthfully (civ-clone/web-renderer#1008): Civ1's
// rules with players that only end their turns, to a fixed turn and to the game's end, and a game whose set registers
// a forbidden rule id fails.

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const soak = path.join(__dirname, 'soak.js'),
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'soak-self-test-')),
  failures = [];

// By value, so that a list of counts compares as its contents.
const expect = (description, actual, expected) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

// One soak, its exit code and its JSON report.
const run = (name, args) => {
  const json = path.join(directory, `${name}.json`);
  let code = 0,
    output = '';

  try {
    output = execFileSync(process.execPath, [soak, ...args, '--json', json], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    code = error.status;
    output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
  }

  if (!fs.existsSync(json)) {
    failures.push(`${name}: wrote no report (exit ${code})\n${output}`);

    return { code, games: [], output, scales: null };
  }

  const report = JSON.parse(fs.readFileSync(json, 'utf8'));

  return { code, games: report.games, output, scales: report.scales ?? null };
};

const fixed = run('fixed', [
  '--set',
  'civ1',
  '--clients',
  'end-turn',
  '--games',
  '2',
  '--turns',
  '20',
]);

expect('fixed: exit code', fixed.code, 0);
expect('fixed: games', fixed.games.length, 2);
fixed.games.forEach(({ seed, run: report, problems }) => {
  const label = `fixed, seed ${seed}`;

  expect(`${label}: problems`, problems.length, 0);
  expect(`${label}: set`, report?.set, 'civ1');
  expect(`${label}: grid`, report?.grid, 'square');
  expect(`${label}: clients`, report?.clients, 'end-turn');
  expect(`${label}: end reason`, report?.endReason, 'turns');
  expect(`${label}: ending`, report?.ending, null);
  expect(`${label}: last turn`, report?.turn, 20);
  expect(`${label}: turns played`, report?.turnsPlayed, 19);
  // 4000 BC, then twenty years a turn.
  expect(`${label}: year`, report?.year, -3620);
  expect(
    `${label}: ms per turn is a positive number`,
    typeof report?.msPerTurn === 'number' && report.msPerTurn > 0,
    true
  );
  expect(`${label}: errors`, report?.errors, 0);
  expect(`${label}: rules loaded`, (report?.isolation.rules ?? 0) > 100, true);
  expect(`${label}: forbidden`, report?.isolation.forbidden.length, 0);

  // The counts (`tests/engine/lib/counters.ts`): every player, each in its government for every turn started before
  //  the last, as nobody does anything.
  const players = report?.counters?.players ?? [];

  expect(`${label}: players counted`, players.length, 4);
  expect(
    `${label}: turns counted under a government`,
    players.map(({ governmentTurns }) =>
      Object.values(governmentTurns).reduce((sum, turns) => sum + turns, 0)
    ),
    [19, 19, 19, 19]
  );
  expect(
    `${label}: nothing changed, built or declared`,
    players.map(
      ({ governmentChanges, unitsBuilt, treaties }) =>
        governmentChanges +
        unitsBuilt +
        Object.values(treaties).reduce((sum, count) => sum + count, 0)
    ),
    [0, 0, 0, 0]
  );
  expect(
    `${label}: the game's counts`,
    Object.values(report?.counters?.game ?? { missing: 1 }).every(
      (count) => count === 0
    ),
    true
  );
});

// Add-ons ticked by id, with the glue that waits on them, and how often their rules ran.
const withAddOns = run('addOns', [
  '--set',
  'civ2',
  '--grid',
  'staggered-iso',
  '--add-ons',
  'religion,civilizations',
  '--games',
  '1',
  '--turns',
  '40',
]);

expect('add-ons: exit code', withAddOns.code, 0);
withAddOns.games.forEach(({ run: report, problems }) => {
  expect('add-ons: problems', problems.length, 0);
  expect('add-ons: ticked', report?.addOns, ['civilizations', 'religion']);
  expect('add-ons: glue', report?.also, [
    '@civ-clone/civilizations-civ2',
    '@civ-clone/religion-civ2',
  ]);
  expect(
    'add-ons: a computer player asked what faith buys, at Civilization II’s prices',
    report?.addOnRules['religion-civ2:faith-price/difficulty'] > 0,
    true
  );
});

// City states are played only where they're asked for, and their add-on's rules have nothing to do without any.
const withCityStates = run('cityStates', [
  '--set',
  'civ2',
  '--grid',
  'staggered-iso',
  '--add-ons',
  'city-states',
  '--city-states',
  '3',
  '--games',
  '1',
  '--turns',
  '20',
]);

expect('city states: exit code', withCityStates.code, 0);
withCityStates.games.forEach(({ run: report, problems }) => {
  expect('city states: problems', problems.length, 0);
  expect(
    'city states: they are in the game, beside the four players',
    [
      report?.counters?.players.length,
      report?.addOnRules['base-city-state:player/spawn/found-city'] > 0,
    ],
    [7, true]
  );
});

// Measuring the pace of research (#1133) must not change the game: the same one, hashed whole, with it and without.
const civ2 = ['--set', 'civ2', '--grid', 'staggered-iso', '--add-ons', 'none'],
  measured = ['--seeds', '1', '--turns', '40', '--checkpoint', '40'],
  unpaced = run('unpaced', [...civ2, ...measured]),
  paceFile = path.join(directory, 'pace.jsonl'),
  paced = run('paced', [
    ...civ2,
    ...measured,
    '--pace',
    paceFile,
    '--pace-every',
    '20',
  ]);

expect('pace: exit codes', [unpaced.code, paced.code], [0, 0]);
expect(
  'pace: a game was hashed',
  /^[0-9a-f]+$/.test(unpaced.games[0]?.checksums?.['40'] ?? ''),
  true
);
expect(
  'pace: the game plays the same measured',
  paced.games[0]?.checksums,
  unpaced.games[0]?.checksums
);
paced.games.forEach(({ run: report }) => {
  const { advances = [], samples = [] } = report?.pace ?? {};

  expect(
    'pace: a sample of each player at each turn asked for',
    samples.map(({ turn, players }) => [turn, players.length]),
    [
      [1, 4],
      [20, 4],
      [40, 4],
    ]
  );
  expect(
    'pace: every advance a player knows was seen gained, by a route it can name',
    advances.map(({ known, list }) => [
      list.length === known,
      list.some(({ route }) => route === 'other'),
    ]),
    advances.map(() => [true, false])
  );
  expect(
    'pace: some were gained',
    advances.some(({ known }) => known > 0),
    true
  );
});
expect(
  'pace: a line for each sample and one for the end',
  fs.existsSync(paceFile)
    ? fs.readFileSync(paceFile, 'utf8').trim().split('\n').length
    : 0,
  4
);

// Saving a game doesn't change it, and it plays on from there the same each time.
const saves = path.join(directory, 'saves'),
  playedOn = [...civ2, ...measured, '--from-saves', '--saves', saves];

const savedGame = run('saved', [
    ...civ2,
    ...measured,
    '--save-at',
    '30',
    '--saves',
    saves,
  ]),
  resumed = ['resumed', 'resumedAgain'].map((name) => run(name, playedOn));

expect(
  'saves: exit codes',
  [savedGame, ...resumed].map(({ code }) => code),
  [0, 0, 0]
);
expect(
  'saves: the game plays the same saved',
  savedGame.games[0]?.checksums,
  unpaced.games[0]?.checksums
);
expect(
  'saves: it plays on from turn 30',
  resumed.map(({ games }) => games[0]?.run?.turnsPlayed),
  [10, 10]
);
expect(
  'saves: it plays on the same each time',
  resumed[1].games[0]?.checksums,
  resumed[0].games[0]?.checksums
);

// A person kept level with the computer players, and research priced as if one were.
const levelled = ['--person-level', '--research-reference'].map((option) =>
    run(option.slice(2), [
      ...civ2,
      ...['--seeds', '1', '--turns', '45', '--people', '1', option, 'leader'],
      ...['--pace', path.join(directory, `${option.slice(2)}.jsonl`)],
      ...['--pace-every', '10'],
    ])
  ),
  // At turn 40: whether the person, the first seat, knows as many as every other.
  isLevel = ({ games }) => {
    const [person, ...others] = (
      games[0]?.run?.pace?.samples.find(({ turn }) => turn === 40)?.players ??
      []
    ).map(({ advances }) => advances);

    return others.length > 0 && person >= Math.max(...others);
  };

expect(
  'person level: exit codes',
  levelled.map(({ code }) => code),
  [0, 0]
);
expect(
  'person level: given advances to keep up, or not',
  levelled.map(isLevel),
  [true, false]
);

// A late game brought forward, with a seat the rules take for a person, and too few advances for what was asked.
const staged = run('staged', [
  ...civ2,
  '--seeds',
  '1',
  '--turns',
  '12',
  '--grant-advances-at',
  '10',
  '--people',
  '1',
  '--pace',
  path.join(directory, 'staged.jsonl'),
  '--pace-every',
  '5',
  '--min-advances',
  '500',
  '--min-bulbs',
  '5000',
]);

expect('staged: too few advances or bulbs fails the soak', staged.code, 1);
expect(
  'staged: it says which are too few',
  ['advances a player', 'bulbs a turn a player'].map((what) =>
    new RegExp(`research is too slow: [\\d.]+ ${what}, expected`).test(
      staged.output
    )
  ),
  [true, true]
);
staged.games.forEach(({ run: report, problems }) => {
  const samples = report?.pace?.samples ?? [],
    known = (turn) =>
      samples
        .find((sample) => sample.turn === turn)
        ?.players.map(({ advances }) => advances) ?? [];

  expect('staged: the game itself is clean', problems.length, 0);
  expect(
    'staged: the first seat is a person to the rules',
    samples[0]?.players.map(({ computer }) => computer),
    [false, true, true, true]
  );
  expect(
    'staged: nobody knows much before it, and everybody everything after',
    [
      known(5).every((count) => count < 10),
      known(12).every((count) => count > 80),
    ],
    [true, true]
  );
  expect(
    'staged: one Apollo Program',
    report?.pace?.milestones.filter(({ what }) => what === 'ApolloProgram')
      .length,
    1
  );
});

expect(
  'add-ons: none ticked',
  run('noAddOns', [
    '--set',
    'civ2-enhanced',
    '--add-ons',
    'none',
    '--clients',
    'end-turn',
    '--grid',
    'staggered-iso',
    '--games',
    '1',
    '--turns',
    '5',
  ]).games.map(({ run: report }) => [report?.addOns, report?.also]),
  [[[], []]]
);

// With nobody to keep playing, a game that has ended carries on, and the run stops at the next turn.
const ended = run('ended', [
  '--set',
  'civ1',
  '--clients',
  'end-turn',
  '--games',
  '1',
  '--until-game-over',
]);

expect('ended: exit code', ended.code, 0);
ended.games.forEach(({ run: report, problems }) => {
  expect('ended: problems', problems.length, 0);
  expect('ended: end reason', report?.endReason, 'game-over');
  // Nobody builds anything, so only the date can end it.
  expect('ended: ending', report?.ending?.reason, 'date');
  expect('ended: route', report?.ending?.route, 'retirement');
  expect(
    'ended: the run stops the turn after the ending',
    report?.turn,
    (report?.ending?.turn ?? NaN) + 1
  );
  expect(
    'ended: the ending has a year',
    typeof report?.ending?.year === 'number' && report.ending.year > 1900,
    true
  );
});

const forbidden = run('forbidden', [
  '--set',
  'civ1',
  '--clients',
  'end-turn',
  '--games',
  '1',
  '--turns',
  '5',
  '--forbid-prefix',
  'civ1-',
]);

expect('forbidden: exit code', forbidden.code, 1);
forbidden.games.forEach(({ run: report, problems }) => {
  expect('forbidden: end reason', report?.endReason, 'isolation');
  expect(
    'forbidden: civ1- rule ids found',
    (report?.isolation.forbidden ?? []).length > 0 &&
      report.isolation.forbidden.every((id) => id.startsWith('civ1-')),
    true
  );
  expect('forbidden: problems', problems.length, 1);
});

// A scale proved (#2361): each seed twice, the first player at each end, and that player's counters set side by side.
const {
  chanceOf,
  compareScales,
  pairedT,
  parseArguments,
} = require('./soak.js');

expect(
  'paired t: no games, one, the same move every time up and down, none, and a spread each way',
  [
    [],
    [2],
    [1, 1, 1],
    [-1, -1, -1],
    [0, 0],
    [1, 2, 3, 4],
    [-1, -2, -3, -4],
  ].map((moves) => {
    const { n, mean, t } = pairedT(moves);

    return [
      n,
      mean,
      t === null || Number.isFinite(t) ? t && +t.toFixed(3) : String(t),
    ];
  }),
  [
    [0, null, null],
    [1, 2, null],
    [3, 1, 'Infinity'],
    [3, -1, '-Infinity'],
    [2, 0, 0],
    [4, 2.5, 3.873],
    [4, -2.5, -3.873],
  ]
);
expect(
  "chance: Student's t at its known marks, either way, and at the ends",
  [
    [12.706, 1],
    [2.228, 10],
    [-2.228, 10],
    [3.169, 10],
    [2.069, 23],
    [0, 5],
    [Infinity, 5],
    [null, 5],
  ].map(([t, freedom]) => {
    const chance = chanceOf(t, freedom);

    return chance === null ? null : +chance.toFixed(3);
  }),
  [0.05, 0.05, 0.05, 0.01, 0.05, 1, 0, null]
);

// Reports made by hand, so the answer is known: the subject, `b`, goes from `low` wars to `high`, and the player
//  beside it the other way.
const handMade = (low, high) => {
    const end = (wars, other) => ({
      personality: { id: 'b' },
      counters: {
        players: [
          { id: 'a', treaties: { war: other } },
          { id: 'b', treaties: { war: wars } },
        ],
      },
    });

    return { low: end(low, high + 10), high: end(high, low + 10) };
  },
  warsOf = (pairs) => {
    const [scale] = compareScales(pairs),
      { low, high, n, mean, t, p } = scale.measures.find(
        ({ name }) => name === 'wars'
      );

    return [
      scale.seeds,
      low,
      high,
      n,
      mean,
      t === null ? null : +t.toFixed(3),
      p === null ? null : +p.toFixed(3),
      scale.moved,
      scale.clear,
    ];
  },
  sixSeeds = [
    [1, 4],
    [2, 4],
    [1, 5],
    [0, 3],
    [2, 5],
    [1, 3],
  ].map(([low, high], index) => ({
    scale: 'A',
    seed: index + 1,
    ...handMade(low, high),
  }));

expect(
  "compared by hand: the subject's own counters, up from -1 to 1, past both marks",
  warsOf(sixSeeds),
  [[1, 2, 3, 4, 5, 6], 7 / 6, 4, 6, 17 / 6, 9.22, 0, true, true]
);
expect(
  'compared by hand: the ends swapped is the same move down',
  warsOf(
    sixSeeds.map(({ low, high, ...pair }) => ({
      ...pair,
      low: high,
      high: low,
    }))
  ).slice(1, 6),
  [4, 7 / 6, 6, -17 / 6, -9.22]
);
expect(
  'compared by hand: a seed missing an end is left out, and five seeds are too few to say',
  warsOf(
    sixSeeds.map((pair, index) =>
      index === 5 ? { ...pair, high: null } : pair
    )
  ).filter((value, index) => [0, 3, 7, 8].includes(index)),
  [[1, 2, 3, 4, 5], 5, null, null]
);
expect(
  'compared by hand: two seeds moving alike are not marked',
  warsOf(
    sixSeeds.slice(1, 3).map((pair) => ({ ...pair, ...handMade(1, 2) }))
  ).slice(5),
  [null, 0, null, null]
);

expect(
  'arguments: a scale twice, none, a subject without a scale, and one the game lacks',
  [
    ['--scale', 'A,A'],
    ['--scale', ','],
    ['--subject', '2'],
    ['--scale', 'A', '--subject', '5'],
    ['--scale', 'A', '--players', '6', '--subject', '7'],
    ['--scale', 'A', '--players', '6', '--subject', '6'],
  ].map((args) => {
    try {
      return parseArguments(args).subject;
    } catch (error) {
      return error.message.split('\n')[0];
    }
  }),
  [
    '--scale lists a scale more than once: A,A',
    '--scale names no scale',
    '--subject says which player --scale places: it needs --scale',
    '--subject 5: the game has players 1 to 4',
    '--subject 7: the game has players 1 to 6',
    6,
  ]
);

const scaled = run('scaled', [
    '--set',
    'civ1',
    '--seeds',
    '1,2',
    '--turns',
    '30',
    '--scale',
    'MilitarismScale',
    '--subject',
    '2',
  ]),
  ends = scaled.games.map(({ seed, scale, place, run: report }) => [
    seed,
    scale,
    place,
    // Read back from the game, not from what was asked: where the player stands, and its turn among the players.
    report?.personality?.stands,
    report?.personality?.order,
    // The player given the place is among those counted.
    (report?.counters?.players ?? []).some(
      ({ id }) => id === report?.personality?.id
    ),
  ]),
  leaderOf = (seed, place) => {
    const report = scaled.games.find(
      (game) => game.seed === seed && game.place === place
    )?.run;

    return (
      report?.counters?.players.find(({ id }) => id === report.personality?.id)
        ?.leader ?? `none at ${place}`
    );
  };

expect('scaled: exit code', scaled.code, 0);
expect(
  'scaled: each seed played with the second player standing at each end',
  ends.sort(),
  [1, 2]
    .flatMap((seed) =>
      [-1, 1].map((place) => [
        seed,
        'MilitarismScale',
        place,
        { MilitarismScale: place },
        2,
        true,
      ])
    )
    .sort()
);
expect(
  'scaled: the same leader at both ends of a seed',
  [1, 2].map((seed) => leaderOf(seed, -1) === leaderOf(seed, 1)),
  [true, true]
);

// What the soak itself paired and compared, against the same done here from its games.
const [compared] = compareScales(
  [1, 2].map((seed) => ({
    scale: 'MilitarismScale',
    seed,
    low: scaled.games.find((game) => game.seed === seed && game.place === -1)
      ?.run,
    high: scaled.games.find((game) => game.seed === seed && game.place === 1)
      ?.run,
  }))
);

expect(
  'scaled: both seeds compared, on every measure a game counts, with too few to say',
  [
    compared?.seeds,
    compared?.measures.every(({ n }) => n === 2),
    compared?.moved,
  ],
  [[1, 2], true, null]
);
expect(
  "scaled: the soak's own comparison is that one",
  scaled.scales,
  JSON.parse(
    JSON.stringify([compared], (key, value) =>
      value === Infinity
        ? 'Infinity'
        : value === -Infinity
        ? '-Infinity'
        : value
    )
  )
);

const refused = run('refused', [
  '--set',
  'civ1',
  '--seeds',
  '1',
  '--turns',
  '5',
  '--scale',
  'NerveScale',
]);

expect('a scale nobody stands on: exit code', refused.code, 1);
expect(
  'a scale nobody stands on: the game says so, and nothing is compared',
  [
    refused.games.every(({ stderr, problems }) =>
      /There is no 'NerveScale' for a seat to stand on/.test(
        `${stderr ?? ''}${JSON.stringify(problems)}`
      )
    ) || /There is no 'NerveScale'/.test(refused.output),
    /NerveScale: no seed was played cleanly at both ends/.test(refused.output),
    refused.scales?.[0]?.seeds,
  ],
  [true, true, []]
);

fs.rmSync(directory, { recursive: true, force: true });

if (failures.length > 0) {
  console.log(`FAIL soak self-test\n${failures.join('\n')}`);
  process.exit(1);
}

console.log(
  'PASS soak self-test (fixed turns, until game over, isolation, counts, pace, scales)'
);
