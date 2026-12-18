// What a city can build, as plain data (#2181): what each item costs and how long it takes, what would hold it back or be
//  lost by changing to it, and the order a choice sends. No page is needed: nothing here draws.

import { BuildItem, CityBuild } from '@civ-clone/ui-protocol/types';
import { buildOptions } from '@civ-clone/ui-client/lib/buildOptions';
import { chooseBuild } from '@civ-clone/ui-client/components/lib/cityBuild';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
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
    process.stderr.write(
      `FAIL build-options: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

const item = (_: string, cost: number, fields: object = {}): BuildItem =>
    ({ item: { _ }, cost: { value: cost }, ...fields } as unknown as BuildItem),
  // Making 4 shields a turn, with 10 stored.
  cityBuild = (building: BuildItem | null, fields: object = {}): CityBuild =>
    ({
      id: 'build-1',
      building,
      cost: building?.cost ?? { value: 0 },
      progress: { value: 10 },
      city: {
        yields: [
          { _: 'Production', __: ['Production', 'Yield'], value: 4 },
          { _: 'Food', __: ['Food', 'Yield'], value: 9 },
        ],
      },
      ...fields,
    } as unknown as CityBuild);

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-city-improvement/en');

  const stats = { attack: 1, defence: 1, movement: 1, visibility: 1 },
    warrior = item('Warrior', 10, { group: 'unit', stats }),
    temple = item('Temple', 40, {
      group: 'improvement',
      progressAfterChange: 5,
      queueable: false,
    }),
    gold = item('Capitalization', 0, { goldPerTurn: 4, held: [null] }),
    settlers = item('Settlers', 10, { held: [null] }),
    plain = {
      group: null,
      stats: null,
      goldPerTurn: null,
      hold: null,
      loss: 0,
      queueable: true,
    },
    // A build option's fields in one order, as the checks compare them as text.
    sorted = (options: object[]): unknown[] =>
      options.map((option) => Object.entries(option).sort());

  expect(
    'each in the engine’s order, with what it costs and how long it takes from what’s stored',
    sorted(buildOptions(cityBuild(null), [item('CityWalls', 60), warrior])),
    sorted([
      { ...plain, key: 'CityWalls', name: 'City Walls', cost: 60, turns: 13 },
      {
        ...plain,
        key: 'Warrior',
        name: 'Warrior',
        group: 'unit',
        stats,
        cost: 10,
        turns: 1,
      },
    ])
  );

  const [templeOption, goldOption] = buildOptions(cityBuild(warrior), [
    temple,
    gold,
  ]);

  expect(
    'one that would lose shields says how many, and takes the longer for it',
    [templeOption!.loss, templeOption!.turns],
    [5, 9]
  );
  expect('one that can’t be queued again', templeOption!.queueable, false);
  expect(
    'the gold one would make, with no turns to say, and what holds it all the same',
    [goldOption!.goldPerTurn, goldOption!.turns, goldOption!.hold?.now],
    [4, null, false]
  );
  expect(
    'one the city makes nothing toward never comes',
    buildOptions(
      { ...cityBuild(warrior), city: { yields: [] } } as unknown as CityBuild,
      [temple]
    )[0]!.turns,
    0
  );
  expect(
    'what the city is building loses nothing',
    buildOptions(cityBuild(temple), [temple])[0]!.loss,
    0
  );
  expect(
    'one a rule would hold says so, whatever is stored',
    buildOptions(cityBuild(warrior), [settlers])[0]!.hold,
    { now: false, held: [null], text: 'Can’t be completed yet' }
  );
  expect(
    'and that it’s waiting, once it’s what the city is building and paid for',
    buildOptions(cityBuild(settlers, { held: [null] }), [settlers]).map(
      ({ hold, turns }) => [hold, turns]
    ),
    [[{ now: true, held: [null], text: 'Waiting' }, null]]
  );

  const sent: unknown[] = [],
    transport = {
      send: (...message: unknown[]) => sent.push(message),
    } as any;

  chooseBuild(cityBuild(null), transport, 'Temple');
  chooseBuild(cityBuild(warrior), transport, 'Temple');
  expect('a choice starts a build, or changes the one it has', sent, [
    ['action', { name: 'CityBuild', id: 'build-1', chosen: 'Temple' }],
    ['action', { name: 'ChangeProduction', id: 'build-1', chosen: 'Temple' }],
  ]);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL build-options (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS build-options (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL build-options: ${error?.stack ?? error}\n`);
  process.exit(1);
});
