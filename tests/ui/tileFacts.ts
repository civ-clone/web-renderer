// What's true of a tile, as plain data (#2182): what's on it, its river, whether it's been seen, and how its road and
//  railroad join, which the 2D and 3D maps both draw. No page is needed: nothing here draws.

import {
  hasImprovement,
  hasRiver,
  hasTerrainFeature,
  isSea,
  isSeen,
  routesOn,
} from '@civ-clone/ui-client/lib/tileFacts';
import { Tile } from '@civ-clone/ui-protocol/types';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL tileFacts: stopped before the end\n');
    process.exitCode = 1;
  }
});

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

const on = (names: string[], city = false) =>
    ({
      city: city ? {} : null,
      improvements: names.map((_) => ({ _ })),
    } as unknown as Tile),
  land = (name?: string, features?: string[]) =>
    ({
      terrain:
        name === undefined
          ? undefined
          : { _: name, features: features?.map((_) => ({ _ })) },
    } as unknown as Tile),
  // The routes of a tile with `names` on it, `around` it: what's each way.
  routes = (names: string[], around: { [way: string]: Tile }) =>
    routesOn(on(names), () =>
      Object.entries(around).map(([way, tile]) => ({ way, tile }))
    );

expect(
  'an improvement is there by its name, and not on a tile sent without any',
  [
    hasImprovement(on(['Road', 'Mine']), 'Mine'),
    hasImprovement(on(['Railroad']), 'Road'),
    hasImprovement({}, 'Road'),
  ],
  [true, false, false]
);
expect(
  'a feature is there by its name',
  [
    hasTerrainFeature(land('Plains', ['Horse']), 'Horse'),
    hasTerrainFeature(land('Plains', []), 'Horse'),
    hasTerrainFeature(land('Horse'), 'Horse'),
  ],
  [true, false, false]
);
expect(
  'a river is Civ1’s terrain, or Civ2’s feature on any land',
  [
    hasRiver(land('River')),
    hasRiver(land('Forest', ['River'])),
    hasRiver(land('Forest', ['Game'])),
    hasRiver(land()),
  ],
  [true, true, false, false]
);
expect(
  'a tile is seen unless its terrain is unknown, or it has none',
  [isSeen(land('Ocean')), isSeen(land('Unknown')), isSeen(land())],
  [true, false, false]
);

expect(
  'no road, no routes, though a railroad is said to be there, and nobody is asked what’s beside it',
  (() => {
    let asked = 0;

    return [
      routesOn(on(['Railroad']), () => {
        asked++;

        return [];
      }),
      asked,
    ];
  })(),
  [{ road: null, railroad: null }, 0]
);
expect(
  'a road joins each neighbour with a road, and not a city or a mine with none',
  routes(['Road'], {
    n: on(['Road']),
    e: on(['Mine']),
    s: on([], true),
    w: on(['Irrigation', 'Road']),
  }),
  { road: { joins: ['n', 'w'], alone: false }, railroad: null }
);
expect(
  'a railroad joins each neighbour with a railroad or a city, with no road drawn under it going the same way',
  routes(['Road', 'Railroad'], {
    n: on(['Road']),
    e: on(['Road', 'Railroad']),
    s: on([], true),
    w: on([]),
  }),
  {
    road: { joins: ['n'], alone: false },
    railroad: { joins: ['e', 's'], alone: false },
  }
);
expect(
  'one that joins nothing is on its own: the railroad’s, where there is one',
  [routes(['Road'], { n: on([]) }), routes(['Road', 'Railroad'], {})],
  [
    { road: { joins: [], alone: true }, railroad: null },
    {
      road: { joins: [], alone: false },
      railroad: { joins: [], alone: true },
    },
  ]
);
expect(
  'a road beside only a city, or a railroad beside only a road, isn’t on its own',
  [
    routes(['Road'], { s: on([], true) }).road,
    routes(['Road', 'Railroad'], { n: on(['Road']) }).railroad,
  ],
  [
    { joins: [], alone: false },
    { joins: [], alone: false },
  ]
);
expect(
  'each looks only where the map asks it to',
  routesOn(on(['Road', 'Railroad']), (kind) =>
    kind === 'road'
      ? [{ way: 'n', tile: on(['Road', 'Railroad']) }]
      : [{ way: 'e', tile: on(['Road', 'Railroad']) }]
  ),
  {
    road: { joins: ['n'], alone: false },
    railroad: { joins: ['e'], alone: false },
  }
);

expect(
  'water is what the engine says is, whatever it’s called, and Ocean always; not land, or a tile never seen',
  [
    isSea({ ...land('Lake'), isWater: true }),
    isSea(land('Ocean')),
    isSea({ ...land('Ocean'), isWater: false }),
    isSea({ ...land('Grassland'), isWater: false }),
    isSea(land('Unknown')),
    isSea({}),
  ],
  [true, true, true, false, false, false]
);

finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL tileFacts (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS tileFacts (${checks} checks)\n`);
process.exit(0);
