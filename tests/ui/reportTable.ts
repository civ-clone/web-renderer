// The report table under the new interface (#744): headings that sort, and keep their sort across a redraw, numbers
//  in the locale's format, warnings as a class on the cell, rows that open their item and keep the focus, a totals row,
//  and the filter over its rows. Then City Status and Trade drawn with it, and the flag choosing them.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import plainJson from './lib/plainJson';
import './lib/interfaces';
import './lib/artPacks';

import { City, GameData, Player } from '@civ-clone/ui-protocol/types';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import CityStatusTable from '@civ-clone/ui-interface-modern/components/CityStatusTable';
import Portal from '@civ-clone/ui-map/components/Portal';
import LocaleProvider from '@civ-clone/ui-platform/LocaleProvider';
import ReportTable from '@civ-clone/ui-component-report-table/ReportTable';
import TradeTable from '@civ-clone/ui-interface-modern/components/TradeTable';
import Transport from '@civ-clone/ui-client/Transport';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import {
  openCityStatus,
  openCivilizationScore,
  openHappinessReport,
  openIntelligenceReport,
  openMilitaryReport,
  openTopCities,
  openTradeReport,
  openWondersReport,
} from '@civ-clone/ui-client/lib/reports';
import CivilizationScoreTable from '@civ-clone/ui-interface-modern/components/CivilizationScoreTable';
import IntelligenceTable from '@civ-clone/ui-interface-modern/components/IntelligenceTable';
import HappinessTable from '@civ-clone/ui-interface-modern/components/HappinessTable';
import MilitaryTable from '@civ-clone/ui-interface-modern/components/MilitaryTable';
import { setGameLacks } from '@civ-clone/ui-client/lib/gameLacks';
import TopCitiesTable, {
  ownCity,
} from '@civ-clone/ui-interface-modern/components/TopCitiesTable';
import { TopCitiesRow } from '@civ-clone/ui-protocol/reports';
import { veteranChain } from './lib/promotions';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (plainJson(actual) !== plainJson(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${plainJson(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL report-table: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// No IndexedDB under node: every picture is its path.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: path });
(assetStore as any).shownAtURL = () => Promise.resolve('icon.png');
(assetStore as any).firstImported = (paths: string[]) =>
  Promise.resolve(paths[0]);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

type Row = { id: string; name: string; gold: number };

const texts = (table: HTMLTableElement, selector: string): string[] =>
  Array.from(table.querySelectorAll(selector)).map(
    (cell) => cell.textContent ?? ''
  );

const yieldOf = (_: string, group: string, value: number) => ({
  _,
  __: [_, group, 'Yield'],
  value,
});

const city = (
  id: string,
  name: string,
  {
    size = 1,
    food = 2,
    shields = 1,
    trade = 0,
    corruption = 0,
    gold = 0,
    research = 0,
    luxuries = 0,
    upkeep = [] as string[],
    moods = [] as string[],
    civilDisorder = false,
  } = {}
): City =>
  ({
    id,
    name,
    build: {
      id: `CityBuild-${id}`,
      building: null,
      cost: { value: Infinity },
      progress: { value: 0 },
    },
    civilDisorder,
    citizens: { moods, causes: [] },
    growth: {
      id: `CityGrowth-${id}`,
      size,
      cost: { value: 20 },
      progress: { value: 5 },
    },
    originalPlayer: { civilization: { _: 'Mongol' } },
    player: { civilization: { _: 'Mongol' } },
    specialists: [],
    yields: [
      yieldOf('Food', 'Food', food),
      yieldOf('Production', 'Production', shields),
      yieldOf('Trade', 'Trade', trade),
      yieldOf('Corruption', 'Trade', -corruption),
      yieldOf('Gold', 'Gold', gold),
      yieldOf('Research', 'Research', research),
      yieldOf('Luxuries', 'Luxuries', luxuries),
      ...upkeep.map((improvement) => ({
        ...yieldOf('CityImprovementMaintenanceGold', 'Gold', -1),
        cityImprovement: { _: improvement },
      })),
    ],
  } as unknown as City);

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-city/en');
  await import('../../translations/civ1-city-improvement/en');
  await import('../../translations/civ2-civilization/en');

  // The component on its own.
  const opened: string[] = [],
    table = new ReportTable<Row>({
      columns: [
        {
          key: 'name',
          heading: 'Name',
          header: true,
          cell: ({ name }) => name,
          sortValue: ({ name }) => name,
        },
        {
          key: 'gold',
          heading: 'Gold',
          kind: 'number',
          cell: ({ gold }) => gold,
          sortValue: ({ gold }) => gold,
          tone: ({ gold }) => (gold < 0 ? 'negative' : null),
        },
        { key: 'note', heading: 'Note', cell: () => '' },
      ],
      rowKey: ({ id }) => id,
      open: ({ name }) => opened.push(name),
      totals: (rows) => ({
        gold: rows.reduce((total, { gold }) => total + gold, 0),
      }),
    }),
    rows: Row[] = [
      { id: 'a', name: 'Zürich', gold: 1200 },
      { id: 'b', name: 'Athens', gold: -3 },
      { id: 'c', name: 'Memphis', gold: 40 },
    ];

  document.body.append(table.element());
  table.update(rows);

  const names = () => texts(table.element(), 'tbody th');

  expect('rows come in the order given', names(), [
    'Zürich',
    'Athens',
    'Memphis',
  ]);
  expect(
    'the name column, in the heading, each row and the totals, stays in view as the table scrolls sideways (#2014)',
    Array.from(table.element().querySelectorAll('.ui-report-table-name')).map(
      (cell) =>
        `${cell.parentElement!.parentElement!.tagName}:${cell.textContent}`
    ),
    [
      'THEAD:Name',
      'TBODY:Zürich',
      'TBODY:Athens',
      'TBODY:Memphis',
      'TFOOT:Total',
    ]
  );
  expect(
    'numbers in the locale format',
    texts(table.element(), 'tbody td[data-column="gold"]'),
    ['1,200', '-3', '40']
  );
  expect(
    'a sortable heading is a button, the other is not',
    Array.from(table.element().querySelectorAll('thead th')).map(
      (cell) => cell.querySelector('button') !== null
    ),
    [true, true, false]
  );
  expect(
    'a negative figure is coloured, not worded',
    Array.from(
      table.element().querySelectorAll('tbody td[data-column="gold"]')
    ).map((cell) => cell.classList.contains('ui-report-table-negative')),
    [false, true, false]
  );
  expect(
    'the totals row adds the column and says what it is',
    texts(table.element(), 'tfoot th, tfoot td'),
    ['Total', '1,237', '']
  );

  const goldHeading = table
    .element()
    .querySelector<HTMLButtonElement>('thead th:nth-child(2) button')!;

  goldHeading.click();

  expect('a number sorts most first', names(), ['Zürich', 'Memphis', 'Athens']);
  expect(
    'and its heading is marked',
    table
      .element()
      .querySelector('thead th:nth-child(2)')
      ?.getAttribute('aria-sort'),
    'descending'
  );

  goldHeading.click();

  expect('a second click turns it round', names(), [
    'Athens',
    'Memphis',
    'Zürich',
  ]);

  goldHeading.click();

  expect(
    'a third click goes back to the order it opened in, and no heading is marked (#998)',
    [
      names(),
      Array.from(table.element().querySelectorAll('thead th')).map((cell) =>
        cell.getAttribute('aria-sort')
      ),
    ],
    [
      ['Zürich', 'Athens', 'Memphis'],
      [null, null, null],
    ]
  );

  // Opened sorted by a column, its clicks just turn it round: a third click has nowhere else to go back to.
  {
    const opened = new ReportTable<{ id: string; name: string; gold: number }>({
      columns: [
        {
          key: 'name',
          heading: 'Name',
          cell: (row) => row.name,
          sortValue: (row) => row.name,
        },
        {
          key: 'gold',
          heading: 'Gold',
          kind: 'number',
          cell: (row) => row.gold,
          sortValue: (row) => row.gold,
        },
      ],
      rowKey: (row) => row.id,
      sort: { key: 'gold', direction: 'descending' },
    });

    opened.update([
      { id: 'a', name: 'Zürich', gold: 1 },
      { id: 'b', name: 'Athens', gold: 500 },
    ]);

    const directions = [1, 2, 3].map(() => {
      opened.sortBy('gold');

      return opened.sort()?.direction;
    });

    expect(
      'a table opened sorted by a column turns it round on every click (#998)',
      directions,
      ['ascending', 'descending', 'ascending']
    );

    opened.sortBy('gold', 'descending');
    [1, 2, 3].forEach(() => opened.sortBy('name'));

    expect(
      'three clicks on another column go back to the sort it opened with, and mark that heading (#998)',
      [
        opened.sort(),
        Array.from(opened.element().querySelectorAll('thead th')).map((cell) =>
          cell.getAttribute('aria-sort')
        ),
      ],
      [{ key: 'gold', direction: 'descending' }, [null, 'descending']]
    );
  }

  table
    .element()
    .querySelector<HTMLButtonElement>('thead th:nth-child(1) button')!
    .click();

  expect('words sort A to Z, accents and all', names(), [
    'Athens',
    'Memphis',
    'Zürich',
  ]);
  expect(
    'only the sorted heading is marked',
    Array.from(table.element().querySelectorAll('thead th')).map((cell) =>
      cell.getAttribute('aria-sort')
    ),
    ['ascending', null, null]
  );

  // linkedom has no focus, so it's tracked by hand.
  let focused: HTMLElement | null = null;

  Object.defineProperty(document, 'activeElement', {
    configurable: true,
    get: () => focused,
  });

  HTMLElement.prototype.focus = function (this: HTMLElement) {
    focused = this;
  };

  table.sortBy('gold', 'descending');

  const before = table.element().querySelectorAll('tbody tr')[1] as HTMLElement;

  before.focus();

  table.update([
    { id: 'a', name: 'Zürich', gold: 1 },
    { id: 'b', name: 'Athens', gold: 500 },
    { id: 'c', name: 'Memphis', gold: 40 },
    { id: 'd', name: 'Babylon', gold: 90 },
  ]);

  expect('the sort survives an update', names(), [
    'Athens',
    'Babylon',
    'Memphis',
    'Zürich',
  ]);
  expect(
    'and the row keeps its element, so the focus stays on it, wherever it went',
    [
      (document.activeElement as HTMLElement | null) === before,
      before.isConnected,
      before.querySelector('th')?.textContent,
      before.querySelector('[data-column="gold"]')?.textContent,
    ],
    [true, true, 'Memphis', '40']
  );

  const memphis = table
    .element()
    .querySelectorAll('tbody tr')[2] as HTMLElement;

  memphis.click();
  memphis.dispatchEvent(
    new (globalThis as any).KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
    })
  );

  expect('a row opens on a click and on Enter', opened, ['Memphis', 'Memphis']);
  expect('and can take the focus', memphis.getAttribute('tabindex'), '0');

  table.update([
    { id: 'a', name: 'Zürich', gold: 1 },
    { id: 'a', name: 'Zürich again', gold: 2 },
  ]);

  expect('a key given twice still gets two rows', names().length, 2);

  table.element().remove();

  // City Status.
  const portal = {
      openCity: (city: City) => opened.push(`city:${city.name}`),
    } as unknown as Portal,
    player = {
      id: 'Player-1',
      cities: [
        city('City-1', 'Karakorum', {
          size: 6,
          food: -2,
          shields: 3,
          trade: 12,
          corruption: 4,
          gold: 4,
          research: 6,
          luxuries: 2,
          upkeep: ['Temple'],
          moods: ['happy', 'content', 'unhappy', 'unhappy', 'unhappy'],
          civilDisorder: true,
        }),
        city('City-2', 'Samarkand', {
          size: 3,
          food: 2,
          shields: -1,
          trade: 5,
          moods: ['content', 'content', 'content'],
        }),
      ],
      government: { _: 'Despotism' },
      units: [],
      treasuries: [],
    } as unknown as Player;

  const status = new CityStatusTable(player, portal);

  await settle();

  const statusTable = status.table().element();

  expect(
    'City Status has a heading for each column',
    Array.from(statusTable.querySelectorAll('thead th')).map(
      (cell) => cell.textContent
    ),
    [
      'City',
      'Size',
      'Building',
      'Food',
      'Shields',
      'Trade',
      'Research',
      'Gold',
      'Luxuries',
      'Corruption',
      'Happy',
      'Content',
      'Unhappy',
    ]
  );
  expect(
    'a row for each city, with its figures: what its trade makes before any upkeep (#821)',
    Array.from(statusTable.querySelectorAll('tbody tr')).map((row) =>
      [
        'food',
        'shields',
        'trade',
        'research',
        'gold',
        'luxuries',
        'corruption',
        'happy',
        'content',
        'unhappy',
      ].map(
        (column) => row.querySelector(`[data-column="${column}"]`)?.textContent
      )
    ),
    [
      ['-2', '3', '12', '6', '4', '2', '4', '1', '1', '3'],
      ['2', '-1', '5', '0', '0', '0', '0', '0', '3', '0'],
    ]
  );
  expect(
    'starving is a warning on food, a shortfall of shields a loss',
    Array.from(statusTable.querySelectorAll('tbody tr')).map((row) =>
      ['food', 'shields'].map(
        (column) =>
          row.querySelector(`[data-column="${column}"]`)?.className ?? ''
      )
    ),
    [
      ['ui-report-table-number ui-report-table-warn', 'ui-report-table-number'],
      [
        'ui-report-table-number',
        'ui-report-table-number ui-report-table-negative',
      ],
    ]
  );
  const capped = new CityStatusTable(
    {
      ...player,
      cities: [
        {
          ...city('City-3', 'Bukhara', { size: 10 }),
          growth: {
            id: 'CityGrowth-City-3',
            size: 10,
            cost: { value: 20 },
            progress: { value: 5 },
            limit: { size: 10, needs: 'Aqueduct' },
          },
        } as City,
      ],
    } as Player,
    portal
  );

  await settle();

  expect(
    'a city capped at its size: what it needs, in place of the turns (#781)',
    capped
      .table()
      .element()
      .querySelector('[data-column="size"] .ui-report-meter-turns')
      ?.textContent,
    'Needs an Aqueduct'
  );

  capped.close();

  expect(
    'a city in disorder has the flag, said in words, and its unhappy are coloured',
    [
      statusTable.querySelectorAll('tbody tr:first-child .glyph-flag').length,
      statusTable.querySelector('tbody tr:first-child th')?.textContent,
      statusTable
        .querySelector('tbody tr:first-child [data-column="unhappy"]')
        ?.classList.contains('ui-report-table-negative'),
      statusTable.querySelectorAll('tbody tr:last-child .glyph-flag').length,
    ],
    [1, 'Civil disorder: Karakorum', true, 0]
  );
  expect(
    'size and the bar, and the turns to grow',
    statusTable.querySelector('tbody tr:last-child [data-column="size"]')
      ?.textContent,
    '38 turns'
  );

  status.table().sortBy('size', 'ascending');
  player.cities[0].growth.size = 7;
  status.update();

  expect(
    'City Status keeps its sort when the game changes',
    texts(statusTable, 'tbody th'),
    ['Samarkand', 'Civil disorder: Karakorum']
  );

  (statusTable.querySelector('tbody tr:last-child') as HTMLElement).click();

  expect('a city opens its city screen', opened.at(-1), 'city:Karakorum');

  // A window opened from a row gives the focus back to it when it closes, so a change made there (a new build, a new
  //  name) redraws the row in place rather than replacing it, and the row then opens the city as it is now.
  const opener = statusTable.querySelector(
    'tbody tr:last-child'
  ) as HTMLElement;

  player.cities[0].name = 'Ulaanbaatar';
  status.update();

  expect(
    'a redrawn city keeps its row, which shows and opens the city as it is now',
    [
      statusTable.querySelector('tbody tr:last-child') === opener,
      opener.querySelector('th')?.textContent,
    ],
    [true, 'Civil disorder: Ulaanbaatar']
  );

  opener.click();

  expect('and opens it', opened.at(-1), 'city:Ulaanbaatar');
  expect(
    'its bars say what is stored, for a screen reader',
    Array.from(opener.querySelectorAll('[role="progressbar"]')).map((bar) =>
      bar.getAttribute('aria-label')
    ),
    ['Food 5 / 20']
  );

  // The filter reads a row redrawn in place afresh: the city's new name finds it.
  ['u', 'l', 'b'].forEach((key) =>
    status
      .element()
      .dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', { key, bubbles: true })
      )
  );

  expect(
    'the filter reads a redrawn row afresh',
    Array.from(statusTable.querySelectorAll('tbody tr')).map((row) =>
      row.classList.contains('filtered-out')
    ),
    [true, false]
  );

  // A browser reads a hidden row's `innerText` as its `textContent`, with nothing between its cells, so a redraw reads
  //  every row shown.
  const readHidden: boolean[] = [];

  Object.defineProperty(HTMLElement.prototype, 'innerText', {
    configurable: true,
    get(this: HTMLElement) {
      if (this.matches('tbody tr')) {
        readHidden.push(this.classList.contains('filtered-out'));
      }

      return this.textContent;
    },
  });

  status.update();

  expect(
    'a redraw reads each row while it is shown, the hidden one too',
    [readHidden, texts(statusTable, 'tbody tr.filtered-out th')],
    [[false, false], ['Samarkand']]
  );

  delete (HTMLElement.prototype as any).innerText;

  (
    status.element().querySelector('input[type=search]') as HTMLInputElement
  ).value = '';

  // The filter over the table's rows, not its headings or totals.
  ['s', 'm', 'k'].forEach((key) =>
    status
      .element()
      .dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', { key, bubbles: true })
      )
  );

  expect(
    'the filter hides the rows that do not match',
    Array.from(statusTable.querySelectorAll('tbody tr')).map((row) =>
      row.classList.contains('filtered-out')
    ),
    [false, true]
  );

  status.close();

  // Trade.
  const tradePlayer = {
      id: 'Player-1',
      cities: [
        city('City-1', 'Karakorum', {
          gold: 6,
          upkeep: ['CityWalls', 'Temple'],
        }),
        city('City-2', 'Samarkand', { gold: 1, upkeep: ['CityWalls'] }),
        // No upkeep: 0, not -0 (#816).
        city('City-3', 'Bukhara', { gold: 2 }),
      ],
      government: { _: 'Despotism' },
      treasuries: [],
    } as unknown as Player,
    trade = new TradeTable(tradePlayer, portal);

  await settle();

  expect(
    'Trade: each city’s gold, upkeep and what’s left, and their totals',
    [
      ...Array.from(trade.table().element().querySelectorAll('tbody tr')).map(
        (row) => Array.from(row.children).map((cell) => cell.textContent)
      ),
      Array.from(
        trade.table().element().querySelectorAll('tfoot th, tfoot td')
      ).map((cell) => cell.textContent),
    ],
    [
      ['Karakorum', '6', '2', '4'],
      ['Samarkand', '1', '1', '0'],
      ['Bukhara', '2', '0', '2'],
      ['Total', '9', '3', '6'],
    ]
  );
  expect(
    'Trade: each improvement’s upkeep, by name (#472)',
    [
      ...Array.from(
        trade.improvements().element().querySelectorAll('tbody tr')
      ).map((row) => Array.from(row.children).map((cell) => cell.textContent)),
      Array.from(
        trade.improvements().element().querySelectorAll('tfoot th, tfoot td')
      ).map((cell) => cell.textContent),
    ],
    [
      ['City Walls', '2', '1', '2'],
      ['Temple', '1', '1', '1'],
      ['Total', '3', '', '3'],
    ]
  );
  // Where the treasury has more than the cities' gold, its parts are listed, ending with what the top bar shows (#2281).
  const building = new TradeTable(
    {
      ...tradePlayer,
      treasuries: [
        {
          id: 'Treasury-1',
          yield: { _: 'Gold' },
          income: [
            { source: 'income', value: 9 },
            { source: 'upkeep', value: -3 },
            { source: 'deals', value: -2 },
          ],
        },
      ],
    } as unknown as Player,
    portal
  );

  await settle();

  expect(
    'Trade: the treasury’s parts, only where it has more than the cities’',
    [trade, building].map((report) => {
      const list = report.element().querySelector('dl') as HTMLElement;

      return [
        list.hidden,
        ...Array.from(list.children).map((cell) => cell.textContent),
      ];
    }),
    [[true], [false, 'Income', '9', 'Upkeep', '3', 'deals', '-2', 'Net', '4']]
  );

  // One total, the one that agrees with the top bar (#2344).
  expect(
    'Trade: the cities’ totals aren’t under the table where the treasury’s are',
    [trade, building].map(
      (report) => report.table().element().querySelectorAll('tfoot tr').length
    ),
    [1, 0]
  );

  building.close();

  expect(
    'Trade: no anarchy note outside Anarchy',
    (trade.element().querySelector('.ui-report-note') as HTMLElement).hidden,
    true
  );

  ['s', 'a', 'm'].forEach((key) =>
    trade
      .element()
      .dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', { key, bubbles: true })
      )
  );

  expect(
    'Trade: the filter finds a city, and leaves the upkeep as it is',
    [
      Array.from(trade.table().element().querySelectorAll('tbody tr')).map(
        (row) => row.classList.contains('filtered-out')
      ),
      Array.from(
        trade.improvements().element().querySelectorAll('tbody tr')
      ).map((row) => row.classList.contains('filtered-out')),
    ],
    [
      [true, false, true],
      [false, false],
    ]
  );

  trade.close();

  // The formatter itself (#816): no -0, whether it's -0 or a small negative rounded to 0, while a real negative, a
  //  fraction and the numbers with no digits are as they were.
  const formatter = new LocaleProvider('en', ['en']);

  expect(
    'numbers: -0 and a negative rounded to 0 read 0, the rest as before',
    [
      formatter.number(-0),
      formatter.number(-0.4),
      formatter.number(-3),
      formatter.number(-0.04, { maximumFractionDigits: 1 }),
      formatter.number(-0.25, { maximumFractionDigits: 1 }),
      formatter.number(1234),
      formatter.number(-Infinity),
      formatter.number(NaN),
    ],
    ['0', '0', '-3', '0', '-0.3', '1,234', '-∞', 'NaN']
  );
  // Each formatter made once and kept, counted as `Intl` makes them.
  const RealNumberFormat = Intl.NumberFormat;
  let formattersMade = 0;

  Object.assign(Intl, {
    NumberFormat: function (
      ...args: ConstructorParameters<typeof RealNumberFormat>
    ) {
      formattersMade++;

      return new RealNumberFormat(...args);
    },
  });

  const keeper = new LocaleProvider('en', ['en']),
    kept = [
      keeper.percent(0.256),
      keeper.number(0.256, { maximumFractionDigits: 2 }),
      keeper.number(0.256),
      keeper.percent(0.256),
      keeper.number(0.256, { maximumFractionDigits: 2 }),
      keeper.number(1.5, { maximumFractionDigits: undefined }),
      keeper.number(1.5, {}),
    ];

  Object.assign(Intl, { NumberFormat: RealNumberFormat });

  expect(
    'each with its own options, though each is made once and kept: a percentage, two places, and none again; and the default’s places given as undefined told from none given',
    [kept, formattersMade],
    // A percentage, two places, none, and the places left undefined: none given is the same as none.
    [['26%', '0.26', '0', '26%', '0.26', '1.5', '2'], 4]
  );
  expect(
    'and in en-GB, and in a script with its own digits',
    [
      new LocaleProvider('en-GB', ['en-GB']).number(-0.4),
      new LocaleProvider('ar-EG', ['ar-EG']).number(-0.4),
      new LocaleProvider('ar-EG', ['ar-EG']).number(0),
    ],
    [
      '0',
      new Intl.NumberFormat('ar-EG').format(0),
      new Intl.NumberFormat('ar-EG').format(0),
    ]
  );

  // Military: what the engine sent, a row opening its unit's Civilopedia entry.
  const pending = {
      request: () => new Promise(() => {}),
    } as unknown as Transport,
    military = new MilitaryTable(pending, player, portal);

  military.show({
    status: [
      {
        unit: 'Warrior',
        key: 'Warrior',
        stats: { attack: 1, defence: 1, movement: 1, visibility: 1 },
        active: 3,
        inProduction: 0,
      },
      {
        unit: 'Trireme',
        key: 'Trireme',
        stats: { attack: 1, defence: 0, movement: 3, visibility: 1 },
        active: 0,
        inProduction: 2,
      },
    ],
    losses: [],
  });

  expect(
    'Military: each type with its figures, and nothing for none',
    Array.from(military.status().element().querySelectorAll('tbody tr')).map(
      (row) => Array.from(row.children).map((cell) => cell.textContent)
    ),
    [
      ['Warrior', '1', '1', '1', '1', '3', ''],
      ['Trireme', '1', '0', '3', '1', '', '2'],
    ]
  );
  expect(
    'Military: no losses says so, without an empty table',
    [
      (military.element().querySelectorAll('.ui-report-note')[1] as HTMLElement)
        .hidden,
      military.losses().element().hidden,
    ],
    [false, true]
  );

  (
    military.status().element().querySelector('tbody tr') as HTMLElement
  ).click();

  const civilopedia = Array.from(document.querySelectorAll('dialog')).find(
    (dialog) => dialog.classList.contains('civilopedia')
  );

  expect(
    'Military: a row opens the Civilopedia',
    civilopedia !== undefined,
    true
  );

  closeOpened();

  military.show({
    status: [],
    losses: [{ unit: 'Warrior', key: 'Warrior', lost: 2 }],
  });

  expect(
    'Military: losses with their total; no units says so',
    [
      Array.from(
        military.losses().element().querySelectorAll('tbody tr, tfoot tr')
      ).map((row) => Array.from(row.children).map((cell) => cell.textContent)),
      (military.element().querySelectorAll('.ui-report-note')[0] as HTMLElement)
        .hidden,
      military.status().element().hidden,
    ],
    [
      [
        ['Warrior', '2'],
        ['Total', '2'],
      ],
      false,
      true,
    ]
  );

  // Both tables, then a filter that only one of them matches: the other goes, heading and all.
  military.show({
    status: [
      {
        unit: 'Trireme',
        key: 'Trireme',
        stats: { attack: 1, defence: 0, movement: 3, visibility: 1 },
        active: 1,
        inProduction: 0,
      },
    ],
    losses: [{ unit: 'Warrior', key: 'Warrior', lost: 2 }],
  });
  ['t', 'r', 'i'].forEach((key) =>
    military
      .element()
      .dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', { key, bubbles: true })
      )
  );

  expect(
    'Military: a filter hides a table none of whose units match',
    Array.from(military.element().querySelectorAll('.ui-report-section')).map(
      (section) => section.classList.contains('filtered-out')
    ),
    [false, true, true]
  );

  military.close();

  // Each of our units (#1074): its home city or none, the city it's in, its state and moves left, following the game;
  //  a press closes the report and shows the unit on the map, as a city's supported unit does.
  {
    const karakorum = {
        id: 'City-1',
        name: 'Karakorum',
        originalPlayer: { civilization: { _: 'Mongol' } },
      },
      unit = (
        id: string,
        type: string,
        extra: { [key: string]: unknown }
      ): unknown => ({
        _: type,
        id,
        city: null,
        busy: null,
        improvements: [],
        attack: { value: 1 },
        defence: { value: 1 },
        visibility: { value: 1 },
        moves: { id: `${id}-Moves`, value: 1 },
        movement: { value: 1 },
        tile: { x: 0, y: 0, city: null },
        ...extra,
      }),
      veteran = unit('Unit-1', 'Warrior', {
        city: karakorum,
        busy: { _: 'Fortified' },
        improvements: [{ _: 'Veteran', __: veteranChain }],
        tile: { x: 1, y: 2, city: karakorum },
      }),
      spent = unit('Unit-2', 'Horseman', {
        moves: { id: 'Unit-2-Moves', value: 0 },
        movement: { value: 2 },
        tile: { x: 5, y: 6, city: null },
      }),
      owner = {
        ...player,
        id: 'Player-M',
        units: [veteran, spent],
      } as unknown as Player,
      centred: [number, number][] = [],
      emitted: [string, string][] = [],
      sent: { name: string; id: string }[] = [],
      unitPortal = {
        setCenter: (x: number, y: number) => centred.push([x, y]),
        emit: (event: string, value: { id: string }) =>
          emitted.push([event, value.id]),
      } as unknown as Portal,
      unitTransport = {
        request: () => new Promise(() => {}),
        send: (_: string, action: { name: string; id: string }) =>
          sent.push(action),
      } as unknown as Transport,
      open = () => new MilitaryTable(unitTransport, owner, unitPortal),
      rows = (report: MilitaryTable) =>
        Array.from(
          report.units().element().querySelectorAll<HTMLElement>('tbody tr')
        );

    const units = open();

    expect(
      'Military: each unit, by type, with its home or None, the city it’s in, its state and moves left (#1074)',
      [
        Array.from(units.units().element().querySelectorAll('thead th')).map(
          (cell) => cell.textContent
        ),
        rows(units).map((row) =>
          Array.from(row.children).map((cell) => cell.textContent)
        ),
      ],
      [
        ['Unit', 'Home', 'In', 'State', 'Moves left'],
        [
          ['Horseman', 'None', '', '', '0/2'],
          ['Warrior', 'Karakorum', 'Karakorum', 'Fortified, Veteran', '1/1'],
        ],
      ]
    );

    ['k', 'a', 'r'].forEach((key) =>
      units.element().dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', {
          key,
          bubbles: true,
        })
      )
    );

    expect(
      'Military: the filter finds a unit by its city (#1074)',
      rows(units)
        .filter((row) => !row.classList.contains('filtered-out'))
        .map((row) => row.children[0]!.textContent),
      ['Warrior']
    );

    rows(units)[1]!.click();
    await settle();

    expect(
      'Military: pressing a unit closes the report, wakes it and makes it the active unit, in view (#1074)',
      [units.element().isConnected, centred, sent, emitted],
      [
        false,
        [[1, 2]],
        [{ name: 'InactiveUnit', id: 'Unit-1' }],
        [['activate-unit', 'Unit-1']],
      ]
    );

    centred.length = 0;
    sent.length = 0;
    emitted.length = 0;

    const again = open();

    rows(again)[0]!.click();
    await settle();

    expect(
      'Military: a unit with no moves left is only brought into view (#1074)',
      [again.element().isConnected, centred, sent, emitted],
      [false, [[5, 6]], [], []]
    );

    // The table follows the game: a unit built, a unit's moves spent, a rebuild of everything; not once it's closed.
    const following = open(),
      movesLeft = () =>
        rows(following).map((row) => [
          row.children[0]!.textContent,
          row.children[4]!.textContent,
        ]),
      built = unit('Unit-3', 'Settlers', {}),
      notify = (ids: string[], units: unknown[]) => {
        dataChanges.collect(ids);
        dataChanges.notify({
          player: { ...owner, units },
        } as unknown as GameData);
      };

    notify([owner.id], [veteran, spent, built]);

    const afterBuild = movesLeft();

    // Only the fresh player has this unit: the ids are read from it, not the one the report opened with.
    notify(
      ['Unit-3-Moves'],
      [
        veteran,
        spent,
        { ...(built as object), moves: { id: 'Unit-3-Moves', value: 0 } },
      ]
    );

    const afterMove = movesLeft();

    // A rebuild of everything: `null` collected.
    const rebuilt = { ...owner, units: [spent] };

    dataChanges.collect(null);
    dataChanges.notify({ player: rebuilt } as unknown as GameData);

    const afterRebuild = movesLeft();

    // A unit lost, its row not yet drawn again: a press on it does nothing.
    const [lost] = rows(following);

    // The player's list replaced, as a patch does, before the next render tells the report.
    (rebuilt as { units: unknown[] }).units = [];
    centred.length = 0;
    lost!.click();
    await settle();

    const pressedLost = [following.element().isConnected, centred];

    following.close();
    notify([owner.id], [veteran, spent, built]);

    expect(
      'Military: the Units table follows the game, not a lost unit, and stops once closed (#1074)',
      [afterBuild, afterMove, afterRebuild, pressedLost, movesLeft()],
      [
        [
          ['Horseman', '0/2'],
          ['Settlers', '1/1'],
          ['Warrior', '1/1'],
        ],
        [
          ['Horseman', '0/2'],
          ['Settlers', '0/1'],
          ['Warrior', '1/1'],
        ],
        [['Horseman', '0/2']],
        [true, []],
        [['Horseman', '0/2']],
      ]
    );

    // A player with no units: no Units table.
    const none = new MilitaryTable(pending, player, portal);

    expect(
      'Military: no units, no Units table',
      none.units().element().hidden,
      true
    );

    none.close();
  }

  // The Civilization Score: the engine's total, not the column's sum, with the conquest bonus.
  const score = new CivilizationScoreTable(pending);

  score.show({
    terms: [
      { term: 'citizens', value: 40 },
      { term: 'pollution', value: -20 },
    ],
    bonus: 300,
    total: 300,
    scoringComplete: true,
  });

  expect(
    'Score: each term and the bonus, the total from the engine',
    Array.from(
      score.table().element().querySelectorAll('tbody tr, tfoot tr')
    ).map((row) =>
      Array.from(row.children).map((cell) =>
        cell.classList.contains('ui-report-table-negative')
          ? `-${cell.textContent}-`
          : cell.textContent
      )
    ),
    [
      [
        'Citizens',
        i18next.t('CivilizationScoreReport.term.citizens.detail'),
        '40',
      ],
      [
        'Pollution',
        i18next.t('CivilizationScoreReport.term.pollution.detail'),
        '--20-',
      ],
      [
        'Conquest bonus',
        i18next.t('CivilizationScoreReport.bonus.detail'),
        '300',
      ],
      ['Total', '', '300'],
    ]
  );
  expect(
    'Score: scoring completed is said',
    (score.element().querySelector('.ui-report-note') as HTMLElement).hidden,
    false
  );

  score.close();

  // Intelligence: a row for each civilization met, its details under the table when it's opened.
  const intelligenceRows = [
      {
        civilization: 'Babylonian',
        colors: ['#ff0000', '#ffffff'] as [string, string],
        leader: 'Hammurabi',
        leaderTitle: null,
        treaty: 'war' as const,
        attitude: null,
        theirEmbassy: true,
        talks: false,
        firstMet: null,
        details: {
          traits: ['Aggressive'],
          capital: { name: "Xi'an", civilization: 'Babylonian' },
          government: 'Monarchy',
          gold: 1234,
          cities: 0,
          units: 12,
          foreignAffairs: [{ civilization: null, treaty: 'peace' as const }],
          advances: [],
          reputation: null,
        },
      },
      {
        civilization: 'Zulu',
        colors: null,
        leader: null,
        leaderTitle: null,
        treaty: 'peace' as const,
        attitude: null,
        theirEmbassy: false,
        talks: false,
        firstMet: null,
        details: null,
      },
    ],
    intelligence = new IntelligenceTable(pending);

  intelligence.show(intelligenceRows);

  const intelligenceTable = intelligence.table().element();

  expect(
    'Intelligence: what we know of each, and nothing we do not',
    Array.from(intelligenceTable.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.children).map((cell) => cell.textContent)
    ),
    [
      [
        'Babylonian',
        'Hammurabi (Aggressive)',
        'War',
        'Both',
        'Monarchy',
        '1,234',
        '12',
      ],
      ['Zulu', 'Unknown', 'Peace', 'None', '', '', ''],
    ]
  );
  expect(
    'Intelligence: war is coloured, and each nation has its colours',
    [
      intelligenceTable
        .querySelector('tbody tr [data-column="relations"]')
        ?.classList.contains('ui-report-table-negative'),
      ...['--owner-primary', '--owner-secondary'].map((name) =>
        (
          intelligenceTable.querySelector('.ui-report-swatch') as HTMLElement
        ).style.getPropertyValue(name)
      ),
    ],
    [true, '#ff0000', '#ffffff']
  );

  (intelligenceTable.querySelector('tbody tr') as HTMLElement).click();

  expect(
    'Intelligence: a row opens what our embassy tells us, under the table',
    Array.from(
      intelligence
        .element()
        .querySelectorAll('.ui-report-details p, .ui-report-details h4')
    ).map((line) => line.textContent),
    [
      // A name with an apostrophe, as text: not `Xi&#39;an`.
      "Capital: Xi'an",
      'Foreign Affairs:',
      'At PEACE with an unknown civilization.',
      'Technologies:',
      'None.',
    ]
  );

  (intelligenceTable.querySelectorAll('tbody tr')[1] as HTMLElement).click();

  expect(
    'Intelligence: and says when there is no embassy',
    intelligence.element().querySelector('.ui-report-details p')?.textContent,
    'No embassy established.'
  );

  intelligence.close();

  // An embassy just established: only that civilization, with its details shown.
  const embassy = new IntelligenceTable(pending, 'Babylonian');

  embassy.show(intelligenceRows);

  expect(
    'Intelligence for a new embassy: that civilization only, its details open',
    [
      embassy.table().element().querySelectorAll('tbody tr').length,
      embassy.element().querySelectorAll('.ui-report-details h4').length,
    ],
    [1, 2]
  );

  embassy.close();

  // Civ2's rules (M2d, #1007): a leader's title, the treaty beyond peace and war, how they feel toward us and, with an
  //  embassy, their reputation.
  const civ2Intelligence = new IntelligenceTable(pending);

  civ2Intelligence.show([
    {
      ...intelligenceRows[0]!,
      leaderTitle: 'LeaderTitle.civ2.Monarchy',
      treaty: 'ceasefire' as const,
      attitude: 2,
      details: {
        ...intelligenceRows[0]!.details!,
        foreignAffairs: [{ civilization: null, treaty: 'alliance' as const }],
        reputation: 4,
      },
    },
  ]);

  const civ2Table = civ2Intelligence.table().element();

  expect(
    'Intelligence under Civ2’s rules: the leader by title, the ceasefire with how they feel toward us, not coloured as war',
    [
      Array.from(civ2Table.querySelectorAll('tbody tr td')).map(
        (cell) => cell.textContent
      ),
      civ2Table
        .querySelector('tbody tr [data-column="relations"]')
        ?.classList.contains('ui-report-table-negative'),
    ],
    [
      [
        'Sovereign Hammurabi (Aggressive)',
        'Ceasefire (Friendly)',
        'Both',
        'Monarchy',
        '1,234',
        '12',
      ],
      false,
    ]
  );

  (civ2Table.querySelector('tbody tr') as HTMLElement).click();

  expect(
    'Intelligence under Civ2’s rules: the embassy tells us their reputation, and their alliances',
    Array.from(
      civ2Intelligence
        .element()
        .querySelectorAll('.ui-report-details p, .ui-report-details h4')
    )
      .map((line) => line.textContent)
      .slice(0, 4),
    [
      'Reputation: Unreliable',
      "Capital: Xi'an",
      'Foreign Affairs:',
      'ALLIED with an unknown civilization.',
    ]
  );

  civ2Intelligence.close();

  // Where the rules let the player open talks with them (Civ2's, M2d), their details have Send an emissary, which asks
  //  for talks with them and makes way for the meeting.
  const talksSent: unknown[] = [],
    talksTransport = {
      request: () => new Promise(() => {}),
      send: (channel: string, data: unknown) => talksSent.push([channel, data]),
    } as unknown as Transport,
    talksIntelligence = new IntelligenceTable(talksTransport);

  // Not just after a war with them begins (Civ3's rules), which is said instead.
  talksIntelligence.show([
    { ...intelligenceRows[1]!, talks: false, tooSoonToTalk: true },
  ]);
  (
    talksIntelligence.table().element().querySelector('tbody tr') as HTMLElement
  ).click();
  expect(
    'Intelligence: no emissary so soon after a war began, and why',
    [
      talksIntelligence.element().querySelector('.ui-report-talks'),
      talksIntelligence
        .element()
        .textContent!.includes('will not talk so soon after the war began'),
    ],
    [null, true]
  );

  talksIntelligence.show([{ ...intelligenceRows[1]!, talks: true }]);
  (
    talksIntelligence.table().element().querySelector('tbody tr') as HTMLElement
  ).click();

  const emissary = talksIntelligence
    .element()
    .querySelector('.ui-report-talks') as HTMLButtonElement | null;

  expect(
    'Intelligence: Send an emissary, where talks may be opened',
    emissary?.textContent?.trim(),
    'Send an emissary'
  );

  emissary?.click();

  expect(
    'which asks for talks with them, and closes the report',
    [talksSent, talksIntelligence.element().isConnected],
    [[['action', { name: 'OpenTalks', civilization: 'Zulu' }]], false]
  );

  // Happiness: each city's citizens and their counts, a View button that opens the city, and a row that shows why.
  const happyCities = [
      city('City-1', 'Karakorum', {
        moods: ['happy', 'unhappy', 'unhappy'],
        civilDisorder: true,
      }),
      city('City-2', 'Samarkand', { moods: ['happy', 'happy', 'content'] }),
      city('City-3', "Xi'an", { moods: ['content'] }),
    ],
    happyPlayer = {
      id: 'Player-1',
      cities: happyCities,
      civilization: { _: 'Mongol' },
    } as unknown as Player;

  (happyCities[1] as any).celebrateLeader = true;
  (happyCities[1] as any).citizens.causes = [
    {
      yield: { _: 'CityImprovementContent', cityImprovement: { _: 'Temple' } },
      moods: ['content', 'content', 'content'],
    },
  ];

  const happiness = new HappinessTable(happyPlayer, portal),
    happinessRows = () =>
      Array.from(happiness.table().element().querySelectorAll('tbody tr'));

  expect(
    'Happiness: each city, its counts, and a View button',
    happinessRows().map((row) => [
      row.querySelector('th')?.textContent,
      ...['happy', 'content', 'unhappy'].map(
        (mood) => row.querySelector(`[data-column="${mood}"]`)?.textContent
      ),
      row.querySelectorAll('[data-column="view"] button.btn-quiet').length,
    ]),
    [
      ['Civil disorder: Karakorum', '1', '0', '2', 1],
      ['Celebrating: Samarkand', '2', '1', '0', 1],
      ["Xi'an", '0', '1', '0', 1],
    ]
  );
  expect(
    "Happiness: View's name is the city's, as text",
    happinessRows()[2]
      .querySelector('[data-column="view"] button')
      ?.getAttribute('aria-label'),
    "View Xi'an"
  );
  expect(
    'Happiness: disorder in red, celebrating in green',
    happinessRows().map((row) =>
      row.querySelector('th')?.className.split(' ').pop()
    ),
    [
      'ui-report-table-negative',
      'ui-report-table-positive',
      'ui-report-table-text',
    ]
  );

  const openedBefore = opened.length;

  (
    happinessRows()[1].querySelector(
      '[data-column="view"] button'
    ) as HTMLElement
  ).click();

  expect(
    'Happiness: View opens the city, and only that',
    [
      opened.slice(openedBefore),
      happiness.element().querySelector('.ui-report-details'),
    ],
    [['city:Samarkand'], null]
  );

  (happinessRows()[1] as HTMLElement).click();

  expect(
    'Happiness: a row shows why, in the panel',
    [
      happiness.element().querySelector('.ui-report-details h3')?.textContent,
      happiness.element().querySelector('.ui-report-cause .ui-report-detail')
        ?.textContent,
    ],
    ['Samarkand', 'Temple']
  );

  const panel = happiness.element().querySelector('.ui-report-details');

  happiness.update();

  expect(
    'Happiness: the reasons stay put when nothing about them changed (a live region reads each change out)',
    happiness.element().querySelector('.ui-report-details') === panel,
    true
  );

  (happyCities[1] as any).citizens.causes = [];
  happiness.update();

  expect(
    'Happiness: the reasons follow the game',
    happiness.element().querySelector('.ui-report-details p')?.textContent,
    'Nothing has changed how its citizens feel.'
  );

  // The panel (#793): marked on its row, replaced by another, and put away by its button or Escape, not the window.
  const chosenRows = () =>
    happinessRows().map((row) =>
      row.classList.contains('ui-report-row-chosen')
    );

  expect('Happiness: the row it\u2019s about is marked', chosenRows(), [
    false,
    true,
    false,
  ]);

  (happinessRows()[2] as HTMLElement).click();

  expect(
    'Happiness: another city replaces it, and takes the mark',
    [
      happiness.element().querySelector('.ui-report-details h3')?.textContent,
      chosenRows(),
    ],
    ["Xi'an", [false, false, true]]
  );

  (
    happiness.element().querySelector('.ui-report-details-close') as HTMLElement
  ).click();

  expect(
    'Happiness: its button puts it away, and the row stays marked',
    [happiness.element().querySelector('.ui-report-details'), chosenRows()],
    [null, [false, false, true]]
  );

  (happinessRows()[2] as HTMLElement).click();

  const escape = new KeyboardEvent('keydown', {
    key: 'Escape',
    bubbles: true,
    cancelable: true,
  });

  happiness.element().dispatchEvent(escape);

  expect(
    'Happiness: so does Escape, and the window stays',
    [
      happiness.element().querySelector('.ui-report-details'),
      escape.defaultPrevented,
      happiness.element().hasAttribute('open'),
    ],
    [null, true, true]
  );

  (happinessRows()[2] as HTMLElement).click();

  const filterBox = happiness
    .element()
    .querySelector('.window-filter input') as HTMLInputElement;

  filterBox.value = 'karak';
  happiness.refilter();
  filterBox.value = '';
  happiness.refilter();

  expect(
    'Happiness: a city filtered out takes its reasons with it',
    happiness.element().querySelector('.ui-report-details'),
    null
  );

  (happinessRows()[1] as HTMLElement).click();

  // Faces only: its reasons read the same, so the words alone wouldn't show it.
  (happinessRows()[1] as HTMLElement).click();
  (happyCities[1] as any).citizens.causes = [
    {
      yield: { _: 'CityImprovementContent', cityImprovement: { _: 'Temple' } },
      moods: ['happy'],
    },
  ];
  happiness.update();

  const faces = happiness.element().querySelector('.ui-report-details');

  (happyCities[1] as any).citizens.causes = [
    {
      yield: { _: 'CityImprovementContent', cityImprovement: { _: 'Temple' } },
      moods: ['content'],
    },
  ];
  happiness.update();

  expect(
    'Happiness: citizens changing redraw the reasons, though their words don\u2019t',
    happiness.element().querySelector('.ui-report-details') !== faces,
    true
  );

  const beforeSpecialist = happiness
    .element()
    .querySelector('.ui-report-details');

  (happyCities[1] as any).specialists = [{ _: 'Taxman' }];
  happiness.update();

  expect(
    'Happiness: so does a specialist changing',
    happiness.element().querySelector('.ui-report-details') !==
      beforeSpecialist,
    true
  );

  (happyCities[1] as any).specialists = [];
  happiness.update();

  // A plugin's reason's words can say more of the yield than the moods do, so a change to them alone redraws it too.
  i18next.addResources('en', 'default', {
    'City.Happiness.reason.PeacefulTeachingsContent':
      'Peaceful Teachings ({{reason.value}})',
  });
  (happyCities[1] as any).citizens.causes = [
    {
      yield: { _: 'PeacefulTeachingsContent', value: 2 },
      moods: ['content'],
    },
  ];
  happiness.update();
  (happyCities[1] as any).citizens.causes = [
    {
      yield: { _: 'PeacefulTeachingsContent', value: 3 },
      moods: ['content'],
    },
  ];
  happiness.update();

  expect(
    "Happiness: a plugin's reason is redrawn when its words change, though the citizens don't",
    happiness.element().querySelector('.ui-report-cause .ui-report-detail')
      ?.textContent,
    'Peaceful Teachings (3)'
  );

  const chosenCities = happyPlayer.cities;

  happyPlayer.cities = chosenCities.filter(
    ({ id }) => id !== happyCities[1].id
  );
  (happiness as any).update();
  happyPlayer.cities = chosenCities;
  (happiness as any).update();

  // A View button opened a city, then the game changed it: the button is the same one, so the city's window can give
  //  the focus back to it, and it opens the city as it is now.
  // Through the row's children: linkedom's `querySelector` and `firstElementChild` miss a node moved into a new
  //  parent, as a kept button is on each redraw.
  const viewOf = (row: Element): HTMLElement =>
    Array.from(
      Array.from(row.children).find(
        (cell) => (cell as HTMLElement).dataset.column === 'view'
      )!.childNodes
    )[0] as HTMLElement;
  const view = viewOf(happinessRows()[1]);

  view.focus();
  happyCities[1].name = 'Bukhara';
  happiness.update();

  const viewNow = viewOf(happinessRows()[1]);

  viewNow.click();

  expect(
    'Happiness: View is kept across an update, with the focus, and opens the city as it is now',
    [
      viewNow === view,
      view.isConnected,
      document.activeElement === view,
      view.getAttribute('aria-label'),
      opened.at(-1),
    ],
    [true, true, true, 'View Bukhara', 'city:Bukhara']
  );

  happyCities[1].name = 'Samarkand';

  happiness.close();

  // Top Cities: what the engine sent, with View only for your own.
  const topCities = new TopCitiesTable(happyPlayer, portal, pending);

  topCities.show([
    {
      rank: 1,
      size: 12,
      citizens: { happy: 4, content: 6, unhappy: 2, specialists: [] },
      wonders: ['Colossus', 'Pyramids'],
      city: { name: 'Babylon', civilization: 'Babylonian' },
      owner: { civilization: 'Babylonian', colors: ['#ff0000', '#ffffff'] },
    },
    {
      rank: 2,
      size: 10,
      citizens: { happy: 2, content: 6, unhappy: 2, specialists: [] },
      wonders: [],
      city: { name: 'Samarkand', civilization: 'Mongol' },
      owner: { civilization: 'Mongol', colors: null },
    },
    {
      rank: 3,
      size: 9,
      citizens: { happy: 0, content: 9, unhappy: 0, specialists: [] },
      wonders: [],
      city: null,
      owner: null,
    },
  ]);

  const topRows = () =>
    Array.from(topCities.table().element().querySelectorAll('tbody tr'));

  expect(
    'Top Cities: rank, city, owner, size, wonders, and View for your own',
    topRows().map((row) => [
      ...['rank', 'city', 'civilization', 'size', 'wonders'].map(
        (column) => row.querySelector(`[data-column="${column}"]`)?.textContent
      ),
      row.querySelectorAll('[data-column="view"] button').length,
    ]),
    [
      ['1', 'Babylon', 'Babylonian', '12', 'Colossus, Pyramids', 0],
      ['2', 'Samarkand', 'Mongol', '10', '', 1],
      ['3', 'Unknown city', 'an unknown civilization', '9', '', 0],
    ]
  );

  (
    topRows()[1].querySelector('[data-column="view"] button') as HTMLElement
  ).click();

  expect('Top Cities: View opens your city', opened.at(-1), 'city:Samarkand');

  topCities.table().sortBy('wonders', 'ascending');

  expect(
    'Top Cities: sorts by wonders, fewest first, ties in rank order',
    topRows().map(
      (row) => row.querySelector('[data-column="rank"]')?.textContent
    ),
    ['2', '3', '1']
  );

  topCities.close();

  // In a game with no Wonders to build (#2353), there is no column for them.
  const columnsOf = (table: TopCitiesTable): (string | null)[] =>
    Array.from(table.table().element().querySelectorAll('thead th')).map(
      (heading) => heading.textContent
    );

  setGameLacks(['wonders']);

  const withoutWonders = new TopCitiesTable(happyPlayer, portal, pending);

  setGameLacks([]);

  expect(
    'Top Cities: no Wonders column in a game with no Wonders, and every other column',
    columnsOf(withoutWonders),
    columnsOf(topCities).filter((column) => column !== 'Wonders')
  );
  expect(
    'Top Cities: which an ordinary game has',
    columnsOf(topCities).includes('Wonders'),
    true
  );

  withoutWonders.close();

  // Two of yours with the same name and founder: told apart by size, or not matched at all.
  const twins = {
      civilization: { _: 'Mongol' },
      cities: [
        city('City-8', 'Samarkand', { size: 4 }),
        city('City-9', 'Samarkand', { size: 7 }),
      ],
    } as unknown as Player,
    twinRow = (size: number) =>
      ({
        rank: 1,
        size,
        citizens: { happy: 0, content: 0, unhappy: 0, specialists: [] },
        wonders: [],
        city: { name: 'Samarkand', civilization: 'Mongol' },
        owner: { civilization: 'Mongol', colors: null },
      } as TopCitiesRow);

  expect(
    'Top Cities: two of yours with one name are told apart by size, and not guessed at',
    [4, 7, 5].map((size) => ownCity(twinRow(size), twins)?.id ?? null),
    ['City-8', 'City-9', null]
  );
  expect(
    "Top Cities: someone else's city of the same name and founder isn't yours",
    ownCity(
      { ...twinRow(4), owner: { civilization: 'Babylonian', colors: null } },
      twins
    ),
    null
  );

  // British spellings, in the namespace the reports read.
  await import('./lib/strings-en-GB');
  await i18next.changeLanguage('en-GB');

  expect(
    'en-GB: Defence and Civilisation',
    [
      i18next.t('ReportTable.Military.defence'),
      i18next.t('ReportTable.Intelligence.civilization'),
    ],
    ['Defence', 'Civilisation']
  );

  await i18next.changeLanguage('en');

  // The flag picks which.
  applyInterface('classic', null);

  const classic = [
    openCityStatus(player, portal, pending),
    openTradeReport(player, portal, pending),
    openMilitaryReport(player, portal, pending),
    openIntelligenceReport(pending),
    openCivilizationScore(pending),
    openHappinessReport(player, portal, pending),
    openTopCities(player, portal, pending),
    openWondersReport(player, portal, pending),
  ];

  applyInterface('modern', null);

  const modern = [
    openCityStatus(player, portal, pending),
    openTradeReport(player, portal, pending),
    openMilitaryReport(player, portal, pending),
    openIntelligenceReport(pending),
    openCivilizationScore(pending),
    openHappinessReport(player, portal, pending),
    openTopCities(player, portal, pending),
    openWondersReport(player, portal, pending),
  ];

  await settle();

  expect(
    'the classic interface opens the classic reports, the new one the tables',
    [...classic, ...modern].map((report) => report.constructor.name),
    [
      'CityStatus',
      'TradeReport',
      'MilitaryReport',
      'IntelligenceReport',
      'CivilizationScoreReport',
      'HappinessReport',
      'TopCitiesReport',
      'WondersReport',
      'CityStatusTable',
      'TradeTable',
      'MilitaryTable',
      'IntelligenceTable',
      'CivilizationScoreTable',
      'HappinessTable',
      'TopCitiesTable',
      'WondersTable',
    ]
  );

  const closed: string[] = [];

  [...classic, ...modern].forEach((report) =>
    report.on('close', () => closed.push(report.constructor.name))
  );
  closeOpened();

  expect(
    'each goes with the game as it’s left, opened by a key or not',
    closed.length,
    16
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL report-table (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS report-table (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL report-table: ${error.stack ?? error}\n`);
  process.exit(1);
});
