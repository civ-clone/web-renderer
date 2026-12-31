// Handing the turn to the UI and back (#449), checked with plain data and counted in microtasks (#503).
//
// `TurnHandover` is driven over a stub transport with the real `PlayerPatches` (its hold and flush), the real
//  `Notifier`, the real `Automation` and the real `handleAction`:
//  - the hand-over sends `gameData` on the first turn, then 1 ms later the patch with the new turn, `turnStarted`, the
//    notifications held until then and the halted GoTos, in that order, and the player again on later turns only;
//  - a unit's action sends one patch, `actionHandled` and its halts on the 4th microtask after the UI's `action`, a
//    microtask after the hold on flushes is let go (`PlayerPatches.hold` is `async`), with the talks' flush held;
//  - `EndTurn` sends one patch, `actionHandled` and `turnEnded` on the 2nd, and the turn is over 10 ms later;
//  - a throwing action is answered, with a `workerError`, and the turn goes on (#470), and an automated turn is played by
//    automation's client and sends the turn and the whole player in one patch, without a hand-over;
//  - whether notifications are held reads the hand-over and automation as each is given.
// Then, through the client: after `setAutomationEnabled` toggles, the engine listeners the client registered (the
//  halted GoTo, the talks' and the patches' `unit:moved`, with the map's between them) and `chooseFromList` read
//  automation as it is now.

import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import { ActiveUnit } from '@civ-clone/civ1-unit/PlayerActions';
import Automation from '@civ-clone/ui-worker-client/Client/Automation';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import { EndTurn } from '@civ-clone/civ1-player/PlayerActions';
import Notifier, {
  MOST_KEPT,
} from '@civ-clone/ui-worker-client/Client/Notifier';
import { stubView } from './lib/view';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import TurnHandover, {
  registerTurnHandoverEvents,
} from '@civ-clone/ui-worker-client/Client/TurnHandover';
import { handleAction } from '@civ-clone/ui-worker-client/Client/handleAction';
import { instance as currentPlayerRegistryInstance } from '@civ-clone/core-player/CurrentPlayerRegistry';
import { instance as engineInstance } from '@civ-clone/core-engine/Engine';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
// Civ1's worker rules, which the client asks for once it acts (#865).
import '@civ-clone/ui-rules-civ1';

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

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL clientTurnHandover: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

// The microtask a thing happened on, counted from when the count started: a microtask that queues itself again ticks
//  the count, as in `clientHandleAction.ts`.
let tick = 0,
  pumping = false;
const events: string[] = [];
// Each `actionHandled` as it was sent.
const handled: any[] = [];
const record = (name: string) =>
  events.push(pumping ? `${name}@${tick}` : name);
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
const startCounting = (): void => {
  tick = 0;
  pumping = true;
  queueMicrotask(pump);
};
const untimed = (list: string[]): string[] =>
  list.map((event) => event.replace(/@\d+$/, ''));
const taken = (): string[] => {
  pumping = false;

  return events.splice(0);
};
const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

// What the UI is sent, and the `action`s it sends.
let failNextPatch = false;
let actionHandler: ((...args: any[]) => void) | null = null;
const transport: any = {
  receive: (channel: string, handler: (...args: any[]) => void) => {
    if (channel === 'action') {
      actionHandler = handler;
    }

    return () => false;
  },
  receiveOnce: () => () => false,
  send: (channel: string, data: any): void => {
    if (channel === 'actionHandled') {
      handled.push(data);
    }

    // A patch that can't be posted, once (#470).
    if (channel === 'gameDataPatch' && failNextPatch) {
      failNextPatch = false;

      throw new Error('could not be cloned');
    }

    if (channel === 'gameNotification') {
      record(`gameNotification(${data.key})`);

      return;
    }

    if (channel === 'unitHalted') {
      record(`unitHalted(${data.unit})`);

      return;
    }

    record(channel);
  },
};
const sendAction = (action: any): void => actionHandler!(action);

const filterCalls: any[][] = [];
const dataFilter: any = (...args: any[]) => {
  filterCalls.push(args);

  return (object: any) => object;
};

let actions: () => any[] = () => [],
  currentPlayers: any[] = [];

const player: any = {
    id: () => 'player-1',
    actions: () => actions(),
  },
  tile = { id: () => 'tile' },
  playerTile = { id: () => 'player-tile', tile: () => tile },
  unit: any = {
    id: () => 'unit-1',
    player: () => player,
    actions: () => [
      {
        sourceClass: () => ({ name: 'Move' }),
        perform: () => {
          record('perform');

          // A GoTo carried on by the move stops next to a choice (#357).
          engineListeners['unit:halted'](unit, tile);
        },
      },
    ],
    tile: () => tile,
    city: () => null,
  };

// The engine listener the hand-over registers.
const engineListeners: { [event: string]: (...args: any[]) => void } = {};
const engine: any = {
  on: (event: string, listener: (...args: any[]) => void) => {
    engineListeners[event] = listener;
  },
};

const patches = new PlayerPatches(
  transport,
  dataFilter,
  new ActionsState(),
  () => view
);

// The real hold and flush; what the rest queue is recorded.
// Whether each comparison of the player's state reads what the treasuries gain each turn (#2280).
const incomeAsked: boolean[] = [];

Object.assign(patches, {
  update: (id: string) => record(`patches.update(${id})`),
  wholePlayer: (_filter: unknown, type?: string) =>
    record(`patches.wholePlayer(${type ?? ''})`),
  playerState: (withIncome = false) => {
    record('patches.playerState');
    incomeAsked.push(withIncome);

    return 'state';
  },
  playerStateChanged: (before: string) =>
    record(`patches.playerStateChanged(${before})`),
  actions: () => record('patches.actions'),
  unit: () => record('patches.unit'),
  city: () => record('patches.city'),
  onTiles: () => record('patches.onTiles'),
});

const notifier = new Notifier(transport, dataFilter),
  note = (key: string): any => ({
    key: () => key,
    toPlainObject: () => ({ key }),
  });

const metOnTheWay = new Set<any>(),
  talks: any = {
    metOnTheWay,
    handOver: () => record('talks.handOver'),
    turnStarted: () => record('talks.turnStarted'),
    underWay: false,
  };

const automationClient: any = {
    takeTurn: async (): Promise<void> => {
      record('automation.takeTurn');
    },
  },
  view = stubView(() => player, {
    getByTile: (target: any) => (target === tile ? playerTile : null),
    filter: (filter: (tile: any) => boolean) => [playerTile].filter(filter),
  }),
  automation = new Automation(automationClient, false, {
    view,
    currentPlayers: { entries: () => currentPlayers },
  });

// What a unit's action reads, as `clientHandleAction.ts` has it: the talks under way are over, and the talks with the
//  players met try to flush, which the hold keeps back.
const actionContext: any = {
  player: () => player,
  view,
  patches,
  actions: new ActionsState(),
  talks: {
    pending: Promise.resolve(),
    talkToPlayersMet: async (): Promise<void> => {
      record('talkToPlayersMet');
      patches.flush();
    },
    // As `Talks#talkAfterAction`: the talks with those met, after the talks under way.
    async talkAfterAction(): Promise<void> {
      await this.pending;
      await this.talkToPlayersMet();
    },
  },
  cities: { getBy: () => [], getByPlayer: () => [] },
  cityImprovements: { getByCity: () => [] },
  playerTreasuries: { getBy: () => [] },
  rules: {},
};

let throwing = false;

// Its context, which a check below changes after the hand-over is made, as the client's `handleAction` can be.
const handoverContext = {
  player: () => player,
  view,
  transport,
  dataFilter,
  actions: new ActionsState(),
  patches,
  notifier,
  talks,
  automation,
  // As the client's own `handleAction` is called, with when it settles recorded.
  handleAction: (...args: any[]): Promise<boolean> => {
    if (throwing) {
      return Promise.reject(new Error('the action threw'));
    }

    const handled = handleAction(actionContext, ...args);

    handled.then((value) => record(`settled(${value})`));

    return handled;
  },
  difficulties: { entries: () => [] },
  // The hand-over reads the turn to say how long a turn is (#2124).
  turn: { id: () => 'turn', value: () => 1 } as any,
  year: { id: () => 'year' } as any,
};

const turnHandover = new TurnHandover(handoverContext);

notifier.holdWhile(() => turnHandover.holdsNotifications());
registerTurnHandoverEvents(engine, turnHandover);

const run = async (): Promise<void> => {
  // Before the first `gameData`, as after a load that resumes a computer player's turn: the UI isn't listening for
  //  notifications yet, so they are held, even on their turn (#151).
  currentPlayers = [];
  notifier.notify(note('loaded'));
  expect(
    'before the initial data, a notification is held',
    events.splice(0),
    []
  );

  currentPlayers = [player];

  // The first turn: what happened before it is held, and goes after `turnStarted`.
  notifier.notify(note('before'));
  engineListeners['unit:halted'](unit, tile);
  engineListeners['unit:halted'](unit, { id: () => 'unseen' });

  let firstOver = false;
  const first = turnHandover.takeTurn().then(() => {
    firstOver = true;
  });

  notifier.notify(note('during'));
  expect('the first turn sends the initial data at once', events.splice(0), [
    'patches.unit',
    'gameData',
  ]);
  expect(
    "the initial data goes through the player's filter, tiles in full",
    filterCalls.map((args) => args[1] ?? null),
    // The two notifications given before it, the initial data, then the one given after.
    [null, null, { tilesInFull: true }, null]
  );
  expect('not handed over yet', turnHandover.handedOver, false);

  await wait(20);
  expect(
    'a ms later: the turn, turnStarted, what was held, the halts, then the talks',
    events.splice(0),
    [
      'patches.update(turn)',
      'patches.update(year)',
      'gameDataPatch',
      'turnStarted',
      'gameNotification(loaded)',
      'gameNotification(before)',
      'gameNotification(during)',
      'unitHalted(unit-1)',
      'talks.handOver',
    ]
  );
  expect('handed over', turnHandover.handedOver, true);

  notifier.notify(note('after'));
  expect('once handed over, a notification goes at once', events.splice(0), [
    'gameNotification(after)',
  ]);

  // A unit's action: one patch, `actionHandled`, then the halts, a microtask after the hold is let go.
  actions = () => [new ActiveUnit(player, unit)];
  startCounting();
  sendAction({
    name: 'ActiveUnit',
    id: 'unit-1',
    unitAction: 'Move',
    target: 'player-tile',
  });
  await wait(20);
  expect("a unit's action, counted from the UI's action", taken(), [
    'patches.playerState@0',
    'perform@0',
    // The halt, held until the move's patch has gone.
    'patches.unit@0',
    // Its flush held: no gameDataPatch here.
    'talkToPlayersMet@1',
    // A microtask later than the handler waiting for the talks itself: the stand-in for `talkAfterAction` (#1804) is
    //  one promise more.
    'patches.unit@3',
    'patches.city@3',
    'patches.city@3',
    'patches.onTiles@3',
    'settled(false)@4',
    'patches.playerStateChanged(state)@5',
    'patches.actions@5',
    'gameDataPatch@5',
    'actionHandled@5',
    'unitHalted(unit-1)@5',
  ]);

  expect(
    "a unit's action doesn't read what the treasuries gain each turn",
    incomeAsked.splice(0),
    [false]
  );

  // End Turn: one patch, `actionHandled` and `turnEnded`, and the turn is over 10 ms later.
  actions = () => [new EndTurn(player, null)];
  startCounting();
  sendAction({ name: 'EndTurn' });
  await wait(5);
  expect("End Turn, counted from the UI's action", taken(), [
    'patches.playerState@0',
    'settled(true)@1',
    'gameDataPatch@2',
    'actionHandled@2',
    'turnEnded@2',
  ]);
  expect(
    "the player's own action does, as an add-on's breaking off an agreement can change it",
    incomeAsked.splice(0),
    [true]
  );
  expect(
    "the answers say which ended the turn, for the page's trade rates window (#1169)",
    handled.slice(-2).map(({ name, turnEnded }) => [name, turnEnded ?? false]),
    [
      ['ActiveUnit', false],
      ['EndTurn', true],
    ]
  );
  expect('no longer handed over', turnHandover.handedOver, false);
  expect('the turn is not over before 10 ms', firstOver, false);
  await wait(20);
  await first;
  expect('the turn is over after 10 ms', firstOver, true);

  sendAction({ name: 'EndTurn' });
  await wait(5);
  expect('the ended turn listens no more', events.splice(0), []);

  // Held while it is our turn and not handed over, read as each notification is given.
  notifier.notify(note('ours'));
  automation.setEnabled(true);
  notifier.notify(note('automated'));
  automation.setEnabled(false);
  currentPlayers = [];
  notifier.notify(note('theirs'));
  currentPlayers = [player];
  expect(
    'held on our turn by hand, not automated, nor on their turn',
    events.splice(0),
    ['gameNotification(automated)', 'gameNotification(theirs)']
  );

  // A later turn: no initial data, the player again, and what was held.
  const second = turnHandover.takeTurn();
  let secondError = '';

  second.catch((error: Error) => {
    secondError = error.message;
  });

  // An `EndTurn` sent before the hand-over, as auto end of turn sends one in answer to the last turn's final patch, is
  //  not acted on: it would end the turn before `turnStarted` (#151).
  actions = () => [new EndTurn(player, null)];
  sendAction({ name: 'EndTurn' });

  await wait(20);
  expect('a later turn sends the player again', events.splice(0), [
    'patches.update(turn)',
    'patches.update(year)',
    'patches.wholePlayer(add)',
    'gameDataPatch',
    'turnStarted',
    'gameNotification(ours)',
    'talks.handOver',
  ]);

  // An `EndTurn` refused while talks are open (#491): its patch and answer, then one more patch, for the UI's auto end
  //  of turn to look again once it has its answer (#151).
  // The same talks in the game: the hand-over and the action read them.
  talks.underWay = actionContext.talks.underWay = true;
  sendAction({ name: 'EndTurn' });
  await wait(5);
  talks.underWay = actionContext.talks.underWay = false;
  expect(
    'a refused End Turn sends its patch, its answer, then a patch',
    untimed(events.splice(0)),
    [
      'patches.playerState',
      'settled(false)',
      'patches.playerStateChanged(state)',
      'patches.actions',
      'gameDataPatch',
      'actionHandled',
      'gameDataPatch',
    ]
  );

  // Orders that overlap, one waiting for the talks another began (#1837): the second starts only once the first has been
  //  answered, so each goes as one patch before its answer, though the first's talks and the second's are both open in
  //  turn. What isn't a unit's order, sent meanwhile, is answered at once, after a patch of its own.
  const overlapping = handoverContext.handleAction,
    over: { [name: string]: () => void } = {};

  handoverContext.handleAction = async (action: any): Promise<boolean> => {
    const { id } = action;

    record(`${id} starts`);

    if (action.name === 'ActiveUnit') {
      patches.flush();
      await new Promise<void>((resolve) => (over[id] = resolve));
      patches.flush();
    }

    record(`${id} done`);

    return false;
  };

  const step = async (act: () => void): Promise<string[]> => {
    act();
    await wait(2);

    return events.splice(0).filter((event) => !event.startsWith('patches.'));
  };

  expect(
    'orders that overlap are carried out and sent one after another, and another action is answered meanwhile',
    [
      await step(() => sendAction({ name: 'ActiveUnit', id: 'A' })),
      await step(() => sendAction({ name: 'ActiveUnit', id: 'B' })),
      await step(() => sendAction({ name: 'CityBuild', id: 'city' })),
      await step(() => over['A']!()),
      await step(() => sendAction({ name: 'CityBuild', id: 'city' })),
      await step(() => over['B']!()),
    ],
    [
      ['A starts'],
      [],
      ['city starts', 'city done', 'gameDataPatch', 'actionHandled'],
      ['A done', 'gameDataPatch', 'actionHandled', 'B starts'],
      ['city starts', 'city done', 'gameDataPatch', 'actionHandled'],
      ['B done', 'gameDataPatch', 'actionHandled'],
    ]
  );
  handoverContext.handleAction = overlapping;

  // A throwing action is answered, the UI is told something went wrong, and the turn goes on (#470).
  const logged = console.error;

  console.error = () => {};
  throwing = true;
  sendAction({ name: 'EndTurn' });
  await wait(5);
  throwing = false;
  console.error = logged;
  expect('a throwing action does not end the turn', secondError, '');
  expect(
    'a throwing action sends its patch, actionHandled and workerError',
    events.splice(0),
    [
      'patches.playerState',
      // The player's actions as they are now, so the UI isn't left with those from before.
      'patches.playerStateChanged(state)',
      'patches.actions',
      'gameDataPatch',
      'actionHandled',
      'workerError',
    ]
  );
  expect('still handed over', turnHandover.handedOver, true);

  // After a throw, the next action is acted on: here an End Turn whose patch can't be sent, which still ends the turn.
  console.error = () => {};
  failNextPatch = true;
  sendAction({ name: 'EndTurn' });
  await second;
  console.error = logged;
  expect(
    'an End Turn whose patch could not be sent still answers and ends the turn',
    untimed(events.splice(0)),
    [
      'patches.playerState',
      'settled(true)',
      'gameDataPatch',
      'actionHandled',
      'workerError',
      'turnEnded',
    ]
  );

  // An automated turn: automation's client plays it, and the turn and the whole player go in one patch. What a GoTo
  //  halted on and who was met before it are dropped.
  engineListeners['unit:halted'](unit, tile);
  metOnTheWay.add('someone');
  automation.setEnabled(true);
  engineListeners['unit:halted'](unit, tile);
  await turnHandover.takeTurn();
  // What is asked at each turn's start is still answered (an incident offer open after a load is let pass, #1084).
  expect('an automated turn', events.splice(0), [
    'patches.unit',
    'talks.turnStarted',
    'automation.takeTurn',
    'patches.update(turn)',
    'patches.update(year)',
    'patches.wholePlayer()',
    'gameDataPatch',
  ]);
  expect('who was met is dropped', metOnTheWay.size, 0);

  automation.setEnabled(false);

  const third = turnHandover.takeTurn();

  await wait(20);
  expect('the halt dropped by automation is not sent', events.splice(0), [
    'patches.update(turn)',
    'patches.update(year)',
    'patches.wholePlayer(add)',
    'gameDataPatch',
    'turnStarted',
    'talks.handOver',
  ]);
  // `handleAction` is the context's as it is when the action comes, not as it was when the hand-over was made (#503).
  const madeWith = handoverContext.handleAction;

  handoverContext.handleAction = (...args: any[]): Promise<boolean> => {
    record('handleAction, as it is now');

    return madeWith(...args);
  };
  actions = () => [new EndTurn(player, null)];
  sendAction({ name: 'EndTurn' });
  await third;
  handoverContext.handleAction = madeWith;
  expect(
    "the context's handleAction is read as each action comes",
    untimed(events.splice(0)).slice(0, 3),
    ['patches.playerState', 'handleAction, as it is now', 'settled(true)']
  );

  await throughTheClient();

  // For a player who is away (#2128), what they are told is kept, whoever plays their turns: nothing is sent to a
  //  page that isn't there, at a hand-over or after it.
  {
    const told: string[] = [],
      kept = new Notifier(
        {
          ...transport,
          send: (channel: string, data: any): void =>
            void told.push(`${channel}:${data.key}`),
        },
        dataFilter
      );

    kept.hold([{ key: 'earlier' } as any]);
    kept.keep();
    kept.notify(note('since'));
    kept.release();
    kept.notify(note('later'));

    expect(
      'what a player who is away is told is all kept for them, and none of it sent',
      [told, kept.held().map(({ key }: any) => key)],
      [[], ['earlier', 'since', 'later']]
    );

    // Their page is back: what was kept is sent, in order, and what follows is sent as it comes.
    kept.resume();
    kept.notify(note('back'));

    expect(
      'once their page is back it is sent, in the order it was given, and nothing more is kept',
      [told, kept.held().length],
      [
        [
          'gameNotification:earlier',
          'gameNotification:since',
          'gameNotification:later',
          'gameNotification:back',
        ],
        0,
      ]
    );

    // Back while a turn's notices are being held for its hand-over: they go with that, and not before.
    let holding = true;

    kept.holdWhile((): boolean => holding);
    kept.keep();
    kept.notify(note('gone'));
    kept.resume();

    const waiting = told.length;

    holding = false;
    kept.release();

    expect(
      'or with the hand-over of a turn that is holding them',
      [waiting, told.slice(waiting)],
      [4, ['gameNotification:gone']]
    );

    // Back while a turn of theirs is being played out for them, which no hand-over follows: what was kept goes
    //  ahead of the next thing they are told straight away.
    holding = true;
    kept.keep();
    kept.notify(note('played out'));
    kept.resume();
    holding = false;

    const before = told.length;

    kept.notify(note('next'));

    expect(
      'or ahead of the next thing sent, where no hand-over follows',
      told.slice(before),
      ['gameNotification:played out', 'gameNotification:next']
    );

    // However long they are gone, only the latest are kept.
    kept.keep();

    for (let index = 0; index < MOST_KEPT + 5; index++) {
      kept.notify(note(`n${index}`));
    }

    expect(
      'only the latest are kept, however long they are gone',
      [kept.held().length, (kept.held()[0] as any).key],
      [MOST_KEPT, 'n5']
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL clientTurnHandover (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS clientTurnHandover (${checks} checks)\n`);
};

// Through the client: the listeners it registered and `chooseFromList` read automation as `setAutomationEnabled`
//  leaves it, not as it was when they were registered.
const throughTheClient = async (): Promise<void> => {
  const registered: [string, (...args: any[]) => void][] = [],
    on = engineInstance.on.bind(engineInstance);

  (engineInstance as any).on = (
    event: string,
    listener: (...args: any[]) => void
  ) => {
    registered.push([event, listener]);

    return on(event as any, listener as any);
  };

  (playerWorldRegistryInstance as any).getByPlayer = () => ({
    getByTile: () => {
      record('playerWorld.getByTile');

      return playerTile;
    },
  });
  (currentPlayerRegistryInstance as any).entries = () => [player];
  ['tile', 'unit', 'city', 'onTiles', 'flush'].forEach((name) => {
    (PlayerPatches.prototype as any)[name] = () => record(`patches.${name}`);
  });
  (SimpleAIClient.prototype as any).chooseFromList = () => {
    record('automation.chooseFromList');

    return Promise.resolve('automation');
  };

  const client = new DataTransferClient(player, transport);

  const listenersFor = (event: string) =>
      registered
        .filter(([name]) => name === event)
        .map(([, listener]) => listener),
    [halted] = listenersFor('unit:halted'),
    // The talks', then the map's (`Client/mapEvents.ts`, which reads no automation), then the patches'.
    [talksMoved, , patchesMoved] = listenersFor('unit:moved');

  expect(
    "the client registers one unit:halted and three unit:moved listeners: the talks', the map's and the patches'",
    [listenersFor('unit:halted').length, listenersFor('unit:moved').length],
    [1, 3]
  );

  const neighbour: any = {
      id: () => 'unit-2',
      player: () => ({}),
    },
    moving: any = {
      ...unit,
      tile: () => ({
        getNeighbours: () => {
          record('neighbours');

          return [];
        },
      }),
    },
    move = { from: () => tile, to: () => tile },
    choice = { value: () => 'only', id: () => 'choice-1' },
    meta: any = { choices: () => [choice], key: () => 'some.choice' };

  const observe = async (): Promise<[string[], unknown]> => {
    halted(moving, tile);
    talksMoved(moving);
    talksMoved(neighbour);
    patchesMoved(moving, move);

    const chosen = await client.chooseFromList(meta);

    return [untimed(events.splice(0)), chosen];
  };

  const byHand: [string[], unknown] = [
      [
        'playerWorld.getByTile',
        'patches.unit',
        'neighbours',
        'playerWorld.getByTile',
        'playerWorld.getByTile',
        'patches.tile',
        'patches.tile',
        'patches.unit',
        'patches.city',
        'patches.onTiles',
        'patches.flush',
      ],
      'only',
    ],
    automated: [string[], unknown] = [
      [
        'playerWorld.getByTile',
        'playerWorld.getByTile',
        'patches.tile',
        'patches.tile',
        'patches.flush',
        'automation.chooseFromList',
      ],
      'automation',
    ];

  expect('by hand', await observe(), byHand);
  client.setAutomationEnabled(true);
  expect('automated, once turned on', await observe(), automated);
  client.setAutomationEnabled(false);
  expect('by hand, once turned off', await observe(), byHand);
  (client as any).setAutomationEnabled(1);
  expect(
    'automated, turned on with a truthy value',
    await observe(),
    automated
  );
};

run().catch((error) => {
  process.stderr.write(
    `FAIL clientTurnHandover: ${error instanceof Error ? error.stack : error}\n`
  );
  process.exit(1);
});
