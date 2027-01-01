// The new interface's game setup (#750), the real `GameSetupForm` built under linkedom and answered by a fake worker:
//  the seats' Human / Computer toggle and its one-human rule, a game with no human seat said to be watched, the
//  civilization's swatch and a lone leader filled in, Remove and Add a seat at their limits, a smaller map trimming the
//  seats, Earth holding the Advanced fields, the difficulty's line, the keys, and what Start sends, which is what the
//  classic `GameSetupWindow` sends for the same choices.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';
import './lib/selectValue';

import { advancedControls, madeUpChoices } from './lib/worldChoices';
import GameSetup, {
  GameSetupPreset,
  requestSetupData,
} from '@civ-clone/ui-client/lib/gameSetup';
import GameSetupForm from '@civ-clone/ui-interface-modern/components/GameSetupForm';
import GameSetupWindow from '@civ-clone/ui-interface-classic/components/GameSetupWindow';
import mapViewSelect from '@civ-clone/ui-menus/lib/mapViewControl';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import Request from '@civ-clone/core-data-client/Request';
import Transport from '@civ-clone/ui-client/Transport';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import i18next from 'i18next';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL gameSetupForm: stopped after ${checks} checks, before the end\n`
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

// linkedom has no focus: what has it is kept by hand, and a disabled control, as in a browser, doesn't take it.
let focused: Element | null = document.body;

Object.defineProperty(document, 'activeElement', {
  configurable: true,
  get: () => focused,
});
Object.getPrototypeOf(
  Object.getPrototypeOf(document.createElement('button'))
).focus = function (this: HTMLElement & { disabled?: boolean }): void {
  if (!this.disabled) {
    focused = this;
  }
};

// linkedom has no constraint validation: the fields reported are kept to look at.
const reported: string[] = [],
  inputPrototype = Object.getPrototypeOf(document.createElement('input'));

inputPrototype.setCustomValidity = function (
  this: { validationMessage: string },
  message: string
): void {
  this.validationMessage = message;
};
inputPrototype.reportValidity = function (this: {
  name: string;
  validationMessage: string;
}): boolean {
  reported.push(`${this.name}: ${this.validationMessage}`);

  return false;
};

const civilizations = [
    {
      name: 'Babylonian',
      leaders: ['Hammurabi'],
      colours: ['#C9A86A', '#1D3B6E'],
    },
    { name: 'Roman', leaders: ['JuliusCaesar', 'Augustus'], colours: ['#FFF'] },
    { name: 'Zulu', leaders: ['Shaka'], colours: [] },
    { name: 'Egyptian', leaders: ['Ramesses'] },
    { name: 'American', leaders: ['Lincoln'] },
    { name: 'Greek', leaders: ['Alexander'] },
    { name: 'Mongol', leaders: ['GenghisKhan'] },
    { name: 'English', leaders: ['Elizabeth'] },
  ],
  // Prince in the middle: the easiest and the toughest say so instead of their own line.
  difficulties = [
    { name: 'Chieftain', level: 0 },
    { name: 'Prince', level: 2 },
    { name: 'King', level: 3 },
  ];

type Sent = { channel: string; args: unknown[] };

// The worker's answers, and everything the form sent or requested, in order.
const fakeWorker = (
  aiClients: string[] = ['SimpleAIClient'],
  cityStates: object[] = []
) => {
  const log: Sent[] = [],
    transport = {
      send: (channel: string, ...args: unknown[]) =>
        log.push({ channel, args }),
      request: async (request: Request): Promise<unknown> => {
        log.push({ channel: request.channel(), args: request.args() });

        switch (request.channel()) {
          case 'civilizations':
            return [...civilizations, ...cityStates];
          case 'cityStateTypes':
            return ['ScienceCityState', 'GoldCityState'];
          case 'aiClients':
            return aiClients;
          case 'difficulties':
            return difficulties;
          case 'getOptions':
            return {};
          // As the rules answer it (#2298): on the Earth, the Romans and the Babylonians can't play together.
          case 'civilizationsRuledOut': {
            const [{ map, seats }] = request.args() as [
              { map: { earth: boolean }; seats: (string | null)[] }
            ];

            return seats.map((own, index) => {
              const others = seats.filter(
                (name, other) => other !== index && name !== null
              );

              return map.earth && others.includes('Roman')
                ? ['Babylonian']
                : [];
            });
          }
          default:
            return undefined;
        }
      },
    } as unknown as Transport;

  return { log, transport };
};

const settle = (): Promise<void> =>
    new Promise((resolve) => setImmediate(resolve)),
  click = (element: Element): void => {
    element.dispatchEvent(new Event('click', { bubbles: true }));
  },
  choose = (element: Element, value: string): void => {
    const option = Array.from(element.querySelectorAll('option')).find(
      (option) => (option as HTMLOptionElement).value === value
    ) as HTMLOptionElement | undefined;

    if (!option) {
      throw new Error(`no option ${value} to choose`);
    }

    // As a browser does, and linkedom doesn't across `<optgroup>`s: one option selected.
    element
      .querySelectorAll('option')
      .forEach((other) => ((other as HTMLOptionElement).selected = false));
    option.selected = true;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  },
  check = (input: HTMLInputElement): void => {
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  },
  press = (target: Element, key: string): void => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key })
    );
  },
  type = (element: Element, value: string): void => {
    (element as HTMLInputElement).value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  };

const open = async (aiClients?: string[], cityStates?: object[]) => {
  const worker = fakeWorker(aiClients, cityStates),
    form = await GameSetupForm.ask(worker.transport),
    element = form.element();

  return {
    ...worker,
    form,
    element,
    q: <E extends Element = HTMLElement>(selector: string): E =>
      element.querySelector(selector) as E,
    map: () => element.querySelector('select[name=map]') as HTMLSelectElement,
    difficulty: () =>
      element.querySelector('select[name=difficulty]') as HTMLSelectElement,
    input: (name: string) =>
      element.querySelector(`input[name=${name}]`) as HTMLInputElement,
    rows: () =>
      Array.from(
        element.querySelectorAll('.ui-game-setup-table tbody tr')
      ) as HTMLElement[],
    kinds: (row: HTMLElement) =>
      Array.from(
        row.querySelectorAll('input[type=radio]')
      ) as HTMLInputElement[],
    civilization: (row: HTMLElement) =>
      row.querySelector('select[name=civilization]') as HTMLSelectElement,
    remove: (row: HTMLElement) =>
      row.querySelector('.ui-game-setup-remove') as HTMLButtonElement,
    add: () => element.querySelector('.ui-game-setup-add') as HTMLButtonElement,
    start: () => element.querySelector('button.start') as HTMLButtonElement,
    note: () => element.querySelector('.ui-game-setup-note') as HTMLElement,
    options: (): any =>
      worker.log.find(({ channel }) => channel === 'setOptions')?.args[0],
  };
};

type View = Awaited<ReturnType<typeof open>>;

// Each seat's toggle: what's checked, and what can't be.
const toggles = (view: View) =>
  view.rows().map((row) =>
    view
      .kinds(row)
      .map(
        (input) =>
          `${input.value}${input.checked ? '*' : ''}${
            input.disabled ? ' (held)' : ''
          }`
      )
      .join(' ')
  );

const run = async (): Promise<void> => {
  await i18next.init({
    lng: 'en',
    resources: {
      en: {
        translation: {
          'GameSetup.difficulty-summary.Prince': 'A fair game.',
          'GameSetup.watched': 'You will watch.',
        },
      },
    },
  });

  let view = await open();

  // The toggle, and one human seat (#161).

  expect(
    'seven seats: the first human, the rest computer, Human held on each of them',
    toggles(view),
    ['human* computer', ...new Array(6).fill('human (held) computer*')]
  );
  expect(
    'each row is its own radio group',
    new Set(view.rows().map((row) => view.kinds(row)[0].name)).size,
    7
  );
  expect('nobody is said to be watching', view.note().hidden, true);

  check(view.kinds(view.rows()[0])[1]);

  expect(
    'the human made a computer: every seat may be human now',
    toggles(view),
    new Array(7).fill('human computer*')
  );
  expect(
    'and the game is said to be watched (#607)',
    [view.note().hidden, view.note().textContent],
    [false, 'You will watch.']
  );

  check(view.kinds(view.rows()[2])[0]);

  expect(
    'another seat made human holds the rest',
    toggles(view)[2] + ' / ' + toggles(view)[0],
    'human* computer / human (held) computer*'
  );

  // The civilization's colours, and a lone leader filled in.

  view = await open();

  const swatch = (row: HTMLElement) =>
    row.querySelector('.ui-civ-swatch') as HTMLElement;

  expect(
    'a random seat has the striped swatch',
    swatch(view.rows()[0]).classList.contains('random'),
    true
  );

  choose(view.civilization(view.rows()[0]), 'Babylonian');

  expect(
    "a chosen civilization's swatch is its two colours",
    [
      swatch(view.rows()[0]).classList.contains('random'),
      swatch(view.rows()[0]).style.getPropertyValue('--swatch-first'),
      swatch(view.rows()[0]).style.getPropertyValue('--swatch-second'),
    ],
    [false, '#C9A86A', '#1D3B6E']
  );
  expect(
    'a civilization with one leader shows that leader, not a choice',
    [
      view.rows()[0].querySelector('select[name=leader]'),
      view.rows()[0].querySelector('.ui-game-setup-leader')?.textContent,
    ],
    [null, 'Hammurabi']
  );

  choose(view.civilization(view.rows()[1]), 'Roman');

  expect(
    'one colour is both halves, and more than one leader is a choice, chance among them',
    [
      swatch(view.rows()[1]).style.getPropertyValue('--swatch-second'),
      Array.from(
        view.rows()[1].querySelectorAll('select[name=leader] option')
      ).map((option) => (option as HTMLOptionElement).value),
    ],
    ['#FFF', ['random', 'JuliusCaesar', 'Augustus']]
  );

  choose(view.civilization(view.rows()[2]), 'Zulu');

  expect(
    'a civilization without colours has the striped swatch',
    swatch(view.rows()[2]).classList.contains('random'),
    true
  );
  expect(
    'a civilization chosen is held in the other seats',
    (
      view
        .civilization(view.rows()[3])
        .querySelector('option[value=Babylonian]') as HTMLOptionElement
    ).disabled,
    true
  );

  // Remove and Add a seat, at their limits; a smaller map has fewer of its own.

  expect('Normal has room for no more than seven', view.add().disabled, true);

  choose(view.map(), 'size:tiny');

  expect(
    "a tiny map has its own three, the human's among them",
    [view.rows().length, toggles(view)[0]],
    [3, 'human* computer']
  );

  while (!view.remove(view.rows()[0]).disabled) {
    click(view.remove(view.rows()[view.rows().length - 1]));
  }

  expect(
    'the last seat stays, and another can be added',
    [view.rows().length, view.add().disabled],
    [1, false]
  );

  // Earth holds the grid and the Advanced fields.

  choose(view.map(), 'earth:normal');

  expect(
    "Earth's land is its map's: the Advanced fields are held",
    Array.from(view.q('details').querySelectorAll('input')).map(
      (input) =>
        input.getAttribute('aria-disabled') === 'true' &&
        input.hasAttribute('readonly') &&
        // Still in the tab order (#2043).
        !(input as HTMLInputElement).disabled
    ),
    [true, true, true, true, true]
  );
  // What each of the Advanced fields is described by, as a screen reader reads it, and whether that's on show.
  const why = (): unknown[] =>
    Array.from(view.q('details').querySelectorAll('input')).map((input) => {
      const by = input.getAttribute('aria-describedby'),
        line = by === null ? null : view.q(`#${by}`);

      return line && [line.textContent, (line as HTMLElement).hidden];
    });

  expect(
    "and each says why: Earth's size and land are its map's (#2043)",
    why(),
    new Array(5).fill(['GameSetup.earth-holds-size', false])
  );

  choose(view.map(), 'size:normal');
  expect(
    'and says nothing of it on a map whose size can be typed',
    [why(), view.q('details .ui-field-hint').hidden],
    [[null, null, null, null, null], true]
  );
  choose(view.map(), 'earth:normal');

  expect(
    'each field has a label and, but for land size, a unit',
    Array.from(view.q('details').querySelectorAll('.ui-field-unit')).length,
    4
  );

  // The difficulty's line.

  expect(
    "Prince's line is shown",
    [view.q('.ui-field-hint').hidden, view.q('.ui-field-hint').textContent],
    [false, 'A fair game.']
  );

  choose(view.difficulty(), 'Chieftain');

  expect(
    "a level the translations don't describe has none",
    view.q('.ui-field-hint').hidden,
    true
  );

  // The keys, and what Start sends.

  view = await open();

  press(view.kinds(view.rows()[0])[0], 'Enter');
  await settle();

  expect('Enter on a toggle starts nothing', view.options(), undefined);

  type(view.input('width'), '2.5');
  press(view.input('name'), 'Enter');
  await settle();

  expect(
    "a size that isn't whole is reported, with the Advanced section opened, and nothing is sent",
    [
      reported.length > 0,
      view.q('details').hasAttribute('open'),
      view.options(),
    ],
    [true, true, undefined]
  );

  // Escape cancels, as in every window, and sends nothing.
  view = await open();
  press(view.element, 'Escape');
  await settle();

  expect(
    'Escape closes the form and sends nothing',
    [(view.element as HTMLDialogElement).open === true, view.options()],
    [false, undefined]
  );

  // Removing a seat by keyboard leaves the focus in the table: on the next seat's Remove, rather than its held Human.
  view = await open();
  view.remove(view.rows()[2]).focus();
  click(view.remove(view.rows()[2]));

  expect(
    "after Remove, the focus is on the next seat's Remove",
    [
      view.rows().length,
      document.activeElement === view.remove(view.rows()[2]),
    ],
    [6, true]
  );

  // The toggle's focus follows its checked radio, as the arrow keys move both: not the first of the row's radios.
  view = await open();
  check(view.kinds(view.rows()[0])[1]);
  view.kinds(view.rows()[0])[0].focus();
  check(view.kinds(view.rows()[0])[0]);
  view.kinds(view.rows()[0])[1].focus();
  check(view.kinds(view.rows()[0])[1]);

  expect(
    'after the toggle is moved, its checked radio has the focus',
    document.activeElement === view.kinds(view.rows()[0])[1],
    true
  );

  // Enter on a button is the button's: Remove doesn't start the game.
  press(view.remove(view.rows()[1]), 'Enter');
  await settle();

  expect('Enter on Remove starts nothing', view.options(), undefined);

  // Two AI clients, so the AI column and its payload run.
  const ais = ['SimpleAIClient', 'OtherAIClient'],
    choices = (element: Element): void => {
      const civilizations = element.querySelectorAll(
        'select[name=civilization]'
      );

      choose(element.querySelector('select[name=map]')!, 'size:large');
      choose(element.querySelector('select[name=difficulty]')!, 'Chieftain');
      choose(civilizations[1], 'Roman');
      // One leader: shown, and sent as the classic window sends it.
      choose(civilizations[2], 'Babylonian');
      choose(element.querySelectorAll('select[name=ai]')[3], 'OtherAIClient');
      type(element.querySelector('input[name=name]')!, ' Dom ');
    };

  view = await open(ais);
  choices(view.element);
  press(view.input('name'), 'Enter');
  await settle();

  const sent = view.options();

  expect(
    'Enter in the name starts: setOptions, then start',
    view.log
      .map(({ channel }) => channel)
      .filter((channel) => ['setOptions', 'start'].includes(channel)),
    ['setOptions', 'start']
  );

  // The classic window, given the same choices, sends the same.
  const classicWorker = fakeWorker(ais),
    classic = (await GameSetupWindow.ask(classicWorker.transport)).element();

  choices(classic);
  click(classic.querySelector('button.start')!);
  await settle();

  expect(
    'and sends what the classic window sends for the same choices, a lone leader and a second AI among them',
    [sent?.seats?.[3]?.ai, sent],
    [
      'OtherAIClient',
      classicWorker.log.find(({ channel }) => channel === 'setOptions')
        ?.args[0],
    ]
  );

  // The new interface's chrome (#738): Start moved into its footer as the primary, and Enter on the window itself
  //  starts, through the chrome.
  applyInterface('modern', null, document.documentElement);
  view = await open();
  await settle();

  expect(
    "under the new interface, Start is the window footer's primary",
    view.element.querySelectorAll('.ui-window-footer .btn-primary.start')
      .length,
    1
  );

  press(view.element, 'Enter');
  await settle();

  expect(
    'and Enter on the window starts the game',
    view.log
      .map(({ channel }) => channel)
      .filter((channel) => ['setOptions', 'start'].includes(channel)),
    ['setOptions', 'start']
  );

  // The civilizations the rules keep off the map beside another seat's are greyed out too (#2298).

  view = await open();

  choose(
    view.map(),
    Array.from(view.map().querySelectorAll('option'))
      .map((option) => (option as HTMLOptionElement).value)
      .find((value) => value.startsWith('earth:'))!
  );
  choose(view.civilization(view.rows()[0]!), 'Roman');
  await settle();

  expect(
    "on the Earth, a civilization the rules keep off the map beside another seat's is greyed out",
    Array.from(view.civilization(view.rows()[1]!).querySelectorAll('option'))
      .filter((option) => (option as HTMLOptionElement).disabled)
      .map((option) => (option as HTMLOptionElement).value),
    ['Babylonian', 'Roman']
  );

  // Map view (2D or 3D), as Options has it: kept as it's chosen, and held once this page has drawn a map.
  let settled = false;
  const mapView = () =>
    mapViewSelect({
      webgl2: () => true,
      settled: () => settled,
    })!;

  expect(
    'the two maps, the 2D one chosen as it comes',
    Array.from(mapView().querySelectorAll('option')).map(
      (option) =>
        `${(option as HTMLOptionElement).value}${
          (option as HTMLOptionElement).selected ? '*' : ''
        }`
    ),
    ['2d*', '3d']
  );

  const mapChoice = mapView();

  choose(mapChoice, '3d');

  expect(
    'the choice is kept, before any map is drawn',
    [options.get('map'), !!mapChoice.disabled],
    ['3d', false]
  );

  settled = true;

  expect(
    'once a map has been drawn it is shown but held, so that no setup is lost to a new page',
    mapView().disabled,
    true
  );
  options.set('map', '2d');

  expect(
    'a browser that cannot draw the 3D map is not asked',
    mapViewSelect({ webgl2: () => false }),
    null
  );

  // City states (#2299): offered only by rules that have some.
  const cityStates = [
      {
        name: 'Venetian',
        leaders: ['EnricoDandolo', 'PietroIIOrseolo'],
        colours: ['#6D213C', '#E3B23C'],
        cityStateOnly: true,
      },
      {
        name: 'Ragusan',
        leaders: ['RectorOfRagusa'],
        colours: ['#FFF', '#A00'],
        cityStateOnly: true,
      },
    ],
    button = (element: Element, key: string): HTMLButtonElement | null =>
      (Array.from(element.querySelectorAll('button')).find(
        (candidate) => candidate.textContent === key
      ) as HTMLButtonElement | undefined) ?? null,
    more = (element: Element) => button(element, '+')!,
    fewer = (element: Element) => button(element, '−')!,
    count = (element: Element): string =>
      element.querySelector('.game-setup-count')?.textContent ?? 'none',
    stateRows = (element: Element): Element[] =>
      Array.from(element.querySelectorAll('.game-setup-city-states tbody tr')),
    openStates = (element: Element): void => {
      const details = element.querySelector('.game-setup-choose-city-states')!;

      details.setAttribute('open', '');
      details.dispatchEvent(new Event('toggle'));
    },
    // The options of the `index`th seat's civilization, by group.
    offered = (row: Element) => {
      const select = row.querySelector('select[name=civilization]')!,
        names = (within: Element): string[] =>
          Array.from(within.querySelectorAll('option')).map(
            (option) => (option as HTMLOptionElement).value
          );

      return Array.from(select.querySelectorAll('optgroup')).length === 0
        ? [names(select)]
        : Array.from(select.querySelectorAll('optgroup')).map(names);
    },
    all = civilizations.map(({ name }) => name).sort();

  view = await open();

  expect(
    'rules without city states offer none',
    view.element.querySelector('.game-setup-city-states'),
    null
  );
  expect(
    'nor is the game asked for the types of them',
    view.log.some(({ channel }) => channel === 'cityStateTypes'),
    false
  );

  view = await open(undefined, cityStates);

  const players = view.rows().length;

  expect(
    'a game has one for each civilization its size has, or as many as there are nations left to play them, and they take none of the seats',
    [count(view.element), players, stateRows(view.element).length],
    [String(cityStates.length + all.length - players), players, 0]
  );
  expect(
    'and no more than that',
    [more(view.element).disabled, fewer(view.element).disabled],
    [true, false]
  );

  click(fewer(view.element));
  expect(
    'one fewer leaves room for one more',
    [count(view.element), more(view.element).disabled],
    [String(cityStates.length + all.length - players - 1), false]
  );
  click(more(view.element));

  while (!fewer(view.element).disabled) {
    click(fewer(view.element));
  }

  expect(
    'there can be none, with nothing to choose',
    [
      count(view.element),
      (
        view.element.querySelector(
          '.game-setup-choose-city-states'
        ) as HTMLElement
      ).hidden,
    ],
    ['0', true]
  );

  click(more(view.element));
  click(more(view.element));
  openStates(view.element);

  const state = (): Element => stateRows(view.element)[0]!,
    typeSelect = (row: Element): HTMLSelectElement =>
      row.querySelector('select[name=cityStateType]')!;

  expect(
    'opened, there’s a row for each, with no choice of who plays it',
    [
      stateRows(view.element).length,
      state().querySelectorAll('input[type=radio]').length,
    ],
    [2, 0]
  );
  expect(
    'it can be one of the city states, or any civilization; no seat can be a city state',
    [offered(state()), offered(view.rows()[0]!)],
    [[['Ragusan', 'Venetian'], all], [['random', ...all]]]
  );

  choose(state().querySelector('select[name=civilization]')!, 'Venetian');

  expect(
    'its swatch is ringed, and no seat’s is',
    [
      state().querySelector('.ui-civ-swatch')!.classList.contains('city-state'),
      view
        .rows()[0]!
        .querySelector('.ui-civ-swatch')!
        .classList.contains('city-state'),
    ],
    [true, false]
  );

  choose(state().querySelector('select[name=leader]')!, 'EnricoDandolo');

  expect(
    'its type is chosen beside it, or left to chance, and no seat has one',
    [
      view.rows()[0]!.querySelector('select[name=cityStateType]'),
      Array.from(typeSelect(state()).querySelectorAll('option')).map(
        (option) => (option as HTMLOptionElement).value
      ),
    ],
    [null, ['random', 'ScienceCityState', 'GoldCityState']]
  );

  choose(typeSelect(state()), 'GoldCityState');
  click(fewer(view.element));

  expect(
    'one fewer takes one nothing was chosen for first',
    view.form
      .seats()
      .filter(({ cityState }) => cityState)
      .map(({ civilization }) => civilization),
    ['Venetian']
  );

  click(view.start());
  await settle();

  expect(
    'and Start says which seat is a city state, with its leader and type',
    [view.options()?.seats.length, view.options()?.seats.at(-1)],
    [
      players + 1,
      {
        kind: 'computer',
        civilization: 'Venetian',
        leader: 'EnricoDandolo',
        cityState: true,
        cityStateType: 'GoldCityState',
      },
    ]
  );

  const data = await requestSetupData(view.transport);

  // A setup made again, as for a change of rules or add-ons, keeps the type where the game still has it.
  expect(
    'a setup made from it keeps the type chosen, or leaves it to chance where there’s no such type',
    [['ScienceCityState', 'GoldCityState'], ['ScienceCityState']].map(
      (cityStateTypes) =>
        new GameSetup(
          { ...data, cityStateTypes },
          new GameSetup(data, { seats: view.form.seats() }).carried()
        ).cityStates()[0]?.cityStateType ?? 'random'
    ),
    ['GoldCityState', 'random']
  );

  // The numbers a map has, with nations enough for any of them.
  const plenty = {
      ...data,
      civilizations: new Array(60).fill(0).map((_, index) => ({
        name: `Nation${index}`,
        leaders: [],
        colours: [],
      })),
    } as unknown as typeof data,
    numbers = (setup: GameSetup): [number, number] => [
      setup.seats.length - setup.cityStates().length,
      setup.cityStates().length,
    ],
    sized = new GameSetup(plenty);

  expect(
    'each size has its own number of civilizations, and as many city states, larger or smaller',
    ['tiny', 'huge', 'small', 'large', 'normal'].map((size) => {
      sized.chooseMap(`size:${size}`);

      return numbers(sized);
    }),
    [
      [3, 3],
      [12, 12],
      [5, 5],
      [9, 9],
      [7, 7],
    ]
  );
  expect(
    'and can be given twice as many city states',
    (sized.setCityStates(99), numbers(sized)),
    [7, 14]
  );

  sized.chooseGrid('hex-odd-r');
  expect(
    'the same size on another grid keeps the numbers there are',
    numbers(sized),
    [7, 14]
  );

  sized.setCustomSize(125, 82);
  sized.settleCustomSize();
  expect(
    'a size typed in has those of the size nearest it',
    numbers(sized),
    [12, 12]
  );
  sized.setCityStates(24);
  sized.removeSeat(3);
  // 128, over 125: gone, then a digit at a time.
  [0, 1, 12, 128].forEach((width) => sized.setCustomSize(width, 82));
  sized.settleCustomSize();
  sized.setCustomSize(0, 82);
  sized.settleCustomSize();
  expect(
    'and one typed a digit at a time, or left blank, keeps the numbers the player set',
    numbers(sized),
    [11, 24]
  );

  sized.chooseMap('size:huge');
  sized.setCivilization(sized.seats[1]!, 'Nation1');
  sized.setCivilization(sized.seats[10]!, 'Nation2');
  sized.setCivilization(sized.cityStates()[11]!, 'Nation3');
  sized.chooseMap('size:tiny');

  const chosen = (): string[] =>
    sized.seats
      .map(({ civilization }) => civilization)
      .filter((civilization) => civilization !== 'random');

  expect(
    'a smaller map loses the seats nothing was chosen for first, and never the person’s',
    [numbers(sized), chosen(), sized.seats[0]!.kind],
    [[3, 3], ['Nation1', 'Nation2', 'Nation3'], 'human']
  );

  [3, 4, 5].forEach((nation, index) =>
    sized.setCivilization(sized.cityStates()[index]!, `Nation${nation}`)
  );
  sized.setCityStates(6);
  sized.setCivilization(sized.cityStates()[3]!, 'Nation6');
  sized.chooseGrid('square');
  sized.chooseMap('size:small');
  sized.chooseMap('size:tiny');
  expect('one with something chosen goes when it has to', chosen().length, 5);
  sized.setCivilization(sized.seats[2]!, 'Nation6');
  sized.chooseMap('size:small');
  expect(
    'and comes back when there’s room, left to chance where its civilization has been taken since',
    [numbers(sized), chosen().filter((name) => name === 'Nation6').length],
    [[5, 5], 1]
  );

  sized.chooseMap('size:huge');
  sized.setCivilization(sized.seats[3]!, 'Nation7');
  sized.chooseMap('size:tiny');

  const elsewhere = new GameSetup(plenty, sized.carried());

  elsewhere.chooseMap('size:huge');
  expect(
    'even in a setup for other rules made meanwhile',
    elsewhere.seats.some(({ civilization }) => civilization === 'Nation7'),
    true
  );

  // Started on Earth or a size typed in, the number is remembered only where it was chosen, even the map's own (#2299).
  const counted = new GameSetup(plenty),
    own = counted.defaultCityStates(),
    remembered = (): number | null => counted.rememberedCityStates() ?? null;

  expect(
    "a number of city states left as the map's own isn't remembered, but one chosen is, even that one, until the size changes",
    [
      remembered(),
      (counted.chooseCityStates(own), remembered()),
      (counted.chooseMap('size:huge'), remembered()),
    ],
    [null, own, null]
  );

  // Nine civilizations, of which seven players leave two for the city states to play.
  const few = new GameSetup({
      ...plenty,
      civilizations: plenty.civilizations.slice(0, 9),
    }),
    borrowed = (): string[] =>
      few
        .cityStates()
        .map(({ civilization }) => civilization)
        .filter((name) => name !== 'random');

  few.setCivilization(few.cityStates()[0]!, 'Nation1');

  const last = few.cityStates()[1]!,
    before = few.taken(last).size;

  few.setCivilization(few.cityStates()[2]!, 'Nation2');
  expect(
    'the city states leave the players a civilization each: one more can’t take another, and those that have can keep theirs',
    [
      numbers(few),
      before,
      few.taken(last).size,
      few.taken(few.cityStates()[2]!).has('Nation2'),
    ],
    [[7, plenty.cityStates!.length + 2], 1, 9, false]
  );
  few.removeSeat(3);
  few.setCivilization(last, 'Nation3');
  few.addSeat();
  expect('and another player takes one back', borrowed(), [
    'Nation1',
    'Nation3',
  ]);

  few.removeSeat(3);
  few.setCivilization(few.cityStates()[0]!, 'Nation1');
  few.setCivilization(few.cityStates()[1]!, 'Nation3');
  few.setCityStates(3);
  few.setCivilization(few.cityStates()[2]!, 'Nation4');
  few.setCityStates(0);
  few.addSeat();
  few.setCityStates(3);
  expect(
    'as it does from those set aside, when they come back',
    [numbers(few), borrowed().length],
    [[7, 3], 2]
  );

  const none = new GameSetup({ ...plenty, cityStates: [] });

  expect(
    'a setup for rules without city states has none, and keeps the number for those with them; one before it with none to offer leaves them the map’s own',
    [
      numbers(none),
      numbers(
        new GameSetup(
          plenty,
          new GameSetup(
            { ...plenty, cityStates: [] },
            { cityStates: 4 }
          ).carried({ cityStates: 4 })
        )
      ),
      numbers(new GameSetup(plenty, none.carried())),
    ],
    [
      [7, 0],
      [7, 4],
      [7, 7],
    ]
  );

  const classicStates = fakeWorker(undefined, cityStates),
    classicSetup = await GameSetupWindow.ask(classicStates.transport),
    classicElement = classicSetup.element(),
    seats = classicElement.querySelectorAll('select[name=kind]').length;

  openStates(classicElement);

  const had = stateRows(classicElement).length;

  click(stateRows(classicElement)[0]!.querySelector('button.remove')!);

  expect(
    'the classic window has them the same way',
    [
      count(classicElement),
      stateRows(classicElement).length,
      offered(stateRows(classicElement)[0]!),
      classicElement.querySelectorAll('select[name=kind]').length,
      typeSelect(stateRows(classicElement)[0]!).querySelectorAll('option')
        .length,
    ],
    [String(had - 1), had - 1, [['Ragusan', 'Venetian'], all], seats, 3]
  );

  applyInterface('classic', null, document.documentElement);

  // Rules with choices of their own about the world: a select for each in place of the land's numbers.
  {
    const { log, transport } = fakeWorker(),
      data = {
        ...(await requestSetupData(transport)),
        worldSizes: { sizes: [], custom: null, choices: madeUpChoices },
      },
      choosing = (preset: GameSetupPreset = {}) =>
        new GameSetupForm(transport, data, undefined, preset),
      sentLast = () =>
        (({ seas, wind, ...rest }) => [
          // As text, since undefined, which says nothing to the worker, would be null in what's compared.
          String(seas),
          String(wind),
          'landCoverage' in rest || 'landSize' in rest,
        ])(
          log.filter(({ channel }) => channel === 'setOptions').pop()!
            .args[0] as any
        ),
      start = async (root: Element): Promise<void> => {
        click(root.querySelector('button.start')!);
        await settle();
        await settle();
      },
      window = choosing(),
      root = window.element(),
      pick = (name: string, value: string) =>
        choose(root.querySelector(`select[name=${name}]`)!, value);

    expect(
      'the choices the rules offer take the place of the land, each random',
      advancedControls(root),
      ['width=80', 'height=50', 'seas=random', 'wind=random']
    );
    expect(
      'each has a label of its own, and chance before its values',
      ['seas', 'wind'].map((name) => {
        const select = root.querySelector(`select[name=${name}]`)!;

        return [
          root.querySelector(`label[for="${select.id}"]`)?.textContent,
          Array.from(select.querySelectorAll('option')).map(
            (option) => (option as HTMLOptionElement).value
          ),
        ];
      }),
      [
        ['seas', ['random', 'shallow', 'deep']],
        ['wind', ['random', 'calm', 'wild']],
      ]
    );

    pick('seas', 'deep');
    pick('wind', 'calm');
    choose(root.querySelector('select[name=map]')!, 'earth:normal');

    expect(
      'Earth holds them, saying why',
      [
        advancedControls(root),
        root
          .querySelector('select[name=seas]')!
          .getAttribute('aria-describedby') !== null,
      ],
      [
        [
          'width=80 (held)',
          'height=50 (held)',
          'seas=deep (held)',
          'wind=calm (held)',
        ],
        true,
      ]
    );

    choose(root.querySelector('select[name=map]')!, 'size:normal');

    expect(
      'and lets them go as they were',
      [
        advancedControls(root),
        root
          .querySelector('select[name=seas]')!
          .getAttribute('aria-describedby'),
      ],
      [['width=80', 'height=50', 'seas=deep', 'wind=calm'], null]
    );

    pick('seas', 'random');
    await start(root);

    expect(
      'Start sends what was picked, one put back to Random as null, and no land',
      sentLast(),
      ['null', '0', false]
    );

    const again = choosing({ worldChoices: { seas: 'deep', wind: 'gone' } });

    expect(
      'opened from another setup, it has what that one picked, where it is still offered',
      advancedControls(again.element()).slice(2),
      ['seas=deep', 'wind=random']
    );

    choose(again.element().querySelector('select[name=map]')!, 'earth:normal');
    await start(again.element());

    expect('Earth is sent none of them', sentLast(), ['null', 'null', false]);
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL gameSetupForm (${failures.length} of ${checks} checks)\n  ${failures
        .slice(0, 20)
        .join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS gameSetupForm (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL gameSetupForm: ${error.stack ?? error}\n`);
  process.exit(1);
});
