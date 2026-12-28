// What Civ2's rules send that Civ1's always have, with the civ2 set loaded as a game loads it and rules-civ2's
//  AdditionalData registered:
//
// - the tribes Civ1 has too carry its themes, tune for tune, and the others none;
// - the player carries how near the world is to warming, for the status area's sun;
// - a city that adds no research, under Anarchy, sends `addsNoResearch` (#1767), and one in disorder adds its own (#2440);
// - on Chieftain, a person's city says how much more it adds toward an advance someone has discovered (#2440).

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Anarchy, Despotism } from '@civ-clone/civ2-government/Governments';
import Added from '@civ-clone/core-player/Rules/Added';
import { Chieftain, Deity } from '@civ-clone/civ2-difficulty/Difficulties';
import Client from '@civ-clone/core-client/Client';
import { Research } from '@civ-clone/civ2-science/Yields';
import { Scientist } from '@civ-clone/base-city-specialist-scientist/Scientist';
import { reduceYields } from '@civ-clone/core-yield/lib/reduceYields';
import City from '@civ-clone/core-city/City';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ2-world/Terrains';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Greek, Roman } from '@civ-clone/civ2-civilization/Civilizations';
import World from '@civ-clone/core-world/World';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import inCivilDisorder from '@civ-clone/base-city-happiness/lib/civilDisorder';
import { nationalThemes } from '@civ-clone/civ1-civilization/registerNationalThemes';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { setGlobalWarmingState } from '@civ-clone/base-global-warming/lib/state';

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
    process.stderr.write('FAIL civ2Parity: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// The key's value for `object`, as the client's payload would carry it.
const additional = (object: any, key: string): any =>
  additionalDataRegistryInstance
    .getByType(object.sourceClass())
    .find((additionalData) => additionalData.key() === key)
    ?.data(object);

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(20, 20, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    player = new Player(defaultGame.rules);

  defaultGame.players.register(player);
  defaultGame.playerWorlds.register(
    new PlayerWorld(player, world, defaultGame.rules)
  );

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2')!
    .load();
  await import('@civ-clone/ui-rules-civ2');

  player.setCivilization(new Roman());
  defaultGame.rules.process(Added, player);

  // The themes: Civ1's own, by name, however many leaders a tribe has.
  const themesOf = (CivilizationType: any): unknown[] =>
      defaultGame.attributes
        .getByCivilization(CivilizationType)
        .filter((attribute) => attribute.name() === 'nationalTheme')
        .map((attribute) => attribute.value()),
    tribes = defaultGame.civilizations.entries(),
    civ1 = [...nationalThemes].map(([{ name }, theme]) => [name, theme]);

  expect(
    'the 14 tribes Civ1 has carry its themes, once each',
    civ1.map(([name]) => [
      name,
      ...themesOf(tribes.find((tribe) => tribe.name === name)),
    ]),
    civ1
  );
  expect(
    'the other seven have none',
    tribes.filter((tribe) => themesOf(tribe).length === 0).length,
    7
  );

  // The sun, at each level Civ1's changes on (`sunStage`), the last as the warning is given.
  expect(
    'the sun: none at 0, then a stage every 4 levels, up to the fourth',
    [0, 1, 3, 4, 8, 11, 12, 16, 99].map((level) => {
      setGlobalWarmingState({ level, warmings: 0, turn: 1 });

      return additional(player, 'warming');
    }),
    [null, 0, 0, 1, 2, 2, 3, 3, 3]
  );

  const city = new City(player, world.get(10, 10), 'Roma', defaultGame.rules),
    government = defaultGame.playerGovernments.getByPlayer(player),
    noResearch = () => additional(city, 'addsNoResearch');

  government.set(new Despotism());

  expect('a contented city adds its research', noResearch(), undefined);

  government.set(new Anarchy());

  expect('under Anarchy it adds none', noResearch(), true);

  government.set(new Despotism());

  // Grown far past what its people put up with, at the level they put up with least.
  defaultGame.difficulty.set(Deity);

  const growth = defaultGame.cityGrowth.getByCity(city);

  for (let size = 1; size < 16; size++) {
    growth.grow();
  }

  // Its spare citizens became Entertainers, who keep the peace.
  defaultGame.specialists.unregister(
    ...defaultGame.specialists.getBy('city', city)
  );

  expect(
    'in disorder it adds its research, as in Civ2',
    [inCivilDisorder(city, city.yields(), defaultGame.rules), noResearch()],
    [true, undefined]
  );

  // On Chieftain, toward what another civilization has discovered. Its citizens work what gives no trade, so its
  //  research comes from Scientists.
  defaultGame.difficulty.set(Chieftain);
  defaultGame.clients.register(new Client(player));
  defaultGame.specialists.register(new Scientist(city), new Scientist(city));

  const other = new Player(defaultGame.rules);

  other.setCivilization(new Greek());
  defaultGame.players.register(other);
  defaultGame.playerWorlds.register(
    new PlayerWorld(other, world, defaultGame.rules)
  );

  const ours = defaultGame.playerResearch.getByPlayer(player),
    [Known] = ours.offered(),
    [research] = reduceYields(city.yields(), Research),
    sent = () => [
      additional(city, 'extraResearch'),
      additional(ours, 'extraResearchFor'),
    ];

  expect(
    'on Chieftain, nothing more toward what nobody has discovered',
    [research > 0, ...sent()],
    [true, undefined, undefined]
  );

  defaultGame.playerResearch.getByPlayer(other).addAdvance(Known);

  expect('and as much again toward what another civilization has', sent(), [
    research,
    [Known.name],
  ]);

  defaultGame.difficulty.set(Deity);

  expect('but only on Chieftain', sent(), [undefined, undefined]);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ2Parity (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ2Parity (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ2Parity: ${error?.stack ?? error}\n`);
  process.exit(1);
});
