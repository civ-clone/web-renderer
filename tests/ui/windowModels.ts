// What the Civilopedia, the trade rates and the spaceship do with no page (#2237): `CivilopediaModel` loads, goes from
//  entry to entry and back, and says what applies now (#1310); `TradeRatesModel`, through `openTradeRates`, sends a move
//  once it pauses, and puts back or keeps the rates as it closes (#1058, #1169); and the spaceship is launched once. An
//  interface that draws nothing stands in for one.

import {
  Player,
  PlayerTradeRates,
  Spaceship,
  Tile,
} from '@civ-clone/ui-protocol/types';
import { KnownCity, openFindCity } from '@civ-clone/ui-client/lib/findCity';
import { ShownEnding, openGameOver } from '@civ-clone/ui-client/lib/gameOver';
import { GameOverDetails } from '@civ-clone/ui-protocol/reports';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';
import {
  guardLeaving,
  stopGuarding,
} from '@civ-clone/ui-component-window/leaveGuard';
import { hallOfFame } from '@civ-clone/ui-client/lib/hallOfFame';
import { setHosting } from '@civ-clone/ui-client/lib/hosting';
import { provideMainMenuReturn } from '@civ-clone/ui-client/lib/mainMenu';
import { gameWindows } from '@civ-clone/ui-client/lib/gameWindows';
import CivilopediaModel from '@civ-clone/ui-client/game/CivilopediaModel';
import {
  ShownSpaceship,
  openSpaceship,
} from '@civ-clone/ui-client/lib/spaceship';
import TradeRatesModel, {
  tradeRatesDelay,
} from '@civ-clone/ui-client/game/TradeRatesModel';
import Transport from '@civ-clone/ui-client/Transport';
import { beforeEndTurn } from '@civ-clone/ui-client/lib/endTurn';
import {
  openTradeRates,
  provideTradeRates,
  refreshTradeRates,
} from '@civ-clone/ui-client/lib/tradeRates';
import {
  SLOTS,
  registerInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import TradeRatesGate from '@civ-clone/ui-client/game/TradeRatesGate';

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

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL windowModels: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms)),
  entry = (key: string, effects: unknown[] = []) => ({
    key,
    name: key,
    kind: 'advance',
    effects,
  }),
  civilopedia = async (): Promise<void> => {
    const asked: string[] = [],
      now = { effects: [{ type: 'now' }], leadsTo: ['bronze/requires'] },
      transport = {
        request: async (request: { channel(): string; args(): unknown[] }) => {
          if (request.channel() === 'getCivilopedia') {
            return [entry('Pottery', [{ type: 'always' }]), entry('Writing')];
          }

          if (request.channel() === 'getRequirements') {
            return [];
          }

          asked.push(request.args()[0] as string);

          return request.args()[0] === 'Pottery' ? now : null;
        },
      } as unknown as Transport,
      model = new CivilopediaModel(transport, 'Writing'),
      told: string[] = [];

    model.onChange((what) => told.push(what));

    const before = [model.status(), model.page()];

    // The last asked for before they come is the one read, and the one before it isn't gone back to.
    model.show('Pottery');
    await wait();
    await wait();

    expect(
      'it loads, and reads the entry last asked for, with what applies now',
      [before, model.status(), model.shown(), model.page(), told, asked],
      [
        ['loading', null],
        'ready',
        'Pottery',
        {
          entry: { ...entry('Pottery', now.effects), leadsTo: now.leadsTo },
          everyCase: false,
        },
        ['loaded', 'effects'],
        ['Pottery'],
      ]
    );

    model.toggleEveryCase();
    expect('or every case', model.page(), {
      entry: {
        ...entry('Pottery', [{ type: 'always' }]),
        leadsTo: now.leadsTo,
      },
      everyCase: true,
    });

    model.show('Writing');
    model.show('Writing');
    model.show('NoSuchEntry');

    const path = [model.shown()];

    await wait();

    const nothingToSwitch = model.page()?.everyCase;

    model.back();
    path.push(model.shown());
    model.back();
    path.push(model.shown());
    model.back();
    path.push(model.shown());

    expect(
      'an entry read twice is gone back over once, one there isn’t is never read, and at the end there’s the index',
      [path, nothingToSwitch],
      [['Writing', 'Pottery', null, null], null]
    );

    const failed = new CivilopediaModel({
      request: () => Promise.reject(new Error('refused')),
    } as unknown as Transport);

    await wait();
    await wait();
    expect(
      'entries that never come are said to have failed',
      [failed.status(), failed.data(), failed.page()],
      ['failed', null, null]
    );
  };

const rates = (tax: number, science: number, max?: number): PlayerTradeRates =>
    ({
      id: 'rates',
      all: [
        { _: 'Tax', value: tax },
        { _: 'Research', value: science },
      ],
      ...(max === undefined ? {} : { maxRates: { Tax: max, Research: max } }),
    } as unknown as PlayerTradeRates),
  sentBy = () => {
    const sent: unknown[] = [];

    return {
      sent,
      transport: {
        send: (
          channel: string,
          given: { value?: unknown; name: string } | null
        ) => sent.push(given === null ? channel : given.value ?? given.name),
      } as unknown as Transport,
    };
  };

// An interface that draws nothing, and keeps what it was given.
let model: TradeRatesModel,
  ship: ShownSpaceship,
  ending: ShownEnding,
  found: { cities: KnownCity[]; show: (tile: Tile) => void };

const there = { shown: true },
  opened = () => {
    const listeners: (() => void)[] = [];

    return {
      close: () => listeners.splice(0).forEach((listener) => listener()),
      focus: () => {},
      on: (_: 'close', listener: () => void) => listeners.push(listener),
      shown: () => there.shown,
    };
  };

const tradeRates = async (): Promise<void> => {
  const gate = new TradeRatesGate(),
    stop = provideTradeRates(gate),
    { sent, transport } = sentBy(),
    open = () => openTradeRates(rates(40, 60), transport),
    answer = (): void => {
      while (!gate.answered());
    };

  const first = open();

  model.move([
    ['Tax', 70],
    ['Research', 30],
  ]);

  const atOnce = sent.length;

  await wait(tradeRatesDelay + 30);

  const paused = [...sent];

  first.close();

  expect(
    'a move is sent once it pauses, and closing puts back the rates it opened with',
    [atOnce, paused, sent.slice(1), gate.editing()],
    [
      0,
      [
        [
          ['Tax', 70],
          ['Research', 30],
        ],
      ],
      [
        [
          ['Tax', 40],
          ['Research', 60],
        ],
      ],
      false,
    ]
  );

  answer();
  sent.splice(0);
  open();
  model.move([
    ['Tax', 10],
    ['Research', 90],
  ]);
  model.keep();
  await wait(tradeRatesDelay + 30);
  expect('kept, they’re sent as it closes, once', sent.splice(0), [
    [
      ['Tax', 10],
      ['Research', 90],
    ],
  ]);

  answer();
  open();
  model.move([
    ['Tax', 20],
    ['Research', 80],
  ]);
  beforeEndTurn();
  gate.endingTurn(true);

  const ahead = sent.splice(0).length;

  model.move([
    ['Tax', 30],
    ['Research', 70],
  ]);

  const held = model.state();

  gate.setWaiting(true, true);
  await wait(tradeRatesDelay + 30);
  expect(
    'a move goes ahead of End Turn, one after it is held, and goes with the turn',
    [ahead, held, sent.length, gate.editing()],
    [1, 'held', 0, false]
  );
  gate.setWaiting(false, true);

  // A change of government's maximums, which an interface brings its rates within.
  const again = open();
  const told: string[] = [];

  model.onChange((what) => {
    told.push(what);

    if (what === 'maximums') {
      model.move([
        ['Tax', 50],
        ['Research', 50],
      ]);
    }
  });
  refreshTradeRates(rates(40, 60, 50), null);

  const max = model.rates().map((rate) => rate.max);

  await wait(tradeRatesDelay + 30);
  expect(
    'rates brought within new maximums aren’t sent as a move',
    [told, max, sent.length],
    [['maximums', 'figures'], [50, 50], 0]
  );

  // Out of reach now, so they aren't put back.
  again.close();
  expect('nor are ones out of their reach put back', sent.length, 0);

  // Opened on rates still to be answered, over maximums that have come since: what's shown can't come to 100, so it
  //  isn't sent.
  open();
  model.move([
    ['Tax', 80],
    ['Research', 20],
  ]);
  model.keep();
  sent.splice(0);
  openTradeRates(rates(40, 60, 60), transport);

  const within = model.rates().map(({ value }) => value);

  model.keep();
  expect(
    'rates on their way start within lower maximums, and aren’t sent again over them',
    [within, sent.length],
    [[60, 20], 0]
  );
  answer();

  openTradeRates(rates(40, 60, 60), transport);
  model.move([
    ['Tax', 70],
    ['Research', 30],
  ]);
  model.keep();

  const over = sent.length;

  openTradeRates(rates(40, 60, 60), transport);
  model.move([
    ['Tax', 60],
    ['Research', 40],
  ]);
  model.keep();
  expect(
    'nor are rates over a maximum that come to 100, though those within it are',
    [over, sent.splice(0).length],
    [0, 1]
  );
  answer();

  open();
  model.move([
    ['Tax', 90],
    ['Research', 10],
  ]);
  there.shown = false;
  await wait(tradeRatesDelay + 30);
  expect(
    'taken away without being closed, it sends nothing, and no longer holds the turn',
    [sent.length, gate.editing()],
    [0, false]
  );
  there.shown = true;

  open();
  model.move([
    ['Tax', 90],
    ['Research', 10],
  ]);
  stop();
  await wait(tradeRatesDelay + 30);
  expect('nor does it as its game goes', sent.length, 0);
};

const spaceship = (): void => {
  const { sent, transport } = sentBy(),
    built = (overrides: Partial<Spaceship> = {}): Spaceship =>
      ({
        id: 'ship',
        activeParts: [{ _: 'Fuel' }, { _: 'Fuel' }],
        inactiveParts: [{ _: 'Power' }],
        chanceOfSuccess: 0.5,
        flightTime: 10,
        launched: false,
        player: { civilization: { _: 'Roman' } } as unknown as Player,
        yields: [
          { _: 'Energy', value: 1 },
          { _: 'Energy', value: -2 },
        ],
        ...overrides,
      } as unknown as Spaceship);

  let closed = 0;

  openSpaceship(built(), transport, true).on('close', () => closed++);

  expect(
    'a ship’s parts that work are counted, and those that don’t are said',
    [
      ship.parts.map(({ count }) => count),
      ship.parts.filter(({ inactive }) => inactive !== null).length,
      ship.facts.length,
    ],
    [['0', '2', '0', '0', '0', '0'], 1, 7]
  );

  ship.launch.does();
  ship.launch.does();

  const launched = sent.splice(0);

  const refused = [
    { offered: false },
    { offered: true, launched: true },
    { offered: true, chanceOfSuccess: 0 },
  ].map(({ offered, ...overrides }) => {
    openSpaceship(built(overrides), transport, offered);
    ship.launch.does();

    return ship.launch.offered;
  });

  expect(
    'it’s launched once, and closes; and not unless it’s offered',
    [launched, closed, refused, sent.length],
    [['LaunchSpaceship'], 1, [false, false, false], 0]
  );
};

// The ending of a game (#176): entered in the Hall of Fame whatever draws it, where it's the player's own.
const gameOver = (): void => {
  const stored = new Map<string, string>(),
    { sent, transport } = sentBy(),
    details = {
      id: 'GameResult-1',
      reason: 'retired',
      discovery: null,
      winner: null,
      you: { civilization: "R'man", leader: null, you: true, known: true },
      year: 1900,
      turn: 100,
      difficulty: null,
      score: { terms: [], bonus: null, total: 10 },
      rating: 20,
      famousLeader: null,
      keepPlaying: true,
      scoringComplete: false,
    } as unknown as GameOverDetails,
    did: string[] = [],
    open = (observer: boolean) =>
      openGameOver(details, transport, {
        observer,
        leaving: () => void did.push('leaving'),
        playingOn: () => void did.push('playing on'),
      });

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    },
  });

  open(true);

  expect(
    'a watched game’s ending is in no Hall of Fame, and isn’t gone on from',
    [hallOfFame().length, ending.hallOfFame, ending.keepPlaying],
    [0, { entries: [], current: null }, null]
  );

  let closed = 0;

  open(false).on('close', () => closed++);

  const { hallOfFame: fame, keepPlaying } = ending;

  expect(
    'the player’s own is entered as it’s shown, and says which it is',
    [hallOfFame().length, fame.entries.length, fame.entries[0]?.id],
    [1, 1, fame.current]
  );

  keepPlaying?.();
  expect(
    'going on says so to the game, and closes it',
    [sent, closed, did.splice(0)],
    [['gameContinue'], 1, ['playing on']]
  );

  // A game with two turns to the year (#2124) says which of them it ended in, as the worker says it has two.
  const inYear = (given: Partial<GameOverDetails>): string => {
    openGameOver(
      { ...details, reason: 'scenario-ended', rating: null, ...given },
      transport,
      { leaving: () => {} }
    ).close();

    return ending.text.match(/(Early |Late )?\d+ B?CE/)?.[0] ?? ending.text;
  };

  const said = (given: Partial<GameOverDetails>): string => {
    openGameOver({ ...details, rating: null, ...given }, transport, {
      leaving: () => {},
    }).close();

    return ending.text;
  };

  expect(
    'destroyed with other people still playing (#2347), the ending says the game goes on for them, and only then',
    [{ goesOn: true as const }, {}].map((given) =>
      / The game goes on for the other players\.$/.test(said(given))
    ),
    [true, false]
  );

  expect(
    'the others’ game ending after our own destruction isn’t ours: not its title, its words or a place in the Hall of Fame',
    [
      [{ reason: 'destroyed' }, { reason: 'conquest' }].map((given) => [
        said({ afterYours: true, score: null, ...given }),
        ending.title,
        ending.hallOfFame.entries.length,
      ]),
      said({ reason: 'conquest' }) ===
        said({ afterYours: true, reason: 'conquest' }),
    ],
    [
      [
        [
          'Your civilization was destroyed, and now the last of the other players has been too: the game has ended.',
          'The game has ended',
          0,
        ],
        [
          'Your civilization was destroyed, and the game has now ended for the other players too.',
          'The game has ended',
          0,
        ],
      ],
      false,
    ]
  );

  // Where anybody is joined to this page's game, the ending says what leaving does to them.
  setHosting({ guests: () => [{}] } as unknown as Parameters<
    typeof setHosting
  >[0]);

  const hostingSaid = said({ goesOn: true });

  setHosting(null);

  expect(
    'a destroyed host with somebody joined is told that leaving takes the game from them',
    /leaving for the main menu takes it from them\.$/.test(hostingSaid),
    true
  );

  // A game that has ended with people away (#2347): each is offered a file of it, by who they are.
  const sentTo: [string, string][] = [],
    offered = (given: Partial<GameOverDetails>): string[] => {
      const opened = openGameOver(
        { ...details, rating: null, ...given },
        transport,
        {
          leaving: () => {},
          away: [
            { player: 'Player-2', name: 'Bob', civilization: 'Roman' },
            { player: 'Player-3', name: null, civilization: 'Roman' },
            { player: 'Player-4', name: null, civilization: null },
          ],
          sendTo: (player, name) => void sentTo.push([player, name]),
        }
      );

      const to = ending.passOn.map(({ to }) => to);

      ending.passOn.at(-1)?.download();
      opened.close();

      return to;
    };

  expect(
    'an ending offers a file of it for each person away, by name, else by civilization, else by number; not while the game goes on',
    [offered({}), offered({ goesOn: true }), sentTo],
    [['Bob', 'Roman', 'Player 3'], [], [['Player-4', 'Player 3']]]
  );
  expect('and for nobody where nobody is away', (said({}), ending.passOn), []);

  const watching: (boolean | null)[] = [];

  [{ goesOn: true as const }, {}].forEach((given) => {
    const opened = openGameOver(
      { ...details, rating: null, keepPlaying: false, ...given },
      transport,
      { leaving: () => {} }
    );

    let closed = false;

    opened.on('close', () => (closed = true));
    watching.push(ending.keepWatching === null ? null : false);
    ending.keepWatching?.();

    if (ending.keepWatching !== null) {
      watching.push(closed);
    }

    opened.close();
  });

  expect(
    'and then it can be closed to keep watching, which an ending of the game itself can’t',
    watching,
    [false, true, null]
  );

  expect(
    'an ending says the year as the game counts it: whole, or the Early or Late turn of a year with two',
    [
      inYear({ year: 1900 }),
      inYear({ year: 279.5 }),
      inYear({ year: 279.5, yearsPerTurn: 0.5 }),
      inYear({ year: 280, yearsPerTurn: 0.5 }),
    ],
    ['1900 CE', '279 CE', 'Late 279 CE', 'Early 280 CE']
  );

  provideMainMenuReturn(() => void did.push('menu'));
  open(false);
  ending.toMainMenu();
  expect(
    'and leaving allows it first, and goes to the main menu',
    [did, hallOfFame().length],
    [['leaving', 'menu'], 1]
  );
  provideMainMenuReturn(null);
};

// Find City (#346): the cities there are to find, by name, one list at a time.
const findCity = (): void => {
  const tile = (id: string, name: string | null): Tile =>
      ({
        id,
        city:
          name === null
            ? null
            : { name, originalPlayer: { civilization: { _: 'Roman' } } },
      } as unknown as Tile),
    shown: string[] = [],
    first = openFindCity(
      [tile('1', 'Veii'), tile('2', null), tile('3', 'Cumae')],
      ({ id }) => shown.push(id)
    ),
    again = openFindCity([], () => {});

  found.show(found.cities[0]!.tile);

  expect(
    'the cities are given by name, and asked for again it’s the same list',
    [found.cities.map(({ tile }) => tile.id), shown, first === again],
    [['3', '1'], ['3'], true]
  );

  first.close();
  expect(
    'closed, the next is a new one',
    openFindCity([], () => {}) === first,
    false
  );
};

// The question Back asks in a game (`leaveGuard`), put by whatever the game gives it.
const leaving = (): void => {
  const went: unknown[] = [],
    asked: { leave: () => void; close: () => void }[] = [];

  let back = (): void => {};

  Object.assign(globalThis, {
    history: {
      state: null,
      go: (by: number) => went.push(by),
      pushState: () => went.push('kept'),
    },
    location: { href: 'https://civ.one/' },
    window: {
      addEventListener: (event: string, listener: () => void) => {
        if (event === 'popstate') {
          back = listener;
        }
      },
      removeEventListener: () => {},
    },
  });

  guardLeaving((leave) => ({
    on: (_, close) => void asked.push({ leave, close }),
  }));
  back();
  back();

  const once = asked.length;

  asked[0]!.close();
  back();

  const again = asked.length;

  went.splice(0);
  asked[1]!.close();
  asked[1]!.leave();
  back();

  expect(
    'Back asks once at a time, again once it’s been answered, and goes where it was going if so',
    [once, again, went, asked.length],
    [1, 2, [-2], 2]
  );

  stopGuarding();
  ['history', 'location', 'window'].forEach((name) =>
    Reflect.deleteProperty(globalThis, name)
  );
};

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');

  registerInterface({
    schema: 1,
    id: 'nothing',
    name: 'nothing',
    theme: 'nothing',
    slots: Object.fromEntries(SLOTS.map((slot) => [slot, 'nothing'])) as any,
    features: [],
  });
  gameWindows.provide('nothing', {
    tradeRates: (given) => {
      model = given;

      return opened();
    },
    spaceship: (given) => {
      ship = given;

      return opened();
    },
    gameOver: (given) => {
      ending = given;

      return opened();
    },
    findCity: (given, show) => {
      found = { cities: given, show };

      return opened();
    },
  });

  expect('there is no page', typeof document, 'undefined');

  await civilopedia();
  await tradeRates();
  spaceship();
  gameOver();
  findCity();
  leaving();

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL windowModels (${
        failures.length
      } of ${checks} checks)\n  - ${failures.join('\n  - ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS windowModels (${checks} checks)\n`);
};

run().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
