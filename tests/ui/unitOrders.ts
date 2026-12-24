// The active unit and its keys with no page (#2178): `ActiveUnitController` on a world, a worker and a UI made up here.
//  A move is sent at once and the keys after it kept for the answer; what needs asking goes through `prompts`, and a
//  tile chosen late, for another unit or another turn, goes nowhere; a key that opens something, or that something open
//  would take, drops those kept behind it; and a halted unit is offered its choice before the next.

import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import ActiveUnitController from '@civ-clone/ui-client/game/ActiveUnitController';
import openCarriedOrder, {
  provideOpenWindows,
} from '@civ-clone/ui-client/lib/carriedOrder';
import {
  UnitActionPromptContext,
  forgetUnitActionAnswers,
  unitActionAnswered,
  unitActionPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import HaltedUnits from '@civ-clone/ui-client/lib/haltedUnits';
import { TransportHandledAction } from '@civ-clone/ui-protocol/Transport';
import UnitOrderPrompts from '@civ-clone/ui-client/game/UnitOrderPrompts';
import { neighbourOrders } from '@civ-clone/ui-client/lib/unitActions';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL unit-orders: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const tiles = [0, 1, 2, 3, 4].map(
    (x) => ({ id: `tile-${x}`, x, y: 0, city: null } as unknown as Tile)
  ),
  topology = topologyFor({ width: 5, height: 1 }),
  act = (name: string, from: number, to = from, extra = {}): UnitAction =>
    ({ _: name, from: tiles[from], to: tiles[to], ...extra } as UnitAction),
  makeUnit = (id: string, x: number, extra: object = {}): Unit =>
    ({
      id,
      _: 'Warrior',
      tile: tiles[x],
      actions: [act('Fortify', x), act('Pillage', x)],
      actionsForNeighbours: { e: [act('Move', x, x + 1)] },
      ...extra,
    } as unknown as Unit);

type Asked = { what: string; answer(action: UnitAction): void };

// A UI that asks about nothing but what's in `asks`, and keeps what it asked to be answered later.
const setup = (first: Unit[], asks: string[] = []) => {
  const sent: string[] = [],
    unanswered: TransportHandledAction[] = [],
    asked: Asked[] = [],
    log: string[] = [],
    open = { modal: false, keys: false },
    view = { visible: true },
    closeArrival: (() => void)[] = [],
    haltedUnits = new HaltedUnits(),
    ask = (
      what: string,
      action: UnitAction,
      perform: (action: UnitAction) => void
    ): void => {
      if (asks.includes(action._)) {
        asked.push({ what: `${what}:${action._}`, answer: perform });
      } else {
        perform(action);
      }
    },
    prompts: UnitOrderPrompts = {
      mustAnswerFirst: () => open.modal,
      keysTaken: () => open.keys,
      confirm: (unit, action, offered, perform) =>
        ask('confirm', action, perform),
      choose: (unit, [action], perform) => ask('choose', action!, perform),
      chooseDistant: (unit, name, world, perform): void => {
        asked.push({
          what: `distant:${name}:${world.length}`,
          answer: perform,
        });
      },
      chooseNeighbour: (unit, name, perform): void => {
        asked.push({ what: `neighbour:${name}`, answer: perform });
      },
      endChoosing: () => void log.push('endChoosing'),
      offerArrival: (unit, offered, perform, closed): boolean => {
        if (!offered.some(({ _ }) => asks.includes(_))) {
          return false;
        }

        asked.push({ what: `arrival:${unit.id}`, answer: perform });
        closeArrival.push(closed);

        return true;
      },
      joinRefused: ({ reason }, city) =>
        void log.push(`joinRefused:${reason}:${city}`),
    };
  let units = first;

  const controller = new ActiveUnitController({
      arrivalClosed: () => void log.push('arrivalClosed'),
      data: () => ({ player: { units } } as any),
      haltedUnits,
      map: { setActiveUnit: () => {}, showActiveUnit: () => {} },
      options: { get: (key: string, fallback: any = null) => fallback },
      portal: {
        isVisible: () => view.visible,
        render: () => {},
        setCenter: (x) => void log.push(`setCenter:${x}`),
      },
      scheduleRender: () => {},
      showUnitDetails: () => {},
      transport: {
        send: ((name: string, message: any) => {
          if (name === 'action') {
            sent.push(
              [
                message.id,
                message.unitAction,
                message.target,
                ...(message.choice === undefined ? [] : [message.choice]),
              ].join(' ')
            );
            unanswered.push(message);
          }
        }) as any,
      },
      prompts,
      world: {
        get: (x) => tiles[x]!,
        tiles: () => tiles,
        topology: () => topology,
      },
    }),
    update = (next: Unit[], waiting = false): void => {
      units = next;
      controller.next(
        next.map((unit) => ({ _: 'ActiveUnit', value: unit } as any)),
        waiting
      );
    };

  update(first);
  log.length = 0;

  return {
    answer: () => controller.actionHandled(unanswered.shift()!),
    asked,
    closeArrival,
    controller,
    haltedUnits,
    log,
    open,
    sent: () => sent.splice(0),
    update,
    view,
  };
};

expect('there is no page', typeof document, 'undefined');

// Keys kept behind a move.
{
  const { answer, controller, sent, update } = setup([makeUnit('A', 0)]);

  expect(
    'a direction key moves the unit, and the key after it is kept',
    [controller.pressKey('ArrowRight'), controller.pressKey('f'), sent()],
    [true, true, ['A Move tile-1']]
  );
  update([makeUnit('A', 1)]);
  expect('until the move is answered', sent(), []);
  answer();
  expect('then played where the unit is now', sent(), ['A Fortify tile-1']);
  expect('any other key is not the unit’s', controller.pressKey('z'), false);
}

// An order's window brings the map to its unit (#2088), which stays there, not going back to the active unit behind
//  the window, until there's no window (#2107).
const mapStays = async (): Promise<void> => {
  const { controller, log, open, view } = setup([makeUnit('A', 0)]),
    active = controller.active()!,
    promoted = makeUnit('B', 3),
    drawn = (): string[] => {
      controller.render(active);

      return log.splice(0);
    },
    settled = () => new Promise((resolve) => setTimeout(resolve, 0)),
    // A report, open before the order is asked for.
    report = { isConnected: true },
    windows = [report],
    shut = (window: { isConnected: boolean }): void => {
      window.isConnected = false;
      windows.splice(windows.indexOf(window), 1);
    },
    chosen: (() => void)[] = [],
    // As a plugin's prompt does: its window is its own to know about, closed on a choice, and opened again once the
    //  unit is heard to be owed another.
    prompt = ({ action, perform }: UnitActionPromptContext): void => {
      const window = { isConnected: true };

      windows.push(window);
      chosen.push((): void => {
        shut(window);
        perform(action).then((actions) => {
          if (actions?.length) {
            prompt({ action, perform } as UnitActionPromptContext);
          }
        });
      });
    },
    unregister = unitActionPrompts.register('FixtureOrder', { prompt }),
    offers = [true, false],
    ask = (inView: boolean) =>
      openCarriedOrder(promoted, 'FixtureOrder', {
        portal: {
          isVisible: () => inView,
          setCenter: (x) => void log.push(`order:${x}`),
        },
        transport: {
          request: async () =>
            (offers.shift() ?? true ? [act('FixtureOrder', 3)] : []) as any,
          send: () => {},
        },
      }),
    answered = async (): Promise<void> => {
      unitActionAnswered({ id: 'B', unitAction: 'FixtureOrder' }, null);
      await settled();
    };

  provideOpenWindows(() => windows.slice());
  view.visible = false;

  await ask(true);

  expect(
    'a unit already in view is held there too, the active one out of view (#2107)',
    [log.splice(0), drawn()],
    [[], []]
  );

  // Owed two levels.
  offers.unshift(true);
  chosen.shift()!();
  expect('held while the choice is answered', drawn(), []);
  await answered();
  expect(
    'and while the next window is open',
    [chosen.length, drawn()],
    [1, []]
  );

  offers.unshift(false);
  chosen.shift()!();
  await answered();
  open.keys = true;
  expect(
    'let go once its own windows are gone, whatever else is open or has the focus',
    [windows.length, drawn()],
    [1, ['setCenter:0']]
  );

  open.keys = false;
  offers.length = 0;
  await ask(false);
  expect(
    'brought to a unit out of view, and held with the focus elsewhere',
    [log.splice(0), drawn()],
    [['order:3'], []]
  );

  forgetUnitActionAnswers();
  expect('a new turn, or another game, lets go', drawn(), ['setCenter:0']);

  unregister();
  await ask(false);
  log.splice(0);
  expect('an order with no window of its own holds nothing', drawn(), [
    'setCenter:0',
  ]);

  provideOpenWindows(() => []);
};

// Refused: the keys after it were for a unit that moved.
{
  const { answer, controller, sent } = setup([makeUnit('A', 0)]);

  controller.pressKey('ArrowRight');
  controller.pressKey('f');
  sent();
  answer();
  expect('a move refused drops the keys kept', sent(), []);
}

// Something open takes the keys.
{
  const { answer, controller, open, sent, update } = setup([makeUnit('A', 0)]);

  controller.pressKey('ArrowRight');
  controller.pressKey('f');
  sent();
  update([makeUnit('A', 1)]);
  open.keys = true;
  answer();
  open.keys = false;
  controller.drain();
  expect('keys kept are dropped for something open', sent(), []);
}

// Asked first.
{
  const { answer, asked, controller, sent, update } = setup(
    [makeUnit('A', 0)],
    ['Pillage']
  );

  expect(
    'an order that needs agreeing is asked about, and not sent yet',
    [controller.pressKey('P'), asked.map(({ what }) => what), sent()],
    [true, ['confirm:Pillage'], []]
  );
  asked[0]!.answer(act('Pillage', 0));
  expect('and sent once agreed', sent(), ['A Pillage tile-0']);
  answer();

  controller.pressKey('ArrowRight');
  controller.pressKey('P');
  controller.pressKey('f');
  update([makeUnit('A', 1)]);
  sent();
  answer();
  expect(
    'a kept key that asks drops those behind it',
    [asked.length, sent()],
    [2, []]
  );
  asked[1]!.answer(act('Pillage', 1, 1, { choice: 'Road' }));
  answer();
  expect(
    'which are not played after it, and what was chosen for it goes with it',
    sent(),
    ['A Pillage tile-1 Road']
  );
}

// Towards a tile with more than a move on it.
{
  const attacker = makeUnit('A', 0, {
      actionsForNeighbours: { e: [act('Attack', 0, 1)] },
    }),
    { asked, controller, sent } = setup([attacker], ['Attack']);

  controller.pressKey('ArrowRight');
  expect(
    'moving at something asks what to do',
    [asked.map(({ what }) => what), sent()],
    [['choose:Attack'], []]
  );
  asked[0]!.answer(act('Attack', 0, 1));
  expect('and does it', sent(), ['A Attack tile-1']);
}

// An order from a notice waits for anything open.
{
  const { controller, open, sent } = setup([makeUnit('A', 0)]);

  open.modal = true;
  controller.order('A', 'Fortify');
  expect('a notice’s order waits for a window to be answered', sent(), []);
  open.modal = false;
  controller.drain();
  expect('then goes', sent(), ['A Fortify tile-0']);
}

// One that needs something chosen.
{
  const { asked, controller, sent } = setup([makeUnit('A', 0)], ['Pillage']);

  controller.order('A', 'Pillage');
  expect(
    'a notice’s order is asked about too',
    [asked.map(({ what }) => what), sent()],
    [['confirm:Pillage'], []]
  );
  asked[0]!.answer(act('Pillage', 0, 0, { choice: 'Road' }));
  expect('and sent with what was chosen', sent(), ['A Pillage tile-0 Road']);
}

// A long-range order.
{
  const paratrooper = makeUnit('A', 0, {
      actionTargets: { Paradrop: [tiles[3], tiles[4]] },
    }),
    { asked, controller, log, sent, update } = setup([paratrooper]),
    there = act('Paradrop', 0, 3);

  controller.pressKey('p');
  expect(
    'a long-range order asks where, of the whole world',
    [asked[0]!.what, sent()],
    ['distant:Paradrop:5', []]
  );
  asked[0]!.answer(act('Paradrop', 0, 2));
  expect('a tile out of reach is not taken', sent(), []);

  log.length = 0;
  update([paratrooper, makeUnit('B', 1)]);
  expect('the same unit still up is still choosing', log, []);
  update([makeUnit('B', 1)]);
  expect('another made active gives it up', log, ['endChoosing']);
  update([paratrooper]);
  asked[0]!.answer(there);
  expect('and a tile chosen for it after that goes nowhere', sent(), []);

  controller.act('A', 'Paradrop');
  controller.turnStarted();
  asked[1]!.answer(there);
  expect('nor one chosen for the turn before', sent(), []);

  // The turn ends, with no unit up while the others move.
  controller.act('A', 'Paradrop');
  log.length = 0;
  update([paratrooper], true);
  expect('the turn ending gives it up', log.includes('endChoosing'), true);
  update([paratrooper]);
  asked[2]!.answer(there);
  expect('for good', sent(), []);

  controller.act('A', 'Paradrop');
  asked[3]!.answer(there);
  expect('one chosen in time does', sent(), ['A Paradrop tile-3']);
}

// An order for a tile beside the unit.
{
  const remove = neighbourOrders.register('Preach', true),
    preach = act('Preach', 0, 1),
    preacher = makeUnit('A', 0, { actionsForNeighbours: { e: [preach] } }),
    { asked, controller, log, sent, update } = setup([preacher]);

  controller.act('A', 'Preach');
  expect('a tile being chosen for another order is given up', log, [
    'endChoosing',
  ]);
  controller.act('A', 'Preach');
  asked[0]!.answer(preach);
  expect('asked again, the first answer goes nowhere', sent(), []);
  update([makeUnit('A', 0)]);
  asked[1]!.answer(preach);
  expect('nor one no longer offered', sent(), []);
  update([preacher]);
  asked[1]!.answer(preach);
  expect('one still offered is sent', sent(), ['A Preach tile-1']);

  remove();
}

// Halted beside a choice.
{
  const caravan = (id: string): Unit =>
      makeUnit(id, 0, {
        actionsForNeighbours: {
          e: [act('Move', 0, 1), act('HelpBuildWonder', 0, 1)],
        },
      }),
    all = [makeUnit('A', 0), caravan('B'), caravan('C')],
    { asked, closeArrival, controller, haltedUnits, log, sent, update } = setup(
      all,
      ['HelpBuildWonder']
    );

  haltedUnits.add({ unit: 'B', target: 'tile-1' });
  haltedUnits.add({ unit: 'C', target: 'tile-1' });
  update(all);
  expect(
    'a halted unit is made active and offered its choice',
    [controller.active()?.id, asked.map(({ what }) => what)],
    ['B', ['arrival:B']]
  );
  update(all);
  expect('the next waits for it', asked.length, 1);
  asked[0]!.answer(act('HelpBuildWonder', 0, 1));
  log.length = 0;
  closeArrival[0]!();
  expect(
    'what is chosen is sent, and its closing told',
    [sent(), log],
    [['B HelpBuildWonder tile-1'], ['arrivalClosed']]
  );
  update(all);
  expect('then the next is offered its own', asked[1]?.what, 'arrival:C');
}

// With no choice to offer there, it doesn't hold up the next.
{
  const all = [makeUnit('A', 0), makeUnit('B', 0)],
    { asked, controller, haltedUnits, update } = setup(all);

  haltedUnits.add({ unit: 'B', target: 'tile-1' });
  haltedUnits.add({ unit: 'A', target: 'tile-1' });
  update(all);

  const up = controller.active()?.id;

  update(all);
  expect(
    'a halted unit with nothing to choose is only made active',
    [up, controller.active()?.id, asked.length],
    ['B', 'A', 0]
  );
}

// A join refused.
{
  const { controller, log, sent } = setup([
    makeUnit('A', 0, { joinCityRefusal: { reason: 'too-big' } }),
  ]);

  expect(
    'a join refused says why, and sends nothing',
    [controller.pressKey('b'), log, sent()],
    [true, ['joinRefused:too-big:null'], []]
  );
}

mapStays().then(() => {
  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL unit-orders (${failures.length} of ${checks} checks)\n${failures
        .map((failure) => `  - ${failure}`)
        .join('\n')}\n`
    );
    process.exitCode = 1;
  } else {
    process.stdout.write(`PASS unit-orders (${checks} checks)\n`);
  }
});
