// What a city's label on the map says, as data (#2185). Nothing is drawn: `cityBanners` and `cityNames` have the labels.

import './lib/dom';
import { City } from '@civ-clone/ui-protocol/types';
import { cityPlate, cityPlateSummary } from '@civ-clone/ui-map/lib/cityPlate';
import { cityPlateBadges } from '@civ-clone/ui-client/lib/cityPlateBadges';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL cityPlate: stopped before the end\n');
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
    checks++;

    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(
        `${description}: expected ${JSON.stringify(
          expected
        )}, got ${JSON.stringify(actual)}`
      );
    }
  },
  player = { civilization: { _: 'Babylonian' } },
  yields = (production: number, food: number) => [
    { _: 'Production', __: ['Production', 'Yield'], value: production },
    { _: 'Food', __: ['Food', 'Yield'], value: food },
  ],
  // Seen in full: 20 shields to go at 4 a turn, and growing.
  own = (extra: object = {}) =>
    ({
      name: 'Babylon',
      player,
      originalPlayer: player,
      civilDisorderDeclared: false,
      celebrateLeader: false,
      growth: { size: 3, progress: { value: 10 }, cost: { value: 40 } },
      build: {
        building: { item: { _: 'Warriors' } },
        progress: { value: 0 },
        cost: { value: 20 },
      },
      yields: yields(4, 2),
      ...extra,
    } as unknown as City),
  // A rival's, as the map is sent it.
  rival = {
    name: 'Ur',
    player,
    originalPlayer: player,
    civilDisorderDeclared: true,
    growth: { size: 7 },
  } as unknown as City;

const run = async (): Promise<void> => {
  // A city's name is worded, as its translation where it has one.
  await i18next.init({ ...i18nOptions, lng: 'en' });

  expect('a city of our own says all of it', cityPlate(own()), {
    name: 'Babylon',
    size: 3,
    disorder: false,
    celebrating: false,
    badges: [],
    production: { turns: 5, held: false },
    food: { progress: 10, cost: 40, starving: false },
  });

  expect(
    "a rival's, its size, its name and its disorder, with nothing made up for the rest",
    cityPlate(rival),
    {
      name: 'Ur',
      size: 7,
      disorder: true,
      celebrating: false,
      badges: [],
      production: null,
      food: null,
    }
  );

  expect(
    'nothing being built, and a build that makes no progress, have no turns',
    [
      own({
        build: { building: null, progress: { value: 0 }, cost: { value: 0 } },
      }),
      own({ yields: yields(0, 2) }),
    ].map((city) => cityPlate(city).production),
    [
      { turns: null, held: false },
      { turns: null, held: false },
    ]
  );

  expect(
    'losing food, and celebrating',
    [
      cityPlate(own({ yields: yields(4, -1) })).food?.starving,
      cityPlate(own({ celebrateLeader: true })).celebrating,
    ],
    [true, true]
  );

  expect(
    'a build a rule holds, paid for, is held, and before that has its turns',
    [42, 20].map(
      (progress) =>
        cityPlate(
          own({
            build: {
              building: { item: { _: 'Settlers' } },
              progress: { value: progress },
              cost: { value: 40 },
              remaining: 40 - progress,
              held: ['civ1-enhanced:city/hold/settlers-until-size-two'],
            },
          })
        ).production
    ),
    [
      { turns: null, held: true },
      { turns: 5, held: false },
    ]
  );

  expect(
    'what is not known is not made up: no growth without its cost, and no loss of food without the yields',
    [
      cityPlate(own({ growth: { size: 3, progress: { value: 10 } } })).food,
      cityPlate(own({ build: { building: null }, yields: undefined })).food,
    ],
    [null, { progress: 10, cost: 40, starving: false }]
  );

  {
    const unregister = cityPlateBadges.register('fixture', {
      badge: ({ name }) =>
        name === 'Babylon'
          ? { colour: '#f00', glyph: 'B', tooltip: 'B' }
          : null,
      order: 1,
      title: () => 'Fixture',
    });

    expect(
      "a plugin's badge, on the city it has one for, in the summary too",
      [cityPlate(own()), cityPlateSummary(own()), cityPlateSummary(rival)].map(
        ({ badges }) => badges.map(({ id, glyph }) => `${id} ${glyph}`)
      ),
      [['fixture B'], ['fixture B'], []]
    );

    unregister();
  }

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL cityPlate (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS cityPlate (${checks} checks)\n`);
  process.exit(0);
};

void run();
