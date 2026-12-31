// A game played with no page (#2176): `GameCore` puts the real parts together on a worker and a `page` made up here.
//  Nothing is told to the page until it starts; starting brings everything up to date and registers every receiver; the
//  turn is ended by itself, waited out, and the next handed over; a dismissed notification no longer holds the turn;
//  the game is carried over and handed back; what `start` returns stops it all; and once disposed nothing is drawn or
//  sent.

import { setCampaigns } from '@civ-clone/ui-client/lib/campaigns';
import GameCore, {
  GameCorePage,
  GameCorePorts,
  GameCoreUnits,
} from '@civ-clone/ui-client/game/GameCore';
import { Rates } from '@civ-clone/ui-client/game/TradeRatesGate';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import { Unit } from '@civ-clone/ui-protocol/types';
import openCarriedOrder, {
  provideOpenWindows,
} from '@civ-clone/ui-client/lib/carriedOrder';
import { unitActionPrompts } from '@civ-clone/ui-client/lib/unitActionPrompts';
import { actionKey } from '@civ-clone/ui-client/lib/nextTurnQueue';
import playerActions from '@civ-clone/ui-client/lib/playerActions';
import RaisedActions from '@civ-clone/ui-client/lib/raisedActions';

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
      `FAIL game-core: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

// What each update tells the page, in this order: the map has its tiles before anything is drawn from them.
const updated = ['setTiles', 'takeUpTiles', 'updated:1'];

const ref = (id: string) => ({ '#ref': id });

// A player with a unit on a tile, and these actions left, on `turn`: `optional` ones needn't be done to end it.
const makeMap = (
  actions: string[],
  optional: string[],
  turn = 1
): ObjectMap => ({
  hierarchy: { player: ref('Player-1'), turn: ref('Turn-1') },
  objects: {
    'Player-1': {
      _: 'Player',
      id: 'Player-1',
      civilization: ref('Civilization-1'),
      actions: [...actions, ...optional].map(ref),
      mandatoryActions: actions.map(ref),
      cities: [],
      units: [ref('Unit-1')],
      world: ref('World-1'),
    },
    'Civilization-1': { _: 'Norman', id: 'Civilization-1' },
    'World-1': { _: 'PlayerWorld', id: 'World-1', tiles: [ref('Tile-1')] },
    'Tile-1': { _: 'PlayerTile', id: 'Tile-1', x: 0, y: 0 },
    'Unit-1': { _: 'Unit', id: 'Unit-1', tile: ref('Tile-1') },
    'Turn-1': { _: 'Turn', id: 'Turn-1', value: turn },
    ...Object.fromEntries(
      [...actions, ...optional].map((action) => [
        action,
        { _: action, id: action, value: null },
      ])
    ),
  },
});

const setup = (
  actions: string[],
  optional: string[] = [],
  loaded = false,
  chapter = false
) => {
  const log: string[] = [],
    receivers = new Map<string, (value: any) => void>(),
    frames = new Map<number, () => void>();
  let nextFrame = 1;

  const note =
      (name: string, describe: (...args: any[]) => unknown = () => '') =>
      (...args: any[]): void => {
        const detail = describe(...args);

        log.push(detail === '' ? name : `${name}:${detail}`);
      },
    page: GameCorePage = {
      tiles: { queueTile: note('queueTile'), setTiles: note('setTiles') },
      render: note('render', (first) => first),
      showWaiting: note('showWaiting', (cause) => cause),
      beforeEndTurn: note('beforeEndTurn'),
      watchedTurn: note('watchedTurn'),
      takeUpTiles: note('takeUpTiles'),
      updated: note('updated', (player, active, turn) => turn),
      dataReplaced: note('dataReplaced'),
      unitActionAnswered: note('unitActionAnswered'),
      forgetUnitActions: note('forgetUnitActions'),
      waitingFor: note('waitingFor'),
      turnStarted: note('turnStarted'),
      autosave: note('autosave', (kind) => kind),
      openMapAt: note('openMapAt', ({ id }) => id),
      notification: note('notification'),
      battle: note('battle'),
      mapEvent: note('mapEvent'),
    },
    units: GameCoreUnits = {
      active: () => null,
      actionHandled: () => {},
      dataReceived: () => {},
      drain: () => {},
      next: () => {},
      turnStarted: () => {},
    },
    ports = {
      transport: {
        receive: (channel: string, handler: (value: any) => void) => {
          receivers.set(channel, handler);

          return (): void => void receivers.delete(channel);
        },
        send: note('send', (channel, { name }) => `${channel},${name}`),
      },
      options: {
        get: (key: string, otherwise: unknown) =>
          key === 'autoEndOfTurn'
            ? true
            : key === 'autoEndOfTurnExceptions'
            ? optional
            : otherwise,
      },
      haltedUnits: { add: () => {} },
      page,
      loaded,
      observing: false,
      frames: {
        request: (callback: () => void): number => {
          frames.set(nextFrame, callback);

          return nextFrame++;
        },
        cancel: (frame: number): void => void frames.delete(frame),
      },
    } as unknown as GameCorePorts,
    map = makeMap(actions, optional),
    core = new GameCore(
      chapter
        ? {
            ...map,
            hierarchy: {
              ...map.hierarchy,
              campaign: { id: 'fixture-campaign', chapter: 'landing' },
            },
          }
        : map,
      ports
    );

  return {
    core,
    receivers,
    units,
    told: (): string[] => log.splice(0),
    // The trade rates being edited, which holds the turn, until what's returned closes them untouched.
    editRates: (): ((rates?: Rates) => void) => {
      let shown = true;
      const editor = {
        shown: (): boolean => shown,
        statusChanged: note('ratesStatus', () => core.tradeRates.status()),
        resume: note('ratesResume'),
        turnEnded: note('ratesTurnEnded'),
      };

      core.tradeRates.open(editor);

      return (rates): void => {
        shown = false;
        core.tradeRates.closed(editor, rates ?? null, note('ratesSent'));
      };
    },
    // A frame comes: whatever waits for it runs.
    frame: (): string[] => {
      const waiting = [...frames.values()];

      frames.clear();
      waiting.forEach((callback) => callback());

      return log.splice(0);
    },
    send: (channel: string, value: unknown = null): string[] => {
      receivers.get(channel)!(value);

      return log.splice(0);
    },
  };
};

// A game carried over to a new page takes what was raised this turn with it (#2107), so the turn still waits.
{
  const stored = new Map<string, string>();

  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    },
  });

  playerActions.register('FixtureOwed', {
    panel: 'primary',
    queue: 48,
    holdsAutoEndTurn: true,
  });

  // Raised in turn 1: not among the actions when it began.
  const before = setup(['EndTurn']);

  before.core.start(before.units);
  before.told();

  const owed = { _: 'FixtureOwed', id: 'FixtureOwed', value: null } as any,
    raised = new RaisedActions();

  raised.update([], 1, false);
  raised.update([owed], 1, false);

  const ends = (
    loaded: boolean,
    carry: boolean,
    player = 'Player-1'
  ): boolean => {
    if (carry) {
      stored.set(
        'civ-clone:raised-actions',
        JSON.stringify({ ...raised.carried(), player })
      );
    }

    const game = setup(['EndTurn'], [], loaded);

    game.core.state.data().player.actions.push(owed);
    game.core.start(game.units);
    game.told();

    // The turn handed over, without which nothing is ended (#2266).
    return game.send('turnStarted').includes('send:action,EndTurn');
  };

  expect(
    'a loaded game ends the turn over what it finds, but not one carried over with something raised',
    [ends(true, false), ends(true, true), ends(true, false)],
    [true, false, true]
  );
  expect(
    'nor does another player take what was raised for this one',
    ends(true, true, 'Player-2'),
    true
  );
  expect(
    'and a new game takes nothing from before, which is gone',
    [ends(false, true), stored.size],
    [true, 0]
  );

  before.core.carryRaised(true);

  const kept = stored.size;

  before.core.carryRaised(false);

  expect(
    'kept for the reload, and dropped if it never comes',
    [kept, stored.size],
    [1, 0]
  );
}

// A chapter of a campaign is the player's to end the turns of, whatever the option says.
{
  const endsItself = (seat: string | null): boolean => {
    setCampaigns(
      seat === null
        ? []
        : [
            {
              id: 'fixture-campaign',
              chapters: [{ id: 'landing', set: 'fixture', seat }],
            },
          ]
    );

    const { core, send, told, units } = setup(['EndTurn'], [], false, true);

    core.start(units);
    told();

    return [...send('turnStarted'), ...send('gameDataPatch', [])].includes(
      'send:action,EndTurn'
    );
  };

  expect(
    'a chapter’s turn waits for the player with nothing left to do in it, where the page has campaigns and it’s played as its own side, and no other’s does',
    [endsItself('Norman'), endsItself('English'), endsItself(null)],
    [false, true, true]
  );
}

// A turn ended by itself, waited out, and the next.
{
  const { core, frame, receivers, send, told, units } = setup(['EndTurn']);

  expect(
    'the data is there before it starts, and the page has been told nothing',
    [core.state.data().player.id, core.turn(), told(), receivers.size],
    ['Player-1', 1, [], 0]
  );

  const stops = core.start(units);

  expect(
    "starting looks at the game as it is, and doesn't end a turn not yet handed over (#2266)",
    told(),
    updated
  );
  expect('and listens on every channel', receivers.size, 10);
  expect('it is drawn when the frame comes, for the first time', frame(), [
    'render:true',
  ]);

  expect(
    "the first turn is handed over, ended as there's nothing left to do, saved, opened on the unit and drawn at once",
    send('turnStarted'),
    [
      'forgetUnitActions',
      'showWaiting:null',
      'turnStarted',
      ...updated,
      'beforeEndTurn',
      'send:action,EndTurn',
      'autosave:start',
      'openMapAt:Tile-1',
      'render:false',
    ]
  );

  expect(
    'an End Turn is not sent again while its answer is on its way, nor the game carried over',
    [
      core.endTurn.pending(),
      send('gameDataPatch', []),
      core.waiting.carryOver(),
      told(),
    ],
    [true, [...updated], false, []]
  );

  send('actionHandled', { name: 'EndTurn', turnEnded: true });
  expect('the turn ends, and the game waits', send('turnEnded'), [
    'forgetUnitActions',
    'showWaiting:turn',
    ...updated,
  ]);
  expect('which is drawn', frame(), ['render:false']);
  expect(
    "the game can't be carried over then",
    [core.waiting.carryOver(), told()],
    [false, []]
  );

  expect(
    'the next turn is handed over, ended and drawn at once',
    send('turnStarted'),
    [
      'forgetUnitActions',
      'showWaiting:null',
      'turnStarted',
      ...updated,
      'beforeEndTurn',
      'send:action,EndTurn',
      'render:false',
    ]
  );

  stops.forEach((stop) => stop());
  expect(
    'what start returned stops every receiver, and following the updates',
    [receivers.size, (core.state.update(), told())],
    [0, ['setTiles']]
  );
}

// Held by a notification the player has asked to be stopped for, until it's dismissed.
{
  const { core, send, told, units } = setup(['EndTurn'], ['ChooseResearch']);

  core.start(units);
  told();
  send('turnStarted');
  core.endTurn.check();
  expect("a turn with something to see to isn't ended", told(), []);

  const research = core.state
    .data()
    .player.actions.find(({ _ }) => _ === 'ChooseResearch')!;

  core.dismissals.dismiss(actionKey(research), core.turn());
  core.endTurn.check();
  expect('and is once that is dismissed', told(), [
    'beforeEndTurn',
    'send:action,EndTurn',
  ]);
}

// Carried over to a new page, and handed back.
{
  const { core, told, units } = setup(['ChooseResearch']);

  core.start(units);
  told();

  expect(
    'a game being played can be carried over, its save asked for',
    [core.waiting.carryOver(), core.state.waiting(), told()],
    [true, true, ['showWaiting:carrying-over', 'send:save,hand-over']]
  );

  core.waiting.carryOverFailed();
  expect(
    'and goes on where it was, if it could not be',
    [core.state.waiting(), told()],
    [false, ['showWaiting:null', ...updated]]
  );
}

// Held by the trade rates alone, and ended as they're closed, with nothing sent to bring an answer (#1058).
const heldByRates = async (): Promise<void> => {
  const { core, editRates, send, told, units } = setup(['EndTurn']),
    close = editRates();

  core.start(units);
  told();
  expect(
    'a turn the trade rates hold is not ended',
    send('turnStarted').includes('send:action,EndTurn'),
    false
  );

  close();
  expect('nor while they are closing', told(), []);

  await Promise.resolve();
  expect('it is once they have closed', told(), [
    'beforeEndTurn',
    'send:action,EndTurn',
  ]);

  // Edited again before End Turn is answered, and told of each change as the turn goes.
  editRates();
  expect('they wait for its answer', core.tradeRates.status(), 'ending-turn');
  send('actionHandled', { name: 'EndTurn', turnEnded: true });
  expect('and close with the turn', send('turnEnded'), [
    'forgetUnitActions',
    'showWaiting:turn',
    'ratesStatus:waiting',
    'ratesTurnEnded',
    ...updated,
  ]);
};

// The game has gone, with its turn held by the trade rates alone: they close after it.
const gone = async (): Promise<void> => {
  const { core, editRates, frame, send, told, units } = setup(['EndTurn']),
    close = editRates();

  core.start(units);
  send('turnStarted');
  core.dispose();
  close([['Tax', 70]]);
  await Promise.resolve();
  core.render.now();
  core.endTurn.check();
  expect(
    'once disposed, nothing is drawn, at once or in a frame already asked for, nor the turn ended or the rates sent',
    [told(), frame()],
    [[], []]
  );
  expect(
    'nor the game carried over',
    [core.waiting.carryOver(), told()],
    [false, []]
  );
};

// An order's window has held the map on its unit: gone, the map's drawn again, on the active unit (#2343).
const letGo = async (): Promise<void> => {
  const { core, frame, told, units } = setup(['EndTurn']),
    stops = core.start(units),
    windows: { isConnected: boolean; closed: () => void }[] = [],
    unregister = unitActionPrompts.register('FixtureOrder', {
      prompt: () =>
        void windows.push({
          isConnected: true,
          closed: () => {},
          addEventListener(_: 'close', listener: () => void): void {
            this.closed = listener;
          },
        } as (typeof windows)[number]),
    }),
    unit = { id: 'Unit-2', tile: { x: 0, y: 0 } } as Unit,
    drawnAfterClosing = async (): Promise<string[]> => {
      await openCarriedOrder(unit, 'FixtureOrder', {
        portal: { isVisible: () => true, setCenter: () => {} },
        transport: {
          request: async () => [{ _: 'FixtureOrder' }] as any,
          send: () => {},
        },
      });
      frame();
      told();

      const [window] = windows.splice(0);

      window!.isConnected = false;
      window!.closed();
      await new Promise((resolve) => setTimeout(resolve));

      return frame();
    };

  provideOpenWindows(() => windows.slice());

  const playing = await drawnAfterClosing();

  stops.forEach((stop) => stop());

  expect(
    'the map is drawn again as an order’s window lets it go, and not once the game has gone',
    [playing, await drawnAfterClosing()],
    [['render:false'], []]
  );

  provideOpenWindows(() => []);
  unregister();
};

const main = async (): Promise<void> => {
  await heldByRates();
  await letGo();
  await gone();

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL game-core (${failures.length} of ${checks} checks)\n${failures
        .map((failure) => `  - ${failure}`)
        .join('\n')}\n`
    );
    process.exitCode = 1;
  } else {
    process.stdout.write(`PASS game-core (${checks} checks)\n`);
  }
};

main();
