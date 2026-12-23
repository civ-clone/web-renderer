// The active unit's card under the new interface (#743): the portrait with a veteran's mark, the name over its state
//  and home city, attack, defence, moves and visibility as pills, the moves as pips eight to a row, the square, the
//  actions grouped under Orders, Terrain and Special, and the other units on the square at full size, one row of them
//  and a "+N" for the rest, which open the stack window. The actions survive the card's redraws.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import { City, Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import UnitCard from '@civ-clone/ui-interface-modern/components/UnitCard';
import UnitCardActions from '@civ-clone/ui-interface-modern/components/UnitCardActions';
import {
  unitDetailRows,
  unitDetailsFor,
} from '@civ-clone/ui-client/lib/unitDetailRows';
import { neighbourOrders } from '@civ-clone/ui-client/lib/unitActions';
import {
  loadedSprites,
  setSprites,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { promotionChain, veteranChain } from './lib/promotions';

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
    process.stderr.write(`FAIL unit-card: stopped after ${checks} checks\n`);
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
    id: 'Tile-1',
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
    } as unknown as Unit),
  action = (_: string): UnitAction =>
    ({
      _,
      __: [],
      id: `${_}-1`,
      from: tile,
      to: tile,
    } as unknown as UnitAction);

const opened: string[] = [],
  activated: string[] = [],
  sent: unknown[] = [],
  acted: string[][] = [],
  card = () => {
    const element = document.createElement('div');

    document.body.append(element);

    const details = new UnitCard(element, {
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
      }),
      actions = new UnitCardActions(
        details.actionArea(),
        (unitId, unitAction) => acted.push([unitId, unitAction]),
        () => {}
      );

    return { element, details, actions };
  },
  text = (element: HTMLElement, selector: string) =>
    element.querySelector(selector)?.textContent ?? null,
  pips = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('.ui-unit-card-pip-fill')).map(
      (fill) => (fill as HTMLElement).style.width
    );

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-unit/en');
  await import('../../translations/civ1-city/en');
  await import('../../translations/civ1-world/en');
  await import('../../translations/civ1-city-improvement/en');

  const active = unit('Unit-1', {
      busy: { _: 'Fortifying' },
      movement: value(3),
      moves: value(4 / 3),
    }),
    other = unit('Unit-2', { _: 'Settlers', improvements: [] });

  tile.units = [active, other];

  {
    const { element, details, actions } = card();

    details.update(active);

    expect(
      'the card is marked as the new one',
      element.classList.contains('ui-unit-card'),
      true
    );
    expect('the name', text(element, '.ui-unit-card-name'), 'Musketman');
    expect(
      'its state under it',
      text(element, '.ui-unit-card-states'),
      'Fortifying, Veteran'
    );
    expect(
      'the portrait, with the veteran mark on it',
      [
        element.querySelectorAll('.ui-unit-card-portrait canvas').length,
        element.querySelectorAll('.ui-unit-card-portrait .ui-unit-card-veteran')
          .length,
      ],
      [1, 1]
    );
    expect(
      'attack, defence, moves and visibility as pills, named in full',
      Array.from(element.querySelectorAll('.ui-unit-card-stat')).map((stat) => [
        stat.getAttribute('title'),
        stat.querySelector('.value')?.textContent,
        stat.querySelectorAll('svg.glyph').length,
      ]),
      [
        ['Attack', '1', 1],
        ['Defense', '3', 1],
        ['Moves', '1.33/3', 1],
        ['Visibility', '1', 1],
      ]
    );
    expect(
      'a pip a move, the moves left lit, a third of a move a third of a pip',
      pips(element),
      ['100%', '33.3%', '0%']
    );
    expect('the home city', text(element, 'button.ui-unit-card-home'), 'Roma');

    (
      element.querySelector('button.ui-unit-card-home') as HTMLButtonElement
    ).click();

    expect('which opens the city', opened, ['Roma']);

    // Naming the unit (#2301): the pencil by its name asks for one, and sends it.
    const renameButton = () =>
        element.querySelector(
          'button.ui-unit-card-rename'
        ) as HTMLButtonElement | null,
      // The box last opened.
      nameWindow = () =>
        Array.from(document.querySelectorAll('.unit-name-window')).pop(),
      nameBox = () =>
        (nameWindow()?.querySelector('input[name="name"]') ??
          null) as HTMLInputElement | null,
      okButton = () =>
        nameWindow()!.querySelector('footer button') as HTMLButtonElement;

    expect(
      'a pencil by the name renames the unit',
      renameButton()?.getAttribute('aria-label'),
      'Rename Musketman'
    );

    sent.length = 0;
    renameButton()!.click();

    expect('which asks for a name, starting empty', nameBox()?.value, '');

    nameBox()!.value = '  Ada  ';
    okButton().click();

    expect('and sends the name given', sent, [
      ['action', { name: 'RenameUnit', id: active.id, unitName: 'Ada' }],
    ]);

    details.update({ ...active, name: 'Ada' } as unknown as Unit);

    expect(
      'a named unit is called by its name',
      element.querySelector('.ui-unit-card-name')?.firstChild?.textContent,
      'Ada'
    );

    sent.length = 0;
    renameButton()!.click();

    expect('the box starts with its name', nameBox()?.value, 'Ada');

    nameBox()!.value = '';
    okButton().click();

    expect('and an empty one takes it away', sent, [
      ['action', { name: 'RenameUnit', id: active.id, unitName: '' }],
    ]);

    sent.length = 0;
    renameButton()!.click();
    nameBox()!.value = 'Ada';
    okButton().click();

    expect('the same name again sends nothing', sent, []);

    details.update(active as unknown as Unit);

    details.update({
      ...active,
      city: { ...rome, name: "Smith's & Sons" },
    } as unknown as Unit);

    expect(
      'a name with & or an apostrophe is shown as it is',
      text(element, 'button.ui-unit-card-home'),
      "Smith's & Sons"
    );

    const marked = () =>
      element.querySelectorAll('.ui-unit-card-portrait .ui-unit-card-veteran')
        .length;

    details.update({
      ...active,
      improvements: [
        { _: 'Fortified', __: ['Fortified', 'UnitImprovement', 'DataObject'] },
        { _: 'Drilled', __: promotionChain('Drilled') },
      ],
    } as unknown as Unit);

    expect(
      "a promotion other than Veteran is marked the same way, read from its class chain, and named while it's the only one",
      [marked(), text(element, '.ui-unit-card-states')],
      [1, 'Fortifying, Fortified, Drilled']
    );

    details.update({
      ...active,
      improvements: [
        { _: 'Veteran', __: veteranChain },
        { _: 'Fortified', __: ['Fortified', 'UnitImprovement', 'DataObject'] },
        { _: 'Drilled', __: promotionChain('Drilled') },
        { _: 'Garrison', __: promotionChain('Garrison') },
      ],
    } as unknown as Unit);

    expect(
      'more than one promotion is said as a count, where the first is',
      [marked(), text(element, '.ui-unit-card-states')],
      [1, 'Fortifying, 3 promotions, Fortified']
    );

    details.update({
      ...active,
      improvements: [{ _: 'Veteran', __: ['Veteran', 'UnitImprovement'] }],
    } as unknown as Unit);

    expect(
      "an improvement named Veteran that isn't a promotion has no mark",
      marked(),
      0
    );

    details.update(active);
    expect(
      'the square: its terrain, features and improvements, and where it is by a pin',
      [
        element.querySelector('.ui-unit-card-where')?.lastChild?.textContent,
        text(element, '.ui-unit-card-coordinates'),
        !!element.querySelector('.ui-unit-card-coordinates .glyph-location'),
      ],
      ['Grassland, Shield, Road', 'Coordinates: 12, 34', true]
    );
    expect(
      'no defence bonus, so none shown',
      element.querySelector('.ui-unit-card-defence-bonus'),
      null
    );

    details.update({
      ...active,
      defenceBonus: {
        multiplier: 3,
        sources: [
          { name: 'Hills', multiplier: 2 },
          { name: 'Fortified', multiplier: 1.5 },
        ],
      },
    } as unknown as Unit);

    const bonus = element.querySelector(
      '.ui-unit-card-defence-bonus'
    ) as HTMLElement;

    expect(
      'the defence bonus the engine sends, after the square',
      [
        text(element, '.ui-unit-card-tile'),
        bonus?.parentElement?.classList.contains('ui-unit-card-tile'),
      ],
      ['Coordinates: 12, 34Grassland, Shield, Road+200% defense', true]
    );

    bonus.dispatchEvent(new Event('focus'));

    const panel = document.getElementById('tooltip')!;

    expect(
      'what gives it, in its tooltip',
      [
        panel.hidden,
        panel.querySelector('h4')?.textContent,
        Array.from(panel.querySelectorAll('dt, dd')).map(
          (cell) => cell.textContent
        ),
      ],
      [false, 'Defense bonus', ['Hills', '×2', 'Fortified', '×1.5']]
    );

    bonus.dispatchEvent(new Event('blur'));

    details.update({
      ...active,
      defenceBonus: {
        multiplier: 3,
        sources: [{ name: 'CityWalls', multiplier: 3 }],
      },
    } as unknown as Unit);

    (
      element.querySelector('.ui-unit-card-defence-bonus') as HTMLElement
    ).dispatchEvent(new Event('focus'));

    expect(
      'City Walls by name, and the card redrawn when only the bonus changed',
      Array.from(panel.querySelectorAll('dt')).map((cell) => cell.textContent),
      ['City Walls']
    );

    (
      element.querySelector('.ui-unit-card-defence-bonus') as HTMLElement
    ).dispatchEvent(new Event('blur'));

    details.update(active);

    const strip = element.querySelector(
      'button.ui-unit-card-others'
    ) as HTMLButtonElement;

    expect(
      'the other units, at the portrait’s size',
      Array.from(strip.querySelectorAll('canvas')).map((canvas) => [
        canvas.width,
        canvas.height,
      ]),
      [
        [
          element.querySelector<HTMLCanvasElement>(
            '.ui-unit-card-portrait canvas'
          )!.width,
          element.querySelector<HTMLCanvasElement>(
            '.ui-unit-card-portrait canvas'
          )!.height,
        ],
      ]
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
      'which open the stack window, with every unit on the square',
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

    // The actions.
    const settlers = unit('Unit-1', {
      _: 'Settlers',
      actions: [
        action('FoundCity'),
        action('BuildRoad'),
        action('Fortify'),
        action('BuildIrrigation'),
        action('Sleep'),
      ],
      actionsForNeighbours: {},
    });

    actions.build(settlers, tile as unknown as Tile);

    const groups = () =>
      Array.from(
        element.querySelectorAll('.ui-unit-card-actions .ui-unit-card-group')
      ).map((group) => [
        group.querySelector('.ui-unit-card-eyebrow')?.textContent,
        Array.from(group.querySelectorAll('button')).map((button) =>
          button.getAttribute('aria-label')
        ),
      ]);

    expect(
      'the actions in the card, grouped, in the order they came in each group',
      groups(),
      [
        ['Orders', ['Fortify', 'Sleep']],
        ['Terrain', ['Build road', 'Build irrigation']],
        ['Special', ['Found a new city']],
      ]
    );
    expect(
      'icon buttons of the button system, with the key as the shortcut',
      Array.from(element.querySelectorAll('.ui-unit-card-action')).map(
        (button) => [
          button.classList.contains('btn-icon'),
          button.getAttribute('aria-keyshortcuts'),
        ]
      ),
      [
        [true, 'f'],
        [true, 's'],
        [true, 'r'],
        [true, 'i'],
        [true, 'b'],
      ]
    );
    expect(
      'the shared tooltip, not a title',
      element.querySelector('.ui-unit-card-action')?.hasAttribute('title'),
      false
    );

    // An action's label (`Action.<name>.label`) names its button, with its values.
    i18next.addResources('en', 'unit', {
      'Action.PricedOrder.label': 'Upgrade ({{action.cost}} gold)',
    });

    actions.build(
      unit('Unit-1', {
        _: 'Warrior',
        actions: [{ ...action('PricedOrder'), cost: 35 } as UnitAction],
        actionsForNeighbours: {},
      }),
      tile as unknown as Tile
    );

    expect(
      'a labelled action’s button says its values',
      element
        .querySelector('.ui-unit-card-action.PricedOrder')
        ?.getAttribute('aria-label'),
      'Upgrade (35 gold)'
    );

    actions.build(settlers, tile as unknown as Tile);

    (
      element.querySelector('.ui-unit-card-action.BuildRoad') as HTMLElement
    ).click();

    expect('a click asks for the action', acted, [['Unit-1', 'BuildRoad']]);

    const area = details.actionArea(),
      header = element.querySelector('.ui-unit-card-header');

    details.update({ ...active } as Unit);

    expect(
      'a render that changes nothing on the card leaves it alone',
      element.querySelector('.ui-unit-card-header') === header,
      true
    );

    // A game's plugins' art loads after the card is first drawn (#1924): drawn again with it, the same unit and all.
    // The same sprites again, as a map of their own: emptied, every check after would draw from nothing (#1929).
    setSprites(loadedSprites());
    details.update({ ...active } as Unit);

    const redrawnHeader = element.querySelector('.ui-unit-card-header');

    expect(
      'new sprites redraw the card for the same unit',
      redrawnHeader !== header && redrawnHeader !== null,
      true
    );

    details.update({ ...active } as Unit);

    expect(
      'and only once',
      element.querySelector('.ui-unit-card-header') === redrawnHeader,
      true
    );

    details.update({ ...active, moves: value(1) } as Unit);

    expect(
      'a move spent redraws the card, but keeps the actions where they were',
      [
        element.querySelector('.ui-unit-card-header') === header,
        pips(element),
        element.contains(area),
        area.querySelectorAll('button').length,
      ],
      [false, ['100%', '0%', '0%'], true, 5]
    );

    actions.build(
      unit('Unit-1', { actions: [action('Sleep'), action('Disband')] }),
      null
    );

    expect('a group with nothing in it is not shown', groups(), [
      ['Orders', ['Sleep', 'Disband']],
    ]);

    // Their pictures are drawn from the sprites too: drawn again once a game's plugins' art loads (#1926).
    const sleep = element.querySelector('.ui-unit-card-action.Sleep');

    actions.build(
      unit('Unit-1', { actions: [action('Sleep'), action('Disband')] }),
      null
    );

    const unchanged = element.querySelector('.ui-unit-card-action.Sleep');

    setSprites(loadedSprites());
    actions.build(
      unit('Unit-1', { actions: [action('Sleep'), action('Disband')] }),
      null
    );

    expect(
      'the actions, left alone as they are, are drawn again with new sprites',
      [
        unchanged === sleep,
        element.querySelector('.ui-unit-card-action.Sleep') !== sleep,
      ],
      [true, true]
    );
    expect(
      'a capital key is typed with Shift',
      element
        .querySelector('.ui-unit-card-action.Disband')
        ?.getAttribute('aria-keyshortcuts'),
      'Shift+D'
    );

    actions.build(null, null);
    details.update(null);

    expect(
      'with no unit, the card holds only the empty actions',
      [element.children.length, area.children.length],
      [1, 0]
    );

    element.remove();
  }

  {
    const { element, details } = card(),
      free = unit('Unit-3', {
        _: 'Warrior',
        city: null,
        improvements: [],
        moves: value(0),
        movement: value(9),
      });

    tile.units = [free];

    details.update(free);

    expect(
      'a free unit with no state: no status line',
      element.querySelector('.ui-unit-card-status'),
      null
    );
    expect(
      'not a veteran: no mark',
      element.querySelector('.ui-unit-card-veteran'),
      null
    );
    expect(
      'a unit alone on its square: no strip',
      element.querySelector('.ui-unit-card-others'),
      null
    );
    expect(
      'nine moves: nine pips, none lit',
      pips(element),
      Array(9).fill('0%')
    );

    element.remove();
  }

  {
    // linkedom has no layout, so the card is as wide as six portraits are, the sidebar's.
    const { element, details } = card(),
      stack = Array.from({ length: 16 }, (_, index) =>
        unit(`Unit-${10 + index}`)
      );

    tile.units = stack;

    details.update(stack[0]);

    const strip = element.querySelector('.ui-unit-card-others')!;

    expect(
      'fifteen others: a row of six, the last a "+N" for the rest',
      [
        strip.querySelectorAll('canvas').length,
        text(strip as HTMLElement, '.ui-unit-card-more'),
        text(strip as HTMLElement, '.visually-hidden'),
      ],
      [5, '+10', '15 other units here (choose a unit)']
    );

    tile.units = stack.slice(0, 7);
    details.update(stack[0]);

    expect(
      'six others fill the row: no "+N"',
      [
        element.querySelectorAll('.ui-unit-card-others canvas').length,
        element.querySelector('.ui-unit-card-more'),
      ],
      [6, null]
    );

    tile.units = stack.slice(0, 8);
    details.update(stack[0]);

    expect(
      'seven others: five, then "+2"',
      [
        element.querySelectorAll('.ui-unit-card-others canvas').length,
        text(element, '.ui-unit-card-more'),
      ],
      [5, '+2']
    );
  }

  {
    // The card's width (#743): a stub ResizeObserver and a frame that runs at once, and a width the test sets.
    const observers: (() => void)[] = [],
      disconnected: number[] = [];

    (globalThis as any).ResizeObserver = class {
      #index: number;

      constructor(callback: () => void) {
        this.#index = observers.push(callback) - 1;
      }

      observe(): void {}

      disconnect(): void {
        disconnected.push(this.#index);
      }
    };
    (globalThis as any).requestAnimationFrame = (callback: () => void) =>
      callback();

    const { element, details } = card(),
      stack = Array.from({ length: 16 }, (_, index) =>
        unit(`Unit-${30 + index}`)
      );
    let width = 0;

    Object.defineProperty(element, 'clientWidth', { get: () => width });

    tile.units = stack;

    // Drawn while hidden: the fallback of six to a row.
    details.update(stack[0]);

    const header = element.querySelector('.ui-unit-card-header'),
      portraits = () =>
        element.querySelectorAll('.ui-unit-card-others canvas').length;

    expect('drawn hidden: six to a row', portraits(), 5);

    // Four portraits of 32px with 2px gaps.
    width = 4 * 32 + 3 * 2;
    observers.forEach((observer) => observer());

    expect(
      'shown narrower: four to a row, only the other units redrawn',
      [
        portraits(),
        text(element, '.ui-unit-card-more'),
        element.querySelector('.ui-unit-card-header') === header,
      ],
      [3, '+12', true]
    );

    const strip = element.querySelector('.ui-unit-card-others');

    observers.forEach((observer) => observer());

    expect(
      'the same width again: nothing redrawn',
      element.querySelector('.ui-unit-card-others') === strip,
      true
    );

    details.dispose();

    expect('disposed, it stops watching', disconnected.length, 1);

    const next = card();

    Object.defineProperty(next.element, 'clientWidth', { get: () => width });
    next.details.update(stack[0]);

    expect(
      'a unit that cannot move has no row of pips',
      (() => {
        next.details.update({
          ...stack[0],
          movement: value(0),
          moves: value(0),
        } as Unit);

        return next.element.querySelector('.ui-unit-card-pips');
      })(),
      null
    );

    delete (globalThis as any).ResizeObserver;
    delete (globalThis as any).requestAnimationFrame;
  }

  {
    // A keyboard player keeps their place when the actions change (linkedom has no focus, so it's tracked by hand).
    const { element, actions } = card();
    let focused: HTMLElement | null = null;

    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => focused,
    });

    const focus = HTMLElement.prototype.focus;

    // As a browser does: focusing fires `focus`, which opens a tooltip.
    HTMLElement.prototype.focus = function (this: HTMLElement) {
      focused = this;
      this.dispatchEvent(new Event('focus'));
    };

    actions.build(
      unit('Unit-1', {
        actions: [action('Fortify'), action('Sleep'), action('BuildRoad')],
      }),
      null
    );

    (
      element.querySelector('.ui-unit-card-action.Sleep') as HTMLElement
    ).focus();

    actions.build(
      unit('Unit-1', { actions: [action('Sleep'), action('Disband')] }),
      null
    );

    expect(
      'the same action keeps the focus after the actions change',
      (document.activeElement as HTMLElement | null)?.dataset.action,
      'Sleep'
    );

    actions.build(unit('Unit-1', { actions: [action('Disband')] }), null);

    expect(
      'or the first, when it has gone',
      (document.activeElement as HTMLElement | null)?.dataset.action,
      'Disband'
    );

    actions.build(
      unit('Unit-2', { actions: [action('Disband'), action('Sleep')] }),
      null
    );

    expect(
      "but not on to another unit's actions",
      element.contains(document.activeElement),
      false
    );

    // The defence bonus: its tooltip closes when the card is redrawn under it, and the focus stays on it.
    const { element: bonusCard, details: bonusDetails } = card(),
      fortified = (moves: number) =>
        unit('Unit-1', {
          moves: value(moves),
          defenceBonus: {
            multiplier: 2,
            sources: [{ name: 'Hills', multiplier: 2 }],
          },
        }),
      panel = () => document.getElementById('tooltip');

    bonusDetails.update(fortified(1));

    const bonusAnchor = bonusCard.querySelector(
      '.ui-unit-card-defence-bonus'
    ) as HTMLElement;

    bonusAnchor.focus();

    expect('the bonus tooltip is open', panel()?.hidden, false);

    bonusDetails.update(fortified(0));

    const newBonus = () =>
      bonusCard.querySelector('.ui-unit-card-defence-bonus') as HTMLElement;

    expect(
      'a redraw moves the focus to the new bonus, its tooltip open over it',
      [
        panel()?.hidden ?? true,
        document.activeElement === newBonus(),
        newBonus().hasAttribute('aria-describedby'),
        bonusAnchor.hasAttribute('aria-describedby'),
      ],
      [false, true, true, false]
    );

    // Closed with Escape, it stays closed through the next redraw.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect('Escape closes it', panel()?.hidden, true);

    bonusDetails.update(fortified(1));

    expect(
      'a redraw after Escape keeps the focus but not the tooltip',
      [panel()?.hidden ?? true, document.activeElement === newBonus()],
      [true, true]
    );

    HTMLElement.prototype.focus = focus;
    delete (document as any).activeElement;
  }

  // A plugin's lines under the square (`unitDetailRows`), in order, redrawn as they change, and one that fails left out.
  {
    const { element, details } = card(),
      errors: unknown[] = [],
      logged = console.error,
      spreads = { left: 2 };

    // Only the failing line's: the unit's sprite, not loaded here, is logged too.
    console.error = (error: unknown) => {
      if ((error as Error)?.message === 'broken') {
        errors.push(error);
      }
    };

    const unregister = [
      unitDetailRows.register('test-spreads', {
        order: 20,
        row: (shown) =>
          shown._ === 'Missionary'
            ? { label: 'Spreads', value: `${spreads.left} of 2` }
            : null,
      }),
      unitDetailRows.register('test-first', {
        order: 10,
        row: () => ({ label: 'First', value: 'one' }),
      }),
      unitDetailRows.register('test-broken', {
        order: 15,
        row: () => {
          throw new Error('broken');
        },
      }),
    ];

    const missionary = unit('Unit-9', { _: 'Missionary', improvements: [] }),
      lines = () =>
        Array.from(
          element.querySelectorAll(
            '.ui-unit-card-details .ui-unit-card-details-row'
          )
        ).map((row) => [
          row.getAttribute('data-detail'),
          row.querySelector('dt')?.textContent,
          row.querySelector('dd')?.textContent,
        ]);

    details.update(missionary);

    expect('a plugin’s lines, in order, one that fails left out', lines(), [
      ['test-first', 'First', 'one'],
      ['test-spreads', 'Spreads', '2 of 2'],
    ]);
    expect('and the failure logged once', errors.length, 1);

    spreads.left = 1;
    details.update({ ...missionary } as Unit);

    expect(
      'a line that changes redraws the card',
      lines().map(([, , figure]) => figure),
      ['one', '1 of 2']
    );

    details.update(unit('Unit-10'));

    expect(
      'a line with nothing to say for a unit is left out',
      lines().map(([id]) => id),
      ['test-first']
    );
    expect('and the failure is still logged once', errors.length, 1);

    unregister.forEach((remove) => remove());
    details.update(unit('Unit-11'));

    expect(
      'with none registered, no list',
      element.querySelector('.ui-unit-card-details'),
      null
    );
    expect('or lines', unitDetailsFor(unit('Unit-12')), []);

    expect(
      'a line must have an order and a row',
      [
        () => unitDetailRows.register('bad-order', { row: () => null } as any),
        () => unitDetailRows.register('bad-row', { order: 1 } as any),
      ].map((register) => {
        try {
          register();

          return 'accepted';
        } catch (error) {
          return 'refused';
        }
      }),
      ['refused', 'refused']
    );

    console.error = logged;
  }

  // A line's figure can be a node of the plugin's own, redrawn as it changes, or a row of icons, each named (#2061); a
  //  node the card can't put in is left out, logged once however often the card is redrawn (#2062).
  {
    let experience = 7;

    const { element, details } = card(),
      errors: unknown[] = [],
      logged = console.error;

    // Only the line that can't be shown: the unit's sprite, not loaded here, is logged too.
    console.error = (...args: unknown[]) => {
      if (String(args[0]).startsWith('test-unshowable')) {
        errors.push(args[0]);
      }
    };

    const unregister = [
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
      unitDetailRows.register('test-unshowable', {
        order: 40,
        row: () => {
          const node = document.createElement('span');

          // A node that passes as one, but that the card can't put in: linkedom sets `parentNode` as it appends, so
          //  this throws there (and the test fails, rather than passing, if it stops doing so).
          node.textContent = 'unshowable';
          Object.defineProperty(node, 'parentNode', {
            get: () => {
              throw new Error('unshowable');
            },
          });

          return { label: 'Unshowable', value: node };
        },
      }),
    ];

    const row = (id: string) =>
        element.querySelector(
          `.ui-unit-card-details-row[data-detail="${id}"] dd`
        ),
      shown = () => {
        const icons = Array.from(
          row('test-promotions')?.querySelectorAll('.unit-detail-icon') ?? []
        );

        return [
          row('test-experience')?.firstElementChild?.tagName.toLowerCase(),
          row('test-experience')?.textContent,
          row('test-promotions')?.classList.contains('unit-detail-icons'),
          icons.map((icon) => [
            icon.getAttribute('title'),
            icon.querySelector('.visually-hidden')?.textContent,
            icon.querySelector('.yield-icon') !== null,
          ]),
          row('test-unshowable'),
        ];
      },
      musketman = unit('Unit-13', { improvements: [] });

    try {
      details.update(musketman);

      const drawn = shown();

      experience = 8;
      details.update({ ...musketman } as Unit);

      const redrawn = shown();

      experience = 9;
      details.update({ ...musketman } as Unit);

      expect(
        'a node is put in as it is and redrawn as it changes, icons in a row each named by its tooltip and in words',
        [drawn, redrawn, shown()[1]],
        [
          [
            'progress',
            '7 / 10',
            true,
            [
              ['Combat I', 'Combat I', true],
              ['Garrison I', 'Garrison I', true],
            ],
            null,
          ],
          [
            'progress',
            '8 / 10',
            true,
            [
              ['Combat I', 'Combat I', true],
              ['Garrison I', 'Garrison I', true],
            ],
            null,
          ],
          '9 / 10',
        ]
      );
      expect(
        'a node the card can’t put in is left out, logged once over three redraws',
        errors.length,
        1
      );
    } finally {
      console.error = logged;
      unregister.forEach((remove) => remove());
    }
  }

  // A plugin's order for a square beside the unit (`neighbourOrders`): a button among the unit's own, once however many
  //  squares it's offered for, which asks for it by name.
  {
    const { element, actions } = card(),
      cityTile = { ...tile, id: 'Tile-2', x: 13, city: rome },
      otherTile = { ...tile, id: 'Tile-3', x: 11, city: rome },
      aimed = (to: object): UnitAction =>
        ({ ...action('SpreadReligion'), to } as unknown as UnitAction),
      missionary = unit('Unit-1', {
        _: 'Missionary',
        actions: [action('Sleep')],
        actionsForNeighbours: {
          e: [aimed(cityTile)],
          w: [aimed(otherTile)],
          n: [{ ...action('Move'), to: tile }],
        },
      }),
      buttons = () =>
        Array.from(element.querySelectorAll('.ui-unit-card-action')).map(
          (button) => button.getAttribute('data-action')
        );

    actions.build(missionary, tile as unknown as Tile);

    expect(
      'unregistered, an order for a square beside the unit has no button',
      buttons(),
      ['Sleep']
    );

    const unregister = neighbourOrders.register('SpreadReligion', true);

    actions.build({ ...missionary } as Unit, tile as unknown as Tile);

    expect('registered, it has one, once, after the unit’s own', buttons(), [
      'Sleep',
      'SpreadReligion',
    ]);

    acted.length = 0;
    (
      element.querySelector(
        '.ui-unit-card-action.SpreadReligion'
      ) as HTMLElement
    ).click();

    expect('a click asks for it by name', acted, [
      ['Unit-1', 'SpreadReligion'],
    ]);

    actions.build(
      {
        ...missionary,
        actions: [action('Sleep'), action('SpreadReligion')],
      } as Unit,
      tile as unknown as Tile
    );

    expect(
      'one the unit has for its own square isn’t listed twice',
      buttons(),
      ['Sleep', 'SpreadReligion']
    );

    expect(
      'an order must be registered as true',
      (() => {
        try {
          neighbourOrders.register('Other', {} as any);

          return 'accepted';
        } catch (error) {
          return 'refused';
        }
      })(),
      'refused'
    );

    unregister();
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
      `FAIL unit-card (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS unit-card (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL unit-card: ${error.stack ?? error}\n`);
  process.exit(1);
});
