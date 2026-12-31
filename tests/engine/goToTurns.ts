// About how many turns a GoTo would take (#2290), as the worker answers the unit menu's Go to row, with the civ1 set
//  loaded as a game loads it, on a world of Grassland the player knows all of:
//
// - three steps with a whole move each turn take 3 turns, and 1 along a road;
// - a unit with no moves left counts from next turn; one with a move of two left counts this turn;
// - a step a unit is short of moves for is entered this turn when that's more likely than not, and otherwise tried
//   again next turn;
// - a step still unlikely with a whole turn's moves takes the turns it does on average;
// - a rival's unit or city at the end stops the unit a tile short (#2294), as its GoTo does, so the turns are to there;
// - there's no route onto the sea for a land unit;
// - the worker answers only for the player's own unit and a tile the player knows, and a search that fails leaves the
//   row bare rather than failing the request.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Grassland, Mountains, Ocean } from '@civ-clone/civ1-world/Terrains';
import { Horseman, Warrior } from '@civ-clone/civ1-unit/Units';
import City from '@civ-clone/core-city/City';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Road } from '@civ-clone/civ1-world/TileImprovements';
import ShortStepChance from '@civ-clone/core-world-path/Rules/ShortStepChance';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { Roman } from '@civ-clone/civ1-civilization/Civilizations';
import Added from '@civ-clone/core-player/Rules/Added';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { goToTurns } from '@civ-clone/ui-worker-client/lib/goToTurns';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { registries } from '@civ-clone/ui-worker-client/Client/registries';
import { registerRequests } from '@civ-clone/ui-worker-client/Client/requests';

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
    process.stderr.write('FAIL goToTurns: stopped before the checks ran\n');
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
    .sets.find(({ id }) => id === 'civ1')!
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

  const spent = warrior(2, 6);

  spent.moves().set(0);

  expect(
    'the same with no moves left this turn, counted from the next',
    turns(spent, world.get(5, 6)),
    3
  );

  const partSpent = horseman(2, 8);

  partSpent.moves().set(1);

  expect(
    'a Horseman with one of its two moves left: one step this turn, two the next',
    turns(partSpent, world.get(5, 8)),
    2
  );

  [2, 3, 4, 5].forEach((x) =>
    defaultGame.tileImprovements.register(new Road(world.get(x, 4)))
  );

  expect(
    'three steps along a road in one turn',
    turns(warrior(2, 4), world.get(5, 4)),
    1
  );

  world.get(4, 10).setTerrain(new Mountains());

  // A step of Grassland leaves a move; Mountains cost 3, and with one move a Civ1 unit gets there two times in three
  //  (`remaining / (cost × ½)`).
  expect(
    "a Horseman's step onto Mountains with one move left, entered this turn",
    turns(horseman(2, 10), world.get(4, 10)),
    1
  );

  // A road step leaves a Warrior two thirds of its move, which gets it onto Mountains four times in nine: its turn ends
  //  trying, and it gets there the next with the whole move.
  world.get(4, 12).setTerrain(new Mountains());
  [2, 3].forEach((x) =>
    defaultGame.tileImprovements.register(new Road(world.get(x, 12)))
  );

  const roadFirst = warrior(2, 12);

  expect(
    'onto Mountains after a road step: unlikely with two thirds of a move, so next turn',
    turns(roadFirst, world.get(4, 12)),
    2
  );

  world.get(10, 14).setTerrain(new Ocean());

  expect(
    'no route onto the sea for a land unit',
    turns(warrior(8, 14), world.get(10, 14)),
    null
  );

  // No shipped rule leaves a step this unlikely with a whole turn's moves: a fixture's, one time in five. A turn onto the
  //  Grassland, then five on average onto the Mountains.
  expect(
    "a step still unlikely with a whole turn's moves takes the turns it does on average",
    goToTurns(warrior(2, 10), world.get(4, 10), registries.pathFinders, {
      process: (Type: unknown, ...args: unknown[]) =>
        Type === ShortStepChance
          ? [0.2]
          : (registries.rules.process as any)(Type, ...args),
    } as never),
    6
  );

  // A rival's unit, then a rival's city, at the end of the way (#2294).
  const rival = new Player(defaultGame.rules);

  defaultGame.players.register(rival);
  defaultGame.playerWorlds.register(
    new PlayerWorld(rival, world, defaultGame.rules)
  );
  new Warrior(null, rival, world.get(14, 2), defaultGame.rules);
  new City(rival, world.get(14, 6), 'Rome', defaultGame.rules);

  const beside = [
      ["a rival's unit", 2],
      ["a rival's city", 6],
    ] as const,
    tired = warrior(12, 2);

  beside.forEach(([what, y]) =>
    expect(
      `to ${what} three steps away: the two turns to the tile beside it`,
      turns(warrior(11, y), world.get(14, y)),
      2
    )
  );

  tired.moves().set(0);
  expect(
    'a unit with no moves left stops beside it too, and is left with none',
    [turns(tired, world.get(14, 2)), tired.moves().value()],
    [1, 0]
  );

  const ownPost = warrior(14, 10);

  expect(
    "to a tile one of the player's own units is on: all the way",
    turns(warrior(12, 10), ownPost.tile()),
    2
  );

  // Over the transport, as the page asks (#2290).
  const handlers: {
      [channel: string]: (data: unknown, meta: object) => unknown;
    } = {},
    replies: unknown[][] = [],
    them = new Player(defaultGame.rules),
    theirWorld = new PlayerWorld(them, world, defaultGame.rules),
    ours = warrior(2, 16),
    hidden = world.get(6, 16),
    units: Unit[] = [ours],
    context = (pathFinders = registries.pathFinders) =>
      ({
        units: {
          getBy: (_key: string, id: unknown) =>
            units.filter((unit) => unit.id() === id),
          getByTile: (tile: Tile) => defaultGame.units.getByTile(tile),
        },
        view: {
          owns: (player: Player) => player === us,
          sees: () => true,
          world: () =>
            playerWorld
              .entries()
              .filter((playerTile) => playerTile.tile() !== hidden),
        },
        pathFinders,
        rules: registries.rules,
      } as never),
    transport = {
      receive: (
        channel: string,
        handler: (data: unknown, meta: object) => unknown
      ) => {
        handlers[channel] = handler;

        return () => {};
      },
      reply: (...args: unknown[]) => replies.push(args),
      send: (...args: unknown[]) => replies.push(args),
    },
    asked = (unit: Unit, tile: Tile): unknown => {
      replies.length = 0;
      // The page knows a tile by its `PlayerTile`, as the map sends it.
      handlers.goToTurns!(
        { unit: unit.id(), tile: playerWorld.getByTile(tile)!.id() },
        { id: 1 }
      );

      return replies.map(([channel, value]) => [channel, value]);
    };

  defaultGame.players.register(them);
  defaultGame.playerWorlds.register(theirWorld);

  const theirs = new Warrior(null, them, world.get(3, 16), defaultGame.rules);

  units.push(theirs);
  registerRequests(transport as never, context());

  expect(
    "the worker answers for the player's own unit",
    asked(ours, world.get(5, 16)),
    [['goToTurns', { route: true, turns: 3 }]]
  );
  expect(
    "and not for another player's, as though there were no route",
    asked(theirs, world.get(5, 16)),
    [['goToTurns', { route: false, turns: null }]]
  );
  expect("nor to a tile the player doesn't know", asked(ours, hidden), [
    ['goToTurns', { route: false, turns: null }],
  ]);
  const ashore = warrior(8, 14);

  units.push(ashore);
  expect('and says when there is no route', asked(ashore, world.get(10, 14)), [
    ['goToTurns', { route: false, turns: null }],
  ]);

  class Failing {
    constructor() {
      throw new Error('no search');
    }
  }

  const error = console.error;

  console.error = () => {};

  try {
    registerRequests(
      transport as never,
      context({ entries: () => [Failing] } as never)
    );
    expect(
      'a search that fails leaves the row bare, rather than failing the request',
      asked(ours, world.get(5, 16)),
      [['goToTurns', { route: true, turns: null }]]
    );
  } finally {
    console.error = error;
  }

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL goToTurns: ${
        failures.length
      } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
    );
    process.exitCode = 1;
  } else {
    console.log(`PASS goToTurns (${checks} checks)`);
  }

  finished = true;
};

run().catch((error) => {
  process.stderr.write(`FAIL goToTurns: ${error?.stack ?? error}\n`);
  process.exitCode = 1;
});
