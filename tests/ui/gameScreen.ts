// The screen a game is played on (#2184): the page has only an empty `#game`, and each interface's `gameScreen` lays
//  the rest out in it. Both use the shared layout (#697), with parts of their own: what it's made of, in the order that
//  paints the sidebar and the actions over the map; where the map goes; and what it shows of the unit, of waiting and of
//  a game being watched. Laying it out again, as another game on the page does, starts from nothing.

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
import startScreen from './lib/startScreen';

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
    // A picture's parts, and what a section or an area is filled with, aren't the layout's.
    children =
      name === 'svg' ||
      element.hasAttribute('data-section') ||
      name === 'actions'
        ? []
        : [...element.children];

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

    startScreen(host).map.canvas.parentElement!.append(
      document.createElement('hr')
    );

    const laidOut = gameScreen.current()(host),
      { canvas, minimap, covers } = laidOut.map,
      section = (key: string): HTMLElement =>
        host.querySelector(`[data-section="${key}"]`) as HTMLElement;

    expect(
      `${id}: a second game's screen replaces the first's, with the map's canvases on the page before there is a map`,
      [
        host.querySelectorAll('#map').length,
        host.querySelector('hr'),
        host.querySelector('#map > canvas') === canvas,
        host.querySelector('#minimap') === minimap,
        minimap.getAttribute('width'),
      ],
      [1, null, true, true, '190']
    );

    expect(
      `${id}: what covers the map is the sidebar's sections, the cities and the power list closed`,
      covers.map((element) => [
        element.getAttribute('data-section'),
        element.classList.contains('sidebar-section'),
        element.querySelector('button')?.getAttribute('aria-expanded'),
        element.querySelector('.body') !== null,
      ]),
      [
        ['world', true, 'true', true],
        ['unit', true, 'true', true],
        ['cities', true, 'false', true],
        ['power', true, 'false', true],
      ]
    );

    expect(
      `${id}: a screen not yet started has no control for the turn`,
      laidOut.nextTurn(),
      null
    );

    // As where the game stopped before its map was made.
    laidOut.dispose();

    const screen = startScreen(host);

    expect(
      `${id}: the screen, in the order it's painted`,
      [...host.children].map(outline),
      [
        [
          'top-bar',
          'gameDetails',
          'playerDetails',
          'other-actions',
          ['game-menu', ['button', 'svg']],
        ],
        ['map', 'canvas', 'div'],
        [
          'sidebar',
          ...[
            ['world', 'minimap'],
            ['unit', 'unitInfo'],
            ['cities', 'citiesList'],
            ['power', 'powerList'],
          ].map(([key]) => key),
        ],
        // Classic's strip for the unit's orders, which modern has in the unit's card.
        ...(id === 'classic' ? ['unit-actions'] : []),
        'actions',
      ]
    );

    // With no unit, its section goes rather than standing empty (#697).
    screen.showUnit(null);

    const hiddenWithNone = section('unit').hidden;

    screen.showWaiting('Others are moving');

    const said = host.querySelector('#map > .waiting')?.textContent;

    screen.showWaiting('');

    expect(
      `${id}: no unit hides its section, and what's waited for is said over the map`,
      [
        hiddenWithNone,
        said,
        host.querySelector('#map > .waiting')?.textContent,
      ],
      [true, 'Others are moving', '']
    );

    const watching = (kind: 'world' | 'players'): unknown[] => {
      screen.showObserver({
        players: [],
        paused: false,
        view: kind === 'world' ? { kind } : { kind, playerIds: [] },
      });

      return [
        (host.querySelector('#playerDetails') as HTMLElement).hidden,
        section('cities').hidden,
        host.querySelectorAll('#map > .observer-bar').length,
      ];
    };

    expect(
      `${id}: watching the whole map hides what's a player's, with one bar throughout`,
      [watching('world'), watching('players'), watching('world')],
      [
        [true, true, 1],
        [false, false, 1],
        [true, true, 1],
      ]
    );

    screen.dispose();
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
