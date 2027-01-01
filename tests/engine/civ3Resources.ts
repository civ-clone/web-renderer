// What a Civilization III game tells a player of their own: what they have of each resource (`civ3:resources`, #2612), the
//  notice that a deposit has run out, whose faces a city's people have, and what an advance leads to without other
//  civilizations' units (#2613).

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import '@civ-clone/ui-worker-client/Client/registerAdditionalData';
import '@civ-clone/ui-worker-client/Game';
import { Aztec, Japanese } from '@civ-clone/civ3/civilization/Civilizations';
import { Iron, Uranium } from '@civ-clone/civ3/world/TerrainFeatures';
import Colony from '@civ-clone/civ3/colonies/Colony';
import City from '@civ-clone/core-city/City';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ3/world/Terrains';
import { IronWorking } from '@civ-clone/civ3/science/Advances';
import Notification from '@civ-clone/ui-protocol/Notification';
import { NotificationContext } from '@civ-clone/ui-worker-client/workerRules';
import { Palace } from '@civ-clone/civ3/city-improvement/CityImprovements';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import { addPlayer } from '@civ-clone/civ3/player/lib/addPlayer';
import { civ3Rules } from '@civ-clone/ui-rules-civ3';
import { cityStyle } from '@civ-clone/ui-rules-civ3/AdditionalData/era';
import civilopediaData, {
  entryInForce,
} from '@civ-clone/ui-worker-client/lib/civilopedia';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { drawBorders } from '@civ-clone/civ3/culture/lib/borders';
import { noteRanOut } from '@civ-clone/civ3/resources/lib/ranOut';
import notifications from '@civ-clone/ui-rules-civ3/notifications';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { resourcesTold } from '@civ-clone/ui-rules-civ3/resources';
import { setWorkerRules } from '@civ-clone/ui-worker-client/workerRules';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ3-resources: stopped before its checks\n');
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ3')!
    .load();
  setWorkerRules(civ3Rules);

  const { rules } = defaultGame;

  // Two players are put on this world by hand, below, so it seats nobody and starts no game as it's built.
  rules.unregister(
    rules.getById('civ3-player:world/built/choose-start-tiles')!
  );

  const world = await new World(
      new FillGenerator(30, 30, Grassland),
      rules,
      defaultGame.landMasses
    ).build(),
    us = addPlayer(defaultGame, world),
    them = addPlayer(defaultGame, world);

  us.setCivilization(new Aztec());
  them.setCivilization(new Japanese());

  const ours = new City(us, world.get(10, 10), 'Ours', rules),
    theirs = new City(them, world.get(20, 10), 'Theirs', rules);

  [ours, theirs].forEach((city) => {
    if (!defaultGame.cities.entries().includes(city)) {
      defaultGame.cities.register(city);
    }

    defaultGame.cityImprovements.register(new Palace(city, rules));
  });
  drawBorders(defaultGame);

  const deposit = world.get(11, 10),
    iron = (player: Player) =>
      resourcesTold(player).resources.find(({ name }) => name === 'Iron'),
    ranOut = (
      resource: unknown,
      viewer: Player,
      from: Tile = deposit
    ): string | null => {
      const [, notice] = notifications.find(
        ([event]) => event === 'resource:ran-out'
      )!;

      return (
        (
          notice(
            {
              view: { owns: (player: Player) => player === viewer },
            } as unknown as NotificationContext,
            resource,
            from,
            null
          ) as Notification | null
        )?.key() ?? null
      );
    };

  defaultGame.terrainFeatures.unregister(
    ...defaultGame.terrainFeatures.entries()
  );
  defaultGame.terrainFeatures.register(new Iron(deposit.terrain()));

  expect(
    'nobody is told of what they don’t know of, as they have it or as it runs out',
    [iron(us), ranOut(Iron, us)],
    [undefined, null]
  );

  defaultGame.playerResearch.getByPlayer(us).addAdvance(IronWorking);

  expect(
    'a deposit with no road to it is there, and supplies nobody',
    iron(us),
    {
      name: 'Iron',
      kind: 'strategic',
      held: 0,
      lent: 0,
      borrowed: 0,
      unjoined: 1,
      ranOut: 0,
    }
  );

  // A colony's is its owner's, in nobody's land.
  const far = world.get(5, 20);

  new Colony(far, us, rules);
  expect(
    'and a colony’s owner is told as its deposit runs out',
    [ranOut(Iron, us, far), ranOut(Iron, them, far)],
    ['Civ3.ran-out.gone', null]
  );

  noteRanOut(Iron, deposit, defaultGame);
  expect(
    'one that has run out is counted, and told to whoever had it alone',
    [
      iron(us)?.ranOut,
      ranOut(Iron, us),
      ranOut(Iron, them),
      ranOut(Uranium, us),
    ],
    [1, 'Civ3.ran-out.gone', null, null]
  );

  expect(
    'a city’s people are of its player’s culture',
    [ours, theirs].map((city) => cityStyle(city).culture),
    ['american', 'asian']
  );

  const samurai = (ids: string[]): boolean =>
      ids.some((id) => /samurai/i.test(id)),
    advances = civilopediaData().filter(({ kind }) => kind === 'advance'),
    everybodys = advances.flatMap(({ leadsTo }) => leadsTo),
    advanceTo = (player: Player): string[] =>
      advances.flatMap(({ key }) => entryInForce(key, player)!.leadsTo);

  expect(
    'an advance leads to another civilization’s unit for that civilization alone',
    [samurai(everybodys), samurai(advanceTo(us)), samurai(advanceTo(them))],
    [true, false, true]
  );
  const oursToo = new Set(advanceTo(us));

  expect(
    'and to everything but units for all of them',
    everybodys
      .filter((id) => !oursToo.has(id))
      .filter(
        (id) =>
          !(
            (
              defaultGame.requirements
                .entries()
                .find((requirement) => requirement.id === id)!
                .subject as Function
            ).prototype instanceof Unit
          )
      ),
    []
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3-resources (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3-resources (${checks} checks)\n`);
};

run().catch((error: any): void => {
  process.stderr.write(`FAIL civ3-resources: ${error?.stack ?? error}\n`);
  process.exit(1);
});
