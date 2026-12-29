// The pace of research in a soak (`tools/soak.js --pace`), as text: what the players of all the games had at each
//  sample, how each game's advances were gained and when it came to the space race (civ-clone/web-renderer#1133).
//  `tests/engine/lib/pace.ts` measures it.

const mean = (values) =>
  values.length === 0
    ? 0
    : values.reduce((sum, value) => sum + value, 0) / values.length;

const COLUMNS = [
  ['turn', (turn) => turn],
  ['players', (turn, players) => players.length],
  ['advances', (turn, players) => mean(players.map((p) => p.advances))],
  ['most', (turn, players) => Math.max(...players.map((p) => p.advances))],
  ['cities', (turn, players) => mean(players.map((p) => p.cities))],
  ['citizens', (turn, players) => mean(players.map((p) => p.citizens))],
  ['trade', (turn, players) => mean(players.map((p) => perTurn(p, 'Trade')))],
  ['bulbs', (turn, players) => mean(players.map(bulbsOf))],
  ['science %', (turn, players) => mean(players.map((p) => p.rates.Research))],
  [
    'settlers',
    (turn, players) => mean(players.map(having('units', 'Settlers'))),
  ],
  [
    'libraries',
    (turn, players) => mean(players.map(having('improvements', 'Library'))),
  ],
  [
    'universities',
    (turn, players) => mean(players.map(having('improvements', 'University'))),
  ],
];

const perTurn = ({ period }, name) =>
    (period.yields[name] ?? 0) / (period.turns || 1),
  bulbsOf = ({ period }) =>
    (period.bulbs.city + period.bulbs.other) / (period.turns || 1),
  having = (kind, name) => (player) => player[kind][name] ?? 0;

const cell = (value) =>
  Number.isInteger(value) ? String(value) : (value ?? 0).toFixed(1);

/** The players still in the game at each sampled turn, over all the games: `[turn, players]`, in order. */
const samplesByTurn = (paces) => {
  const byTurn = new Map();

  paces.forEach(({ samples }) =>
    samples.forEach(({ turn, players }) =>
      byTurn.set(turn, [
        ...(byTurn.get(turn) ?? []),
        // One with no cities is waiting to found its first, or gone.
        ...players.filter(({ cities }) => cities > 0),
      ])
    )
  );

  return [...byTurn]
    .filter(([, players]) => players.length > 0)
    .sort(([a], [b]) => a - b);
};

/** The players at the last sample every game reached. */
const playersAtEnd = (paces) => {
  const last = Math.min(...paces.map(({ end }) => end)),
    [, players = []] =
      samplesByTurn(paces)
        .filter(([turn]) => turn <= last)
        .pop() ?? [];

  return players;
};

/** The mean advances known by a player at the last turn every game reached, or 0. */
const advancesAtEnd = (paces) =>
  mean(playersAtEnd(paces).map(({ advances }) => advances));

/** The mean bulbs a player made a turn, since the sample before the last turn every game reached, or 0. */
const bulbsAtEnd = (paces) => mean(playersAtEnd(paces).map(bulbsOf));

/** When each thing first happened in a game, or `null`: the advance, the Wonder, the parts, the launch, the landing. */
const milestonesOf = ({ advances, milestones }) => {
  const first = (turns) => (turns.length > 0 ? Math.min(...turns) : null),
    when = (what) =>
      first(
        milestones.filter((one) => one.what === what).map((one) => one.turn)
      );

  return {
    'Space Flight': first(
      advances.flatMap(({ list }) =>
        list
          .filter(({ advance }) => advance === 'SpaceFlight')
          .map(({ turn }) => turn)
      )
    ),
    Apollo: when('ApolloProgram'),
    'first part': when('part'),
    launch: when('launched'),
    arrival: when('landed'),
  };
};

/** How many advances were gained by each route, over a game's players. */
const routesOf = ({ advances }) =>
  advances
    .flatMap(({ list }) => list)
    .reduce(
      (counts, { route }) => ({ ...counts, [route]: (counts[route] ?? 0) + 1 }),
      {}
    );

/** The table and each game's lines. `games` are `{ seed, pace }`. */
const describePace = (games) => {
  const rows = [
      COLUMNS.map(([name]) => name),
      ...samplesByTurn(games.map(({ pace }) => pace)).map(([turn, players]) =>
        COLUMNS.map(([, read]) => cell(read(turn, players)))
      ),
    ],
    widths = COLUMNS.map((_, column) =>
      Math.max(...rows.map((row) => row[column].length))
    ),
    list = (counts) =>
      Object.entries(counts)
        .map(([name, value]) => `${name} ${value ?? 'never'}`)
        .join(', ');

  return [
    'pace of research, a player’s mean (yields a turn since the last sample):',
    ...rows.map((row) =>
      row.map((text, column) => text.padStart(widths[column])).join('  ')
    ),
    ...games.map(
      ({ seed, pace }) =>
        `seed ${seed}: ${list(milestonesOf(pace))}\n  advances by route: ${
          list(routesOf(pace)) || 'none'
        }`
    ),
  ].join('\n');
};

module.exports = {
  advancesAtEnd,
  bulbsAtEnd,
  describePace,
  milestonesOf,
  routesOf,
};
