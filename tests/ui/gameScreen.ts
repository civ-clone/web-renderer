// The screen a game is played on (#2184): the page has only an empty `#game`, and each interface's `gameScreen` lays
//  the rest out in it. Both use the shared layout (#697): what it's made of, in the order that paints the sidebar and
//  the actions over the map, and the parts it gives the game to draw into. Laying it out again, as another game on the
//  page does, starts from nothing.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import {
  applyInterface,
  interfaces,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import gameScreen from '@civ-clone/ui-hud/components/gameScreen';
import i18next from 'i18next';
import { readFileSync } from 'node:fs';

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

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL gameScreen: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// An element by its id, its section or its tag, and its children's.
const outline = (element: Element): unknown => {
  const name =
      element.id ||
      element.getAttribute('data-section') ||
      element.tagName.toLowerCase(),
    // What a picture is drawn from isn't the layout's.
    children = name === 'svg' ? [] : [...element.children];

  return children.length === 0 ? name : [name, ...children.map(outline)];
};

const run = async (): Promise<void> => {
  await i18next.init({ lng: 'cimode', resources: {} });

  const html = readFileSync('index.html', 'utf8');

  expect(
    "the page's own markup for the game is empty",
    /<div id="game"><\/div>/.test(html),
    true
  );
  expect(
    'and it has none of the areas',
    [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id),
    ['mainmenu', 'game', 'notification']
  );

  interfaces().forEach(({ id }) => {
    applyInterface(id, null);

    const host = document.createElement('div');

    host.id = 'game';
    document.body.append(host);

    const first = gameScreen.current()(host);

    first.actionArea.append(document.createElement('button'));

    const areas = gameScreen.current()(host);

    expect(`${id}: the screen, in the order it's painted`, outline(host), [
      'game',
      ['top-bar', 'gameDetails', 'playerDetails', 'other-actions', 'game-menu'],
      ['map', 'canvas'],
      [
        'sidebar',
        [
          'world',
          ['h2', ['button', 'svg']],
          ['sidebar-section-world', 'minimap'],
        ],
        [
          'unit',
          ['h2', ['button', 'svg']],
          ['sidebar-section-unit', 'unitInfo'],
        ],
        [
          'cities',
          ['h2', ['button', 'svg']],
          ['sidebar-section-cities', 'citiesList'],
        ],
        [
          'power',
          ['h2', ['button', 'svg']],
          ['sidebar-section-power', 'powerList'],
        ],
      ],
      'actions',
      'unit-actions',
    ]);

    expect(
      `${id}: the cities and the power list start closed`,
      areas.coversMap.map((section) => [
        section.getAttribute('data-section'),
        section.querySelector('button')?.getAttribute('aria-expanded'),
      ]),
      [
        ['world', 'true'],
        ['unit', 'true'],
        ['cities', 'false'],
        ['power', 'false'],
      ]
    );

    const { coversMap, mapPortal, ...named } = areas;

    expect(
      `${id}: each part is the one on the page, not the last game's`,
      [
        ...Object.values(named).map(
          (area) =>
            area !== null && host.querySelector(`[id="${area.id}"]`) === area
        ),
        host.querySelector('#map > canvas') === mapPortal,
        coversMap.every((section) => host.contains(section)),
        first.actionArea === areas.actionArea,
        areas.actionArea.children.length,
      ],
      [...Object.keys(named).map(() => true), true, true, false, 0]
    );

    host.remove();
  });

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL gameScreen: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS gameScreen (${checks} checks)\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL gameScreen: ${error.stack ?? error}\n`);
  process.exit(1);
});
