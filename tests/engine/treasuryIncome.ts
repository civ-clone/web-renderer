// The gold a turn the page is sent for a treasury (core-treasury's `Income`, on the patches `PlayerPatches` sends) is what
//  the treasury gains at the turn's end, under Civ1's rules in a government that collects and in Anarchy (#2282). And the
//  treasury goes to the page when the player's last city is lost, though no city is left to take it. Civ2's, with a city
//  building Capitalization, is in `civ2Cities`.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Anarchy, Despotism } from '@civ-clone/civ1-government/Governments';
import { Temple } from '@civ-clone/civ1-city-improvement/CityImprovements';
import { Grassland, River } from '@civ-clone/civ1-world/Terrains';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Gold } from '@civ-clone/civ1-city/Yields';
import Player from '@civ-clone/core-player/Player';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Roman } from '@civ-clone/civ1-civilization/Civilizations';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { stubView } from './lib/view';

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
      'FAIL treasuryIncome: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  // All River, so there's trade to tax.
  class Map extends FillGenerator {
    generate() {
      return Promise.resolve(new Array(30 * 30).fill(0).map(() => new River()));
    }
  }

  // Built before the rules are in, which would start a game of their own in it.
  const world = await new World(
    new Map(30, 30, Grassland),
    defaultGame.rules,
    defaultGame.landMasses
  ).build();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();

  const us = new Player(defaultGame.rules);

  defaultGame.players.register(us);
  defaultGame.playerWorlds.register(
    new PlayerWorld(us, world, defaultGame.rules)
  );
  us.setCivilization(new Roman());

  // A person's, which the rules ask after as a city is lost.
  defaultGame.clients.register(new (class extends Client {})(us));

  const city = new City(us, world.get(10, 10), 'Roma', defaultGame.rules),
    growth = defaultGame.cityGrowth.getByCity(city);

  while (growth.size() < 6) {
    growth.grow();
  }

  new Temple(city, defaultGame.rules);
  // With nothing to keep up, so more comes in than goes out.
  new City(us, world.get(20, 20), 'Veii', defaultGame.rules);

  const treasury = defaultGame.playerTreasuries.getByPlayerAndType(us, Gold),
    government = defaultGame.playerGovernments.getByPlayer(us);

  // What the patches last sent of the treasury, as the page merges them.
  let sent: any = null;

  const patches = new PlayerPatches(
      {
        send: (_channel: string, data: any[]) =>
          data.forEach((patch) => {
            if (treasury.id() in patch) {
              sent = JSON.parse(
                JSON.stringify(
                  patch[treasury.id()].value.objects[treasury.id()]
                )
              );
            }
          }),
      } as any,
      ((filter: any) => filter ?? ((object: any) => object)) as any,
      new ActionsState(),
      () => stubView(() => us)
    ),
    sentNow = () => {
      sent = null;
      patches.cities(us);
      patches.flush();

      return sent;
    },
    perTurn = (object: any): number | null =>
      object?.income?.reduce(
        (total: number, { value }: { value: number }) => total + value,
        0
      ) ?? null;

  treasury.set(100);

  for (const [name, Government] of [
    ['Despotism', Despotism],
    ['Anarchy', Anarchy],
  ] as const) {
    government.set(new Government());

    const income = perTurn(sentNow()),
      before = treasury.value();

    defaultGame.rules.process(TurnStart, us);

    expect(
      `under ${name}, the treasury gains what the income sent says`,
      [treasury.value() - before, income === null],
      [income, false]
    );

    // Otherwise the check would pass on nothing gained at all.
    expect(
      `and under ${name} gold comes in only where it's collected`,
      name === 'Anarchy' ? income! <= 0 : income! > 0,
      true
    );
  }

  // The last city lost: the treasury still goes, with nothing coming in from cities.
  government.set(new Despotism());
  defaultGame.cities.getByPlayer(us).forEach((city: City) => city.destroy());

  expect(
    'the treasury is sent when the last city is lost, with what it now brings in: nothing',
    [defaultGame.cities.getByPlayer(us).length, perTurn(sentNow())],
    [0, 0]
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL treasuryIncome (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS treasuryIncome (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL treasuryIncome: ${error?.stack ?? error}\n`);
  process.exit(1);
});
