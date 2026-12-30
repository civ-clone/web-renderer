// The city screen under the new interface (#746), with the real `City` window built under linkedom: `openCity` opens
//  the interface's own; the strip across the top with the size, the garrison and the citizens, the specialists
//  changing on a click (#107); the yields with their names (#719); each improvement with its upkeep and the total, Sell
//  asking first (#684) about that row's improvement; the city's Wonders, sent among them, in a section of their own;
//  the production card, "Nothing in production" with Choose, Buy with its price asking first and pressed by B; the
//  units in the city as buttons that make one active (#482); Previous, Rename and Next in the window's footer, still
//  there after a step (#676, #678); Enter on a focused button not closing it (#484); and a rival's city, read-only,
//  with nothing to press (#58). The city's map on a staggered isometric world (#97): its squares placed with their
//  real neighbours across both seams, buttons clipped to diamonds, and arrow keys that reach every square. The
//  behaviour itself is `CityScreenModel`'s, checked in `cityScreenModel`, and the window's in `cityWindow`.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import {
  chooseMapTileset,
  installTilesets,
  mapTileset,
  nativeTileSize,
} from '@civ-clone/ui-assets/lib/tilesets';
import { document } from './lib/dom';
import plainJson from './lib/plainJson';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';

import City from '@civ-clone/ui-city/components/City';
import citySections, {
  CitySection,
} from '@civ-clone/ui-city/components/lib/citySections';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import yieldKinds from '@civ-clone/ui-assets/lib/yieldKinds';
import { s } from '@dom111/element';
import classicCityLayout from '@civ-clone/ui-interface-classic/components/classicCityLayout';
import modernCityLayout from '@civ-clone/ui-interface-modern/components/CityLayout';
import { City as CityData, GameData } from '@civ-clone/ui-protocol/types';
import MapPortal, { CitySquare } from '@civ-clone/ui-map/MapPortal';
import Portal from '@civ-clone/ui-map/components/Portal';
import { civilopedia } from '@civ-clone/ui-client/lib/reports';
import {
  hideTooltip,
  tooltipOpenOver,
} from '@civ-clone/ui-component-tooltip/Tooltip';
import Transport from '@civ-clone/ui-client/Transport';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import openCity from './lib/openCity';
import { turnsLeft } from '@civ-clone/ui-client/lib/cityTurns';
import { turnsText } from '@civ-clone/ui-city/components/lib/cityYields';
import { PlayerTile } from '@civ-clone/ui-protocol/types';
import { Projection } from '@civ-clone/ui-map/lib/projection';
import World from '@civ-clone/ui-client/lib/World';
import cityMapLayout from '@civ-clone/ui-map/lib/cityMapLayout';
import isoJson from './fixtures/iso-tileset.json';
import projectionFor from '@civ-clone/ui-map/lib/projectionFor';
import { readDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import {
  cityMapZones,
  renderMapSquares,
} from '@civ-clone/ui-city/components/lib/cityTileButtons';
import { renderMap } from '@civ-clone/ui-city/components/lib/cityMapDrawing';
import {
  cityMapExtents,
  cityMapUnusable,
  cityTileActions,
} from '@civ-clone/ui-client/lib/cityMapTiles';
import TileMarks from '@civ-clone/ui-map/components/Map/TileMarks';
import { pluginArt } from '@civ-clone/ui-assets/lib/pluginArt';
import { tileMarks } from '@civ-clone/ui-client/lib/tileMarks';
import { toggleTileIcons } from '@civ-clone/ui-client/lib/tileIcons';
import Yields from '@civ-clone/ui-map/components/Map/Yields';
import CityMapShade from '@civ-clone/ui-map/components/Map/CityMapShade';
import yieldMark, { withoutYieldMarks } from '@civ-clone/ui-protocol/yieldMark';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL cityLayout: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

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

// Nor a `MouseEvent`, which B presses Buy with.
(globalThis as any).MouseEvent ??= Event;

(globalThis as any).localStorage = {
  getItem: () => null,
  setItem: () => {},
};

// No assets: the citizens, icons and units are drawn without their images.
assetStore.firstImported = () => new Promise(() => {});
assetStore.get = () => new Promise(() => {});
assetStore.shownAtURL = () => new Promise(() => {});
assetStore.spriteURL = () => new Promise(() => {});

const babylonian = {
    _: 'Babylonian',
    attributes: [{ name: 'colors', value: ['#ffffff', '#000000'] }],
  },
  player = {
    id: 'Player-1',
    civilization: babylonian,
    world: { width: 10, height: 10, tiles: [] },
    treasuries: [{ id: 'Treasury-1', yield: { _: 'Gold' }, value: 300 }],
    government: { _: 'Monarchy' },
    cities: [] as CityData[],
  },
  rival = { ...player, id: 'Player-2' },
  unit = (id: string, owner: typeof player, active = false) => ({
    _: 'Warrior',
    id,
    active,
    player: owner,
    city: null,
    busy: active ? null : { _: 'Fortified' },
    improvements: [],
    attack: { value: 1 },
    defence: { value: 1 },
    movement: { value: 1 },
    moves: { value: 1 },
    visibility: { value: 1 },
    tile: { x: 3, y: 4 },
  }),
  // A size-4 city with two entertainers, a Barracks it pays 1 gold a turn for and could sell, and a Palace.
  cityData = (id: string, name: string, extra: object = {}): CityData => {
    const city: any = {
      _: 'City',
      id,
      name,
      originalPlayer: player,
      player,
      tile: { x: 2, y: 2, units: [] },
      tiles: [],
      tilesWorked: [],
      units: [],
      improvements: [
        {
          _: 'Barracks',
          __: ['Barracks', 'CityImprovement', 'Buildable'],
          id: `${id}-Barracks`,
          saleValue: [{ resource: { _: 'Gold' }, value: 40 }],
        },
        {
          _: 'Palace',
          __: ['Palace', 'CityImprovement', 'Buildable'],
          id: `${id}-Palace`,
          saleValue: [],
        },
      ],
      yields: [
        {
          _: 'CityImprovementMaintenanceGold',
          __: ['CityImprovementMaintenanceGold', 'Gold', 'Yield'],
          value: -1,
          cityImprovement: { id: `${id}-Barracks` },
        },
      ],
      specialists: [
        { _: 'Entertainer', id: `${id}-S-1` },
        { _: 'Entertainer', id: `${id}-S-2` },
      ],
      build: {
        id: `${id}-Build`,
        building: null,
        auto: false,
        progress: { value: 0 },
        cost: { value: 0 },
        spendCost: [],
      },
      growth: {
        id: `${id}-Growth`,
        progress: { value: 0 },
        cost: { value: 20 },
        size: 4,
      },
      tradeRoutes: [],
      ...extra,
    };

    city.build = { ...city.build, city };

    return city as CityData;
  };

const emitted: [string, unknown][] = [],
  centred: [number, number][] = [],
  portal = {
    emit: (event: string, value: unknown) => emitted.push([event, value]),
    setCenter: (x: number, y: number) => centred.push([x, y]),
    zoom: () => 1,
    tileSize: () => ({ width: 16, height: 16 }),
  } as unknown as Portal;

let sent: { name: string; id: string }[] = [];

const transport = {
  send: (_: string, action: { name: string; id: string }) => sent.push(action),
  request: () => new Promise(() => {}),
} as unknown as Transport;

const key = (element: Element, key: string, target: Element = element) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
    ),
  click = (element: Element | null) =>
    element!.dispatchEvent(new Event('click', { bubbles: true })),
  text = (element: Element | null) =>
    element?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
  texts = (elements: NodeListOf<Element> | Element[]) =>
    Array.from(elements).map((element) => text(element)),
  // The headed sections in a column after the production card, each with its rows' names, or what it says instead.
  sections = (column: Element) =>
    Array.from(column.querySelectorAll(':scope > .ui-city-section')).map(
      (section) => [
        text(section.querySelector('h3')),
        texts(
          section.querySelectorAll('.ui-city-improvement .name, .ui-city-empty')
        ),
      ]
    ),
  confirmations = () => document.querySelectorAll('.confirmationWindow'),
  clearConfirmations = () =>
    confirmations().forEach((window) => window.remove()),
  settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-unit/en');
  await import('../../translations/civ1-wonder/en');

  // The layout follows the interface.
  applyInterface('classic', null);

  const classic = openCity(cityData('City-0', 'Kish'), portal, transport);

  expect(
    'the classic interface opens the classic screen',
    [
      classic.hasClass('city-screen-window'),
      classic.element().querySelectorAll('.city-screen').length,
    ],
    [true, 1]
  );

  // Its improvements' names open their Civilopedia entries too (#1232).
  {
    const openedClassic: string[] = [],
      openNamed = civilopedia.openNamed;

    civilopedia.openNamed = (_, name) => {
      openedClassic.push(name);

      return Promise.resolve({ on: () => {} } as any);
    };

    classic
      .element()
      .querySelectorAll<HTMLElement>('.improvement button.entry-link')
      .forEach((link) => link.click());

    civilopedia.openNamed = openNamed;

    expect(
      'the classic screen’s improvements’ names open their entries',
      openedClassic,
      ['Barracks', 'Palace']
    );
  }

  classic.close();

  // Classic's units (#2007), its Civilopedia links' names and where the keyboard goes (#1957). linkedom has no focus,
  //  so it's tracked by hand here, as it is for the queue below.
  {
    let focusedHere: Element | null = null;

    const activeElement = Object.getOwnPropertyDescriptor(
        document,
        'activeElement'
      ),
      focus = HTMLElement.prototype.focus;

    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => focusedHere,
    });
    HTMLElement.prototype.focus = function (this: HTMLElement) {
      focusedHere = this;
    };

    // A unit at home is in both lists; a rival's in the city is only looked at.
    const home = unit('Unit-H', player),
      visitor = unit('Unit-V', rival),
      unitsCity = () =>
        cityData('City-U', 'Ur', {
          tile: { x: 2, y: 2, units: [home, visitor] },
          units: [home],
        }),
      units = openCity(unitsCity(), portal, transport),
      q = (selector: string) =>
        units.element().querySelector<HTMLElement>(selector),
      qa = (selector: string) =>
        Array.from(units.element().querySelectorAll<HTMLElement>(selector)),
      redraw = () => {
        dataChanges.collect(['City-U']);
        dataChanges.notify({
          player: { cities: [unitsCity()] },
        } as unknown as GameData);
      };

    expect(
      'classic’s garrison: the city’s own unit is a button, a rival’s a picture, each named (#2007)',
      qa('.garrisoned-units .units > *').map((element) => [
        element.tagName.toLowerCase(),
        element.getAttribute('role'),
        element.getAttribute('aria-label') !== null,
      ]),
      [
        ['button', null, true],
        ['canvas', 'img', true],
      ]
    );

    expect(
      'each Civilopedia link’s title names what it opens (#1957)',
      [
        qa('.improvement button.entry-link').map((link) =>
          link.getAttribute('title')
        ),
        q('.yield-row[data-yield="Food"] .yield-link')?.getAttribute('title'),
      ],
      [
        [
          'Open the Civilopedia entry for Barracks',
          'Open the Civilopedia entry for Palace',
        ],
        'Open the Civilopedia entry for Food',
      ]
    );

    // The tooltip of a unit in both lists stays on the copy it was open over when the screen's drawn again (#2007).
    q('.supported-units .units > button')!.dispatchEvent(new Event('focus'));
    redraw();
    // The new anchor takes the tooltip over on a timer, once it's in place.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      'drawn again, a supported unit’s tooltip stays on the supported copy, not the garrison’s (#2007)',
      [
        tooltipOpenOver(q('.supported-units .units > button')!),
        tooltipOpenOver(q('.garrisoned-units .units > button')!),
      ],
      [true, false]
    );

    hideTooltip();

    const openNamed = civilopedia.openNamed;

    // A name with no entry, found out on a click, is plain text from then on, and the keyboard stays where it was.
    civilopedia.openNamed = () => Promise.resolve(null);

    const barracks = qa('.improvement button.entry-link')[0]!,
      food = q('.yield-row[data-yield="Food"] .yield-link')!;

    focusedHere = barracks;
    click(barracks);
    click(food);
    await settle();

    const unlinkedFood = q('.yield-row[data-yield="Food"] .yield-link')!;

    expect(
      'a name with no entry: plain text, the keyboard on it rather than lost, and a yield keeps its name (#1957, #2007)',
      [
        barracks.isConnected,
        (focusedHere as Element | null)?.tagName.toLowerCase(),
        (focusedHere as Element | null)?.textContent,
        unlinkedFood.tagName.toLowerCase(),
        unlinkedFood.getAttribute('aria-label'),
        unlinkedFood.getAttribute('role'),
      ],
      [false, 'span', 'Barracks', 'span', 'Food', 'img']
    );

    // Pressing a garrisoned unit's button starts its list on that unit (#2012).
    {
      const stacked = openCity(
        cityData('City-V', 'Lagash', {
          tile: {
            x: 2,
            y: 2,
            units: [home, unit('Unit-S', player), visitor],
          },
        }),
        portal,
        transport
      );

      focusedHere = null;
      click(
        stacked
          .element()
          .querySelectorAll<HTMLElement>('.garrisoned-units button')[1]!
      );

      const rows = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.unit-selection-window .unit-row'
        )
      );

      expect(
        'the list a garrisoned unit’s button opens starts on that unit (#2012)',
        [rows.length, rows.indexOf(focusedHere as unknown as HTMLElement)],
        [2, 1]
      );

      rows[1]!.click();
      stacked.close();
      await settle();
    }

    // The screen drawn again while an entry's open: closing it goes back to the link drawn in its place (#1957).
    let closed: (() => void) | null = null;

    civilopedia.openNamed = () =>
      Promise.resolve({
        on: (_: string, handler: () => void) => (closed = handler),
      } as any);

    redraw();
    await settle();

    const palace = qa('.improvement button.entry-link')[1]!;

    click(palace);
    await settle();
    redraw();
    await settle();
    focusedHere = null;
    closed!();
    await settle();

    expect(
      'drawn again while its entry was open, closing the entry goes back to the new link for the same thing (#1957)',
      [
        palace.isConnected,
        focusedHere === qa('.improvement button.entry-link')[1],
        (focusedHere as Element | null)?.textContent,
      ],
      [false, true, 'Palace']
    );

    civilopedia.openNamed = openNamed;

    // A supported unit in classic is a button that closes the screen and brings it into view (#2007).
    centred.length = 0;
    click(q('.supported-units .units > button'));
    await settle();

    expect(
      'classic’s supported unit: a press closes the screen and brings the unit into view (#2007)',
      [units.element().isConnected, centred],
      [false, [[3, 4]]]
    );

    units.close();
    HTMLElement.prototype.focus = focus;

    if (activeElement === undefined) {
      delete (document as any).activeElement;
    } else {
      Object.defineProperty(document, 'activeElement', activeElement);
    }
  }

  // A city under rules that work happiness out in stages (Civ2's): the stages are the Happiness report's, as Civ1's
  //  happiness is, so neither screen shows them (#1166).
  const staged = (id: string): CityData =>
      cityData(id, 'Persepolis', {
        citizens: {
          moods: ['happy', 'content'],
          causes: [],
          stages: [{ name: 'base', happy: 1, unhappy: 0, angry: 0 }],
        },
      }),
    stagesShown = (screen: { element(): HTMLElement }): number =>
      screen.element().querySelectorAll('.happiness-stages').length,
    classicStaged = openCity(staged('City-S1'), portal, transport),
    classicStagesShown = stagesShown(classicStaged);

  classicStaged.close();
  applyInterface('modern', null);

  const modernStaged = openCity(staged('City-S2'), portal, transport),
    modernStagesShown = stagesShown(modernStaged);

  modernStaged.close();

  expect(
    "neither screen shows a city's stages of happiness",
    [classicStagesShown, modernStagesShown],
    [0, 0]
  );

  const owner = { ...player, cities: [] as CityData[] },
    [first, second] = [
      cityData('City-A', 'Babylon', {
        player: owner,
        improvements: [
          {
            _: 'Colossus',
            __: ['Colossus', 'Wonder', 'CityImprovement', 'Buildable'],
            id: 'City-A-Colossus',
            saleValue: [],
          },
          ...cityData('City-A', 'Babylon').improvements,
        ],
        tile: {
          x: 2,
          y: 2,
          // Another player's unit reaches the page as a stand-in, with no `busy` or `improvements` (#1234).
          units: [
            unit('Unit-1', owner as any),
            { _: 'Catapult', id: 'Unit-2', player: rival } as any,
          ],
        },
      }),
      cityData('City-B', 'Ur', { player: owner }),
    ];

  owner.cities.push(first, second);

  const screen = openCity(first, portal, transport),
    element = screen.element(),
    q = (selector: string) => element.querySelector(selector),
    qa = (selector: string) => element.querySelectorAll(selector);

  await settle();

  expect(
    'the new interface opens the new screen, a window with the City eyebrow',
    [
      screen.hasClass('ui-city-window'),
      qa('.ui-city').length,
      text(q('.ui-window-eyebrow')),
      text(q(':scope > header h3')),
    ],
    [true, 1, 'City', 'Babylon']
  );

  // The strip across the top.
  expect(
    'the size, and the units of its own in the city',
    [text(q('.ui-city-size')), text(q('.ui-city-garrison'))],
    ['Size 41 unit in the city', '1 unit in the city']
  );

  sent = [];
  click(qa('.ui-city-header .specialist.clickable')[0]);

  expect('a specialist in the strip changes on a click', sent, [
    { name: 'ChangeSpecialist', id: 'City-A-S-1' },
  ]);

  // The yields, each named.
  expect(
    'the yields, each with its name',
    texts(qa('.yields-detail .yield-row .name')),
    ['Food', 'Production', 'Trade', 'Luxuries', 'Gold', 'Research']
  );

  // The improvements, then the Wonders, which the engine sends among them.
  const rows = qa('.ui-city-improvement');

  expect(
    'each improvement, its upkeep, and Sell only where it can be sold; then the Wonders, with neither',
    Array.from(rows).map((row) => [
      text(row.querySelector('.name')),
      row.querySelector('.ui-city-gold')?.getAttribute('title') ?? null,
      row.querySelectorAll('button.sell').length,
    ]),
    [
      ['Barracks', 'Upkeep: 1 gold a turn', 1],
      ['Palace', null, 0],
      ['Colossus', null, 0],
    ]
  );
  expect(
    'the Wonders in a section of their own, below the improvements',
    sections(q('.ui-city-right')!),
    [
      ['Improvements', ['Barracks', 'Palace']],
      ['Wonders', ['Colossus']],
    ]
  );
  expect(
    'and the upkeep they come to',
    q('.ui-city-upkeep-total .ui-city-gold')?.getAttribute('title'),
    'Upkeep: 1 gold a turn'
  );

  click(rows[0].querySelector('button.sell'));

  // The rows are in their own order, not the engine's: Sell is still for its row's improvement.
  expect(
    'Sell asks first, about that row’s improvement',
    [
      confirmations().length,
      text(confirmations()[0])?.includes('Barracks') ?? false,
    ],
    [1, true]
  );

  clearConfirmations();

  // Each name opens its Civilopedia entry (#1232), found by its class name among the improvements and Wonders, from a
  //  button of its own (one Tab reaches, as a button is); Sell doesn't.
  const openedEntries: [string, string[]][] = [],
    openNamed = civilopedia.openNamed;

  civilopedia.openNamed = (_, name, kinds) => {
    openedEntries.push([name, [...kinds]]);

    return Promise.resolve({ on: () => {} } as any);
  };

  click(rows[0].querySelector('.name'));
  click(rows[2].querySelector('.name'));
  click(rows[0].querySelector('button.sell'));
  clearConfirmations();

  civilopedia.openNamed = openNamed;

  expect(
    'each improvement’s and Wonder’s name opens its Civilopedia entry, from a button; Sell doesn’t',
    [
      Array.from(rows).map((row) => row.querySelector('.name')?.tagName),
      openedEntries,
    ],
    [
      ['BUTTON', 'BUTTON', 'BUTTON'],
      [
        ['Barracks', ['improvement', 'wonder']],
        ['Colossus', ['improvement', 'wonder']],
      ],
    ]
  );

  // The production card, with nothing chosen.
  expect(
    'nothing chosen: said, with Choose as the card’s main button',
    [
      text(q('.ui-city-production h3')),
      texts(qa('.ui-city-production-actions button.btn-primary')),
    ],
    ['Nothing in production', ['Choose']]
  );

  // Enter on a focused button presses it rather than closing the screen (#484).
  key(element, 'Enter', q('.ui-city-production-actions button')!);

  expect(
    'Enter on a focused button leaves the screen open',
    element.isConnected,
    true
  );

  // The units in the city: one of its own is a button, named, that makes it the active unit; a rival's isn't.
  const portraits = qa('.ui-city-units-strip .ui-city-unit');

  expect(
    'the units are under the yields, in the left column (#1224)',
    [
      q('.ui-city-left > .ui-city-units-strip') !== null,
      q('.ui-city > .ui-city-units-strip'),
    ],
    [true, null]
  );

  expect(
    'the units in the city, named, the player’s own a button, another player’s by its name alone (#1234)',
    Array.from(portraits).map((portrait) => [
      portrait.tagName.toLowerCase(),
      portrait.getAttribute('aria-label'),
    ]),
    [
      ['button', 'Warrior (Fortified)'],
      ['span', 'Catapult'],
    ]
  );

  sent = [];
  emitted.length = 0;
  click(portraits[0]);
  // A list of one chooses itself once it's built.
  await settle();

  expect(
    'pressing one wakes it, then makes it the active unit',
    [sent, emitted.map(([event, value]) => [event, (value as any).id])],
    [[{ name: 'InactiveUnit', id: 'Unit-1' }], [['activate-unit', 'Unit-1']]]
  );

  // The other cities, in the window's footer.
  const footerButtons = () =>
    texts(element.querySelectorAll(':scope > .ui-window-footer button'));

  expect(
    'Previous, Rename, Next, Show on map and Exit are the window’s footer',
    footerButtons(),
    ['Previous city', 'Rename', 'Next city', 'Show on map', 'Exit']
  );

  expect(
    'Previous and Next show the arrow keys that do the same (#814)',
    ['previous', 'next'].map((name) => {
      const found = element.querySelector<HTMLElement>(
        `:scope > .ui-window-footer button.${name}`
      );

      return [found?.dataset.hotkey, found?.getAttribute('aria-keyshortcuts')];
    }),
    [
      ['←', 'ArrowLeft'],
      ['→', 'ArrowRight'],
    ]
  );

  click(element.querySelector(':scope > .ui-window-footer button.next'));
  await settle();

  expect(
    'Next shows the next city, and the footer still has its buttons',
    [text(q(':scope > header h3')), footerButtons()],
    ['Ur', ['Previous city', 'Rename', 'Next city', 'Show on map', 'Exit']]
  );

  click(element.querySelector(':scope > .ui-window-footer button.exit'));

  expect('Exit closes the screen (#2003)', element.isConnected, false);

  screen.close();

  // Building something, with a price to buy it.
  const building = cityData('City-C', 'Nineveh', {
    build: {
      id: 'City-C-Build',
      building: {
        item: { _: 'Library', __: ['Library', 'CityImprovement'] },
      },
      auto: false,
      progress: { value: 20 },
      cost: { value: 60 },
      spendCost: [{ resource: { _: 'Gold' }, value: 120 }],
    },
  });

  const buying = openCity(building, portal, transport);

  expect(
    'the item, and Buy with its price',
    [
      text(buying.element().querySelector('.ui-city-production h3')),
      text(buying.element().querySelector('button.buy')),
    ],
    ['Library', 'Buy for 120 Gold']
  );

  expect(
    'what it builds opens its Civilopedia entry, and each yield its own (#2003)',
    [
      text(
        buying.element().querySelector('.ui-city-production h3 .entry-link')
      ),
      buying.element().querySelectorAll('.yield-row .yield-link').length > 0,
      buying.element().querySelectorAll('.yield-row').length ===
        buying.element().querySelectorAll('.yield-row .yield-link').length,
    ],
    ['Library', true, true]
  );

  click(buying.element().querySelector('button.buy'));

  expect('Buy asks first', confirmations().length, 1);

  clearConfirmations();
  key(buying.element(), 'b');

  expect('and so does B', confirmations().length, 1);

  clearConfirmations();

  // The production lock (#1815) is offered only for a unit, the only kind of item a city builds again: none for this
  //  Library.
  const libraryLock = buying
    .element()
    .querySelector('.ui-city-production-actions button.lock');

  buying.close();

  // Building a unit, the lock sits among the production buttons, and a press sends it; once locked, it's pressed, and
  //  the marker shows. Still locked on a Library, as a lock the engine has yet to drop can be, it can be taken off.
  const unitBuild = (item: string, classes: string[], locked: boolean) =>
      cityData('City-E', 'Babylon', {
        build: {
          id: 'City-E-Build',
          building: { item: { _: item, __: [item, ...classes] } },
          auto: false,
          locked,
          progress: { value: 0 },
          cost: { value: 10 },
          spendCost: [],
        },
      }),
    lockOf = (screen: { element(): HTMLElement }) =>
      screen
        .element()
        .querySelector<HTMLButtonElement>(
          '.ui-city-production-actions button.lock'
        );

  const warriors = openCity(
    unitBuild('Warrior', ['Unit'], false),
    portal,
    transport
  );

  sent = [];
  click(lockOf(warriors));

  const warriorsLock = [
    lockOf(warriors)?.getAttribute('aria-pressed'),
    warriors.element().querySelector('.lock-marker') !== null,
    sent,
  ];

  warriors.close();

  const lockedWarriors = openCity(
      unitBuild('Warrior', ['Unit'], true),
      portal,
      transport
    ),
    lockedState = [
      lockOf(lockedWarriors)?.getAttribute('aria-pressed'),
      lockedWarriors.element().querySelector('.lock-marker') !== null,
    ];

  lockedWarriors.close();

  const lockedLibrary = openCity(
      unitBuild('Library', ['CityImprovement'], true),
      portal,
      transport
    ),
    lockedLibraryLock = lockOf(lockedLibrary) !== null;

  lockedLibrary.close();

  expect(
    'the lock: none for a Library; for Warriors unpressed, unmarked, and a press sends it; locked, pressed and marked; still locked on a Library, offered',
    [libraryLock, warriorsLock, lockedState, lockedLibraryLock],
    [
      null,
      [
        'false',
        false,
        [{ name: 'ChangeProduction', id: 'City-E-Build', lock: true }],
      ],
      ['true', true],
      true,
    ]
  );

  // A rival's city, as a Diplomat investigates it: nothing to press.
  const investigated = openCity(
      cityData('City-D', 'Susa', {
        tile: { x: 2, y: 2, units: [unit('Unit-3', player)] },
      }),
      portal,
      transport,
      { readOnly: true }
    ),
    shown = investigated.element();

  await settle();

  expect(
    'a rival’s city: no specialists, Sell, production buttons, unit buttons, or cities to step to, but Show on map (#2272)',
    [
      shown.querySelectorAll('.specialist.clickable').length,
      shown.querySelectorAll('button.sell').length,
      shown.querySelectorAll('.ui-city-production-actions').length,
      shown.querySelectorAll('button.ui-city-unit').length,
      texts(shown.querySelectorAll(':scope > .ui-window-footer button')),
    ],
    [0, 0, 0, 0, ['Show on map', 'Exit']]
  );

  investigated.close();

  // A supported unit's upkeep sits in its own box, with the unit (#1222): a row of its own beside the unit, one a unit.
  const supported = unit('Unit-4', player),
    supporting = openCity(
      cityData('City-S', 'Lagash', {
        units: [supported, unit('Unit-5', player)],
        yields: [
          {
            _: 'UnitSupportProduction',
            __: ['UnitSupportProduction', 'Yield'],
            value: -1,
            unit: supported,
          },
        ],
      }),
      portal,
      transport
    );

  await settle();

  expect(
    'each supported unit holds its unit and its own upkeep, and only its own',
    [...supporting.element().querySelectorAll('.supported-unit')].map(
      (element) => [
        [...element.children].map((child) => child.tagName.toLowerCase()),
        element.querySelectorAll(':scope > .upkeep > .yield-icon').length,
      ]
    ),
    [
      [['canvas', 'span'], 1],
      [['canvas', 'span'], 0],
    ]
  );

  // Its tooltip is the top of its card (#2003), and a press closes the screen and makes it the active unit on the map.
  const supportedButton = supporting
    .element()
    .querySelector<HTMLElement>(
      '.ui-city-units-strip section:last-child .ui-city-unit'
    )!;

  supportedButton.dispatchEvent(new Event('focus'));

  expect(
    'a supported unit is a button, and its tooltip is the top of its card (#2003)',
    [
      supportedButton.tagName.toLowerCase(),
      document.querySelector('#tooltip .ui-unit-summary .ui-unit-card-name')
        ?.textContent ?? null,
      document.querySelectorAll(
        '#tooltip .ui-unit-card-stats .ui-unit-card-stat'
      ).length,
    ],
    ['button', 'Warrior', 4]
  );

  sent = [];
  emitted.length = 0;
  centred.length = 0;
  click(supportedButton);
  // A list of one chooses itself once it's built.
  await settle();

  expect(
    'pressing a supported unit closes the screen, wakes it and makes it the active unit, as a click on the map does (#2003)',
    [
      supporting.element().isConnected,
      sent,
      emitted.map(([event, value]) => [event, (value as any).id]),
    ],
    [
      false,
      [{ name: 'InactiveUnit', id: 'Unit-4' }],
      [['activate-unit', 'Unit-4']],
    ]
  );

  expect('and brings it into view', centred, [[3, 4]]);

  // One with no moves left this turn is only looked at: brought into view, neither woken nor made active.
  const spent = { ...unit('Unit-6', player), moves: { value: 0 } },
    spentCity = openCity(
      cityData('City-T', 'Larsa', { units: [spent] }),
      portal,
      transport
    );

  await settle();

  sent = [];
  emitted.length = 0;
  centred.length = 0;
  click(
    spentCity
      .element()
      .querySelector('.ui-city-units-strip section:last-child .ui-city-unit')
  );
  await settle();

  expect(
    'a supported unit with no moves left is brought into view, but not woken or made active (#2003)',
    [spentCity.element().isConnected, sent, emitted, centred],
    [false, [], [], [[3, 4]]]
  );

  supporting.close();

  // A city with Wonders and no improvements lists them, saying it has no improvements; one with neither says only that.
  const listed = (wonders: string[]) => {
    const window = openCity(
        cityData(`City-W${wonders.length}`, 'Eridu', {
          improvements: wonders.map((wonder) => ({
            _: wonder,
            __: [wonder, 'Wonder', 'CityImprovement', 'Buildable'],
            id: `Eridu-${wonder}`,
            saleValue: [],
          })),
          yields: [],
        }),
        portal,
        transport
      ),
      section = window.element().querySelector('.ui-city-right');

    window.close();

    return sections(section!);
  };

  expect('Wonders alone are listed', listed(['Pyramids', 'GreatLibrary']), [
    ['Improvements', ['No improvements yet']],
    ['Wonders', ['Pyramids', 'Great Library']],
  ]);
  expect('and with neither, the city says so', listed([]), [
    ['Improvements', ['No improvements yet']],
  ]);

  // Under rules that charge upkeep for a Wonder, each section's total is its own rows'.
  const charged = openCity(
      cityData('City-U', 'Uruk', {
        improvements: [
          {
            _: 'Colossus',
            __: ['Colossus', 'Wonder', 'CityImprovement', 'Buildable'],
            id: 'City-U-Colossus',
            saleValue: [],
          },
          ...cityData('City-U', 'Uruk').improvements,
        ],
        yields: [
          ...cityData('City-U', 'Uruk').yields,
          {
            _: 'CityImprovementMaintenanceGold',
            __: ['CityImprovementMaintenanceGold', 'Gold', 'Yield'],
            value: -2,
            cityImprovement: { id: 'City-U-Colossus' },
          },
        ],
      }),
      portal,
      transport
    ),
    totals = Array.from(
      charged.element().querySelectorAll('.ui-city-right > .ui-city-section')
    ).map((section) => [
      text(section.querySelector('h3')),
      section
        .querySelector('.ui-city-upkeep-total .ui-city-gold')
        ?.getAttribute('title') ?? null,
    ]);

  charged.close();

  expect(
    'a Wonder’s upkeep is counted under Wonders, not Improvements',
    totals,
    [
      ['Improvements', 'Upkeep: 1 gold a turn'],
      ['Wonders', 'Upkeep: 2 gold a turn'],
    ]
  );

  // At the size the rules cap it at, the figures say what it needs, not the turns to a growth that won't happen (#781).
  const capped = openCity(
    cityData('City-F', 'Eridu', {
      player: owner,
      growth: {
        id: 'City-F-Growth',
        progress: { value: 5 },
        cost: { value: 20 },
        size: 10,
        limit: { size: 10, needs: 'Aqueduct' },
      },
    }),
    portal,
    transport
  );

  await settle();

  expect(
    'a city capped at its size: what it needs, in place of the turns',
    text(capped.element().querySelector('.ui-city-growth .turns')),
    'Needs an Aqueduct'
  );

  capped.close();

  // Each improvement and Wonder with its icon from SP299.PIC, and the production card when it builds one (#64). The
  //  icons are optional: one the player hasn't imported isn't drawn.
  // Nothing imported, through the store's own `has`: no icons, and no gap for them.
  const plainIcons = openCity(
    cityData('City-I', 'Kish', { player: owner }),
    portal,
    transport
  );

  await settle();

  expect(
    'icons not imported: each row has an empty icon, and the name alone',
    Array.from(
      plainIcons
        .element()
        .querySelectorAll('.ui-city-improvement .building-icon')
    ).map((icon) => icon.childElementCount),
    [0, 0]
  );

  plainIcons.close();

  const has = assetStore.has,
    shownAtURL = assetStore.shownAtURL;

  assetStore.has = async (key: string) => !key.includes('barracks');
  assetStore.shownAtURL = async (key: string) => `sprite:${key}`;

  const iconed = openCity(
    cityData('City-G', 'Nippur', {
      player: owner,
      improvements: [
        {
          _: 'Colossus',
          __: ['Colossus', 'Wonder', 'CityImprovement', 'Buildable'],
          id: 'City-G-Colossus',
          saleValue: [],
        },
        ...cityData('City-G', 'Nippur').improvements,
      ],
    }),
    portal,
    transport
  );

  const wonderBuild = {
    ...cityData('City-H', 'Larsa', { player: owner }),
  } as CityData;

  wonderBuild.build = {
    ...wonderBuild.build,
    building: {
      item: { _: 'Pyramids', __: ['Pyramids', 'Wonder', 'Buildable'] },
    },
    cost: { value: 120 },
    progress: { value: 30 },
  } as unknown as CityData['build'];

  const card = openCity(wonderBuild, portal, transport);

  await settle();
  await settle();

  const icons = (screen: { element(): HTMLElement }, selector: string) =>
    Array.from(screen.element().querySelectorAll(selector)).map(
      (icon) => icon.querySelector('img')?.getAttribute('src') ?? ''
    );

  expect(
    'improvements with their icons, a Wonder with its own, and none where it was not imported',
    icons(iconed, '.ui-city-improvement .building-icon'),
    [
      '',
      'sprite:./assets/city-improvements/palace.png',
      'sprite:./assets/wonders/colossus.png',
    ]
  );
  expect(
    'the production card building a Wonder shows its icon',
    icons(card, '.ui-city-production header .building-icon'),
    ['sprite:./assets/wonders/pyramids.png']
  );

  iconed.close();
  card.close();
  assetStore.has = has;
  assetStore.shownAtURL = shownAtURL;

  // Shown before: drawn as the row is, not after the store answers.
  const cachedURL = assetStore.cachedURL;

  assetStore.cachedURL = (key: string) => `cached:${key}`;

  const again = openCity(
    cityData('City-J', 'Uruk', { player: owner }),
    portal,
    transport
  );

  expect(
    'an icon shown before is drawn at once',
    icons(again, '.ui-city-improvement .building-icon'),
    [
      'cached:./assets/city-improvements/barracks.png',
      'cached:./assets/city-improvements/palace.png',
    ]
  );

  again.close();
  assetStore.cachedURL = cachedURL;

  // What the city builds next (#774): each item, its turns from nothing at the city's production, and Up, Down and
  //  Remove, which send the edit as the city's ChangeProduction.
  const queuedCity = cityData('City-K', 'Eshnunna', { player: owner });

  queuedCity.build = {
    ...queuedCity.build,
    building: {
      item: { _: 'Barracks', __: ['Barracks', 'CityImprovement', 'Buildable'] },
    },
    cost: { value: 40 },
    progress: { value: 10 },
    queue: [
      {
        item: { _: 'Temple', __: ['Temple', 'CityImprovement', 'Buildable'] },
        cost: { value: 40 },
      },
      {
        item: { _: "Magellan'sExpedition", __: ['Wonder', 'Buildable'] },
        cost: { value: 400 },
      },
    ],
  } as unknown as CityData['build'];

  const turnsFor = (cost: number): string =>
      turnsText(
        turnsLeft(
          { cost: { value: cost }, progress: { value: 0 } } as any,
          queuedCity.yields,
          'Production'
        )
      ),
    queued = openCity(queuedCity, portal, transport),
    queueRows = Array.from(
      queued.element().querySelectorAll('.ui-city-queue .ui-city-queued')
    ),
    labels = (row: Element) =>
      Array.from(row.querySelectorAll('button')).map((button) =>
        button.getAttribute('aria-label')
      );

  expect(
    'the queue under the progress: each item and its turns from nothing',
    queueRows.map((row) => [
      text(row.querySelector('.name')),
      text(row.querySelector('.turns')),
    ]),
    [
      ['Then: Temple', turnsFor(40)],
      ["Then: Magellan'sExpedition", turnsFor(400)],
    ]
  );
  expect(
    'the first moves down, the last up, and each is removed',
    queueRows.map(labels),
    [
      ['Move Temple down', 'Remove Temple from the queue'],
      [
        "Move Magellan'sExpedition up",
        "Remove Magellan'sExpedition from the queue",
      ],
    ]
  );

  sent = [];
  click(queueRows[1].querySelector('button'));
  click(queueRows[0].querySelectorAll('button')[1]);

  expect('Up and Remove send the edit', sent, [
    {
      name: 'ChangeProduction',
      id: queuedCity.build.id,
      queue: {
        op: 'move',
        index: 1,
        to: 0,
        queued: ['Temple', "Magellan'sExpedition"],
      },
    },
    {
      name: 'ChangeProduction',
      id: queuedCity.build.id,
      queue: {
        op: 'remove',
        index: 0,
        queued: ['Temple', "Magellan'sExpedition"],
      },
    },
  ]);

  // The keyboard on a queue button when the city is updated (#852): the screen is drawn afresh, and the focus goes to
  //  that item's button, wherever the item now is. linkedom has no focus, so it's tracked by hand.
  let focused: Element | null = null;

  Object.defineProperty(document, 'activeElement', {
    configurable: true,
    get: () => focused,
  });

  const focus = HTMLElement.prototype.focus;

  HTMLElement.prototype.focus = function (this: HTMLElement) {
    focused = this;
  };

  const queueItem = (name: string) => ({
      item: { _: name, __: [name, 'CityImprovement', 'Buildable'] },
      cost: { value: 40 },
    }),
    // The city as the worker sends it after an edit, drawn on the next render.
    requeue = (...names: string[]): void => {
      const city = {
        ...queuedCity,
        build: { ...queuedCity.build, queue: names.map(queueItem) },
      } as unknown as CityData;

      dataChanges.collect([queuedCity.build.id]);
      dataChanges.notify({
        player: { cities: [city] },
      } as unknown as GameData);
    },
    queueButton = (label: string): HTMLElement | null =>
      Array.from(
        queued.element().querySelectorAll<HTMLElement>('.ui-city-queue button')
      ).find((button) => button.getAttribute('aria-label') === label) ?? null,
    // What has the focus, and whether it's in the screen as drawn now.
    focusedNow = (): unknown[] => [
      focused?.getAttribute('aria-label') ?? null,
      focused !== null && queued.element().contains(focused),
    ];

  requeue('Temple', 'Library', 'Granary');

  focused = queueButton('Move Granary up');
  requeue('Temple', 'Granary', 'Library');

  expect(
    "an item moved up: the keyboard is on that item's Up, in its new place",
    [...focusedNow(), focused === queueButton('Move Granary up')],
    ['Move Granary up', true, true]
  );

  requeue('Granary', 'Temple', 'Library');

  expect(
    'moved up to first, which has no Up: on its next button, not another item',
    focusedNow(),
    ['Move Granary down', true]
  );

  focused = queueButton('Remove Temple from the queue');
  requeue('Granary', 'Library');

  expect(
    'an item removed: on the item now in its place, and not on its Remove, which a second Enter would press',
    focusedNow(),
    ['Move Library up', true]
  );

  // The build finishes while the keyboard is on the last item's Up: it's now the only one queued, with Remove alone.
  requeue('Granary', 'Library');
  focused = queueButton('Move Library up');
  requeue('Library');

  expect(
    'an item left with Remove alone: the screen has the focus, not Remove',
    [
      queueButton('Remove Library from the queue') !== null,
      focused === queued.element(),
    ],
    [true, true]
  );

  // Two alike: the second's Remove pressed, and the first's is not where the focus goes.
  requeue('Temple', 'Granary', 'Temple');
  focused = Array.from(
    queued
      .element()
      .querySelectorAll<HTMLElement>('.ui-city-queue button[data-destructive]')
  )[2];
  requeue('Temple', 'Granary');

  expect("one of two alike removed: not on the other's Remove", focusedNow(), [
    'Move Granary up',
    true,
  ]);

  // Two alike, the first moved up to first, where it has no Up: on its own row, not on the other's Up, which the
  //  next Enter would press.
  requeue('Temple', 'Granary', 'Library', 'Granary');
  focused = queueButton('Move Granary up');
  requeue('Granary', 'Temple', 'Library', 'Granary');

  expect(
    "the first of two alike moved to first: on its own row's button, not the other's Up",
    [
      ...focusedNow(),
      focused ===
        queued
          .element()
          .querySelector('.ui-city-queued')
          ?.querySelector('button'),
    ],
    ['Move Granary down', true, true]
  );

  requeue('Granary');
  focused = queueButton('Remove Granary from the queue');
  requeue();

  expect(
    'the last item removed: nothing like it is left, so the screen has the focus',
    focused === queued.element(),
    true
  );

  HTMLElement.prototype.focus = focus;
  delete (document as any).activeElement;
  queued.close();

  // The city's squares from the keyboard (#854): a button over each, one stop for Tab, the arrow keys from square to
  //  square, a press doing what a click does, and the keyboard still on the square once the city is drawn again.
  {
    const square = (
        x: number,
        y: number,
        terrain: string,
        yields: [string, number][]
      ) => ({
        _: 'PlayerTile',
        id: `Tile-${x}-${y}`,
        x,
        y,
        city: null,
        goodyHut: null,
        improvements: [],
        isCoast: false,
        isLand: true,
        isWater: false,
        terrain: { _: terrain, __: [terrain, 'Terrain'], features: [] },
        units: [],
        workedBy: null as { id: string } | null,
        yields: yields.map(([name, value]) => ({
          _: name,
          __: [name, 'Yield'],
          value,
        })),
      }),
      centre = square(2, 2, 'Plains', [
        ['Food', 2],
        ['Production', 1],
      ]),
      east = square(3, 2, 'Grassland', [['Food', 2]]),
      west = square(1, 2, 'Hills', [['Food', 1]]),
      north = square(2, 1, 'Desert', []),
      south = square(2, 3, 'Forest', [
        ['Food', 1],
        ['Production', 2],
      ]),
      tiles = [west, north, centre, south, east],
      mapped = (worked: typeof tiles, extra: object = {}) => {
        const city = cityData('City-M', 'Mari', {
          player: { ...player, world: { ...player.world, tiles } },
          tile: centre,
          tiles,
          tilesWorked: worked,
          ...extra,
        });

        return city;
      };

    // Worked by another city: it says so.
    north.workedBy = { id: 'City-Other' };

    // Opened onto the map (#1444), where the map can show a city through an opening in the screen, as the 3D map can:
    //  the middle column is the opening, a button for each of the city's squares in it, each given to the map with
    //  where its square is on the world, and the city's own map after it, for where the screen's laid out with no
    //  opening; a press on one works its square; the map's told again as the city's drawn again, and that the screen
    //  has closed. Where the map's showing another screen's city, and for a rival's city, the screen has its own map
    //  alone; and the classic screen keeps its own.
    {
      const shown: [string, string[], number][] = [],
        held = { made: 0, released: 0, taken: false },
        onMap = {
          ...portal,
          cityView: () => {
            held.made++;

            return {
              show: (
                city: CityData,
                opening: HTMLElement,
                squares: { x: number; y: number; button: HTMLElement }[]
              ) => {
                if (held.taken) {
                  return false;
                }

                shown.push([
                  city.name,
                  squares.map(({ x, y }) => `${x},${y}`),
                  squares.filter(
                    ({ button }) =>
                      button.parentElement?.parentElement === opening
                  ).length,
                ]);

                return true;
              },
              release: () => void held.released++,
            };
          },
        } as unknown as Portal,
        centreOf = (screen: City): string[] =>
          Array.from(
            screen.element().querySelector('.ui-city-centre, .city-map')!
              .children
          ).map(({ className }) => className),
        owned = {
          ...player,
          world: { ...player.world, tiles },
          cities: [] as CityData[],
        },
        opened = new City(
          mapped([centre, east], { player: owned }),
          onMap,
          transport,
          { layout: modernCityLayout }
        ),
        inOpening = (): HTMLButtonElement[] =>
          Array.from(
            opened.element().querySelectorAll('.ui-city-opening .city-square')
          );

      sent = [];
      click(
        inOpening().find(
          ({ dataset }) => dataset.x === '2' && dataset.y === '3'
        )!
      );

      const pressed = sent.splice(0),
        drawn = [
          centreOf(opened),
          inOpening().map(({ dataset }) => dataset.focusKey),
          shown.splice(0),
        ];

      // What each square is to the city, for the stylesheet to mark one another city works (#1692): the 3D map
      //  draws nothing for it, as the 2D city map does.
      expect(
        'each button in the opening says what its square is to the city: its own, worked, free, or taken by another',
        inOpening().map(
          ({ dataset }) => `${dataset.x},${dataset.y} ${dataset.state}`
        ),
        ['1,2 free', '2,1 taken', '2,2 city', '2,3 free', '3,2 worked']
      );

      // The arrow keys, by where the buttons lie on the screen: each given a box as the map would put it, 40px a
      //  square, turned a quarter, so the square to the east is below the city's and the one to the north to its right.
      let focused: string | undefined;

      inOpening().forEach((button) => {
        const [x, y] = [Number(button.dataset.x), Number(button.dataset.y)];

        Object.defineProperties(button, {
          getBoundingClientRect: {
            value: () => ({
              left: (2 - y) * 40,
              top: x * 40,
              width: 40,
              height: 40,
            }),
          },
          focus: {
            value: () => (focused = `${button.dataset.x},${button.dataset.y}`),
          },
        });
      });

      const own = inOpening().find(
          ({ dataset }) => dataset.x === '2' && dataset.y === '2'
        )!,
        arrowed = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].map(
          (arrow) => {
            focused = undefined;
            key(own, arrow);

            return focused;
          }
        );

      focused = undefined;
      key(
        inOpening().find(
          ({ dataset }) => dataset.x === '3' && dataset.y === '2'
        )!,
        'ArrowDown'
      );
      arrowed.push(focused);

      // Stepped to the player's next city: the screen draws it, and tells the map.
      owned.cities.push(
        mapped([centre, east], { player: owned }),
        mapped([centre, south], {
          player: owned,
          id: 'City-N',
          name: 'Nippur',
        })
      );
      opened
        .element()
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        );

      const again = shown.splice(0).map(([name, , buttons]) => [name, buttons]);

      opened.close();

      const closed = { ...held };

      held.taken = true;

      const second = new City(mapped([centre]), onMap, transport, {
          layout: modernCityLayout,
        }),
        rivals = new City(mapped([centre]), onMap, transport, {
          layout: modernCityLayout,
          readOnly: true,
        }),
        made = held.made;

      held.taken = false;

      const classic = new City(mapped([centre]), onMap, transport, {
          layout: classicCityLayout,
        }),
        others = [
          centreOf(second),
          centreOf(rivals),
          made,
          classic.element().querySelectorAll('.ui-city-opening').length,
          shown.length,
        ];

      [second, rivals, classic].forEach((screen) => screen.close());

      expect(
        'a screen opened onto the map: its middle column is the opening, then its own map; a button for each of its squares in the opening, kept apart from its own map’s, given to the map with where each is; a press works the square; the arrow keys go to the nearest square that way on the screen, and nowhere with none; told again as it steps to the next city; told once that it’s closed; a second screen and a rival’s have their own map alone, the rival’s never asking; and the classic screen has no opening',
        [drawn, pressed, arrowed, again, closed.released, others],
        [
          [
            ['ui-city-opening', 'city-map'],
            [
              'map-square:1,2',
              'map-square:2,1',
              'map-square:2,2',
              'map-square:2,3',
              'map-square:3,2',
            ],
            [['Mari', ['1,2', '2,1', '2,2', '2,3', '3,2'], 5]],
          ],
          [{ name: 'ChangeWorkedTile', id: 'City-M', tile: 'Tile-2-3' }],
          ['3,2', '2,1', '1,2', '2,3', undefined],
          [['Nippur', 5]],
          1,
          [['city-map'], ['city-map'], 2, 0, 0],
        ]
      );
    }

    const first = mapped([centre, east]),
      mapScreen = openCity(first, portal, transport),
      squares = (): HTMLButtonElement[] =>
        Array.from(mapScreen.element().querySelectorAll('.city-square')),
      labelled = (start: string): HTMLButtonElement | undefined =>
        squares().find((button) =>
          button.getAttribute('aria-label')?.startsWith(start)
        );

    expect(
      'a button over each of the city’s squares, saying what it is, whether it’s worked and what it yields',
      squares()
        .map((button) => button.getAttribute('aria-label'))
        .sort(),
      [
        'Desert, worked by another city',
        'Forest, not worked. Food: 1, Production: 2',
        'Grassland, worked. Food: 2',
        'Hills, not worked. Food: 1',
        'Plains, the city. Food: 2, Production: 1',
      ]
    );
    expect(
      'one stop for Tab, on the city’s own square, in a group that says how to use it',
      [
        squares()
          .filter((button) => button.getAttribute('tabindex') === '0')
          .map((button) => button.getAttribute('aria-label')),
        mapScreen
          .element()
          .querySelector('.city-squares')
          ?.getAttribute('aria-label'),
      ],
      [
        ['Plains, the city. Food: 2, Production: 1'],
        "The city's squares: arrow keys move, Enter works or frees a square",
      ]
    );
    // Three squares across and down, so each is a third of the canvas: the city's in the middle, the east one to
    //  its right.
    const placed = (button: HTMLButtonElement | undefined): number[] =>
      ['left', 'top', 'width', 'height'].map((side) =>
        Math.round(parseFloat(button?.style.getPropertyValue(side) ?? ''))
      );

    expect(
      'each is placed over its square, by its share of the canvas',
      [
        placed(labelled('Plains')),
        placed(labelled('Grassland')),
        placed(labelled('Desert')),
        squares().every((button) =>
          ['left', 'top', 'width', 'height'].every((side) =>
            button.style.getPropertyValue(side).endsWith('%')
          )
        ),
      ],
      [[33, 33, 33, 33], [67, 33, 33, 33], [33, 0, 33, 33], true]
    );
    expect(
      'on the square grid each is its whole box: not clipped to a shape',
      squares().some(
        (button) =>
          button.style.getPropertyValue('clip-path') !== '' ||
          button.classList.contains('outlined')
      ),
      false
    );

    const pressed = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
    });

    labelled('Forest')!.dispatchEvent(pressed);

    expect(
      'a pointer’s press doesn’t take the keyboard to the square: Enter is still the screen’s',
      pressed.defaultPrevented,
      true
    );

    sent = [];
    labelled('Forest')!.click();

    expect('a press on one sends what a click on its square does', sent, [
      { name: 'ChangeWorkedTile', id: 'City-M', tile: south.id },
    ]);

    // linkedom has no focus: tracked by hand, as the keyboard's. (Typed so: `focus` sets it, which the compiler can't
    //  see.)
    let focused = null as Element | null;

    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => focused,
    });

    const focus = HTMLElement.prototype.focus;

    HTMLElement.prototype.focus = function (this: HTMLElement) {
      focused = this;
      this.dispatchEvent(new Event('focusin', { bubbles: true }));
    };

    // The arrow keys the map takes never reach the screen, where Left and Right are the previous and next city.
    let reached = 0;

    const count = (event: Event): void => {
      if ((event as KeyboardEvent).key.startsWith('Arrow')) {
        reached++;
      }
    };

    mapScreen.element().addEventListener('keydown', count);

    const arrow = (direction: string): boolean => {
      const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: `Arrow${direction}`,
      });

      focused!.dispatchEvent(event);

      return event.defaultPrevented;
    };

    labelled('Plains')!.focus();

    const taken = [arrow('Right')];

    expect(
      'Right from the city’s square: on the square to its east, which is now the stop for Tab',
      [
        focused?.getAttribute('aria-label'),
        squares()
          .filter((button) => button.getAttribute('tabindex') === '0')
          .map((button) => button.getAttribute('aria-label')),
      ],
      ['Grassland, worked. Food: 2', ['Grassland, worked. Food: 2']]
    );

    taken.push(arrow('Right'));

    expect(
      'Right again, with no square of the city’s that way: it stays',
      focused?.getAttribute('aria-label'),
      'Grassland, worked. Food: 2'
    );

    // With Shift too, which the screen would take for the next city.
    const shifted = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'ArrowRight',
      shiftKey: true,
    });

    focused!.dispatchEvent(shifted);
    taken.push(shifted.defaultPrevented);

    // Enter is the button's own: it doesn't close the screen. Held down, it presses once.
    const enter = (repeat: boolean): boolean => {
      const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
      });

      // linkedom's events don't take it from what they're made with.
      Object.defineProperty(event, 'repeat', { value: repeat });

      focused!.dispatchEvent(event);

      return event.defaultPrevented;
    };

    expect(
      'Enter on a square leaves the screen open, and a held Enter is not a second press',
      [enter(false), mapScreen.element().isConnected, enter(true)],
      [false, true, true]
    );

    taken.push(arrow('Left'), arrow('Left'), arrow('Right'), arrow('Up'));

    expect(
      'Left twice, Right, then Up: the west, back to the city, then north',
      focused?.getAttribute('aria-label'),
      'Desert, worked by another city'
    );
    expect(
      'the arrow keys are the map’s: none reached the screen, and none scrolls the window',
      [reached, taken],
      [0, [true, true, true, true, true, true, true]]
    );

    // The city drawn again with the square freed: the keyboard is on that square's new button.
    labelled('Grassland')!.focus();

    const before = focused;

    dataChanges.collect([first.id]);
    dataChanges.notify({
      player: { cities: [mapped([centre])] },
    } as unknown as GameData);

    expect(
      'the city drawn again: the keyboard is on the same square, which now says it isn’t worked',
      [
        focused !== before,
        focused?.getAttribute('aria-label'),
        focused !== null && mapScreen.element().contains(focused),
      ],
      [true, 'Grassland, not worked. Food: 2', true]
    );

    // The keyboard gone elsewhere in the screen, and the city drawn again: Tab still comes back to that square.
    focused = mapScreen.element();

    dataChanges.collect([first.id]);
    dataChanges.notify({
      player: { cities: [mapped([centre])] },
    } as unknown as GameData);

    expect(
      'drawn again with the keyboard elsewhere: the square it was last on is still the stop for Tab',
      squares()
        .filter((button) => button.getAttribute('tabindex') === '0')
        .map((button) => button.getAttribute('aria-label')),
      ['Grassland, not worked. Food: 2']
    );

    mapScreen.element().removeEventListener('keydown', count);
    mapScreen.close();

    // Two squares that read alike, whose states swap in one update, as when the engine moves a worker: the keyboard
    //  stays on the square it was on, not on the one that now reads as that one did.
    {
      const left = square(1, 2, 'Grassland', [['Food', 2]]),
        right = square(3, 2, 'Grassland', [['Food', 2]]),
        alike = [left, centre, right],
        twin = (worked: typeof alike) =>
          cityData('City-T', 'Tuttul', {
            player: { ...player, world: { ...player.world, tiles: alike } },
            tile: centre,
            tiles: alike,
            tilesWorked: worked,
          }),
        start = twin([centre, right]),
        twins = openCity(start, portal, transport),
        at = (x: number): HTMLElement =>
          twins
            .element()
            .querySelector(`.city-square[data-x="${x}"]`) as HTMLElement;

      // The small world has a square's border: the city's is at 2, its neighbours at 1 and 3.
      at(3).focus();

      dataChanges.collect([start.id]);
      dataChanges.notify({
        player: { cities: [twin([centre, left])] },
      } as unknown as GameData);

      expect(
        'two alike that swap: the keyboard is on the same square, which now reads as the other did',
        [
          focused === at(3),
          focused?.getAttribute('aria-label'),
          at(1).getAttribute('aria-label'),
        ],
        [true, 'Grassland, not worked. Food: 2', 'Grassland, worked. Food: 2']
      );

      twins.close();
    }

    HTMLElement.prototype.focus = focus;
    delete (document as any).activeElement;

    // A city only looked at has no squares to choose.
    const looked = openCity(mapped([centre, east]), portal, transport, {
      readOnly: true,
    });

    expect(
      'a city only looked at has its map, and no buttons over it',
      [
        looked.element().querySelector('.city-map canvas') !== null,
        looked.element().querySelectorAll('.city-square').length,
      ],
      [true, 0]
    );

    looked.close();
  }

  // The city's map on a staggered isometric world (#97), for cities on even and odd rows and across both seams. The
  //  small world it is drawn in keeps the city's row parity, has an even number of rows, and gives each of the city's
  //  21 squares the neighbours it has in the world. Drawn with the synthetic isometric test pack, each square's button
  //  is clipped to its diamond, and the arrow keys walk the squares that share an edge, reaching every one.
  {
    const isoTileset = readDescriptor(isoJson),
      // The city portal, drawn with the test pack rather than Civ1's, and kept to look at.
      made: Portal[] = [];

    class IsoPortal extends Portal {
      protected override createProjection(): Projection {
        return projectionFor(
          isoTileset,
          this.world(),
          this.tileSize(),
          !this.lockVerticalEdges()
        );
      }
    }

    const isoPortal = {
        ...portal,
        zoom: () => 1,
        tileSize: () => ({ width: 64, height: 32 }),
      } as unknown as Portal,
      width = 10,
      height = 8,
      tile = (x: number, y: number): PlayerTile =>
        ({
          _: 'PlayerTile',
          id: `Tile-${x}-${y}`,
          x,
          y,
          city: null,
          goodyHut: null,
          improvements: [],
          isCoast: false,
          isLand: true,
          isWater: false,
          terrain: {
            _: (x + y) % 2 ? 'Plains' : 'Grassland',
            __: ['Terrain'],
            features: [],
          },
          units: [],
          workedBy: null,
          yields: [],
        } as unknown as PlayerTile),
      worldTiles = Array.from({ length: width * height }, (_, index) =>
        tile(index % width, Math.floor(index / width))
      ),
      worldData = {
        _: 'World',
        id: 'World-Iso',
        width,
        height,
        topologyId: 'staggered-iso',
        tiles: worldTiles,
      },
      real = new World(worldData as any),
      topology = real.topology(),
      at = (x: number, y: number): PlayerTile => worldTiles[y * width + x]!,
      // The engine's 21: the logical 5 × 5 round the city, without its corners.
      cityAt = (x: number, y: number): CityData => {
        const tiles = topology
          .area(x, y, 2)
          .filter(([tx, ty]) => {
            const [a, b] = topology.logicalDelta(x, y, tx, ty)!;

            return !(Math.abs(a) === 2 && Math.abs(b) === 2);
          })
          .map(([tx, ty]) => at(tx, ty));

        return cityData(`City-${x}-${y}`, `Iso ${x},${y}`, {
          player: { ...player, world: worldData },
          tile: at(x, y),
          tiles,
          tilesWorked: [at(x, y)],
        });
      },
      makeIsoPortal = (...args: ConstructorParameters<typeof Portal>) => {
        const [world, cityTransport, canvas, options] = args,
          cityPortal = new IsoPortal(world, cityTransport, canvas, options);

        made.push(cityPortal);

        return cityPortal;
      };

    // linkedom has no focus: tracked by hand, as above.
    let focused = null as Element | null;

    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => focused,
    });

    const focus = HTMLElement.prototype.focus;

    HTMLElement.prototype.focus = function (this: HTMLElement) {
      focused = this;
      this.dispatchEvent(new Event('focusin', { bubbles: true }));
    };

    (
      [
        ['in the middle, on an even row', 5, 4],
        ['in the middle, on an odd row', 5, 3],
        ['on the west seam, on an even row', 0, 4],
        ['on the west seam, on an odd row', 0, 3],
        ['on the east seam, on an odd row', 9, 5],
        ['on the north seam, on an even row', 4, 0],
        ['on the north seam, on an odd row', 4, 1],
        ['on the south seam, on an odd row', 6, 7],
        ['in the corner, across both seams', 9, 7],
        ['in the other corner, across both seams', 0, 0],
      ] as [string, number, number][]
    ).forEach(([where, cityX, cityY]) => {
      const city = cityAt(cityX, cityY),
        layout = cityMapLayout(city),
        small = new World(
          {
            ...worldData,
            width: layout.width,
            height: layout.height,
            tiles: layout.tiles,
          } as any,
          layout.context
        ),
        byId = new Map(worldTiles.map((square) => [square.id, square]));

      expect(
        `an iso city ${where}: its 21 squares placed apart, on a row of its own row's parity, in an even number of rows`,
        [
          layout.tiles.length,
          new Set(layout.tiles.map(({ x, y }) => `${x},${y}`)).size,
          layout.center.y % 2 === cityY % 2,
          layout.height % 2,
          layout.tiles.find(({ id }) => id === city.tile.id) &&
            [
              layout.tiles.find(({ id }) => id === city.tile.id)!.x,
              layout.tiles.find(({ id }) => id === city.tile.id)!.y,
            ].join() === [layout.center.x, layout.center.y].join(),
        ],
        [21, 21, true, 0, true]
      );

      expect(
        `an iso city ${where}: each of its squares has the neighbours it has in the world, every way`,
        layout.tiles.flatMap((local) =>
          topology
            .directions()
            .filter(
              (direction) =>
                small.getNeighbour(local, direction).id !==
                real.getNeighbour(byId.get(local.id)!, direction).id
            )
            .map((direction) => `${local.id} ${direction}`)
        ),
        []
      );

      made.length = 0;

      const map = renderMap(
          isoPortal,
          city,
          transport,
          false,
          makeIsoPortal
        ) as HTMLElement,
        cityPortal = made[0]!,
        canvas = map.querySelector('canvas') as HTMLCanvasElement,
        buttons = Array.from(
          map.querySelectorAll('.city-square')
        ) as HTMLButtonElement[],
        // Where a button is on the canvas, in its px, from its share of it.
        boxOf = (button: HTMLButtonElement) => {
          const share = (side: string) =>
            parseFloat(button.style.getPropertyValue(side)) / 100;

          return {
            x: share('left') * canvas.width,
            y: share('top') * canvas.height,
            width: share('width') * canvas.width,
            height: share('height') * canvas.height,
          };
        },
        clip = buttons.map((button) =>
          button.style.getPropertyValue('clip-path')
        ),
        // A model of what the browser does with a click: the buttons whose box and diamond (`clip-path`) the pixel's
        //  centre is in. linkedom has no layout, so this reads the button's own numbers back.
        hit = (px: number, py: number): HTMLButtonElement[] =>
          buttons.filter((button) => {
            const box = boxOf(button),
              x = (px + 0.5 - box.x) / box.width,
              y = (py + 0.5 - box.y) / box.height;

            return Math.abs(x - 0.5) + Math.abs(y - 0.5) < 0.5;
          }),
        squareAt = (px: number, py: number): string | null => {
          const square = cityPortal.tileAt(px, py);

          return square === null ||
            !city.tiles.some(({ id }) => id === square.id)
            ? null
            : `${square.x},${square.y}`;
        },
        misses: string[] = [];

      expect(
        `an iso city ${where}: a button over each of its squares, each clipped to its diamond, with a focus ring inside it`,
        [
          buttons.length,
          clip.every(
            (value) => value === 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)'
          ),
          buttons.every((button) => button.classList.contains('outlined')),
          buttons.every(
            (button) =>
              button.style.getPropertyValue('--focus-ring') ===
              'polygon(evenodd, 50% 0%, 100% 50%, 50% 100%, 0% 50%, 50% 0%, calc(50%) calc(0% + var(--ring) * 1.12), calc(100% - var(--ring) * 2.24) calc(50%), calc(50%) calc(100% - var(--ring) * 1.12), calc(0% + var(--ring) * 2.24) calc(50%), calc(50%) calc(0% + var(--ring) * 1.12))'
          ),
        ],
        [21, true, true, true]
      );

      for (let py = 0; py < canvas.height; py++) {
        for (let px = 0; px < canvas.width; px++) {
          const under = hit(px, py).map(
              ({ dataset }) => `${dataset.x},${dataset.y}`
            ),
            square = squareAt(px, py);

          if (under.join('|') !== (square ?? '')) {
            misses.push(`${px},${py}: ${under.join('|')} not ${square}`);
          }
        }
      }

      const own = buttons.find(({ dataset }) => dataset.own === 'true')!,
        ownBox = boxOf(own),
        [nwX, nwY] = cityPortal
          .world()
          .topology()
          .neighbour(layout.center.x, layout.center.y, 'nw')!;

      expect(
        `an iso city ${where}: every pixel of the canvas picks the one square under it, and none off the city's squares; the city's box's top left corner is its north-west neighbour's`,
        [
          misses.slice(0, 5),
          hit(Math.ceil(ownBox.x) + 1, Math.ceil(ownBox.y) + 1).map(
            ({ dataset }) => `${dataset.x},${dataset.y}`
          ),
        ],
        [[], [`${nwX},${nwY}`]]
      );

      // The arrow keys from the city's own square: Up is the square up and to the right, its north-east neighbour,
      //  and between them the four reach every one of the city's squares.
      const press = (from: HTMLButtonElement, arrow: string): string => {
          focused = null;
          from.dispatchEvent(
            new KeyboardEvent('keydown', {
              bubbles: true,
              cancelable: true,
              key: `Arrow${arrow}`,
            })
          );

          const to = (focused ?? from) as HTMLButtonElement;

          return `${to.dataset.x},${to.dataset.y}`;
        },
        [neX, neY] = cityPortal
          .world()
          .topology()
          .neighbour(layout.center.x, layout.center.y, 'ne')!,
        reached = new Set([`${own.dataset.x},${own.dataset.y}`]),
        queue = [own];

      while (queue.length > 0) {
        const from = queue.shift()!;

        ['Up', 'Right', 'Down', 'Left'].forEach((arrow) => {
          const to = press(from, arrow);

          if (!reached.has(to)) {
            reached.add(to);
            queue.push(
              buttons.find(({ dataset }) => `${dataset.x},${dataset.y}` === to)!
            );
          }
        });
      }

      expect(
        `an iso city ${where}: Up from its square is its north-east neighbour, and the arrow keys reach all 21`,
        [press(own, 'Up'), reached.size],
        [`${neX},${neY}`, 21]
      );
    });

    HTMLElement.prototype.focus = focus;
    delete (document as any).activeElement;

    // The whole screen for a city on an isometric world opens, its map drawn with the isometric grid's pack (#97), as
    //  the game's own portal on that grid is.
    const isoScreen = openCity(cityAt(5, 3), isoPortal, transport);

    expect(
      'the city screen opens for a city on an isometric world, a button over each of its 21 squares',
      isoScreen.element().querySelectorAll('.city-square').length,
      21
    );

    isoScreen.close();

    // Tiles beyond the city's own (#1976): with no plugin asking, the map is as it was; with one, the ring round the
    //  city's tiles is drawn too, each with a button saying who holds it, and a plugin's action on a click.
    {
      const ringCity = cityAt(5, 4),
        ownKeys = new Set(ringCity.tiles.map(({ x, y }) => `${x},${y}`)),
        ring = [
          ...new Set(
            topology
              .area(5, 4, 3)
              .map(([x, y]) => `${x},${y}`)
              .filter((tile) => !ownKeys.has(tile))
          ),
        ].map((tile) => {
          const [x, y] = tile.split(',').map(Number) as [number, number];

          return { x, y };
        }),
        // A rival's city two tiles off, whose territory takes in one tile of the ring, and one of the player's own
        //  that takes in another.
        //  And one a rival holds through a city the player hasn't found, which only the tile says (`Tile.holder`).
        [rivalTile, siblingTile, unseenTile] = ring,
        rivalCity = cityData('City-Rival', 'Nineveh', {
          player: rival,
          territory: [rivalTile],
        }),
        siblingCity = cityData('City-Sibling', 'Kish', {
          player,
          territory: [siblingTile],
        }),
        heldWorld = {
          ...worldData,
          tiles: worldTiles.map((tile) =>
            tile.x === 9 && tile.y === height - 1
              ? { ...tile, city: rivalCity }
              : tile.x === 0 && tile.y === height - 1
              ? { ...tile, city: siblingCity }
              : tile.x === unseenTile!.x && tile.y === unseenTile!.y
              ? { ...tile, holder: rival }
              : tile
          ),
        },
        held = {
          ...ringCity,
          player: { ...ringCity.player, world: heldWorld },
        } as unknown as CityData,
        drawn = (city: CityData) => {
          made.length = 0;

          // The layers the map is made with: the test's portal draws none.
          let layers: unknown[] = [];

          const map = renderMap(
            isoPortal,
            city,
            transport,
            false,
            (...args) => {
              layers = args.slice(4);

              return makeIsoPortal(...args);
            }
          ) as HTMLElement;

          return {
            buttons: Array.from(
              map.querySelectorAll('.city-square')
            ) as HTMLButtonElement[],
            map,
            portal: made[0]!,
            shaded: layers.includes(CityMapShade),
          };
        },
        plainMap = drawn(held);

      expect(
        'with no plugin asking, the city map has no tiles beyond its own and no shading, on the map none either',
        [
          cityMapLayout(held).beyond.length,
          plainMap.buttons.length,
          plainMap.shaded,
          renderMapSquares(held, transport).squares.some(
            (square) => 'shade' in square
          ),
        ],
        [0, 21, false, false]
      );

      // What a game's plugins mark the tiles with is on the city's map too, and a plugin's art that arrives after the map
      //  is drawn has it drawn again, once.
      {
        const markScope = new GameScope();
        let layers: unknown[] = [],
          arrive: (sprite: CanvasImageSource) => void = () => undefined,
          builds = 0,
          drawn: string[] = [];

        renderMap(isoPortal, held, transport, false, (...args) => {
          layers = args.slice(4);

          return makeIsoPortal(...args);
        });

        const unmarked = layers.includes(TileMarks);

        markScope.register(tileMarks, 'fixtureMark', {
          order: 1,
          mark: () => null,
        });
        markScope.register(pluginArt, 'fixtureMarkArt', {
          packs: ['civ2'],
          sprites: {
            'terrain/fixturemark': () =>
              new Promise((resolve) => {
                arrive = resolve;
              }),
          },
        });

        // On the page, as the screen's map is (#2135).
        const mapOf = (): HTMLElement => {
          const map = renderMap(
            isoPortal,
            held,
            transport,
            false,
            (...args) => {
              layers = args.slice(4);

              const cityPortal = makeIsoPortal(...args),
                build = cityPortal.build.bind(cityPortal);

              cityPortal.build = (tiles) => {
                builds++;
                drawn = ['build'];
                build(tiles);
              };
              // The layers drawn apart from the rest, each with the tiles it's given, and the map put together after.
              cityPortal.getLayer = ((LayerType: { name: string }) => ({
                render: (tiles: unknown[]) =>
                  drawn.push(`${LayerType.name} ${tiles.length}`),
                setCity: () => undefined,
              })) as any;
              cityPortal.render = () => {
                drawn.push('render');
              };

              return cityPortal;
            }
          ) as HTMLElement;

          document.body.append(map);

          return map;
        };

        const shown = mapOf();

        const before = builds,
          first = [...drawn];

        // Its loader is called once the registry's change has been taken up.
        await Promise.resolve();
        arrive(document.createElement('canvas'));
        await assetStore.pluginArtReady;
        await Promise.resolve();

        const after = builds,
          again = [...drawn];

        const there = mapOf();

        await assetStore.pluginArtReady;
        await Promise.resolve();

        const alreadyThere = builds;

        shown.remove();
        there.remove();

        expect(
          "a city's map has a game's plugins' marks, and is drawn again as their art arrives, but not with it there already",
          [
            unmarked,
            layers.indexOf(Yields) < layers.indexOf(TileMarks),
            before,
            after,
            alreadyThere,
          ],
          [false, true, 1, 2, 3]
        );
        expect(
          'drawn again, it has the same on every layer: the other players’ units, the tiles worked and those it can’t work',
          [first, again],
          [
            ['build', 'Units 0', 'Yields 1', 'Unworkable 21', 'render'],
            ['build', 'Units 0', 'Yields 1', 'Unworkable 21', 'render'],
          ]
        );

        // Nor one gone from the page before the art came: replaced, or its screen closed (#2135).
        markScope.register(pluginArt, 'fixtureLateArt', {
          packs: ['civ2'],
          sprites: {
            'terrain/fixturelate': () =>
              new Promise((resolve) => {
                arrive = resolve;
              }),
          },
        });

        const gone = mapOf(),
          drawnOnce = builds;

        gone.remove();
        await Promise.resolve();
        arrive(document.createElement('canvas'));
        await assetStore.pluginArtReady;
        await Promise.resolve();

        expect(
          "a map taken off the page before a plugin's art arrives isn't drawn again",
          builds,
          drawnOnce
        );

        markScope.dispose();
        await assetStore.pluginArtReady;
      }

      const scope = new GameScope(),
        ran: string[] = [];

      scope.register(cityMapExtents, 'fixtureRing', {
        order: 1,
        tiles: () => [...ring, { x: 5, y: 4 }],
      });
      scope.register(cityTileActions, 'fixtureBuy', {
        order: 1,
        action: (tile, city) =>
          city.id !== held.id || ownKeys.has(`${tile.x},${tile.y}`)
            ? null
            : tile.x === rivalTile!.x && tile.y === rivalTile!.y
            ? {
                enabled: false,
                // Its words may mark yields, as the city screen's text does: its tooltip and label say them plainly.
                label: `Buy for 60 ${yieldMark('Gold')}Gold`,
                mark: `${yieldMark('Gold')}60`,
                reason: `${yieldMark('Culture')}it's a rival's`,
                run: () => ran.push('rival'),
              }
            : {
                enabled: true,
                label: `Buy for 50 ${yieldMark('Gold')}Gold`,
                mark: `${yieldMark('Gold')}50`,
                run: () => ran.push(`${tile.x},${tile.y}`),
              },
      });

      sent = [];

      const { buttons, map: ringMap, portal: ringPortal, shaded } = drawn(held),
        outside = buttons.filter(({ dataset }) => dataset.state === 'beyond'),
        // Back to the world's tiles, from where the buttons are in the small world.
        worldOf = (button: HTMLButtonElement) => {
          const tile = ringPortal
            .world()
            .get(Number(button.dataset.x), Number(button.dataset.y));

          return `${tile.worldPosition?.x ?? tile.x},${
            tile.worldPosition?.y ?? tile.y
          }`;
        },
        byWorld = new Map(outside.map((button) => [worldOf(button), button])),
        rivalButton = byWorld.get(`${rivalTile!.x},${rivalTile!.y}`)!,
        siblingButton = byWorld.get(`${siblingTile!.x},${siblingTile!.y}`)!,
        unseenButton = byWorld.get(`${unseenTile!.x},${unseenTile!.y}`)!,
        other = outside.find(
          (button) =>
            ![rivalButton, siblingButton, unseenButton].includes(button)
        )!;

      expect(
        "with a plugin asking, the ring is drawn beyond the city's 21 tiles, shaded, the city's own tile not twice",
        [buttons.length, outside.length, [...byWorld.keys()].sort(), shaded],
        [
          21 + ring.length,
          ring.length,
          ring.map(({ x, y }) => `${x},${y}`).sort(),
          true,
        ]
      );

      expect(
        'each tile beyond says who holds it, and what the plugin offers for it',
        [
          [
            rivalButton.dataset.holder,
            siblingButton.dataset.holder,
            unseenButton.dataset.holder,
            other.dataset.holder,
          ],
          rivalButton.title,
          rivalButton.dataset.action,
          other.title,
          other.getAttribute('aria-label'),
          siblingButton.getAttribute('aria-label'),
          unseenButton.getAttribute('aria-label'),
        ],
        [
          ['rival', 'sibling', 'rivalUnseen', 'none'],
          "Buy for 60 Gold: it's a rival's",
          'disabled',
          'Buy for 50 Gold',
          `${
            other.getAttribute('aria-label')!.split(',')[0]
          }, held by no one. Yields nothing. Buy for 50 Gold`,
          `${
            siblingButton.getAttribute('aria-label')!.split(',')[0]
          }, held by Kish, another of your cities. Yields nothing. Buy for 50 Gold`,
          `${
            unseenButton.getAttribute('aria-label')!.split(',')[0]
          }, held by a rival's city you haven't found. Yields nothing. Buy for 50 Gold`,
        ]
      );

      // Each tile with an action is marked on the map with what the plugin gives (its price, its gold drawn as the
      //  yield's icon), so it's seen without pointing at it; the label already says it, so the mark is hidden from a
      //  screen reader. A tile with no action has no mark.
      const markOf = (button: HTMLButtonElement) =>
          button.querySelector('.city-square-mark'),
        workedOwn = buttons.find(({ dataset }) => dataset.own === 'true')!;

      expect(
        "a tile with a plugin's action is marked on the map with its mark, its yield drawn as an icon",
        [
          other.dataset.marked,
          withoutYieldMarks(markOf(other)?.textContent ?? '').replace(
            /\u2060/g,
            ''
          ),
          markOf(other)?.querySelectorAll('.yield-in-text').length,
          markOf(other)?.getAttribute('aria-hidden'),
          rivalButton.dataset.marked,
          [
            rivalButton.dataset.action,
            markOf(rivalButton)?.textContent?.replace(/\D/g, ''),
          ],
          workedOwn.dataset.marked,
          markOf(workedOwn),
          plainMap.buttons.some((button) => markOf(button) !== null),
        ],
        ['', '50', 1, 'true', '', ['disabled', '60'], undefined, null, false]
      );

      click(other);
      click(rivalButton);

      expect(
        "a click on a tile beyond does the plugin's action where it can be done, and works no tile",
        [ran, sent],
        [[worldOf(other)], []]
      );

      expect(
        "with a plugin's actions on the map, its label says a tile does what it offers; with none, it reads as it did",
        [
          ringMap.querySelector('.city-squares')!.getAttribute('aria-label'),
          plainMap.map
            .querySelector('.city-squares')!
            .getAttribute('aria-label'),
        ],
        [
          "The city's tiles: arrow keys move, Enter works or frees a tile, or does what it says it does",
          "The city's squares: arrow keys move, Enter works or frees a square",
        ]
      );

      // A tile beyond that a click does nothing for is said to be so, and still reached by the keyboard.
      expect(
        "a tile beyond whose action can't be done now is marked as doing nothing, one that can isn't",
        [
          rivalButton.getAttribute('aria-disabled'),
          other.getAttribute('aria-disabled'),
          rivalButton.getAttribute('tabindex'),
        ],
        ['true', null, '-1']
      );

      // The keyboard's place is kept by where the tile is in the world: the ring moves the city's tiles in the small
      //  world, as a tile bought on its west side does, and the city's own tile is still the one Tab comes back to.
      const ownOf = (found: HTMLButtonElement[]) =>
        found.find(({ dataset }) => dataset.own === 'true')!;

      expect(
        "the city's own tile keeps its focus key when tiles beyond move it in the small world",
        [
          ownOf(plainMap.buttons).dataset.x === ownOf(buttons).dataset.x,
          ownOf(plainMap.buttons).dataset.focusKey,
          ownOf(buttons).dataset.focusKey,
        ],
        [false, 'square:5,4', 'square:5,4']
      );

      // An action on one of the city's own tiles that can't be done now leaves the tile to be worked or freed.
      const ownTile = ringCity.tiles.find(({ id }) => id !== ringCity.tile.id)!,
        ownAction = scope.register(cityTileActions, 'fixtureOwn', {
          order: 0,
          action: (tile) =>
            tile.id === ownTile.id
              ? {
                  enabled: false,
                  label: 'Sell for 10 Gold',
                  reason: 'not now',
                  run: () => ran.push('own'),
                }
              : null,
        });

      ran.length = 0;
      sent = [];

      const ownButton = drawn(held).buttons.find(
        ({ dataset }) =>
          dataset.worldX === String(ownTile.x) &&
          dataset.worldY === String(ownTile.y)
      )!;

      click(ownButton);

      expect(
        "an action that can't be done now on one of the city's own tiles leaves a click to work or free it",
        [
          ran,
          sent.map(({ name }) => name),
          ownButton.title,
          ownButton.getAttribute('aria-disabled'),
        ],
        [[], ['ChangeWorkedTile'], 'Sell for 10 Gold: not now', null]
      );

      ownAction();

      // A plugin's action that fails when it's done is logged with whose it is, and the click goes no further; one
      //  taken away since the map was drawn does nothing.
      const failing = scope.register(cityTileActions, 'fixtureFails', {
          order: 0,
          action: (tile) =>
            `${tile.x},${tile.y}` === worldOf(other)
              ? {
                  enabled: true,
                  label: 'Break',
                  run: () => {
                    throw new Error('broken');
                  },
                }
              : null,
        }),
        failingButtons = drawn(held).buttons,
        failingOther = failingButtons.find(
          ({ dataset }) =>
            `${dataset.worldX},${dataset.worldY}` === worldOf(other)
        )!,
        logged: string[] = [],
        error = console.error;

      console.error = (...args: unknown[]) => logged.push(String(args[0]));

      // One whose promise is rejected, as an action that asks first and fails after.
      const rejecting = () =>
        scope.register(cityTileActions, 'fixtureRejects', {
          order: -1,
          action: (tile) =>
            `${tile.x},${tile.y}` === worldOf(other)
              ? {
                  enabled: true,
                  label: 'Ask',
                  run: () => Promise.reject(new Error('refused')),
                }
              : null,
        });

      try {
        ran.length = 0;
        click(failingOther);
        failing();

        const rejects = rejecting();

        click(failingOther);
        await new Promise((resolve) => setTimeout(resolve, 0));
        rejects();
        click(failingOther);
      } finally {
        console.error = error;
      }

      expect(
        "a plugin's action that fails, or whose promise is rejected, is logged with its id; once taken away, the next is done",
        [logged, ran],
        [
          [
            'The fixtureFails city tile action failed:',
            'The fixtureRejects city tile action failed:',
          ],
          [worldOf(other)],
        ]
      );

      // A mark is drawn as text, its markup none; one that shows nothing draws no chip; one that's no text at all makes
      //  the action unreadable, logged and left out for the next.
      const at = (button: HTMLButtonElement) =>
          `${button.dataset.worldX},${button.dataset.worldY}`,
        marks = new Map<string, unknown>([
          [worldOf(other), '<b>5</b>'],
          [worldOf(rivalButton), ` \u2060${yieldMark('Unknown')} `],
          [worldOf(siblingButton), 5],
        ]),
        marking = scope.register(cityTileActions, 'fixtureMarks', {
          order: -2,
          action: (tile) =>
            marks.has(`${tile.x},${tile.y}`)
              ? ({
                  enabled: true,
                  label: 'Mark',
                  mark: marks.get(`${tile.x},${tile.y}`),
                  run: () => {},
                } as never)
              : null,
        }),
        markLogged: string[] = [],
        markError = console.error;

      console.error = (...args: unknown[]) => markLogged.push(String(args[0]));

      let marked: HTMLButtonElement[],
        zones: Map<string, number>,
        unmarkedZones: Map<string, number>;

      // The map's zones, by the tiles beyond the city's own as the player's world has them.
      const ringTiles = held.player.world.tiles.filter(({ x, y }) =>
        ring.some((tile) => tile.x === x && tile.y === y)
      );

      try {
        marked = drawn(held).buttons;
        zones = cityMapZones(held, ringTiles, { transport });
        unmarkedZones = cityMapZones(held, ringTiles, null);
      } finally {
        console.error = markError;
        marking();
      }

      const markedAt = (button: HTMLButtonElement) =>
        marked.find((candidate) => at(candidate) === worldOf(button))!;

      expect(
        "a tile's mark is drawn as text; one that shows nothing draws no chip; one that isn't text is left out, logged",
        [
          markedAt(other).querySelector('.city-square-mark')?.textContent,
          markedAt(other).querySelector('.city-square-mark b'),
          markedAt(rivalButton).dataset.marked,
          markedAt(rivalButton).querySelector('.city-square-mark'),
          markedAt(rivalButton).title,
          // The next action's, its mark with it.
          markedAt(siblingButton).title,
          markedAt(siblingButton).dataset.marked,
          markLogged.filter((line) => line.includes('fixtureMarks')).length > 0,
        ],
        ['<b>5</b>', null, undefined, null, 'Mark', 'Buy for 50 Gold', '', true]
      );

      // Shaded in zones (#1976): the city's own tiles not at all; beyond them, a tile marked as its button is lighter
      //  than one that isn't, the one whose mark shows nothing with them; on a screen that only shows the city, none.
      const zoneOf = (button: HTMLButtonElement) =>
        zones.get(
          ringTiles.find((tile) => `${tile.x},${tile.y}` === worldOf(button))!
            .id
        );

      expect(
        "the city's map shaded in zones: its own tiles none, beyond them 0.3 where marked, 0.5 where not, as the buttons are marked",
        [
          zones.size,
          held.tiles.every(({ id }) => zones.get(id) === 0),
          [other, rivalButton, siblingButton].map(zoneOf),
          marked!
            .filter(({ dataset }) => dataset.state === 'beyond')
            .every(
              (button) =>
                zoneOf(button) ===
                (markedAt(button).dataset.marked === '' ? 0.3 : 0.5)
            ),
          ringTiles.every(({ id }) => unmarkedZones.get(id) === 0.5),
        ],
        [21 + ring.length, true, [0.3, 0.5, 0.3], true, true]
      );

      // The city on the map itself (#1444): the tiles beyond have buttons too, marked as beyond.
      const { element: onMap, squares: onMapSquares } = renderMapSquares(
        held,
        transport
      );

      expect(
        'opened on the map, the city has a button for each tile beyond its own too',
        [
          onMapSquares.length,
          onMap.querySelectorAll('.city-square[data-state="beyond"]').length,
          // Each marked with what's offered, as on the city's own map.
          onMap.querySelectorAll(
            '.city-square[data-state="beyond"][data-marked] > .city-square-mark'
          ).length,
        ],
        [21 + ring.length, ring.length, ring.length]
      );

      expect(
        "opened on the map, each tile tells the map how dark to shade it, as the city's own map is shaded",
        [
          onMapSquares
            .filter(({ button }) => button.dataset.state !== 'beyond')
            .map(({ shade }) => shade)
            .every((shade) => shade === 0),
          onMapSquares
            .filter(({ button }) => button.dataset.state === 'beyond')
            .map(({ shade }) => shade)
            .every((shade) => shade === 0.3),
        ],
        [true, true]
      );

      // Each tile's offers asked for once a drawing, shared by the shading, the buttons and, with the city on the map,
      //  the map drawn under it (#2018).
      {
        const counting = new GameScope(),
          asked = new Map<string, number>(),
          asks = (draw: () => void): [number, number] => {
            asked.clear();
            draw();

            return [asked.size, Math.max(...asked.values())];
          };

        counting.register(cityTileActions, 'fixtureCount', {
          order: 0,
          action: (tile) => {
            asked.set(tile.id, (asked.get(tile.id) ?? 0) + 1);

            return null;
          },
        });

        expect(
          'what a plugin offers for a tile is asked once for each drawing: of the map, of the buttons alone, and of the screen with both',
          [
            asks(() => drawn(held)),
            asks(() => renderMapSquares(held, transport)),
            asks(() =>
              modernCityLayout.render(held, {
                portal: isoPortal,
                onMap: { show: () => true, release: () => {} },
                transport,
                readOnly: false,
                closesWithScreen: <Open>(opened: Open): Open => opened,
              } as unknown as Parameters<typeof modernCityLayout.render>[1])
            ),
          ],
          [1, 2, 3].map(() => [21 + ring.length, 1])
        );
        counting.dispose();
      }

      // The mark kept from one asking is the one on the button, so its yields' icons reach it as they arrive (#2018).
      {
        const { shownAtURL } = assetStore,
          offers = new Map();

        assetStore.shownAtURL = (path) => Promise.resolve(path);

        const marks = [
          drawn(held).map,
          renderMapSquares(held, transport, offers).element,
          // Drawn a second time from the same offers: each its own.
          renderMapSquares(held, transport, offers).element,
        ].map((map) => map.querySelector('.city-square-mark')!);

        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(
          "a tile's mark has its yield's icon once it arrives, on every button it's put on",
          marks.map((mark) => mark.querySelector('img') !== null),
          [true, true, true]
        );
        assetStore.shownAtURL = shownAtURL;
      }

      scope.dispose();

      expect(
        'once the game is left, the city map is as it was',
        drawn(held).buttons.length,
        21
      );

      // A plugin that marks one of the city's own tiles, and shows nothing beyond them (#1976): that tile shaded as
      //  any marked tile is, the rest of its own not at all, on its own map and opened on the map alike.
      const ownScope = new GameScope(),
        [, markedOwn] = held.tiles.filter(({ id }) => id !== held.tile.id);

      ownScope.register(cityTileActions, 'fixtureOwnMark', {
        order: 1,
        action: (tile) =>
          tile.id === markedOwn!.id
            ? {
                enabled: true,
                label: 'Buy for 20 Gold',
                mark: `${yieldMark('Gold')}20`,
                run: () => {},
              }
            : null,
      });

      const ownZones = cityMapZones(held, [], { transport }),
        ownMap = drawn(held),
        ownSquares = renderMapSquares(held, transport).squares,
        squareOf = (id: string) =>
          ownSquares.find(
            ({ x, y }) =>
              held.tiles.find((tile) => tile.id === id)!.x === x &&
              held.tiles.find((tile) => tile.id === id)!.y === y
          )!;

      expect(
        "a marked tile of the city's own is shaded as any marked tile is, the rest of its own not, shading drawn with nothing beyond",
        [
          ownZones.get(markedOwn!.id),
          held.tiles
            .filter(({ id }) => id !== markedOwn!.id)
            .every(({ id }) => ownZones.get(id) === 0),
          ownMap.shaded,
          squareOf(markedOwn!.id).shade,
          squareOf(held.tile.id).shade,
        ],
        [0.3, true, true, 0.3, 0]
      );

      ownScope.dispose();

      // Tiles of the city's own a plugin says it can't work (#1976), one with why and one without: said so, shaded as
      //  those beyond are, and a click on one works nothing; one that isn't the city's own, and a reason that isn't
      //  words, are left out, the second logged.
      const unusableScope = new GameScope(),
        [, heldElsewhere, unreached] = held.tiles.filter(
          ({ id }) =>
            id !== held.tile.id &&
            !held.tilesWorked.some((worked) => worked.id === id)
        ),
        unusableLogged: string[] = [],
        unusableError = console.error;

      unusableScope.register(cityMapExtents, 'fixtureUnusable', {
        order: 1,
        tiles: () => [],
        unusable: () => [
          // Its reason may mark a yield, which its label and tooltip say without.
          {
            x: heldElsewhere!.x,
            y: heldElsewhere!.y,
            reason: `held by ${yieldMark('Culture')}Kish`,
          },
          { x: unreached!.x, y: unreached!.y },
          // Not one of the city's own.
          { x: ring[0]!.x, y: ring[0]!.y, reason: 'far away' },
        ],
      });
      unusableScope.register(cityMapExtents, 'fixtureBadUnusable', {
        order: 2,
        tiles: () => [],
        unusable: () => [{ x: 0, y: 0, reason: 5 }] as never,
      });

      console.error = (...args: unknown[]) =>
        unusableLogged.push(String(args[0]));

      let unusableMap: ReturnType<typeof drawn>,
        unusableZones: Map<string, number>,
        unusableSquares: CitySquare[];

      try {
        unusableMap = drawn(held);
        unusableZones = cityMapZones(held, [], { transport });
        unusableSquares = renderMapSquares(held, transport).squares;
      } finally {
        console.error = unusableError;
      }

      const unusableButton = (tile: { x: number; y: number }) =>
          unusableMap.buttons.find(
            ({ dataset }) =>
              dataset.worldX === String(tile.x) &&
              dataset.worldY === String(tile.y)
          )!,
        unusableSquare = (tile: { x: number; y: number }) =>
          unusableSquares.find(({ x, y }) => x === tile.x && y === tile.y)!;

      sent = [];
      click(unusableButton(heldElsewhere!));
      click(unusableButton(unreached!));

      expect(
        "a tile of the city's own a plugin says it can't work is said so, with why, shaded as beyond, and a click works nothing",
        [
          [heldElsewhere!, unreached!].map(
            (tile) => unusableButton(tile).dataset.state
          ),
          unusableButton(heldElsewhere!)
            .getAttribute('aria-label')!
            .split('. ')[0]!
            .split(', ')
            .slice(-1)[0],
          unusableButton(unreached!)
            .getAttribute('aria-label')!
            .includes("can't be worked."),
          unusableButton(heldElsewhere!).title ===
            unusableButton(heldElsewhere!).getAttribute('aria-label'),
          unusableButton(heldElsewhere!).getAttribute('aria-disabled'),
          sent.map(({ name }) => name),
          [heldElsewhere!, unreached!].map(({ id }) => unusableZones.get(id)),
          held.tiles
            .filter(
              ({ id }) => id !== heldElsewhere!.id && id !== unreached!.id
            )
            .every(({ id }) => unusableZones.get(id) === 0),
          unusableMap.shaded,
          [heldElsewhere!, unreached!].map((tile) => [
            unusableSquare(tile).button.dataset.state,
            unusableSquare(tile).shade,
          ]),
          unusableMap.buttons.filter(
            ({ dataset }) => dataset.state === 'unusable'
          ).length,
          unusableLogged.some((line) => line.includes('fixtureBadUnusable')),
        ],
        [
          ['unusable', 'unusable'],
          "can't be worked: held by Kish",
          true,
          true,
          'true',
          [],
          [0.5, 0.5],
          true,
          true,
          [
            ['unusable', 0.5],
            ['unusable', 0.5],
          ],
          2,
          true,
        ]
      );

      unusableScope.dispose();

      // As plugins give them: only the city's own tiles, the first entry's word for a tile kept, a reason trimmed, and
      //  one that's only spaces no reason. One the city works stays worked, shaded as its own. One with an action that
      //  can be done now, such as buying it, takes a click for that, and one that can't be done now says its price and
      //  why, and takes none.
      const givenScope = new GameScope(),
        [, buyable, unaffordable, worked] = held.tiles.filter(
          ({ id }) =>
            id !== held.tile.id &&
            !held.tilesWorked.some((tile) => tile.id === id)
        ) as [unknown, PlayerTile, PlayerTile, PlayerTile],
        // The city, working one more tile.
        working = {
          ...held,
          tilesWorked: [...held.tilesWorked, worked],
        } as CityData,
        givenRan: string[] = [];

      givenScope.register(cityMapExtents, 'fixtureFirst', {
        order: 1,
        tiles: () => [],
        unusable: () => [
          { x: buyable!.x, y: buyable!.y, reason: '  held by Kish  ' },
          { x: ring[0]!.x, y: ring[0]!.y, reason: 'far away' },
          { x: worked.x, y: worked.y },
        ],
      });
      givenScope.register(cityMapExtents, 'fixtureSecond', {
        order: 2,
        tiles: () => [],
        unusable: () => [
          { x: buyable!.x, y: buyable!.y, reason: 'later' },
          { x: unaffordable!.x, y: unaffordable!.y, reason: '   ' },
        ],
      });
      givenScope.register(cityTileActions, 'fixtureBuyOwn', {
        order: 0,
        action: (tile) =>
          tile.id === buyable!.id
            ? {
                enabled: true,
                label: 'Buy for 50 Gold',
                run: () => givenRan.push('buyable'),
              }
            : tile.id === unaffordable!.id
            ? {
                enabled: false,
                label: 'Buy for 60 Gold',
                reason: 'you have 10 Gold',
                mark: '60',
                run: () => givenRan.push('unaffordable'),
              }
            : null,
      });

      const givenMap = drawn(working),
        givenZones = cityMapZones(working, [], { transport }),
        givenButton = (tile: { x: number; y: number }) =>
          givenMap.buttons.find(
            ({ dataset }) =>
              dataset.worldX === String(tile.x) &&
              dataset.worldY === String(tile.y)
          )!;

      sent = [];
      click(givenButton(buyable!));
      click(givenButton(unaffordable!));

      expect(
        "plugins' unusable tiles: only the city's own, the first word kept and trimmed, a worked one left worked, and one with an action done by a click where it can be",
        [
          [...cityMapUnusable(working)],
          [buyable!, unaffordable!, worked].map(
            (tile) => givenButton(tile).dataset.state
          ),
          [buyable!, unaffordable!, worked].map((tile) =>
            givenButton(tile).getAttribute('aria-disabled')
          ),
          givenButton(unaffordable!)
            .getAttribute('aria-label')!
            .split('. ')[0]!
            .endsWith(", can't be worked"),
          givenButton(unaffordable!)
            .getAttribute('aria-label')!
            .endsWith('. Buy for 60 Gold: you have 10 Gold'),
          givenButton(unaffordable!).title,
          givenRan,
          sent.map(({ name }) => name),
          [buyable!, unaffordable!, worked].map(({ id }) => givenZones.get(id)),
        ],
        [
          [
            [`${buyable!.x},${buyable!.y}`, 'held by Kish'],
            [`${worked.x},${worked.y}`, null],
            [`${unaffordable!.x},${unaffordable!.y}`, null],
          ],
          ['unusable', 'unusable', 'worked'],
          [null, 'true', null],
          true,
          true,
          'Buy for 60 Gold: you have 10 Gold',
          ['buyable'],
          [],
          [0.5, 0.3, 0],
        ]
      );

      givenScope.dispose();

      let refused = false;

      try {
        new GameScope().register(cityMapExtents, 'fixtureNotAFunction', {
          order: 1,
          tiles: () => [],
          unusable: 5,
        } as never);
      } catch {
        refused = true;
      }

      expect(
        "a city map extent whose unusable tiles aren't a function is refused",
        refused,
        true
      );
    }
  }

  // The classic layout, given to `City` as the classic interface's slot gives it (#861).
  const plain = new City(cityData('City-E', 'Lagash'), portal, transport, {
    layout: classicCityLayout,
  });

  expect(
    'given the classic layout, City draws it',
    plain.hasClass(`${classicCityLayout.window.classes}`),
    true
  );

  plain.close();

  // The city's map at a zoom between two whole scales (#1102): the map is drawn at the one above, shown smaller.
  {
    const mapOf = (layout: typeof classicCityLayout, zoom: number) => {
        const window = new City(
            cityData('City-F', 'Ur'),
            { ...portal, zoom: () => zoom } as Portal,
            transport,
            { layout }
          ),
          canvas = window
            .element()
            .querySelector('.city-map canvas') as HTMLCanvasElement,
          found: [number, string] = [canvas.width, canvas.style.width];

        window.close();

        return found;
      },
      [width] = mapOf(classicCityLayout, 1),
      [, shown] = mapOf(modernCityLayout, 1);

    expect(
      "the classic screen's map, shown at its own size, is drawn at the zoom down to a whole scale, not the map's scale above it",
      [
        mapOf(classicCityLayout, 1.4),
        mapOf(classicCityLayout, 2.5),
        mapOf(classicCityLayout, 2),
      ],
      [
        [width, ''],
        [width * 2, ''],
        [width * 2, ''],
      ]
    );

    expect(
      "the modern screen's is drawn at the map's scale and shown at its zoom (#1224), at least twice its size",
      [
        mapOf(modernCityLayout, 1.4),
        mapOf(modernCityLayout, 2.5),
        mapOf(modernCityLayout, 3),
      ],
      [
        [width * 2, shown],
        [width * 3, `${width * 2.5}px`],
        [width * 3, `${width * 3}px`],
      ]
    );
  }

  // The city's map is drawn with the art for the world's grid as it is then: other art chosen mid-game (#1118), whose
  //  tiles are another size, has it sized by them.
  {
    installTilesets({});

    const tileSizes = ['', 'civ1-pixelart', ''].map((id) => {
      let given: unknown;

      chooseMapTileset('square', id);
      renderMap(
        portal,
        cityData('City-H', 'Kish'),
        transport,
        false,
        (...args) => {
          given = args[3]?.tileSize;

          return new Portal(...args);
        }
      );

      return given;
    });

    expect("the city's map has the tiles of the art chosen", tileSizes, [
      { width: 16, height: 16 },
      { width: 32, height: 32 },
      { width: 16, height: 16 },
    ]);
  }

  // A region of the city map's shading drawn again, as a scroll would have it, is one drawing of the whole, kept to the
  //  region (#2018): where tiles are squares, and where they overlap, as the isometric grid's diamonds do.
  {
    const drawings = ['square', 'staggered-iso'].map((topologyId) => {
      const tiles = Array.from({ length: 16 }, (_, index) => ({
          id: `Tile-${index}`,
          x: index % 4,
          y: Math.floor(index / 4),
        })) as unknown as PlayerTile[],
        world = new World({
          width: 4,
          height: 4,
          tiles,
          topologyId,
        } as any),
        layer = new CityMapShade(
          world,
          1,
          nativeTileSize(mapTileset(topologyId))
        ),
        render = layer.render.bind(layer);
      let drawn = 0;

      layer.render(tiles);
      layer.render = (given) => {
        drawn++;
        render(given);
      };
      (layer as unknown as { renderRegion(rect: object): void }).renderRegion({
        x: 0,
        y: 0,
        width: 32,
        height: 32,
      });

      return drawn;
    });

    expect(
      "a region of the city map's shading drawn again draws the whole once, whatever the grid",
      drawings,
      [1, 1]
    );
  }

  // A plugin's marks' icons shown or hidden with a city's screen open (#2160) has it drawn again, in either interface,
  //  and no longer once it's closed.
  {
    const counted = [classicCityLayout, modernCityLayout].map((layout) => {
      const scope = new GameScope();
      let renders = 0;

      const open = () =>
          new City(cityData('City-I', 'Ur'), portal, transport, {
            layout: {
              render: (city, context) => {
                renders++;

                return layout.render(city, context);
              },
              window: layout.window,
            },
          }),
        unmarked = open();

      toggleTileIcons();

      const withoutMarks = renders;

      unmarked.close();
      scope.register(tileMarks, 'fixtureMark', { order: 1, mark: () => null });

      const window = open(),
        opened = renders;

      toggleTileIcons();

      const changed = renders;

      window.close();
      toggleTileIcons();

      const closed = renders;

      toggleTileIcons();
      scope.dispose();

      return [withoutMarks, opened, changed, closed];
    });

    expect(
      "a city's screen is drawn again as the marks' icons are shown or hidden, where there are marks, and not once closed",
      counted,
      [
        [1, 2, 3, 3],
        [1, 2, 3, 3],
      ]
    );
  }

  // A game's plugin's sections (#166): drawn in their column under the modern layout, under the details under the
  //  classic one, with their heading as text; one with nothing to show, or that fails, left out; all gone when the
  //  game is left.
  {
    const scope = new GameScope(),
      drawn = (layout: typeof classicCityLayout) => {
        const window = new City(
            cityData('City-G', 'Nineveh'),
            portal,
            transport,
            {
              layout,
            }
          ),
          element = window.element(),
          found = Array.from(
            element.querySelectorAll<HTMLElement>('[data-city-section]')
          ).map(
            (section) =>
              `${section.dataset.citySection}:${
                section.parentElement!.className.split(' ')[0]
              }:${section.querySelector('h3, header')!.textContent}:${
                section.querySelector('.fixture-content')?.textContent
              }`
          );

        window.close();

        return found;
      };

    scope.register(citySections, 'fixtureFaith', {
      column: 'yields',
      order: 2,
      title: () => 'Faith & <b>belief</b>',
      render: (city) => s(`<p class="fixture-content">${city.name.length}</p>`),
    });
    scope.register(citySections, 'fixtureHoly', {
      column: 'production',
      order: 1,
      title: () => 'Holy sites',
      // Given all the screen's own context, which the type says too.
      render: (_, { rename, changeSpecialist, portal: map }) =>
        s(
          `<p class="fixture-content">${
            typeof rename === 'function' &&
            typeof changeSpecialist === 'function' &&
            map === portal
              ? 'none'
              : 'no context'
          }</p>`
        ),
    });
    scope.register(citySections, 'fixtureFirst', {
      column: 'yields',
      order: 1,
      title: () => 'First',
      render: () => s('<p class="fixture-content">1</p>'),
    });
    scope.register(citySections, 'fixtureNothing', {
      column: 'yields',
      order: 3,
      title: () => 'Nothing',
      render: () => null,
    });
    scope.register(citySections, 'fixtureBroken', {
      column: 'production',
      order: 0,
      title: () => 'Broken',
      render: () => {
        throw new Error('broken');
      },
    });

    const { error } = console,
      errors: string[] = [];

    console.error = (...args: unknown[]) => errors.push(args.join(' '));

    let modern: string[], classic: string[];

    try {
      modern = drawn(modernCityLayout);
      classic = drawn(classicCityLayout);
    } finally {
      console.error = error;
    }

    expect(
      "the modern screen draws a plugin's sections in their column, in order, the heading as text",
      modern,
      [
        'fixtureFirst:ui-city-left:First:1',
        'fixtureFaith:ui-city-left:Faith & <b>belief</b>:7',
        'fixtureHoly:ui-city-right:Holy sites:none',
      ]
    );
    expect(
      'the classic screen draws them under its details, in order',
      classic,
      [
        'fixtureHoly:info:Holy sites:none',
        'fixtureFirst:info:First:1',
        'fixtureFaith:info:Faith & <b>belief</b>:7',
      ]
    );
    expect(
      'a section that fails is said, under each layout, and left out',
      errors.filter((line) => line.includes('fixtureBroken')).length,
      2
    );

    let refused = 0;

    for (const bad of [
      { column: 'left', order: 1, title: () => '', render: () => null },
      { column: 'yields', order: NaN, title: () => '', render: () => null },
      { column: 'yields', order: 1, render: () => null },
    ]) {
      try {
        scope.register(
          citySections,
          `fixtureBad${refused}`,
          bad as unknown as CitySection
        );
      } catch {
        refused++;
      }
    }

    expect('a section with no column, order or title is refused', refused, 3);

    scope.dispose();

    expect(
      "leaving the game takes the plugin's sections out",
      [drawn(modernCityLayout), drawn(classicCityLayout)],
      [[], []]
    );
  }

  // A plugin's section that's data (#2184), drawn under both layouts: its words as text, a name with an entry as a link
  //  to it, and a command that does it, or asks first; none of its commands in a city that can't be changed.
  {
    const scope = new GameScope(),
      { error } = console,
      errors: string[] = [];

    scope.register(citySections, 'fixtureData', {
      column: 'yields',
      order: 1,
      title: () => 'Data',
      lines: (city) => [
        { kind: 'heading', text: 'Of <b>old</b>' },
        { kind: 'text', text: 'A & B', picture: { yield: 'FixtureFaith' } },
        {
          kind: 'fact',
          label: 'Follows',
          value: '<i>Temple</i>',
          entry: { name: 'Temple', kinds: ['building'] },
        },
        { kind: 'list', items: ['One', '<u>Two</u>'] },
        { kind: 'checks', items: [{ text: '<s>Three</s>', done: true }] },
        {
          kind: 'command',
          label: 'Do & be',
          run: () => did.push(`did ${city.name}`),
        },
        {
          kind: 'command',
          label: 'Buy',
          confirm: { title: 'Buy <b>it</b>?', body: 'For <b>5</b>' },
          run: () => did.push('bought'),
        },
        {
          kind: 'command',
          label: 'Not now',
          disabled: true,
          run: () => did.push('never'),
        },
      ],
    });
    scope.register(citySections, 'fixtureBadLine', {
      column: 'yields',
      order: 2,
      title: () => 'Bad',
      lines: () => [{ kind: 'song' } as never],
    });

    const did: string[] = [];

    console.error = (...args: unknown[]) => errors.push(args.join(' '));

    try {
      for (const [name, layout] of [
        ['modern', modernCityLayout],
        ['classic', classicCityLayout],
      ] as [string, typeof classicCityLayout][]) {
        const window = new City(
            cityData('City-G', 'Nineveh'),
            portal,
            transport,
            { layout }
          ),
          shown = window.element().querySelector('.shown-lines')!,
          [act, buy, not] = Array.from(
            shown.querySelectorAll<HTMLButtonElement>('button:not(.entry-link)')
          );

        act!.click();

        // Asked, and the city lost before it's answered: the question goes with the screen.
        const isOpen = (): boolean =>
            Array.from(document.querySelectorAll('dialog.window')).some(
              (dialog) => dialog.textContent?.includes('For <b>5</b>')
            ),
          lost = new City(cityData('City-L', 'Lagash'), portal, transport, {
            layout,
          }),
          asks = Array.from(
            lost
              .element()
              .querySelectorAll<HTMLButtonElement>('.shown-lines button')
          ).find(({ textContent }) => textContent === 'Buy');

        asks!.click();

        const wasOpen = isOpen();

        lost.close();
        expect(
          `a command's question closes with the ${name} screen`,
          [wasOpen, isOpen()],
          [true, false]
        );
        buy!.click();

        const question = Array.from(
          document.querySelectorAll('dialog.window')
        ).find((dialog) => dialog.textContent?.includes('For <b>5</b>'));

        did.push(
          question?.querySelector('h3')?.textContent?.trim() ?? 'not asked'
        );
        Array.from(question?.querySelectorAll('footer button') ?? [])
          .slice(0, 1)
          .forEach((ok) => (ok as HTMLElement).click());

        expect(
          `the ${name} screen draws a section's lines, as text`,
          [
            shown.querySelector('h4')?.textContent,
            shown.querySelector('p')?.textContent,
            shown.querySelector('.shown-fact')?.textContent,
            shown.querySelector('.entry-link')?.textContent,
            Array.from(shown.querySelectorAll('li')).map(
              ({ textContent }) => textContent
            ),
            [act, buy, not].map((command) => command?.textContent),
            not?.disabled,
          ],
          [
            'Of <b>old</b>',
            'F A & B',
            'Follows <i>Temple</i>',
            '<i>Temple</i>',
            ['One', '<u>Two</u>', '<s>Three</s>'],
            ['Do & be', 'Buy', 'Not now'],
            true,
          ]
        );
        expect(
          `the ${name} screen names a yield's picture on hover and to a screen reader, as it may stand by an amount alone`,
          ((icon) => [
            icon?.title,
            icon?.getAttribute('aria-label'),
            icon?.getAttribute('role'),
            icon?.hasAttribute('aria-hidden'),
          ])(shown.querySelector<HTMLElement>('p .yield-icon')),
          ['FixtureFaith', 'FixtureFaith', 'img', false]
        );
        expect(
          `the keyboard is only moved onto a command that asks first, and a section with a bad line is left out (${name})`,
          [
            [act, buy].map((command) =>
              command!.hasAttribute('data-destructive')
            ),
            window
              .element()
              .querySelectorAll('[data-city-section=fixtureBadLine]').length,
          ],
          [[true, false], 0]
        );
        expect(
          `its commands do what they say, once the player has agreed (${name})`,
          did.splice(0),
          ['did Nineveh', 'Buy <b>it</b>?', 'bought']
        );
        window.close();

        const rival = new City(
          cityData('City-G', 'Nineveh'),
          portal,
          transport,
          { layout, readOnly: true }
        );

        expect(
          `a city that can't be changed has none of them (${name})`,
          [
            rival.element().querySelectorAll('.shown-lines li').length,
            rival
              .element()
              .querySelectorAll('.shown-lines button:not(.entry-link)').length,
          ],
          [3, 0]
        );
        rival.close();
      }
    } finally {
      console.error = error;
    }

    expect(
      'a line that isn’t one is said, and its section left out',
      errors.filter((line) => line.includes('fixtureBadLine')).length,
      // Once for each screen opened: three in each layout.
      6
    );

    scope.dispose();
  }

  // A plugin's meter (#2184): a bar of its yield's, then its figures, as the food and production meters are; with no
  //  capacity, or one of 0, no bar, only the amount and what each turn adds.
  {
    const scope = new GameScope();

    scope.register(citySections, 'fixtureProgress', {
      column: 'yields',
      order: 1,
      title: () => 'Meter',
      lines: () => [
        {
          kind: 'progress',
          label: 'Towards <b>one</b>',
          yield: 'FixtureFaith',
          stored: 30,
          capacity: 100,
          perTurn: 5,
        },
        {
          kind: 'progress',
          label: 'Open',
          yield: 'FixtureFaith',
          stored: 12.5,
          capacity: null,
          perTurn: 0,
        },
        {
          kind: 'progress',
          label: 'Nothing',
          yield: 'FixtureFaith',
          stored: 4,
          capacity: 0,
          perTurn: 1,
        },
      ],
    });

    for (const [name, layout] of [
      ['modern', modernCityLayout],
      ['classic', classicCityLayout],
    ] as [string, typeof classicCityLayout][]) {
      const window = new City(
          cityData('City-G', 'Nineveh'),
          portal,
          transport,
          { layout }
        ),
        [meter, open, nothing] = Array.from(
          window.element().querySelectorAll<HTMLElement>('.shown-progress')
        ),
        bar = meter?.querySelector<HTMLElement>('.progress-bar');

      expect(
        `the ${name} screen draws a plugin's meter as a bar with its figures`,
        [
          meter?.querySelector('.shown-label')?.textContent,
          bar?.dataset.yield,
          bar?.querySelector<HTMLElement>('.fill')?.style.width,
          bar?.querySelector<HTMLElement>('.next')?.style.width,
          meter?.querySelector('.stored')?.textContent?.replace(/\s+/g, ' '),
          meter?.querySelector('.per-turn')?.textContent,
          meter?.querySelector('.turns')?.textContent,
          open?.querySelector('.progress-bar'),
          open?.querySelector('.stored')?.textContent?.replace(/\s+/g, ' '),
          open?.querySelector('.turns'),
          nothing?.querySelector('.progress-bar'),
          nothing?.querySelector('.stored')?.textContent?.replace(/\s+/g, ' '),
          nothing?.querySelector('.turns'),
        ],
        [
          'Towards <b>one</b>',
          'FixtureFaith',
          '30%',
          '5%',
          'FixtureFaith: F30 / 100',
          '+5 / turn',
          '14 turns',
          null,
          'FixtureFaith: F12.5',
          null,
          null,
          'FixtureFaith: F4',
          null,
        ]
      );
      window.close();
    }

    scope.dispose();
  }

  // A game's plugin's yield (#1820): a row of its own in its place under both layouts, with its icon, or its initial
  //  where it has none; gone, and shown by name with the others the screen has no row for, once the game is left.
  {
    const scope = new GameScope(),
      city = () =>
        ({
          ...cityData('City-H', 'Babylon'),
          yields: [
            ...cityData('City-H', 'Babylon').yields,
            { _: 'FixtureFaith', __: ['FixtureFaith', 'Yield'], value: 3 },
            { _: 'FixtureZeal', __: ['FixtureZeal', 'Yield'], value: 2 },
          ],
        } as CityData),
      shown = (layout: typeof classicCityLayout) => {
        const window = new City(city(), portal, transport, { layout }),
          element = window.element(),
          found = [
            Array.from(element.querySelectorAll<HTMLElement>('.yield-row')).map(
              ({ dataset }) => dataset.yield
            ),
            Array.from(
              element.querySelectorAll('.yield-row .yield-initial')
            ).map((initial) => initial.textContent),
            Array.from(element.querySelectorAll('.other-yield')).map(
              (other) => other.firstElementChild!.textContent
            ),
          ];

        window.close();

        return found;
      };

    scope.register(yieldKinds, 'FixtureFaith', { order: 55, row: true });
    scope.register(yieldKinds, 'FixtureZeal', { order: 65, row: true });

    const rows = [
      'Food',
      'Production',
      'Trade',
      'Luxuries',
      'Gold',
      'FixtureFaith',
      'Research',
      'FixtureZeal',
    ];

    expect(
      "a plugin's yields have rows in their places, with their initials for icons, under both layouts",
      [shown(modernCityLayout), shown(classicCityLayout)],
      [
        [rows, ['F', 'F'], []],
        [rows, ['F', 'F'], []],
      ]
    );

    let refused = false;

    try {
      scope.register(yieldKinds, 'Fixture"Bad', { order: 1, row: true });
    } catch {
      refused = true;
    }

    expect("a yield that isn't named as a class is refused", refused, true);

    scope.dispose();

    expect(
      'once the game is left, they are shown by name with the yields the screen has no row for',
      shown(modernCityLayout)[2],
      ['FixtureFaith', 'FixtureZeal']
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL cityLayout (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS cityLayout (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL cityLayout: ${error.stack ?? error}\n`);
  process.exit(1);
});
