// The lists on the choice window under the new interface (#745), past the build list: research, with each advance's
//  cost in bulbs and turns, named in the primary and described from the Civilopedia; government; the lists the engine
//  asks (`chooseFromList`), each primary saying what choosing does, Random first among the civilizations (#15), the
//  difficulty preselected (#173), and nothing to cancel; the steps of the talks in the meeting window (#752); New
//  Game's questions, over everything, Cancel backing out, the last one starting the game; the units in a stack,
//  following them while it's open (#344); and a Diplomat's and a Caravan's arrival. The classic interface keeps its
//  lists, the research labels with their turns.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';

import ChoiceHandler from '@civ-clone/ui-client/game/ChoiceHandler';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/builtInActions';
import { CivilopediaEntry } from '@civ-clone/ui-protocol/civilopedia';
import DebugFlags from '@civ-clone/ui-client/debug/DebugFlags';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import { askNewGame } from '@civ-clone/ui-menus/components/newGame';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import { openArrivalWindow } from '@civ-clone/ui-client/lib/unitActionPrompts';
import { openUnitSelection } from '@civ-clone/ui-client/lib/choices';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import i18next from 'i18next';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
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
    process.stderr.write(`FAIL choice-lists: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// No tileset here: the icons are drawn from nothing.
(assetStore as any).spriteURL = () => Promise.resolve('data:,');
(assetStore as any).shownAtURL = () => Promise.resolve('data:,');

// The level chosen last, as the browser keeps it.
(globalThis as any).localStorage = {
  getItem: () => null,
  setItem: () => {},
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const top = (): HTMLElement =>
    Array.from(
      document.querySelectorAll<HTMLElement>('dialog.window[open]')
    ).pop()!,
  names = (): string[] =>
    Array.from(top().querySelectorAll('.ui-choice-name')).map(
      (name) => name.textContent ?? ''
    ),
  facts = (): string[][] =>
    Array.from(top().querySelectorAll('.ui-choice-row')).map((row) =>
      Array.from(row.querySelectorAll('.ui-choice-fact')).map(
        (fact) => fact.textContent ?? ''
      )
    ),
  chosen = (): string | null =>
    top().querySelector('.ui-choice-row[aria-selected="true"] .ui-choice-name')
      ?.textContent ?? null,
  primary = (): HTMLButtonElement =>
    top().querySelector('.btn-primary') as HTMLButtonElement,
  footer = (): string[] =>
    Array.from(top().querySelectorAll('.ui-window-footer button')).map(
      (button) => button.textContent ?? ''
    ),
  eyebrow = (): string | null =>
    top().querySelector('.ui-window-eyebrow')?.textContent ?? null,
  key = (key: string): void => {
    top()
      .querySelector('.ui-choice-list')!
      .dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', {
          key,
          bubbles: true,
        })
      );
  };

const entries: CivilopediaEntry[] = [
    {
      key: 'Alphabet',
      name: 'Alphabet',
      kind: 'advance',
      effects: [],
      requires: [],
      leadsTo: [],
      cost: null,
      stats: null,
    },
    {
      key: 'Monarchy',
      name: 'Monarchy',
      kind: 'government',
      effects: [],
      requires: [],
      leadsTo: [],
      cost: null,
      stats: null,
    },
  ],
  sent: unknown[] = [],
  transport = {
    receive: (name: string, handler: (message: any) => void) => {
      if (name === 'chooseFromList') {
        receiver = handler;
      }

      return () => {
        receiver = null;
      };
    },
    send: (channel: string, data: unknown) => sent.push([channel, data]),
    request: async (request: { channel(): string }) => {
      const channel = request.channel();

      if (channel === 'getCivilopedia') {
        return entries;
      }

      if (channel === 'getRequirements' || channel === 'intelligence') {
        return [];
      }

      if (channel === 'difficulties') {
        return ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor'].map(
          (name, level) => ({ name, level })
        );
      }

      if (channel === 'setOptions') {
        options.push((request as any).args()[0]);

        return {};
      }

      throw new Error(`unexpected request ${channel}`);
    },
  } as any;

let receiver: ((message: any) => void) | null = null;

const options: unknown[] = [];

const research = {
    _: 'PlayerResearch',
    id: 'research-1',
    available: [{ _: 'Alphabet' }, { _: 'BronzeWorking' }],
    complete: [],
    cost: { _: 'Research', value: 0 },
    costs: { Alphabet: 40, BronzeWorking: 1000 },
    progress: { _: 'Research', value: 0 },
    researching: null,
  },
  player = {
    cities: [
      { yields: [{ _: 'Research', __: ['Research', 'Yield'], value: 10 }] },
    ],
  },
  government = {
    _: 'PlayerGovernment',
    id: 'government-1',
    anarchyTurns: null,
    available: [{ _: 'Despotism' }, { _: 'Monarchy' }],
    current: { _: 'Anarchy' },
  },
  action = (name: string, value: unknown) =>
    ({ _: name, id: `${name}-action`, value } as any);

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-difficulty/en');
  await import('../../translations/civ1-diplomacy/en');
  await import('../../translations/civ1-unit/en');

  applyInterface('modern', null);

  // Research.
  activatePlayerAction(action('ChooseResearch', research), {
    portal: {} as any,
    transport,
    player: player as any,
  });

  expect(
    'research: each advance with its cost in bulbs and its turns',
    [names(), facts()],
    [
      ['Alphabet', 'BronzeWorking'],
      [
        ['Cost in bulbs: 40', 'Turns: 4 turns'],
        ['Cost in bulbs: 1,000', 'Turns: 100 turns'],
      ],
    ]
  );
  expect(
    'research: the cost beside the bulb, the eyebrow, and the primary naming the advance',
    [
      top().querySelector('.ui-choice-fact')?.firstElementChild?.className,
      eyebrow(),
      chosen(),
      primary().textContent,
    ],
    ['yield-icon', 'Science', 'Alphabet', 'Research Alphabet']
  );

  await settle();
  await settle();

  expect(
    "research: the pane shows the advance's Civilopedia entry",
    top().querySelector('.ui-choice-details .entry-name')?.textContent,
    'Alphabet'
  );

  key('ArrowDown');
  key('Enter');

  expect('research: choosing sends the advance', sent, [
    [
      'action',
      { name: 'ChooseResearch', id: 'research-1', chosen: 'BronzeWorking' },
    ],
  ]);

  sent.length = 0;

  // Government.
  activatePlayerAction(action('ChooseGovernment', government), {
    portal: {} as any,
    transport,
  });

  expect(
    'government: its intro, eyebrow and named primary',
    [
      names(),
      top().querySelector('.ui-choice > p')?.textContent,
      eyebrow(),
      primary().textContent,
    ],
    [
      ['Despotism', 'Monarchy'],
      'Your revolution is over. Which government would you like?',
      'Government',
      'Adopt Despotism',
    ]
  );

  key('ArrowDown');
  primary().click();

  expect('government: choosing sends it', sent, [
    [
      'action',
      { name: 'ChooseGovernment', id: 'government-1', chosen: 'Monarchy' },
    ],
  ]);

  sent.length = 0;

  // The engine's lists.
  const debugFlags = new DebugFlags(false),
    dispose = ChoiceHandler.listen(transport, {
      clearKeys: () => {},
      debugFlags,
    }),
    ask = (key: string, choices: unknown[], data: unknown = null) =>
      receiver!({ key, choices, data });

  ask(
    'choose-civilization',
    ['Babylonian', 'Roman'].map((name) => ({
      id: `civilization-${name}`,
      value: { _: name },
    }))
  );

  expect(
    'civilizations: Random first, and nothing to cancel',
    [names(), footer()],
    [['Random', 'Babylonian', 'Roman'], ['Play as a random civilization']]
  );

  key('End');

  expect(
    'civilizations: the primary says who you play as',
    primary().textContent,
    'Play as the Romans'
  );

  key('Enter');

  expect('civilizations: the one chosen is sent', sent, [
    ['chooseFromList', 'civilization-Roman'],
  ]);

  sent.length = 0;

  ask(
    'choose-difficulty',
    ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor'].map((name) => ({
      id: `difficulty-${name}`,
      value: { _: name },
    }))
  );

  expect(
    'difficulty: Prince preselected, and the primary says so',
    [chosen(), primary().textContent],
    ['Prince', 'Play at Prince level']
  );

  key('Enter');

  expect('difficulty: the level chosen is sent', sent, [
    ['chooseFromList', 'difficulty-Prince'],
  ]);

  sent.length = 0;

  // Not a name on its founder's list, so one that would be escaped for markup.
  const renamed = {
    name: "O'Brien & <b>Sons</b>",
    originalPlayer: { civilization: { _: 'Roman' } },
  };

  ask(
    'capture-city.steal-advance',
    ['Alphabet', 'Pottery'].map((name) => ({
      id: `advance-${name}`,
      value: { _: name },
    })),
    renamed
  );

  await settle();
  await settle();

  expect(
    'an advance to take: named in the primary, described in the pane',
    [
      primary().textContent,
      top().querySelector('.ui-choice-details .entry-name')?.textContent,
    ],
    ['Acquire Alphabet', 'Alphabet']
  );

  expect(
    "an advance to take: the city's name as it was given, not as HTML codes (#2222)",
    top().textContent!.includes(`from ${renamed.name}:`),
    true
  );

  key('Enter');
  sent.length = 0;

  // The talks are the meeting window (#752, `meetingWindow.ts`), not the choice window: the replies as buttons in the
  //  engine's order, a number choosing one.
  const civilization = (_: string) => ({ _, __: [_, 'Civilization'] }),
    resolution = (_: string) => ({
      _,
      __: [_, 'Resolution', 'Interaction'],
      proposal: {
        _: 'DemandTribute',
        __: ['DemandTribute', 'Proposal', 'Interaction'],
        kind: 'gold',
      },
    });

  ask(
    'negotiation.next-step',
    [
      { id: 'accept', value: resolution('Accept') },
      { id: 'decline', value: resolution('Decline') },
    ],
    {
      _: 'Negotiation',
      __: ['Negotiation', 'Interaction'],
      lastInteraction: {
        _: 'Terminate',
        __: ['Terminate', 'Action', 'Interaction'],
      },
      players: [
        { civilization: civilization('Babylonian') },
        { civilization: civilization('Roman') },
      ],
    }
  );

  expect(
    'the talks: the meeting window, each answer as you would say it',
    [
      top().classList.contains('ui-meeting-window'),
      Array.from(top().querySelectorAll('.ui-meeting-reply-text')).map(
        (reply) => reply.textContent
      ),
    ],
    [true, ['Pay the tribute.', 'We will not pay.']]
  );

  top().dispatchEvent(
    new (globalThis as any).KeyboardEvent('keydown', {
      key: '2',
      bubbles: true,
    })
  );

  expect('the talks: the answer chosen is sent', sent, [
    ['chooseFromList', 'decline'],
  ]);

  sent.length = 0;

  // New Game (#1247): over everything else, Cancel backing out, the game chosen asking only the difficulty, which starts
  //  it.
  let customised = 0;

  askNewGame(
    transport,
    () => {},
    () => customised++
  );
  await settle();

  const games = top();

  (
    Array.from(games.querySelectorAll('.ui-window-footer button')).find(
      (button) => button.textContent === 'Cancel'
    ) as HTMLButtonElement
  ).click();
  await settle();

  expect(
    'new game: Cancel backs out, asking nothing more',
    [games.hasAttribute('open'), options.length, sent, customised],
    [false, 0, [], 0]
  );

  askNewGame(
    transport,
    () => {},
    () => customised++
  );
  await settle();

  expect(
    'new game: the game, then Customize…, the game chosen and saying what it starts with, over everything',
    [
      top().querySelector('header h3, .ui-window-title')?.textContent,
      Array.from(top().querySelectorAll('.ui-choice-name')).map(
        (row) => row.textContent
      ),
      chosen(),
      top().querySelector('[aria-selected="true"] .ui-choice-meta')
        ?.textContent,
      top().classList.contains('modal'),
      footer(),
    ],
    [
      'Which game?',
      ['Civilization', 'Customize…'],
      'Civilization',
      'A normal world on the square grid, 7 civilizations',
      true,
      ['Cancel', 'Play Civilization'],
    ]
  );

  key('Enter');
  await settle();
  await settle();

  expect(
    'new game: then only the difficulty, Prince chosen, saying so',
    [chosen(), primary().textContent],
    ['Prince', 'Play at Prince level']
  );

  key('Enter');
  await settle();
  await settle();

  expect(
    'new game: the game started on a normal square world with 7 civilizations, at Prince',
    [
      options.length,
      (({ topologyId, width, height, players, difficulty }: any) => [
        topologyId,
        width,
        height,
        players,
        difficulty,
      ])(options[0] ?? {}),
      sent,
    ],
    [1, ['square', 80, 50, 7, 'Prince'], [['start', null]]]
  );

  sent.length = 0;

  // The units in a stack: each with its city and numbers, the one chosen woken and made active, and the list following
  //  the units while it's open (#344).
  const roman = { civilization: { _: 'Roman', attributes: [] } },
    rome = { id: 'city-rome', name: 'Rome', originalPlayer: roman },
    stackUnit = (id: string, _: string, active: boolean, moves: number) => ({
      _,
      id,
      active,
      player: roman,
      city: rome,
      busy: active ? null : { _: 'Sleeping' },
      improvements: [],
      attack: { value: _ === 'Settlers' ? 0 : 1 },
      defence: { value: 1 },
      movement: { value: 1 },
      moves: { value: moves },
    }),
    activated: string[] = [];

  openUnitSelection(
    [
      stackUnit('unit-1', 'Settlers', true, 1),
      stackUnit('unit-2', 'Warriors', false, 0),
    ] as any,
    transport,
    (unit) => activated.push(unit.id)
  );

  const stack = top();

  expect(
    'the stack: each unit with its home city and its numbers, and the eyebrow',
    [
      names(),
      Array.from(stack.querySelectorAll('.ui-choice-meta')).map(
        (meta) => meta.textContent
      ),
      facts(),
      eyebrow(),
      primary().textContent,
    ],
    [
      ['Settlers', 'Warriors (Sleeping)'],
      ['Rome', 'Rome'],
      [
        ['Attack: 0', 'Defense: 1', 'Moves left: 1/1'],
        ['Attack: 1', 'Defense: 1', 'Moves left: 0/1'],
      ],
      'Units',
      'Activate Settlers',
    ]
  );

  key('ArrowDown');

  // Warriors moves on while the list is open, and Settlers is gone.
  dataChanges.collect(['unit-1', 'unit-2']);
  dataChanges.notify({
    player: { units: [stackUnit('unit-2', 'Warriors', false, 1)] },
  } as any);

  expect(
    'the stack follows the units while open, keeping the one chosen',
    [names(), facts()[0][2], chosen()],
    [['Warriors (Sleeping)'], 'Moves left: 1/1', 'Warriors (Sleeping)']
  );

  key('Enter');

  expect(
    'the stack: a sleeping unit chosen is woken, then made active',
    [sent, activated],
    [[['action', { name: 'InactiveUnit', id: 'unit-2' }]], ['unit-2']]
  );

  sent.length = 0;

  // A Diplomat arriving at a rival city, and a Caravan at one of yours.
  const ur = {
      _: 'City',
      id: 'city-ur',
      name: 'Ur',
      originalPlayer: { civilization: { _: 'Babylonian' } },
    },
    arrival = (_: string) =>
      ({ _, to: { id: 'tile-ur', city: ur, units: [] } } as any),
    performed: string[] = [],
    diplomat = {
      id: 'diplomat-1',
      player: {
        civilization: { _: 'Roman' },
        treasuries: [{ yield: { _: 'Gold' }, value: 0 }],
      },
    } as any;

  openArrivalWindow(
    diplomat,
    [arrival('EstablishEmbassy'), arrival('InvestigateCity')],
    (action) => performed.push(action._)
  );

  expect(
    "a Diplomat's arrival: its options, the button saying what it will do",
    [names(), primary().textContent],
    [['Establish Embassy', 'Investigate City'], 'Establish Embassy']
  );

  key('ArrowDown');
  key('Enter');

  openArrivalWindow(
    diplomat,
    [arrival('Move'), arrival('HelpBuildWonder')],
    (action) => performed.push(action._)
  );

  expect(
    "a Caravan's arrival: keep moving first, the button saying it",
    [names(), primary().textContent],
    [['Keep moving', 'Help build Wonder'], 'Keep moving']
  );

  key('ArrowDown');
  key('Enter');

  expect('the arrivals: what was chosen is done', performed, [
    'InvestigateCity',
    'HelpBuildWonder',
  ]);

  // The classic interface: the classic list, with the turns in the label.
  applyInterface('classic', null);

  activatePlayerAction(action('ChooseResearch', research), {
    portal: {} as any,
    transport,
    player: player as any,
  });

  expect(
    'classic research: the old list, each advance with its turns',
    Array.from(top().querySelectorAll('option')).map(
      (option) => option.textContent
    ),
    ['Alphabet (4 turns)', 'BronzeWorking (100 turns)']
  );

  const researchLists = (): number =>
    Array.from(document.querySelectorAll('dialog.window[open]')).filter(
      (window) => window.textContent?.includes('Alphabet (4 turns)')
    ).length;

  activatePlayerAction(action('ChooseResearch', research), {
    portal: {} as any,
    transport,
    player: player as any,
  });

  expect(
    'classic research: asked again while it is open, the one open is closed first',
    researchLists(),
    1
  );

  ask(
    'capture-city.steal-advance',
    ['Alphabet', 'Pottery'].map((name) => ({
      id: `advance-${name}`,
      value: { _: name },
    })),
    renamed
  );

  await settle();

  expect(
    "classic: the city's name as it was given, not as HTML codes, nor as markup (#2222)",
    [
      top().textContent!.includes(`from ${renamed.name}:`),
      top().querySelector('b') === null,
      // Right before the list, where its styles keep the gap between them to the paragraph's own.
      top().querySelector('p + select') !== null,
    ],
    [true, true, true]
  );

  dispose();
  // The research list left open, closed, as a new turn's would be: the next opens.
  closeOpened();

  await settle();

  // Where research counts twice toward an advance (Civ1's Chieftain, #174), its turns count it too, and only its.
  activatePlayerAction(
    action('ChooseResearch', { ...research, extraResearchFor: ['Alphabet'] }),
    {
      portal: {} as any,
      transport,
      player: {
        cities: player.cities.map((city) => ({ ...city, extraResearch: 10 })),
      } as any,
    }
  );

  expect(
    'classic research: research counting twice toward an advance shortens only its turns',
    Array.from(top().querySelectorAll('option')).map(
      (option) => option.textContent
    ),
    ['Alphabet (2 turns)', 'BronzeWorking (100 turns)']
  );

  dispose();

  await settle();

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL choice-lists (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS choice-lists (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL choice-lists: ${error?.stack ?? error}\n`);
  process.exit(1);
});
