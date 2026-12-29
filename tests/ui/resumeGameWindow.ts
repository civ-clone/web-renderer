// The resume window (#608), the real `ResumeGameWindow` built under linkedom from a save's seats: what it asks the
//  worker for, the rows it shows (each civilization and leader by name, who plays it, a person's name, and the AI
//  when there is a choice), the one-human rule as seats are changed, an AI the build lacks kept as the file names it,
//  and what Resume hands back (only the seats changed, the default AI as nothing) or Close (nothing: no load).
// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/selectValue';
import ResumeGameWindow from '@civ-clone/ui-menus/components/ResumeGameWindow';
import { SeatChanges } from '@civ-clone/ui-protocol/lib/savedSeats';
import Request from '@civ-clone/core-data-client/Request';
import Transport from '@civ-clone/ui-client/Transport';
import { setHosting } from '@civ-clone/ui-client/lib/hosting';
import i18next from 'i18next';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL resumeGameWindow: stopped after ${checks} checks, before the end\n`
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

// A save as the page reads one: three players, the first a person's, with civilizations and leaders as entities, and
//  the pairs that have met, as a contact each (#955): by default, everyone has met everyone. And a `Sighting` for each
//  seer and seen given, as Civ1's rules keep one of a city seen, one way, and a `TemporaryEmbassy` for each holder and
//  host given, as Civ2's rules give a Wonder's owner (#2050), one way too.
const MET_ALL: [string, string][] = [
  ['Player-1', 'Player-2'],
  ['Player-1', 'Player-3'],
  ['Player-2', 'Player-3'],
];

const save = (
  clients: any[],
  met: [string, string][] = MET_ALL,
  sightings: [string, string][] = [],
  embassies: [string, string][] = [],
  plugins: { [name: string]: string } = {},
  cityStates: string[] = [],
  // Whose turn it was saved at, where it says, and whose it is to open.
  current: string[] = [],
  opensAs?: string
) => ({
  ...(opensAs === undefined ? {} : { opensAs }),
  clients,
  engine: { plugins },
  registries: {
    players: ['Player-1', 'Player-2', 'Player-3'],
    ...(current.length > 0 ? { currentPlayers: current } : {}),
    interactions: [
      ...met.map((_, index) => `Contact-${index + 1}`),
      ...sightings.map((_, index) => `Sighting-${index + 1}`),
      ...embassies.map((_, index) => `TemporaryEmbassy-${index + 1}`),
      // What one thinks of another is kept before they meet, so it isn't meeting, nor is civ1-diplomacy's call to war,
      //  and a hand-edited entry with no type name doesn't stop the list.
      'AttitudeRecord-1',
      'WarCall-1',
      'Odd-1',
    ],
  },
  entities: [
    ...cityStates.map((player, index) => ({
      id: `CityState-${index + 1}`,
      type: 'CityState',
      state: { _player: { $ref: player } },
    })),
    ...met.map(([a, b], index) => ({
      id: `Contact-${index + 1}`,
      type: 'Contact',
      state: { _players: { $set: [{ $ref: a }, { $ref: b }] } },
    })),
    ...sightings.map(([seer, seen], index) => ({
      id: `Sighting-${index + 1}`,
      type: 'Sighting',
      state: {
        _players: { $set: [{ $ref: seer }, { $ref: seen }] },
        _seer: { $ref: seer },
        _seen: { $ref: seen },
      },
    })),
    ...embassies.map(([holder, host], index) => ({
      id: `TemporaryEmbassy-${index + 1}`,
      type: 'TemporaryEmbassy',
      state: {
        _players: { $set: [{ $ref: holder }, { $ref: host }] },
        _holder: { $ref: holder },
        _host: { $ref: host },
        _provider: 'civ2-wonder:marco-polos-embassy',
      },
    })),
    {
      id: 'WarCall-1',
      type: 'WarCall',
      state: {
        _players: { $set: [{ $ref: 'Player-1' }, { $ref: 'Player-3' }] },
      },
    },
    {
      id: 'Odd-1',
      // A hand-edited file's: not a type name at all.
      type: 5 as unknown as string,
      state: {
        _players: { $set: [{ $ref: 'Player-1' }, { $ref: 'Player-3' }] },
      },
    },
    {
      id: 'AttitudeRecord-1',
      type: 'AttitudeRecord',
      state: {
        _players: { $set: [{ $ref: 'Player-1' }, { $ref: 'Player-3' }] },
      },
    },
    {
      id: 'Player-1',
      type: 'Player',
      state: { _civilization: { $ref: 'Roman-1' } },
    },
    {
      id: 'Player-2',
      type: 'Player',
      state: { _civilization: { $ref: 'Zulu-1' } },
    },
    {
      id: 'Player-3',
      type: 'Player',
      state: { _civilization: { $ref: 'Greek-1' } },
    },
    {
      id: 'Roman-1',
      type: 'Roman',
      state: { _leader: { $ref: 'JuliusCaesar-1' } },
    },
    { id: 'Zulu-1', type: 'Zulu', state: { _leader: { $ref: 'Shaka-1' } } },
    {
      id: 'Greek-1',
      type: 'Greek',
      state: { _leader: { $ref: 'Alexander-1' } },
    },
    { id: 'JuliusCaesar-1', type: 'JuliusCaesar', state: {} },
    { id: 'Shaka-1', type: 'Shaka', state: {} },
    { id: 'Alexander-1', type: 'Alexander', state: {} },
    { id: 'Player-9', type: 'Player', state: {} },
  ],
});

const SAVED = [
  {
    playerId: 'Player-1',
    kind: 'human',
    module: 'DataTransferClient',
    name: 'Dom',
  },
  { playerId: 'Player-2', kind: 'ai', module: 'SimpleAIClient' },
  { playerId: 'Player-3', kind: 'ai', module: 'OtherAIClient' },
  // The barbarians' (#169), and a player the game no longer has: neither is a seat.
  { playerId: 'Player-8', kind: 'ai', module: 'BarbarianClient' },
  { playerId: 'Player-9', kind: 'ai', module: 'SimpleAIClient' },
];

type Sent = { channel: string; args: unknown[] };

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

    option.selected = true;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  },
  type = (element: Element, value: string): void => {
    (element as HTMLInputElement).value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
  };

const open = async ({
  aiClients = ['SimpleAIClient'],
  clients = SAVED,
  met = MET_ALL,
  sightings = [],
  embassies = [],
  plugins = {},
  cityStates = [],
  current = [],
  opensAs,
  extra = {},
}: {
  // What else the file has, at its top.
  extra?: { [name: string]: unknown };
  current?: string[];
  opensAs?: string;
  aiClients?: string[];
  clients?: any[];
  met?: [string, string][];
  sightings?: [string, string][];
  embassies?: [string, string][];
  plugins?: { [name: string]: string };
  cityStates?: string[];
} = {}) => {
  const log: Sent[] = [],
    transport = {
      request: async (request: Request): Promise<unknown> => {
        log.push({ channel: request.channel(), args: request.args() });

        return request.channel() === 'aiClients' ? aiClients : undefined;
      },
    } as unknown as Transport,
    settled: { result: SeatChanges | null | 'pending' } = {
      result: 'pending',
    },
    asked = ResumeGameWindow.ask(transport, {
      ...save(
        clients,
        met,
        sightings,
        embassies,
        plugins,
        cityStates,
        current,
        opensAs
      ),
      ...extra,
    }).then((result) => (settled.result = result));

  await settle();

  const element = document.querySelector('.resume-game-window') as HTMLElement;

  return {
    asked,
    element,
    log,
    settled,
    rows: () =>
      Array.from(
        element.querySelectorAll('table.seats tbody tr')
      ) as HTMLElement[],
    cell: (row: HTMLElement, name: string) =>
      row.querySelector(`[name=${name}]`) as HTMLSelectElement &
        HTMLInputElement,
    text: (row: HTMLElement) =>
      Array.from(row.querySelectorAll('td'))
        .slice(0, 3)
        .map((cell) => cell.textContent),
    disabled: (select: Element): string[] =>
      Array.from(select.querySelectorAll('option'))
        .filter((option) => (option as HTMLOptionElement).disabled)
        .map((option) => (option as HTMLOptionElement).value),
    values: (select: Element): string[] =>
      Array.from(select.querySelectorAll('option')).map(
        (option) => (option as HTMLOptionElement).value
      ),
    resume: () => element.querySelector('button.resume') as HTMLButtonElement,
    closeBox: () => element.querySelector('.close') as HTMLElement,
  };
};

(async (): Promise<void> => {
  await i18next.init({
    lng: 'en',
    resources: {
      en: {
        translation: {
          GameSetup: {
            ai: 'AI',
            civilization: 'Civilization',
            computer: 'Computer',
            human: 'Human',
            kind: 'Played by',
            leader: 'Leader',
            name: 'Name',
            seat: '#',
          },
          ResumeGame: {
            intro: 'Who plays each civilization?',
            'by-computer': 'the computer for {{name}}',
            'by-computer-unnamed': 'the computer',
            'old-file': 'Old: turn {{turn}} by {{name}}',
            'opens-as-other': 'Not theirs to open',
            somebody: 'somebody',
            split:
              'Split: mine turn {{mineTurn}} by {{mine}}, theirs turn {{theirsTurn}} by {{theirs}}',
            'opens-as': 'Opens as seat {{number}}',
            'opens-as-named': 'Opens as {{name}}, seat {{number}}',
            'opens-as-hosted': 'Hosted as seat {{number}}',
            'opens-as-hosted-named': 'Hosted as {{name}}, seat {{number}}',
            hosting: '{{count}} joined',
            where: 'Playing from',
            'where-away': 'Away',
            'where-guest': 'Joined {{number}}',
            'where-guest-named': '{{name}} (joined {{number}})',
            'where-here': 'Here',
            resume: 'Resume',
            title: 'Resume game',
            'unknown-leader': 'Unknown leader',
            'unmet-player': 'Unmet player {{number}}',
          },
        },
        civilization: {
          Roman: { name: 'Romans' },
          Zulu: { name: 'Zulus' },
          Leader: { JuliusCaesar: { name: 'Julius Caesar' } },
        },
      },
    },
  });

  // As the file has it.
  {
    const view = await open();

    expect(
      'the window asks the worker which AI clients there are',
      view.log.map(({ channel }) => channel),
      ['aiClients']
    );
    expect(
      'a row per seat, the barbarians and a player the game no longer has aside, naming civilization and leader',
      view.rows().map(view.text),
      [
        ['1', 'Romans', 'Julius Caesar'],
        ['2', 'Zulus', 'Shaka'],
        ['3', 'Greek', 'Alexander'],
      ]
    );
    expect(
      'who plays each, with the name the person gave',
      view
        .rows()
        .map((row) => [
          view.cell(row, 'kind').value,
          view.cell(row, 'name').value,
          view.cell(row, 'name').hidden,
        ]),
      [
        ['human', 'Dom', false],
        ['computer', '', true],
        ['computer', '', true],
      ]
    );
    expect(
      'with one AI in this build, the AI column is still shown, as a seat names one the build lacks',
      view.rows().map((row) => view.values(view.cell(row, 'ai'))),
      [
        ['SimpleAIClient'],
        ['SimpleAIClient'],
        ['SimpleAIClient', 'OtherAIClient'],
      ]
    );
    expect(
      'and that seat keeps the AI the file names',
      view.cell(view.rows()[2], 'ai').value,
      'OtherAIClient'
    );
    expect(
      'the other seats cannot be made human while one is',
      view.rows().map((row) => view.disabled(view.cell(row, 'kind'))),
      [[], ['human'], ['human']]
    );

    // Nothing changed: Resume hands back nothing to change.
    click(view.resume());
    await settle();

    expect(
      'Resume with nothing changed hands back no changes',
      view.settled.result,
      {}
    );
    expect(
      'and closes the window',
      document.querySelector('.resume-game-window'),
      null
    );
  }

  // Only the computer plays a city state, so it isn't listed (#2299), nor counted among the unmet.
  {
    const view = await open({
        cityStates: ['Player-2'],
        met: [],
      }),
      cells = (row: Element) =>
        [...row.querySelectorAll('td')].slice(0, 2).map((td) => td.textContent);

    expect('a city state is not among the seats', view.rows().map(cells), [
      ['1', 'Romans'],
      ['2', 'Unmet player 1'],
    ]);

    choose(view.cell(view.rows()[0], 'kind'), 'computer');

    click(view.resume());
    await settle();

    expect('and it is not among the seats changed', view.settled.result, {
      'Player-1': { kind: 'computer' },
    });
  }

  // The person hands their seat to the computer and takes another, with a name.
  {
    const view = await open({ aiClients: ['SimpleAIClient', 'OtherAIClient'] });

    choose(view.cell(view.rows()[0], 'kind'), 'computer');

    expect(
      'once no seat is human, any may be made so',
      view.rows().map((row) => view.disabled(view.cell(row, 'kind'))),
      [[], [], []]
    );
    expect(
      "and the computer's seat shows its AI, not a name",
      [
        view.cell(view.rows()[0], 'ai').hidden,
        view.cell(view.rows()[0], 'name').hidden,
      ],
      [false, true]
    );

    choose(view.cell(view.rows()[1], 'kind'), 'human');
    type(view.cell(view.rows()[1], 'name'), ' Pat ');
    choose(view.cell(view.rows()[2], 'ai'), 'SimpleAIClient');

    expect(
      'the others are held again',
      view.rows().map((row) => view.disabled(view.cell(row, 'kind'))),
      [['human'], [], ['human']]
    );

    click(view.resume());
    await settle();

    expect(
      'Resume hands back the seats changed: the computer with the default AI as nothing, the person with their name, an AI changed',
      view.settled.result,
      {
        'Player-1': { kind: 'computer' },
        'Player-2': { kind: 'human', name: 'Pat' },
        'Player-3': { kind: 'computer' },
      }
    );
  }

  // Closed instead: no load.
  {
    const view = await open();

    click(view.closeBox());
    await settle();

    expect('closing the window hands back nothing', view.settled.result, null);
    expect(
      'and the window is gone',
      document.querySelector('.resume-game-window'),
      null
    );
  }

  // A name untouched is no change, however it was saved; the file's ids are the keys, whatever they are.
  {
    const view = await open({
      clients: [
        {
          playerId: 'Player-1',
          kind: 'human',
          module: 'DataTransferClient',
          name: ' Bob ',
        },
        { playerId: 'Player-2', kind: 'ai', module: 'SimpleAIClient' },
      ],
    });

    click(view.resume());
    await settle();

    expect(
      'a saved name with spaces around it is not a change',
      view.settled.result,
      {}
    );
  }

  // A civilization the person hasn't met goes unnamed (#955), numbered among the unmet, and taking it over doesn't
  //  name it: the seats as saved decide.
  {
    const view = await open({ met: [['Player-2', 'Player-3']] });

    expect(
      "the person's own seat is named, and the ones they haven't met are not",
      view.rows().map(view.text),
      [
        ['1', 'Romans', 'Julius Caesar'],
        ['2', 'Unmet player 1', 'Unknown leader'],
        ['3', 'Unmet player 2', 'Unknown leader'],
      ]
    );

    choose(view.cell(view.rows()[0], 'kind'), 'computer');
    choose(view.cell(view.rows()[1], 'kind'), 'human');

    expect(
      'taking over an unmet seat leaves it unnamed',
      view.rows().map(view.text)[1],
      ['2', 'Unmet player 1', 'Unknown leader']
    );

    click(view.closeBox());
    await settle();
  }

  {
    const view = await open({ met: [['Player-1', 'Player-2']] });

    expect('one met and one not', view.rows().map(view.text), [
      ['1', 'Romans', 'Julius Caesar'],
      ['2', 'Zulus', 'Shaka'],
      ['3', 'Unmet player 1', 'Unknown leader'],
    ]);

    click(view.closeBox());
    await settle();
  }

  // A city seen is a one-way meeting (Civ1's `Sighting`): the person names a civilization they've seen a city of, not
  //  one that has only seen theirs.
  {
    const view = await open({
      met: [],
      sightings: [
        ['Player-1', 'Player-2'],
        ['Player-3', 'Player-1'],
      ],
    });

    expect(
      'a civilization the person has seen a city of is named, one that has only seen theirs is not',
      view.rows().map(view.text),
      [
        ['1', 'Romans', 'Julius Caesar'],
        ['2', 'Zulus', 'Shaka'],
        ['3', 'Unmet player 1', 'Unknown leader'],
      ]
    );

    click(view.closeBox());
    await settle();
  }

  // A Wonder's embassy with everyone is one way too (Civ2's `TemporaryEmbassy`, #2050): the person names a civilization
  //  they hold one with, not one that holds one with them.
  {
    const view = await open({
      met: [],
      embassies: [
        ['Player-1', 'Player-2'],
        ['Player-3', 'Player-1'],
      ],
    });

    expect(
      'a civilization the person has a temporary embassy with is named, one that has one with theirs is not',
      view.rows().map(view.text),
      [
        ['1', 'Romans', 'Julius Caesar'],
        ['2', 'Zulus', 'Shaka'],
        ['3', 'Unmet player 1', 'Unknown leader'],
      ]
    );

    click(view.closeBox());
    await settle();
  }

  // Civ2's rules keep no `Sighting` now (#2050): one in a game played with them is left over from civ2-wonder 0.1.10,
  //  which kept one for a Wonder's owner that outlived the Wonder, so it names nobody.
  {
    const view = await open({
      met: [],
      sightings: [['Player-1', 'Player-2']],
      plugins: { '@civ-clone/civ2-wonder': '0.1.10' },
    });

    expect(
      "a Sighting left in a Civ2 game's file names nobody",
      view.rows().map(view.text),
      [
        ['1', 'Romans', 'Julius Caesar'],
        ['2', 'Unmet player 1', 'Unknown leader'],
        ['3', 'Unmet player 2', 'Unknown leader'],
      ]
    );

    click(view.closeBox());
    await settle();
  }

  // With two people's seats (#2128), a civilization is named only if the person the file opens as has met it: here the
  //  first, as the file says nothing of whose it is. Their own always is, and the other person's is not until they meet.
  {
    const view = await open({
      clients: [
        SAVED[0],
        { playerId: 'Player-2', kind: 'human', module: 'DataTransferClient' },
        SAVED[2],
      ],
      met: [['Player-1', 'Player-3']],
    });

    expect(
      "two people's seats: what the one the file opens as has met is named, and the other person's is not",
      view.rows().map(view.text),
      [
        ['1', 'Romans', 'Julius Caesar'],
        ['2', 'Unmet player 1', 'Unknown leader'],
        ['3', 'Greek', 'Alexander'],
      ]
    );

    click(view.closeBox());
    await settle();
  }

  // Watching a game nobody plays: there is no one to spoil it for.
  {
    const view = await open({
      clients: SAVED.map((client) => ({
        ...client,
        kind: 'ai',
        module:
          client.module === 'DataTransferClient'
            ? 'SimpleAIClient'
            : client.module,
      })),
      met: [],
    });

    expect(
      "with no person's seat, every seat is named",
      view
        .rows()
        .map(view.text)
        .map(([, civilization]) => civilization),
      ['Romans', 'Zulus', 'Greek']
    );

    click(view.closeBox());
    await settle();
  }

  // A game passed between people (#2128), which isn't offered unless the page's address asks for it: saved at the
  //  second person's turn, who has met the third player and not the first.
  {
    const people = [
        { ...SAVED[0], name: 'Ann' },
        {
          playerId: 'Player-2',
          kind: 'human',
          module: 'DataTransferClient',
          name: 'Bob',
        },
        SAVED[2],
      ],
      passed = {
        clients: people,
        met: [['Player-2', 'Player-3']] as [string, string][],
        current: ['Player-2', 'Player-3'],
      },
      opensAs = (view: Awaited<ReturnType<typeof open>>) =>
        Array.from(view.element.querySelectorAll('p'))
          .filter((paragraph) => !paragraph.hidden)
          .map((paragraph) => paragraph.textContent)
          .slice(1);

    let view = await open(passed);

    expect(
      'a file with two people’s seats shows both, and no third may be added where that isn’t offered',
      view.rows().map((row) => view.disabled(view.cell(row, 'kind'))),
      [[], [], ['human']]
    );
    expect(
      'it names what the player whose turn it is knows, their own seat included, and not the other person’s',
      view
        .rows()
        .map(view.text)
        .map(([, civilization]) => civilization),
      ['Unmet player 1', 'Zulus', 'Greek']
    );
    expect('and says whose seat it opens at', opensAs(view), [
      'Opens as Bob, seat 2',
    ]);

    // Bob's seat handed to the computer: the file then opens at the person left, and is one person's game.
    choose(view.cell(view.rows()[1], 'kind'), 'computer');

    expect(
      'with one person left, it says only that the file wasn’t theirs to open',
      opensAs(view),
      ['Not theirs to open']
    );

    choose(view.cell(view.rows()[1], 'kind'), 'human');

    expect('and no longer, once it is theirs again', opensAs(view), [
      'Opens as Bob, seat 2',
    ]);

    // Bob back, and the file as Ann's own save, taken while the third player moved: handed to the computer, her seat
    //  is no longer whose the file is, and it opens as the worker would have it, at the person left whose turn it is.
    click(view.closeBox());
    await settle();

    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: { search: '?p2p=1' },
    });

    view = await open({
      ...passed,
      clients: [...people.slice(0, 2), { ...people[1], playerId: 'Player-3' }],
      current: ['Player-3'],
      opensAs: 'Player-1',
    });

    expect('a file opens as whoever it says it is for', opensAs(view), [
      'Opens as Ann, seat 1',
    ]);

    choose(view.cell(view.rows()[0], 'kind'), 'computer');

    expect(
      'and with their seat handed to the computer, as the person whose turn it was saved at',
      opensAs(view),
      ['Opens as Bob, seat 3 Not theirs to open']
    );

    delete (globalThis as { location?: unknown }).location;

    click(view.closeBox());
    await settle();

    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: { search: '?p2p=1' },
    });

    view = await open();

    expect(
      'where it is offered, another seat may be made a person’s',
      view.rows().map((row) => view.disabled(view.cell(row, 'kind'))),
      [[], [], []]
    );

    const heading = (): boolean | undefined =>
        Array.from(view.element.querySelectorAll('table.seats th'))
          .find((column) => column.textContent === 'Playing from')
          ?.hasAttribute('hidden'),
      places = (): (string | null)[] =>
        view.rows().map((row) => {
          const where = view.cell(row, 'where');

          return where === null || where.hidden ? null : where.value;
        });

    expect(
      'with one person in it, nothing is said of where anybody plays from',
      [heading(), places()],
      [true, [null, null, null]]
    );

    choose(view.cell(view.rows()[2], 'kind'), 'human');

    expect(
      'and the file opens at the first person’s, saved at nobody’s turn',
      opensAs(view),
      ['Opens as Dom, seat 1']
    );
    expect(
      'with a second person, each of them can say the seat at this page is theirs',
      [heading(), places()],
      [false, ['here', null, 'away']]
    );

    click(view.closeBox());
    await settle();

    delete (globalThis as { location?: unknown }).location;

    // Hosted for others (#2128): who has joined can be given a person's seat, and the host says which is their own.
    {
      const said: string[] = [],
        wheres = (view: Awaited<ReturnType<typeof open>>) =>
          view
            .rows()
            .map((row) =>
              view.cell(row, 'where').hidden
                ? null
                : view.cell(row, 'where').value
            ),
        resumed = async (view: Awaited<ReturnType<typeof open>>) => {
          click(view.resume());
          await settle();

          return view.settled.result;
        };

      // With nobody joined, whoever opens a game with several people in it can still say which of them they are
      //  (#2128): the file was made for one of them, and may have come to another.
      {
        const alone = await open(passed);

        expect(
          'with nobody joined, a game with several people in it says whose seat is at this page, the file’s own player’s, and offers no more than this page and away',
          [wheres(alone), alone.values(alone.cell(alone.rows()[0], 'where'))],
          [
            ['away', 'here', null],
            ['here', 'away'],
          ]
        );
        expect(
          'resumed as it is, nothing is said of who is where',
          await resumed(alone),
          {}
        );

        const mine = await open(passed);

        choose(mine.cell(mine.rows()[0], 'where'), 'here');

        expect(
          'the other person says the seat is theirs: it is at this page, the file’s own player is away, and that is said to be a step to take knowingly',
          [wheres(mine), opensAs(mine)],
          [['here', 'away', null], ['Opens as Ann, seat 1 Not theirs to open']]
        );
        expect(
          'and resumed, their seat is said to be at this page, and nothing of the other',
          await resumed(mine),
          { 'Player-1': { kind: 'human', name: 'Ann', here: true } }
        );
      }

      setHosting({
        guests: () => ['guest-a', 'guest-b'],
        name: () => '',
        settingUp: () => said.push('setup'),
        waiting: () => said.push('waiting'),
      });

      let view = await open(passed);

      expect('whoever has joined is told a game is being set up', said, [
        'setup',
      ]);
      expect(
        'each person’s seat says where it is played from: the file’s own player at this page, the other away',
        wheres(view),
        ['away', 'here', null]
      );
      expect(
        'and offers this page, each of those who joined, and away',
        view.values(view.cell(view.rows()[0], 'where')),
        ['here', 'guest-a', 'guest-b', 'away']
      );
      expect(
        'a computer’s seat may be made a person’s for them, though that isn’t otherwise offered',
        view.rows().map((row) => view.disabled(view.cell(row, 'kind'))),
        [[], [], []]
      );

      // Bob, whom the file is for, has joined: the host is Ann.
      choose(view.cell(view.rows()[1], 'where'), 'guest-a');

      expect(
        'the seat at this page given to somebody who joined, the first person left has this page',
        wheres(view),
        ['here', 'guest-a', null]
      );
      expect('which is nobody else opening the file', opensAs(view).slice(-1), [
        'Hosted as Ann, seat 1',
      ]);

      choose(view.cell(view.rows()[2], 'kind'), 'human');
      choose(view.cell(view.rows()[2], 'where'), 'guest-a');

      expect(
        'somebody who joined has one seat: given another, the first is somebody away’s',
        wheres(view),
        ['here', 'away', 'guest-a']
      );

      choose(view.cell(view.rows()[1], 'where'), 'guest-b');

      expect(
        'Resume says where each person plays from, changed or not, and nothing of a seat that is away',
        await resumed(view),
        {
          'Player-1': { kind: 'human', name: 'Ann', here: true },
          'Player-2': { kind: 'human', name: 'Bob', remote: 'guest-b' },
          'Player-3': { kind: 'human', remote: 'guest-a' },
        }
      );
      expect(
        'and whoever was given no seat is told the host has yet to start a game for them',
        said,
        ['setup', 'waiting']
      );

      // A seat that stays away, unchanged, is the file's to say.
      view = await open(passed);
      choose(view.cell(view.rows()[0], 'where'), 'here');

      expect(
        'this page given to another person, whoever had it is away',
        wheres(view),
        ['here', 'away', null]
      );
      expect('and Resume says nothing of them', await resumed(view), {
        'Player-1': { kind: 'human', name: 'Ann', here: true },
      });

      // By the names they typed, which are theirs to choose: text, and told apart where two are the same.
      const labels = async (names: { [guest: string]: string }) => {
        setHosting({
          guests: () => ['guest-a', 'guest-b'],
          name: (guest) => names[guest] ?? '',
          settingUp: () => {},
          waiting: () => {},
        });

        const named = await open(passed),
          where = named.cell(named.rows()[0], 'where')!,
          found = [...where.querySelectorAll('option')].map((option) => [
            option.textContent,
            option.children.length,
          ]);

        click(named.closeBox());
        await settle();

        return found.slice(1, 3);
      };

      expect(
        'whoever has joined is offered by the name they typed, as plain text, and always by number too',
        await labels({ 'guest-a': 'Tom & <b>Jerry</b>' }),
        [
          ['Tom & <b>Jerry</b> (joined 1)', 0],
          ['Joined 2', 0],
        ]
      );
      expect(
        'so that two who typed the same, or what another choice says, are told apart',
        await labels({ 'guest-a': 'Away', 'guest-b': 'Away' }),
        [
          ['Away (joined 1)', 0],
          ['Away (joined 2)', 0],
        ]
      );

      // Everybody somewhere else.
      setHosting({
        guests: () => ['guest-a', 'guest-b'],
        name: () => '',
        settingUp: () => {},
        waiting: () => said.push('waiting'),
      });

      view = await open(passed);

      choose(view.cell(view.rows()[1], 'where'), 'guest-a');
      choose(view.cell(view.rows()[0], 'where'), 'guest-b');

      expect(
        'with everybody somewhere else and nobody at this page, the game can’t be resumed',
        [wheres(view), view.resume().disabled],
        [['guest-b', 'guest-a', null], true]
      );
      view.element.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
      await settle();

      expect('by Enter either', view.settled.result, 'pending');

      choose(view.cell(view.rows()[0], 'where'), 'away');

      expect(
        'and can once somebody is',
        [wheres(view), view.resume().disabled],
        [['here', 'guest-a', null], false]
      );

      said.length = 0;
      click(view.closeBox());
      await settle();

      expect(
        'closed instead, whoever has joined is told the host has yet to start',
        said,
        ['waiting']
      );

      setHosting(null);
    }

    // What this browser has seen of the game's being passed on, beside the file's history of it.
    const kept = new Map<string, string>(),
      entry = (id: string, turn: number, name?: string, computer = false) => ({
        id,
        turn,
        seat: 'Player-1',
        ...(name === undefined ? {} : { name }),
        ...(computer ? { computer: true } : {}),
      }),
      remembered = (): string[] =>
        (
          (
            JSON.parse(kept.get('civ.handovers') ?? '[]') as [
              string,
              { latest: { id: string }[] }
            ][]
          ).find(([game]) => game === 'game-1')?.[1].latest ?? []
        ).map(({ id }) => id),
      warned = (view: Awaited<ReturnType<typeof open>>) =>
        Array.from(view.element.querySelectorAll('p.resume-warning')).map(
          (paragraph) => [
            paragraph.textContent,
            paragraph.getAttribute('role'),
            paragraph.children.length,
          ]
        ),
      filed = (...handovers: unknown[]) => ({
        ...passed,
        extra: { game: 'game-1', handovers },
      }),
      resume = async (view: Awaited<ReturnType<typeof open>>) => {
        click(view.element.querySelector('button.resume') as HTMLElement);
        await settle();
      };

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string): string | null => kept.get(key) ?? null,
        setItem: (key: string, value: string): void =>
          void kept.set(key, value),
      },
    });

    view = await open(filed(entry('a', 1, 'Ann')));

    expect('a file of a game never seen here says nothing', warned(view), []);

    click(view.closeBox());
    await settle();

    expect(
      'and closed without resuming, nothing is remembered',
      remembered(),
      []
    );

    view = await open(filed(entry('a', 1, 'Ann')));
    await resume(view);

    expect('resumed, its history is what this browser has seen', remembered(), [
      'a',
    ]);

    view = await open(filed(entry('a', 1, 'Ann'), entry('b', 2, 'Bob')));

    expect('a file that continues it says nothing', warned(view), []);

    await resume(view);

    expect('and is then what is remembered', remembered(), ['a', 'b']);

    view = await open(filed(entry('a', 1, 'Ann'), entry('b', 2, 'Bob')));

    expect('the same file again says nothing', warned(view), []);

    await resume(view);

    view = await open(filed(entry('a', 1, 'Ann')));

    expect(
      'an older file says so, with the last handover seen, as text',
      warned(view),
      [['Old: turn 2 by Bob', 'alert', 0]]
    );

    await resume(view);

    expect(
      'and resumed all the same, it doesn’t replace what was seen, so it is old the next time too',
      [remembered(), view.settled.result],
      [['a', 'b'], {}]
    );

    const markup = '<img src=x onerror=alert(1)>';

    view = await open(
      filed(entry('a', 1, 'Ann'), entry('c', 3, markup), entry('d', 4))
    );

    expect(
      'a file that carried on differently says the game has split, where and by whom, a name as text whatever it is',
      warned(view),
      [[`Split: mine turn 2 by Bob, theirs turn 3 by ${markup}`, 'alert', 0]]
    );

    click(view.closeBox());
    await settle();

    expect('closed, the side seen here is kept', remembered(), ['a', 'b']);

    view = await open(
      filed(entry('a', 1, 'Ann'), entry('c', 3, undefined, true))
    );

    expect(
      'the computer given a person’s seat is said as that, named or not',
      warned(view),
      [['Split: mine turn 2 by Bob, theirs turn 3 by the computer', 'alert', 0]]
    );

    await resume(view);

    expect('resumed, the file’s side is the one kept here', remembered(), [
      'a',
      'c',
    ]);

    view = await open(
      filed(
        entry('a', 1, 'Ann'),
        entry('e', 5, '{{mine}} $t(ResumeGame.title)', true),
        entry('f', 6)
      )
    );

    expect(
      'named, the computer is said to play for them, and a name is never read as a text of the page’s own',
      warned(view),
      [
        [
          'Split: mine turn 3 by the computer, theirs turn 5 by the computer for {{mine}} $t(ResumeGame.title)',
          'alert',
          0,
        ],
      ]
    );

    click(view.closeBox());
    await settle();

    view = await open(filed(entry('a', 1, 'Ann'), entry('g', 7)));

    expect('and a person with no name is somebody', warned(view), [
      [
        'Split: mine turn 3 by the computer, theirs turn 7 by somebody',
        'alert',
        0,
      ],
    ]);

    click(view.closeBox());
    await settle();

    view = await open(
      filed(entry('a', 1, 'Ann'), { id: '<b>' }, entry('z', 9))
    );

    expect('a history is read only as far as it is one', warned(view), [
      ['Old: turn 3 by the computer', 'alert', 0],
    ]);

    click(view.closeBox());
    await settle();

    view = await open({ ...passed, extra: { handovers: [entry('q', 1)] } });

    expect(
      'a file that names no game is compared with nothing',
      warned(view),
      []
    );

    await resume(view);

    expect(
      'and remembered as nothing',
      kept.get('civ.handovers')?.includes('q'),
      false
    );

    delete (globalThis as { localStorage?: unknown }).localStorage;
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL resumeGameWindow: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS resumeGameWindow (${checks} checks)\n`);
})().catch((error) => {
  process.stderr.write(`FAIL resumeGameWindow: ${error.stack ?? error}\n`);
  process.exit(1);
});
