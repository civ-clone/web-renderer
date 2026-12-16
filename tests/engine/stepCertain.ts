// Whether a unit's step is certain, as Civ1's rules send it for the page to show the step before its answer or as an
//  attempt (#968), with the civ1 set loaded as a game loads it. Each is checked against the rules' own answer: a certain
//  step is never refused in many tries, and one that isn't is refused in some and made in others. `civ2Units` checks
//  Civ2's.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Horseman, Warrior } from '@civ-clone/civ1-unit/Units';
import { Grassland, Hills, Mountains } from '@civ-clone/civ1-world/Terrains';
import Added from '@civ-clone/core-player/Rules/Added';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Roman } from '@civ-clone/civ1-civilization/Civilizations';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { stepsTried } from './lib/stepsTried';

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
    process.stderr.write('FAIL stepCertain: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  // Grassland, with a column of Hills at x 12 and one of Mountains at x 22.
  class Map extends FillGenerator {
    generate() {
      return Promise.resolve(
        new Array(40 * 40)
          .fill(0)
          .map((value, index) =>
            index % 40 === 12
              ? new Hills()
              : index % 40 === 22
              ? new Mountains()
              : new Grassland()
          )
      );
    }
  }

  const world = await new World(
      new Map(40, 40, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    player = new Player(defaultGame.rules);

  defaultGame.players.register(player);
  defaultGame.playerWorlds.register(
    new PlayerWorld(player, world, defaultGame.rules)
  );

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();
  await import('@civ-clone/ui-rules-civ1');

  player.setCivilization(new Roman());
  defaultGame.rules.process(Added, player);

  const tried = (
    UnitType: typeof Warrior | typeof Horseman,
    x: number,
    moves: number
  ) =>
    stepsTried(UnitType, player, world.get(x, 20), world.get(x + 1, 20), moves);

  expect(
    'onto Grassland, with a move and with a third of one left',
    [tried(Warrior, 5, 1), tried(Warrior, 5, 1 / 3)],
    [
      { certain: [true], made: true, refused: false },
      { certain: [false], made: true, refused: true },
    ]
  );
  expect(
    'onto Hills, with half the moves it costs: always made',
    tried(Warrior, 11, 1),
    { certain: [true], made: true, refused: false }
  );
  expect(
    'onto Mountains, with a third of the moves it costs: not always',
    tried(Warrior, 21, 1),
    { certain: [false], made: true, refused: true }
  );
  expect('and with two thirds: always', tried(Horseman, 21, 2), {
    certain: [true],
    made: true,
    refused: false,
  });

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL stepCertain (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS stepCertain (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL stepCertain: ${error?.stack ?? error}\n`);
  process.exit(1);
});
