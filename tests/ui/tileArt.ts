// Which of a tileset's pictures the 2D map gives a tile, and in what order, as plain data (#2182). No page and no canvas
//  are needed: `tilesetDrawing` has what the layers then draw.

import { NeighbourDirection, Tile } from '@civ-clone/ui-protocol/types';
import {
  TileArtView,
  familyArt,
  fogArt,
  tileArt,
} from '../../packages/map/lib/tileArt';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL tileArt: stopped before the end\n');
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

type Families = TilesetDescriptor['families'];

const families = {
    base: { land: 'land/{terrain}', ocean: 'ocean' },
    coast: { strip: {}, order: ['w', 'n', 'e', 's'] },
    riverMouth: { method: 'edges', neighbours: 'edges', sprite: 'mouth-{dir}' },
    terrain: {
      method: 'bitmask',
      neighbours: 'edges',
      sprite: '{terrain}-{dirs}',
      isolated: '{terrain}-alone',
      skip: ['Ocean'],
    },
    irrigation: { sprite: 'water' },
    mine: { sprite: 'mine' },
    pollution: { sprite: 'smog' },
    road: {
      method: 'edges',
      neighbours: 'edges',
      sprite: 'road-{dir}',
      isolated: { dot: '#123', size: 3 },
    },
    railroad: {
      method: 'edges',
      neighbours: 'all',
      sprite: 'rail-{dir}',
      isolated: 'rail-alone',
    },
    special: {
      sprite: 'special/{special}',
      anchors: { Shield: { x: 1, y: 2 } },
    },
    hut: { sprite: 'hut' },
    fog: { method: 'bitmask', neighbours: 'edges', sprite: 'fog-{dirs}' },
  } as unknown as Families,
  tile = (
    terrain: string,
    {
      improvements = [],
      features = [],
      hut = false,
      coast = false,
    }: {
      improvements?: string[];
      features?: string[];
      hut?: boolean;
      coast?: boolean;
    } = {}
  ) =>
    ({
      x: 3,
      y: 4,
      city: null,
      goodyHut: hut ? {} : null,
      improvements: improvements.map((_) => ({ _ })),
      isCoast: coast,
      isLand: !['Ocean', 'Unknown'].includes(terrain),
      isWater: terrain === 'Ocean',
      terrain: { _: terrain, features: features.map((_) => ({ _ })) },
    } as unknown as Tile),
  // A view of a tile with `around` it, and `elsewhere` every other way.
  view = (
    around: { [way: string]: Tile } = {},
    {
      changes = {},
      elsewhere = tile('Desert'),
      sprites = [],
      mark = null,
    }: {
      changes?: Partial<Families>;
      elsewhere?: Tile;
      sprites?: string[];
      mark?: ReturnType<TileArtView['mark']>;
    } = {}
  ): TileArtView => ({
    tileset: {
      families: { ...families, ...changes },
      names: { terrain: {}, special: { 'Tundra:Game': 'elk' } },
    } as unknown as TilesetDescriptor,
    directions: ['n', 'ne', 'e', 's', 'w'] as NeighbourDirection[],
    edgeDirections: ['n', 'e', 's', 'w'] as NeighbourDirection[],
    neighbour: (way) => around[way] ?? elsewhere,
    hasSprite: (name) => sprites.includes(name),
    mark: () => mark,
  }),
  // Each piece in a word, with where it goes when that isn't the tile's corner.
  named = (art: ReturnType<typeof tileArt>): string[] =>
    art.map((piece) =>
      'sprite' in piece
        ? piece.x || piece.y
          ? `${piece.sprite}@${piece.x},${piece.y}`
          : piece.sprite
        : 'dot' in piece
        ? `dot ${piece.dot} ${piece.size}`
        : 'strip' in piece
        ? `strip ${piece.strip}`
        : 'ground' in piece
        ? `${piece.ground} ${piece.corners
            .map(({ sprite }) => sprite)
            .join('+')}`
        : piece.quarters.map(({ sprite }) => sprite).join('+')
    );

const scattered = {
    terrain: {
      ...families.terrain,
      anchors: { Forest: { x: 0, y: -24 } },
      scattered: {
        sprite: '{terrain}-{variant}',
        counts: { Forest: 4 },
      },
    },
  } as Partial<Families>,
  woods = named(
    tileArt(
      tile('Forest'),
      view({}, { changes: scattered, elsewhere: tile('Forest') })
    )
  ).filter((name) => name.startsWith('forest'));

expect(
  'a terrain that doesn’t join its neighbours is one of its own pictures, where the pack puts it',
  woods.map((name) => /^forest-[1-4]@0,-24$/.test(name)),
  [true]
);
expect(
  'and the same one whatever is beside it',
  named(
    tileArt(
      tile('Forest'),
      view({}, { changes: scattered, elsewhere: tile('Ocean') })
    )
  ).filter((name) => name.startsWith('forest')),
  woods
);

expect(
  'everything on a tile, in the order it’s drawn',
  named(
    tileArt(
      tile('Grassland', {
        improvements: [
          'Irrigation',
          'Mine',
          'Pollution',
          'Road',
          'Railroad',
          'Holy Site',
        ],
        features: ['Shield'],
        hut: true,
      }),
      view(
        {
          n: tile('Grassland', { improvements: ['Road'] }),
          ne: tile('Desert', { improvements: ['Road', 'Railroad'] }),
        },
        {
          sprites: ['improvements/holy site'],
          mark: { name: 'iron' },
        }
      )
    )
  ),
  [
    'land/grassland',
    'water',
    'grassland-n',
    'mine',
    'smog',
    'road-n',
    'rail-ne',
    'special/shield@1,2',
    'iron',
    'improvements/holy site',
    'hut',
  ]
);

expect(
  'irrigation over a terrain that covers the land',
  named(
    tileArt(
      tile('Grassland', { improvements: ['Irrigation'] }),
      view(
        {},
        { changes: { irrigation: { sprite: 'water', overTerrain: true } } }
      )
    )
  ),
  ['land/grassland', 'grassland-alone', 'water']
);

expect(
  'a road or a railroad with nothing to join is on its own',
  [['Road'], ['Road', 'Railroad']].map((improvements) =>
    named(tileArt(tile('Desert', { improvements }), view({}))).slice(2)
  ),
  [['dot #123 3'], ['rail-alone']]
);

expect(
  'a coast is numbered by the land round it, with the mouths of its rivers; the open ocean, and a coast whose land hasn’t been seen, have none',
  [
    named(
      tileArt(
        tile('Ocean', { coast: true }),
        view(
          { n: tile('Desert'), s: tile('River') },
          { elsewhere: tile('Ocean') }
        )
      )
    ),
    named(tileArt(tile('Ocean'), view({}))),
    named(
      tileArt(
        tile('Ocean', { coast: true }),
        view({}, { elsewhere: tile('Unknown') })
      )
    ),
  ],
  [['ocean', 'strip 10', 'mouth-s'], ['ocean'], ['ocean']]
);

expect(
  'a coast of quarters has every one of them, named for the land each touches',
  named(
    tileArt(
      tile('Ocean', { coast: true }),
      view(
        { n: tile('Desert') },
        {
          elsewhere: tile('Ocean'),
          changes: {
            coast: {
              sprite: 'coast/{corner}-{bits}',
              corners: {
                n: { at: 'n', neighbours: ['w', 'n', 'e'] },
                s: { at: 's', neighbours: ['e', 's', 'w'] },
              },
            } as unknown as Families['coast'],
          },
        }
      )
    )
  ),
  ['ocean', 'coast/n-010+coast/s-000']
);

expect(
  'a special by the name the tileset gives it on that terrain, and none where a plugin’s mark stands in for it',
  [
    named(tileArt(tile('Tundra', { features: ['Game'] }), view())).slice(2),
    named(
      tileArt(
        tile('Tundra', { features: ['Game'] }),
        view({}, { mark: { name: 'deer', insteadOf: ['Game'] } })
      )
    ).slice(2),
  ],
  [['special/elk'], ['deer']]
);

expect(
  'nothing for a tile never seen, and no edge to it; a seen one has an edge beside each that isn’t, if the tileset draws one',
  [
    tileArt(tile('Unknown'), view()),
    fogArt(tile('Unknown'), view({ n: tile('Unknown') })),
    named(
      fogArt(tile('Desert'), view({ n: tile('Unknown'), ne: tile('Unknown') }))
    ),
    fogArt(tile('Desert'), view()),
    fogArt(
      tile('Desert'),
      view({ n: tile('Unknown') }, { changes: { fog: undefined } })
    ),
  ],
  [[], [], ['fog-n'], [], []]
);

expect(
  'a tile never seen is covered beside one that is, where the tileset has a picture for it',
  [{ n: tile('Desert') }, {} as { [way: string]: Tile }].map((near) =>
    named(
      fogArt(
        tile('Unknown'),
        view(near, {
          elsewhere: tile('Unknown'),
          changes: {
            fog: {
              method: 'edges',
              neighbours: 'all',
              sprite: 'fog-{dir}',
              unseen: 'dark',
            },
          },
        })
      )
    )
  ),
  [['dark'], []]
);

expect(
  'a family’s ways are joined as it says, and its lone picture is left out when asked',
  [
    named(
      familyArt({ method: 'bitmask', sprite: 'a/{dirs}', join: '-' }, [
        'n',
        'e',
      ] as NeighbourDirection[])
    ),
    familyArt(
      { method: 'edges', sprite: 'a/{dir}', isolated: 'a' },
      [],
      {},
      {
        isolated: false,
      }
    ),
  ],
  [['a/n-e'], []]
);

// Civ3 has a Coast and a Sea besides its Ocean.
expect(
  "water of any name is drawn as the pack's sea, where the pack leaves its sea to the base",
  named(
    tileArt(
      { ...tile('Ocean'), terrain: { ...tile('Coast').terrain } } as Tile,
      view({})
    )
  ),
  named(tileArt(tile('Ocean'), view({})))
);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL tileArt: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS tileArt (${checks} checks)\n`);
}
