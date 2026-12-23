// A ship, or a unit beside a city with no units in it, makes contact with Civ1 Enhanced's "contact by any unit" on, and
//  not with it off, as in the original (#1811, #1916). With the Civ1 Enhanced set loaded, the set switched as the worker
//  switches a New Game's choice, and the person's units ordered to move as the worker orders them.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import '@civ-clone/ui-worker-client/Game';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import { Trireme, Warrior } from '@civ-clone/civ1-unit/Units';
import { Grassland, Ocean } from '@civ-clone/civ1-world/Terrains';
import { CONTACT_BY_ANY_UNIT } from '@civ-clone/civ1-enhanced/RuleSets';
import City from '@civ-clone/core-city/City';
import Contact from '@civ-clone/base-diplomacy-interaction-contact/Contact';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Move } from '@civ-clone/civ1-unit/Actions';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import { applyRuleSets } from '@civ-clone/ui-worker-client/lib/ruleSets';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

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
    process.stderr.write(
      'FAIL contactByAnyUnit: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  const world = await new World(
    new FillGenerator(40, 40, Grassland),
    defaultGame.rules,
    defaultGame.landMasses
  ).build();

  // The sea, east of x = 20.
  for (let x = 20; x < 40; x++) {
    for (let y = 0; y < 40; y++) {
      world.get(x, y).setTerrain(new Ocean());
    }
  }

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1-enhanced')!
    .load();

  const add = (player: Player): Player => {
      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );

      return player;
    },
    us = add(new Player(defaultGame.rules));

  us.setCivilization(new Roman());

  // A player not met yet, for each case.
  const them = (): Player => {
      const player = add(new Player(defaultGame.rules));

      player.setCivilization(new Greek());

      return player;
    },
    move = (unit: Unit, x: number, y: number): boolean => {
      const to = world.get(x, y),
        action = unit.actions(to).find((action) => action instanceof Move);

      if (action === undefined) {
        return false;
      }

      unit.action(action);

      return unit.tile() === to;
    },
    inContact = (other: Player): boolean =>
      defaultGame.interactions
        .getByPlayers(us, other)
        .some((interaction) => interaction instanceof Contact),
    // Our unit moves up beside theirs, or beside their empty city.
    cases = (y: number) => {
      const ashore = them(),
        walled = them();

      new Warrior(null, ashore, world.get(19, y), defaultGame.rules);

      const ship = new Trireme(null, us, world.get(21, y), defaultGame.rules),
        warrior = new Warrior(null, us, world.get(8, y), defaultGame.rules);

      ship.moves().set(3);
      warrior.moves().set(1);
      new City(walled, world.get(10, y), `City-${y}`, defaultGame.rules);

      return [
        [move(ship, 20, y), inContact(ashore)],
        [move(warrior, 9, y), inContact(walled)],
      ];
    };

  expect(
    'the option is on to start with',
    defaultGame.ruleSets.state(CONTACT_BY_ANY_UNIT),
    'on'
  );
  expect(
    'on: a ship beside their unit, and a unit beside their empty city, make contact',
    cases(5),
    [
      [true, true],
      [true, true],
    ]
  );

  applyRuleSets([{ id: CONTACT_BY_ANY_UNIT, value: false }]);

  expect('off: neither makes contact, as in the original', cases(15), [
    [true, false],
    [true, false],
  ]);

  finished = true;
};

run().then(
  () => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL contactByAnyUnit (${
          failures.length
        } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS contactByAnyUnit (${checks} checks)\n`);
    process.exit(0);
  },
  (error) => {
    process.stderr.write(`FAIL contactByAnyUnit: ${error?.stack ?? error}\n`);
    process.exit(1);
  }
);
