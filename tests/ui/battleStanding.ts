// What a unit has from where it stands in a scenario's battle (`showBattleStanding`): a leader's banner on the map, its
//  pale copy on each unit one leads, what each gains beside its state, and its card redrawn as that changes.

// Must stay first: the components read `document` as they load.
import './lib/dom';

import {
  ledText,
  leaderMark,
  showBattleStanding,
} from '@civ-clone/ui-client/lib/battleStanding';
import {
  MarkedUnit,
  unitMarkFields,
  unitMarksFor,
} from '@civ-clone/ui-client/lib/unitMarks';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import i18next from 'i18next';
import { Unit } from '@civ-clone/ui-protocol/types';
import { unitCardSignature } from '@civ-clone/ui-client/lib/unitCard';
import { unitStates } from '@civ-clone/ui-client/lib/unitLabel';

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
      `FAIL battle-standing: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

const value = (value: number) => ({ value }),
  unit = (fields: { [key: string]: unknown } = {}): Unit =>
    ({
      id: 'Unit-1',
      _: 'Fyrdman',
      __: ['Unit'],
      improvements: [{ _: 'Fortified' }],
      busy: null,
      moves: value(1),
      movement: value(1),
      attack: value(2),
      defence: value(1),
      visibility: value(1),
      tile: {
        x: 1,
        y: 1,
        terrain: { _: 'Plains', features: [] },
        improvements: [],
        units: [],
      },
      ...fields,
    } as unknown as Unit),
  marks = (fields: object): string[] =>
    unitMarksFor(unit(fields as { [key: string]: unknown })).map(
      ({ text }) => text
    );

const run = (): void => {
  i18next.addResources('en', 'default', { 'Test.wall': 'Shield wall' });

  const before = unitStates(unit({ led: 0.25 })),
    scope = new GameScope();

  expect('nothing is said where no game asks for it', before, ['Fortified']);

  showBattleStanding(scope, { ShieldWall: 'Test.wall' });

  expect(
    'a leader has the banner, one led a pale one, and nobody else a mark',
    [
      marks({ leads: true, led: 0 }),
      marks({ leads: false, led: 0.25 }),
      marks({ leads: true, led: 0.25 }),
      marks({ leads: false, led: 0 }),
      marks({}),
    ],
    [['⚑'], ['⚐'], ['⚑'], [], []]
  );

  const inStack = (leader: string, led: number): string[] => {
    const tile = { ...unit().tile, units: [] as Unit[] },
      top = { tile, led, leads: false, player: { id: 'Player-1' } };

    tile.units.push(
      unit(top),
      unit({ id: 'Unit-2', tile, leads: true, player: { id: leader } })
    );

    return marks(top);
  };

  expect(
    'whoever is drawn for a leader’s stack has the banner, but not another side’s',
    [inStack('Player-1', 0.25), inStack('Player-2', 0)],
    [['⚑'], []]
  );

  expect('a change of either draws the unit again', unitMarkFields(), [
    'leads',
    'led',
  ]);

  expect(
    'what it gains is said after its state',
    unitStates(
      unit({ led: 0.25, sheltered: [{ name: 'ShieldWall', share: 0.3 }] })
    ),
    ['Fortified', 'Leadership +25%', 'Shield wall +30% defence']
  );

  expect(
    'a formation with no name, or that adds nothing, isn’t said',
    unitStates(
      unit({
        led: 0,
        sheltered: [
          { name: 'Hedgehog', share: 0.3 },
          { name: 'ShieldWall', share: 0 },
        ],
      })
    ),
    ['Fortified']
  );

  expect(
    'another player’s unit, sent none of it, says nothing',
    [ledText({}), leaderMark(unit() as MarkedUnit)],
    [null, null]
  );

  const stacked = (led: number): string =>
    unitCardSignature(
      unit({
        tile: { ...unit().tile, units: [unit({ id: 'Unit-2', led })] },
      })
    );

  expect(
    'a card is drawn again when what the unit, or one beside it, gains changes',
    [
      unitCardSignature(unit({ led: 0.25 })) ===
        unitCardSignature(unit({ led: 0 })),
      stacked(0.25) === stacked(0),
      stacked(0) === stacked(0),
    ],
    [false, false, true]
  );

  // Each drawing is its own: a badge, and a banner in another colour.
  const fills = (fields: object): unknown[] => {
    const filled = new Set<unknown>(),
      context: any = new Proxy({} as any, {
        get: (target, key) =>
          key === 'fill' || key === 'fillRect'
            ? () => filled.add(target.fillStyle)
            : target[key] ?? (() => undefined),
        set: (target, key, set) => {
          target[key] = set;

          return true;
        },
      });

    unitMarksFor(unit(fields as { [key: string]: unknown })).forEach(
      ({ draw }) => draw(context, { x: 0, y: 0, size: 12 })
    );

    return [...filled];
  };

  const [leaders, others] = [fills({ leads: true }), fills({ led: 0.25 })];

  expect(
    'the two banners are on the same badge, in different colours',
    [
      leaders.length,
      others.length,
      leaders[0] === others[0],
      leaders[1] === others[1],
    ],
    [2, 2, true, false]
  );

  scope.dispose();
  expect('and it goes with its game', marks({ leads: true }), []);
};

i18next
  .init({ lng: 'en', defaultNS: 'default', initAsync: false })
  // Its words go in as it loads, once i18next is set up.
  .then(() => import('@civ-clone/ui-client/translations/en'))
  .then(run)
  .then((): void => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL battle-standing\n  ${failures.join('\n  ')}\n`
      );
      process.exitCode = 1;

      return;
    }

    process.stdout.write(`PASS battle-standing: ${checks} checks\n`);
  });
