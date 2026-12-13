// The squares a city works, lit on the 3D map while the mouse rests on it (`workedSquares.ts`, docs/3d-renderer.md
//  §4.6): those of its own that say it works them, each once, none for a city whose squares aren't sent; and their
//  bands drawn as one.

import {
  citySquares,
  framedSquares,
  mergedBands,
  workedSquares,
} from '@civ-clone/ui-map-3d/workedSquares';
import { HighlightMesh } from '@civ-clone/ui-map-3d/highlight';

const failures: string[] = [];
let checks = 0;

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

// A city at 5,5 with four squares of its own, one listed twice: it works its own and 6,5; another city works 5,6; no
//  one works 4,5; and 9,9, beyond the world sent, has no tile.
{
  const workers = new Map<string, { id: string } | null>([
      ['5,5', { id: 'City-1' }],
      ['6,5', { id: 'City-1' }],
      ['5,6', { id: 'City-2' }],
      ['4,5', null],
    ]),
    tileAt = (x: number, y: number) =>
      workers.has(`${x},${y}`) ? { workedBy: workers.get(`${x},${y}`)! } : null,
    tiles = [
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 5, y: 6 },
      { x: 4, y: 5 },
      { x: 6, y: 5 },
      { x: 9, y: 9 },
    ];

  expect(
    'the squares a city works: those of its own that say it works them, its own among them, each once; none for a city whose squares aren’t sent',
    [
      workedSquares({ id: 'City-1', tiles }, tileAt),
      workedSquares({ id: 'City-2', tiles }, tileAt),
      workedSquares({ id: 'City-3', tiles }, tileAt),
      workedSquares({ id: 'City-1' }, tileAt),
    ],
    [['5,5', '6,5'], ['5,6'], [], []]
  );

  expect(
    'a city’s own squares, worked or not, each once; none for a city whose squares aren’t sent',
    [citySquares({ tiles }), citySquares({})],
    [['5,5', '6,5', '5,6', '4,5', '9,9'], []]
  );

  // The opening onto the map keeps in view the city's own squares and those beyond them with buttons (#1976), as a
  //  plugin's ring is: so the farthest of them, three away, can be seen and clicked.
  expect(
    "the squares the opening frames: the city's own, then each other with a button, each once",
    [
      framedSquares({ tiles }, [
        { x: 5, y: 5 },
        { x: 8, y: 5 },
        { x: 5, y: 2 },
      ]),
      framedSquares({ tiles }, []),
    ],
    [
      ['5,5', '6,5', '5,6', '4,5', '9,9', '8,5', '5,2'],
      ['5,5', '6,5', '5,6', '4,5', '9,9'],
    ]
  );
}

// Two bands, of two and three points: drawn as one, the second's points and triangles after the first's, its
//  triangles' points moved on by the first's two; and none, nothing.
{
  const band = (points: number, triangles: number[], at: number) => ({
      positions: new Float32Array(
        Array.from({ length: points * 3 }, (_, n) => at + n)
      ),
      indices: new Uint32Array(triangles),
      brightness: new Float32Array(
        Array.from({ length: points }, (_, n) => at + n / 10)
      ),
    }),
    plain = ({ positions, indices, brightness }: HighlightMesh) => [
      [...positions],
      [...indices],
      [...brightness].map((n) => Math.round(n * 1000) / 1000),
    ];

  expect(
    'bands drawn as one: the second’s points and triangles after the first’s, its triangles’ points moved on; none, nothing',
    [
      plain(mergedBands([band(2, [0, 1, 1], 10), band(3, [0, 1, 2], 20)])),
      plain(mergedBands([])),
    ],
    [
      [
        [10, 11, 12, 13, 14, 15, 20, 21, 22, 23, 24, 25, 26, 27, 28],
        [0, 1, 1, 2, 3, 4],
        [10, 10.1, 20, 20.1, 20.2],
      ],
      [[], [], []],
    ]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL worked-squares: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS worked-squares (${checks} checks)\n`);
