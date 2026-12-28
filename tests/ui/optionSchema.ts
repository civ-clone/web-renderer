// The options as data (#2183): what each can be and starts as, where Options shows it, and which sidebar sections are
//  collapsed. No page is needed: `zoom` and `interfaceOptions` check the window that shows them.

import {
  GameOptionId,
  gameOptions,
  optionDefaults,
  optionScreen,
  optionValue,
  optionValueFor,
} from '@civ-clone/ui-client/lib/gameOptions';
import {
  keepSectionCollapsed,
  sectionCollapsed,
} from '@civ-clone/ui-platform/lib/collapsedSections';
import i18next from 'i18next';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL optionSchema: stopped before the end\n');
    process.exitCode = 1;
  }
});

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

const entries = Object.entries(gameOptions),
  kept = (values: { [key: string]: unknown }) => ({
    get: (key: string, otherwise: unknown = null): any =>
      key in values ? values[key] : otherwise,
    set: (key: string, value: unknown): void => {
      values[key] = value;
    },
  });

expect('what each option starts as', optionDefaults(), {
  autoEndOfTurn: true,
  showHelp: true,
  autosave: '5',
  map: '2d',
  unitEdgeMargin: 2,
  lockVerticalEdges: false,
  unitMarker: 'theme',
  tileIcons: false,
  landmarkNames: true,
  squareTooltips: true,
  map3dUnitSize: 1,
  map3dWalks: 'normal',
  map3dRivalsWalk: true,
  map3dQuality: 'high',
  map3dColours: 'neutral',
  map3dGrid: false,
  map3dUnitBases: true,
  colourScheme: 'system',
  sound: true,
  soundVolume: 70,
});

expect(
  'each starts as something it can be',
  entries
    .filter(
      ([, option]) => optionValueFor(option, option.initial) !== option.initial
    )
    .map(([id]) => id),
  []
);

const shown = optionScreen.flatMap(({ options }) => [...options]);

expect(
  'every option is on one tab or another',
  (Object.keys(gameOptions) as GameOptionId[]).filter(
    (id) => !shown.includes(id)
  ),
  []
);

expect(
  'the tabs, and what’s on each in order, the page’s own among them',
  optionScreen.map(({ id, options }) => [id, ...options]),
  [
    ['game', 'autoEndOfTurn', 'showHelp', 'autosave'],
    [
      'map',
      'map',
      'zoom',
      'unitEdgeMargin',
      'lockVerticalEdges',
      'unitMarker',
      'tileIcons',
      'landmarkNames',
      'squareTooltips',
    ],
    [
      'map3d',
      'map3dUnitSize',
      'map3dUnitBases',
      'map3dWalks',
      'map3dRivalsWalk',
      'map3dQuality',
      'map3dColours',
      'map3dGrid',
    ],
    ['interface', 'interface', 'uiTheme', 'colourScheme'],
    ['sound', 'sound', 'soundVolume'],
    ['art-and-sound', 'library'],
  ]
);

expect(
  'a value kept is the option’s, and one it can’t be is what it starts as',
  [
    optionValue('showHelp', kept({ showHelp: false })),
    optionValue('showHelp', kept({ showHelp: 'no' })),
    optionValue('showHelp', kept({})),
    optionValue('map3dWalks', kept({ map3dWalks: 'fast' })),
    optionValue('map3dWalks', kept({ map3dWalks: 'sideways' })),
    optionValue('soundVolume', kept({ soundVolume: 35 })),
    optionValue('soundVolume', kept({ soundVolume: 'loud' })),
  ],
  [false, true, true, 'fast', 'normal', 35, 70]
);

expect(
  'a number is the nearest step within its range',
  [
    [0.1, 0.5, 1.1, 1.2, 9, NaN].map((size) =>
      optionValueFor(gameOptions.map3dUnitSize, size)
    ),
    [-3, 4, 11].map((margin) =>
      optionValueFor(gameOptions.unitEdgeMargin, margin)
    ),
  ],
  [
    [0.5, 0.5, 1, 1.25, 1.5, 1],
    [0, 4, 10],
  ]
);

const values: { [key: string]: unknown } = {},
  sections = kept(values),
  collapsed = () => [
    sectionCollapsed('world', false, sections),
    sectionCollapsed('cities', true, sections),
  ],
  atFirst = collapsed();

keepSectionCollapsed('world', false, true, sections);
keepSectionCollapsed('cities', true, false, sections);
keepSectionCollapsed('cities', true, false, sections);

const changed = [collapsed(), { ...values }];

keepSectionCollapsed('world', false, false, sections);
keepSectionCollapsed('cities', true, true, sections);

expect(
  'a section starts as it says, and keeps only being otherwise, once',
  [atFirst, changed, collapsed(), values],
  [
    [false, true],
    [
      [true, false],
      { sidebarCollapsed: ['world'], sidebarExpanded: ['cities'] },
    ],
    [false, true],
    { sidebarCollapsed: [], sidebarExpanded: [] },
  ]
);

expect(
  'one kept as something else is as it starts',
  sectionCollapsed('world', false, kept({ sidebarCollapsed: 'world' })),
  false
);

(async (): Promise<void> => {
  await i18next.init({ lng: 'en' });
  // The menus' own text adds itself to i18next once it's started.
  await import('../../packages/menus/translations/en');

  expect(
    'every option, choice and tab has its label',
    [
      ...entries.map(([, { label }]) => label),
      ...entries.flatMap(([, option]) =>
        option.kind === 'choice'
          ? option.choices.map((choice) => `${option.choiceLabels}.${choice}`)
          : []
      ),
      ...optionScreen.map(({ id }) => `tab.${id}`),
    ].filter(
      (key) =>
        typeof i18next.getResource('en', 'default', `GameOptions.${key}`) !==
        'string'
    ),
    []
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL optionSchema (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS optionSchema (${checks} checks)\n`);
  process.exit(0);
})();
