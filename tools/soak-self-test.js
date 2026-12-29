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

    return { code, output, games: [] };
  }

  return {
    code,
    output,
    games: JSON.parse(fs.readFileSync(json, 'utf8')).games,
  };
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

fs.mkdirSync(saves);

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

fs.rmSync(directory, { recursive: true, force: true });

if (failures.length > 0) {
  console.log(`FAIL soak self-test\n${failures.join('\n')}`);
  process.exit(1);
}

console.log(
  'PASS soak self-test (fixed turns, until game over, isolation, counts, pace)'
);
