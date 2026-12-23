// The City states report and its notices (the City states add-on's ui-city-states), in the words a player reads.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import type { ReportedCityState } from '@civ-clone/base-city-state-influence/report';
import type { ShownLine } from '@civ-clone/ui-client/lib/shownLines';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import { cityStateLines } from '@civ-clone/ui-city-states/cityStates';
import i18next, { t } from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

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
    process.stderr.write(
      `FAIL cityStatesReport: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

const venice: ReportedCityState = {
    id: 'Player-4',
    civilization: 'Venetian',
    type: 'LuxuriesCityState',
    influence: 34,
    standing: 'friend',
    friendAt: 30,
    allyAt: 60,
    ally: { own: false, civilization: null },
    bonuses: [
      {
        yield: 'Luxuries',
        friend: { amount: 2, cities: 2 },
        ally: { amount: 2, cities: 4 },
      },
    ],
    gifts: [
      { gold: 50, worth: 10 },
      { gold: 100, worth: 22 },
    ],
    peaceIn: null,
  },
  said = (lines: ShownLine[]): string[] =>
    lines.map((line) =>
      line.kind === 'fact'
        ? `${line.label}: ${line.value}`
        : line.kind === 'command'
        ? `[${line.label}]${line.disabled ? ' off' : ''}`
        : 'text' in line
        ? line.text
        : line.kind
    ),
  notice = (key: string, data: object): string =>
    t(`${key}.body`, { ns: 'notification', ...data });

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-civilization/en');
  await import('@civ-clone/ui-city-states/translations/en');

  expect(
    'New Game names the add-on',
    t('city-states.name', { ns: 'addon' }),
    'City states'
  );

  expect('with none met, it says so', said(cityStateLines([], 0, null)), [
    'We haven’t met any city states.',
  ]);

  const orders: unknown[] = [],
    lines = cityStateLines([venice], 60, (order) => orders.push(order));

  expect(
    'each is told with its type, how we stand, what it gives, and the gifts we can afford',
    said(lines),
    [
      'A city state’s friends have at least 30 influence with it. Its ally has the most, and at least 60. Gifts bring influence, which fades each turn.',
      'Venice',
      'Type: Luxuries',
      'Our influence: 34: we are friends',
      'Ally: A civilization we haven’t met',
      'Gives a friend: +2 in each of the 2 largest cities',
      'Gives its ally: +2 in each of the 4 largest cities',
      '[Give 50 gold for 10 influence]',
      '[Give 100 gold for 22 influence] off',
    ]
  );

  lines.forEach((line) => {
    if (line.kind === 'command' && !line.disabled) {
      line.run();
    }
  });
  expect('a gift is asked for with what it was shown to be worth', orders, [
    { name: 'GiveGift', cityState: 'Player-4', gold: 50, worth: 10 },
  ]);

  const war = {
    ...venice,
    gifts: [],
    influence: -60,
    standing: 'none' as const,
  };

  expect(
    'at war, it says when it makes peace, and offers it once it will',
    [3, 1, 0].map((peaceIn) =>
      said(cityStateLines([{ ...war, peaceIn }], 60, () => {})).slice(7)
    ),
    [
      [
        'We are at war with it. It will make peace once we go 3 more turns without attacking it.',
      ],
      [
        'We are at war with it. It will make peace once we go 1 more turn without attacking it.',
      ],
      ['We are at war with it. It is ready to make peace.', '[Make peace]'],
    ]
  );
  expect(
    'off our own turn, it says so and offers nothing',
    [
      cityStateLines([venice], 60, null).some(({ kind }) => kind === 'command'),
      said(cityStateLines([venice], 60, null))[1],
    ],
    [false, 'We can only deal with city states on our own turn.']
  );

  expect(
    'the notices read as sentences, and name only who we have met',
    [
      notice('CityStates.met', {
        civilization: 'Venetian',
        type: 'GoldCityState',
      }),
      ...['friend', 'ally', 'fallen', 'war', 'outdone', 'outdone-unmet'].map(
        (context) =>
          notice('CityStates.standing', {
            civilization: 'Venetian',
            context,
            ally: 'Roman',
          })
      ),
      ...['not-ally', 'not-friend'].map((context) =>
        notice('CityStates.standing', { civilization: 'Venetian', context })
      ),
      ...['taken', 'refused'].map((context) =>
        notice('CityStates.gift', {
          civilization: 'Venetian',
          context,
          influence: 22,
        })
      ),
      notice('CityStates.peace', { civilization: 'Venetian' }),
      notice('CityStates.no-talks', { civilization: 'Venetian' }),
    ],
    [
      'We have met Venice, a city state. Type: Gold. It is at peace with us. Send it gifts from the City states report to become its friend.',
      'We are now friends with Venice.',
      'We are now the ally of Venice.',
      'The city state of Venice has fallen, and our influence there is gone.',
      'We have gone to war with Venice, and are its friends no longer.',
      'The Romans have taken our place as the ally of Venice.',
      'A civilization we haven’t met has taken our place as the ally of Venice.',
      'Our influence has fallen, and we are no longer the ally of Venice.',
      'Our influence has fallen, and we are no longer friends with Venice.',
      'Our gift has been sent to Venice. We now have 22 influence there.',
      'Our gift to Venice wasn’t sent, as something changed meanwhile. The City states report shows what we can send now.',
      'We have made peace with Venice.',
      'Venice is a city state, and won’t hold talks with our Diplomat. Gifts, and peace after a war, are made from the City states report.',
    ]
  );

  expect(
    'and their titles say what happened on their own',
    [
      ...[
        'friend',
        'ally',
        'fallen',
        'war',
        'outdone',
        'outdone-unmet',
        'not-ally',
        'not-friend',
      ].map((context) => ['CityStates.standing', context]),
      ['CityStates.gift', 'taken'],
      ['CityStates.gift', 'refused'],
      ['CityStates.met'],
      ['CityStates.peace'],
    ].map(([key, context]) =>
      t(`${key}.title`, {
        ns: 'notification',
        civilization: 'Venetian',
        context,
      })
    ),
    [
      'Friends with Venice',
      'Allied with Venice',
      'Venice has fallen',
      'At war with Venice',
      'No longer allied with Venice',
      'No longer allied with Venice',
      'No longer allied with Venice',
      'No longer friends with Venice',
      'Gift sent to Venice',
      'Gift to Venice not sent',
      'We have met Venice, a city state',
      'Peace with Venice',
    ]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL cityStatesReport (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS cityStatesReport (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL cityStatesReport: ${error.stack ?? error}\n`);
  process.exit(1);
});
