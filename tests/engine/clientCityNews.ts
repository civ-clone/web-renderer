// The client's city news and notifications (#400, #420, #449), checked with plain data and a stub transport: what each
//  city's news in one engine call says, and which outcome wins when several happened; that the news of one engine call
//  goes out once it is over, one notice per city, and news heard while it is told is told next; and that notifications
//  go through the filter, are held while the hold says so, and are sent in order when released.

import CityNewsCollector, {
  CityNews,
  cityNewsNotifications,
} from '@civ-clone/ui-worker-client/Client/cityNews';
import City from '@civ-clone/core-city/City';
import { DataFilter } from '@civ-clone/ui-worker-client/Client/visibilityFilter';
import Notification from '@civ-clone/ui-protocol/Notification';
import Notifier from '@civ-clone/ui-worker-client/Client/Notifier';
import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';
import { standalone } from '@civ-clone/ui-worker-client/Client/refs';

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
      'FAIL clientCityNews: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

// Only who they are is read, so a name each is enough.
const us = { name: 'us' } as unknown as Player,
  rival = { name: 'rival' } as unknown as Player,
  settlers = { name: 'Settlers' } as unknown as Unit,
  other = { name: 'other' } as unknown as Player,
  city = (name: string) => ({ name } as unknown as City),
  news = (overrides: Partial<CityNews>): CityNews => ({
    ours: true,
    lost: null,
    famine: false,
    famineUnitLost: null,
    abandoned: false,
    told: false,
    toldGone: false,
    plundered: null,
    ...overrides,
  }),
  // A notification as a list: its key, whether it is a bubble, and its data with each object named.
  describe = (notification: Notification) => [
    notification.key(),
    notification.bubble(),
    Object.fromEntries(
      Object.entries(notification.data()).map(([key, value]) => [
        key,
        (value as { name: string } | null)?.name ?? null,
      ])
    ),
  ],
  outcome = (entry: CityNews, player: Player = us) =>
    cityNewsNotifications([[city('Rome'), entry]], player).map(describe),
  tick = () => new Promise((resolve) => setTimeout(resolve, 0));

(async () => {
  // cityNewsNotifications

  expect(
    'a city captured from us',
    outcome(news({ lost: { from: us, by: rival, destroyed: false } })),
    [
      [
        'City.captured-from-us',
        true,
        { city: 'Rome', capturingPlayer: 'rival', originalPlayer: 'us' },
      ],
    ]
  );

  expect(
    'a city captured from us and destroyed by the capture',
    outcome(
      news({
        lost: { from: us, by: rival, destroyed: true },
      })
    ),
    [['City.destroyed-by', true, { city: 'Rome', player: 'rival' }]]
  );

  expect(
    'a city of ours destroyed by a player',
    outcome(news({ lost: { from: us, by: rival, destroyed: true } })),
    [['City.destroyed-by', true, { city: 'Rome', player: 'rival' }]]
  );

  expect(
    'a city of ours destroyed by no one',
    outcome(news({ lost: { from: us, by: null, destroyed: true } })),
    [['City.destroyed', true, { city: 'Rome' }]]
  );

  // Removed by its own Settlers (#969): told once that it was abandoned, not that it was destroyed.
  expect(
    'a city of ours abandoned by its Settlers',
    outcome(
      news({ abandoned: true, lost: { from: us, by: null, destroyed: true } })
    ),
    [['City.abandoned', true, { city: 'Rome' }]]
  );

  expect(
    'a city of ours abandoned and starving: the abandoning is told',
    outcome(
      news({
        abandoned: true,
        famine: true,
        lost: { from: us, by: null, destroyed: true },
      })
    ),
    [['City.abandoned', true, { city: 'Rome' }]]
  );

  expect(
    'a city of ours said to be abandoned, but standing, tells nothing of it',
    outcome(news({ abandoned: true })),
    []
  );

  expect(
    "a rival's city abandoned by its Settlers tells us nothing",
    outcome(
      news({
        ours: false,
        abandoned: true,
        lost: { from: rival, by: null, destroyed: true },
      })
    ),
    []
  );

  expect('a city of ours starving', outcome(news({ famine: true })), [
    ['City.food-storage-exhausted', false, { city: 'Rome' }],
  ]);

  // With the unit it cost (#969): "Settlers lost." in place of "Famine feared.".
  expect(
    'a city of ours starving that loses a unit',
    outcome(news({ famine: true, famineUnitLost: settlers })),
    [
      [
        'City.food-storage-exhausted.unit-lost',
        false,
        { city: 'Rome', unit: 'Settlers' },
      ],
    ]
  );

  expect(
    "a rival's city starving that loses a unit tells us nothing",
    outcome(news({ ours: false, famine: true, famineUnitLost: settlers })),
    []
  );

  expect(
    'a city of ours starving and captured: the capture is told',
    outcome(
      news({
        famine: true,
        lost: { from: us, by: rival, destroyed: false },
      })
    ),
    [
      [
        'City.captured-from-us',
        true,
        { city: 'Rome', capturingPlayer: 'rival', originalPlayer: 'us' },
      ],
    ]
  );

  expect(
    'a city of ours starving and destroyed: the destruction is told',
    outcome(
      news({ famine: true, lost: { from: us, by: null, destroyed: true } })
    ),
    [['City.destroyed', true, { city: 'Rome' }]]
  );

  expect(
    'a city gone by our own order is told by the notice that says so',
    outcome(
      news({
        lost: { from: us, by: null, destroyed: true },
        toldGone: true,
      })
    ),
    []
  );

  expect('a city of ours with nothing to tell', outcome(news({})), []);

  expect(
    "a rival's city starving, destroyed or captured tells us nothing",
    [
      news({ ours: false, famine: true }),
      news({
        ours: false,
        lost: { from: other, by: rival, destroyed: true },
      }),
      news({
        ours: false,
        lost: { from: other, by: rival, destroyed: false },
      }),
    ].map((entry) => outcome(entry)),
    [[], [], []]
  );

  expect(
    'the news is told for whose it is',
    outcome(
      news({ ours: false, lost: { from: rival, by: us, destroyed: false } }),
      rival
    ),
    [
      [
        'City.captured-from-us',
        true,
        { city: 'Rome', capturingPlayer: 'us', originalPlayer: 'rival' },
      ],
    ]
  );

  expect(
    'several cities are told in order',
    cityNewsNotifications(
      [
        [city('Rome'), news({ famine: true })],
        [city('Veii'), news({ ours: false, famine: true })],
        [
          city('Antium'),
          news({ lost: { from: us, by: null, destroyed: true } }),
        ],
      ],
      us
    ).map(describe),
    [
      ['City.food-storage-exhausted', false, { city: 'Rome' }],
      ['City.destroyed', true, { city: 'Antium' }],
    ]
  );

  // The gold plundered in a capture, after the capture (#1612), in words of its own for a revolt.
  const plunder = (incited: boolean, captor: Player = rival, loser = us) => ({
      captor,
      loser,
      amount: 40,
      incited,
    }),
    keysOf = (entry: CityNews, player: Player = us) =>
      outcome(entry, player).map(([key]) => key);

  expect(
    'a city captured from us: the capture, then the plunder',
    keysOf(
      news({
        lost: { from: us, by: rival, destroyed: false },
        plundered: plunder(false),
      })
    ),
    ['City.captured-from-us', 'City.plundered']
  );
  expect(
    'a city of ours incited to revolt: the capture, then the plunder in words of its own',
    keysOf(
      news({
        lost: { from: us, by: rival, destroyed: false },
        plundered: plunder(true),
      })
    ),
    ['City.captured-from-us', 'City.plundered-in-revolt']
  );
  expect(
    'a city of ours razed in its capture: the destruction, then the plunder',
    keysOf(
      news({
        lost: { from: us, by: rival, destroyed: true },
        plundered: plunder(false),
      })
    ),
    ['City.destroyed-by', 'City.plundered']
  );
  expect(
    'a city we capture, or incite, tells us of the plunder alone, the capture being told as it happens',
    [false, true].map((incited) =>
      keysOf(news({ plundered: plunder(incited, us, rival) }))
    ),
    [['City.plundered-by-us'], ['City.plundered-by-us-in-revolt']]
  );
  expect(
    'with its city and amount',
    cityNewsNotifications(
      [[city('Rome'), news({ plundered: plunder(false, us, rival) })]],
      us
    ).map((notification) => notification.data().amount),
    [40]
  );
  expect(
    'a plunder between two rivals tells us nothing',
    keysOf(news({ ours: false, plundered: plunder(false, rival, other) })),
    []
  );
  expect(
    'the plunders of several cities come after all their other news',
    cityNewsNotifications(
      [
        [
          city('Rome'),
          news({
            lost: { from: us, by: rival, destroyed: false },
            plundered: plunder(false),
          }),
        ],
        [city('Veii'), news({ famine: true })],
      ],
      us
    ).map((notification) => notification.key()),
    ['City.captured-from-us', 'City.food-storage-exhausted', 'City.plundered']
  );

  // CityNewsCollector

  const told: unknown[] = [],
    rome = { name: 'Rome', player: () => us } as unknown as City,
    veii = { name: 'Veii', player: () => rival } as unknown as City,
    antium = { name: 'Antium', player: () => us } as unknown as City,
    collector = new CityNewsCollector(
      () => us,
      (notification) => told.push(describe(notification))
    );

  // One engine call: Rome starves and is captured, Veii (a rival's) starves, Antium starves and loses its Settlers.
  collector.of(rome).famine = true;
  collector.of(rome).lost = { from: us, by: rival, destroyed: false };
  collector.of(veii).famine = true;
  Object.assign(collector.of(antium), {
    famine: true,
    famineUnitLost: settlers,
  });

  expect('nothing is told while the engine call is under way', told, []);

  await Promise.resolve();

  expect('once it is over, one notice per city, in the order heard of', told, [
    [
      'City.captured-from-us',
      true,
      { city: 'Rome', capturingPlayer: 'rival', originalPlayer: 'us' },
    ],
    [
      'City.food-storage-exhausted.unit-lost',
      false,
      { city: 'Antium', unit: 'Settlers' },
    ],
  ]);

  told.splice(0);

  await tick();

  expect('and nothing more after it', told, []);

  collector.of(antium).lost = { from: us, by: null, destroyed: true };

  await Promise.resolve();

  expect('the next engine call is news afresh', told, [
    ['City.destroyed', true, { city: 'Antium' }],
  ]);

  told.splice(0);

  // Abandoned (#969): read during the engine call without making news of it, then told once it is over.
  const readBefore = collector.abandoned(antium);

  await tick();

  const nothingMade = told.length;

  collector.of(antium).abandoned = true;

  const readDuring = collector.abandoned(antium);

  collector.of(antium).lost = { from: us, by: null, destroyed: true };

  await Promise.resolve();

  expect(
    'whether a city was abandoned is read without making news, and told once the call is over',
    [readBefore, nothingMade, readDuring, told, collector.abandoned(antium)],
    [false, 0, true, [['City.abandoned', true, { city: 'Antium' }]], false]
  );

  told.splice(0);

  // News heard while the last is told, as when telling it makes something else happen (#503): it is told next, not
  //  dropped with what was told.
  let reentered = false;

  const reentrant = new CityNewsCollector(
    () => us,
    (notification) => {
      told.push(describe(notification));

      if (!reentered) {
        reentered = true;
        reentrant.of(antium).lost = {
          from: us,
          by: null,
          destroyed: true,
        };
      }
    }
  );

  reentrant.of(rome).famine = true;

  await tick();

  expect('news heard while news is told is told after it', told, [
    ['City.food-storage-exhausted', false, { city: 'Rome' }],
    ['City.destroyed', true, { city: 'Antium' }],
  ]);

  // Notifier

  const sent: [string, unknown][] = [],
    transport = {
      send: (channel: string, data: unknown) => sent.push([channel, data]),
    },
    localFilters: unknown[] = [],
    // Everything here is plain already, but for a secret, which the filter stands in for.
    dataFilter = ((localFilter: unknown) => {
      localFilters.push(localFilter);

      return (object: any) =>
        object?.secret === true ? { standIn: true } : object;
    }) as unknown as DataFilter,
    notifier = new Notifier(transport as any, dataFilter),
    keyOf = ([channel, payload]: [string, any]) => [
      channel,
      payload instanceof Notification,
      payload.objects[payload.hierarchy['#ref']].key,
    ];

  let held = false;

  const first = new Notification('First', {});

  notifier.notify(first);

  expect('with no hold, a notification is sent at once', sent.map(keyOf), [
    ['gameNotification', false, 'First'],
  ]);
  expect(
    'as the plain object it serialises to',
    sent[0][1],
    first.toPlainObject()
  );
  expect(
    'filtered to stand-alone references',
    localFilters.map((filter) => filter === standalone),
    [true]
  );

  sent.splice(0);

  notifier.notify(new Notification('Secret', { who: { secret: true } }));

  const [[, secret]] = sent as [string, any][];

  expect(
    "what a notification refers to goes as the filter's stand-in",
    secret.objects[secret.hierarchy['#ref']].data,
    { who: { standIn: true } }
  );

  sent.splice(0);

  notifier.holdWhile(() => held);
  notifier.notify(new Notification('Second', {}));

  expect('a hold that says no holds nothing', sent.map(keyOf), [
    ['gameNotification', false, 'Second'],
  ]);

  sent.splice(0);
  held = true;

  notifier.notify(new Notification('Third', {}));
  notifier.notify(new Notification('Fourth', {}));

  expect('while held, nothing is sent', sent, []);

  held = false;

  expect('nor when the hold ends, before the release', sent, []);

  notifier.release();

  expect('a release sends what was held, in order', sent.map(keyOf), [
    ['gameNotification', false, 'Third'],
    ['gameNotification', false, 'Fourth'],
  ]);

  sent.splice(0);
  notifier.release();

  expect('and only once', sent, []);

  notifier.notify(new Notification('Fifth', {}));

  expect('after it, a notification is sent at once', sent.map(keyOf), [
    ['gameNotification', false, 'Fifth'],
  ]);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL clientCityNews (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS clientCityNews (${checks} checks)\n`);
})();
