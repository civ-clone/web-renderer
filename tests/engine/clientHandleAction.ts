// Acting on what the UI sends (#449), checked with plain data: `findPlayerAction` finds the player's action by name and
//  value id, the handler table has one entry for each action the client acts on, the shared ones then Civ1's (#865),
//  End Turn, Reassign Workers and the actions the client can't act on answer as they did, and a unit's action waits
//  for the talks under way, then offers talks with the players met on the way, inside the hold on flushes, in
//  the same number of microtasks as before the move (#503): counted through `handleAction` and through the client.

import Notification from '@civ-clone/ui-protocol/Notification';
import { ActiveUnit, InactiveUnit } from '@civ-clone/civ1-unit/PlayerActions';
import { Activate } from '@civ-clone/civ1-unit/Actions';
import {
  ChangeProduction,
  CityBuild,
} from '@civ-clone/core-city-build/PlayerActions';
import ChooseGovernment from '@civ-clone/base-player-action-choose-government/ChooseGovernment';
import CompleteProduction from '@civ-clone/base-treasury/PlayerActions/CompleteProduction';
import { Revolution } from '@civ-clone/library-government/PlayerActions';
import SellImprovement from '@civ-clone/base-treasury/PlayerActions/SellImprovement';
import {
  actionHandlers,
  findPlayerAction,
  handleAction,
} from '@civ-clone/ui-worker-client/Client/handleAction';
import {
  handleActiveUnit,
  handleInactiveUnit,
} from '@civ-clone/ui-worker-client/Client/actions/unit';
import {
  handleAdjustTradeRates,
  handleChooseResearch,
  handleLaunchSpaceship,
} from '@civ-clone/ui-worker-client/Client/actions/player';
import {
  handleChooseGovernment,
  handleRevolution,
} from '@civ-clone/ui-rules-civ1/actions/government';
// Civ1's worker rules, which hand the client its own actions (#865).
import '@civ-clone/ui-rules-civ1';
import {
  handleChangeSpecialist,
  handleChangeWorkedTile,
  handleCityBuild,
  handleCompleteProduction,
  handleSellImprovement,
} from '@civ-clone/ui-worker-client/Client/actions/city';
import { ActionContext } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import AnswerOffer from '@civ-clone/ui-worker-client/lib/AnswerOffer';
import { handleAnswerOffer } from '@civ-clone/ui-worker-client/Client/actions/offers';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import { AdjustTradeRates } from '@civ-clone/civ1-trade-rate/PlayerActions';
import ChangeSpecialist from '@civ-clone/core-city/PlayerActions/ChangeSpecialist';
import ChangeWorkedTile from '@civ-clone/core-city/PlayerActions/ChangeWorkedTile';
import ChooseResearch from '@civ-clone/civ1-science/PlayerActions/ChooseResearch';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import { EndTurn } from '@civ-clone/civ1-player/PlayerActions';
import { LaunchSpaceship } from '@civ-clone/civ1-spaceship/PlayerActions';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import type Unit from '@civ-clone/core-unit/Unit';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import Talks from '@civ-clone/ui-worker-client/Client/Talks';
import { stubView } from './lib/view';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';

const failures: string[] = [];
let checks = 0,
  finished = false;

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

const same = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (actual !== expected) {
    failures.push(`${description}: not the same object`);
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL clientHandleAction: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

// What the console was told, for the paths that only log.
const logged: string[] = [];
const log = console.log;

console.log = (...args: any[]): void => {
  logged.push(args.map((arg) => JSON.stringify(arg) ?? 'undefined').join(' '));
};

const player: any = { actions: (): PlayerAction[] => [] },
  valued = (id: string) => ({ id: () => id } as unknown as Unit);

// findPlayerAction
const first = new InactiveUnit(player, valued('unit-1')),
  second = new InactiveUnit(player, valued('unit-2')),
  active = new ActiveUnit(player, valued('unit-1')),
  endTurn = new EndTurn(player, null),
  duplicate = new InactiveUnit(player, valued('unit-1')),
  actions: PlayerAction[] = [first, second, active, endTurn, duplicate];

same(
  'found by name and value id',
  findPlayerAction(actions, { name: 'InactiveUnit', id: 'unit-2' }),
  second
);
same(
  'the same value under another name is that action',
  findPlayerAction(actions, { name: 'ActiveUnit', id: 'unit-1' }),
  active
);
same(
  'of two that match, the first',
  findPlayerAction(actions, { name: 'InactiveUnit', id: 'unit-1' }),
  first
);
same(
  'an action with no value is found with no id',
  findPlayerAction(actions, { name: 'EndTurn' }),
  endTurn
);
expect(
  'an action with no value is not found with an id',
  findPlayerAction(actions, { name: 'EndTurn', id: 'unit-1' }) ?? null,
  null
);
expect(
  'an action with a value is not found with no id',
  findPlayerAction(actions, { name: 'InactiveUnit' }) ?? null,
  null
);
expect('no name finds nothing', findPlayerAction(actions, {}) ?? null, null);
expect(
  'a name the player has no action of finds nothing',
  findPlayerAction(actions, { name: 'Revolution', id: 'unit-1' }) ?? null,
  null
);
expect(
  'an id none of that name has finds nothing',
  findPlayerAction(actions, { name: 'InactiveUnit', id: 'unit-3' }) ?? null,
  null
);
expect(
  'no actions, nothing found',
  findPlayerAction([], { name: 'InactiveUnit', id: 'unit-1' }) ?? null,
  null
);

// The table: each action the client acts on, once, with its handler: the ones every rule set shares in the order the
//  client's `if` chain tested them, then Civ1's own, which its worker rules hand in (#865).
const expectedTable: [Function, Function][] = [
  [ActiveUnit, handleActiveUnit],
  [InactiveUnit, handleInactiveUnit],
  [CityBuild, handleCityBuild],
  [ChangeProduction, handleCityBuild],
  [ChooseResearch, handleChooseResearch],
  [AdjustTradeRates, handleAdjustTradeRates],
  [ChangeWorkedTile, handleChangeWorkedTile],
  [ChangeSpecialist, handleChangeSpecialist],
  [LaunchSpaceship, handleLaunchSpaceship],
  [AnswerOffer, handleAnswerOffer],
  [CompleteProduction, handleCompleteProduction],
  [SellImprovement, handleSellImprovement],
  [Revolution, handleRevolution],
  [ChooseGovernment, handleChooseGovernment],
];

const table = actionHandlers();

expect(
  'the table lists the shared actions, then the rule set’s own',
  table.map(([ActionType]) => ActionType.name),
  expectedTable.map(([ActionType]) => ActionType.name)
);
expectedTable.forEach(([ActionType, handler], index) => {
  same(
    `entry ${index} is ${ActionType.name} itself`,
    table[index]?.[0],
    ActionType
  );
  same(
    `${ActionType.name} is acted on by ${handler.name}`,
    table[index]?.[1],
    handler
  );
  expect(
    `${ActionType.name} has one entry`,
    table.filter(([Type]) => Type === ActionType).length,
    1
  );
});
// No action in the table is an instance of another's class, so which comes first can't change which handler acts.
expect(
  'no two classes in the table are one a subclass of the other',
  table.flatMap(([A]) =>
    table
      .filter(([B]) => A !== B && A.prototype instanceof B)
      .map(([B]) => `${A.name} < ${B.name}`)
  ),
  []
);

// What a ctx needs for the paths that only look at the player's actions.
const patchesCalls: string[] = [],
  // What the player was told: each notice's key, and what it's of.
  notified: [string, ...unknown[]][] = [],
  plainContext = (overrides: Partial<ActionContext> = {}): ActionContext =>
    ({
      player: () => player,
      view: stubView(() => player, { getByTile: () => null, filter: () => [] }),
      patches: {
        city: () => patchesCalls.push('city'),
        unit: () => patchesCalls.push('unit'),
      },
      actions: new ActionsState(),
      talks: { pending: Promise.resolve(), talkAfterAction: async () => {} },
      cities: { getBy: () => [], getByPlayer: () => [] },
      units: { getBy: () => [] },
      cityImprovements: { getByCity: () => [] },
      playerTreasuries: { getBy: () => [] },
      rules: {},
      notifier: {
        notify: (notice: Notification) =>
          notified.push([
            notice.key(),
            notice.data().unit?._ ?? notice.data().item?._ ?? null,
            // A unit's own name (#2301), where it's sent one.
            ...(notice.data().unit?.name === undefined
              ? []
              : [notice.data().unit.name]),
          ]),
      },
      availableCityBuildItems: { entries: () => [] },
      ...overrides,
    } as any);

class NotActedOn extends PlayerAction {}

const answers = async (): Promise<[string, unknown, string[]][]> => {
  const answer = async (
    description: string,
    actions: PlayerAction[],
    action: any
  ): Promise<[string, unknown, string[]]> => {
    player.actions = () => actions;
    logged.length = 0;

    const value = await handleAction(plainContext(), action);

    return [description, value, logged.splice(0)];
  };

  return [
    await answer('End Turn with only End Turn left', [endTurn], {
      name: 'EndTurn',
    }),
    await answer(
      'End Turn with a unit still to move',
      [endTurn, new ActiveUnit(player, valued('unit-1'))],
      { name: 'EndTurn' }
    ),
    await answer('End Turn with none', [], { name: 'EndTurn' }),
    // Looked for before the player's actions, so not "not specified", and nothing is sent for a city not found.
    await answer('Reassign Workers in no city', [], {
      name: 'ReassignWorkers',
      city: 'city-1',
    }),
    await answer('no name', actions, { id: 'unit-1' }),
    await answer('an action the player has not got', actions, {
      name: 'Revolution',
      id: 'government-1',
    }),
    await answer(
      'an action the client does not act on',
      [new NotActedOn(player, valued('x-1'))],
      { name: 'NotActedOn', id: 'x-1' }
    ),
  ];
};

// The microtask a thing happened on, counted from the call: a microtask that queues itself again ticks the count.
let tick = 0,
  pumping = false;
const events: string[] = [];
const record = (name: string) => events.push(`${name}@${tick}`);
const pump = (): void => {
  if (!pumping) {
    return;
  }

  tick++;

  if (tick > 100) {
    pumping = false;

    return;
  }

  queueMicrotask(pump);
};

const sent: string[] = [];
const transport: any = {
  receive: () => () => false,
  receiveOnce: () => () => false,
  send: (channel: string) => sent.push(channel),
};

// The hold the action listener puts on flushes while the action is handled, as it is: a flush from the talks is held.
const patchesView = stubView(() => player),
  patches = new PlayerPatches(
    transport,
    (() => ({})) as any,
    new ActionsState(),
    () => patchesView
  );

const tile = { id: () => 'tile' },
  playerTile = { id: () => 'player-tile', tile: () => tile },
  unit: any = {
    id: () => 'unit-1',
    actions: () => [
      {
        sourceClass: () => ({ name: 'Move' }),
        perform: () => record('perform'),
      },
      // The order that wakes it (#160): the client performs it rather than calling `activate`.
      Object.assign(Object.create(Activate.prototype), {
        sourceClass: () => Activate,
        perform: () => record('perform(Activate)'),
      }),
    ],
    activate: () => record('activate'),
    tile: () => tile,
    city: () => null,
  },
  talkToPlayersMet = async (): Promise<void> => {
    record('talkToPlayersMet');

    const before = sent.length;

    patches.flush();

    record(sent.length === before ? 'held' : 'not-held');
  };

// As `Talks#talkAfterAction`: the talks with those met, after the talks under way.
const talkAfterAction = async function (this: {
  pending: Promise<void>;
}): Promise<void> {
  await this.pending;
  await talkToPlayersMet();
};

['unit', 'city', 'onTiles'].forEach((name) => {
  (patches as any)[name] = () => record(`patches.${name}`);
});

const untimed = (events: string[]): string[] =>
  events.map((event) => event.replace(/@\d+$/, ''));

const counted = (
  handle: (action: any) => Promise<boolean>,
  action: any
): Promise<string[]> =>
  new Promise((resolve) => {
    events.length = 0;
    tick = 0;
    pumping = true;
    queueMicrotask(pump);

    patches
      .hold(() => {
        const handled = handle(action);

        handled.then((value) => record(`settled(${value})`));

        return handled;
      })
      .then(() => record('released'));

    setTimeout(() => {
      pumping = false;
      resolve(events.splice(0));
    }, 20);
  });

const moved = {
    name: 'ActiveUnit',
    id: 'unit-1',
    unitAction: 'Move',
    target: 'player-tile',
  },
  woken = { name: 'InactiveUnit', id: 'unit-1' };

// Measured on the client before the move (`DataTransferClient#handleAction` at 1c64f77), with Talks and PlayerPatches
//  patched as below: the action is performed at once, the talks under way are waited for, the talks with the players
//  met offered a microtask later with flushes still held, what the action changed queued a microtask after that, and
//  the hold let go two after that.
// What changed is queued a microtask later than at 1c64f77, with the stand-in for `Talks#talkAfterAction` below (#1804),
//  which waits for the talks under way, then offers those with the players met, as the handler itself did then.
const activeUnitTicks = [
    'perform@0',
    'pending@0',
    'talkToPlayersMet@1',
    'held@1',
    'patches.unit@3',
    'patches.city@3',
    'patches.city@3',
    'patches.onTiles@3',
    'settled(false)@4',
    'released@5',
  ],
  inactiveUnitTicks = [
    'perform(Activate)@0',
    'patches.unit@0',
    'settled(false)@1',
    'released@2',
  ];

const run = async (): Promise<void> => {
  (await answers()).forEach(([description, value, logs]) =>
    expect(description, [value, logs], expectedAnswers[description])
  );

  const ctx = plainContext({
    patches,
    talks: {
      get pending() {
        record('pending');

        return Promise.resolve();
      },
      talkAfterAction,
    } as any,
    view: stubView(() => player, {
      getByTile: () => null,
      filter: (filter: (tile: any) => boolean) => [playerTile].filter(filter),
    }),
  });

  player.actions = () => [new ActiveUnit(player, unit)];
  expect(
    "a unit's action, through handleAction",
    await counted((action) => handleAction(ctx, action), moved),
    activeUnitTicks
  );

  player.actions = () => [new InactiveUnit(player, unit)];
  expect(
    'waking a unit, through handleAction',
    await counted((action) => handleAction(ctx, action), woken),
    inactiveUnitTicks
  );

  // Talks still under way: the action waits for them, with flushes held, before it offers its own.
  let finishTalks = (): void => {};
  const talksUnderWay = new Promise<void>((resolve) => {
    finishTalks = resolve;
  });

  player.actions = () => [new ActiveUnit(player, unit)];
  events.length = 0;

  const waiting = patches.hold(() =>
    handleAction(
      { ...ctx, talks: { pending: talksUnderWay, talkAfterAction } as any },
      moved
    )
  );

  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(
    'nothing is offered while talks are under way',
    untimed(events.splice(0)),
    ['perform']
  );

  finishTalks();
  await waiting;
  expect(
    'once they are over, the talks with those met, then what changed',
    untimed(events.splice(0)),
    [
      'talkToPlayersMet',
      'held',
      'patches.unit',
      'patches.city',
      'patches.city',
      'patches.onTiles',
    ]
  );

  // Talks open before the order came (those at the start of the turn, #733): the order is read once they are over,
  //  so nothing is done while they are open.
  let finishOpenTalks = (): void => {};
  const openTalks = new Promise<void>((resolve) => {
    finishOpenTalks = resolve;
  });
  // Under way until they are over: the handler waits for as long as it is told so.
  let openTalksUnderWay = true;

  openTalks.then(() => {
    openTalksUnderWay = false;
  });

  player.actions = () => [new ActiveUnit(player, unit)];
  events.length = 0;

  const held = patches.hold(() =>
    handleAction(
      {
        ...ctx,
        talks: {
          pending: openTalks,
          talkAfterAction,
          get underWay() {
            return openTalksUnderWay;
          },
        } as any,
      },
      moved
    )
  );

  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(
    'an order sent while talks are open does nothing until they are over',
    untimed(events.splice(0)),
    []
  );

  finishOpenTalks();
  await held;
  expect(
    'and is carried out once they are',
    untimed(events.splice(0)).slice(0, 2),
    ['perform', 'talkToPlayersMet']
  );

  // Talks begun by a move (#1804): with the client's own `Talks`, a second order sent while they are open does nothing
  //  until they are over, as one sent while the hand-over's are.
  class HeldTalks extends Talks {
    end = (): void => {};

    async talkToPlayersMet(): Promise<any[]> {
      // As the client's: those met are talked to once.
      this.metOnTheWay.clear();
      record('talks open');

      await new Promise<void>((resolve) => {
        this.end = resolve;
      });

      record('talks over');

      return [];
    }
  }

  const heldTalks = new HeldTalks({} as any),
    meeting: any = {
      ...unit,
      id: () => 'unit-2',
      actions: () => [
        {
          sourceClass: () => ({ name: 'Move' }),
          perform: () => {
            record('perform(meets)');
            heldTalks.metOnTheWay.add(player as any);
          },
        },
      ],
    },
    talksCtx = { ...ctx, talks: heldTalks as any };

  player.actions = () => [
    new ActiveUnit(player, meeting),
    new ActiveUnit(player, unit),
  ];
  events.length = 0;

  const meets = handleAction(talksCtx, { ...moved, id: 'unit-2' });

  await new Promise((resolve) => setTimeout(resolve, 5));

  const second = handleAction(talksCtx, moved);

  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(
    "an order sent while another's move has talks open does nothing until they are over",
    untimed(events.splice(0)).filter((event) => !event.startsWith('patches.')),
    ['perform(meets)', 'talks open']
  );

  heldTalks.end();
  await Promise.all([meets, second]);
  expect(
    'and is carried out once they are',
    untimed(events.splice(0)).filter((event) => !event.startsWith('patches.')),
    ['talks over', 'perform']
  );

  // Two orders waiting on the same talks: the first to go on meets someone too, and the second waits for those talks
  //  as well, not only for those it was waiting on.
  const meetingAgain: any = {
    ...meeting,
    id: () => 'unit-3',
    actions: () => [
      {
        sourceClass: () => ({ name: 'Move' }),
        perform: () => {
          record('perform(meets again)');
          heldTalks.metOnTheWay.add(player as any);
        },
      },
    ],
  };

  player.actions = () => [
    new ActiveUnit(player, meeting),
    new ActiveUnit(player, meetingAgain),
    new ActiveUnit(player, unit),
  ];
  events.length = 0;

  const first = handleAction(talksCtx, { ...moved, id: 'unit-2' });

  await new Promise((resolve) => setTimeout(resolve, 5));

  const thenMeets = handleAction(talksCtx, { ...moved, id: 'unit-3' }),
    last = handleAction(talksCtx, moved);

  await new Promise((resolve) => setTimeout(resolve, 5));
  heldTalks.end();
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(
    'an order waits for talks begun while it was waiting',
    untimed(events.splice(0)).filter((event) => !event.startsWith('patches.')),
    [
      'perform(meets)',
      'talks open',
      'talks over',
      'perform(meets again)',
      'talks open',
    ]
  );

  heldTalks.end();
  await Promise.all([first, thenMeets, last]);
  expect(
    'and is carried out once they are over',
    untimed(events.splice(0)).filter((event) => !event.startsWith('patches.')),
    ['talks over', 'perform']
  );

  // Through the client, as the action listener calls it: its `handleAction` settles when the handler does.
  Object.defineProperty(Talks.prototype, 'pending', {
    get() {
      record('pending');

      return Promise.resolve();
    },
  });
  (Talks.prototype as any).talkToPlayersMet = talkToPlayersMet;
  (Talks.prototype as any).talkAfterAction = talkAfterAction;
  ['unit', 'city', 'onTiles'].forEach((name) => {
    (PlayerPatches.prototype as any)[name] = function () {
      record(`patches.${name}`);
    };
  });
  (playerWorldRegistryInstance as any).getByPlayer = () => [playerTile];

  const client = new DataTransferClient(player, transport);

  player.actions = () => [new ActiveUnit(player, unit)];
  expect(
    "a unit's action, through the client",
    await counted((action) => client.handleAction(action), moved),
    activeUnitTicks
  );

  player.actions = () => [new InactiveUnit(player, unit)];
  expect(
    'waking a unit, through the client',
    await counted((action) => client.handleAction(action), woken),
    inactiveUnitTicks
  );

  // A throw on the way rejects, as the client's `async` method did, rather than throwing at the caller.
  player.actions = () => {
    throw new Error('no actions');
  };

  let threw = false,
    rejected = '';

  try {
    await handleAction(ctx, woken).catch((error: Error) => {
      rejected = error.message;
    });
  } catch {
    threw = true;
  }

  expect('a throw rejects', [threw, rejected], [false, 'no actions']);

  // An order the engine refuses (#1235): the player is told of one to go somewhere, which the page offers without knowing
  //  whether there's a way. Any other comes of a stale page, and is only logged.
  {
    let chariotName: string | null = null;

    const chariot: any = {
        ...unit,
        name: () => chariotName,
        sourceClass: () => ({ name: 'Chariot' }),
      },
      square = {
        id: () => 'player-tile',
        tile: () => ({ x: () => 3, y: () => 4 }),
      },
      refused = async (
        unitAction: string,
        target = 'player-tile'
      ): Promise<unknown[]> => {
        player.actions = () => [new ActiveUnit(player, chariot)];
        notified.length = 0;
        logged.length = 0;

        await handleAction(
          plainContext({
            view: stubView(() => player, {
              getByTile: () => null,
              filter: (filter: (tile: any) => boolean) =>
                [square].filter(filter),
            }),
          }),
          { name: 'ActiveUnit', id: 'unit-1', unitAction, target }
        );

        return [
          notified.splice(0),
          logged.splice(0).map((line) => JSON.parse(line)),
        ];
      };

    for (const order of ['GoTo', 'RoadTo', 'RailroadTo']) {
      expect(
        `${order} with no way there: told, and logged`,
        await refused(order),
        [
          [['Unit.no-route', 'Chariot']],
          [
            `${order} refused for Chariot (unit-1): not on offer at 3,4, only Move, Activate`,
          ],
        ]
      );
    }

    expect(
      'and to a tile the player does not know',
      await refused('GoTo', 'nowhere'),
      [
        [['Unit.no-route', 'Chariot']],
        ['GoTo refused for Chariot (unit-1): tile not found: nowhere'],
      ]
    );
    // One with a name of its own (#2301) is told of by it.
    chariotName = 'Bucephalus';

    expect(
      'a named unit with no way there: told with its name',
      (await refused('GoTo'))[0],
      [['Unit.no-route', 'Chariot', 'Bucephalus']]
    );

    chariotName = null;

    expect('any other order: only logged', await refused('Fortify'), [
      [],
      [
        'Fortify refused for Chariot (unit-1): not on offer at 3,4, only Move, Activate',
      ],
    ]);
  }

  // Renaming a city (#676): looked for by name, for the player's own city, with a name of 1 to 12 letters.
  {
    const rival: any = {},
      cityOf = (id: string, owner: any) => {
        let name = 'Babylon';

        return {
          id: () => id,
          name: () => name,
          player: () => owner,
          setName: (newName: string) => {
            name = newName;
          },
        };
      },
      own = cityOf('city-own', player),
      theirs = cityOf('city-theirs', rival),
      cities = [own, theirs],
      rename = async (id: string, cityName: unknown): Promise<string[]> => {
        patchesCalls.length = 0;

        await handleAction(
          plainContext({
            cities: {
              getBy: (_: string, value: string) =>
                cities.filter((city) => city.id() === value),
              getByPlayer: (owner: any) =>
                cities.filter((city) => city.player() === owner),
            } as any,
          }),
          { name: 'RenameCity', id, cityName }
        );

        return patchesCalls.splice(0);
      };

    player.actions = () => [];

    expect(
      'a new name for the player’s city patches its cities',
      await rename('city-own', '  Akkad '),
      ['city']
    );
    expect('and the name is set, trimmed', own.name(), 'Akkad');
    expect(
      'a rival’s city is not renamed',
      [await rename('city-theirs', 'Akkad'), theirs.name()],
      [[], 'Babylon']
    );
    expect(
      'nor to an empty name',
      [await rename('city-own', '   '), own.name()],
      [[], 'Akkad']
    );
    expect(
      'nor to 13 letters',
      [await rename('city-own', 'Mesopotamians'), own.name()],
      [[], 'Akkad']
    );
    expect(
      'but 12 are enough',
      [await rename('city-own', 'Mesopotamian'), own.name()],
      [['city'], 'Mesopotamian']
    );
    expect(
      'nor to something that isn’t a name',
      [await rename('city-own', 42), own.name()],
      [[], 'Mesopotamian']
    );
    expect(
      'nor a city that isn’t there',
      await rename('city-gone', 'Akkad'),
      []
    );
    // A yield's mark (#1995), whole or cut short, is never part of a name: tag characters are invisible.
    expect(
      'a name is kept free of tag characters',
      [await rename('city-own', 'Ur\u{E0001}\u{E0047}\u{E006F}uk'), own.name()],
      [['city'], 'Uruk']
    );
    expect(
      'and one that is only tag characters is no name',
      [await rename('city-own', '\u{E0001}\u{E007F}'), own.name()],
      [[], 'Uruk']
    );
  }

  // Naming a unit (#2301): looked for by name, for the player's own unit, with a name of up to 24 letters, or none.
  {
    const rival: any = {},
      unitOf = (id: string, owner: any, destroyed = false) => {
        let name: string | null = null;

        return {
          id: () => id,
          name: () => name,
          player: () => owner,
          destroyed: () => destroyed,
          setName: (newName: string | null) => {
            name = newName;
          },
        };
      },
      own = unitOf('unit-own', player),
      theirs = unitOf('unit-theirs', rival),
      gone = unitOf('unit-gone', player, true),
      units = [own, theirs, gone],
      rename = async (id: string, unitName: unknown): Promise<string[]> => {
        patchesCalls.length = 0;

        await handleAction(
          plainContext({
            units: {
              getBy: (_: string, value: string) =>
                units.filter((unit) => unit.id() === value),
            } as any,
          }),
          { name: 'RenameUnit', id, unitName }
        );

        return patchesCalls.splice(0);
      };

    player.actions = () => [];

    expect(
      'a name for the player’s unit patches it',
      await rename('unit-own', '  Ada Lovelace '),
      ['unit']
    );
    expect('and the name is set, trimmed', own.name(), 'Ada Lovelace');
    expect(
      'the same name again changes nothing',
      await rename('unit-own', 'Ada Lovelace'),
      []
    );
    expect(
      'a rival’s unit is not named',
      [await rename('unit-theirs', 'Ada'), theirs.name()],
      [[], null]
    );
    expect(
      'nor one that has gone',
      [await rename('unit-gone', 'Ada'), gone.name()],
      [[], null]
    );
    expect(
      'nor a unit that isn’t there',
      await rename('unit-nowhere', 'Ada'),
      []
    );
    expect(
      'nor with 25 letters',
      [await rename('unit-own', 'Leonardo di ser Piero daV'), own.name()],
      [[], 'Ada Lovelace']
    );
    expect(
      'but 24 are enough',
      [await rename('unit-own', 'Leonardo di ser Piero da'), own.name()],
      [['unit'], 'Leonardo di ser Piero da']
    );
    expect(
      'nor to something that isn’t a name',
      [await rename('unit-own', 42), own.name()],
      [[], 'Leonardo di ser Piero da']
    );
    expect(
      'a name is kept free of tag characters',
      [await rename('unit-own', 'Gr\u{E0001}\u{E0047}ace'), own.name()],
      [['unit'], 'Grace']
    );
    expect(
      'and of control characters, those that turn text round and invisible ones',
      [
        await rename('unit-own', 'Ada\u202E\n\u0007\u200B\u2028 Byron'),
        own.name(),
      ],
      [['unit'], 'Ada Byron']
    );
    expect(
      'and an empty name takes the name away',
      [await rename('unit-own', '   '), own.name()],
      [['unit'], null]
    );
    expect(
      'which, once gone, there is nothing more to take',
      await rename('unit-own', ''),
      []
    );
  }

  finished = true;
  console.log = log;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL clientHandleAction (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS clientHandleAction (${checks} checks)\n`);
};

// What each path answers, and what it logs (#526 asks about the first "action not specified").
const expectedAnswers: { [description: string]: [unknown, string[]] } = {
  'End Turn with only End Turn left': [true, []],
  'End Turn with a unit still to move': [false, []],
  'End Turn with none': [false, []],
  'Reassign Workers in no city': [false, []],
  'no name': [false, ['"action not specified: " {"id":"unit-1"}']],
  'an action the player has not got': [false, ['"action not specified"']],
  'an action the client does not act on': [
    false,
    ['"unhandled action: {\\"name\\":\\"NotActedOn\\",\\"id\\":\\"x-1\\"}"'],
  ],
};

run().catch((error) => {
  console.log = log;
  process.stderr.write(
    `FAIL clientHandleAction: ${error instanceof Error ? error.stack : error}\n`
  );
  process.exit(1);
});
