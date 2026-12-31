// What Civilization III's page part (#2548) adds for the orders only its game has: what the city screen offers to do
//  with a city's people, the keys and pictures of its guns' and aircraft's orders, and the words of its notices.

// Must stay first: modules read `document` as they load.
import noticeCategory from '@civ-clone/ui-interface-modern/components/lib/noticeCategory';
import './lib/dom';
import './lib/interfaces';

import '@civ-clone/ui-tileset-civ1';
import { City } from '@civ-clone/ui-protocol/types';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { citySections } from '@civ-clone/ui-city/components/lib/citySections';
import i18next from 'i18next';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { orderMarks } from '@civ-clone/ui-assets/lib/unitActionIcon';
import page from '@civ-clone/ui-page-civ3/page';
import { peopleOrderLines } from '@civ-clone/ui-page-civ3/peopleOrders';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import { attitudeName } from '@civ-clone/ui-client/lib/relations';
import { noticeText } from '@civ-clone/ui-client/lib/noticeText';
import { specialistKinds } from '@civ-clone/ui-client/lib/specialists';
import { unitActionKeys } from '@civ-clone/ui-client/lib/unitActionKeys';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ3Page: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const expect = (what: string, actual: unknown, expected: unknown): void => {
  const [was, wanted] = [actual, expected].map((value) =>
    JSON.stringify(value)
  );

  checks++;

  if (was !== wanted) {
    failures.push(`${what}: ${was}, not ${wanted}`);
  }
};

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('../../src/js/translations');

  // The city's people.
  const sent: unknown[] = [],
    transport = {
      send: (...args: unknown[]) => sent.push(args),
    } as never,
    linesOf = (peopleOrders?: unknown) =>
      peopleOrderLines({ id: 'City-1', peopleOrders } as unknown as City, {
        transport,
      }) as { label: string; confirm: { body: string }; run: () => void }[],
    both = linesOf({ hurry: 2, draft: { _: 'Rifleman' } });

  expect(
    'nothing to order',
    [linesOf(), linesOf(null), linesOf({ hurry: null, draft: null })],
    [[], [], []]
  );
  expect(
    'both orders',
    both.map(({ label }) => label),
    ['Finish this build with 2 citizens', 'Draft a citizen (Rifleman)']
  );
  expect(
    'one citizen',
    linesOf({ hurry: 1, draft: null }).map(({ label, confirm }) => [
      label,
      confirm.body,
    ]),
    [
      [
        'Finish this build with a citizen',
        'A citizen will be lost for good, and another will be unhappy about it for 20 turns. Finish the build?',
      ],
    ]
  );
  both.forEach(({ run }) => run());
  expect('what is sent', sent, [
    ['action', { name: 'HurryWithCitizens', id: 'City-1' }],
    ['action', { name: 'DraftCitizen', id: 'City-1' }],
  ]);

  // What it registers, for its game alone.
  const registered = () => [
    [
      'Bombard',
      'Rebase',
      'AirSuperiority',
      'FormArmy',
      'JoinArmy',
      'FinishBuild',
      'StartAgeOfScience',
      'NuclearAttack',
      'FoundColony',
      'Reconnaissance',
      'PrecisionStrike',
      'ArmyPillage',
      'BuildOutpost',
      'BuildRadarTower',
      'BuildAirfield',
      'BuildBarricade',
    ].map((name) => [
      unitActionKeys.get(name)?.key ?? null,
      orderMarks.get(`civ3-${name}`) !== undefined,
    ]),
    ['DraftCitizen', 'HurryWithCitizens'].map(
      (name) => playerActions.get(name)?.panel ?? null
    ),
    citySections.get('people') !== undefined,
    unitActionKeys.get('UpgradeUnit')?.key ?? null,
    ['CivilEngineer', 'Policeman'].map(
      (name) => specialistKinds.get(name)?.order ?? null
    ),
  ];
  const scope = new GameScope();

  page(scope);
  expect('registered', registered(), [
    [
      ['b', true],
      ['R', true],
      ['A', true],
      ['A', true],
      ['J', true],
      ['H', true],
      ['A', true],
      ['N', true],
      ['C', true],
      ['V', true],
      ['X', true],
      ['P', true],
      ['O', true],
      ['T', true],
      ['E', true],
      ['F', true],
    ],
    ['elsewhere', 'elsewhere'],
    true,
    'U',
    [40, 50],
  ]);
  scope.dispose();
  expect('left with the game', registered(), [
    [
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
    ],
    [null, null],
    false,
    null,
    [null, null],
  ]);

  // Its notices, as they read.
  const by = { _: 'Bomber' },
    unit = { _: 'Tank' },
    city = { name: 'Seoul', _: 'City' };

  (
    [
      ['bombard.missed', { by }, 'Our Bomber hit nothing.'],
      [
        'bombard.building',
        { by, city, hit: { _: 'Temple' } },
        'Our Bomber destroyed a building in Seoul: Temple.',
      ],
      [
        'bombard.improvement',
        { by, hit: { _: 'Road' } },
        'Our Bomber destroyed what was built there: Road.',
      ],
      [
        'bombarded.unit',
        { by, hit: { _: 'Tank' } },
        'The enemy’s Bomber hit our Tank.',
      ],
      [
        'zone-shot',
        { by: { _: 'Catapult' }, unit },
        'An enemy Catapult fired on our Tank as it passed.',
      ],
      [
        'retreated.theirs',
        { unit },
        'The enemy’s Tank got away from the battle.',
      ],
      [
        'leader.military',
        { by: { _: 'Tank' } },
        'Our Tank has won a battle that people will tell of, and a Military Leader comes forward: they can form an army in one of our cities, or finish what it builds.',
      ],
      [
        'disease',
        { city, count: 2 },
        'Disease from the land around it has killed 2 citizens of Seoul.',
      ],
      [
        'ran-out',
        { resource: { _: 'Rubber' } },
        'There is none left here: Rubber. More has been found somewhere else in the world.',
      ],
      [
        'colony.theirs',
        { player: { civilization: { _: 'Korean' } } },
        'The borders of the Koreans have reached one of our colonies, and it is lost.',
      ],
      [
        'structure.lost',
        {
          hit: { _: 'RadarTower' },
          player: { civilization: { _: 'Korean' } },
        },
        'The borders of the Koreans have reached this Radar Tower of ours, and we have lost it.',
      ],
      [
        'structure.gained.unmet',
        { hit: { _: 'Airfield' } },
        'Our borders have reached this Airfield, and it is ours.',
      ],
      [
        'ransacked',
        { city: { name: 'Seoul' } },
        'Barbarians have ransacked Seoul, and found nothing worth taking.',
      ],
      [
        'unpaid',
        { gone: { _: 'Archer' } },
        'We could not pay for all of our units, and have lost one: Archer.',
      ],
      [
        'unit-disease',
        { by },
        'Our Bomber has been lost to disease from the land it was dug in on.',
      ],
      [
        'enslaved',
        { loser: { _: 'Archer' }, unit: { _: 'Workers' } },
        'From the enemy’s Archer, we have taken a unit to serve us: Workers.',
      ],
    ] as [string, object, string][]
  ).forEach(([key, data, expected]) =>
    expect(
      key,
      noticeText({ key: `Civ3.${key}`, data } as never, 'body', true),
      expected
    )
  );

  // The amount has its mark, in characters that don't show.
  expect(
    'ransacked',
    ['gold', 'shields'].map((what) =>
      noticeText(
        {
          key: `Civ3.ransacked.${what}`,
          data: { city: { name: 'Seoul' }, [what]: 12 },
        } as never,
        'body',
        true
      ).replace(/[\u{E0000}-\u{E007F}]/gu, '')
    ),
    [
      'Barbarians have ransacked Seoul, and carried off 12 gold.',
      'Barbarians have ransacked Seoul, and wrecked 12 shields of what it was building.',
    ]
  );
  // Who's in which war with whom, and who has agreed to what against whom.
  const [koreans, mongols, vikings] = ['Korean', 'Mongol', 'Viking'].map(
    (_) => ({ civilization: { _ } })
  );

  (
    [
      [
        'aid.ours',
        { victim: koreans, attacker: mongols },
        'The Mongols have attacked the Koreans. By our mutual protection pact, we are now at war with them.',
      ],
      [
        'aid.for-us',
        { protector: koreans, attacker: mongols },
        'By our mutual protection pact, the Koreans are now at war with the Mongols, who attacked us.',
      ],
      [
        'aid.for-us.unmet',
        { protector: koreans },
        'By our mutual protection pact, the Koreans are now at war with those who attacked us.',
      ],
      [
        'aid.against-us',
        { protector: koreans, victim: mongols },
        'The Koreans have a mutual protection pact with the Mongols, and are now at war with us.',
      ],
      [
        'aid.against-us.unmet',
        { protector: koreans },
        'The Koreans have a mutual protection pact with those we attacked, and are now at war with us.',
      ],
      [
        'aid.theirs',
        { protector: koreans, victim: mongols, attacker: vikings },
        'The Vikings have attacked the Mongols. By a mutual protection pact, the Koreans are now at war with the Vikings.',
      ],
      [
        'alliance.against-us',
        { one: koreans, two: mongols },
        'The Koreans and the Mongols have made a military alliance against us, and are both at war with us.',
      ],
      [
        'alliance.theirs',
        { one: koreans, two: mongols, enemy: vikings },
        'The Koreans and the Mongols have made a military alliance against the Vikings, and are both at war with them.',
      ],
      [
        'embargo.against-us',
        { one: koreans, two: mongols },
        'The Koreans and the Mongols have agreed to make no new trades in luxuries or strategic resources with us.',
      ],
      [
        'embargo.theirs',
        { one: koreans, two: mongols, enemy: vikings },
        'The Koreans and the Mongols have agreed to make no new trades in luxuries or strategic resources with the Vikings.',
      ],
    ] as [string, object, string][]
  ).forEach(([key, data, expected]) =>
    expect(
      key,
      noticeText({ key: `Civ3.${key}`, data } as never, 'body', true),
      expected
    )
  );

  // A government goes by one name in a report as anywhere else, though it saves under another.
  expect(
    'governments in a report',
    ['FascismGovernment', 'FeudalismGovernment'].map((name) =>
      i18next.t(`${name}.name`, { ns: 'government' })
    ),
    ['Fascism', 'Feudalism']
  );

  // How a leader feels, in Civilization III's words, and in Civilization II's still.
  expect(
    'attitudes',
    ['gracious', 'cautious', 'furious', 8].map(attitudeName),
    ['Gracious', 'Cautious', 'Furious', 'Furious']
  );

  expect(
    'what its notices are about',
    [
      'ransacked.gold',
      'unpaid',
      'resistance',
      'aid.ours',
      'alliance.theirs',
      'embargo.against-us',
      'colony.ours',
    ].map((key) => noticeCategory(`Civ3.${key}`)),
    ['military', 'gold', 'civics', 'diplomacy', 'diplomacy', 'diplomacy', null]
  );

  // Under names of its own, whatever order the words are loaded in.
  expect(
    'colony spent, and missile stopped',
    [
      ['Civ3.colony.spent', {}],
      [
        'Unit.nuclear-stopped.missile-defence',
        { player: { civilization: { _: 'Korean' } } },
      ],
      ['Unit.nuclear-stopped.missile-defence.ours', { unit }],
    ].map(([key, data]) => noticeText({ key, data } as never, 'body', true)),
    [
      'There is nothing left to work at one of our colonies, and it isn’t needed any more.',
      'A nuclear attack by the Koreans was stopped by the Strategic Missile Defense.',
      'Our Tank was stopped by the Strategic Missile Defense and lost.',
    ]
  );

  // Every game's page has these words, so what an add-on or another game says of the same things is left alone.
  expect(
    'what is not its own to say',
    [
      i18next.t('Civilopedia.text.UpgradeUnit').includes('Barracks'),
      i18next.t('Civilopedia.text.UpgradeUnit_civ3').includes('Barracks'),
      i18next.t('LeonardosWorkshop.name', { ns: 'wonder' }),
      noticeText(
        { key: 'Unit.nuclear-stopped.ours', data: { unit } } as never,
        'body',
        true
      ),
    ],
    [
      false,
      true,
      'Leonardo’s Workshop',
      'Our Tank was stopped by SDI Defense and lost.',
    ]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3Page (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3Page (${checks} checks)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL civ3Page: ${error?.stack ?? error}\n`);
  process.exit(1);
});
