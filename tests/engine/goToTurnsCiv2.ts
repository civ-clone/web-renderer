// About how many turns a GoTo would take (#2290) under Civ2's rules, which decide a step a unit is short of moves for
//  differently from Civ1's (`goToTurns`): one that hasn't moved this turn always gets there, and one that has gets
//  there with a chance of its remaining moves over the cost. With the civ2 set loaded as a game loads it, on a world of
//  Grassland the player knows all of.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Grassland, Mountains } from '@civ-clone/civ2-world/Terrains';
import { Horseman, Warrior } from '@civ-clone/civ2-unit/Units';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Road } from '@civ-clone/civ2-world/TileImprovements';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { Roman } from '@civ-clone/civ2-civilization/Civilizations';
import Added from '@civ-clone/core-player/Rules/Added';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { goToTurns } from '@civ-clone/ui-worker-client/lib/goToTurns';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { registries } from '@civ-clone/ui-worker-client/Client/registries';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL goToTurnsCiv2: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(20, 20, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    us = new Player(defaultGame.rules),
    playerWorld = new PlayerWorld(us, world, defaultGame.rules);

  defaultGame.players.register(us);
  defaultGame.playerWorlds.register(playerWorld);

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2')!
    .load();

  us.setCivilization(new Roman());
  defaultGame.rules.process(Added, us);

  // The whole map is known, so nothing on the way is priced as unknown.
  playerWorld.register(
    ...world
      .tiles()
      .filter((tile: Tile) => playerWorld.getByTile(tile) === null)
  );

  const turns = (unit: Unit, to: Tile) =>
      goToTurns(unit, to, registries.pathFinders, registries.rules),
    warrior = (x: number, y: number) =>
      new Warrior(null, us, world.get(x, y), defaultGame.rules),
    horseman = (x: number, y: number) =>
      new Horseman(null, us, world.get(x, y), defaultGame.rules);

  expect(
    'three steps of Grassland with one move a turn',
    turns(warrior(2, 2), world.get(5, 2)),
    3
  );

  world.get(4, 4).setTerrain(new Mountains());

  expect(
    "a Warrior's whole move onto Mountains: a unit that hasn't moved always gets there",
    turns(warrior(3, 4), world.get(4, 4)),
    1
  );

  world.get(4, 10).setTerrain(new Mountains());

  // A step of Grassland leaves one move of two, which gets it onto Mountains (3) one time in three under Civ2: its turn
  //  ends trying, and it gets there the next, unmoved. Under Civ1 it's two times in three, and this turn.
  expect(
    "a Horseman's step onto Mountains with one of its two moves left, next turn",
    turns(horseman(2, 10), world.get(4, 10)),
    2
  );

  world.get(4, 12).setTerrain(new Mountains());
  [2, 3].forEach((x) =>
    defaultGame.tileImprovements.register(new Road(world.get(x, 12)))
  );

  expect(
    'onto Mountains after a road step: two thirds of a move gets there two times in nine, so next turn',
    turns(warrior(2, 12), world.get(4, 12)),
    2
  );

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL goToTurnsCiv2: ${
        failures.length
      } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
    );
    process.exitCode = 1;
  } else {
    console.log(`PASS goToTurnsCiv2 (${checks} checks)`);
  }

  finished = true;
};

run().catch((error) => {
  process.stderr.write(`FAIL goToTurnsCiv2: ${error?.stack ?? error}\n`);
  process.exitCode = 1;
});
