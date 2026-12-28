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

    return { code, games: [] };
  }

  return { code, games: JSON.parse(fs.readFileSync(json, 'utf8')).games };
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
const { compareScales, pairedT } = require('./soak.js');

expect(
  'paired t: no games, one, the same move every time, none, and a spread',
  [[], [2], [1, 1, 1], [0, 0], [1, 2, 3, 4]].map((moves) => {
    const { n, mean, t } = pairedT(moves);

    return [
      n,
      mean,
      t === null || Number.isFinite(t) ? t && +t.toFixed(3) : 'all',
    ];
  }),
  [
    [0, null, null],
    [1, 2, null],
    [3, 1, 'all'],
    [2, 0, 0],
    [4, 2.5, 3.873],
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
    report?.personality?.player,
    report?.personality?.places,
    // The player given the place is among those counted.
    (report?.counters?.players ?? []).some(
      ({ id }) => id === report?.personality?.id
    ),
  ]);

expect('scaled: exit code', scaled.code, 0);
expect(
  'scaled: each seed played with the second player at each end',
  ends.sort(),
  [1, 2]
    .flatMap((seed) =>
      [-1, 1].map((place) => [
        seed,
        'MilitarismScale',
        place,
        2,
        { MilitarismScale: place },
        true,
      ])
    )
    .sort()
);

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
  'scaled: both seeds compared, on every measure a game counts',
  [compared?.seeds, compared?.measures.every(({ n }) => n === 2)],
  [[1, 2], true]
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

fs.rmSync(directory, { recursive: true, force: true });

if (failures.length > 0) {
  console.log(`FAIL soak self-test\n${failures.join('\n')}`);
  process.exit(1);
}

console.log(
  'PASS soak self-test (fixed turns, until game over, isolation, counts, scales)'
);
