// The active unit's card in the sidebar (#699): the unit's name and state, its moves as pips (a road's third of a move
//  lighting a third of a pip), its attack, defence and visibility, its home city as a button that opens the city, no
//  city row for a free unit, the square it's on, and the other units there as a strip that opens the stack window and
//  makes the unit chosen the active one. A render that changes nothing on the card leaves it as it is.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import { City, Unit } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import UnitDetails from '@civ-clone/ui-interface-classic/components/UnitDetails';
import {
  loadedSprites,
  setSprites,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import {
  UnitDetail,
  unitDetailRows,
  unitDetailsSignature,
} from '@civ-clone/ui-client/lib/unitDetailRows';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { veteranChain } from './lib/promotions';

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
    process.stderr.write(`FAIL unit-details: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// The unit sprites aren't loaded, which is logged.
console.error = () => {};

// linkedom's inputs can't select their text, which the name box does as it opens.
(globalThis as any).HTMLInputElement.prototype.select ??= () => {};

// linkedom has no canvas context: one that draws nothing, and reads back no pixels.
(globalThis as any).HTMLCanvasElement.prototype.getContext = () =>
  new Proxy(
    { getImageData: () => ({ data: [] }) } as { [key: string]: unknown },
    {
      get: (target, key: string) => (key in target ? target[key] : () => {}),
      set: (target, key: string, value) => {
        target[key] = value;

        return true;
      },
    }
  );

const player = {
    id: 'Player-1',
    civilization: {
      _: 'Roman',
      attributes: [{ name: 'colors', value: ['#ffffff', '#000000'] }],
    },
  },
  rome = {
    id: 'City-1',
    name: 'Roma',
    originalPlayer: { civilization: { _: 'Roman' } },
  } as unknown as City,
  value = (value: number) => ({ value }),
  tile = {
    x: 12,
    y: 34,
    terrain: { _: 'Grassland', features: [{ _: 'Shield' }] },
    improvements: [{ _: 'Road' }],
    units: [] as Unit[],
  },
  unit = (id: string, fields: { [key: string]: unknown } = {}): Unit =>
    ({
      _: 'Musketman',
      id,
      active: false,
      attack: value(1),
      busy: null,
      city: rome,
      defence: value(3),
      improvements: [{ _: 'Veteran', __: veteranChain }],
      movement: value(1),
      moves: value(1),
      player,
      tile,
      visibility: value(1),
      ...fields,
    } as unknown as Unit);

const opened: string[] = [],
  activated: string[] = [],
  sent: unknown[] = [],
  card = () => {
    const element = document.createElement('div'),
      details = new UnitDetails(element, {
        portal: {
          openCity: (city) => {
            opened.push(city.name);

            return true;
          },
        },
        transport: {
          send: (...args: unknown[]) => sent.push(args),
        } as unknown as Transport,
        setActiveUnit: (chosen) => activated.push(chosen.id),
      });

    return { element, details };
  },
  text = (element: HTMLElement, selector: string) =>
    element.querySelector(selector)?.textContent ?? null,
  pips = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('.moves .fill')).map(
      (fill) => (fill as HTMLElement).style.width
    );

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-unit/en');
  await import('../../translations/civ1-city/en');
  await import('../../translations/civ1-world/en');

  const active = unit('Unit-1', {
      busy: { _: 'Fortifying' },
      movement: value(3),
      moves: value(4 / 3),
    }),
    other = unit('Unit-2', { _: 'Settlers', improvements: [] });

  tile.units = [active, other];

  {
    const { element, details } = card();

    details.update(active);

    expect(
      'the header is the name and state',
      text(element, '.unit-header .label'),
      'Musketman (Fortifying, Veteran)'
    );
    expect(
      'with its icon',
      element.querySelectorAll('.unit-header canvas').length,
      1
    );
    expect(
      'a pip a move, the moves left lit, a third of a move a third of a pip',
      pips(element),
      ['100%', '33.3%', '0%']
    );
    expect(
      'and the moves in words',
      element.querySelector('.moves')?.getAttribute('aria-label'),
      '1.33 / 3 moves'
    );
    expect(
      'attack, defence and visibility, each a letter and its value',
      Array.from(element.querySelectorAll('.stats .stat')).map((stat) => [
        stat.querySelector('abbr')?.textContent,
        stat.querySelector('.value')?.textContent,
        stat.getAttribute('title'),
      ]),
      [
        ['A', '1', 'Attack'],
        ['D', '3', 'Defense'],
        ['V', '1', 'Visibility'],
      ]
    );
    expect(
      'named in full for a screen reader',
      text(element, '.stats .visually-hidden'),
      'Attack: '
    );
    expect('the home city', text(element, 'button.home-city'), 'Roma');

    (element.querySelector('button.home-city') as HTMLButtonElement).click();

    expect('which opens the city', opened, ['Roma']);

    // Naming the unit (#2301): the pencil after its name asks for one, and sends it.
    const nameWindow = () =>
        Array.from(document.querySelectorAll('.unit-name-window')).pop(),
      nameBox = () =>
        nameWindow()!.querySelector('input[name="name"]') as HTMLInputElement;

    sent.length = 0;
    (
      element.querySelector('.unit-header button.rename') as HTMLButtonElement
    ).click();
    nameBox().value = 'Ada';
    (nameWindow()!.querySelector('footer button') as HTMLButtonElement).click();

    expect('a pencil after the name renames the unit', sent, [
      ['action', { name: 'RenameUnit', id: active.id, unitName: 'Ada' }],
    ]);

    details.update({ ...active, name: 'Ada' } as unknown as Unit);

    expect(
      'a named unit is called by its name, with its kind',
      text(element, '.unit-header .label')?.startsWith('Ada, Musketman'),
      true
    );

    details.update(active as unknown as Unit);
    sent.length = 0;
    expect(
      'the square: its terrain, features, improvements and where it is',
      text(element, '.tile'),
      'Grassland, Shield, Road (12, 34)'
    );

    const strip = element.querySelector(
      'button.tile-units'
    ) as HTMLButtonElement;

    expect(
      'the other units on the square, as a strip of icons',
      strip.querySelectorAll('canvas').length,
      1
    );
    expect(
      'said in words',
      text(strip, '.visually-hidden'),
      '1 other unit here (choose a unit)'
    );

    strip.click();

    const window = document.querySelector(
      'dialog.unit-selection-window'
    ) as HTMLElement;

    expect(
      'the strip opens the stack window, with every unit on the square',
      Array.from(window?.querySelectorAll('.unit-row .label') ?? []).map(
        (label) => label.textContent
      ),
      ['Musketman (Fortifying, Veteran)', 'Settlers']
    );

    (window.querySelectorAll('.unit-row')[1] as HTMLElement).click();

    expect(
      'and the unit chosen there, woken, is made the active one',
      [activated, sent],
      [['Unit-2'], [['action', { name: 'InactiveUnit', id: 'Unit-2' }]]]
    );

    window.remove();

    const header = element.querySelector('.unit-header');

    details.update({ ...active } as Unit);

    expect(
      'a render that changes nothing on the card leaves it alone',
      element.querySelector('.unit-header') === header,
      true
    );

    // A game's plugins' art loads after the card is first drawn (#1924): drawn again with it, the same unit and all.
    // The same sprites again, as a map of their own: emptied, every check after would draw from nothing (#1929).
    setSprites(loadedSprites());
    details.update({ ...active } as Unit);

    const redrawnHeader = element.querySelector('.unit-header');

    expect(
      'new sprites redraw it for the same unit',
      redrawnHeader !== header && redrawnHeader !== null,
      true
    );

    details.update({ ...active } as Unit);

    expect(
      'and only once',
      element.querySelector('.unit-header') === redrawnHeader,
      true
    );

    details.update({ ...active, moves: value(1) } as Unit);

    expect(
      'a move spent redraws it',
      [element.querySelector('.unit-header') === header, pips(element)],
      [false, ['100%', '0%', '0%']]
    );

    details.update(null);

    expect('with no unit, the card is empty', element.children.length, 0);
  }

  {
    tile.units = [];

    const { element, details } = card(),
      free = unit('Unit-3', {
        _: 'Warrior',
        city: null,
        improvements: [],
        moves: value(0),
      });

    tile.units = [free];

    details.update(free);

    expect(
      'a free unit: no home city row',
      element.querySelector('.home-city'),
      null
    );
    expect(
      'a unit alone on its square: no strip',
      element.querySelector('.tile-units'),
      null
    );
    expect('and no brackets with no state', text(element, '.label'), 'Warrior');
    expect('no moves left: no pip lit', pips(element), ['0%']);
  }

  // A game's plugins' lines (`unitDetailRows`), under the square, redrawn as they change.
  {
    const { element, details } = card(),
      spreads = { left: 2 },
      unregister = unitDetailRows.register('test-spreads', {
        order: 10,
        row: () => ({ label: 'Spreads', value: `${spreads.left} of 2` }),
      }),
      lines = () =>
        Array.from(element.querySelectorAll('.unit-details-row')).map((row) => [
          row.querySelector('dt')?.textContent,
          row.querySelector('dd')?.textContent,
        ]),
      missionary = unit('Unit-5', { _: 'Missionary', improvements: [] });

    details.update(missionary);

    expect(
      'a plugin’s line, after the square',
      [lines(), element.querySelector('.tile + .unit-details') !== null],
      [[['Spreads', '2 of 2']], true]
    );

    spreads.left = 1;
    details.update({ ...missionary } as Unit);

    expect('redrawn as it changes', lines(), [['Spreads', '1 of 2']]);

    unregister();
  }

  // A line's figure can be a node of the plugin's own, or a row of icons, each named (a promotion's, say), and one that
  //  gives neither is left out, the rest still drawn.
  {
    let experience = 7;

    const { element, details } = card(),
      error = console.error,
      errors: unknown[] = [],
      unregister = [
        unitDetailRows.register('test-experience', {
          order: 20,
          row: () => {
            const meter = document.createElement('progress');

            meter.value = experience;
            meter.max = 10;
            meter.textContent = `${experience} / 10`;

            return { label: 'Experience', value: meter };
          },
        }),
        unitDetailRows.register('test-promotions', {
          order: 30,
          row: () => ({
            label: 'Promotions',
            value: [
              { sprite: 'promotions/combat', label: 'Combat I' },
              {
                sprite: 'promotions/garrison',
                label: 'Garrison I',
                initial: 'G',
              },
            ],
          }),
        }),
        unitDetailRows.register('test-none', {
          order: 35,
          row: () => ({ label: 'Promotions', value: [] }),
        }),
        unitDetailRows.register('test-broken', {
          order: 40,
          row: () => ({
            label: 'Broken',
            value: [{ label: 'No sprite' }] as unknown as UnitDetail['value'],
          }),
        }),
      ];

    const row = (id: string) =>
      element.querySelector(`.unit-details-row[data-detail="${id}"] dd`);

    try {
      console.error = (...args: unknown[]) => errors.push(args[0]);
      details.update(unit('Unit-6', { _: 'Musketman', improvements: [] }));

      const drawn = row('test-experience')?.textContent;

      const icons = Array.from(
        row('test-promotions')?.querySelectorAll('.unit-detail-icon') ?? []
      );

      experience = 8;
      details.update(unit('Unit-6', { _: 'Musketman', improvements: [] }));

      const redrawn = row('test-experience')?.textContent;

      expect(
        'a node is put in as it is, and icons in a row, each named by its tooltip and in words',
        [
          row('test-experience')?.firstElementChild?.tagName.toLowerCase(),
          drawn,
          redrawn,
          row('test-promotions')?.classList.contains('unit-detail-icons'),
          icons.map((icon) => [
            icon.getAttribute('title'),
            icon.querySelector('.visually-hidden')?.textContent,
            icon.querySelector('.yield-icon') !== null,
          ]),
          row('test-none'),
          row('test-broken'),
          errors.length,
        ],
        [
          'progress',
          '7 / 10',
          '8 / 10',
          true,
          [
            ['Combat I', 'Combat I', true],
            ['Garrison I', 'Garrison I', true],
          ],
          null,
          null,
          1,
        ]
      );
    } finally {
      console.error = error;
      unregister.forEach((undo) => undo());
    }
  }

  // A browser's `JSON.stringify` makes `{}` of any node, as linkedom's doesn't: the signature the cards redraw by says a
  //  node by its markup, so two that differ only in what they hold, or a fragment's pips, differ.
  {
    const asInABrowser = <T extends Node>(node: T): T =>
        Object.defineProperty(node, 'toJSON', { value: () => ({}) }),
      meter = (xp: number) => {
        const element = asInABrowser(document.createElement('span'));

        element.textContent = `${xp} / 10`;

        return element;
      },
      pips = (count: number) => {
        const fragment = asInABrowser(document.createDocumentFragment());

        for (let pip = 0; pip < count; pip++) {
          fragment.append(document.createElement('img'));
        }

        return fragment;
      },
      signature = (value: UnitDetail['value']) =>
        unitDetailsSignature([{ id: 'test', label: 'Experience', value }]);

    expect(
      'a node, or a fragment, that changes changes the signature',
      [
        signature(meter(7)) === signature(meter(8)),
        signature(meter(7)) === signature(meter(7)),
        signature(pips(1)) === signature(pips(2)),
      ],
      [false, true, false]
    );
  }

  // Another player's unit on the square reaches the page as a stand-in, with no `busy` or `improvements` (#1233): the
  //  card still draws.
  {
    tile.units = [
      active,
      { _: 'Catapult', id: 'Unit-9', tile, player: { id: 'Player-9' } } as any,
    ];

    const { element, details } = card();

    let threw: string | null = null;

    try {
      details.update(active);
    } catch (error) {
      threw = String(error);
    }

    expect(
      'the card draws with another player’s unit on the square',
      [
        threw,
        element.querySelector('.unit-header, .ui-unit-card-name') !== null,
      ],
      [null, true]
    );
  }

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL unit-details (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS unit-details (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL unit-details: ${error.stack ?? error}\n`);
  process.exit(1);
});
