// Text a player reads in the Trade report and on the Civil Disorder button (#472): the report names each improvement
//  ("2 × City Walls", not "2 × CityWalls"), and the button's tooltip names the city rather than showing its
//  placeholder ("Civil disorder in {{- city.name}}!"). The Intelligence Report's treasury is the amount and the Gold
//  icon (#683).

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import { City, Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import CivilDisorder from '@civ-clone/ui-hud/components/Actions/CivilDisorder';
import { renderIntelligenceRow } from '@civ-clone/ui-interface-classic/components/IntelligenceReport';
import Portal from '@civ-clone/ui-map/components/Portal';
import TradeReport from '@civ-clone/ui-interface-classic/components/TradeReport';
import Transport from '@civ-clone/ui-client/Transport';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import i18next from 'i18next';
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
    process.stderr.write(`FAIL report-text: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// No IndexedDB under node: every picture is its path.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: path });
(assetStore as any).shownAtURL = () => Promise.resolve('gold.png');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  // As the page has them: a city is named by the `cityName` formatter (#855).
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-city/en');
  await import('../../translations/civ1-city-improvement/en');
  await import('../../translations/civ2-city-improvement/en');

  const maintenance = (improvement: string) => ({
      _: 'CityImprovementMaintenanceGold',
      __: ['CityImprovementMaintenanceGold', 'Gold', 'Yield'],
      cityImprovement: { _: improvement },
      value: -1,
    }),
    city = {
      id: 'City-1',
      name: 'Karakorum',
      build: { id: 'CityBuild-1' },
      growth: { id: 'CityGrowth-1' },
      originalPlayer: { civilization: { _: 'Mongol' } },
      player: { civilization: { _: 'Mongol' } },
      yields: [maintenance('CityWalls'), maintenance('CityWalls')],
    } as unknown as City,
    transport = {} as Transport,
    portal = {} as Portal;

  const report = new TradeReport(
    { id: 'Player-1', cities: [city], treasuries: [] } as unknown as Player,
    portal,
    transport
  );

  await settle();

  expect(
    'the Trade report names each improvement',
    Array.from(
      report.element().querySelectorAll('.improvement-list td:first-child')
    ).map((cell) => cell.textContent),
    ['2 × City Walls']
  );

  report.close();

  const paying = new TradeReport(
    {
      id: 'Player-1',
      treasuries: [],
      cities: [
        {
          ...city,
          yields: [
            ...city.yields,
            { _: 'Gold', __: ['Gold', 'Yield'], value: 5 },
          ],
        },
      ],
    } as unknown as Player,
    portal,
    transport
  );

  await settle();

  expect(
    'its figures: what the city makes and has left, each kind of upkeep, then the totals',
    [
      '.city-list td:last-child',
      '.improvement-list td:last-child',
      '.totals dd',
    ].map((cells) =>
      Array.from(paying.element().querySelectorAll(cells)).map((cell) =>
        cell.textContent?.replace(/\s+/g, ' ').trim()
      )
    ),
    [['3 [5]'], ['2'], ['5 / turn', '2 / turn', '3 / turn']]
  );

  paying.close();

  // Where the treasury has more than the cities' gold, the totals are its parts, as the top bar's tooltip has them,
  //  ending with what the bar shows (#2281).
  const building = new TradeReport(
    {
      id: 'Player-1',
      cities: [city],
      treasuries: [
        {
          id: 'Treasury-1',
          yield: { _: 'Gold' },
          income: [
            { source: 'income', value: 5 },
            { source: 'upkeep', value: -2 },
            { source: 'capitalization', value: 4 },
          ],
        },
      ],
    } as unknown as Player,
    portal,
    transport
  );

  await settle();

  expect(
    'the Trade report totals the treasury’s parts, where Capitalization pays in',
    ['.totals dt', '.totals dd'].map((cells) =>
      Array.from(building.element().querySelectorAll(cells)).map((cell) =>
        cell.textContent?.replace(/\s+/g, ' ').trim()
      )
    ),
    [
      ['Income', 'Upkeep', 'Capitalization', 'Net'],
      ['5 / turn', '2 / turn', '4 / turn', '7 / turn'],
    ]
  );

  building.close();

  // A name that isn't on its founder's list is the player's own text, or a save file's: shown, not parsed (#849).
  const marked = new TradeReport(
    {
      id: 'Player-1',
      treasuries: [],
      cities: [{ ...city, id: 'City-marked', name: '<b>Hub</b>' }],
    } as unknown as Player,
    portal,
    transport
  );

  await settle();

  const nameCell = marked.element().querySelector('.city-list td');

  expect(
    'the classic Trade report shows a city name as text, markup and all',
    [nameCell?.textContent, nameCell?.querySelector('b') ?? null],
    ['<b>Hub</b>', null]
  );

  marked.close();

  const disorder = new CivilDisorder(
    { _: 'CivilDisorder', value: city } as unknown as PlayerAction,
    transport
  );

  disorder.build();

  await settle();

  expect(
    'the Civil Disorder button names the city (its tooltip, #703, takes the title)',
    disorder.element().querySelector('button')?.getAttribute('aria-label'),
    'Civil disorder in Karakorum!'
  );

  // The treasury is an amount and the Gold icon, not a `$` (#683).
  const treasury = Array.from(
    renderIntelligenceRow({
      civilization: 'Mongol',
      colors: null,
      leader: null,
      leaderTitle: null,
      treaty: 'peace',
      attitude: null,
      theirEmbassy: false,
      talks: false,
      firstMet: null,
      details: {
        traits: [],
        capital: null,
        government: null,
        gold: 1234,
        cities: 0,
        units: 0,
        foreignAffairs: [],
        advances: [],
        reputation: null,
      },
    }).querySelectorAll('p')
  ).find((line) => line.textContent?.startsWith('Treasury'));

  await settle();

  expect(
    'the Intelligence Report treasury has no $',
    treasury?.textContent?.trim(),
    'Treasury: 1,234'
  );
  expect(
    'and shows the Gold icon',
    treasury?.querySelectorAll('.yield-icon img').length,
    1
  );

  finished = true;

  if (failures.length) {
    console.error(`FAIL report-text\n  ${failures.join('\n  ')}`);

    process.exit(1);
  }

  console.log(`PASS report-text (${checks} checks)`);
};

run();
