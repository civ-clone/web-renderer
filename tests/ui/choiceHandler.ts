// The lists the engine asks the player to choose from (`chooseFromList`), through `ChoiceHandler.listen` as the page
//  registers it (#344, #512), with the real windows under linkedom. Every list first forgets the keys kept for a unit.
//  A step of the talks with one answer is an `ActionWindow` that answers once it closes, Enter closing it; any other
//  list is a `SelectionWindow`, the choice sent back on the same channel: the talks' answers labelled as the player's
//  own, Random offered among the civilizations (#15) and answered with one of those offered, and the difficulty
//  levels of a save from before there were any labelled easiest first, the last one chosen preselected, and the one
//  chosen remembered (#173). With the `?debug=1` stress runner on and its windows off, a choice it is automating is
//  answered at once, with no window; with its windows on, it is handed the window to answer. A step of the talks lists
//  Good bye first, so Enter leaves them (#502).
// The engine's side of the same lists, `ChoicePrompt`, is `tests/engine/choosePrompts.ts`.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';

import ChoiceHandler from '@civ-clone/ui-client/game/ChoiceHandler';
import DebugFlags, {
  StressRunnerHandle,
} from '@civ-clone/ui-client/debug/DebugFlags';
import Transport from '@civ-clone/ui-client/Transport';
import { Window } from '@civ-clone/ui-component-window/Window';
import {
  TalksChoice,
  TalksChoiceContext,
  talksChoices,
} from '@civ-clone/ui-client/lib/talksChoices';
import { interactionWords } from '@civ-clone/ui-client/lib/interactionWords';
import i18next from 'i18next';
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
    process.stderr.write(
      `FAIL choiceHandler: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// linkedom's `select.value` is read-only and only follows an option with `selected`: as a browser's, it is the first
//  option until one is chosen, and setting it chooses one.
Object.defineProperty(
  (globalThis as any).HTMLSelectElement.prototype,
  'value',
  {
    configurable: true,
    get(this: HTMLSelectElement): string | undefined {
      const options = Array.from(this.querySelectorAll('option'));

      return (
        options.find((option) => option.hasAttribute('selected')) ?? options[0]
      )?.getAttribute('value') as string | undefined;
    },
    set(this: HTMLSelectElement, value: string) {
      this.querySelectorAll('option').forEach((option) =>
        option.toggleAttribute(
          'selected',
          option.getAttribute('value') === value
        )
      );
    },
  }
);

// The level chosen last, as the browser keeps it.
const stored = new Map<string, string>();

(globalThis as any).localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => stored.set(key, value),
};

// The worker, by hand: the receiver, and what is sent back.
let receiver: ((message: any) => void) | null = null;

const sent: unknown[] = [],
  transport = {
    receive: (name: string, handler: (message: any) => void) => {
      if (name === 'chooseFromList') {
        receiver = handler;
      }

      return () => {
        receiver = null;
      };
    },
    send: (name: string, data: unknown) => sent.push([name, data]),
  } as unknown as Transport;

let keysCleared = 0;

const debugFlags = new DebugFlags(false),
  dispose = ChoiceHandler.listen(transport, {
    clearKeys: () => keysCleared++,
    debugFlags,
  });

const ask = (
    key: string,
    choices: Array<{ id: string; value: unknown }>,
    data: unknown = null
  ): void => receiver!({ key, choices, data }),
  // The windows open now, the last on top.
  open = (): HTMLElement[] =>
    Array.from(document.querySelectorAll('dialog.window[open]')),
  top = (): HTMLElement => open().pop()!,
  labels = (): string[] =>
    Array.from(top().querySelectorAll('option')).map(
      (option) => option.textContent ?? ''
    ),
  enter = (element: Element): void => {
    element.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
      })
    );
  },
  // Chooses `value` in the window on top, or the option already selected, as Enter in the list does.
  choose = (value?: string): void => {
    const select = top().querySelector('select') as HTMLSelectElement;

    if (value !== undefined) {
      select.value = value;
    }

    enter(select);
  },
  reset = (): void => {
    sent.length = 0;
    keysCleared = 0;
  };

const civilization = (_: string) => ({ _, __: [_, 'Civilization'] }),
  players = [
    { civilization: civilization('Babylonian') },
    { civilization: civilization('Roman') },
  ],
  terminate = { _: 'Terminate', __: ['Terminate', 'Action', 'Interaction'] },
  resolution = (_: string) => ({
    _,
    __: [_, 'Resolution', 'Interaction'],
    proposal: {
      _: 'DemandTribute',
      __: ['DemandTribute', 'Proposal', 'Interaction'],
      kind: 'gold',
    },
  }),
  negotiation = {
    _: 'Negotiation',
    __: ['Negotiation', 'Interaction'],
    lastInteraction: terminate,
    players,
  };

const run = async (): Promise<void> => {
  await i18next.init(i18nOptions);
  await import('./lib/strings');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-difficulty/en');
  await import('../../translations/civ1-diplomacy/en');
  await import('../../translations/civ2-diplomacy/en');

  // A step of the talks with one answer.
  ask(
    'negotiation.next-step',
    [{ id: 'choice-1', value: terminate }],
    negotiation
  );

  expect('every list forgets the keys kept for a unit', keysCleared, 1);
  expect(
    'a step of the talks with one answer opens an action window',
    [open().length, top().querySelectorAll('select').length],
    [1, 0]
  );
  expect(
    'titled with who is talking, its button Continue (#751)',
    [
      top().querySelector('header h3')?.textContent,
      top().querySelector('button:not(.close)')?.textContent,
    ],
    ['Negotiation between Babylon and Rome', 'Continue']
  );
  expect('nothing is sent while it is open', sent, []);

  enter(top());

  expect(
    'Enter closes it, which sends the answer on the same channel',
    [open().length, sent],
    [0, [['chooseFromList', 'choice-1']]]
  );

  // A meeting the player starts (#751), as the engine runs one: whoever initiates also greets, and the other side
  //  accepts. The step after the acceptance: the last thing said and the player's one answer, each with who said it,
  //  the player as You.
  {
    const mongols = {
        id: 'Player-1',
        civilization: {
          ...civilization('Mongol'),
          leader: { _: 'GenghisKhan' },
        },
      },
      germans = {
        id: 'Player-2',
        civilization: {
          ...civilization('German'),
          leader: { _: 'FrederickTheGreat' },
        },
      },
      initiate = {
        _: 'Initiate',
        __: ['Initiate', 'Proposal', 'Interaction'],
        by: mongols,
        for: [germans],
      },
      accept = {
        _: 'Accept',
        __: ['Accept', 'Resolution', 'Interaction'],
        by: germans,
        for: [mongols],
        proposal: initiate,
      },
      welcome = (by: typeof mongols, to: typeof mongols) => ({
        _: 'Dialogue',
        __: ['Dialogue', 'Proposal', 'Interaction'],
        key: 'welcome.no-peace',
        by,
        for: [to],
      }),
      lines = (): string[] =>
        Array.from(top().querySelectorAll('.list-line')).map((line) =>
          (line.textContent ?? '').trim()
        );

    reset();
    ask(
      'negotiation.next-step',
      [{ id: 'greet', value: welcome(mongols, germans) }],
      { ...negotiation, lastInteraction: accept, players: [mongols, germans] }
    );

    expect(
      "the body is who said what: the other side's Yes, then the greeting the player is about to give",
      lines(),
      [
        'Frederick the Great: Yes',
        'You: Greetings from Genghis Khan, leader of the powerful Mongols.',
      ]
    );
    expect(
      'and the button is Continue, not the greeting',
      top().querySelector('button:not(.close)')?.textContent,
      'Continue'
    );

    enter(top());

    expect('Continue sends the one answer', sent, [
      ['chooseFromList', 'greet'],
    ]);

    // A meeting a rival starts, the more usual way, the player second (`Talks`): the emissary is the scene, said by
    //  nobody, over the player's Accept or Decline.
    const theirs = {
        ...initiate,
        by: germans,
        for: [mongols],
      },
      resolve = (_: string) => ({
        _,
        __: [_, 'Resolution', 'Interaction'],
        by: mongols,
        for: [germans],
        proposal: theirs,
      });

    reset();
    ask(
      'negotiation.next-step',
      [
        { id: 'accept', value: resolve('Accept') },
        { id: 'decline', value: resolve('Decline') },
      ],
      { ...negotiation, lastInteraction: theirs, players: [germans, mongols] }
    );

    expect("the emissary's arrival is said by nobody", lines(), [
      'An emissary from Germany wishes to speak with you. Will you receive them?',
    ]);

    choose('accept');

    // Their greeting, and the player's one answer to it: OK.
    reset();
    ask(
      'negotiation.next-step',
      [
        {
          id: 'ok',
          value: {
            _: 'Acknowledge',
            __: ['Acknowledge', 'Resolution', 'Interaction'],
            by: mongols,
            for: [germans],
            proposal: welcome(germans, mongols),
          },
        },
      ],
      {
        ...negotiation,
        lastInteraction: welcome(germans, mongols),
        players: [germans, mongols],
      }
    );

    expect(
      'their greeting is said by their leader, and the OK about to be given by You',
      lines(),
      [
        'Frederick the Great: Greetings from Frederick the Great, leader of the powerful Germans.',
        'You: OK',
      ]
    );

    enter(top());

    // What an exchange took is the scene too, over the player's OK.
    const taken = {
      _: 'AdvanceTaken',
      __: ['AdvanceTaken', 'Dialogue', 'Proposal', 'Interaction'],
      key: 'exchange-knowledge.taken',
      by: germans,
      for: [mongols],
      advance: { _: 'BronzeWorking' },
    };

    reset();
    ask(
      'negotiation.next-step',
      [
        {
          id: 'ok',
          value: {
            _: 'Acknowledge',
            __: ['Acknowledge', 'Resolution', 'Interaction'],
            by: mongols,
            for: [germans],
            proposal: taken,
          },
        },
      ],
      { ...negotiation, lastInteraction: taken, players: [germans, mongols] }
    );

    expect(
      'what an exchange took is said by nobody',
      lines().map((line) => line.startsWith('In exchange, the Germans take')),
      [true, false]
    );

    enter(top());

    // The hand-over at peace (#450), the scene again, with Good bye the one answer left.
    reset();
    ask(
      'negotiation.next-step',
      [{ id: 'goodbye', value: { ...terminate, by: mongols } }],
      {
        ...negotiation,
        lastInteraction: {
          _: 'Dialogue',
          __: ['Dialogue', 'Proposal', 'Interaction'],
          key: 'handover',
          by: germans,
          for: [mongols],
        },
        players: [germans, mongols],
      }
    );

    expect('"You respond..." is said by nobody', lines(), [
      'You respond...',
      'You: Good bye!',
    ]);

    enter(top());

    // Answers by two players can't say which is the player's: every line is named, none You. A player sent without
    //  an id isn't taken for the player either.
    reset();
    ask(
      'negotiation.next-step',
      [
        { id: 'goodbye', value: { ...terminate, by: mongols } },
        { id: 'theirs', value: { ...terminate, by: germans } },
      ],
      {
        ...negotiation,
        lastInteraction: welcome(mongols, germans),
        players: [mongols, germans],
      }
    );

    expect('answers by two players: the line is named, not You', lines(), [
      'Genghis Khan: Greetings from Genghis Khan, leader of the powerful Mongols.',
    ]);

    choose('goodbye');

    // As a player with no id would arrive.
    const nameless = { ...mongols, id: undefined } as unknown as typeof mongols;

    reset();
    ask(
      'negotiation.next-step',
      [{ id: 'goodbye', value: { ...terminate, by: nameless } }],
      {
        ...negotiation,
        lastInteraction: welcome(nameless, germans),
        players: [nameless, germans],
      }
    );

    expect('a player without an id is named, not You', lines(), [
      'Genghis Khan: Greetings from Genghis Khan, leader of the powerful Mongols.',
      'Genghis Khan: Good bye!',
    ]);

    enter(top());
  }

  // A step of the talks with several answers: the player's own, labelled as theirs.
  reset();
  ask(
    'negotiation.next-step',
    [
      { id: 'accept', value: resolution('Accept') },
      { id: 'decline', value: resolution('Decline') },
    ],
    negotiation
  );

  expect(
    "a step with several answers is a list of the player's own",
    [keysCleared, labels()],
    [1, ['Pay the tribute.', 'We will not pay.']]
  );

  choose('decline');

  expect(
    'and sends the one chosen',
    [open().length, sent],
    [0, [['chooseFromList', 'decline']]]
  );

  // After a hand-over the engine offers the demand first: Good bye is listed first, so Enter leaves the talks (#502).
  reset();
  ask(
    'negotiation.next-step',
    [
      {
        id: 'demand',
        value: {
          _: 'DemandTribute',
          __: ['DemandTribute', 'Proposal', 'Interaction'],
          kind: 'gold',
        },
      },
      { id: 'goodbye', value: terminate },
    ],
    negotiation
  );

  expect('Good bye is listed before the demand', labels(), [
    'Good bye!',
    'Demand tribute.',
  ]);

  choose();

  expect(
    'and Enter with nothing moved sends it',
    [open().length, sent],
    [0, [['chooseFromList', 'goodbye']]]
  );

  // Talks the player leads (Civ2's, M2d): the favours and the gifts under an entry each, which opens their list, with
  //  Back; choosing an entry sends nothing.
  const proposal = (_: string, fields: object = {}) => ({
    _,
    __: [_, 'Proposal', 'Interaction'],
    ...fields,
  });

  reset();
  ask(
    'negotiation.next-step',
    [
      { id: 'peace', value: proposal('OfferPeace') },
      { id: 'maps', value: proposal('ShareMaps') },
      {
        id: 'gift',
        value: proposal('Gift', {
          kind: 'gold',
          gift: { _: 'Gold', value: 30 },
        }),
      },
      { id: 'goodbye', value: terminate },
    ],
    negotiation
  );

  expect(
    'the classic menu lists the favours and the gifts as entries',
    labels(),
    ['Good bye!', 'Propose a peace treaty.', 'Ask a favor…', 'Offer a gift…']
  );

  choose(
    (
      Array.from(top().querySelectorAll('option')).find(
        (option) => option.textContent === 'Offer a gift…'
      ) as HTMLOptionElement
    ).value
  );

  expect(
    'the gifts’ entry opens the gift picker, sending nothing',
    [labels(), sent],
    [['Give them 30 gold.', 'Back'], []]
  );

  choose('@back');

  expect('Back returns to the menu', labels().length, 4);

  // Escape in a group's list is Back too.
  choose(
    (
      Array.from(top().querySelectorAll('option')).find(
        (option) => option.textContent === 'Ask a favor…'
      ) as HTMLOptionElement
    ).value
  );
  top().dispatchEvent(
    new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'Escape',
    })
  );
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'Escape in the favours’ list returns to the menu, sending nothing',
    [labels().length, sent, open().length],
    [4, [], 1]
  );

  choose('peace');

  expect(
    'and a proposal chosen there is sent',
    [open().length, sent],
    [0, [['chooseFromList', 'peace']]]
  );

  // Any other list, Random among the civilizations.
  reset();

  const civilizations = ['Babylonian', 'Roman', 'Zulu'].map((name) => ({
      id: `civilization-${name}`,
      value: civilization(name),
    })),
    random = Math.random;

  ask('choose-civilization', civilizations);

  expect('Random is offered first among the civilizations', labels(), [
    'Random',
    'Babylonian',
    'Roman',
    'Zulu',
  ]);

  Math.random = () => 0.99;
  choose('@random');
  Math.random = random;

  expect('and is answered with one of those offered, not with Random', sent, [
    ['chooseFromList', 'civilization-Zulu'],
  ]);

  reset();
  ask('choose-civilization', civilizations);
  choose('civilization-Roman');

  expect('a civilization chosen is sent as itself', sent, [
    ['chooseFromList', 'civilization-Roman'],
  ]);

  reset();
  ask('choose-leader', [
    { id: 'leader-1', value: { _: 'Hammurabi' } },
    { id: 'leader-2', value: { _: 'Nebuchadnezzar' } },
  ]);

  expect(
    'Random is for the civilizations alone',
    labels().includes('Random'),
    false
  );

  choose('leader-2');

  // A save from before there were difficulty levels, the levels sent easiest first.
  reset();
  stored.set('civ.difficulty', 'King');

  const levels = ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor'].map(
    (name) => ({ id: `level-${name}`, value: { _: name } })
  );

  ask('choose-difficulty', levels);

  expect('the difficulty levels are labelled, easiest first', labels(), [
    'Chieftain (easiest)',
    'Warlord',
    'Prince',
    'King',
    'Emperor (toughest)',
  ]);
  expect(
    'the one chosen last is preselected',
    (top().querySelector('select') as HTMLSelectElement).value,
    'level-King'
  );

  choose('level-Warlord');

  expect(
    'the one chosen is sent, and remembered for the next',
    [sent, stored.get('civ.difficulty')],
    [[['chooseFromList', 'level-Warlord']], 'Warlord']
  );

  // The stress runner, with its windows off: what it is automating is answered at once.
  reset();

  const handed: string[] = [],
    automating = new Set(['automated-1']);

  debugFlags.uiStressRunner = {
    automateChoice: (_window, choiceId, onChoose) => {
      handed.push(choiceId);
      onChoose(choiceId);
    },
    isAutomatingChoice: (choiceId: string) => automating.has(choiceId),
  } as StressRunnerHandle;
  debugFlags.stressUiWindowsEnabled = false;

  ask('choose-leader', [
    { id: 'automated-1', value: { _: 'Hammurabi' } },
    { id: 'automated-2', value: { _: 'Nebuchadnezzar' } },
  ]);

  expect(
    'with its windows off, a choice the stress runner automates is answered at once, with no window',
    [keysCleared, open().length, handed, sent],
    [1, 0, [], [['chooseFromList', 'automated-1']]]
  );

  // With them on, it is handed each window, the first choice selected.
  reset();
  debugFlags.stressUiWindowsEnabled = true;

  ask('choose-leader', [
    { id: 'automated-1', value: { _: 'Hammurabi' } },
    { id: 'automated-2', value: { _: 'Nebuchadnezzar' } },
  ]);

  expect(
    'with them on, it is handed the list, the first choice selected',
    [open().length, handed, sent],
    [1, ['automated-1'], [['chooseFromList', 'automated-1']]]
  );

  open().forEach((window) => window.remove());
  reset();
  ask(
    'negotiation.next-step',
    [{ id: 'choice-2', value: terminate }],
    negotiation
  );

  expect(
    'and a step of the talks with one answer',
    [handed, sent],
    [['automated-1', 'choice-2'], [['chooseFromList', 'choice-2']]]
  );

  // A menu of talks the player leads whose first choice is in a group (M2d): the stress runner is still handed that
  //  first choice, with its group's row selected.
  open().forEach((window) => window.remove());
  reset();
  handed.length = 0;
  ask(
    'negotiation.next-step',
    [
      {
        id: 'gift-1',
        value: proposal('Gift', {
          kind: 'gold',
          gift: { _: 'Gold', value: 30 },
        }),
      },
      { id: 'peace-1', value: proposal('OfferPeace') },
      { id: 'goodbye-1', value: terminate },
    ],
    negotiation
  );

  expect(
    'the stress runner answers a grouped first choice',
    [handed, sent],
    [['gift-1'], [['chooseFromList', 'gift-1']]]
  );

  debugFlags.uiStressRunner = null;
  open().forEach((window) => window.remove());

  // A choice a plugin has a window for (#2133), by its class: choosing it opens the window and answers nothing; the
  //  window answers, with any choice of the step; closed without an answer, the step is back.
  {
    const given: TalksChoiceContext[] = [],
      windows: Window[] = [],
      table: TalksChoice = {
        open: (context) => {
          const window = new Window('The table', 'On it', {
            classes: ['fixture-table'],
          });

          given.push(context);
          windows.push(window);

          return window;
        },
      },
      tables = (): number =>
        document.querySelectorAll('dialog.fixture-table[open]').length,
      step = (): void =>
        ask(
          'negotiation.next-step',
          [
            { id: 'bye', value: terminate },
            { id: 'table', value: proposal('FixtureTable') },
          ],
          negotiation
        ),
      errors: unknown[] = [],
      error = console.error,
      // Closed, a window may still answer until the microtasks are done.
      settled = (): Promise<void> => new Promise((done) => setTimeout(done));

    let unregister = talksChoices.register('FixtureTable', table);

    reset();
    step();

    expect(
      'a step with such a choice is shown as any other',
      [open().length, tables()],
      [1, 0]
    );

    choose('table');

    expect(
      'choosing it opens its window, and answers nothing',
      [
        open().length,
        tables(),
        sent,
        given[0]!.choice.id,
        given[0]!.choices.map(({ id }) => id),
      ],
      [1, 1, [], 'table', ['bye', 'table']]
    );

    windows[0]!.close();
    await settled();

    expect(
      'closed without an answer, the step is shown again',
      [open().length, tables(), sent],
      [1, 0, []]
    );

    choose('table');
    given[1]!.answer('table');
    given[1]!.answer('bye');

    expect(
      'its answer is sent once, and closes it, with no step after it',
      [open().length, sent],
      [0, [['chooseFromList', 'table']]]
    );

    // As the interfaces' own windows do.
    reset();
    step();
    choose('table');
    windows.at(-1)!.close();
    given.at(-1)!.answer('table');
    await settled();

    expect(
      'one that closes itself and then answers is heard',
      [open().length, sent],
      [0, [['chooseFromList', 'table']]]
    );

    reset();
    step();
    choose('table');

    const refused = ((): boolean => {
      try {
        given.at(-1)!.answer('nope');

        return false;
      } catch {
        return true;
      }
    })();

    expect(
      'an answer that was never offered is refused, and its window stays',
      [refused, tables(), sent],
      [true, 1, []]
    );

    given.at(-1)!.answer('bye');

    expect('and it can still answer', sent, [['chooseFromList', 'bye']]);

    reset();
    step();
    choose('bye');

    expect(
      'the other choices answer as they did',
      [open().length, sent],
      [0, [['chooseFromList', 'bye']]]
    );

    unregister();
    unregister = talksChoices.register('FixtureTable', {
      ...table,
      opensFirst: ({ choices }) => choices.length === 2,
    });
    reset();
    step();

    expect(
      'one that opens first is shown in place of the step',
      [open().length, tables()],
      [1, 1]
    );

    windows.at(-1)!.close();
    await settled();

    expect(
      'and the step is behind it',
      [open().length, tables(), sent],
      [1, 0, []]
    );

    choose('bye');

    // A window that can't be opened leaves the step as it is without one.
    unregister();
    unregister = talksChoices.register('FixtureTable', {
      open: (context) => {
        given.push(context);

        throw new Error('no table');
      },
    });
    console.error = (...args: unknown[]) => errors.push(args);
    reset();
    step();
    choose('table');

    expect(
      'a window that fails is logged, and the step shown again',
      [open().length, errors.length, sent],
      [1, 1, []]
    );

    given.at(-1)!.answer('table');

    expect(
      'what it left behind answers nothing',
      [open().length, sent],
      [1, []]
    );

    choose('table');
    console.error = error;

    expect('where the choice is then answered as any other', sent, [
      ['chooseFromList', 'table'],
    ]);

    // Nothing to close, or only a promise of it, is no window either.
    console.error = (...args: unknown[]) => errors.push(args);

    for (const opened of [undefined, Promise.resolve(null)]) {
      unregister();
      unregister = talksChoices.register('FixtureTable', {
        open: () => opened as never,
      });
      errors.splice(0);
      reset();
      step();
      choose('table');

      expect(
        `nor can it give back ${
          opened === undefined ? 'nothing' : 'a promise'
        }`,
        [open().length, errors.length, sent],
        [1, 1, []]
      );
      choose('bye');
    }

    console.error = error;

    // What a plugin's own proposal says, in the player's answers.
    const silence = interactionWords.register('FixtureTable', (_, own) =>
      own ? 'Let us put it on the table.' : null
    );

    reset();
    step();

    expect(
      'a plugin words its own proposal',
      labels().includes('Let us put it on the table.'),
      true
    );

    choose('bye');
    silence();

    // The stress runner answers the steps themselves.
    unregister();
    unregister = talksChoices.register('FixtureTable', {
      ...table,
      opensFirst: () => true,
    });
    debugFlags.uiStressRunner = {
      isAutomatingChoice: () => false,
      automateChoice: () => {},
    } as unknown as StressRunnerHandle;
    step();

    expect('under the stress runner no such window opens', tables(), 0);

    debugFlags.uiStressRunner = null;
    open().forEach((window) => window.remove());
    reset();
    step();

    expect('its window is open as the game is left', tables(), 1);

    dispose();
    windows.at(-1)!.close();
    await settled();

    expect(
      'closed with the game, it brings no step back',
      [open().length, sent],
      [0, []]
    );

    unregister();
  }

  expect('the disposer stops listening', receiver, null);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL choiceHandler: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS choiceHandler: ${checks} checks\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL choiceHandler: ${error.stack ?? error}\n`);
  process.exit(1);
});
