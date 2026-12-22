// Citizens are drawn as faces, so each population also says who is in it in
// words, for a screen reader (#272). Where nothing in it is interactive (the
// Happiness and Top Cities reports) it's an image labelled with the summary.
// On the city screen the specialists are buttons, which an image role would
// hide, so the summary is text that's only hidden from view, and each
// specialist keeps its own label. The faces themselves are decorative.

// Must stay first: the citizens are built as DOM elements.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  renderCitizenCounts,
  renderPopulation,
} from '@civ-clone/ui-city/components/lib/cityYields';
import { citizenCounts } from '@civ-clone/ui-client/lib/citizens';
import i18next from 'i18next';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { interfaceSpriteKey } from '@civ-clone/ui-assets/lib/interfaceArt';
import { specialistKinds } from '@civ-clone/ui-client/lib/specialists';

const failures: string[] = [];
let checks = 0;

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

// No IndexedDB under node: every face is the same blank image. The assets are an import from before the women
//  specialists were added (#334), so those are missing.
const drawn: string[] = [],
  missing = /people_(luxury|science|tax)_f\.png$/,
  // A plugin's specialist's icon that the art hasn't.
  noArt = /no-art/;

(assetStore as any).get = (path: string) =>
  Promise.resolve(
    missing.test(path) || noArt.test(path) ? undefined : { name: path, uri: '' }
  );
(assetStore as any).shownAtURL = (path: string) => {
  drawn.push(path);

  return Promise.resolve('data:,');
};

const settle = () => new Promise((resolve) => setTimeout(resolve));

(async () => {
  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });
  await import('./lib/strings');

  const report = renderCitizenCounts(
    {
      happy: 3,
      content: 2,
      unhappy: 1,
      specialists: ['Entertainer'],
    },
    'Rome'
  );

  expect(
    'a report: the population is an image labelled with its citizens',
    [report.getAttribute('role'), report.getAttribute('aria-label')],
    ['img', '3 happy, 2 content, 1 unhappy, 1 Entertainer']
  );

  const specialists = renderCitizenCounts(
    {
      happy: 0,
      content: 4,
      unhappy: 0,
      specialists: ['Scientist', 'TaxCollector', 'Scientist'],
    },
    'Babylon'
  );

  expect(
    'empty moods are left out, and specialists are counted in the order they are drawn',
    specialists.getAttribute('aria-label'),
    '4 content, 1 Tax collector, 2 Scientists'
  );

  const chosen: string[] = [],
    screen = renderPopulation(
      {
        name: 'Rome',
        specialists: [{ _: 'Entertainer' }, { _: 'Scientist' }],
      } as any,
      ['happy', 'content'],
      (specialist) => chosen.push(specialist._)
    ) as HTMLElement;

  expect(
    'the city screen: no image role, which would hide the specialist buttons',
    [screen.getAttribute('role'), screen.getAttribute('aria-label')],
    [null, null]
  );
  expect(
    'the city screen: the summary is text hidden from view',
    [...screen.querySelectorAll('.visually-hidden')].map(
      (element) => element.textContent
    ),
    ['1 happy, 1 content, 1 Entertainer, 1 Scientist']
  );
  expect(
    'counted: the moods happiest first, then the specialists in the order given, and none with no one in them',
    [
      citizenCounts(
        ['unhappy', 'happy', 'angry', 'happy'],
        ['Scientist', 'Entertainer', 'Scientist']
      ),
      citizenCounts([], []),
    ],
    [
      [
        { mood: 'happy', count: 2 },
        { mood: 'unhappy', count: 1 },
        { mood: 'angry', count: 1 },
        { specialist: 'Scientist', count: 2 },
        { specialist: 'Entertainer', count: 1 },
      ],
      [],
    ]
  );

  expect(
    'the city screen: each specialist is still a labelled button',
    [...screen.querySelectorAll('.specialist')].map((element) => [
      element.getAttribute('role'),
      element.getAttribute('aria-label'),
    ]),
    [
      ['button', 'Change Entertainer'],
      ['button', 'Change Scientist'],
    ]
  );

  await settle();

  const faces = [report, specialists, screen].flatMap((population) => [
    ...population.querySelectorAll('img'),
  ]);

  expect(
    'every face is drawn',
    faces.length,
    3 + 2 + 1 + 1 + (4 + 3) + (2 + 2)
  );
  expect(
    "a woman specialist missing from older assets is drawn as the man's sprite",
    [
      drawn.filter((path) => missing.test(path)),
      drawn.filter((path) => /people_(luxury|science|tax)\.png$/.test(path))
        .length,
    ],
    [[], 1 + 3 + 2]
  );
  expect(
    'a sprite that has been imported is drawn',
    await assetStore.firstImported([
      './assets/city/people_tax_m.png',
      './assets/city/people_tax.png',
    ]),
    './assets/city/people_tax_m.png'
  );
  expect(
    'every face is decorative',
    faces.filter((face) => face.getAttribute('alt') !== '').length,
    0
  );

  // A plugin's specialist (`specialistKinds`) is drawn with its own icon, where the art has it (one a plugin brings
  //  through `pluginArt`, as the pack's own), and named by its translation, or its class's; with none, as an
  //  Entertainer.
  {
    const scope = new GameScope();

    scope.register(specialistKinds, 'EngineerSpecialist', {
      order: 40,
      icon: 'great-people/engineer-specialist',
    });
    scope.register(specialistKinds, 'ArtlessSpecialist', {
      order: 50,
      icon: 'plugin/no-art',
    });

    const from = drawn.length,
      plugins = renderPopulation(
        {
          name: 'Rome',
          specialists: [
            { _: 'ArtlessSpecialist' },
            { _: 'EngineerSpecialist' },
            { _: 'Scientist' },
          ],
        } as any,
        [],
        () => {}
      ) as HTMLElement;

    await settle();

    const shown = drawn.slice(from);

    expect(
      "a plugin's specialists are drawn after the built-in ones, each with its own icon where the art has it",
      [shown.length, shown[1], /people_luxury(_f)?\.png$/.test(shown[2] ?? '')],
      [3, interfaceSpriteKey('great-people/engineer-specialist'), true]
    );
    expect(
      'and named by their class, in words, where they have no name in the language',
      [...plugins.querySelectorAll('.specialist')].map((element) =>
        element.getAttribute('title')
      ),
      ['Scientist', 'Engineer Specialist', 'Artless Specialist']
    );
    expect(
      'and so in the words for a screen reader',
      plugins.querySelector('.visually-hidden')?.textContent,
      '1 Scientist, 1 Engineer Specialist, 1 Artless Specialist'
    );

    scope.dispose();
  }

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL citizens (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS citizens (${checks} checks)\n`);
})().catch((error) => {
  process.stderr.write(`FAIL citizens: ${error?.stack ?? error}\n`);
  process.exit(1);
});
