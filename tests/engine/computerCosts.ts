// What a computer player's cities pay as v474.05 has it, with the civ1 set loaded as a game loads it: its build costs
//  and food boxes are 160% of a person's on Chieftain down to 80% on Emperor, and 20 points less from AD on Prince and
//  above while a person ranks first. The conformance game can't show it: it's on King, where the two are the same, has
//  no person in it, and ends in BC.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Chieftain,
  Emperor,
  King,
  Prince,
} from '@civ-clone/civ1-difficulty/Difficulties';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import Added from '@civ-clone/core-player/Rules/Added';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import Effect from '@civ-clone/core-rule/Effect';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Gold } from '@civ-clone/civ1-treasury/Yields';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import { Low } from '@civ-clone/core-rule/Priorities';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Settlers } from '@civ-clone/civ1-unit/Units';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Start from '@civ-clone/core-turn-based-game/Rules/Start';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { registerClasses, save } from '@civ-clone/core-save-game';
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
    process.stderr.write('FAIL computerCosts: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(40, 40, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    addPlayer = () => {
      const player = new Player(defaultGame.rules);

      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );

      return player;
    },
    us = addPlayer(),
    them = addPlayer();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();

  defaultGame.clients.register(new Client(us), new SimpleAIClient(them));

  [us, them].forEach((player, index) => {
    player.setCivilization(index === 0 ? new Roman() : new Greek());
    defaultGame.rules.process(Added, player);
  });

  const cities = [
      new City(us, world.get(10, 10), 'Ours', defaultGame.rules),
      new City(them, world.get(30, 30), 'Theirs', defaultGame.rules),
    ],
    gold = (player: Player, amount: number): void =>
      defaultGame.playerTreasuries.getByPlayerAndType(player, Gold).set(amount),
    // What Settlers and the next citizen cost each city: ours, then theirs.
    costs = (): [number, number][] =>
      cities.map((city) => {
        const cityBuild = defaultGame.cityBuilds.getByCity(city);

        cityBuild.build(Settlers);

        return [
          cityBuild.cost().value(),
          defaultGame.cityGrowth.getByCity(city).cost().value(),
        ];
      }),
    grow = (): void =>
      cities.forEach((city) => defaultGame.cityGrowth.getByCity(city).grow()),
    shrink = (): void =>
      cities.forEach((city) => defaultGame.cityGrowth.getByCity(city).shrink()),
    // The next turn begins, with them the first to move. The Settlers they were already building stay: only
    //  the cost may change.
    nextTurn = (): [number, number] => {
      const cityBuild = defaultGame.cityBuilds.getByCity(cities[1]!);

      cityBuild.progress().set(0);
      defaultGame.turn.increment();
      defaultGame.rules.process(Start, defaultGame.turn);
      defaultGame.rules.process(TurnStart, them);

      return [
        cityBuild.cost().value(),
        defaultGame.cityGrowth.getByCity(cities[1]!).cost().value(),
      ];
    };

  // In BC, by level, as they grow and shrink back.
  for (const [Level, build, box, grown] of [
    [Chieftain, 64, 32, 48],
    [Prince, 48, 24, 36],
    [King, 40, 20, 30],
    [Emperor, 32, 16, 24],
  ] as const) {
    defaultGame.difficulty.set(Level);
    grow();
    expect(`${Level.name}: a grown city's costs, ours then theirs`, costs(), [
      [40, 30],
      [build, grown],
    ]);
    shrink();
    expect(`${Level.name}: and once it shrinks`, costs(), [
      [40, 20],
      [build, box],
    ]);
  }

  gold(us, 10000);
  gold(them, 0);
  expect(
    'Emperor, in BC: the lead changes nothing',
    [defaultGame.year.value() < 0, nextTurn()],
    [true, [32, 16]]
  );

  while (defaultGame.year.value() < 0) {
    defaultGame.turn.increment();
  }

  expect('Emperor, from AD while we lead: less', nextTurn(), [24, 12]);
  expect('and ours cost the same', costs()[0], [40, 20]);

  // Saved with the game, so that one loaded part way through the turn has the same leader.
  registerClasses(defaultGame);
  defaultGame.engine.registerPlugins({ civ1: '1' });
  expect(
    'the turn’s leader is saved',
    save(defaultGame).registries['civ1-difficulty:ranked-leads']?.length,
    1
  );

  gold(them, 20000);
  expect('while they lead: as in BC', nextTurn(), [32, 16]);

  gold(them, 0);

  for (const [Level, cost] of [
    [Prince, [40, 20]],
    [King, [32, 16]],
  ] as const) {
    defaultGame.difficulty.set(Level);
    expect(`${Level.name}, from AD while we lead: less`, nextTurn(), cost);
  }

  // The lead doesn't count here, so what they're building isn't priced again: they start it at this level.
  defaultGame.difficulty.set(Chieftain);
  costs();
  expect('on Chieftain: no less from AD', nextTurn(), [64, 32]);

  // As the turn loop starts a turn, with the packages' events in the order the set loads them: the turn's own rules
  //  (disasters, uprisings, the ranking) are done before the first player's turn starts, with its income and growth.
  const order: string[] = [];

  defaultGame.rules.register(
    new Start(
      new Low(),
      new Effect((): void => {
        order.push('turn');
      })
    ),
    new TurnStart(
      new Effect((): void => {
        order.push('player');
      })
    )
  );
  defaultGame.engine.emit('turn:start', defaultGame.turn.increment());
  expect('the turn’s rules run before a player’s turn starts', order, [
    'turn',
    'player',
  ]);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL computerCosts (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS computerCosts (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL computerCosts: ${error?.stack ?? error}\n`);
  process.exit(1);
});
