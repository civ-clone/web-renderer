// What the screen round the map shows (#2184), with no page: `ScreenModel` splits the player's actions and the notices
//  by where they belong, empties the player's while waiting, leaves out what was dismissed this turn (#416), and says
//  which unit takes orders, on which tile, and whose view the page has. Dismissing says so once, for the game's turn
//  now rather than the last one drawn's.

import {
  GameData,
  PlayerAction,
  Tile,
  Unit,
} from '@civ-clone/ui-protocol/types';
import Dismissals from '@civ-clone/ui-client/lib/dismissals';
import { actionKey } from '@civ-clone/ui-client/lib/nextTurnQueue';
import ScreenModel, {
  ScreenModelDeps,
} from '@civ-clone/ui-client/game/ScreenModel';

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
    process.stderr.write(`FAIL screenModel: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

expect('there is no page', typeof document, 'undefined');

const action = (name: string, value: unknown = {}): PlayerAction =>
    ({ _: name, id: `${name}-1`, value } as unknown as PlayerAction),
  disorder = action('CivilDisorder', { name: 'Ur', id: 'City-1' }),
  data = (turn: number): GameData =>
    ({
      player: {
        id: 'Player-1',
        actions: [
          action('Revolution'),
          action('EndTurn'),
          disorder,
          action('ChooseResearch'),
        ],
      },
      turn: { value: turn },
    } as unknown as GameData),
  tile = { id: 'Tile-3-4' } as unknown as Tile,
  settlers = { id: 'Unit-1', tile: { x: 3, y: 4 } } as unknown as Unit,
  names = (actions: PlayerAction[]): string[] => actions.map(({ _ }) => _);

const read: [GameData, boolean | undefined][] = [],
  asked: string[] = [],
  notice = { dismissed: 0 },
  setUp = (deps: Partial<ScreenModelDeps> = {}): ScreenModel =>
    new ScreenModel({
      notices: {
        actions: (from: GameData, waiting?: boolean) => {
          read.push([from, waiting]);

          return [
            action('Notice', { dismiss: () => notice.dismissed++ }),
          ] as any;
        },
      },
      world: {
        get: (x, y) => {
          asked.push(`${x},${y}`);

          return tile;
        },
      },
      ...deps,
    });

const model = setUp(),
  first = data(4),
  state = model.state(first, settlers, false);

expect(
  'the actions that go with ending the turn, the notice among them, End Turn last',
  names(state.primary),
  ['Notice', 'CivilDisorder', 'ChooseResearch', 'EndTurn']
);
expect('the others, in their order', names(state.secondary), ['Revolution']);
expect('nothing dismissed, all are kept', state.kept, state.primary);
expect(
  'the notices are read from the same data',
  read.map(([from, waiting]) => [from === first, waiting]),
  [[true, false]]
);
expect(
  'the data, the turn and whose view it is',
  [state.data === first, state.turn, state.waiting, state.viewer],
  [true, 4, false, 'Player-1']
);
expect(
  "the active unit, and its tile as the world holds it, not the unit's own",
  [state.unit === settlers, state.unitTile === tile, asked],
  [true, true, ['3,4']]
);

const waiting = model.state(data(4), settlers, true);

expect(
  "while waiting, only the notice is left of the player's actions",
  [names(waiting.primary), names(waiting.secondary), waiting.waiting],
  [['Notice'], [], true]
);
expect(
  'and no unit takes orders',
  [waiting.unit, waiting.unitTile, asked],
  [null, null, ['3,4']]
);
expect('the notices are told so', read.at(-1)?.[1], true);
expect(
  'nor with none active',
  [
    model.state(data(4), null, false).unit,
    model.state(data(4), null, false).unitTile,
  ],
  [null, null]
);

model.dismiss(disorder);

expect(
  'a city in disorder that was dismissed is left out, but is still an action',
  [
    names(model.state(data(4), null, false).kept),
    names(model.state(data(4), null, false).primary),
  ],
  [
    ['Notice', 'ChooseResearch', 'EndTurn'],
    ['Notice', 'CivilDisorder', 'ChooseResearch', 'EndTurn'],
  ]
);
expect(
  'until the next turn',
  names(model.state(data(5), null, false).kept).includes('CivilDisorder'),
  true
);

let changed = 0,
  dataTurn = 5;

const dismissals = new Dismissals(),
  watching = setUp({
    changed: () => changed++,
    dismissals,
    turn: () => dataTurn,
    viewer: () => 'world',
  }),
  watched = watching.state(data(5), null, false);

expect('whose view it is, while watching', watched.viewer, 'world');

dataTurn = 6;
watching.dismiss(disorder);

expect(
  "a dismissal is for the game's turn now, and is said once",
  [
    dismissals.has(actionKey(disorder), 6),
    dismissals.has(actionKey(disorder), 5),
    changed,
  ],
  [true, false, 1]
);

watching.dismiss(
  watched.primary.find(({ _ }) => _ === 'Notice') as PlayerAction
);

expect(
  'a notice is dismissed for good, by the notice itself',
  [notice.dismissed, changed],
  [1, 2]
);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL screenModel: ${
      failures.length
    } of ${checks} checks\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS screenModel (${checks} checks)\n`);
