// A computer player's Marines attack from their ship, by the real Civ2 rules (#2109): the civ2 set loaded as a game loads
//  it, and the computer players' own strategies given the units' turns.
//
// - beside a coast held all along, the ship wakes its Marines and not its Riflemen, and stays for them;
// - each Marine attacks once a turn, from the ship, until the city is empty, and then one takes it;
// - at peace they stay asleep.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Grassland, Ocean } from '@civ-clone/civ2-world/Terrains';
import {
  Marine,
  Rifleman,
  Transport,
  Warrior,
} from '@civ-clone/civ2-unit/Units';
import {
  createStrategies,
  dependenciesFor,
} from '@civ-clone/simple-ai-client/registerStrategies';
import { Babylonian, Roman } from '@civ-clone/civ2-civilization/Civilizations';
import ActiveUnit from '@civ-clone/base-player-action-active-unit/ActiveUnit';
import Added from '@civ-clone/core-player/Rules/Added';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import { Despotism } from '@civ-clone/civ2-government/Governments';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Peace } from '@civ-clone/library-diplomacy/Declarations';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import StrategyRegistry from '@civ-clone/core-strategy/StrategyRegistry';
import Unit from '@civ-clone/core-unit/Unit';
import { Unload } from '@civ-clone/library-unit/Actions';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import pluginSets from '../../src/js/pluginSets';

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
    process.stderr.write('FAIL civ2Marines: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

type Ship = Unit & { stow(unit: Unit): boolean; cargo(): Unit[] };

const run = async (): Promise<void> => {
  // All sea but for an island at x 20-24, y 10-14, and the computer player's own at x 5-9, y 10-14.
  class Map extends FillGenerator {
    generate() {
      return Promise.resolve(
        new Array(60 * 40).fill(0).map((value, index) => {
          const x = index % 60,
            y = Math.floor(index / 60);

          return y >= 10 &&
            y <= 14 &&
            ((x >= 20 && x <= 24) || (x >= 5 && x <= 9))
            ? new Grassland()
            : new Ocean();
        })
      );
    }
  }

  const { cityGrowth, clients, interactions, rules, turn, units } = defaultGame,
    world = await new World(
      new Map(40, 60, Grassland),
      rules,
      defaultGame.landMasses
    ).build(),
    addPlayer = () => {
      const player = new Player(rules);

      defaultGame.players.register(player);
      clients.register(new Client(player));

      const known = new PlayerWorld(player, world, rules);

      known.register(...world.tiles());
      defaultGame.playerWorlds.register(known);

      return player;
    },
    us = addPlayer(),
    them = addPlayer();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2')!
    .load();

  // What a game sets a player up with: its research, government, treasury and rates.
  [us, them].forEach((player, index) => {
    player.setCivilization([new Roman(), new Babylonian()][index]!);

    if (defaultGame.playerResearch.getBy('player', player).length === 0) {
      rules.process(Added, player);
    }

    defaultGame.playerGovernments.getByPlayer(player).set(new Despotism());
  });

  // With the rules in: they give a city its tiles, its growth and its build.
  const addCity = (player: Player, x: number, y: number, name: string): City =>
    new City(player, world.get(x, y), name, rules);

  addCity(us, 9, 12, 'Home');
  addCity(them, 24, 12, 'Capital');

  const target = addCity(them, 20, 12, 'Target');

  // Three people: a city of 1 is destroyed when it's captured.
  cityGrowth.getByCity(target).grow();
  cityGrowth.getByCity(target).grow();

  const strategies = new StrategyRegistry();

  strategies.register(...createStrategies(dependenciesFor(defaultGame)));

  const add = <T extends Unit>(
      UnitType: new (...args: any[]) => T,
      player: Player,
      x: number,
      y: number
    ): T => {
      const unit = new UnitType(null, player, world.get(x, y), rules);

      if (!units.includes(unit)) {
        units.register(unit);
      }

      return unit;
    },
    // Every square of their island beside the ship is held: the city by two Warriors, the two beside it by one each.
    guards = [
      [20, 11],
      [20, 12],
      [20, 12],
      [20, 13],
    ].map(([x, y]) => add(Warrior, them, x, y)),
    ship = add(Transport, us, 19, 12) as unknown as Ship,
    aboard = [Marine, Marine, Rifleman].map((UnitType) => {
      const unit = add(UnitType as any, us, 19, 12) as Unit;

      ship.stow(unit);

      return unit;
    }),
    [first, second, rifleman] = aboard,
    startTurn = () => {
      turn.increment();

      [ship as unknown as Unit, ...aboard]
        .filter((unit) => !unit.destroyed())
        .forEach((unit) => unit.moves().set(unit.movement().value()));
      aboard.forEach((unit) => unit.setActive(false));
      (ship as unknown as Unit).setActive(true);
    },
    take = (unit: unknown) =>
      strategies.attempt(new ActiveUnit(us, unit as Unit) as any),
    atCity = () => units.getByTile(target.tile()),
    // Who fought each battle: its loser and its winner.
    fought: Unit[] = [],
    standing = () => guards.filter((unit) => !unit.destroyed()).length;

  defaultGame.engine.on('unit:defeated', (loser: Unit, winner: Unit) =>
    fought.push(loser, winner)
  );

  // At peace.
  const peace = new Peace(us, them, rules);

  interactions.register(peace);
  startTurn();
  await take(ship);

  expect(
    'at peace, no one aboard is woken to attack',
    aboard.map((unit) => unit.active()),
    [false, false, false]
  );
  expect('and nothing is lost', standing(), 4);

  interactions.unregister(peace);
  (ship as unknown as Unit).setTile(world.get(19, 12));
  aboard.forEach((unit) => unit.setTile(world.get(19, 12)));

  // At war, until the city is taken.
  startTurn();
  await take(ship);

  expect(
    'the ship wakes its Marines, and not its Riflemen',
    aboard.map((unit) => unit.active()),
    [true, true, false]
  );

  const turnsTaken: number[] = [];
  // What a second go in the same turn won, their moves given back.
  let again: number | null = null;

  for (let turns = 0; turns < 8 && target.player() !== us; turns++) {
    if (turns > 0) {
      startTurn();
      await take(ship);
    }

    const before = standing();

    for (const marine of [first, second]) {
      if (marine.active() && !marine.destroyed()) {
        await take(marine);
      }
    }

    turnsTaken.push(before - standing());

    // `Unload` gives everyone aboard their moves back, and wakes them, so only the computer player's own rule stops a
    //  Marine attacking twice (simple-ai-client's `hasAssaulted`).
    const survivors = [first, second].filter(
      (marine) =>
        !marine.destroyed() &&
        marine.tile() === (ship as unknown as Unit).tile()
    );

    if (again === null && survivors.length > 0 && standing() > 0) {
      const held = standing(),
        [unload] = (ship as unknown as Unit)
          .actions()
          .filter((action) => action instanceof Unload);

      (ship as unknown as Unit).action(unload!);

      expect(
        'unloading gives them their moves back',
        survivors.every(
          (marine) => marine.active() && marine.moves().value() > 0
        ),
        true
      );

      for (const marine of survivors) {
        await take(marine);
      }

      again = held - standing();
    }

    await take(ship);

    expect(
      `turn ${turns + 1}: the ship stays beside the city`,
      (ship as unknown as Unit).tile() === world.get(19, 12),
      true
    );
  }

  expect(
    'no more than one battle each a turn',
    turnsTaken.every((won) => won <= 2),
    true
  );
  expect('nor another with their moves given back', again, 0);
  expect('the city is theirs no longer', target.player() === us, true);
  expect(
    'its defenders are gone',
    [
      atCity().length > 0,
      atCity().filter((unit) => unit.player() === them).length,
    ],
    [true, 0]
  );
  expect(
    'a Marine took it, off the ship',
    [first, second].some((marine) => marine.tile() === target.tile()),
    true
  );
  expect(
    'the Marines fought, and the Riflemen nobody',
    [
      [first, second].some((marine) => fought.includes(marine)),
      fought.includes(rifleman),
    ],
    [true, false]
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL civ2Marines (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(
    `PASS civ2Marines (${checks} checks; guards beaten by turn: ${turnsTaken.join(
      ', '
    )})\n`
  );
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ2Marines: ${error?.stack ?? error}\n`);
  process.exit(1);
});
