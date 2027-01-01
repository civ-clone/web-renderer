// What the active unit's card says (#2181), as data and with no page: its moves as pips, its figures, what's on its
//  tile, the others there, its buttons with their keys and groups, and whether any of it has changed.

import {
  combatFigures,
  movePips,
  othersInStack,
  ownStack,
  tileParts,
  unitButtonGroups,
  unitButtons,
  unitButtonsSignature,
  unitCardSignature,
} from '@civ-clone/ui-client/lib/unitCard';
import { Unit } from '@civ-clone/ui-protocol/types';
import i18next from 'i18next';
import { neighbourOrders } from '@civ-clone/ui-client/lib/unitActions';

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
      `FAIL unit-card-model: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

expect('there is no page', typeof document, 'undefined');

// With no words of its own, each name is as it is.
i18next.init({ lng: 'en', resources: {}, initAsync: false });

const value = (value: number) => ({ value }),
  here = {
    id: 'tile-1',
    x: 3,
    y: 4,
    terrain: { _: 'Hills', features: [{ _: 'Coal' }] },
    improvements: [{ _: 'Road' }, { _: 'Mine' }],
    units: [] as unknown[],
  },
  beside = { id: 'tile-2', x: 4, y: 4 },
  order = (_: string, to: unknown = here, fields: object = {}) => ({
    _,
    __: [],
    id: _,
    from: here,
    to,
    ...fields,
  }),
  unit = (fields: object = {}): Unit =>
    ({
      _: 'Settlers',
      id: 'unit-1',
      attack: value(0),
      defence: value(1),
      visibility: value(1),
      movement: value(1),
      moves: value(1),
      busy: null,
      city: { id: 'city-1', name: 'Roma' },
      improvements: [],
      player: { id: 'player-1', civilization: { _: 'Roman' } },
      tile: here,
      actions: [],
      ...fields,
    } as unknown as Unit);

// Its moves.
const pips = (moves: number, movement: number): number[] =>
  movePips(unit({ moves: value(moves), movement: value(movement) }));

expect('a pip for each move, those left lit', pips(2, 3), [1, 1, 0]);
expect('part of a move lights part of a pip', pips(1.5, 3), [1, 0.5, 0]);
expect('part of a move has a pip too', pips(0.5, 1.5), [0.5, 0]);
expect('moves overspent light none', pips(-1, 2), [0, 0]);
expect('one that can’t move has none', pips(0, 0), []);

// Its figures beyond the first four.
expect('Civ1’s units have none', combatFigures(unit()), []);
expect(
  'but a transport, which says what it can carry, with nothing in it',
  combatFigures(unit({ capacity: 2 })),
  [{ id: 'capacity', name: 'Capacity', value: 2 }]
);
expect(
  'and one that carries nobody doesn’t',
  combatFigures(unit({ capacity: null })),
  []
);
expect(
  'hit points and fuel are of the most it can have, and no firepower is still a figure',
  combatFigures(
    unit({
      hitPoints: { current: 7, max: 10 },
      firepower: 0,
      fuel: { turnsLeft: 1, range: 2 },
    })
  ),
  [
    { id: 'hit-points', name: 'HitPoints', value: 7, max: 10 },
    { id: 'firepower', name: 'Firepower', value: 0 },
    { id: 'fuel', name: 'Fuel', value: 1, max: 2 },
  ]
);

// Where it is, and who's with it.
const ours = unit({ id: 'unit-2' }),
  theirs = unit({ id: 'unit-3', player: { id: 'player-2' } }),
  active = unit();

here.units = [active, ours, theirs];

const ids = (units: Unit[]): string[] => units.map(({ id }) => id);

expect(
  'a tile’s parts: its terrain, its features, then its improvements',
  tileParts(here as never),
  ['Hills', 'Coal', 'Road', 'Mine']
);
expect('the stack is ours alone', ids(ownStack(active)), ['unit-1', 'unit-2']);
expect('the others leave it out', ids(othersInStack(active)), ['unit-2']);

// Whether what the card shows has changed. Each is a fresh unit, as each update's is.
const signature = (fields: object = {}): string =>
    unitCardSignature(unit(fields)),
  first = signature();

expect('the same unit again says the same', signature() === first, true);
(
  [
    ['which it is', { id: 'unit-9' }],
    ['its type', { _: 'Engineers' }],
    ['its moves', { moves: value(0) }],
    ['the moves it can have', { movement: value(2) }],
    ['its attack', { attack: value(2) }],
    ['its defence', { defence: value(2) }],
    ['how far it sees', { visibility: value(2) }],
    ['what it’s doing', { busy: { _: 'Fortified' } }],
    ['being a veteran', { improvements: [{ _: 'Veteran' }] }],
    ['its home', { city: { id: 'city-2', name: 'Roma' } }],
    ['its home’s name', { city: { id: 'city-1', name: 'Romulus' } }],
    ['its hit points', { hitPoints: { current: 1, max: 10 } }],
    ['its firepower', { firepower: 1 }],
    ['what it carries', { goods: 'Gems' }],
    ['its fuel', { fuel: { turnsLeft: 1, range: 2 } }],
    ['where it is, across', { tile: { ...here, x: 9 } }],
    ['where it is, down', { tile: { ...here, y: 9 } }],
    [
      'the terrain',
      { tile: { ...here, terrain: { ...here.terrain, _: 'Plains' } } },
    ],
    [
      'the terrain’s features',
      { tile: { ...here, terrain: { ...here.terrain, features: [] } } },
    ],
    ['what’s built there', { tile: { ...here, improvements: [] } }],
    ['who’s there', { tile: { ...here, units: [active] } }],
    [
      'another there being of another type',
      {
        tile: { ...here, units: [active, { ...ours, _: 'Engineers' }, theirs] },
      },
    ],
    [
      'another there becoming a veteran',
      {
        tile: {
          ...here,
          units: [
            active,
            { ...ours, improvements: [{ _: 'Veteran' }] },
            theirs,
          ],
        },
      },
    ],
    [
      'what another there is doing',
      {
        tile: {
          ...here,
          units: [active, { ...ours, busy: { _: 'Sleeping' } }, theirs],
        },
      },
    ],
  ] as [string, object][]
).forEach(([what, fields]) =>
  expect(`${what} changing changes it`, signature(fields) !== first, true)
);

// Its buttons.
const unregister = neighbourOrders.register('FixturePreach', true),
  ordered = unit({
    actions: [
      order('BuildRoad'),
      order('NoOrders'),
      order('FoundCity'),
      order('Overruled', here, { action: order('Pillage') }),
    ],
    actionsForNeighbours: { e: [order('FixturePreach', beside)] },
    actionTargets: { FixtureDrop: [beside] },
  }),
  buttons = unitButtons(ordered);

expect('no unit has no buttons', unitButtons(null), []);
expect(
  'each button’s order, key and group, an overruled one by what was asked for',
  buttons.map(({ name, key, group, asksWhere }) => [
    name,
    key,
    group,
    asksWhere,
  ]),
  [
    ['BuildRoad', 'r', 'terrain', false],
    ['NoOrders', ' ', 'orders', false],
    ['FoundCity', 'b', 'special', false],
    ['Pillage', 'P', 'terrain', false],
    ['FixtureDrop', null, 'special', true],
    ['FixturePreach', null, 'special', true],
  ]
);
expect(
  'and the action to send is the one offered',
  buttons[3]!.action._,
  'Overruled'
);
expect(
  'every group a button can have is listed',
  buttons.every(({ group }) => unitButtonGroups.includes(group)),
  true
);

const said = (of: Unit): string => unitButtonsSignature(of, unitButtons(of)),
  road = (to: unknown, fields: object = {}): string =>
    said(unit({ actions: [order('BuildRoad', to, fields)] }));

expect('the same buttons say the same', road(here) === road(here), true);
expect(
  'the same order for another tile is another button',
  road(here) !== road(beside),
  true
);
expect(
  'so is one with more to choose from',
  road(here) !== road(here, { targets: ['Road'] }),
  true
);
expect(
  'one that says another price',
  unitButtonsSignature(ordered, buttons) !==
    unitButtonsSignature(
      ordered,
      buttons.map((button) => ({ ...button, label: `${button.label} (9)` }))
    ),
  true
);
expect(
  'one under another key',
  unitButtonsSignature(ordered, buttons) !==
    unitButtonsSignature(
      ordered,
      buttons.map((button) => ({ ...button, key: 'q' }))
    ),
  true
);
expect(
  'and the same order for another unit, or another civilization’s',
  [
    { id: 'unit-9' },
    { player: { id: 'player-1', civilization: { _: 'Zulu' } } },
  ].map(
    (fields) =>
      said(unit({ actions: [order('BuildRoad')], ...fields })) !== road(here)
  ),
  [true, true]
);

unregister();
finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL unit-card-model (${failures.length} of ${checks} checks)\n` +
      failures.map((failure) => `  - ${failure}\n`).join('')
  );
  process.exit(1);
}

process.stdout.write(`PASS unit-card-model (${checks} checks)\n`);
