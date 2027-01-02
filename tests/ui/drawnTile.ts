// What a tile is drawn as where a game's rules put its land together otherwise than the maps do (`tileLooks`), and how
//  Civilization IV's are (#2604): its hills, woods and jungle are features of its terrains, and its rivers run along
//  tiles' edges.

import {
  drawnFlat,
  drawnTile,
  tileLooks,
} from '@civ-clone/ui-client/lib/drawnTile';
import {
  growthOf,
  vegetationTable,
} from '@civ-clone/ui-models-builtin/vegetation';
import {
  terrainEntry,
  terrainTable,
} from '@civ-clone/ui-models-builtin/terrain';
import { Tile } from '@civ-clone/ui-protocol/types';
import * as Improvements from '@civ-clone/civ4/improvements/TileImprovements';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { improvementLooks } from '@civ-clone/ui-map/lib/improvementLooks';
import improvementLooksOfCiv4 from '@civ-clone/ui-page-civ4/improvementLooks';
import { plantModelOf } from '@civ-clone/ui-map-3d/Land';
import { World } from '@civ-clone/ui-client/lib/World';
import { terrainColour } from '@civ-clone/ui-map/lib/overview';
import { drawnWorld } from '@civ-clone/ui-map-3d/drawnWorld';
import tileLookOfCiv4 from '@civ-clone/ui-page-civ4/tileLook';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL drawnTile: stopped before the end\n');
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

const tile = (
    terrain: string,
    features: (string | { _: string; edges: string[] })[] = [],
    improvements: string[] = []
  ): Tile =>
    ({
      _: 'Tile',
      x: 1,
      y: 0,
      isWater: false,
      terrain: {
        _: terrain,
        features: features.map((each) =>
          typeof each === 'string' ? { _: each } : each
        ),
      },
      improvements: improvements.map((_) => ({ _ })),
      units: [],
    } as unknown as Tile),
  drawn = (...args: Parameters<typeof tile>): string => {
    const { terrain, improvements } = drawnTile(tile(...args));

    return [
      terrain._,
      terrain.features.map(({ _ }) => _).join(),
      improvements.map(({ _ }) => _).join(),
    ].join('|');
  },
  river = (...edges: string[]) => ({ _: 'River', edges }),
  // How many pieces a river following `course`, from corner to corner, is drawn in: the tiles it's drawn through,
  //  joined where they share an edge, as the maps join them.
  piecesOf = (course: string): number => {
    const edgesOf = new Map<string, string[]>(),
      along = (x: number, y: number, edge: string): void => {
        const key = `${x},${y}`;

        edgesOf.set(key, [...(edgesOf.get(key) ?? []), edge]);
      };
    let [x, y] = [0, 0];

    [...course].forEach((step) => {
      const west = step === 'w' ? x - 1 : x,
        north = step === 'n' ? y - 1 : y;

      if (step === 'e' || step === 'w') {
        along(west, y - 1, 's');
        along(west, y, 'n');
      } else {
        along(x - 1, north, 'e');
        along(x, north, 'w');
      }

      x += step === 'e' ? 1 : step === 'w' ? -1 : 0;
      y += step === 's' ? 1 : step === 'n' ? -1 : 0;
    });

    const left = new Set(
      [...edgesOf]
        .filter(
          ([, edges]) => drawn('Plains', [river(...edges)]) !== 'Plains||'
        )
        .map(([key]) => key)
    );
    let pieces = 0;

    while (left.size > 0) {
      const waiting = [[...left][0]!];

      pieces++;

      while (waiting.length > 0) {
        const key = waiting.pop()!,
          [tx, ty] = key.split(',').map(Number) as [number, number];

        if (left.delete(key)) {
          waiting.push(
            `${tx + 1},${ty}`,
            `${tx - 1},${ty}`,
            `${tx},${ty + 1}`,
            `${tx},${ty - 1}`
          );
        }
      }
    }

    return pieces;
  };

{
  const plain = tile('Hills', ['Coal'], ['Mine']);

  expect(
    'a tile is drawn as it is, itself, where the game has no look for it',
    [drawnTile(plain) === plain, drawnFlat(plain) === plain],
    [true, true]
  );
}

const stop = tileLooks.register('civ4', tileLookOfCiv4),
  scope = new GameScope();

// Registering each has it checked.
improvementLooksOfCiv4(scope);

const ownLooks = improvementLooks.entries().map(([name]) => name);

scope.dispose();

expect(
  'its land is drawn as the terrains the maps know, with what covers a hill',
  [
    drawn('Grassland'),
    drawn('Grassland', ['Hill']),
    drawn('Plains', ['Forest', 'Deer']),
    drawn('Grassland', ['Hill', 'Jungle', 'Gems']),
    drawn('Tundra', ['Hill', 'Forest']),
    drawn('Desert', ['FloodPlains', 'Wheat']),
    drawn('Ice'),
    drawn('Mountains'),
  ],
  [
    'Grassland||',
    'Hills||',
    'Forest|Deer|',
    'Hills+Jungle|Gems|',
    'Hills+Forest||',
    'Grassland|Wheat|',
    'Arctic||',
    'Mountains||',
  ]
);
expect(
  'a river between two tiles is drawn through one of them',
  [
    drawn('Plains', [river('e')]),
    drawn('Plains', [river('w')]),
    drawn('Plains', [river('n', 's')]),
    drawn('Plains', [river('n')]),
    drawn('Plains', [river('n', 'w')]),
  ],
  ['Plains|River|', 'Plains||', 'Plains|River|', 'Plains||', 'Plains|River|']
);
expect(
  'and however it bends, the tiles it’s drawn through join up, edge to edge',
  ['nnee', 'eess', 'sswwss', 'wwss', 'nenene', 'swswsw', 'eenn', 'sese'].map(
    (course) => [course, piecesOf(course)]
  ),
  ['nnee', 'eess', 'sswwss', 'wwss', 'nenene', 'swswsw', 'eenn', 'sese'].map(
    (course) => [course, 1]
  )
);
expect(
  'each of its improvements is drawn as one the maps know, or has a look of its own the 3D map can draw, but for boats and a preserve',
  Object.keys(Improvements)
    .filter((name) => /^[A-Z]/.test(name) && name !== 'default')
    .filter((name) => {
      return (
        drawn('Plains', [], [name]) === `Plains||${name}` &&
        !ownLooks.includes(name) &&
        !['Mine', 'Railroad', 'Road'].includes(name)
      );
    })
    .sort(),
  ['FishingBoats', 'ForestPreserve', 'WhalingBoats']
);

expect(
  'its improvements are drawn as those the maps know, or left to have looks of their own, and fallout as pollution',
  [
    drawn('Plains', [], ['Road', 'Farm']),
    drawn('Plains', [], ['Quarry']),
    drawn('Plains', [], ['Fort']),
    drawn('Plains', ['Fallout'], ['Town']),
  ],
  [
    'Plains||Road,Irrigation',
    'Plains||Mine',
    'Plains||Fortress',
    'Plains||Town,Pollution',
  ]
);

{
  const ours = tile('Grassland', ['Hill', 'Forest'], ['Farm']),
    was = JSON.stringify(ours);

  drawnTile(ours);

  expect(
    'the tile itself is left as the rules have it',
    JSON.stringify(ours),
    was
  );
  expect(
    'a flat map draws what covers the hill, and its overview colours it so',
    [
      drawnFlat(ours).terrain._,
      terrainColour(ours) === terrainColour(tile('Forest')),
      terrainColour(tile('Plains', ['Hill'])) === terrainColour(tile('Hills')),
    ],
    ['Forest', true, true]
  );

  // What a world's tile is now is what's drawn, as tiles change where they are.
  const world = new World({
      height: 2,
      width: 2,
      tiles: [ours],
    } as never),
    land = drawnWorld(world, drawnTile);

  expect(
    'a world’s tiles are as they’re drawn, as each is when it’s asked for',
    [
      land.get(1, 0).terrain._,
      (ours.terrain.features.pop(), land.get(1, 0).terrain._),
      land.get(0, 0).terrain._,
      [land.width(), land.height(), land.topologyId()],
    ],
    ['Hills+Forest', 'Hills', 'Unknown', [2, 2, 'square']]
  );
}

stop();

expect(
  'a wooded hill has a hill’s relief, a forest’s ground and a forest’s trees',
  [
    terrainEntry('Hills+Forest').relief === terrainTable.Hills!.relief,
    terrainEntry('Hills+Forest').colour === terrainTable.Forest!.colour,
    terrainEntry('Hills+Forest').surface,
    growthOf('Hills+Forest') === vegetationTable.Forest,
    growthOf('Hills') === vegetationTable.Hills,
  ],
  [true, true, 'forest', true, true]
);
expect(
  'and its trees are the wood’s own model, where a set has one',
  plantModelOf(
    new Map([
      ['broadleaf', 'oak'],
      ['Jungle:broadleaf', 'teak'],
    ]),
    'Hills+Jungle',
    'broadleaf'
  ),
  'teak'
);
expect(
  'water of any depth is the sea’s colour, not the land’s, on the 3D minimap',
  ['Coast', 'Sea', 'Ocean'].filter(
    (name) => terrainEntry(name).colour === terrainEntry('Grassland').colour
  ),
  []
);

finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL drawnTile (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS drawnTile (${checks} checks)\n`);
process.exit(0);
