// What `DataTransferClient.dispose()` stops (#449), checked over a stub transport and the engine itself. Each check is
//  made twice, once before `dispose()`, where it must send, so that it cannot pass by sending nothing either way, and
//  once after, where it must send nothing:
//  - an engine event that queues a patch (a trade route: both cities), whose patch goes at the next flush;
//  - an engine event the player is told of (`game:retirement-warning`);
//  - the UI's `cheat` (GrantGold) and a request (`topCities`), each acted on and answered;
//  - a turn taken, handed over a ms later (its patch and `turnStarted`), and the UI's `action` in it (the client's
//    `handleAction` is called, and the turn ends);
//  - the UI's answer to a choice pending, which settles it (after, one pending as the client is disposed of, and one
//    asked of it afterwards, which is not sent at all).
// Then that a second `dispose()` is harmless, that every engine listener and transport receiver the client added is
//  gone, and, with a second client, that a hand-over still to come when it is disposed of is called off (#503).

import Civilization from '@civ-clone/core-civilization/Civilization';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Player from '@civ-clone/core-player/Player';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import TurnHandover from '@civ-clone/ui-worker-client/Client/TurnHandover';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as yearInstance } from '@civ-clone/core-game-year/Year';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { instance as playerTreasuryRegistryInstance } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';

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
    process.stderr.write('FAIL clientDispose: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

// The engine listeners the client adds, and those it takes away again.
const listening = new Set<(...args: any[]) => void>(),
  on = engine.on.bind(engine),
  off = engine.off.bind(engine);

(engine as any).on = (event: string, listener: (...args: any[]) => void) => {
  listening.add(listener);
  on(event, listener);
};
(engine as any).off = (event: string, listener: (...args: any[]) => void) => {
  listening.delete(listener);
  off(event, listener);
};

// What the UI is sent, and a stand-in for the transport's receivers, which the UI's messages are delivered to.
const sent: [string, any][] = [],
  receivers = new Map<string, Set<(...args: any[]) => void>>(),
  receive = (channel: string, handler: (...args: any[]) => void) => {
    if (!receivers.has(channel)) {
      receivers.set(channel, new Set());
    }

    receivers.get(channel)!.add(handler);

    return (): void => {
      receivers.get(channel)!.delete(handler);
    };
  },
  transport: any = {
    receive,
    receiveOnce: (channel: string, handler: (...args: any[]) => void) => {
      const dispose = receive(channel, (...args: any[]) => {
        dispose();
        handler(...args);
      });

      return dispose;
    },
    send: (channel: string, data: any): void => {
      sent.push([channel, data]);
    },
  },
  deliver = (channel: string, data: unknown): void =>
    [...(receivers.get(channel) ?? [])].forEach((handler) => handler(data)),
  receiving = (): string[] =>
    [...receivers.entries()]
      .filter(([, handlers]) => handlers.size > 0)
      .map(([channel]) => channel);

// A notification is sent as `{ hierarchy, objects }`, its key in the object the hierarchy refers to.
const keyOf = ({ hierarchy, objects }: any): string =>
  (objects[hierarchy['#ref']] ?? hierarchy).key;

// The channels sent since the last look, with the ids in each patch, and the key of each notification.
const taken = (): string[] =>
  sent
    .splice(0)
    .map(([channel, data]) =>
      channel === 'gameDataPatch'
        ? `gameDataPatch(${data
            .flatMap((patch: object) => Object.keys(patch))
            .join(',')})`
        : channel === 'gameNotification'
        ? `gameNotification(${keyOf(data)})`
        : channel
    );

const player = new Player(new RuleRegistry()),
  // Only its id, its owner and how it serialises are read.
  cityOf = (id: string): any => ({
    id: () => id,
    player: () => player,
    toPlainObject: () => ({ id }),
  }),
  home = cityOf('home'),
  city = cityOf('city'),
  granted: number[] = [],
  treasury = {
    id: () => 'treasury',
    add: (amount: number) => granted.push(amount),
    toPlainObject: () => ({ id: 'treasury' }),
  };

player.setCivilization(new Civilization());
(playerTreasuryRegistryInstance as any).getByPlayerAndType = () => treasury;
// A world with nothing seen in it, which is all the Top Cities report reads of it with no cities in the game.
(playerWorldRegistryInstance as any).getByPlayer = () => ({
  getByTile: () => null,
});

// The initial data is the player's whole state, which needs a game, and the year a game's rules; the hand-over's own
//  patch is all this needs.
(TurnHandover.prototype as any).sendInitialData = function (): void {};
// Without the initial data, every notification would be held for it (#151): this is about what is sent at all.
(TurnHandover.prototype as any).holdsNotifications = (): boolean => false;
(yearInstance as any).toPlainObject = () => ({ id: yearInstance.id() });
// What the player's research and treasury were before an action, which needs a game too: each action here ends the
//  turn, which sends the patch whatever they were.
(PlayerPatches.prototype as any).playerState = () => null;

const client = new DataTransferClient(player, transport),
  handled: unknown[] = [];

// As the client's action listener calls it, live: each action ends the turn.
client.handleAction = (action: unknown): Promise<boolean> => {
  handled.push(action);

  return Promise.resolve(true);
};

const added = listening.size,
  receivedOn = receiving();

const meta = (): any => {
  const choices = ['a', 'b'].map((id) => ({ id: () => id, value: () => id }));

  return {
    choices: () => choices,
    key: () => 'some.choice',
    id: () => 'meta',
    toPlainObject: () => ({ key: 'some.choice' }),
  };
};

const settled = (promise: Promise<unknown>): Promise<unknown> =>
  Promise.race([promise, wait(20).then(() => 'unsettled')]);

// Each thing the client listens for, done, and what the UI was sent for it, with what else it did.
const observe = async (): Promise<{ [check: string]: unknown }> => {
  const results: { [check: string]: unknown } = {};

  engine.emit('unit:trade-route-established', player, home, city, 'Wine', 10);
  client.flush();
  results['a trade route, then a flush'] = taken();

  engine.emit('game:retirement-warning');
  results['the retirement warning'] = taken();
  // A cheat sends its patch itself, with the player's actions, as what can be bought turns on the gold there is (#494).
  deliver('cheat', { name: 'GrantGold', value: { amount: 10 } });
  results['GrantGold'] = [taken(), granted.splice(0)];

  deliver('topCities', null);
  results['topCities'] = taken();

  // A turn under way: the hand-over is a ms later, then each action is acted on.
  const turn = client.takeTurn();

  await wait(20);
  results['the hand-over'] = taken();
  deliver('action', { name: 'EndTurn' });
  results['an action in the turn under way'] = [
    handled.splice(0),
    await settled(turn),
  ];
  taken();

  return results;
};

// A choice sent to the UI, and what it settles as once the UI answers.
const choose = async (): Promise<[string[], unknown]> => {
  const choice = client.chooseFromList(meta()),
    asked = taken();

  deliver('chooseFromList', 'b');

  return [asked, await settled(choice)];
};

const run = async (): Promise<void> => {
  expect('before dispose(): it sends', await observe(), {
    'a trade route, then a flush': [
      'gameNotification(Unit.trade-route-established)',
      'gameDataPatch(home,city)',
    ],
    'the retirement warning': ['gameNotification(Game.retirement-warning)'],
    GrantGold: [['gameDataPatch(treasury,Player-1,Player-1)'], [10]],
    topCities: ['topCities'],
    'the hand-over': [
      `gameDataPatch(${turnInstance.id()},${yearInstance.id()})`,
      'turnStarted',
    ],
    'an action in the turn under way': [[{ name: 'EndTurn' }], undefined],
  });
  expect('before dispose(): a choice is answered', await choose(), [
    ['chooseFromList'],
    'b',
  ]);

  expect(
    'before dispose(): it listens on the engine and receives on the transport',
    [added, receivedOn],
    [
      // 1 for a plugin that fails to load, 1 for battles, 2 for the talks, 1 for a halted GoTo, 2 for moves and battles
      //  as they happen (`Client/mapEvents.ts`), 49 for the patches (a capital moved, #460, the tile a unit given in a deal left, #2588, a city lost, #627, a
      //  warming and a civil war among them, M2e, a hut a warming took, #365, a dropped build, #978, 7 for a rival's
      //  walls, #688 and #1069: a
      //  Wonder built or obsolete, a city captured or lost, a civil war, a building sabotaged or lost for want of gold,
      //  and the rubble of cities destroyed breaking down each turn; 2 for a city handed over, #2133),
      //  2 for a Diplomat's reports, 1 for famine, 1 for what a poor start was given, kept for the welcome (#1781), 1
      //  for who has just come into the game (#2077), 3 for the game's end, 52 notifications, a Wonder nearly finished (#2440), a sneak attack (#2283), a city handed over, a Diplomat finding
      //  nothing to steal, a cancelled build and another civilization's government (#972, #787, #1840) among them, and a
      //  city disaster's patch and notice (#150), 1 for a city gone over to the barbarians (#1712), and 1 for what a unit
      //  just built carries (#1087).
      121,
      [
        'action',
        'cheat',
        'cheatUnitTypes',
        'cheatAdvances',
        'cheatPlayers',
        'topCities',
        'wonders',
        'civilizationScore',
        'civilizationPower',
        'cityBuildAvailable',
        'cityBuildUnavailable',
        'unitActions',
        'goToTurns',
        'carriedOrders',
        'intelligence',
        'military',
        'council',
        'pluginRequest',
        'retire',
        'gameContinue',
      ],
    ]
  );

  // A turn and a choice under way when it is disposed of.
  const turn = client.takeTurn();

  await wait(20);
  taken();

  const choice = client.chooseFromList(meta());

  taken();

  client.dispose();

  expect(
    'after dispose(): nothing is listened for',
    [listening.size, receiving()],
    [0, []]
  );

  deliver('action', { name: 'EndTurn' });
  expect(
    'after dispose(): the turn under way is not acted on',
    [handled.splice(0), await settled(turn)],
    [[], 'unsettled']
  );

  deliver('chooseFromList', 'b');
  expect(
    'after dispose(): the pending choice is not answered',
    await settled(choice),
    'unsettled'
  );

  const { ['an action in the turn under way']: action, ...rest } =
    await observe();

  expect('after dispose(): it sends nothing, but for an empty flush', rest, {
    'a trade route, then a flush': ['gameDataPatch()'],
    'the retirement warning': [],
    GrantGold: [[], []],
    topCities: [],
    'the hand-over': [],
  });
  expect('after dispose(): a new turn is not acted on either', action, [
    [],
    'unsettled',
  ]);

  const late = client.chooseFromList(meta());

  expect(
    'after dispose(): a choice asked is not sent, nor its answer listened for',
    [taken(), receiving()],
    [[], []]
  );
  deliver('chooseFromList', 'b');
  expect(
    'after dispose(): nor does it settle',
    await settled(late),
    'unsettled'
  );

  client.dispose();
  expect(
    'a second dispose() is harmless',
    [listening.size, receiving(), taken()],
    [0, [], []]
  );

  // A client disposed of between taking its turn and handing it over, a ms later: the hand-over is called off.
  const second = new DataTransferClient(player, transport),
    secondTurn = second.takeTurn();

  second.dispose();
  await wait(20);
  expect(
    'a hand-over still to come when the client is disposed of sends nothing',
    [taken(), await settled(secondTurn)],
    [[], 'unsettled']
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL clientDispose (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(
    `PASS clientDispose (${checks} checks: ${added} engine listeners and ${receivedOn.length} receivers, all gone after dispose())\n`
  );
};

run().catch((error) => {
  process.stderr.write(
    `FAIL clientDispose: ${error instanceof Error ? error.stack : error}\n`
  );
  process.exit(1);
});
