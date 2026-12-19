// A city that changes hands leaves the map the player holds as it is in the game.
//
// - A rival's city the player has seen, captured by another rival, names the capturer as its owner in the map the
//    page holds, which the map draws its colours from (#631). `tests/ui/gameState.ts` checks that a city patch with
//    a new owner redraws its square; this checks that the patch is sent.
// - A unit our captured city supported, away from the city, is disbanded: it is gone from the game, from its square
//    and from our units, in the map the page holds as well (#286).
// - A city we take from a computer player stops building what the computer chose, in the city the page holds as
//    well, so we choose, and what we choose costs our price, not the computer's difficulty-inflated one (#670, #500).
// - A city handed over on a deal, with no capture (#2133), is its new owner's in the page, whether that's a rival or
//    us, with the tiles it works.
//
// Drives a seeded game with a human `DataTransferClient`, as `lostCityCorruption` does, and applies what it sends to
//  an object map with the page's own `applyDataPatches`.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import BuildItem from '@civ-clone/core-city-build/BuildItem';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import City from '@civ-clone/core-city/City';
import DataObject from '@civ-clone/core-data-object/DataObject';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import { Settlers, Warrior } from '@civ-clone/civ1-unit/Units';
import Tile from '@civ-clone/core-world/Tile';
import WorkedTile from '@civ-clone/core-city/WorkedTile';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import { Chieftain } from '@civ-clone/civ1-difficulty/Difficulties';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityGrowthRegistryInstance } from '@civ-clone/core-city-growth/CityGrowthRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as gameDifficultyRegistryInstance } from '@civ-clone/core-difficulty/GameDifficultyRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { instance as workedTileRegistryInstance } from '@civ-clone/core-city/WorkedTileRegistry';
import { unknownPlayerOf } from '@civ-clone/ui-worker-client/Client/standIns';
import { actionHandled, sendAction } from './lib/sendAction';

let started = false,
  checks = 0,
  humanPlayer: Player | null = null,
  humanClient: DataTransferClient | null = null,
  helper: SimpleAIClient | null = null,
  actionHandler: ((action: any) => unknown) | null = null,
  pendingChoice: ((value: any) => void) | null = null;

// The map the page holds, as `GameState` keeps it.
const objectMap: ObjectMap = { hierarchy: {}, objects: {} };

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL capturedCityMap: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const check = (condition: boolean, reason: string): void => {
  checks++;

  if (!condition) {
    fail(reason);
  }
};

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 50));

// The UI can't ask for a flush, but the engine sends whatever is queued at the end of every action and turn.
const flush = async (): Promise<void> => {
  humanClient!.flush();

  await settle();
};

const held = (id: string | undefined): any =>
  id === undefined ? undefined : objectMap.objects[id];

const ref = (value: any): string | undefined => value?.['#ref'] ?? value?.id;

// The square as the page holds it.
const heldTile = (tile: Tile): any =>
  held(
    playerWorldRegistryInstance.getByPlayer(humanPlayer!).getByTile(tile)?.id()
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

  const [firstRival, secondRival] = playerRegistryInstance
    .entries()
    .filter((player) => player !== humanPlayer);

  if (!secondRival) {
    fail('the game needs two rivals');
  }

  // A rival's city we have seen, taken by another rival (#631).
  const theirs = new City(firstRival, site(capital.tile()), 'Theirs');

  growTo(theirs, 3);
  playerWorldRegistryInstance
    .getByPlayer(humanPlayer!)
    .register(...theirs.tile().getSurroundingArea(1).entries());
  await flush();

  const seen = heldTile(theirs.tile());

  check(seen !== undefined, "the rival's city's square never reached the page");
  check(
    ref(held(ref(seen.city))?.player) === unknownPlayerOf(firstRival).id(),
    "the page doesn't hold the rival's city as its founder's before the capture"
  );

  theirs.capture(secondRival);
  await flush();

  check(theirs.player() === secondRival, "the rival's city was not captured");
  const heldOwner = ref(held(ref(heldTile(theirs.tile()).city))?.player);

  check(
    heldOwner === unknownPlayerOf(secondRival).id(),
    `the page holds the captured city as ${heldOwner}'s, not its capturer's (${unknownPlayerOf(
      secondRival
    ).id()}; its founder is ${unknownPlayerOf(firstRival).id()})`
  );

  // A unit one of our cities supports, away from it, disbanded when the city is taken (#286).
  const ours = new City(humanPlayer!, site(capital.tile()), 'Ours');

  growTo(ours, 3);

  const away = ours
      .tile()
      .getNeighbours()
      .find((tile) => tile.isLand())!,
    supported = new Warrior(ours, humanPlayer!, away);

  playerWorldRegistryInstance
    .getByPlayer(humanPlayer!)
    .register(...ours.tile().getSurroundingArea(1).entries());
  await flush();

  check(
    (heldTile(away)?.units ?? []).some(
      (unit: any) => ref(unit) === supported.id()
    ),
    "the supported unit's square never reached the page with the unit on it"
  );
  check(
    (held(humanPlayer!.id())?.units ?? []).some(
      (unit: any) => ref(unit) === supported.id()
    ),
    'the page never listed the supported unit among ours'
  );

  ours.capture(firstRival);
  await flush();

  check(ours.player() === firstRival, 'our city was not captured');
  check(supported.destroyed(), "the captured city's unit was not disbanded");
  check(
    !unitRegistryInstance.getByTile(away).includes(supported),
    'the disbanded unit is still on its square'
  );
  check(
    !(heldTile(away)?.units ?? []).some(
      (unit: any) => ref(unit) === supported.id()
    ),
    'the page still draws the disbanded unit on its square'
  );
  check(
    !(held(humanPlayer!.id())?.units ?? []).some(
      (unit: any) => ref(unit) === supported.id()
    ),
    'the page still lists the disbanded unit among ours'
  );

  // Handed over, as a deal does it: no `Captured` rule runs, and the engine says only this.
  const given = new City(firstRival, site(capital.tile()), 'Given'),
    handOver = async (to: Player, also = (): void => {}): Promise<void> => {
      const from = given.player();

      given.transfer(to);
      also();
      engine.emit('city:transferred', given, to, from);
      await flush();
    },
    listed = (): boolean =>
      (held(humanPlayer!.id())?.cities ?? []).some(
        (city: any) => ref(city) === given.id()
      ),
    // Two away, as one beside the city goes with it.
    worked = given
      .tiles()
      .entries()
      .find(
        (tile) =>
          tile.distanceFrom(given.tile()) >= 2 &&
          !workedTileRegistryInstance.getByTile(tile)
      )!;

  playerWorldRegistryInstance
    .getByPlayer(humanPlayer!)
    .register(...given.tiles().entries());
  workedTileRegistryInstance.register(new WorkedTile(worked, given));
  await flush();

  const holders = (): (string | undefined)[] => [
    ref(held(ref(heldTile(given.tile()).city))?.player),
    ref(held(ref(heldTile(worked).workedBy))?.player),
  ];

  check(
    !listed() &&
      holders().every((id) => id === unknownPlayerOf(firstRival).id()),
    `the page doesn't hold the rival's city, and the tile it works, as theirs before it's given (${holders()})`
  );

  // Between two rivals, we only see whose it is.
  await handOver(secondRival);
  check(
    !listed() &&
      ref(held(ref(heldTile(given.tile()).city))?.player) ===
        unknownPlayerOf(secondRival).id(),
    'the page misses a city one rival gives another'
  );

  // What a hand-over has to send again: the tiles beside the city, where its units may stand, and our other cities,
  //  whose corruption it may change.
  const beside = given.tile().getNeighbours()[0],
    stale = { '#ref': 'stale' };

  heldTile(beside).units = [stale];
  held(capital.id()).name = 'stale';

  await handOver(humanPlayer!);
  check(
    !(heldTile(beside).units ?? []).some((unit: any) => ref(unit) === 'stale'),
    "the tiles beside a city we're given weren't sent again"
  );
  check(
    held(capital.id()).name === capital.name(),
    "our other cities weren't sent again with a city we're given"
  );
  check(
    ref(heldTile(worked).workedBy) === given.id(),
    'the tile a city we were given works still names its stand-in'
  );
  check(listed(), "the page doesn't list the city we were given among ours");
  check(
    holders().every((id) => id === humanPlayer!.id()),
    `the page holds the city we were given, or the tile it works, as ${holders()}'s`
  );

  // Away from it, so it stays ours, with a new home that nothing else tells the page.
  const homed = new Warrior(given, humanPlayer!, beside);

  await flush();
  await handOver(secondRival, () => homed.setCity(capital));
  check(
    ref(held(homed.id())?.city) === capital.id(),
    `the page homes a unit we kept in ${ref(
      held(homed.id())?.city
    )}, not in the city it now has`
  );
  check(
    ref(heldTile(worked).workedBy) !== given.id(),
    'the tile a city we gave works still names it as ours'
  );
  check(!listed(), 'the page still lists the city we gave among ours');
  check(
    holders().every((id) => id === unknownPlayerOf(secondRival).id()),
    `the page holds the city we gave, or the tile it works, as ${holders()}'s`
  );

  // A computer's city captured part way through a build, on a level where the computer pays more (#670, #500). The
  //  difficulty isn't set back, so this stays the last scenario or one added after it runs on Chieftain.
  gameDifficultyRegistryInstance.set(Chieftain);

  const taken = new City(firstRival, site(capital.tile()), 'Taken'),
    takenBuild = cityBuildRegistryInstance.getByCity(taken);

  growTo(taken, 3);
  takenBuild.build(Warrior);

  // What a Warrior costs in a city of ours.
  const computerCost = takenBuild.cost().value(),
    playerCost = new BuildItem(Warrior, capital).cost().value();

  check(
    computerCost > playerCost,
    `the computer doesn't pay more on Chieftain (${computerCost} against our ${playerCost})`
  );

  // One we have seen, so the page holds the city before it changes hands.
  playerWorldRegistryInstance
    .getByPlayer(humanPlayer!)
    .register(...taken.tile().getSurroundingArea(1).entries());
  await flush();

  check(
    held(ref(heldTile(taken.tile())?.city)) !== undefined,
    "the computer's city never reached the page before the capture"
  );

  taken.capture(humanPlayer!);
  await flush();

  check(
    takenBuild.building() === null,
    `the captured city carries on building the computer's ${
      takenBuild.building()?.item().name
    }`
  );

  const heldBuild = (): any => held(ref(held(taken.id())?.build));

  check(
    heldBuild() !== undefined,
    'the page holds no build for the captured city'
  );
  check(
    !heldBuild()?.building,
    'the page still shows the captured city building what the computer chose'
  );

  // Our choice, through the action the page sends, which only a city with nothing to build offers: at our price.
  //  The Production box reads the build's cost; the item carries its own.
  await sendAction(actionHandler!, {
    name: 'CityBuild',
    id: takenBuild.id(),
    chosen: 'Warrior',
  }).then(settle);
  await flush();

  check(
    takenBuild.building()?.item() === Warrior,
    'choosing a Warrior in the captured city did nothing'
  );

  const valueOf = (value: any): unknown =>
      held(ref(value))?.value ?? value?.value,
    heldCost = valueOf(heldBuild()?.cost),
    heldItemCost = valueOf(held(ref(heldBuild()?.building))?.cost);

  check(
    heldCost === playerCost && heldItemCost === playerCost,
    `the page holds our Warrior in the captured city at ${heldCost} (the item at ${heldItemCost}), not our ${playerCost} (the computer's is ${computerCost})`
  );

  console.log(
    `PASS capturedCityMap (${checks} checks: a captured city is drawn as its new owner's, the units it supported leave the map, and it stops building what its old owner chose)`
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

    // Round-tripped, as `postMessage` would.
    if (channel === 'gameData') {
      Object.assign(
        objectMap,
        JSON.parse(
          JSON.stringify(
            data instanceof DataObject ? data.toPlainObject() : data
          )
        )
      );

      return;
    }

    if (channel === 'gameDataPatch') {
      applyDataPatches(objectMap, JSON.parse(JSON.stringify(data)), {
        changed: () => {},
      });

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
  new Array(Math.max(config.players, 3)).fill(0).forEach((_, index): void => {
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

engine.setOption('players', Math.max(config.players, 3));
engine.setOption('height', config.height);
engine.setOption('width', config.width);

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch((error) => fail('failed to load plugins', error));
