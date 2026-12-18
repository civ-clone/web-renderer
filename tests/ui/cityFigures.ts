// What the reports say of the cities, as plain data (#2181): the gold each brings in, what its improvements cost,
//  what each change to its citizens came from, and what everything is called. No page is needed: nothing here draws.

import {
  cityGold,
  maintenance,
  totalGold,
} from '@civ-clone/ui-client/lib/tradeFigures';
import {
  happinessCauses,
  happinessStages,
} from '@civ-clone/ui-client/lib/happinessCauses';
import {
  civilizationName,
  civilizationPlural,
  leaderName,
  reportCityName,
  reportOwnerName,
  unitTypeName,
  wonderName,
} from '@civ-clone/ui-client/lib/names';
import { City } from '@civ-clone/ui-protocol/types';
import i18next from 'i18next';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { yieldTotals } from '@civ-clone/ui-client/lib/yieldMap';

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
    process.stderr.write(`FAIL city-figures: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

const gold = (value: number) => ({ _: 'Gold', __: ['Gold', 'Yield'], value }),
  upkeep = (improvement: string, value: number) => ({
    _: 'CityImprovementMaintenanceGold',
    __: ['CityImprovementMaintenanceGold', 'Gold', 'Yield'],
    value: -value,
    cityImprovement: { _: improvement },
  }),
  city = (yields: unknown[], citizens?: unknown): City =>
    ({ id: 'City-1', name: 'Rome', yields, citizens } as unknown as City);

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-city-improvement/en');

  const rome = city([
      gold(5),
      gold(2),
      upkeep('Temple', 1),
      upkeep('CityWalls', 2),
      { _: 'Trade', value: 9 },
    ]),
    athens = city([gold(1), upkeep('Temple', 1), upkeep('Temple', 1)]),
    idle = city([]);

  expect(
    'a yield’s total, what’s used and what’s left, of its own group alone',
    [yieldTotals(rome.yields, 'Gold'), yieldTotals(rome.yields, 'Trade')],
    [
      [7, -3, 4],
      [9, 0, 9],
    ]
  );
  expect(
    'a city’s gold: what it brings in, its upkeep as a cost, and what’s left',
    [cityGold(rome), cityGold(athens)],
    [
      { income: 7, upkeep: 3, left: 4 },
      { income: 1, upkeep: 2, left: -1 },
    ]
  );
  // JSON writes -0 as 0.
  expect(
    'no upkeep is 0, not -0',
    [cityGold(idle).upkeep, totalGold([idle]).upkeep].map((value) =>
      Object.is(value, 0)
    ),
    [true, true]
  );
  expect(
    'the cities’ gold together',
    [totalGold([rome, athens]), totalGold([])],
    [
      { income: 8, upkeep: 5, left: 3 },
      { income: 0, upkeep: 0, left: 0 },
    ]
  );
  expect(
    'what each kind of improvement costs, across the cities, by its name',
    maintenance([rome, athens]),
    [
      { key: 'Temple', name: 'Temple', count: 3, cost: 1, total: 3 },
      { key: 'CityWalls', name: 'City Walls', count: 1, cost: 2, total: 2 },
    ]
  );

  // Why the citizens are as they are.
  const unit = { id: 'Unit-1', _: 'Warrior' },
    cause = (cityYield: { _: string; [key: string]: unknown }) => ({
      yield: cityYield,
      moods: ['content', 'unhappy'],
    }),
    causes = happinessCauses(
      city([{ _: 'Luxuries', __: ['Luxuries', 'Yield'], value: 4 }], {
        moods: ['content', 'content'],
        causes: [
          cause({
            _: 'CityImprovementContent',
            cityImprovement: { _: 'CityWalls' },
          }),
          cause({ _: 'MartialLaw', unit }),
          cause({ _: 'MilitaryUnhappiness', unit }),
          cause({ _: 'LuxuryHappiness' }),
          // A name an object has of its own, which is no reason the reports know.
          cause({ _: 'constructor' }),
        ],
      })
    );

  expect(
    'what made each change, in order',
    causes.map(({ reason }) => reason),
    [
      { kind: 'improvement', label: 'City Walls' },
      { kind: 'martialLaw', unit },
      { kind: 'militaryUnhappiness', unit },
      { kind: 'luxuries', amount: 4 },
      { kind: 'other', label: 'constructor' },
    ]
  );
  expect('and the citizens after it', causes[0]!.moods, ['content', 'unhappy']);
  expect(
    'a city whose citizens the player can’t see has no causes',
    [happinessCauses(city([])), happinessStages(city([]))],
    [[], null]
  );

  const stages = (names: string[]) =>
    happinessStages(
      city([], {
        moods: ['happy', 'content', 'unhappy'],
        causes: [],
        stages: names.map((name) => ({
          name,
          happy: 1,
          unhappy: 1,
          angry: 0,
        })),
      })
    );

  expect(
    'the rules’ stages, each with the citizens it leaves, one nobody has named by its key',
    stages(['fixture']),
    [
      {
        key: 'fixture',
        label: 'fixture',
        moods: ['happy', 'content', 'unhappy'],
      },
    ]
  );
  expect('no stages at all is rules without them', stages([]), null);

  // What the reports call things.
  i18next.addResources('en', 'civilization', {
    'Fixture.name': 'Fixturian',
    'Fixture.plural': 'Fixturians',
    'Leader.FixtureLeader.name': 'The Fixture',
  });
  i18next.addResources('en', 'city', { 'Fixture.Town.name': 'Fixture Town' });
  i18next.addResources('en', 'unit', { 'FixtureUnit.name': 'Fixture unit' });
  i18next.addResources('en', 'wonder', { 'FixtureWonder.name': 'Fixture’s' });
  expect(
    'names come from the translations',
    [
      civilizationName('Fixture'),
      civilizationPlural('Fixture'),
      leaderName('FixtureLeader'),
      unitTypeName('FixtureUnit'),
      wonderName('FixtureWonder'),
    ],
    ['Fixturian', 'Fixturians', 'The Fixture', 'Fixture unit', 'Fixture’s']
  );
  expect(
    'and are the engine’s own where there are none',
    [
      civilizationName,
      civilizationPlural,
      leaderName,
      unitTypeName,
      wonderName,
    ].map((name) => name('Unheard')),
    ['Unheard', 'Unheard', 'Unheard', 'Unheard', 'Unheard']
  );
  expect(
    'a report’s city and owner, as text, or that they aren’t known',
    [
      reportCityName({ name: 'Town', civilization: 'Fixture' }),
      reportCityName({ name: "O'Brien & <Co>", civilization: 'Fixture' }),
      reportCityName(null),
      reportOwnerName({ civilization: 'Fixture' }),
      reportOwnerName(null),
    ],
    [
      'Fixture Town',
      "O'Brien & <Co>",
      i18next.t('TopCitiesReport.unknown-city'),
      'Fixturians',
      i18next.t('Generic.unknown-civilization'),
    ]
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL city-figures (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS city-figures (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL city-figures: ${error?.stack ?? error}\n`);
  process.exit(1);
});
