// What the Civilopedia, the trade rates and the spaceship do with no page (#2237): `CivilopediaModel` loads, goes from
//  entry to entry and back, and says what applies now (#1310); `TradeRatesModel`, through `openTradeRates`, sends a move
//  once it pauses, and puts back or keeps the rates as it closes (#1058, #1169); and the spaceship is launched once. An
//  interface that draws nothing stands in for one.

import {
  Player,
  PlayerTradeRates,
  Spaceship,
} from '@civ-clone/ui-protocol/types';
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
      now = [{ type: 'now' }],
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
        { entry: entry('Pottery', now), everyCase: false },
        ['loaded', 'effects'],
        ['Pottery'],
      ]
    );

    model.toggleEveryCase();
    expect('or every case', model.page(), {
      entry: entry('Pottery', [{ type: 'always' }]),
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
        send: (_: string, { value, name }: { value?: unknown; name: string }) =>
          sent.push(value ?? name),
      } as unknown as Transport,
    };
  };

// An interface that draws nothing, and keeps what it was given.
let model: TradeRatesModel, ship: ShownSpaceship;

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

const run = async (): Promise<void> => {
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
  });

  expect('there is no page', typeof document, 'undefined');

  await civilopedia();
  await tradeRates();
  spaceship();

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
