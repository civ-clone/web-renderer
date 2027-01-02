// The City states report and its notices (the City states add-on's ui-city-states), in the words a player reads.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';
import './lib/interfaces';

import type { ReportedCityState } from '@civ-clone/base-city-state-influence/report';
import type {
  ShownLine,
  ShownTable,
} from '@civ-clone/ui-client/lib/shownLines';
import type { City, Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import type GameMap from '@civ-clone/ui-client/lib/GameMap';
import { playerCityOpener } from '@civ-clone/ui-client/lib/cityOpeners';
import { showPlacesWith } from '@civ-clone/ui-client/lib/mapPlaces';
import type Transport from '@civ-clone/ui-client/Transport';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import {
  cityStateLines,
  cityStateTable,
  statusOf,
} from '@civ-clone/ui-city-states/cityStates';
import { openIntelligenceReport } from '@civ-clone/ui-client/lib/reports';
import page from '@civ-clone/ui-city-states/page';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/builtInActions';
import { attitudeName } from '@civ-clone/ui-client/lib/relations';
import { relationStatus } from '@civ-clone/ui-client/lib/relationStatuses';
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
    change: -1,
    standing: 'friend',
    friendAt: 30,
    allyAt: 60,
    most: null,
    landCost: 0,
    onLand: false,
    ally: { own: false, civilization: null },
    bonuses: [
      {
        yield: 'Luxuries',
        friend: { amount: 2, cities: 2 },
        ally: { amount: 2, cities: 4 },
      },
    ],
    gifts: [
      { gold: 75, worth: 10 },
      { gold: 150, worth: 22 },
    ],
    peaceIn: null,
  },
  said = (lines: ShownLine[]): string[] =>
    lines.map((line) =>
      line.kind === 'fact'
        ? `${line.label}: ${line.value}`
        : line.kind === 'command'
        ? `[${line.label}]${line.disabled ? ' off' : ''}`
        : line.kind === 'meter'
        ? `${line.label}: ${line.value} of ${
            line.most
          }, marked at ${line.marks?.join(', ')}`
        : line.kind === 'story'
        ? line.heading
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

  const shownTable = (cityStates: ReportedCityState[]): ShownTable =>
      cityStateTable(cityStates, (cityState) => opened.push(cityState.id)).find(
        (line): line is ShownTable => line.kind === 'table'
      )!,
    opened: string[] = [],
    war = {
      ...venice,
      gifts: [],
      influence: -60,
      standing: 'none' as const,
      landCost: 0,
    };

  expect('with none met, it says so', said(cityStateTable([], () => {})), [
    'We haven’t met any city states.',
  ]);
  expect(
    'the report is a row for each: its name, type, how we stand, our influence and its ally',
    [shownTable([venice]).columns, shownTable([venice]).rows[0]!.cells],
    [
      ['Name', 'Type', 'Status', 'Our influence', 'Ally'],
      [
        'Venice',
        'Luxuries',
        [{ text: 'Friends', tone: 'positive' }],
        34,
        'A civilization we haven’t met',
      ],
    ]
  );
  shownTable([venice]).rows[0]!.open!();
  expect('which opens its window', opened, ['Player-4']);

  expect(
    'how we stand is said in place of the treaty, and sorts among them',
    [
      { ...venice, standing: 'none' as const },
      { ...venice, influence: -12, standing: 'none' as const },
      venice,
      { ...venice, standing: 'ally' as const },
      { ...war, peaceIn: 3 },
    ].map(statusOf),
    [
      { text: 'Neutral', tone: null, rank: 3 },
      { text: 'Angry', tone: 'negative', rank: 2.5 },
      { text: 'Friends', tone: 'positive', rank: 3.5 },
      { text: 'Allies', tone: 'positive', rank: 4 },
      { text: 'At war', tone: 'negative', rank: 0 },
    ]
  );

  const orders: unknown[] = [],
    lines = cityStateLines(venice, 90, (order) => orders.push(order));

  expect(
    'its window tells how we stand, its type, what it gives, and the gifts we can afford',
    said(lines),
    [
      'Status: Friends',
      'Our influence: 34 (-1 / turn) of 100, marked at 30, 60',
      'Its friends have at least 30 influence. Its ally has the most, and at least 60. Gifts bring influence, which fades each turn.',
      'Type: Luxuries',
      'Ally: A civilization we haven’t met',
      'Gives a friend: +2 in each of the 2 largest cities',
      'Gives its ally: +2 in each of the 4 largest cities',
      'All our units can come and go on its land.',
      '[Give 75 gold for 10 influence]',
      '[Give 150 gold for 22 influence] off',
    ]
  );

  expect(
    'beside our influence, it says what the next turn changes, and the bar holds as much as there is',
    [
      { change: -0.5, influence: 249.5 },
      { change: -13, influence: 5 },
      { change: 1, influence: -7 },
      { change: 0, influence: 0 },
      { change: -1, influence: 34, most: 50 },
    ].map(
      (those) => said(cityStateLines({ ...venice, ...those }, 90, null))[2]
    ),
    [
      'Our influence: 249.5 (-0.5 / turn) of 249.5, marked at 30, 60',
      'Our influence: 5 (-13 / turn) of 100, marked at 30, 60',
      'Our influence: -7 (+1 / turn) of 100, marked at 30, 60',
      'Our influence: 0 of 100, marked at 30, 60',
      'Our influence: 34 (-1 / turn) of 50, marked at 30, 60',
    ]
  );

  lines.forEach((line) => {
    if (line.kind === 'command' && !line.disabled) {
      line.run();
    }
  });
  expect('a gift is asked for with what it was shown to be worth', orders, [
    { name: 'GiveGift', cityState: 'Player-4', gold: 75, worth: 10 },
  ]);

  expect(
    'before we’re friends, it says what being on its land costs, or is costing',
    [false, true].map(
      (onLand) =>
        said(
          cityStateLines(
            { ...venice, standing: 'none', landCost: 12, onLand },
            60,
            null
          )
        ).slice(-1)[0]
    ),
    [
      'Each turn we end with military units on its land, however many, costs us 12 influence. Our other units can come and go.',
      'We have military units on its land. Each turn we end with any there costs us 12 influence.',
    ]
  );

  expect(
    'at war, it says when it makes peace, and offers it once it will',
    [3, 1, 0].map((peaceIn) =>
      said(cityStateLines({ ...war, peaceIn }, 90, () => {})).slice(7)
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
      cityStateLines(venice, 90, null).some(({ kind }) => kind === 'command'),
      said(cityStateLines(venice, 90, null))[0],
    ],
    [false, 'We can only deal with city states on our own turn.']
  );

  // The page's part, with the interface's reports drawn, and the Intelligence Report's row for it.
  const scope = new GameScope(),
    sent: unknown[] = [],
    // How it feels toward us, where the rules keep it.
    attitude = 2,
    row = {
      civilization: 'Venetian',
      colors: null,
      leader: null,
      leaderTitle: null,
      treaty: 'peace',
      attitude: null,
      theirEmbassy: false,
      talks: false,
      offers: null,
      firstMet: null,
      details: null,
    },
    transport = {
      request: async (request: { channel(): string }) =>
        request.channel() === 'intelligence'
          ? [
              { ...row, attitude },
              { ...row, civilization: 'Roman' },
            ]
          : true,
      send: (_: string, data: unknown): void => void sent.push(data),
    } as unknown as Transport,
    player = {
      cityStates: [{ ...venice, at: { x: 7, y: 3 } }],
      treasuries: [{ yield: { _: 'Gold' }, value: 90 }],
    } as unknown as Player,
    settle = (): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, 0)),
    windows = (): HTMLElement[] =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          'dialog.window:not(.ui-window-ghost)'
        )
      ),
    titles = (): (string | undefined)[] =>
      windows().map((window) =>
        window.querySelector('h3, h2, header')?.textContent?.trim()
      );

  page(scope);

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);
    openIntelligenceReport(transport, null, player);
    await settle();

    const report = windows()[0]!,
      rows = report.querySelectorAll<HTMLElement>(
        'tbody tr, section.civilization'
      );

    expect(
      `the Intelligence Report says how we stand with a city state, and the treaty with anyone else (${look})`,
      [
        /Friends/.test(rows[0]!.textContent!),
        /peace/i.test(rows[0]!.textContent!),
        /peace/i.test(rows[1]!.textContent!),
      ],
      [true, false, true]
    );
    expect(
      `and still how it feels toward us, where the rules keep it (${look})`,
      rows[0]!.textContent!.includes(attitudeName(attitude)),
      true
    );

    (rows[0]!.querySelector<HTMLElement>('button.about') ?? rows[0]!).click();
    expect(
      `and opens its window over the report (${look})`,
      [windows().length, titles()[1]?.includes('Venice')],
      [2, true]
    );

    const bar = windows()[1]!.querySelector<HTMLElement>('.progress-bar')!;

    expect(
      `with our influence as a bar, marked where friends and allies start (${look})`,
      [
        bar.dataset.tone,
        bar.querySelector<HTMLElement>('.fill')!.style.width,
        Array.from(bar.querySelectorAll<HTMLElement>('.mark')).map(
          ({ style }) => style.left
        ),
      ],
      ['positive', '34%', ['30%', '60%']]
    );

    Array.from(windows()[1]!.querySelectorAll<HTMLElement>('button'))
      .find(({ textContent }) => textContent?.startsWith('Give 75 gold'))!
      .click();
    await settle();
    expect(
      `a gift closes both, as what they say is about to change (${look})`,
      [windows().length, sent.splice(0)],
      [0, [{ name: 'GiveGift', cityState: 'Player-4', gold: 75, worth: 10 }]]
    );
  }

  // Where it is, from the reports, and its window from its city on the map.
  const footer = (window: HTMLElement): (string | undefined)[] =>
      Array.from(window.querySelectorAll<HTMLElement>('footer button')).map(
        (button) => button.textContent?.trim()
      ),
    shown: string[] = [],
    closeAll = (): void =>
      windows()
        .reverse()
        .forEach((window) =>
          window.querySelector<HTMLElement>('header .close')!.click()
        ),
    leaveMap = showPlacesWith((x, y) => void shown.push(`${x},${y}`)),
    openFromReport = async (reader: Player): Promise<HTMLElement> => {
      openIntelligenceReport(transport, null, reader);
      await settle();

      const row = windows()[0]!.querySelectorAll<HTMLElement>(
        'tbody tr, section.civilization'
      )[0]!;

      (row.querySelector<HTMLElement>('button.about') ?? row).click();
      await settle();

      return windows()[1]!;
    },
    cityOf = (civilization: string): City =>
      ({
        id: 'City-9',
        player: { id: 'Player-9', civilization: { _: civilization } },
        tile: { x: 7, y: 3 },
      } as unknown as City),
    portal = {
      playerId: () => 'Player-1',
      transport: () => transport,
    } as unknown as GameMap,
    opener = playerCityOpener(() => player);

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);

    const fromReport = await openFromReport(player);

    expect(
      `its window has a button for where it is, beside Close (${look})`,
      footer(fromReport),
      ['Close', 'Show on map']
    );
    fromReport.querySelector<HTMLElement>('footer .show-on-map')!.click();
    expect(
      `which shows it, and closes the window (${look})`,
      [shown.splice(0), windows().length],
      [['7,3'], 1]
    );
    closeAll();

    const unseen = await openFromReport({
      ...player,
      cityStates: [{ ...venice, at: null }],
    } as unknown as Player);

    expect(
      `but not where we haven’t seen it (${look})`,
      footer(unseen).includes('Show on map'),
      false
    );
    closeAll();

    expect(
      `its city on the map opens its window too, and no one else’s does (${look})`,
      ['Venetian', 'Roman'].map((civilization) =>
        opener.opens(cityOf(civilization), portal)
      ),
      [true, false]
    );
    opener.open(cityOf('Venetian'), portal);
    await settle();
    expect(
      `with no need to show where that is (${look})`,
      [
        windows().length,
        titles()[0]?.includes('Venice'),
        footer(windows()[0]!).includes('Show on map'),
      ],
      [1, true, false]
    );
    opener.open(cityOf('Venetian'), portal);
    await settle();
    expect(
      `and chosen again, it’s the one window still (${look})`,
      windows().length,
      1
    );
    closeAll();

    // Chosen on the map with its window open over a report: the report is out of date once a gift is sent, all the same.
    await openFromReport(player);
    opener.open(cityOf('Venetian'), portal);
    await settle();

    const beside = windows().length;

    Array.from(document.querySelectorAll<HTMLElement>('dialog button'))
      .find(({ textContent }) => textContent?.startsWith('Give 75 gold'))!
      .click();
    await settle();
    expect(
      `a gift from it closes the report it was first opened over (${look})`,
      [beside, windows().length, sent.splice(0).length],
      [2, 0, 1]
    );
    closeAll();
  }

  leaveMap();

  // A notice about one leads to its window, and any other doesn't.
  const buttons = (window: HTMLElement): HTMLElement[] =>
      Array.from(window.querySelectorAll<HTMLElement>('footer button')),
    words = (button: HTMLElement): string | undefined =>
      button.textContent?.replace(/\s*Enter$/, '').trim(),
    openNotice = (key: string, data: object, reader?: Player): HTMLElement => {
      activatePlayerAction(
        {
          _: 'Notice',
          id: 'notice-0',
          value: {
            city: null,
            dismiss: () => {},
            notification: { bubble: true, key, data },
            unit: null,
          },
        } as unknown as PlayerAction,
        {
          portal: {} as GameMap,
          transport,
          ...(reader === undefined ? {} : { player: reader }),
        }
      );

      return windows()[0]!;
    },
    fallen = { civilization: 'Venetian', context: 'not-friend' };

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);

    const notice = openNotice('CityStates.standing', fallen, player);

    expect(
      `a notice about a city state has a button for its window, after OK (${look})`,
      buttons(notice).map(words),
      ['OK', 'View relationship with Venice']
    );
    buttons(notice)[1]!.click();
    await settle();
    expect(
      `which opens it in the notice’s place (${look})`,
      [
        windows().length,
        titles()[0]?.includes('Venice'),
        windows()[0]!.querySelector('.progress-bar') !== null,
      ],
      [1, true, true]
    );
    Array.from(windows()[0]!.querySelectorAll<HTMLElement>('button'))
      .find(({ textContent }) => textContent?.startsWith('Give 75 gold'))!
      .click();
    await settle();
    expect(
      `where gifts can be sent (${look})`,
      [windows().length, sent.splice(0)],
      [0, [{ name: 'GiveGift', cityState: 'Player-4', gold: 75, worth: 10 }]]
    );
  }

  expect(
    'one that has fallen, or a notice of something else, has only OK',
    [
      ['CityStates.standing', { civilization: 'Roman', context: 'fallen' }],
      ['City.captured', { civilization: 'Venetian' }],
    ].map(([key, data]) => {
      const notice = openNotice(key as string, data as object, player),
        said = buttons(notice).map(words);

      buttons(notice)[0]!.click();

      return said;
    }),
    [['OK'], ['OK']]
  );

  scope.dispose();
  expect(
    'and leaving the game takes its answer out',
    relationStatus('Venetian', { player, transport }),
    null
  );

  expect(
    'the notices read as sentences, and name only who we have met',
    [
      notice('CityStates.met', {
        civilization: 'Venetian',
        type: 'GoldCityState',
      }),
      notice('CityStates.met', {
        civilization: 'Venetian',
        type: 'GoldCityState',
        context: 'welcome',
        gold: 45,
      }),
      // One of an add-on's own that brings no words for it is told of all the same.
      ...['Gold', 'Relic'].map((context) =>
        notice('CityStates.present', {
          civilization: 'Venetian',
          context,
          amount: 25,
        })
      ),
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
      notice('CityStates.on-land', { civilization: 'Venetian', cost: 12 }),
      notice('CityStates.peace', { civilization: 'Venetian' }),
      notice('CityStates.no-talks', { civilization: 'Venetian' }),
    ],
    [
      'We have met Venice, a city state. Type: Gold. It is at peace with us. Send it gifts from the City states report to become its friend.',
      'We have met Venice, a city state, which welcomes us with a gift of 45 gold. Type: Gold. It is at peace with us. Send it gifts from the City states report to become its friend.',
      'Venice has sent us a gift of 25 gold.',
      'Venice has sent us a gift.',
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
      'We have military units on the land of Venice. Each turn we end with any there costs us 12 influence, unless we become friends.',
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
      ['CityStates.met', 'welcome'],
      ['CityStates.present', 'Gold'],
      ['CityStates.peace'],
    ].map(([key, context]) =>
      t(`${key}.title`, {
        ns: 'notification',
        civilization: 'Venetian',
        context,
        gold: 45,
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
      'Venice welcomes us with 45 gold',
      'A gift from Venice',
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
