// What a game's plugins mark a tile with on both maps (`tileMarks`, #2112), a deposit's badge, say. The registry refuses
//  an entry without an order or a mark; marks come in order, one that fails is logged once and left out, and a tile
//  never seen has none. The 2D map draws each in a square in the tile's lower left corner, rightwards in order, clipped
//  to it, as many as fit; the 3D map has them at the same corner, among the yields' tokens, each by a name of its own.

// Must stay first: the components read `document` as they load.
import './lib/dom';
// The art the map is drawn with, as the page loads it.
import '@civ-clone/ui-tileset-civ1';
import './lib/grids';
import { TILE_MARK_SIZE } from '@civ-clone/ui-client/lib/tileMarkLook';
import {
  hasTileMarks,
  tileMarks,
  tileMarksFor,
} from '@civ-clone/ui-client/lib/tileMarks';
import { laidMarks, markName, yieldMesh } from '@civ-clone/ui-map-3d/yields';
import { Tile } from '@civ-clone/ui-protocol/types';
import TileMarks from '@civ-clone/ui-map/components/Map/TileMarks';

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
    process.stderr.write(`FAIL tileMarks: stopped after ${checks} checks\n`);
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
  },
  tileOf = (fields: object = {}, terrain = 'Hills'): Tile =>
    ({ x: 0, y: 0, terrain: { _: terrain }, ...fields } as unknown as Tile),
  calls: string[] = [];

// The layer with a canvas that says where each mark is drawn.
class Recorded extends TileMarks {
  override context(): CanvasRenderingContext2D {
    const call =
      (name: string) =>
      (...args: number[]): void =>
        void calls.push([name, ...args].join(' '));

    return {
      beginPath: () => undefined,
      clip: call('clip'),
      rect: call('rect'),
      restore: call('restore'),
      save: () => undefined,
      scale: call('scale'),
      translate: () => undefined,
    } as unknown as CanvasRenderingContext2D;
  }

  draw(tile: Tile): string[] {
    this.drawTile(tile, 100, 200);

    return calls.splice(0);
  }
}

const run = (): void => {
  expect(
    'an entry without an order or a mark is refused',
    [
      refusal(() =>
        tileMarks.register('test-no-order', { mark: () => null } as any)
      ),
      refusal(() => tileMarks.register('test-no-mark', { order: 1 } as any)),
    ],
    [
      "test-no-order's order must be a number.",
      'test-no-mark must have a mark function.',
    ]
  );

  const layer = new Recorded({ topologyId: () => 'square' } as any, 2, {
      width: 16,
      height: 16,
    }),
    errors: unknown[] = [],
    { error } = console;

  expect(
    'with no marks, nothing is drawn',
    [hasTileMarks(), layer.draw(tileOf({ deposit: 'iron' }))],
    [false, []]
  );

  console.error = (...args: unknown[]) => void errors.push(args);

  const registered = [
    tileMarks.register('test-deposit', {
      order: 10,
      mark: ({ deposit }) =>
        deposit === undefined
          ? null
          : { id: `${deposit}`, draw: () => void calls.push(`${deposit}`) },
    }),
    tileMarks.register('test-first', {
      order: 1,
      mark: ({ deposit }) =>
        deposit === undefined
          ? null
          : { id: 'first', draw: () => void calls.push('first') },
    }),
    tileMarks.register('test-broken', {
      order: 5,
      mark: () => {
        throw new Error('broken');
      },
    }),
    tileMarks.register('test-bad-sprite', {
      order: 6,
      mark: () =>
        ({
          id: 'bad',
          draw: () => undefined,
          sprite: { name: 'terrain/bad', insteadOf: 'Iron' },
        } as any),
    }),
    tileMarks.register('test-no-sprites', {
      order: 6,
      mark: () => ({
        id: 'bad',
        draw: () => undefined,
        sprite: { name: [] },
      }),
    }),
    tileMarks.register('test-bad-special', {
      order: 7,
      mark: () =>
        ({ id: 'bad', draw: () => undefined, special: ['Iron'] } as any),
    }),
    tileMarks.register('test-empty-special', {
      order: 8,
      mark: () => ({ id: 'bad', draw: () => undefined, special: '' }),
    }),
    tileMarks.register('test-last', {
      order: 20,
      mark: ({ crowded }) =>
        crowded === true
          ? { id: 'last', draw: () => void calls.push('last') }
          : null,
    }),
  ];

  try {
    const iron = tileOf({ deposit: 'iron' });

    expect(
      'marks come in order, one that fails logged once and left out, and none on a tile with nothing to mark',
      [
        tileMarksFor(iron).map(({ id }) => id),
        tileMarksFor(iron).length,
        errors.length,
        tileMarksFor(tileOf()).length,
      ],
      [['first', 'iron'], 2, 5, 0]
    );
    expect(
      'a tile never seen has none',
      tileMarksFor(tileOf({ deposit: 'iron' }, 'Unknown')),
      []
    );

    const size = Math.round(32 * TILE_MARK_SIZE),
      box = (index: number, name: string): string[] => [
        `rect ${100 + index * size} ${200 + 32 - size} ${size} ${size}`,
        'clip',
        `scale ${size} ${size}`,
        name,
        'restore',
      ];

    expect(
      'each is drawn in its own square, from the lower left corner',
      layer.draw(iron),
      [...box(0, 'first'), ...box(1, 'iron')]
    );
    expect(
      'and no more than fit across the tile',
      layer.draw(tileOf({ deposit: 'iron', crowded: true })),
      [...box(0, 'first'), ...box(1, 'iron')]
    );

    const laid = laidMarks([4, 1, 5], ['first', 'iron', 'last'], 2),
      mesh = yieldMesh([laid]);

    expect(
      'on the 3D map they are in the same corner, as many as fit, each by a name no yield has',
      [
        mesh.names,
        mesh.count,
        // Every corner of every badge inside the tile's circle, so over no other tile however the camera's turned.
        laid.slots.every(({ right, up }) =>
          [-0.5, 0.5].every((across) =>
            [-0.5, 0.5].every(
              (along) =>
                Math.hypot(right + across, up + along) * laid.size <= 1.0001
            )
          )
        ),
        laid.slots.every(({ up }) => up < 0),
        laid.slots[0]!.right < 0,
      ],
      [[markName('first'), markName('iron')], 2, true, true, true]
    );
  } finally {
    console.error = error;
    registered.forEach((drop) => drop());
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(`FAIL tileMarks\n${failures.join('\n')}\n`);
    process.exit(1);
  }

  process.stdout.write(`PASS tileMarks (${checks} checks)\n`);
};

run();
