// What faith buys, by the difficulty level, in the civ1 set with Religion as a new game composes them (#2375): the glue
//  has computer players pay as they do for what their cities build, 160% on Chieftain down to 80% on Emperor. A person
//  pays what's listed at every level.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Chieftain,
  Emperor,
  King,
} from '@civ-clone/civ1-difficulty/Difficulties';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import Added from '@civ-clone/core-player/Rules/Added';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { Buddhism } from '@civ-clone/base-religion-world/Religions';
import FoundedReligion from '@civ-clone/core-religion/FoundedReligion';
import Missionary from '@civ-clone/religion/Missionary';
import { stateOf } from '@civ-clone/religion/lib/state';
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
    process.stderr.write('FAIL faithPrices: stopped before the checks ran\n');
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

  await pluginsFrom(pluginSets).compose!('civ1', ['religion']).load();

  defaultGame.clients.register(new Client(us), new SimpleAIClient(them));

  [us, them].forEach((player, index) => {
    player.setCivilization(index === 0 ? new Roman() : new Greek());
    defaultGame.rules.process(Added, player);
  });

  const state = stateOf(defaultGame)!,
    cities = [
      new City(us, world.get(10, 10), 'Ours', defaultGame.rules),
      new City(them, world.get(30, 30), 'Theirs', defaultGame.rules),
    ],
    religion = new FoundedReligion(
      Buddhism,
      us,
      cities[0]!,
      1,
      state.founded()
    ),
    // `player`'s store holding exactly `faith`.
    hold = (player: Player, faith: number): void => {
      const store = state.store(player);

      store.spend(store.value());
      store.add(faith);
    },
    offer = (city: City) =>
      state
        .purchasesIn(city)
        .find((purchase) => purchase.item() === Missionary);

  state.founded().register(religion);
  cities.forEach((city) => {
    state.pressures().add(city, religion, 100000);
    state.refresh(city);
  });

  for (const [Level, cost] of [
    [Chieftain, 96],
    [King, 60],
    [Emperor, 48],
  ] as const) {
    defaultGame.difficulty.set(Level);

    for (const [city, price] of [
      [cities[0]!, 60],
      [cities[1]!, cost],
    ] as const) {
      const player = city.player(),
        label = `${Level.name}: ${city.name()}`;

      hold(player, price - 1);
      expect(
        `${label} is offered no Missionary for one faith less`,
        offer(city)?.cost() ?? null,
        null
      );

      hold(player, price + 5);

      const purchase = offer(city);

      expect(`${label} is offered one`, purchase?.cost() ?? null, price);
      expect(
        `${label} buys it, and that much faith is spent`,
        [
          purchase !== undefined && state.buy(player, purchase) !== null,
          state.store(player).value(),
        ],
        [true, 5]
      );
    }
  }

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL faithPrices (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS faithPrices (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL faithPrices: ${error?.stack ?? error}\n`);
  process.exit(1);
});
