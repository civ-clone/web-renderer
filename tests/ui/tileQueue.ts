// The tiles a map has still to draw (#2185), with no map and no page.

import { Tile } from '@civ-clone/ui-protocol/types';
import TileQueue from '@civ-clone/ui-map/lib/TileQueue';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL tileQueue: stopped before the end\n');
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

const at = (x: number, y: number, id = `Tile-${x}-${y}`): Tile =>
    ({ id, x, y } as unknown as Tile),
  queue = new TileQueue(),
  ids = (tiles: Tile[]): string[] => tiles.map(({ id }) => id);

expect(
  'a tile queued waits for the world: there is none to draw',
  [
    queue.queue(at(1, 2, 'first')),
    queue.queue(at(3, 4)),
    queue.incoming(),
    queue.pending(),
    ids(queue.take()),
  ],
  ['1,2', '3,4', 2, 0, []]
);

queue.queue(at(1, 2, 'second'));

expect(
  'released, each is there to draw once, however often it was sent',
  [queue.release(), queue.incoming(), queue.pending()],
  [['1,2', '3,4'], 0, 2]
);

queue.queue(at(5, 6));
queue.queue(at(1, 2, 'third'));

expect(
  'one sent since waits its turn, and what was released is drawn as it was then',
  [ids(queue.take()), queue.pending(), queue.incoming()],
  [['second', 'Tile-3-4'], 0, 2]
);

expect(
  'only what is released now is named',
  [queue.release(), queue.release()],
  [['5,6', '1,2'], []]
);

queue.queue(at(1, 2, 'fourth'));
queue.release();

expect(
  'released again before it is drawn, it is drawn once, as last sent',
  [ids(queue.take()), ids(queue.take())],
  [['Tile-5-6', 'fourth'], []]
);

finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL tileQueue (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS tileQueue (${checks} checks)\n`);
process.exit(0);
