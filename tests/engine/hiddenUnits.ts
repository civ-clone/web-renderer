// Units hidden from a player (#2571, Civilization III's submarines), from a real `DataTransferClient`: nothing the page is
//  sent names one, or its stand-in, until a unit of the player's finds it; then it's on its tile, and off it again once
//  nothing finds it. The page's copy is kept by its own `applyDataPatches`.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Battleship,
  Destroyer,
  NuclearSubmarine,
  TacticalNuclear,
} from '@civ-clone/civ3/unit/Units';
import { Contact } from '@civ-clone/civ3/diplomacy/Interactions';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland, Ocean } from '@civ-clone/civ3/world/Terrains';
import { Move } from '@civ-clone/library-unit/Actions/Move';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { Warrior } from '@civ-clone/civ3/unit/Units';
import World from '@civ-clone/core-world/World';
import { addPlayer } from '@civ-clone/civ3/player/lib/addPlayer';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { unknownUnitOf } from '@civ-clone/ui-worker-client/Client/standIns';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
    checks++;

    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    if (a !== e) {
      failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
    }
  },
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL hiddenUnits: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const size = 20;

// Sea, but for a strip of land each player has a unit on, so that neither is out of the game.
class Strip extends FillGenerator {
  generate() {
    return Promise.resolve(
      Array.from({ length: size * size }, (_, index) =>
        index < size ? new Grassland() : new Ocean()
      )
    );
  }
}

const run = async (): Promise<void> => {
  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ3')!
    .load();
  await import('@civ-clone/ui-rules-civ3');

  const { rules, transports } = defaultGame;

  // Two players are put on this world by hand, so it seats nobody and starts no game as it's built.
  rules.unregister(
    rules.getById('civ3-player:world/built/choose-start-tiles')!
  );

  const world = await new World(
      new Strip(size, size, Ocean),
      rules,
      defaultGame.landMasses
    ).build(),
    us = addPlayer(defaultGame, world),
    them = addPlayer(defaultGame, world),
    at = (x: number, y: number): Tile => world.get(x, y),
    put = (Type: any, owner: any, x: number, y: number): Unit =>
      new Type(null, owner, at(x, y), rules, transports),
    ours = defaultGame.playerWorlds.getByPlayer(us);

  // They know each other, and the whole world.
  defaultGame.interactions.register(new Contact(us, them, rules));
  ours.register(
    ...world.tiles().filter((tile) => ours.getByTile(tile) === null)
  );
  put(Warrior, us, 2, 0);
  put(Warrior, them, 10, 0);

  const submarine = put(NuclearSubmarine, them, 10, 10),
    missile = put(TacticalNuclear, them, 10, 10),
    battleship = put(Battleship, us, 7, 10),
    destroyer = put(Destroyer, us, 4, 10),
    hidden = [submarine, missile].flatMap((unit) => [
      unit.id(),
      unknownUnitOf(unit).id(),
    ]);

  (submarine as any).stow(missile);

  const sent: string[] = [],
    handlers = new Map<string, Set<(data: any) => void>>(),
    plain = (value: any) =>
      JSON.parse(JSON.stringify(value?.toPlainObject?.() ?? value ?? null));
  let page: any = { hierarchy: {}, objects: {} };

  const receive = (channel: string, handler: (data: any) => void) => {
      const listening = handlers.get(channel) ?? new Set();

      handlers.set(channel, listening.add(handler));

      return () => listening.delete(handler);
    },
    client = new DataTransferClient(us, {
      receive,
      receiveOnce: (channel: string, handler: (data: any) => void) => {
        const stop = receive(channel, (data) => {
          stop();
          handler(data);
        });

        return stop;
      },
      send: (channel: string, data: any) => {
        const payload = plain(data);

        sent.push(JSON.stringify(payload) ?? '');

        if (channel === 'gameData') {
          page = payload;
        } else if (channel === 'gameDataPatch') {
          applyDataPatches(page, payload, { changed: () => {} } as any);
        }
      },
    } as any),
    // What of the submarine and its missile is in what has been sent since last asked, by id, and how much was sent.
    told = (): [boolean, string[]] => {
      const all = sent.splice(0);

      return [
        all.length > 0,
        hidden.filter((id) => all.some((data) => data.includes(`"${id}"`))),
      ];
    },
    // What the page has on a tile, by type.
    shown = (tile: Tile): string[] => {
      const known = page.objects[ours.getByTile(tile)!.id()];

      return known.units
        .map((unit: any) => page.objects[unit?.['#ref'] ?? unit?.id] ?? unit)
        .map((unit: any) => unit._)
        .sort();
    },
    go = async (unit: Unit, x: number, y: number): Promise<void> => {
      unit.moves().set(unit.movement().value());

      const [move] = unit
        .actions(at(x, y))
        .filter((action) => action instanceof Move);

      unit.action(move);
      await wait(50);
    };

  defaultGame.clients.register(client);
  defaultGame.turn.increment();
  void client.takeTurn();
  await wait(100);
  expect('the turn’s hand-over says nothing of it', told(), [true, []]);

  await go(battleship, 8, 10);
  await go(battleship, 9, 10);
  expect('nor does a ship of ours that comes next to it', told(), [true, []]);

  await go(submarine, 10, 11);
  expect('nor its own move, beside our ship', told(), [true, []]);

  client.refresh();
  await wait(50);
  expect('nor all of it sent again', told(), [true, []]);
  expect('its tile is empty on the page', shown(at(10, 11)), []);

  // One tile is as far as a Destroyer sees.
  await go(destroyer, 5, 11);
  await go(destroyer, 6, 11);
  await go(destroyer, 7, 11);
  await go(destroyer, 8, 11);
  expect('nor a Destroyer still too far off', told(), [true, []]);
  await go(destroyer, 9, 11);
  expect('found, it is on its tile with what it carries', shown(at(10, 11)), [
    'NuclearSubmarine',
    'TacticalNuclear',
  ]);

  await go(destroyer, 8, 11);
  expect('and not once the Destroyer has gone', shown(at(10, 11)), []);

  await go(destroyer, 9, 11);
  expect('found again', shown(at(10, 11)).length, 2);
  await go(submarine, 11, 12);
  expect(
    'it slips away, from the tile it was on and unseen where it goes',
    [shown(at(10, 11)), shown(at(11, 12))],
    [[], []]
  );

  await go(submarine, 10, 11);
  expect('and comes back into sight', shown(at(10, 11)).length, 2);
  destroyer.destroy();
  // Whatever moves next sends it.
  await go(battleship, 9, 9);
  expect('lost with the Destroyer', shown(at(10, 11)), []);

  put(Destroyer, us, 9, 12);
  await go(battleship, 9, 10);
  expect('and found by a new one', shown(at(10, 11)).length, 2);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(`FAIL hiddenUnits\n  ${failures.join('\n  ')}\n`);
    process.exit(1);
  }

  console.log(`PASS hiddenUnits (${checks} checks)`);
  process.exit(0);
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
