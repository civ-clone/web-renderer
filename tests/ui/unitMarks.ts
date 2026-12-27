// What a game's plugins mark a unit with on the map (`unitMarks`, docs/promotions-plan.md §11): a level owed's chevron,
//  say. The registry refuses an entry without an order or a mark; marks come in order, one that fails is logged once
//  and left out; on the 2D map each is drawn in a square at the tile's top right-hand corner, leftwards in order,
//  clipped to it, as many as fit, and with none registered no unit is asked; on the 3D map each mark's text goes on
//  the unit's flag after the rest, and a marker with none is as it was.

// Must stay first: the components read `document` as they load.
import './lib/dom';

import {
  UnitMarkBox,
  drawUnitMarks,
  hasUnitMarks,
  unitMarks,
  unitFlagMarksFor,
  unitMarksFor,
} from '@civ-clone/ui-client/lib/unitMarks';
import { Unit } from '@civ-clone/ui-protocol/types';
import markerFor from '@civ-clone/ui-map-3d/markers/markerFor';
import {
  flagDrawings,
  flagText,
} from '@civ-clone/ui-map-3d/markers/drawMarker';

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
    process.stderr.write(`FAIL unit-marks: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

const refusal = (run: () => unknown): string | null => {
  try {
    run();

    return null;
  } catch (error) {
    return (error as Error).message;
  }
};

const unit = (id: string, fields: { [key: string]: unknown } = {}): Unit =>
  ({
    id,
    _: 'Musketman',
    __: ['Unit'],
    player: {
      id: 'Player-1',
      civilization: {
        _: 'Roman',
        attributes: [{ name: 'colors', value: ['#ff0000', '#ffffff'] }],
      },
    },
    improvements: [],
    busy: null,
    tile: { x: 1, y: 1, isWater: false, units: [] },
    ...fields,
  } as unknown as Unit);

// A context that records where each mark is drawn, and whether its state was kept apart.
const recording = () => {
  const calls: string[] = [],
    context = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      beginPath: () => undefined,
      rect: (...box: number[]) => calls.push(`clip ${box.join(' ')}`),
      clip: () => undefined,
    } as unknown as CanvasRenderingContext2D;

  return { calls, context };
};

const run = (): void => {
  expect(
    'an entry without an order or a mark is refused',
    [
      refusal(() =>
        unitMarks.register('test-no-order', { mark: () => null } as any)
      ),
      refusal(() => unitMarks.register('test-no-mark', { order: 1 } as any)),
    ],
    [
      "test-no-order's order must be a number.",
      'test-no-mark must have a mark function.',
    ]
  );

  // With none, no unit is asked, and nothing is drawn.
  {
    const { calls, context } = recording();

    drawUnitMarks(context, unit('Unit-1'), 0, 0, 64, 12);

    expect('no marks: none drawn', [hasUnitMarks(), calls], [false, []]);
  }

  const drawn: [string, UnitMarkBox][] = [],
    asked: string[] = [],
    errors: unknown[] = [],
    error = console.error,
    // Only the player's own units carry `experience`, so only they're marked.
    owed = unitMarks.register('test-owed', {
      order: 10,
      mark: (marked) => {
        asked.push(marked.id);

        return (marked.experience as { owed: number } | undefined)?.owed
          ? {
              text: '⌃',
              draw: (context, box) => drawn.push(['owed', box]),
            }
          : null;
      },
    }),
    first = unitMarks.register('test-first', {
      order: 1,
      mark: () => ({
        text: '!',
        draw: (context, box) => drawn.push(['first', box]),
      }),
    }),
    broken = unitMarks.register('test-broken', {
      order: 5,
      mark: () => {
        throw new Error('broken');
      },
    }),
    unlooked = unitMarks.register('test-unlooked', {
      order: 6,
      mark: () => ({ text: 'x' } as any),
    });

  console.error = (...args: unknown[]) => errors.push(args[0]);

  try {
    const ours = unit('Unit-2', { experience: { owed: 1 } }),
      theirs = unit('Unit-3');

    expect(
      'marks come in order; one that fails, or gives no drawing, is left out',
      [unitMarksFor(ours).map(({ text }) => text), unitMarksFor(theirs).length],
      [['!', '⌃'], 1]
    );

    const { calls, context } = recording();

    drawUnitMarks(context, ours, 100, 200, 64, 12);

    expect(
      'on the 2D map, each in a square at the top right-hand corner of its tile, leftwards in order, its state kept apart',
      [drawn, calls],
      [
        [
          ['first', { x: 152, y: 200, size: 12 }],
          ['owed', { x: 140, y: 200, size: 12 }],
        ],
        [
          'save',
          'clip 152 200 12 12',
          'restore',
          'save',
          'clip 140 200 12 12',
          'restore',
        ],
      ]
    );

    drawn.length = 0;
    drawUnitMarks(recording().context, ours, 100, 200, 16, 12);

    expect(
      'as many as fit across the tile, the rest left out rather than drawn past it',
      drawn,
      [['first', { x: 104, y: 200, size: 12 }]]
    );

    expect(
      'and a failing mark is logged once, however often it is asked',
      errors.length,
      2
    );

    // The 3D map: the page hands it each mark's text, which goes on the unit's flag.
    const tileOf = (units: Unit[]) => ({ city: null, units, isWater: false }),
      words = {
        unitMarks: (marked: Unit) =>
          unitMarksFor(marked).map(({ text }) => text),
      };

    expect(
      'on the 3D map, the marks go with the unit on top, and a marker with none, or with no marks handed in, has none',
      [
        markerFor(tileOf([ours]), null, true, words)?.unit?.marks,
        'marks' in
          (markerFor(tileOf([theirs]), null, true, {
            unitMarks: () => [],
          })?.unit ?? {}),
        'marks' in (markerFor(tileOf([ours]), null, true)?.unit ?? {}),
      ],
      [['!', '⌃'], false, false]
    );

    const marked = markerFor(tileOf([ours]), null, true, words)?.unit;

    expect(
      "and on its flag's label, after the rest",
      marked === undefined || marked === null
        ? null
        : flagText({ ...marked, count: 2, status: 'F', veteran: true }),
      '2 F \u2605 ! \u2303'
    );

    // A mark drawn on the flag rather than said there (`flag`), after what's said.
    const pictured = unitMarks.register('test-pictured', {
      order: 2,
      mark: () => ({ text: 'Taoism', flag: 'taoism', draw: () => undefined }),
    });

    try {
      const both = markerFor(tileOf([ours]), null, true, {
        unitMarks: unitFlagMarksFor,
      })?.unit;

      expect(
        'a mark to be drawn on the flag goes there as its drawing, named by its entry and its look, and isn’t said',
        [
          both?.marks?.map((mark) =>
            typeof mark === 'string' ? mark : [mark.id, mark.text]
          ),
          both ? flagText(both) : null,
          both ? flagDrawings(both).map(({ id }) => id) : null,
        ],
        [
          ['!', ['test-pictured:taoism', 'Taoism'], '⌃'],
          '! ⌃',
          ['test-pictured:taoism'],
        ]
      );
    } finally {
      pictured();
    }
  } finally {
    console.error = error;
    [owed, first, broken, unlooked].forEach((unregister) => unregister());
  }

  expect('and they go when unregistered', hasUnitMarks(), false);
};

try {
  run();
} catch (error) {
  failures.push(`threw: ${(error as Error).stack ?? error}`);
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL unit-marks (${failures.length} of ${checks})\n${failures.join(
      '\n'
    )}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS unit-marks (${checks} checks)\n`);
}
