// What the worker sends during a game (#2176), with no page: `GameFeed` registers every receiver before `start` returns
//  and returns what stops each; tells the game's parts and the page of each in order; looks up the unit an answered
//  order was for; keeps a line of text from the turn's button; updates for a halted unit only in the player's turn; and,
//  as a turn starts, saves and opens the map as the first turn, the options, a loaded game and a watched one say.

import GameFeed, { GameFeedPorts } from '@civ-clone/ui-client/game/GameFeed';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL game-feed: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const setup = ({
  autosave = 'off',
  loaded = false,
  observing = false,
}: { autosave?: string; loaded?: boolean; observing?: boolean } = {}) => {
  const log: string[] = [],
    receivers = new Map<string, (value: any) => void>(),
    world = { autosave, turn: 1, waiting: false },
    // Notes a call by its name, and what `describe` makes of its arguments.
    note =
      (name: string, describe: (...args: any[]) => unknown = () => '') =>
      (...args: any[]): void => {
        const detail = describe(...args);

        log.push(detail === '' ? name : `${name}:${detail}`);
      },
    player = {
      actions: [],
      cities: [{ tile: { id: 'city-tile' } }],
      units: [{ id: 'unit-1', tile: { id: 'unit-tile' } }],
    },
    ports = {
      transport: {
        receive: (channel: string, handler: (value: any) => void) => {
          receivers.set(channel, handler);

          return (): void => {
            receivers.delete(channel);
            log.push(`stop:${channel}`);
          };
        },
      },
      state: {
        applyPatches: note('state.patches', (patches) => patches.length),
        data: () => ({ player }),
        replace: note('state.replace', (raw) => raw.name),
        update: note('state.update'),
        waiting: () => world.waiting,
      },
      endTurn: {
        answered: note('endTurn.answered', ({ name }) => name),
        turnStarted: note('endTurn.turnStarted'),
      },
      waiting: {
        turnEnded: note('waiting.turnEnded'),
        turnStarted: note('waiting.turnStarted'),
      },
      units: {
        actionHandled: note('units.actionHandled', ({ name }) => name),
        dataReceived: note('units.dataReceived'),
        turnStarted: note('units.turnStarted'),
      },
      haltedUnits: { add: note('halted', ({ unit }) => unit) },
      render: { now: note('render.now'), schedule: note('render.schedule') },
      page: {
        dataReplaced: note('page.dataReplaced'),
        unitActionAnswered: note(
          'page.unitActionAnswered',
          ({ unitAction }, unit) => `${unitAction},${unit?.id ?? null}`
        ),
        forgetUnitActions: note('page.forgetUnitActions'),
        waitingFor: note('page.waitingFor', ({ key }) => key),
        turnStarted: note('page.turnStarted'),
        autosave: note('page.autosave', (kind) => kind),
        openMapAt: note('page.openMapAt', ({ id }) => id),
        notification: note('page.notification', ({ key }) => key),
        battle: note('page.battle', ({ sound }) => sound),
        mapEvent: note('page.mapEvent', ({ type }) => type),
      },
      turn: () => world.turn,
      autosaveChoice: () => world.autosave,
      loaded,
      observing,
    } as unknown as GameFeedPorts,
    stops = new GameFeed(ports).start();

  return {
    receivers,
    stops,
    world,
    // What `channel`'s message has been told to, in order.
    send: (channel: string, value: unknown = null): string[] => {
      receivers.get(channel)!(value);

      return log.splice(0);
    },
    told: (): string[] => log.splice(0),
  };
};

const channels = [
  'gameData',
  'actionHandled',
  'notification',
  'turnEnded',
  'turnStarted',
  'gameDataPatch',
  'gameNotification',
  'battle',
  'mapEvent',
  'unitHalted',
];

// Listening, and stopping.
{
  const { receivers, stops, told } = setup();

  expect(
    'every receiver is registered before start returns, in order',
    [...receivers.keys()],
    channels
  );
  expect('and nothing is told yet', told(), []);

  stops.forEach((stop) => stop());
  expect(
    'what start returns stops each, in the same order',
    [told(), receivers.size],
    [channels.map((channel) => `stop:${channel}`), 0]
  );
}

// The game's data.
{
  const { send } = setup();

  expect(
    'data replacing the last reaches the units, the state and the page before it is drawn',
    send('gameData', { name: 'raw' }),
    [
      'units.dataReceived',
      'state.replace:raw',
      'page.dataReplaced',
      'render.schedule',
    ]
  );
  expect(
    'patches reach the units, then the state',
    send('gameDataPatch', [{}, {}]),
    ['units.dataReceived', 'state.patches:2']
  );
}

// An answered action.
{
  const { send } = setup();

  expect(
    'an answer reaches the end of the turn, then the units',
    send('actionHandled', { name: 'EndTurn' }),
    ['endTurn.answered:EndTurn', 'units.actionHandled:EndTurn']
  );

  expect(
    'an answer naming a unit but no order of it, or an order but no unit, goes no further',
    [
      ...send('actionHandled', { name: 'A', id: 'unit-1' }),
      ...send('actionHandled', { name: 'B', unitAction: 'Fortify' }),
    ],
    [
      'endTurn.answered:A',
      'units.actionHandled:A',
      'endTurn.answered:B',
      'units.actionHandled:B',
    ]
  );

  const order = (id: string): string[] =>
    send('actionHandled', { name: 'ActiveUnit', id, unitAction: 'Fortify' });

  expect(
    "a unit's order is then told to the page, with the unit as it is now",
    order('unit-1'),
    [
      'endTurn.answered:ActiveUnit',
      'units.actionHandled:ActiveUnit',
      'page.unitActionAnswered:Fortify,unit-1',
    ]
  );
  expect('or with none, where the unit has gone', order('unit-2').slice(2), [
    'page.unitActionAnswered:Fortify,null',
  ]);
}

// What's passed on as it comes.
{
  const { send } = setup();

  expect(
    'a notice of whose turn it is reaches the page',
    send('notification', { key: 'Turn.of' }),
    ['page.waitingFor:Turn.of']
  );
  expect('a line of text does not', send('notification', 'Turn 2'), []);
  expect(
    'a notice, a battle and a map event each reach the page',
    [
      ...send('gameNotification', { key: 'City.built' }),
      ...send('battle', { sound: 'swords' }),
      ...send('mapEvent', { type: 'moved' }),
    ],
    [
      'page.notification:City.built',
      'page.battle:swords',
      'page.mapEvent:moved',
    ]
  );
}

// A unit halted beside its destination.
{
  const { send, world } = setup();

  expect(
    "a halted unit is kept, and the game updated, in the player's turn",
    send('unitHalted', { unit: 'unit-1' }),
    ['halted:unit-1', 'state.update']
  );

  world.waiting = true;
  expect(
    'while waiting it is only kept, for the next turn',
    send('unitHalted', { unit: 'unit-1' }),
    ['halted:unit-1']
  );
}

// The turn changing hands.
const started = [
  'page.forgetUnitActions',
  'endTurn.turnStarted',
  'units.turnStarted',
  'waiting.turnStarted',
  'page.turnStarted',
  'state.update',
];

{
  const { send } = setup({ autosave: '5' });

  send('turnStarted');
  expect(
    'a turn ending has no more answers to its orders, then waits',
    send('turnEnded'),
    ['page.forgetUnitActions', 'waiting.turnEnded']
  );
}

{
  const { send } = setup({ autosave: '5' });

  expect(
    "a new game's first turn is told to each part, updated, saved and opened on its city, as a new game that starts with one is (#2353), then drawn at once",
    send('turnStarted'),
    [
      ...started,
      'page.autosave:start',
      'page.openMapAt:city-tile',
      'render.now',
    ]
  );
}

{
  const { send, world } = setup({ autosave: '5' });

  send('turnStarted');
  world.turn = 4;
  expect(
    'a later turn is neither saved nor the map moved',
    send('turnStarted'),
    [...started, 'render.now']
  );

  world.turn = 5;
  expect(
    'but is saved every so many turns, as the option says',
    send('turnStarted'),
    [...started, 'page.autosave:autosave', 'render.now']
  );

  world.turn = 10;
  world.autosave = 'off';
  expect(
    'and as the option says now, where it has changed',
    send('turnStarted'),
    [...started, 'render.now']
  );
}

expect(
  'with autosave off, the first turn is not saved',
  setup().send('turnStarted'),
  [...started, 'page.openMapAt:city-tile', 'render.now']
);
expect(
  'nor is a loaded game, which opens on its first city too',
  setup({ autosave: '5', loaded: true }).send('turnStarted'),
  [...started, 'page.openMapAt:city-tile', 'render.now']
);

{
  const { send } = setup({ loaded: true });

  expect(
    "a game loaded on another player's turn opens on the first city while it waits (#2266)",
    send('turnEnded'),
    ['page.forgetUnitActions', 'waiting.turnEnded', 'page.openMapAt:city-tile']
  );
  expect(
    'and is left where the player has moved it since, as its first turn starts',
    send('turnStarted'),
    [...started, 'render.now']
  );
}

{
  const { send, world } = setup({ autosave: '5', observing: true });

  expect('a game being watched is not moved as it waits', send('turnEnded'), [
    'page.forgetUnitActions',
    'waiting.turnEnded',
  ]);
  expect(
    'a game being watched is not saved, and its map stays where it is',
    send('turnStarted'),
    [...started, 'render.now']
  );

  world.turn = 5;
  expect('on any turn', send('turnStarted'), [...started, 'render.now']);
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL game-feed (${failures.length} of ${checks} checks)\n${failures
      .map((failure) => `  - ${failure}`)
      .join('\n')}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS game-feed (${checks} checks)\n`);
}
