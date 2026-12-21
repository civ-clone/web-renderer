// What a Civ1 game's cities send of what each tile in their radius yields them (`squareYields`): nothing in a game
//  without a `CityTileYield` rule, its first data and its patches as they always were; and, once a plugin brings one
//  mid-game (a golden age's, say), every one of the player's cities goes again with what each tile yields it through
//  that rule, once, and with every change after.
//
// Drives a seeded game of the default set with a human `DataTransferClient`, as `cityNews` does.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import City from '@civ-clone/core-city/City';
import CityTileYield from '@civ-clone/core-city/Rules/CityTileYield';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Effect from '@civ-clone/core-rule/Effect';
import Player from '@civ-clone/core-player/Player';
import Production from '@civ-clone/base-terrain-yield-production/Production';
import { Settlers } from '@civ-clone/civ1-unit/Units';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Tile from '@civ-clone/core-world/Tile';
import Yield from '@civ-clone/core-yield/Yield';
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
  // Every city the first data and the patches sent since `clear()`.
  citiesSent: any[] = [];

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL civ1TileYields: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 50));

const collectCities = (value: any): void => {
  if (value === null || typeof value !== 'object') {
    return;
  }

  if (value._ === 'City') {
    citiesSent.push(value);
  }

  Object.values(value).forEach(collectCities);
};

const flush = (): void => humanClient!.flush();

const clear = (): void => {
  flush();
  citiesSent = [];
};

const sentOf = (city: City): any[] =>
  citiesSent.filter((sent) => sent.id === city.id());

const shields = (yields: { _: string; value: number }[]): number =>
  yields
    .filter(({ _ }) => _ === 'Production')
    .reduce((total, { value }) => total + value, 0);

const ownShields = (tile: Tile, player: Player): number =>
  shields(
    tile.yields(player).map((tileYield) => ({
      _: tileYield.constructor.name,
      value: tileYield.value(),
    }))
  );

const run = async (): Promise<void> => {
  expect(
    'without a rule, the first data has no city with what its tiles yield it',
    citiesSent.filter((sent) => 'squareYields' in sent).length,
    0
  );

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

  flush();

  const [capital] = cityRegistryInstance.getByPlayer(humanPlayer!);

  if (!capital) {
    fail('the starting Settlers could not found a city');
  }

  expect(
    'without a rule, a city founded goes as it always has',
    [
      sentOf(capital).length > 0,
      sentOf(capital).some((sent) => 'squareYields' in sent),
    ],
    [true, false]
  );

  clear();

  // A plugin's rule, mid-game: a shield more on every tile that gives one, as a golden age gives.
  ruleRegistryInstance.register(
    new CityTileYield(
      'test:city/tile-yield/one-more',
      new Effect((city: City, tile: Tile, yields: Yield[]): void =>
        yields
          .filter((tileYield) => tileYield instanceof Production)
          .filter((tileYield) => tileYield.value() > 0)
          .forEach((tileYield) => tileYield.add(1, 'test'))
      )
    )
  );

  flush();

  const [sent] = sentOf(capital),
    tiles = capital.tiles().entries(),
    givesShields = tiles.find((tile) => ownShields(tile, humanPlayer!) > 0);

  expect(
    "once a rule comes, the player's city goes again, with every tile in its radius",
    [sent !== undefined, sent?.squareYields?.length],
    [true, tiles.length]
  );

  if (givesShields === undefined) {
    fail('no tile around the capital gives a shield');
  }

  expect(
    'each with what it yields the city through the rule',
    shields(
      sent.squareYields.find(
        ({ x, y }: { x: number; y: number }) =>
          x === givesShields!.x() && y === givesShields!.y()
      ).yields
    ),
    ownShields(givesShields!, humanPlayer!) + 1
  );

  clear();
  flush();

  expect('and only once', sentOf(capital).length, 0);

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ1TileYields (${failures.length} of ${checks} checks)\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ1TileYields (${checks} checks)\n`);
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

    if (channel === 'gameData' || channel === 'gameDataPatch') {
      collectCities(JSON.parse(JSON.stringify(data)));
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
