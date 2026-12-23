// What a player is told about their cities (#400, #420). A city that grows or shrinks goes out to the UI with its new
//  size, and says nothing more: it shrinks for Settlers built and for want of an Aqueduct as well. Famine is announced.
//  A defender lost in a city that shrinks for it is one notice (#2288).
//  A city lost to a rival, captured or (at size 1) destroyed by the capture, leaves one bubble notice beside End Turn,
//  and so does one destroyed some other way. A rival's city tells us nothing, and nor does one we capture beyond
//  the capture itself (#501). And what a captured city goes on building (#954): as the game starts, a city we capture
//  stops building and we choose; with the enhanced rule unticked, or the enhanced rules as a whole, we keep the item, as
//  in the original, from no shields, at our price, without the previous owner's queue. A city a computer player captures
//  stops building whichever way it is set.
//
// Drives a seeded game with a human `DataTransferClient`, as `improvementObsolete` does. On the human's first turn the
// test founds a city with the starting Settlers, then builds more cities directly and makes things happen to them.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import {
  CAPTURED_CITY_BUILD,
  ENHANCED,
} from '@civ-clone/civ1-enhanced/RuleSets';
import { Diplomat, Settlers, Tank, Warrior } from '@civ-clone/civ1-unit/Units';
import Barbarian from '@civ-clone/base-civilization-barbarian/Barbarian';
import { Gold } from '@civ-clone/civ1-treasury/Yields';
import InciteRevolt from '@civ-clone/base-unit-action-incite-revolt/InciteRevolt';
import { instance as playerTreasuryRegistryInstance } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';
import { Attack } from '@civ-clone/civ1-unit/Actions';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import City from '@civ-clone/core-city/City';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import FoodExhausted from '@civ-clone/core-city-growth/Rules/FoodExhausted';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Tile from '@civ-clone/core-world/Tile';
import { applyRuleSets } from '@civ-clone/ui-worker-client/lib/ruleSets';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as gameDifficultyRegistryInstance } from '@civ-clone/core-difficulty/GameDifficultyRegistry';
import { Chieftain, King } from '@civ-clone/civ1-difficulty/Difficulties';
import { instance as cityGrowthRegistryInstance } from '@civ-clone/core-city-growth/CityGrowthRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { actionHandled, sendAction } from './lib/sendAction';

let started = false,
  humanPlayer: Player | null = null,
  humanClient: DataTransferClient | null = null,
  helper: SimpleAIClient | null = null,
  actionHandler: ((action: any) => unknown) | null = null,
  pendingChoice: ((value: any) => void) | null = null,
  // Every object the patches sent since the last `flush()`.
  objectsSent: any[] = [],
  // Every notification sent since it was last cleared.
  notificationsSent: any[] = [];

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL cityNews: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 50));

const collectObjects = (value: any): void => {
  if (value === null || typeof value !== 'object') {
    return;
  }

  if (typeof value._ === 'string') {
    objectsSent.push(value);
  }

  Object.values(value).forEach(collectObjects);
};

// The UI can't ask for a flush, but the engine sends whatever is queued at the end of every action and turn.
const flush = (): void => humanClient!.flush();

const clear = (): void => {
  flush();
  objectsSent = [];
  notificationsSent = [];
};

// The size the patches carried for the city, if they carried one.
const sizeSent = (city: City): number | undefined =>
  objectsSent.find(
    (object) =>
      object._ === 'CityGrowth' &&
      object.id === cityGrowthRegistryInstance.getByCity(city).id() &&
      typeof object.size === 'number'
  )?.size;

const describe = (notifications: any[]): string =>
  JSON.stringify(
    notifications.map(({ key, bubble, data }) => ({
      key,
      bubble,
      city: data?.city?.name,
      player: (data?.player ?? data?.capturingPlayer)?.civilization,
    }))
  );

// A square of land at least four from every city, for another one.
const site = (near: Tile): Tile => {
  const tile = near
    .map()
    .entries()
    .find(
      (tile) =>
        tile.isLand() &&
        cityRegistryInstance
          .entries()
          .every((city) => city.tile().distanceFrom(tile) >= 4)
    );

  if (!tile) {
    fail('there is no room for another city');
  }

  return tile!;
};

const growTo = (city: City, size: number): void => {
  const cityGrowth = cityGrowthRegistryInstance.getByCity(city);

  while (cityGrowth.size() < size) {
    cityGrowth.grow();
  }
};

const expectNotifications = (
  what: string,
  expected: { key: string; bubble: boolean; player?: Player }[]
): void => {
  const matches =
    notificationsSent.length === expected.length &&
    expected.every(
      ({ key, bubble, player }, index) =>
        notificationsSent[index].key === key &&
        notificationsSent[index].bubble === bubble &&
        // A player we haven't met goes as a stand-in with an id of its own, so it's known by its civilization.
        (player === undefined ||
          (
            notificationsSent[index].data.player ??
            notificationsSent[index].data.capturingPlayer
          )?.civilization?.['#ref'] === player.civilization().id())
    );

  if (!matches) {
    fail(
      `${what}: expected ${JSON.stringify(
        expected.map(({ key, bubble }) => ({ key, bubble }))
      )}, got ${describe(notificationsSent)}`
    );
  }
};

const run = async (): Promise<void> => {
  const [founder] = unitRegistryInstance
    .getByPlayer(humanPlayer!)
    .filter((unit) => unit instanceof Settlers);

  if (!founder) {
    fail('the human player has no Settlers to start with');
  }

  await sendAction(actionHandler!, {
    name: 'ActiveUnit',
    id: founder.id(),
    unitAction: 'FoundCity',
    target: playerWorldRegistryInstance
      .getByPlayer(humanPlayer!)
      .getByTile(founder.tile())!
      .id(),
  }).then(settle);

  const [capital] = cityRegistryInstance.getByPlayer(humanPlayer!);

  if (!capital) {
    fail('the starting Settlers could not found a city');
  }

  const [rival] = playerRegistryInstance
      .entries()
      .filter((player) => player !== humanPlayer),
    capitalGrowth = cityGrowthRegistryInstance.getByCity(capital);

  clear();

  // Growing: the new size goes out, and nothing is said.
  capitalGrowth.grow();
  await settle();
  flush();

  if (sizeSent(capital) !== 2) {
    fail(`the grown city went out with size ${sizeSent(capital)}, not 2`);
  }

  expectNotifications('a city growing', []);

  clear();

  // Shrinking, as building Settlers does: the new size goes out, and nothing is said.
  capitalGrowth.shrink();
  await settle();
  flush();

  if (sizeSent(capital) !== 1) {
    fail(`the shrunk city went out with size ${sizeSent(capital)}, not 1`);
  }

  expectNotifications('a city shrinking', []);

  growTo(capital, 2);
  await settle();
  clear();

  // Famine: announced, and the shrinking it causes says nothing more.
  ruleRegistryInstance.process(FoodExhausted, capitalGrowth);
  await settle();
  flush();

  if (capitalGrowth.size() !== 1) {
    fail('famine did not shrink the city');
  }

  expectNotifications('famine', [
    { key: 'City.food-storage-exhausted', bubble: false },
  ]);

  // Famine in a city that feeds Settlers (#969): it loses them in place of a citizen, and the notice names them, as
  //  the engine sends them ("Settlers lost.", where the famine above is "Famine feared.").
  growTo(capital, 2);

  const fed = new Settlers(capital, humanPlayer!, capital.tile());

  await settle();
  clear();

  ruleRegistryInstance.process(FoodExhausted, capitalGrowth);
  await settle();
  flush();

  if (!fed.destroyed()) {
    fail('famine did not cost the city the Settlers it feeds');
  }

  if (capitalGrowth.size() !== 2) {
    fail(
      `famine that cost Settlers shrank the city to ${capitalGrowth.size()}`
    );
  }

  expectNotifications('famine that costs Settlers', [
    { key: 'City.food-storage-exhausted.unit-lost', bubble: false },
  ]);

  if (notificationsSent[0].data.unit?._ !== 'Settlers') {
    fail(
      `famine that costs Settlers sent its unit as ${JSON.stringify(
        notificationsSent[0].data.unit
      )}`
    );
  }

  capitalGrowth.shrink();
  await settle();

  // A defender lost in a city that shrinks for it (#2288): one notice for the two, through a real attack. On King, as
  //  on Chieftain a person's city isn't shrunk.
  gameDifficultyRegistryInstance.set(King);
  growTo(capital, 3);

  const defender = new Warrior(capital, humanPlayer!, capital.tile()),
    beside = capital
      .tile()
      .getNeighbours()
      .find(
        (tile) =>
          tile.isLand() && unitRegistryInstance.getByTile(tile).length === 0
      );

  if (!beside) {
    fail('there is no land beside the capital to attack from');
  }

  await settle();
  clear();

  // The odds are heavily the Tanks’, and the seed settles them.
  for (let attempts = 0; attempts < 5 && !defender.destroyed(); attempts++) {
    const tank = new Tank(null, rival, beside!);

    tank
      .actions(capital.tile())
      .find((action) => action instanceof Attack)
      ?.perform();
  }

  await settle();
  flush();

  if (!defender.destroyed() || capitalGrowth.size() !== 2) {
    fail('the attack did not take the defender and a citizen');
  }

  const [lost, ...others] = notificationsSent.filter(({ key }) =>
    /defeated|shrink/.test(key)
  );

  if (
    others.length > 0 ||
    !/^Unit\.defeated(\.unmet)?\.shrunk$/.test(lost?.key) ||
    lost.data.city?.name !== capital.name() ||
    lost.data.unit?._ !== 'Warrior'
  ) {
    fail(
      `a defender lost in a shrinking city: expected one notice, got ${describe(
        notificationsSent
      )}`
    );
  }

  // Captured by a rival: one notice, beside End Turn.
  const captured = new City(humanPlayer!, site(capital.tile()), 'Captured');

  growTo(captured, 3);
  await settle();
  clear();

  captured.capture(rival);
  await settle();
  flush();

  if (captured.destroyed()) {
    fail('a size 3 city was destroyed by its capture');
  }

  expectNotifications('a city captured from us', [
    { key: 'City.captured-from-us', bubble: true, player: rival },
  ]);

  // Gone over to the barbarians (#1712): told once, as declaring independence, with the gold they took, and not as a
  //  capture too. Then taken by them in battle, which is a capture like any other. A Diplomat of theirs incites it, so
  //  the engine says each part of it as it does in a game.
  const barbarians = new Player();

  playerRegistryInstance.register(barbarians);
  barbarians.setCivilization(new Barbarian());
  playerWorldRegistryInstance.register(
    new PlayerWorld(barbarians, capital.tile().map())
  );

  const defecting = new City(humanPlayer!, site(capital.tile()), 'Defecting');

  growTo(defecting, 3);
  playerTreasuryRegistryInstance
    .getByPlayerAndType(barbarians, Gold)
    .set(10000);

  playerTreasuryRegistryInstance
    .getByPlayerAndType(humanPlayer!, Gold)
    .set(500);

  const besides = defecting
      .tile()
      .getNeighbours()
      .find((tile) => tile.isLand())!,
    diplomat = new Diplomat(null, barbarians, besides);

  diplomat.moves().set(1);
  await settle();
  clear();

  diplomat
    .actions(defecting.tile())
    .find((action) => action instanceof InciteRevolt)
    ?.perform();
  await settle();
  flush();

  if (defecting.player() !== barbarians) {
    fail('the barbarians’ Diplomat did not incite the city');
  }

  const defection = notificationsSent
    .map(({ key }) => key)
    .filter((key) => /^(City|Diplomat)\./.test(key));

  if (
    defection.join() !==
    'Diplomat.incited.independence,City.plundered-in-revolt'
  ) {
    fail(
      `a city going over to the barbarians: expected its independence and the gold taken, got ${describe(
        notificationsSent
      )}`
    );
  }

  // No gold left, so the captures below have none plundered to tell.
  playerTreasuryRegistryInstance.getByPlayerAndType(humanPlayer!, Gold).set(0);

  const overrun = new City(humanPlayer!, site(capital.tile()), 'Overrun');

  growTo(overrun, 3);
  await settle();
  clear();

  overrun.capture(barbarians);
  await settle();
  flush();

  if (!notificationsSent.some(({ key }) => key === 'City.captured-from-us')) {
    fail(
      `a city the barbarians take: expected a capture, got ${describe(
        notificationsSent
      )}`
    );
  }

  // Captured at size 1, which destroys it: one notice that says so, and none that it was captured.
  const razed = new City(humanPlayer!, site(capital.tile()), 'Razed');

  await settle();
  clear();

  razed.capture(rival);
  await settle();
  flush();

  if (!razed.destroyed()) {
    fail('a size 1 city survived its capture');
  }

  expectNotifications('a size 1 city captured from us', [
    { key: 'City.destroyed-by', bubble: true, player: rival },
  ]);

  // Starved at size 1: one notice that it's gone, and no famine.
  const starved = new City(humanPlayer!, site(capital.tile()), 'Starved');

  await settle();
  clear();

  ruleRegistryInstance.process(
    FoodExhausted,
    cityGrowthRegistryInstance.getByCity(starved)
  );
  await settle();
  flush();

  if (!starved.destroyed()) {
    fail('a size 1 city survived famine');
  }

  expectNotifications('a size 1 city starved', [
    { key: 'City.destroyed', bubble: true },
  ]);

  // A rival's city growing, starving and destroyed: nothing.
  const theirs = new City(rival, site(capital.tile()), 'Theirs');

  growTo(theirs, 2);
  await settle();
  clear();

  const theirGrowth = cityGrowthRegistryInstance.getByCity(theirs);

  theirGrowth.grow();
  [1, 2, 3].forEach(() =>
    ruleRegistryInstance.process(FoodExhausted, theirGrowth)
  );
  await settle();
  flush();

  if (!theirs.destroyed()) {
    fail("the rival's city survived three famines at size 3");
  }

  expectNotifications("a rival's city", []);

  // A rival's city we capture: that we captured it, and no notice of a city lost (#501). At size 1 the capture
  //  destroys it, by which time it is already ours.
  const taken = [3, 1].map((size) => {
    const city = new City(rival, site(capital.tile()), `Taken${size}`);

    growTo(city, size);

    return city;
  });

  await settle();
  clear();

  taken.forEach((city) => city.capture(humanPlayer!));
  await settle();
  flush();

  // A capture can bring an advance with it, which is told as well.
  notificationsSent = notificationsSent.filter(
    ({ key }) => key !== 'Player.research-complete'
  );

  expectNotifications("rivals' cities we capture", [
    { key: 'City.captured-by-us', bubble: false },
    { key: 'City.captured-by-us', bubble: false },
  ]);

  // What a captured city goes on building (#954), in a game started with `choices`: a size 3 city of the other player
  //  building Warriors, 5 shields in, with Warriors queued after, captured by `captor`.
  const capturedBuild = async (
    captor: Player,
    choices: { id: string; value: boolean }[]
  ) => {
    applyRuleSets(choices);

    const owner = captor === humanPlayer ? rival : humanPlayer!,
      city = new City(owner, site(capital.tile()), `Building${captor.id()}`),
      cityBuild = cityBuildRegistryInstance.getByCity(city);

    growTo(city, 3);
    cityBuild.build(Warrior);
    cityBuild.progress().add(5);
    cityBuild.enqueue(Warrior);

    const before = cityBuild.cost().value();

    city.capture(captor);
    await settle();

    return {
      before,
      building: cityBuild.building()?.item().name ?? null,
      cleared: cityBuild.cleared()?.reason ?? null,
      progress: cityBuild.progress().value(),
      // `Infinity` would go as `null`.
      cost: String(cityBuild.cost().value()),
      queued: cityBuild.queued().length,
    };
  };

  // On Chieftain, so a computer player pays more than we do (16 shields for Warriors to our 10), and a kept build
  //  shows whose price it is at.
  gameDifficultyRegistryInstance.set(Chieftain);

  // What Warriors cost us, for the price a kept build should be at, and a computer player.
  const theirPrice = 16,
    ourPrice = cityBuildRegistryInstance
      .getByCity(capital)
      .getAvailable(Warrior)
      .cost()
      .value(),
    // Captured from a computer player, at its price, or from us, at ours.
    clearedBuild = (before: number) => ({
      before,
      building: null,
      cleared: 'captured',
      progress: 0,
      cost: 'Infinity',
      queued: 0,
    }),
    keptBuild = {
      before: theirPrice,
      building: 'Warrior',
      cleared: null,
      progress: 0,
      cost: String(ourPrice),
      queued: 0,
    },
    builds = [
      [
        'as the game starts, a city we capture',
        await capturedBuild(humanPlayer!, []),
        clearedBuild(theirPrice),
      ],
      [
        'with the captured build unticked, a city we capture',
        await capturedBuild(humanPlayer!, [
          { id: CAPTURED_CITY_BUILD, value: false },
        ]),
        keptBuild,
      ],
      [
        'with the enhanced rules unticked, a city we capture',
        await capturedBuild(humanPlayer!, [{ id: ENHANCED, value: false }]),
        keptBuild,
      ],
      [
        'as the game starts, a city a computer player captures',
        await capturedBuild(rival, []),
        clearedBuild(ourPrice),
      ],
      [
        'with the captured build unticked, a city a computer player captures',
        await capturedBuild(rival, [{ id: CAPTURED_CITY_BUILD, value: false }]),
        clearedBuild(ourPrice),
      ],
    ] as const;

  applyRuleSets([]);

  builds.forEach(([what, actual, expected]): void => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      fail(
        `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(
          actual
        )}`
      );
    }
  });

  console.log(
    "PASS cityNews (a city growing or shrinking goes out with its size, famine is announced, with the Settlers it costs, a city lost leaves one notice, as does a defender lost in a city that shrinks for it, a rival's city says nothing, nor one we capture; a city we capture stops building as the game starts, and keeps its build at our price with the enhanced rule off; a computer player's capture stops building either way)"
  );

  process.exit(0);
};

const transport = {
  receive: (channel: string, handler: (...args: any[]) => unknown) => {
    if (channel === 'action') {
      actionHandler = handler;
    }

    return () => false;
  },
  receiveOnce: (channel: string, handler: (value: any) => void) => {
    if (channel === 'chooseFromList') {
      pendingChoice = handler;
    }

    return () => {
      pendingChoice = null;
    };
  },
  send: (channel: string, data: any): void => {
    if (channel === 'actionHandled') {
      actionHandled(data);

      return;
    }

    if (channel === 'chooseFromList') {
      const meta = data as ChoiceMeta<any>,
        respond = pendingChoice;

      // `receiveOnce` is registered after the send, so answer on the next tick.
      setTimeout(() =>
        helper!
          .chooseFromList(meta)
          .then((value) => {
            const [choice] = meta
              .choices()
              .filter((choice) => choice.value() === value);

            (pendingChoice ?? respond)!(choice?.id());
          })
          .catch((error) => fail('the helper could not choose', error))
      );

      return;
    }

    if (channel === 'gameNotification') {
      // Sent as `{ hierarchy, objects }`: resolve the notification and the refs in its data.
      const { hierarchy, objects } = JSON.parse(JSON.stringify(data)),
        resolve = (value: any): any =>
          value && typeof value === 'object' && '#ref' in value
            ? objects[value['#ref']]
            : value,
        notification = resolve(hierarchy);

      notificationsSent.push({
        ...notification,
        data: Object.fromEntries(
          Object.entries(notification.data ?? {}).map(([key, value]) => [
            key,
            resolve(value),
          ])
        ),
      });

      return;
    }

    if (channel === 'gameDataPatch') {
      collectObjects(JSON.parse(JSON.stringify(data)));

      return;
    }

    if (channel === 'turnStarted' && !started) {
      started = true;

      setTimeout(() =>
        run().catch((error) => fail('the test could not be played', error))
      );
    }
  },
};

engine.on('engine:start', (): void => {
  new Array(config.players).fill(0).forEach((_, index): void => {
    const player = new Player();

    playerRegistryInstance.register(player);

    if (index === 0) {
      humanPlayer = player;
      helper = new SimpleAIClient(player);

      humanClient = new DataTransferClient(player, transport as any);

      clientRegistryInstance.register(humanClient);

      return;
    }

    clientRegistryInstance.register(new SimpleAIClient(player));
  });
});

engine.setOption('players', config.players);
engine.setOption('height', config.height);
engine.setOption('width', config.width);

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch((error) => fail('failed to load plugins', error));
