// The open city screen's own handling of keys, clicks and updates (#484), with the real `City` window built under
//  linkedom: Enter on a focused button doesn't close the screen; a second specialist change before the city is updated
//  is not sent, naming a specialist the city no longer has; an update doesn't take the focus from a window open over
//  the screen, nor a change to the player's gold alone from anywhere but the screen itself; and the production picker
//  opens once however often it is asked for while the worker answers, and not at all once the screen has closed. The
//  production action's picker opens once too.
// The turns the screen says growth or production will take (#489): never, for a city with nothing to spare or short.
// The food and shield meters (#686, #687): the stored part, next turn's part or a shortfall's, no more than the cost,
//  and the shields kept for the next item when none is chosen.
// The yields (#719): a row each, drawn to one scale, with what's used, spare and short, and said in words.
// Why the production picker has opened (#716): the item finished or no longer buildable, a new or captured city, or
//  nothing for a reason it has no words for, or one an older save doesn't know.
// Each screen opens through `openCity`, so it has the classic interface's layout, the one this suite pins.
// Updates reach the screen as they do in the game: collected into the shared `DataChanges` instance and `notify`d.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/grids';
import './lib/artPacks';

import openCityScreen, {
  CityScreen,
  cityScreen,
} from '@civ-clone/ui-client/lib/openCity';
import {
  Choices,
  choices,
  openCityBuild,
  openUnitSelection,
} from '@civ-clone/ui-client/lib/choices';
import modern from '@civ-clone/ui-interface-modern/manifest.json';
import {
  applyInterface,
  registerInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import { City as CityData, GameData } from '@civ-clone/ui-protocol/types';
import i18next from 'i18next';
import ActionWindow from '@civ-clone/ui-component-window/ActionWindow';
import Window from '@civ-clone/ui-component-window/Window';
import City from '@civ-clone/ui-city/components/City';
import openCity from './lib/openCity';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/builtInActions';
import progressBar from '@civ-clone/ui-component-progress-bar/ProgressBar';
import { turnsLeft } from '@civ-clone/ui-city/components/lib/cityYields';
import Portal from '@civ-clone/ui-map/components/Portal';
import Transport from '@civ-clone/ui-client/Transport';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL cityWindow: stopped after ${checks} checks, before the end\n`
    );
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

// Nor does it select a field's text.
(globalThis as any).HTMLInputElement.prototype.select = () => {};

// No assets: the citizens and the action's button are drawn without their images.
assetStore.firstImported = () => new Promise(() => {});
assetStore.get = () => new Promise(() => {});
assetStore.shownAtURL = () => new Promise(() => {});
assetStore.spriteURL = () => new Promise(() => {});

// linkedom has no focus: what has it is set by hand.
let focused: Element | null = document.body;

Object.defineProperty(document, 'activeElement', {
  configurable: true,
  get: () => focused,
});

const player = {
    id: 'Player-1',
    civilization: {
      _: 'Babylonian',
      attributes: [{ name: 'colors', value: ['#ffffff', '#000000'] }],
    },
    world: { width: 10, height: 10, tiles: [] },
    treasuries: [{ id: 'Treasury-1', yield: { _: 'Gold' }, value: 10 }],
    government: { _: 'Despotism' },
  },
  // A city of size 4 with two entertainers, as the screen reads it.
  cityData = (specialistIds: string[]): CityData => {
    const city = {
      _: 'City',
      id: 'City-1',
      name: 'Babylon',
      originalPlayer: player,
      player,
      tile: { x: 2, y: 2, units: [] },
      tiles: [],
      tilesWorked: [],
      units: [],
      improvements: [],
      yields: [],
      specialists: specialistIds.map((id) => ({ _: 'Entertainer', id })),
      build: {
        id: 'CityBuild-1',
        building: null,
        auto: false,
        progress: { value: 0 },
        cost: { value: 0 },
        spendCost: [],
      },
      growth: {
        id: 'CityGrowth-1',
        progress: { value: 0 },
        cost: { value: 20 },
        size: 4,
      },
      tradeRoutes: [],
    };

    return Object.assign(city, {
      build: { ...city.build, city },
    }) as unknown as CityData;
  },
  // The city as an update leaves it, drawn on the next render: one of the city's own, or one to the player's gold alone.
  update = (city: CityData, changedIds: string[] = [city.id]): void => {
    dataChanges.collect(changedIds);
    dataChanges.notify({ player: { cities: [city] } } as unknown as GameData);
  };

const portal = {
  emit: () => {},
  zoom: () => 1,
  tileSize: () => ({ width: 16, height: 16 }),
} as unknown as Portal;

// What was sent, and the `CityBuildAvailable` requests, answered when the test says.
let sent: Array<{ name: string; id: string }> = [],
  requests: Array<(available: unknown[]) => void> = [];

const transport = {
  send: (_: string, action: { name: string; id: string }) => sent.push(action),
  request: () => new Promise((resolve) => requests.push(resolve as () => void)),
} as unknown as Transport;

const key = (element: Element, key: string, target: Element = element) => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
    );
  },
  windows = (): number => document.querySelectorAll('dialog.window').length,
  settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const run = async (): Promise<void> => {
  await i18next.init({ lng: 'en', resources: {} });

  // Enter on a focused button.

  let screen = openCity(cityData(['S-1', 'S-2']), portal, transport);

  const button = screen.element().querySelector('div.build button')!;

  key(screen.element(), 'Enter', button);

  expect(
    'Enter on a focused button leaves the screen open',
    screen.element().isConnected,
    true
  );

  key(screen.element(), 'Enter');

  expect('Enter anywhere else closes it', screen.element().isConnected, false);

  screen = openCity(cityData(['S-1', 'S-2']), portal, transport);
  key(
    screen.element(),
    'x',
    screen.element().querySelector('div.build button')!
  );

  expect(
    'X closes it even from a button, which X does not press',
    screen.element().isConnected,
    false
  );

  // A second specialist change before the city is updated.

  sent = [];
  screen = openCity(cityData(['S-1', 'S-2']), portal, transport);

  const specialists = () =>
    screen.element().querySelectorAll('.specialist.clickable');

  specialists()[0].dispatchEvent(new Event('click'));
  specialists()[1].dispatchEvent(new Event('click'));
  key(screen.element(), '1');

  expect('a second change before the city is updated is not sent', sent, [
    { name: 'ChangeSpecialist', id: 'S-1' },
  ]);

  // The first is now a Tax Collector: a new specialist, with a new id.
  update(cityData(['S-3', 'S-2']));
  key(screen.element(), '2');

  expect('once it is, the next change is', sent, [
    { name: 'ChangeSpecialist', id: 'S-1' },
    { name: 'ChangeSpecialist', id: 'S-2' },
  ]);

  // The focus on an update.

  let focusTaken = 0;

  screen.element().focus = () => {
    focusTaken++;
  };

  const picker = document.createElement('dialog'),
    pickerButton = document.createElement('button');

  picker.className = 'window';
  picker.append(pickerButton);
  document.body.append(picker);
  focused = pickerButton;
  update(cityData(['S-3', 'S-4']));

  expect(
    'an update leaves the focus in a window open over the screen',
    focusTaken,
    0
  );

  focused = document.body;
  update(cityData(['S-3', 'S-5']));

  expect('and takes it back from the page', focusTaken, 1);

  // A change to the player's gold alone, which can come at any time: the screen keeps the focus it had, and takes it
  //  from nowhere else, the map or the rest of the page (#503). Each check counts the focus taken by its own update.
  const focusesTaken = (
    focus: Element | null,
    changedIds?: string[]
  ): number => {
    const before = focusTaken;

    focused = focus;
    update(cityData(['S-3', 'S-5']), changedIds);

    return focusTaken - before;
  };

  expect(
    'a change to the gold alone does not take the focus from the page',
    focusesTaken(document.body, ['Treasury-1']),
    0
  );
  // What the keyboard was on inside the screen goes with the redraw: the focus is put on its like in what is drawn
  //  next (#852), not on the screen. A pointer's click focuses a button too, and then the screen takes it, as before.
  const focusOn = HTMLElement.prototype.focus,
    matches = HTMLElement.prototype.matches;
  let byKeyboard = true,
    focusedOn: Element | null = null;

  HTMLElement.prototype.focus = function (this: HTMLElement) {
    focusedOn = this;
  };
  HTMLElement.prototype.matches = function (
    this: HTMLElement,
    selector: string
  ) {
    return selector === ':focus-visible'
      ? byKeyboard
      : matches.call(this, selector);
  };

  const changeButton = (): Element | null =>
    screen.element().querySelector('div.build button');

  expect(
    'a button the keyboard was on is redrawn: the focus goes to the new one, not the screen',
    [
      focusesTaken(changeButton(), ['Treasury-1']),
      focusedOn === changeButton(),
    ],
    [0, true]
  );

  byKeyboard = false;

  expect(
    'but a button a pointer clicked gives it back to the screen, as before',
    focusesTaken(changeButton(), ['Treasury-1']),
    1
  );

  byKeyboard = true;

  // A specialist whose kind changes has a new label: the keyboard stays on the citizen in its place, not on the other
  //  of the two, which still has the old one.
  const citizens = (): Element[] =>
      Array.from(screen.element().querySelectorAll('.specialist.clickable')),
    oneChanged = cityData(['S-3', 'S-5']);

  (oneChanged.specialists[1] as { _: string })._ = 'Taxman';

  focused = citizens()[1];
  update(oneChanged);

  expect(
    'the second of two specialists changed: the focus is on the second, not on the one that still reads the same',
    [citizens().length, focusedOn === citizens()[1]],
    [2, true]
  );

  // Auto turned on: its button reads differently, and is still where the keyboard is.
  const autoButton = (): Element | null =>
      screen.element().querySelector('.build-actions button.auto'),
    onAuto = cityData(['S-3', 'S-5']);

  (onAuto.build as { auto: boolean }).auto = true;

  const autoBefore = autoButton();

  focused = autoBefore;
  update(onAuto);

  expect(
    'a button whose label changed keeps the focus, in its place among its own',
    [
      autoBefore !== null,
      autoButton() !== autoBefore,
      autoButton()?.textContent !== autoBefore?.textContent,
      focusedOn === autoButton(),
    ],
    [true, true, true, true]
  );

  // The production lock (#1815): offered only while the city builds a unit, the only kind of item it can build again, or
  //  is still locked; pressed while it's locked, with a marker beside the build then. A press, or L, sends it.
  const lockButton = (): HTMLButtonElement | null =>
      screen.element().querySelector('.build-actions button.lock'),
    lockMarker = (): Element | null =>
      screen.element().querySelector('.build header .lock-marker'),
    building = (locked: boolean, unit = true): CityData => {
      const city = cityData(['S-3', 'S-5']);

      Object.assign(city.build, {
        building: {
          _: 'BuildItem',
          item: unit
            ? { _: 'Warrior', __: ['Warrior', 'Unit'] }
            : { _: 'Temple', __: ['Temple'] },
        },
        cost: { value: 40 },
        locked,
      });

      return city;
    };

  focused = document.body;
  update(cityData(['S-3', 'S-5']));

  const nothingBuilt = lockButton();

  update(building(false, false));
  sent = [];
  key(screen.element(), 'l');

  const anImprovement = [lockButton(), sent.length];

  update(building(true, false));

  const stillLocked = lockButton() !== null;

  update(building(false));

  const unlocked = [
    lockButton()?.getAttribute('aria-pressed'),
    lockButton()?.getAttribute('aria-label'),
    lockMarker() !== null,
  ];

  sent = [];
  lockButton()?.click();
  key(screen.element(), 'l');

  const pressed = sent.map(({ name, ...rest }) => [name, rest]);

  update(building(true));

  expect(
    'the lock: none while nothing is built, nor for an improvement, where L does nothing, unless it is still locked; for a unit unpressed, named, with no marker, and a press or L locks it; locked, pressed, with the marker',
    [
      nothingBuilt,
      anImprovement,
      stillLocked,
      unlocked,
      pressed,
      lockButton()?.getAttribute('aria-pressed'),
      lockMarker()?.getAttribute('aria-label'),
    ],
    [
      null,
      [null, 0],
      true,
      ['false', 'City.Build.lock', false],
      [
        ['ChangeProduction', { id: 'CityBuild-1', lock: true }],
        ['ChangeProduction', { id: 'CityBuild-1', lock: true }],
      ],
      'true',
      'City.Build.lock-marker',
    ]
  );

  focused = document.body;
  update(cityData(['S-3', 'S-5']));

  HTMLElement.prototype.focus = focusOn;
  HTMLElement.prototype.matches = matches;
  expect(
    'while a change of its own takes it from the page',
    focusesTaken(document.body),
    1
  );

  picker.remove();
  screen.close();

  // The production picker.

  screen = openCity(cityData(['S-1', 'S-2']), portal, transport);

  const before = windows();

  key(screen.element(), 'c');
  key(screen.element(), 'c');

  expect(
    'C pressed twice while the worker answers asks once',
    requests.length,
    1
  );

  requests.shift()!([]);
  await settle();

  expect('and opens one picker', windows() - before, 1);

  document
    .querySelectorAll('dialog.window')
    .forEach((window) => window !== screen.element() && window.remove());

  key(screen.element(), 'c');
  screen.close();
  requests.shift()!([]);
  await settle();

  expect(
    'a picker answered after the screen has closed does not open',
    windows(),
    0
  );

  // The production action's picker.

  const action = { _: 'CityBuild', value: cityData([]).build } as any;

  activatePlayerAction(action, { portal, transport });
  activatePlayerAction(action, { portal, transport });

  expect(
    'the production action asks once, pressed twice while the worker answers',
    requests.length,
    1
  );

  requests.shift()!([]);
  await settle();

  expect('and opens one picker', windows(), 1);

  // Turns to grow or build.

  const food = (...values: number[]) =>
      values.map((value) => ({ _: 'Food', __: ['Food', 'Yield'], value })),
    growth = { progress: { value: 10 }, cost: { value: 30 } } as any;

  expect(
    'a city with 2 Food to spare fills its 20 left in 10 turns',
    turnsLeft(growth, food(6, -4) as any, 'Food'),
    10
  );
  expect(
    'one 2 Food short never does',
    turnsLeft(growth, food(2, -4) as any, 'Food'),
    0
  );
  expect(
    'nor one with nothing to spare',
    turnsLeft(growth, food(4, -4) as any, 'Food'),
    0
  );
  expect(
    'but what progress already covers is done next turn, with nothing to spare',
    turnsLeft(
      { progress: { value: 35 }, cost: { value: 10 } } as any,
      food(4, -4) as any,
      'Food'
    ),
    1
  );

  // A trade route is its city and one Trade icon a point, with the words for a screen reader (#683).
  {
    const city = cityData([]);

    city.tradeRoutes = [{ civilization: 'Babylonian', name: 'Ur', trade: 3 }];

    const tradeScreen = openCity(city, portal, transport),
      route = tradeScreen.element().querySelector('.trade-route');

    expect(
      'a trade route draws a Trade icon a point',
      route?.querySelectorAll('.yield-icon').length,
      3
    );
    expect(
      'and keeps its words for a screen reader',
      route?.querySelector('.visually-hidden')?.textContent,
      'City.trade-route'
    );

    tradeScreen.close();
  }

  // Previous and Next step through the player's cities in the order they're sent, wrapping at either end (#678).
  {
    const named = (id: string, name: string, owner = player): CityData => {
        const city = cityData([]) as any;

        Object.assign(city, {
          id,
          name,
          player: owner,
          originalPlayer: owner,
        });
        city.build = { ...city.build, id: `CityBuild-${id}`, city };
        city.growth = { ...city.growth, id: `CityGrowth-${id}` };

        return city;
      },
      owner = { ...player, cities: [] as CityData[] },
      [first, second, third] = [
        named('City-A', 'Babylon', owner as any),
        named('City-B', 'Ur', owner as any),
        named('City-C', 'Nineveh', owner as any),
      ];

    owner.cities.push(first, second, third);

    const stepping = openCity(first, portal, transport),
      title = () =>
        stepping.element().querySelector(':scope > header > h3')?.textContent,
      click = (selector: string) =>
        stepping
          .element()
          .querySelector(selector)!
          .dispatchEvent(new Event('click'));

    click('.city-actions button.next');

    expect('Next shows the next city', title(), 'Ur');

    key(stepping.element(), 'ArrowRight');

    expect('and so does Right', title(), 'Nineveh');

    key(stepping.element(), 'ArrowRight');

    expect('past the last is the first', title(), 'Babylon');

    key(stepping.element(), 'ArrowLeft');

    expect('and Left before the first is the last', title(), 'Nineveh');

    click('.city-actions button.previous');

    expect('as Previous steps back', title(), 'Ur');

    const arrow = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'ArrowLeft',
    });

    stepping.element().dispatchEvent(arrow);

    expect(
      'the screen keeps the arrow to itself',
      arrow.defaultPrevented,
      true
    );

    // Now on Babylon: an update to Ur, the city left behind, doesn't redraw the screen, and one to Babylon does.
    const updatedUr = named('City-B', 'Ur', owner as any),
      updatedBabylon = named('City-A', 'Babil', owner as any);

    (updatedUr.build as any).building = {
      item: { _: 'Temple', __: ['Temple'] },
    };
    dataChanges.collect(['City-B']);
    dataChanges.notify({ player: owner } as unknown as GameData);

    expect('the city left behind is no longer watched', title(), 'Babylon');

    owner.cities.splice(0, 1, updatedBabylon);
    sent = [];
    dataChanges.collect(['City-A']);
    dataChanges.notify({ player: owner } as unknown as GameData);

    expect(
      'the city stepped to is, and a new name shows at once',
      title(),
      'Babil'
    );

    click('.city-actions button.rename');

    const nameWindow = document.querySelector('.city-name-window')!,
      input = nameWindow.querySelector('input')! as HTMLInputElement;

    expect('Rename fills the box with the name', input.value, 'Babil');
    expect(
      'and allows Civ1’s 12 letters',
      input.getAttribute('maxlength'),
      '12'
    );

    input.value = '  Akkad ';
    key(input, 'Enter');

    expect('Enter sends the name, trimmed, for that city', sent, [
      { name: 'RenameCity', id: 'City-A', cityName: 'Akkad' },
    ]);
    expect(
      'and closes the box',
      document.querySelectorAll('.city-name-window').length,
      0
    );

    // OK pressed with Enter, from the button rather than the field.
    click('.city-actions button.rename');
    (
      document.querySelector('.city-name-window input') as HTMLInputElement
    ).value = 'Uruk';
    key(
      document.querySelector('.city-name-window')!,
      'Enter',
      [...document.querySelectorAll('.city-name-window footer button')][0]
    );

    expect('Enter on OK sends the name too', sent.slice(1), [
      { name: 'RenameCity', id: 'City-A', cityName: 'Uruk' },
    ]);

    sent.splice(1);

    // OK on the name as it was shown is no new name.
    click('.city-actions button.rename');
    key(document.querySelector('.city-name-window input')!, 'Enter');

    expect('the name left as it was sends nothing', sent.length, 1);

    key(stepping.element(), 'ArrowRight');

    sent = [{ name: 'RenameCity', id: 'City-A' }];

    click('.city-actions button.rename');

    const emptied = document.querySelector('.city-name-window input')!;

    (emptied as HTMLInputElement).value = '   ';
    key(emptied, 'Enter');

    expect('an empty name sends nothing', sent.length, 1);

    // A name the player typed is text, not HTML, in the title.
    stepping.close();

    const tagged = openCity(
      named('City-D', '<b>Kish</b>', owner as any),
      portal,
      transport
    );

    expect(
      'a name with < shows as typed',
      tagged.element().querySelector(':scope > header > h3')?.textContent,
      '<b>Kish</b>'
    );

    tagged.close();

    // A single city has nowhere to step to; a rival's city has none of the buttons.
    const alone = openCity(
      named('City-E', 'Lagash', { ...player, cities: [] } as any),
      portal,
      transport
    );

    alone
      .element()
      .querySelector('.city-actions button.next')!
      .dispatchEvent(new Event('click'));
    key(alone.element(), 'ArrowLeft');

    expect(
      'with one city, Next and Left do nothing',
      alone.element().querySelector(':scope > header > h3')?.textContent,
      'Lagash'
    );

    alone.close();

    const rival = openCity(first, portal, transport, { readOnly: true });

    expect(
      'a read-only screen has no city buttons but Show on map (#2272) and Exit (#2003)',
      Array.from(rival.element().querySelectorAll('.city-actions button')).map(
        (button) => button.className
      ),
      ['btn-secondary show-on-map', 'btn-secondary exit']
    );

    // Show on map (#2272): the screen closes, with the city screen it was opened over, but not a question waiting to
    //  be answered, and the map centres on the city shown now, after a step too.
    const centred: number[][] = [];

    (portal as any).setCenter = (x: number, y: number) => centred.push([x, y]);

    rival
      .element()
      .querySelector('.city-actions button.show-on-map')!
      .dispatchEvent(new Event('click'));

    expect(
      "a rival's city is shown on the map too",
      [rival.element().isConnected, centred],
      [false, [[2, 2]]]
    );

    const mapOwner = { ...player, cities: [] as CityData[] },
      [north, south] = [
        named('City-N', 'Nippur', mapOwner as any),
        named('City-S', 'Eridu', mapOwner as any),
      ];

    (north as any).tile = { ...north.tile, x: 3, y: 4 };
    (south as any).tile = { ...south.tile, x: 9, y: 11 };
    mapOwner.cities.push(north, south);

    const question = new ActionWindow('Waiting', 'For an answer'),
      // Talks in the modern interface, which aren't modal (review of #2272).
      talks = new Window('Talks', 'Under way', { classes: 'negotiation' }),
      under = openCity(south, portal, transport),
      over = openCity(north, portal, transport);

    question.display();
    talks.display();

    key(over.element(), 'ArrowRight');

    centred.splice(0);
    over
      .element()
      .querySelector('.city-actions button.show-on-map')!
      .dispatchEvent(new Event('click'));

    expect(
      'Show on map closes the screens, keeps the question, and centres on the city stepped to',
      [
        over.element().isConnected,
        under.element().isConnected,
        question.element().isConnected,
        talks.element().isConnected,
        centred,
      ],
      [false, false, true, true, [[9, 11]]]
    );

    question.close();
    talks.close();
    delete (portal as any).setCenter;
  }

  // A sellable improvement has a Sell button naming what it fetches; one that can't be sold has none (#684).
  {
    const city = cityData([]) as any;

    city.improvements = [
      {
        _: 'Barracks',
        id: 'Improvement-1',
        saleValue: [{ resource: { _: 'Gold' }, value: 40 }],
      },
      { _: 'Palace', id: 'Improvement-2', saleValue: [] },
    ];

    sent = [];

    const selling = openCity(city, portal, transport),
      rows = selling.element().querySelectorAll('.improvements .improvement');

    expect('each improvement has a row', rows.length, 2);
    expect(
      'the sellable one has a Sell button',
      rows[0].querySelector('button.sell')?.textContent,
      'City.SellImprovement.sell'
    );
    expect(
      'the other has none',
      rows[1].querySelectorAll('button.sell').length,
      0
    );

    rows[0].querySelector('button.sell')!.dispatchEvent(new Event('click'));

    expect(
      'Sell asks first',
      [document.querySelectorAll('.confirmationWindow').length, sent],
      [1, []]
    );

    document
      .querySelector('.confirmationWindow footer button')!
      .dispatchEvent(new Event('click'));

    expect(
      'and OK sells it',
      [document.querySelectorAll('.confirmationWindow').length, sent],
      [
        0,
        [
          {
            name: 'SellImprovement',
            id: city.id,
            improvement: 'Improvement-1',
            treasury: city.player.treasuries[0]?.id,
          },
        ],
      ]
    );
    selling.close();
  }

  // The food and shield meters (#686, #687): what's stored, then what next turn brings or a shortfall takes.
  {
    const meterOf = (screen: City, area: string) =>
        screen
          .element()
          .querySelector(`.${area} .progress-bar`) as HTMLElement | null,
      widths = (meter: HTMLElement | null) =>
        meter && {
          fill: (meter.querySelector('.fill') as HTMLElement).style.width,
          next: (meter.querySelector('.next') as HTMLElement).style.width,
          loss: meter.querySelector('.next')!.classList.contains('loss'),
          tick: meter.style.getPropertyValue('--tick'),
        },
      yieldOf = (_: string, value: number) => ({
        _,
        __: [_, 'Yield'],
        value,
      }),
      meterCity = (
        build: object,
        growth: object,
        yields: object[] = []
      ): CityData => {
        const city = cityData([]);

        city.build = { ...city.build, ...build };
        city.growth = { ...city.growth, ...growth };
        city.yields = yields as CityData['yields'];

        return city;
      };

    // The signed figure is the one wording this checks: `+` for a surplus, `-` for a shortfall.
    i18next.addResource(
      'en',
      'translation',
      'City.Progress.per-turn',
      '{{count, number(signDisplay: exceptZero)}} / turn'
    );

    let meters = openCity(
      meterCity(
        {
          building: {
            item: { _: 'Barracks', __: ['Barracks'] },
            cost: { value: 40 },
          },
          progress: { value: 12 },
          cost: { value: 40 },
        },
        { progress: { value: 20 }, cost: { value: 50 }, size: 4 },
        [yieldOf('Food', 5), yieldOf('Production', 4)]
      ),
      portal,
      transport
    );

    expect(
      'the food meter shows the store and next turn’s food',
      widths(meterOf(meters, 'growth')),
      { fill: '40%', next: '10%', loss: false, tick: '20%' }
    );
    expect(
      'the shield meter shows the shields and next turn’s',
      widths(meterOf(meters, 'build')),
      { fill: '30%', next: '10%', loss: false, tick: '25%' }
    );
    expect(
      'the figures name the yield, and say the store, the cost, each turn’s and the turns left',
      [...meters.element().querySelectorAll('.growth .figures > span')].map(
        (span) => [span.className, span.textContent]
      ),
      [
        ['stored', 'Food: Progress.data'],
        ['per-turn', '+5 / turn'],
        ['turns', 'Progress.turns'],
      ]
    );
    meters.close();

    meters = openCity(
      meterCity(
        {
          building: {
            item: { _: 'Pyramids', __: ['Pyramids'] },
            cost: { value: 600 },
          },
          progress: { value: 590 },
          cost: { value: 600 },
        },
        { progress: { value: 70 }, cost: { value: 50 } },
        [yieldOf('Food', 5), yieldOf('Production', 30)]
      ),
      portal,
      transport
    );

    expect(
      'a meter goes no further than the cost, and a large cost has fewer ticks',
      [widths(meterOf(meters, 'growth')), widths(meterOf(meters, 'build'))].map(
        (meter) => meter && [meter.fill, meter.next, meter.tick]
      ),
      [
        ['100%', '0%', '20%'],
        [
          `${(590 / 600) * 100}%`,
          `${(10 / 600) * 100}%`,
          `${(20 / 600) * 100}%`,
        ],
      ]
    );
    meters.close();

    meters = openCity(
      meterCity({}, { progress: { value: 20 }, cost: { value: 40 } }, [
        yieldOf('Food', -4),
      ]),
      portal,
      transport
    );

    expect(
      'a shortfall is taken from the store, in red',
      widths(meterOf(meters, 'growth')),
      { fill: '40%', next: '10%', loss: true, tick: '25%' }
    );
    expect(
      'and its figure is marked as short',
      [...meters.element().querySelectorAll('.growth .per-turn.negative')].map(
        (span) => span.textContent
      ),
      ['-4 / turn']
    );
    meters.close();

    meters = openCity(
      meterCity({ progress: { value: 17 } }, {}),
      portal,
      transport
    );

    expect(
      'with no item, the shields stored are said, with no meter',
      [
        meterOf(meters, 'build'),
        meters.element().querySelector('.build .figures.kept')?.textContent,
      ],
      [null, 'City.Build.stored']
    );
    meters.close();

    meters = openCity(meterCity({}, {}), portal, transport);

    expect(
      'with no item and nothing stored, there is no meter and no line',
      [
        meterOf(meters, 'build'),
        meters.element().querySelectorAll('.build .figures').length,
      ],
      [null, 0]
    );
    meters.close();

    expect(
      'a meter with no countable size is hidden',
      progressBar({
        group: 'Production',
        stored: NaN,
        capacity: Infinity,
        perTurn: 10,
      }).hidden,
      true
    );
  }

  // The yields (#719): a row a group, each bar drawn to the most any row makes or uses, with its figures, and the
  //  pollution as one more row.
  {
    const city = cityData([]),
      yieldOf = (_: string, value: number) => ({ _, __: [_, 'Yield'], value });

    city.yields = [
      yieldOf('Food', 10),
      yieldOf('Food', -12),
      yieldOf('Production', 6),
      yieldOf('Production', -2),
      yieldOf('Trade', 8),
      yieldOf('Luxuries', 2),
      yieldOf('Gold', 3),
      yieldOf('Gold', -1),
      yieldOf('Research', 3),
      yieldOf('Research', -3),
    ] as CityData['yields'];
    (city as { pollution?: number }).pollution = 4;

    // The summaries as the game words them, from its own translations.
    await import('./lib/strings');

    i18next.addResources(
      'en',
      'translation',
      Object.fromEntries(
        [
          'City.Yield.summary',
          'City.Yield.summary_made',
          'City.Yield.summary_short',
        ].map((key) => [key, i18next.getResource('en', 'default', key)])
      )
    );

    const screen = openCity(city, portal, transport),
      rows = [
        ...screen.element().querySelectorAll('.yields-detail .yield-row'),
      ],
      bar = (row: Element) =>
        ['used', 'free', 'deficit'].map(
          (part) =>
            (row.querySelector(`.bar .${part}`) as HTMLElement).style.width
        ),
      figures = (row: Element) =>
        [...row.querySelectorAll('.figures > span')].map(
          (span) => `${span.className} ${span.textContent}`
        );

    expect(
      'a row for each yield, then the pollution',
      rows.map((row) => row.getAttribute('data-yield')),
      [
        'Food',
        'Production',
        'Trade',
        'Luxuries',
        'Gold',
        'Research',
        'Pollution',
      ]
    );
    expect(
      'a city short of food: all it makes is used, and the shortfall is past the end',
      [bar(rows[0]), figures(rows[0])],
      [
        [`${(10 / 12) * 100}%`, '0%', `${(2 / 12) * 100}%`],
        ['total 10', 'net negative -2'],
      ]
    );
    expect(
      'every bar is drawn to the same scale, the most any row makes or uses',
      [bar(rows[1]), bar(rows[6])],
      [
        [`${(2 / 12) * 100}%`, `${(4 / 12) * 100}%`, '0%'],
        ['0%', `${(4 / 12) * 100}%`, '0%'],
      ]
    );
    expect(
      'what is made and the signed spare, or just what is made when none is used',
      [figures(rows[1]), figures(rows[2]), figures(rows[4])],
      [['total 6', 'net +4'], ['net 8'], ['total 3', 'net +2']]
    );
    expect(
      'nothing spare is signed too (#1223), so it reads "3 +0", not "3 0"',
      figures(rows[5]),
      ['total 3', 'net +0']
    );
    expect(
      'a tick for each one, at this size',
      (rows[0].querySelector('.bar') as HTMLElement).style.getPropertyValue(
        '--tick'
      ),
      `${(1 / 12) * 100}%`
    );
    expect(
      'each row is said in words',
      rows
        .slice(0, 3)
        .map((row) => row.querySelector('.visually-hidden')?.textContent),
      [
        'Food: 10, 12 used, 2 short',
        'Production: 6, 2 used, 4 spare',
        'Trade: 8',
      ]
    );

    expect(
      'and given as the row’s tooltip, as text',
      rows[0].getAttribute('title'),
      'Food: 10, 12 used, 2 short'
    );

    screen.close();

    // A larger city's ticks are further apart, and a city that doesn't pollute, or whose pollution isn't a count, has
    //  no pollution row.
    city.yields = [yieldOf('Food', 40)] as CityData['yields'];
    (city as { pollution?: number }).pollution = NaN;

    const large = openCity(city, portal, transport),
      largeRows = [
        ...large.element().querySelectorAll('.yields-detail .yield-row'),
      ];

    expect(
      'a tick every 5 past 30, and no pollution row for a pollution that isn’t a count',
      [
        (
          largeRows[0].querySelector('.bar') as HTMLElement
        ).style.getPropertyValue('--tick'),
        largeRows
          .map((row) => row.getAttribute('data-yield'))
          .includes('Pollution'),
      ],
      [`${(5 / 40) * 100}%`, false]
    );

    large.close();
  }

  // Why the production picker has opened (#716).
  {
    i18next.addResources(
      'en',
      'translation',
      Object.fromEntries(
        [
          'City.Build.cleared.cancelled',
          'City.Build.cleared.captured',
          'City.Build.cleared.completed',
          'City.Build.cleared.created',
          'City.Build.cleared.unavailable',
        ].map((key) => [key, i18next.getResource('en', 'default', key)])
      )
    );

    const reasonShown = async (cleared: unknown): Promise<string | null> => {
      document
        .querySelectorAll('.build-cleared')
        .forEach((element) => element.remove());

      activatePlayerAction(
        {
          _: 'CityBuild',
          value: { ...cityData([]).build, cleared },
        } as any,
        { portal, transport }
      );

      requests.shift()!([]);
      await settle();

      return document.querySelector('.build-cleared')?.textContent ?? null;
    };

    expect(
      'a build finished',
      await reasonShown({
        reason: 'completed',
        item: { _: 'Spearman', __: ['Spearman', 'Unit'] },
      }),
      'Production complete: Spearman'
    );
    expect(
      'a build that can no longer be made',
      await reasonShown({
        reason: 'unavailable',
        item: { _: 'Spearman', __: ['Spearman', 'Unit'] },
      }),
      'Spearman can no longer be built'
    );
    expect(
      'a new city',
      await reasonShown({ reason: 'created', item: null }),
      'City founded'
    );
    expect(
      'a captured city',
      await reasonShown({ reason: 'captured', item: null }),
      'City captured'
    );
    expect(
      'a reason it has no words for',
      await reasonShown({ reason: 'disbanded', item: null }),
      null
    );
    expect(
      'none known, as in an older save',
      await reasonShown(undefined),
      null
    );
  }

  // Leaving the game takes what an interface opened with it, whatever it made it of (#2184): the slots' openers keep
  //  it, not the window.
  {
    const gone: string[] = [],
      made = (name: string) => () => ({
        close: () => void gone.push(name),
        on: () => {},
      });

    cityScreen.provide('fixture', made('city') as unknown as CityScreen);
    choices.provide('fixture', {
      cityBuild: made('build'),
      unitSelection: made('unit'),
    } as unknown as Choices);
    registerInterface({
      ...modern,
      id: 'fixtureScreens',
      slots: { ...modern.slots, choices: 'fixture', cityScreen: 'fixture' },
    });
    applyInterface('fixtureScreens', null);
    openCityScreen(cityData([]), portal, transport);
    openCityBuild(cityData([]).build, [], transport);
    openUnitSelection([], transport);
    closeOpened();

    expect(
      'what isn’t a window goes with the game too, the last opened first',
      gone,
      ['unit', 'build', 'city']
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL cityWindow (${failures.length} of ${checks} checks)\n  ${failures
        .slice(0, 20)
        .join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS cityWindow (${checks} checks)\n`);

  // The screens' layout timers.
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL cityWindow: ${error.stack ?? error}\n`);
  process.exit(1);
});
