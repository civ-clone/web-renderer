// The page is told of workers let go part-way through a turn (#1059).
//
// Where workers on a tile share a job, one given the order can finish it there and then, and the others at it are free
// of it too, though nobody gave them an order. Drives a seeded game with a human `DataTransferClient`, as `terrainJob`
// does: Settlers irrigate a River square, which takes 5 turns' work, and two turns later a second and a third are
// given the same order. The third's finishes it, and all three have to reach the page idle.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import { River } from '@civ-clone/civ1-world/Terrains';
import { Irrigation } from '@civ-clone/civ1-world/TileImprovements';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { Settlers } from '@civ-clone/civ1-unit/Units';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { instance as tileImprovementRegistryInstance } from '@civ-clone/core-tile-improvement/TileImprovementRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { actionHandled, sendAction } from './lib/sendAction';

let humanPlayer: Player | null = null,
  helper: SimpleAIClient | null = null,
  actionHandler: ((action: any) => unknown) | null = null,
  pendingChoice: ((value: any) => void) | null = null,
  passed = false,
  // The turn the first Settlers were given the order.
  orderTurn: number | null = null,
  tile: Tile | null = null;

// The Settlers at the job, in the order they came to it, and whether each patch of one since the last look had it busy.
const settlers: Unit[] = [],
  sent = new Map<string, boolean[]>();

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL sharedWorkClient: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 50));

const irrigated = (): boolean =>
  tileImprovementRegistryInstance
    .getByTile(tile!)
    .some((improvement) => improvement instanceof Irrigation);

const unitAction = (unit: Unit, name: string): Promise<void> => {
  const playerTile = playerWorldRegistryInstance
    .getByPlayer(humanPlayer!)
    .getByTile(unit.tile());

  if (!playerTile) {
    fail(`the player has not seen the tile ${unit.id()} is on`);
  }

  return sendAction(actionHandler!, {
    name: 'ActiveUnit',
    id: unit.id(),
    unitAction: name,
    target: playerTile!.id(),
  }).then(settle);
};

const irrigate = async (unit: Unit): Promise<void> => {
  settlers.push(unit);
  sent.clear();

  await unitAction(unit, 'BuildIrrigation');
};

// What the page last had of each of the Settlers since the last order: busy, idle or nothing.
const lastSent = (): string[] =>
  settlers.map((unit) => {
    const patches = sent.get(unit.id()) ?? [];

    return patches.length === 0
      ? 'nothing'
      : patches[patches.length - 1]
      ? 'busy'
      : 'idle';
  });

const expectSent = (when: string, expected: string[]): void => {
  const actual = lastSent();

  if (String(actual) !== String(expected)) {
    fail(`${when}, the page was sent ${actual}, not ${expected}`);
  }
};

const order = async (): Promise<void> => {
  const first = unitRegistryInstance
    .getByPlayer(humanPlayer!)
    .find((unit) => unit instanceof Settlers);

  if (!first) {
    return fail('the player has no Settlers');
  }

  tile = first.tile();
  tile.setTerrain(new River());
  orderTurn = turnInstance.value();
  await irrigate(first);
  expectSent('ordered', ['busy']);
};

const check = async (): Promise<void> => {
  if (turnInstance.value() < orderTurn! + 2) {
    return;
  }

  // 3 turns' work done: the second makes it 4, and the third 5.
  await irrigate(new Settlers(null, humanPlayer!, tile!));

  if (irrigated()) {
    fail('two Settlers had it done a turn early');
  }

  expectSent('joined by a second', ['busy', 'busy']);

  await irrigate(new Settlers(null, humanPlayer!, tile!));

  if (!irrigated()) {
    fail('the third Settlers did not finish it');
  }

  expectSent('finished by a third', ['idle', 'idle', 'idle']);

  const working = settlers.filter(
    (unit) => unit.busy() !== null || unit.moves().value() > 0
  );

  if (working.length > 0) {
    fail(`${working.length} of the Settlers were not done for the turn`);
  }

  passed = true;
  process.stdout.write(
    'PASS sharedWorkClient (a third Settlers finished the job, and the page was sent all three idle)\n'
  );
  process.exit(0);
};

// The rest of the turn is played by a `SimpleAIClient` for the same player, as in `turnHandover`, so nothing mandatory
//  holds up `EndTurn`. Busy units are left alone.
const endTurn = (): Promise<unknown> =>
  settle()
    .then(() => helper!.takeTurn())
    .then(() => actionHandler!({ name: 'EndTurn' }));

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

    if (channel === 'gameDataPatch') {
      (data as any[]).forEach((patch) =>
        settlers.forEach((unit) => {
          const object = patch[unit.id()]?.value?.objects?.[unit.id()];

          if (object) {
            sent.set(unit.id(), [
              ...(sent.get(unit.id()) ?? []),
              Boolean(object.busy),
            ]);
          }
        })
      );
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

    if (channel !== 'turnStarted') {
      return;
    }

    setTimeout(() =>
      (orderTurn === null ? order() : check())
        .then(endTurn)
        .catch((error) => fail('the turn could not be played', error))
    );
  },
};

engine.on('engine:start', (): void => {
  new Array(config.players).fill(0).forEach((_, index): void => {
    const player = new Player();

    playerRegistryInstance.register(player);

    if (index === 0) {
      humanPlayer = player;
      helper = new SimpleAIClient(player);

      clientRegistryInstance.register(
        new DataTransferClient(player, transport as any)
      );

      return;
    }

    clientRegistryInstance.register(new SimpleAIClient(player));
  });
});

engine.setOption('players', config.players);
engine.setOption('height', config.height);
engine.setOption('width', config.width);

// Nothing keeps the process alive between turns but the engine's own work, so a run that stalls just ends.
process.on('exit', (code: number): void => {
  if (code === 0 && !passed) {
    process.stderr.write(
      `FAIL sharedWorkClient: the game stopped on turn ${turnInstance.value()} before the job was checked\n`
    );
    process.exitCode = 1;
  }
});
process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch((error) => fail('failed to load plugins', error));
