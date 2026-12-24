// The Happiness reports' reasons a plugin brings: a Happiness or Unhappiness yield the reports draw nothing for is
//  named by `City.Happiness.reason.<class name>` from the translations, which a plugin adds, given the yield as
//  `reason`; else by the yield's own name; else by its class name as words, never the class name as it is. The same in
//  the classic report's rows and the new table's details, and the reasons the reports draw for themselves unchanged.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import { City } from '@civ-clone/ui-protocol/types';
import { happinessReasonLabel } from '@civ-clone/ui-city/components/lib/cityYields';
import { buildCityRow } from '@civ-clone/ui-interface-classic/components/HappinessReport';
import { renderHappinessDetails } from '@civ-clone/ui-interface-modern/components/HappinessTable';
import Portal from '@civ-clone/ui-map/components/Portal';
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
    process.stderr.write(
      `FAIL happiness-reasons: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

console.error = () => {};

// No IndexedDB under node.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: '' });
(assetStore as any).shownAtURL = () => Promise.resolve('data:,');

const text = (element: Element | null): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  player = { id: 'Player-1', civilization: { _: 'Roman' } },
  cause = (cityYield: { _: string; [key: string]: unknown }) => ({
    yield: { value: 1, values: [], ...cityYield },
    moods: ['content', 'content'],
  }),
  city = (causes: ReturnType<typeof cause>[]): City =>
    ({
      id: 'City-1',
      name: 'Rome',
      player,
      originalPlayer: player,
      growth: { size: 2 },
      specialists: [],
      improvements: [],
      yields: [],
      citizens: { moods: ['content', 'content'], causes },
    } as unknown as City);

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-city-improvement/en');

  // A plugin's translations, as a UI package's `translations/en.ts` adds them.
  i18next.addResources('en', 'default', {
    'City.Happiness.reason.PeacefulTeachingsContent':
      'Peaceful Teachings ({{reason.value}})',
    'City.Happiness.reason.SaintContent': 'By {{reason.by}}',
    'City.Happiness.reason.CalmedContent_one': '{{count}} citizen calmed',
    'City.Happiness.reason.CalmedContent_other': '{{count}} citizens calmed',
  });
  i18next.addResources('en', 'yield', {
    'PilgrimContent.name': 'Pilgrims',
  });

  expect(
    "a plugin's reason, by its key, with the yield to say more from",
    happinessReasonLabel(
      cause({ _: 'PeacefulTeachingsContent', value: 2 }).yield
    ),
    'Peaceful Teachings (2)'
  );
  expect(
    "a plugin's reason in plural forms, by the yield's value (#1942)",
    [1, 2].map((value) =>
      happinessReasonLabel(cause({ _: 'CalmedContent', value }).yield)
    ),
    ['1 citizen calmed', '2 citizens calmed']
  );
  expect(
    "one with no key of its own, by the yield's name",
    happinessReasonLabel({ _: 'PilgrimContent' }),
    'Pilgrims'
  );
  expect(
    'one named nowhere, as words, an acronym kept',
    [
      happinessReasonLabel({ _: 'PopulationUnhappiness' }),
      happinessReasonLabel({ _: 'UNContent' }),
      happinessReasonLabel({ _: 'Happiness' }),
      happinessReasonLabel({ _: 'Civ2Content' }),
    ],
    ['Population unhappiness', 'UN content', 'Happiness', 'Civ2 content']
  );
  expect(
    "what a plugin's words take from the yield is drawn as it is, not escaped",
    happinessReasonLabel({ _: 'SaintContent', by: "Bob's & <Co>" } as {
      _: string;
    }),
    "By Bob's & <Co>"
  );

  const causes = [
      cause({ _: 'CityImprovementContent', cityImprovement: { _: 'Temple' } }),
      cause({ _: 'PeacefulTeachingsContent', value: 2 }),
      cause({ _: 'PilgrimContent' }),
      cause({ _: 'PopulationUnhappiness' }),
      // A name an object has of its own: not taken for one of the report's.
      cause({ _: 'constructor' }),
    ],
    expected = [
      'Temple',
      'Peaceful Teachings (2)',
      'Pilgrims',
      'Population unhappiness',
      'constructor',
    ];

  const row = await buildCityRow(city(causes), {} as Portal, {} as Transport);

  expect(
    "the classic report's rows: the building as before, then the plugin's and the rest by name",
    Array.from(row.querySelectorAll('.reasons .reason .detail')).map(text),
    expected
  );
  expect(
    "the new table's details: the same",
    Array.from(
      renderHappinessDetails(city(causes)).querySelectorAll(
        '.ui-report-cause .ui-report-detail'
      )
    ).map(text),
    expected
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL happiness-reasons (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS happiness-reasons (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL happiness-reasons: ${error?.stack ?? error}\n`);
  process.exit(1);
});
