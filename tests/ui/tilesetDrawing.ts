// The map is drawn the way the tileset says (#56, #92). `Landscape` and `Fog` take every sprite name, which neighbours
//  each family looks at, how the directions are written, which terrains join up, the coast's bit order, the lone
//  road's dot and where specials go from the descriptor, and the directions themselves from the world's topology.
//  `renderUnit`, `Units`, `Cities` and `CityNames` take the unit and city sprites, which colours are swapped for which
//  of the player's, the fortified overlay, where the copy behind a stack goes, the city's box, and where the labels and
//  the busy letter go (#56 d3). Drawn with Civ1's descriptor they draw what Civ1 does; drawn with a descriptor that
//  renames and rearranges all of it they draw that one's, with no change to the code. The Civ1 expectations here are
//  written by hand from what the code drew before. That everything is still drawn where it was is
//  tests/ui/renderGeometry.ts's to prove; it leaves out the units' and cities' colours, which these checks cover.

// Must stay first: it gives the layers a `document` and the preloaded images to draw with.
import { FakeImage, askedFor, preloadImage } from './lib/fakeCanvas';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import yieldKinds from '@civ-clone/ui-assets/lib/yieldKinds';
import './lib/grids';
import './lib/artPacks';

import Cities from '@civ-clone/ui-map/components/Map/Cities';
import CityNames from '@civ-clone/ui-map/components/Map/CityNames';
import Fog from '@civ-clone/ui-map/components/Map/Fog';
import Landscape from '@civ-clone/ui-map/components/Map/Landscape';
import Units from '@civ-clone/ui-map/components/Map/Units';
import i18next from 'i18next';
import { Tile } from '@civ-clone/ui-protocol/types';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import World from '@civ-clone/ui-client/lib/World';
import { drawUnitActionIcon } from '@civ-clone/ui-assets/lib/unitActionIcon';
import renderUnit from '@civ-clone/ui-assets/lib/renderUnit';
import replaceColours from '@civ-clone/ui-assets/lib/replaceColours';
import { setSprites } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { spriteKey } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import naturalWonderLooks from '@civ-clone/ui-map/lib/naturalWonderLooks';
import { createTopology } from '@civ-clone/core-world/topologies';
import currentTileset from '@civ-clone/ui-assets/lib/tilesets';
import ActiveUnit from '@civ-clone/ui-map/components/Map/ActiveUnit';
import HudUnit, {
  redrawWindowUnits,
  unitBox,
} from '@civ-clone/ui-hud/components/Unit';
import { mapTileset, setMapGrid } from '@civ-clone/ui-assets/lib/tilesets';
import Unworkable from '@civ-clone/ui-map/components/Map/Unworkable';
import projectionFor from '@civ-clone/ui-map/lib/projectionFor';
import TileMarks from '@civ-clone/ui-map/components/Map/TileMarks';
import Yields, { innerArea } from '@civ-clone/ui-map/components/Map/Yields';
import { pluginArt } from '@civ-clone/ui-assets/lib/pluginArt';
import { tileMarks } from '@civ-clone/ui-client/lib/tileMarks';
import { toggleTileIcons } from '@civ-clone/ui-client/lib/tileIcons';
import { useDrawnSprites } from '@civ-clone/ui-assets/lib/interfaceArt';
import isoJson from './fixtures/iso-tileset.json';
import civ2Json from '@civ-clone/ui-tileset-civ2/civ2.json';
import hexPixelArtJson from '@civ-clone/civ1-tileset-pixelart/pack-hex/tileset.json';
import pixelArtJson from '@civ-clone/civ1-tileset-pixelart/pack/tileset.json';
import {
  clearSpriteAnchors,
  setSpriteAnchors,
} from '@civ-clone/ui-assets/lib/spriteAnchors';
import { validateDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import unitMarks from '@civ-clone/ui-client/lib/unitMarks';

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
      `FAIL tilesetDrawing: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// The colours of each preloaded sprite's pixels, left to right, by its path: `replaceColours` reads them back from the
//  canvas it drew the sprite on.
const pixels: { [path: string]: string[] } = {};

const hex = (data: ArrayLike<number>, offset: number): string =>
  `#${Array.from({ length: 3 }, (_, index) =>
    data[offset + index].toString(16).padStart(2, '0')
  ).join('')}`;

// Every call a canvas's context is given, and every property set on it, as one line each. A canvas a sprite was drawn
//  on gives back that sprite's pixels, and the pixels put back on it are written as their colours.
const recordingCanvas = (width: number, height: number) => {
  const calls: string[] = [];
  let source: string[] = [];

  const context = new Proxy({} as { [key: string]: unknown }, {
    get: (target, name: string) => {
      if (name in target) {
        return target[name];
      }

      if (name === 'getImageData') {
        return () => ({
          data: Uint8ClampedArray.from(
            source.flatMap((colour) => [
              ...[1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)),
              255,
            ])
          ),
        });
      }

      if (name === 'putImageData') {
        return ({ data }: { data: Uint8ClampedArray }) =>
          calls.push(
            `putImageData(${Array.from(
              { length: data.length / 4 },
              (_, index) => hex(data, index * 4)
            ).join(',')})`
          );
      }

      return (...args: unknown[]) => {
        if (name === 'drawImage' && args[0] instanceof FakeImage) {
          source = pixels[(args[0] as FakeImage).path] ?? [];
        }

        calls.push(
          `${name}(${args
            .map((arg) =>
              typeof arg === 'number'
                ? arg
                : arg instanceof FakeImage
                ? arg.path
                : typeof arg
            )
            .join(',')})`
        );
      };
    },
    set: (target, name: string, value: unknown) => {
      calls.push(`${name}=${value}`);

      return true;
    },
  });

  return {
    calls,
    canvas: {
      width,
      height,
      getContext: () => context,
    } as unknown as HTMLCanvasElement,
  };
};

// A coast square is put together on a canvas from `s('<canvas …>')`: what is drawn on each is kept here.
const madeCanvases: string[][] = [];

Object.assign((globalThis as any).document, {
  createElement: () => {
    let html = '';

    return {
      set innerHTML(value: string) {
        html = value;
      },
      get firstElementChild() {
        // A canvas given no size is 300 × 150, as in a browser, so a lookup that forgets to size its canvas shows.
        const size = (attribute: string, unset: number): number =>
            Number(
              html.match(new RegExp(`${attribute}="(\\d+)"`))?.[1] ?? unset
            ),
          { calls, canvas } = recordingCanvas(
            size('width', 300),
            size('height', 150)
          );

        madeCanvases.push(calls);

        return canvas;
      },
    };
  },
});

// Civ1's descriptor, and one that names, joins and arranges everything differently.
const civ1 = currentTileset(),
  stub: TilesetDescriptor = {
    ...JSON.parse(JSON.stringify(civ1)),
    id: 'stub',
    names: {
      terrain: { Hills: 'hl' },
      special: { 'Forest:Game': 'deer' },
      unit: { Settlers: 'colonists' },
    },
    families: {
      base: { land: 'ground/land', ocean: 'ground/sea' },
      terrain: {
        method: 'bitmask',
        neighbours: 'edges',
        sprite: 'land/{terrain}/{dirs}',
        isolated: 'land/{terrain}/alone',
        join: '-',
        skip: ['Ocean', 'Desert'],
        matches: {
          River: ['River', '@water'],
          Plains: ['Plains', 'Grassland'],
        },
      },
      coast: {
        ...civ1.families.coast,
        strip: { sprite: 'ground/shore', cell: 16, quarter: 8 },
        order: [...civ1.families.coast!.order!].reverse(),
      },
      riverMouth: {
        method: 'edges',
        neighbours: 'edges',
        sprite: 'water/mouth-{dir}',
      },
      irrigation: { sprite: 'imp/water' },
      mine: { sprite: 'imp/dig' },
      pollution: { sprite: 'imp/smog' },
      road: {
        method: 'edges',
        neighbours: 'edges',
        sprite: 'ways/road/{dir}',
        isolated: { dot: '#123', size: 3 },
      },
      railroad: {
        method: 'edges',
        neighbours: 'edges',
        sprite: 'ways/rail/{dir}',
        isolated: 'ways/rail/alone',
      },
      fog: {
        method: 'bitmask',
        neighbours: 'edges',
        sprite: 'fog/{dirs}',
      },
      special: {
        sprite: 'spec/{special}',
        anchors: { Shield: { x: 1, y: 2 } },
      },
      hut: { sprite: 'spec/hut' },
    },
    units: {
      sprite: 'troops/{unit}',
      // The keys the other way round, and both swapped for the player's second colour.
      colouring: {
        mode: 'replaceColours',
        keys: ['#2C7800', '#60E064'],
        colours: [1, 1],
      },
      fortified: 'troops/dug-in',
      stackOffset: { x: 2, y: 1 },
      status: { x: 0.25, baseline: 0.5, fontSize: 6 },
    },
    cities: {
      mode: 'box',
      sprite: 'towns/city',
      inset: 3,
      occupied: '#444444',
      colouring: { mode: 'replaceColours', keys: ['#abcdef'], colours: [0] },
      labels: {
        x: 0.25,
        sizeBaseline: 0.5,
        nameBaseline: 1.25,
        fontSize: 6,
        disorderIcon: { x: 2, y: 3 },
      },
    },
  };

// Only the coast strips are preloaded: the other sprites are looked for and missed, which is all this needs to see, so
//  the lookup's report of each miss is kept quiet.
console.error = () => {};

// The coast strips, so a coast square can be cut from them.
preloadImage('terrain/coast_sprite', 128, 16);
preloadImage('ground/shore', 128, 16);

// The units and cities, each pixel a colour key or one that is left alone, and the overlays.
(
  [
    ['units/settlers', ['#60E064', '#2C7800', '#123456']],
    ['troops/colonists', ['#60E064', '#2C7800', '#123456']],
    ['map/city', ['#000000', '#123456']],
    ['towns/city', ['#abcdef', '#123456']],
  ] as [string, string[]][]
).forEach(([path, colours]) => {
  preloadImage(path, colours.length, 1);
  pixels[path] = colours;
});
preloadImage('map/fortify', 3, 1);
preloadImage('troops/dug-in', 3, 1);
preloadImage('city/people_unhappy_m', 3, 3);

// No translations: a busy state's letter is the capitals of its name.
i18next.init({ lng: 'en', resources: {}, initAsync: false });

// A player whose civilization's colours are red and blue.
const player = {
  id: 'Player-1',
  civilization: {
    attributes: [{ name: 'colors', value: ['#ff0000', '#0000ff'] }],
  },
};

type TileChanges = {
  terrain?: string;
  features?: string[];
  improvements?: string[];
  goodyHut?: boolean;
  city?: boolean | { size: number; disorder?: boolean };
  units?: { _: string; busy?: string; fortified?: boolean }[];
};

const water = ['Ocean'];

// A world `width` × `height` on `topologyId`'s grid, all Grassland but for the tiles `changes` names by `x,y`.
const makeWorld = (
  width: number,
  height: number,
  changes: { [at: string]: TileChanges },
  topologyId: string = 'square'
): World => {
  const tiles: Tile[] = [],
    isLandAt = (x: number, y: number): boolean =>
      !water.includes(changes[`${x},${y}`]?.terrain ?? 'Grassland');

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const {
          terrain = 'Grassland',
          features = [],
          improvements = [],
          goodyHut = false,
          city = false,
          units = [],
        } = changes[`${x},${y}`] ?? {},
        isLand = isLandAt(x, y);

      tiles.push({
        _: 'Tile',
        id: `Tile-${x}-${y}`,
        x,
        y,
        city: city
          ? {
              id: `City-${x}-${y}`,
              name: `City ${x} ${y}`,
              originalPlayer: player,
              player,
              civilDisorderDeclared: city !== true && !!city.disorder,
              growth: { size: city === true ? 1 : city.size },
            }
          : null,
        units: units.map(({ _, busy, fortified }, index) => ({
          id: `Unit-${x}-${y}-${index}`,
          _,
          player,
          busy: busy ? { _: busy } : null,
          defence: { value: 1 },
          improvements: fortified ? [{ _: 'Fortified' }] : [],
        })),
        goodyHut: goodyHut ? {} : null,
        improvements: improvements.map((_) => ({ _ })),
        isCoast:
          !isLand &&
          [-1, 0, 1].some((dy) =>
            [-1, 0, 1].some((dx) =>
              isLandAt((x + dx + width) % width, (y + dy + height) % height)
            )
          ),
        isLand,
        isWater: !isLand,
        terrain: { _: terrain, features: features.map((_) => ({ _ })) },
      } as unknown as Tile);
    }
  }

  return new World({ width, height, tiles, topologyId } as any);
};

// What a layer draws for one tile at 0,0 at 2×: each sprite with where it goes, and anything else it does to the
//  canvas.
const drawn = (
  Layer:
    | typeof Landscape
    | typeof Fog
    | typeof Units
    | typeof Cities
    | typeof CityNames,
  tileset: TilesetDescriptor,
  world: World,
  x: number,
  y: number,
  tileSize = { width: 16, height: 16 }
): string[] => {
  const { calls, canvas } = recordingCanvas(200, 200),
    sprites: string[] = [];

  class Recording extends (Layer as typeof Landscape) {
    tileset(): TilesetDescriptor {
      return tileset;
    }

    protected drawImage(
      path: string,
      offsetX: number,
      offsetY: number,
      options: { offsetX?: number; offsetY?: number } = {}
    ): void {
      sprites.push(
        `${path}@${offsetX + (options.offsetX ?? 0)},${
          offsetY + (options.offsetY ?? 0)
        }`
      );

      super.drawImage(path, offsetX, offsetY, options);
    }

    draw(tile: Tile): void {
      this.drawTile(tile, 0, 0);
    }
  }

  new Recording(world, 2, tileSize, canvas).draw(world.get(x, y));

  // A sprite that is not loaded draws nothing, so only the dots and the coast reach the canvas.
  return [
    ...sprites,
    ...calls.filter((call) => !call.startsWith('imageSmoothingEnabled')),
  ];
};

// Both descriptors over the same tile: what each draws.
const both = (
  Layer:
    | typeof Landscape
    | typeof Fog
    | typeof Units
    | typeof Cities
    | typeof CityNames,
  world: World,
  x: number,
  y: number
) => [drawn(Layer, civ1, world, x, y), drawn(Layer, stub, world, x, y)];

expect(
  'the stub descriptor is one the renderer reads',
  (() => {
    try {
      require('@civ-clone/ui-assets/tilesets/TilesetDescriptor').validateDescriptor(
        stub
      );

      return null;
    } catch (error) {
      return (error as Error).message;
    }
  })(),
  null
);

expect(
  'land: the base sprite, then the terrain joined to its own kind on each edge, written as the tileset joins them',
  both(
    Landscape,
    makeWorld(5, 5, {
      '2,2': { terrain: 'Hills' },
      '2,1': { terrain: 'Hills' },
      '3,2': { terrain: 'Hills' },
      // Only the edges count for this family: a corner of the same terrain is not a join.
      '3,3': { terrain: 'Hills' },
    }),
    2,
    2
  ),
  [
    ['terrain/land@0,0', 'terrain/hills_ne@0,0'],
    ['ground/land@0,0', 'land/hl/n-e@0,0'],
  ]
);

expect(
  'a terrain that joins nothing is drawn alone, as the tileset names that',
  both(Landscape, makeWorld(5, 5, { '2,2': { terrain: 'Hills' } }), 2, 2),
  [
    ['terrain/land@0,0', 'terrain/hills@0,0'],
    ['ground/land@0,0', 'land/hl/alone@0,0'],
  ]
);

expect(
  'what a terrain joins is what the tileset says: here Plains joins Grassland too',
  both(
    Landscape,
    makeWorld(5, 5, {
      '2,2': { terrain: 'Plains' },
      '2,1': { terrain: 'Plains' },
      '1,2': { terrain: 'Plains' },
    }),
    2,
    2
  ),
  [
    ['terrain/land@0,0', 'terrain/plains_nw@0,0'],
    ['ground/land@0,0', 'land/plains/n-e-s-w@0,0'],
  ]
);

expect(
  'and a terrain it skips has no terrain sprite',
  both(Landscape, makeWorld(5, 5, { '2,2': { terrain: 'Desert' } }), 2, 2),
  [['terrain/land@0,0', 'terrain/desert@0,0'], ['ground/land@0,0']]
);

expect(
  'a River joins water as well as River, as both tilesets say',
  both(
    Landscape,
    makeWorld(5, 5, {
      '2,2': { terrain: 'River' },
      '1,2': { terrain: 'Ocean' },
    }),
    2,
    2
  ),
  [
    ['terrain/land@0,0', 'terrain/river_w@0,0'],
    ['ground/land@0,0', 'land/river/w@0,0'],
  ]
);

// A coast whose strip hasn't loaded yet is left to be drawn when it has: an empty tile isn't kept in its place.
expect(
  'a coast isn’t drawn until its strip has loaded, and is then',
  (() => {
    const late: TilesetDescriptor = {
        ...stub,
        id: 'late-coast',
        families: {
          ...stub.families,
          coast: {
            ...stub.families.coast!,
            strip: { sprite: 'ground/late-shore', cell: 16, quarter: 8 },
          },
        },
      },
      coasts = () =>
        drawn(
          Landscape,
          late,
          makeWorld(5, 5, {
            '2,2': { terrain: 'Ocean' },
            '3,2': { terrain: 'Ocean' },
          }),
          2,
          2
        ).filter((call) => call.startsWith('drawImage')).length,
      before = coasts();

    preloadImage('ground/late-shore', 128, 16);

    return [before, coasts()];
  })(),
  [0, 1]
);

// Coast squares are cached by tileset and bitmask for the session, so this is the only check to draw these two (Civ1's
//  17 and the stub's 136): another drawing either first would leave nothing to look at below.
madeCanvases.length = 0;

// The coast square's four quarters are cut from the strip's columns that the bitmask picks: with land to the west and
//  the east, that is bits 0 and 4 in Civ1's order (17: columns 1, 4, 1, 4) and bits 7 and 3 in the reversed one (136:
//  columns 0, 2, 0, 2).
expect(
  'water: the base sprite, a coast square cut by the bit order the tileset gives, and river mouths by edge',
  both(
    Landscape,
    makeWorld(5, 5, {
      '2,2': { terrain: 'Ocean' },
      '1,2': { terrain: 'Hills' },
      '3,2': { terrain: 'River' },
      '2,1': { terrain: 'Ocean' },
      '2,3': { terrain: 'Ocean' },
      '1,1': { terrain: 'Ocean' },
      '3,1': { terrain: 'Ocean' },
      '1,3': { terrain: 'Ocean' },
      '3,3': { terrain: 'Ocean' },
    }),
    2,
    2
  ),
  [
    [
      'terrain/ocean@0,0',
      'terrain/river_mouth_e@0,0',
      'drawImage(object,0,0,32,32)',
    ],
    ['ground/sea@0,0', 'water/mouth-e@0,0', 'drawImage(object,0,0,32,32)'],
  ]
);
expect(
  'and the quarters come from the columns the order picks',
  madeCanvases.map((calls) =>
    calls
      .filter((call) => call.startsWith('drawImage'))
      .map((call) => Number(call.split(',')[1]) / 8)
  ),
  [
    // Each quarter is `column × 2`, plus one for a right-hand quarter, in quarters across the strip.
    [2, 9, 3, 8],
    [0, 5, 1, 4],
  ]
);

expect(
  'irrigation, mines, pollution, specials and huts by the names the tileset gives, specials where it anchors them',
  both(
    Landscape,
    makeWorld(5, 5, {
      '2,2': {
        terrain: 'Grassland',
        features: ['Shield'],
        improvements: ['Irrigation', 'Mine', 'Pollution'],
        goodyHut: true,
      },
    }),
    2,
    2
  ).concat(
    both(
      Landscape,
      makeWorld(5, 5, { '2,2': { terrain: 'Forest', features: ['Game'] } }),
      2,
      2
    ).map((sprites) => sprites.slice(-1))
  ),
  [
    [
      'terrain/land@0,0',
      'improvements/irrigation@0,0',
      'terrain/grassland_nesw@0,0',
      'improvements/mine@0,0',
      'improvements/pollution@0,0',
      'terrain/shield@8,8',
      'map/hut@0,0',
    ],
    [
      'ground/land@0,0',
      'imp/water@0,0',
      'land/grassland/n-e-s-w@0,0',
      'imp/dig@0,0',
      'imp/smog@0,0',
      'spec/shield@2,4',
      'spec/hut@0,0',
    ],
    ['terrain/doe@0,0'],
    ['spec/deer@0,0'],
  ]
);

// What a game's plugin marks a tile with (`tileMarks`, #2112) is drawn over the tile in a pack that has the sprite its
//  look names, with the land and in place of the special it stands in for, and is a badge otherwise: in one layer or the
//  other, never both or neither, whichever of the mark and the sprite comes first.
{
  // `makeWorld` keeps only what it knows, so what the mark reads is put on its tile.
  const marked = ({
      deposit,
      second,
      ...fields
    }: {
      deposit?: string;
      features?: string[];
      goodyHut?: boolean;
      second?: boolean;
    }): World => {
      const world = makeWorld(5, 5, { '2,2': { terrain: 'Hills', ...fields } });

      Object.assign(world.get(2, 2), { deposit, second });

      return world;
    },
    // A pack whose sprites are its own: the stub's are kept where Civ1's are.
    elsewhere: TilesetDescriptor = {
      ...stub,
      storage: { ...stub.storage, prefix: './assets/elsewhere/' },
    },
    plain = marked({}),
    deposit = marked({ deposit: 'iron' }),
    layers = (tileset: TilesetDescriptor, world: World): string[] => [
      ...drawn(Landscape, tileset, world, 2, 2),
      ...drawn(TileMarks as unknown as typeof Landscape, tileset, world, 2, 2),
    ],
    look = {
      id: 'test-iron',
      draw: () => void badges.push('badge'),
      sprite: { name: 'terrain/depositiron', insteadOf: ['Iron'] },
    },
    badges: string[] = [],
    // What the two draw of the mark and the specials, and how many badges.
    marks = (tileset: TilesetDescriptor, world: World): unknown[] => {
      badges.length = 0;

      const sprites = layers(tileset, world).filter((sprite) =>
        /^(terrain\/(deposit|iron|coal|game|doe)|spec\/|map\/hut)/.test(sprite)
      );

      return [sprites, badges.length];
    },
    unmark = tileMarks.register('test-sprite', {
      order: 1,
      mark: (tile) => ((tile as any).deposit === undefined ? null : look),
    }),
    unmarkSecond = tileMarks.register('test-second', {
      order: 2,
      mark: (tile) =>
        (tile as any).second === undefined ? null : { ...look, id: 'second' },
    });

  expect(
    "a plugin's mark before its sprite has loaded: a badge, and no sprite",
    [marks(civ1, plain), marks(civ1, deposit)],
    [
      [[], 0],
      [[], 1],
    ]
  );

  preloadImage('terrain/depositiron', 16, 16);

  expect(
    'and once it has: the sprite over the tile, and no badge; a pack without it has the badge still',
    [
      marks(civ1, plain),
      marks(civ1, deposit),
      marks(elsewhere, deposit),
      marks(civ1, marked({ deposit: 'iron', second: true })),
    ],
    [
      [[], 0],
      [['terrain/depositiron@0,0'], 0],
      [[], 1],
      [['terrain/depositiron@0,0'], 1],
    ]
  );

  // Several names: the first the pack has, whichever that is.
  {
    const { name } = look.sprite,
      nameFirst = (...names: string[]): unknown[] => {
        (look.sprite as { name: string | string[] }).name = names;

        const seen = marks(civ1, deposit);

        look.sprite.name = name;

        return seen;
      };

    expect(
      'a mark that names several sprites is drawn with the first the pack has, and is a badge where it has none',
      [
        nameFirst('terrain/nosuch', name),
        nameFirst(name, 'terrain/nosuch'),
        nameFirst('terrain/nosuch', 'terrain/northis'),
      ],
      [
        [['terrain/depositiron@0,0'], 0],
        [['terrain/depositiron@0,0'], 0],
        [[], 1],
      ]
    );
  }

  toggleTileIcons();

  const withIcons = [
    marks(civ1, plain),
    marks(civ1, deposit),
    marks(elsewhere, deposit),
    marks(civ1, marked({ deposit: 'iron', second: true })),
  ];

  toggleTileIcons();

  expect(
    'with the icons shown, a badge for each as well as the sprite; hidden again, as it was',
    [withIcons, marks(civ1, deposit)],
    [
      [
        [[], 0],
        [['terrain/depositiron@0,0'], 1],
        [[], 1],
        [['terrain/depositiron@0,0'], 2],
      ],
      [['terrain/depositiron@0,0'], 0],
    ]
  );

  expect(
    'in place of the special it stands in for, and a badge beside any other special or a hut',
    [
      marks(civ1, marked({ deposit: 'iron', features: ['Iron'] })),
      marks(civ1, marked({ deposit: 'iron', features: ['Coal'] })),
      marks(civ1, marked({ deposit: 'iron', goodyHut: true })),
      marks(civ1, marked({ features: ['Iron'] })),
      // A feature the pack draws as terrain (Civ2's River) is no special, so the sprite is drawn over it.
      marks(
        {
          ...civ1,
          families: {
            ...civ1.families,
            terrain: { ...civ1.families.terrain, features: ['River'] },
          },
        },
        marked({ deposit: 'iron', features: ['River'] })
      ),
    ],
    [
      [['terrain/depositiron@0,0'], 0],
      [['terrain/coal@0,0'], 1],
      [['map/hut@0,0'], 1],
      [['terrain/iron@0,0'], 0],
      [['terrain/depositiron@0,0'], 0],
    ]
  );

  unmark();
  unmarkSecond();
}

// The tile improvements only some rules have (#388, #1243): Civ1's art has a Fortress; a pack with Civ2's three draws
//  Farmland in place of the irrigation and lifts a taller Fortress or Airbase by its anchor; a pack without them (the
//  stub, as the pixel art) draws the square as if they weren't there.
const withStructures: TilesetDescriptor = {
  ...stub,
  families: {
    ...stub.families,
    farmland: { sprite: 'imp/fields' },
    fortress: {
      sprite: 'imp/fort',
      anchors: { Fortress: { x: 0, y: -4 } },
    },
    airbase: { sprite: 'imp/runway', anchors: { Airbase: { x: 0, y: -4 } } },
  },
};

expect(
  'a Fortress with the tileset’s sprite, at its anchor, Farmland in place of irrigation, and nothing for a pack without them',
  [
    drawn(
      Landscape,
      civ1,
      makeWorld(5, 5, {
        '2,2': { terrain: 'Hills', improvements: ['Fortress'] },
      }),
      2,
      2
    ),
    drawn(
      Landscape,
      withStructures,
      makeWorld(5, 5, {
        '2,2': {
          terrain: 'Grassland',
          improvements: ['Irrigation', 'Farmland', 'Fortress'],
        },
      }),
      2,
      2
    ),
    drawn(
      Landscape,
      withStructures,
      makeWorld(5, 5, { '2,2': { improvements: ['Airbase'] } }),
      2,
      2
    ),
    drawn(
      Landscape,
      stub,
      makeWorld(5, 5, {
        '2,2': {
          terrain: 'Grassland',
          improvements: ['Irrigation', 'Farmland', 'Fortress', 'Airbase'],
        },
      }),
      2,
      2
    ),
  ],
  [
    ['terrain/land@0,0', 'terrain/hills@0,0', 'map/fort@0,0'],
    [
      'ground/land@0,0',
      'imp/fields@0,0',
      'land/grassland/n-e-s-w@0,0',
      'imp/fort@0,-8',
    ],
    ['ground/land@0,0', 'land/grassland/n-e-s-w@0,0', 'imp/runway@0,-8'],
    ['ground/land@0,0', 'imp/water@0,0', 'land/grassland/n-e-s-w@0,0'],
  ]
);

expect(
  'and a descriptor whose Fortress is lifted further than the overhang leaves room for is refused',
  (() => {
    try {
      require('@civ-clone/ui-assets/tilesets/TilesetDescriptor').validateDescriptor(
        {
          ...withStructures,
          families: {
            ...withStructures.families,
            fortress: {
              sprite: 'imp/fort',
              anchors: { Fortress: { x: 0, y: -40 } },
            },
          },
        }
      );

      return null;
    } catch (error) {
      return (error as Error).message.includes(
        'families.fortress.anchors.Fortress reaches 40 px above the tile'
      );
    }
  })(),
  true
);

// A tileset whose terrain covers the land (rather than leaving most of it showing, as Civ1's does) draws irrigation
//  over its terrain, or the terrain would hide it.
expect(
  'irrigation goes over the terrain when the tileset says so',
  drawn(
    Landscape,
    {
      ...stub,
      families: {
        ...stub.families,
        irrigation: { sprite: 'imp/water', overTerrain: true },
      },
    },
    makeWorld(5, 5, {
      '2,2': { terrain: 'Grassland', improvements: ['Irrigation'] },
    }),
    2,
    2
  ),
  ['ground/land@0,0', 'land/grassland/n-e-s-w@0,0', 'imp/water@0,0']
);

expect(
  'a road and a railroad each look the ways their own family says, when those differ',
  drawn(
    Landscape,
    {
      ...stub,
      families: {
        ...stub.families,
        railroad: { ...stub.families.railroad, neighbours: 'all' },
      },
    },
    makeWorld(5, 5, {
      '2,2': { improvements: ['Road', 'Railroad'] },
      '2,1': { improvements: ['Road'] },
      '3,1': { improvements: ['Road', 'Railroad'] },
    }),
    2,
    2
  ).filter((sprite) => /^ways\//.test(sprite)),
  ['ways/road/n@0,0', 'ways/rail/ne@0,0']
);

expect(
  'roads and railroads join the neighbours each family looks at, no road under a railroad going the same way',
  both(
    Landscape,
    makeWorld(5, 5, {
      '2,2': { improvements: ['Road', 'Railroad'] },
      '2,1': { improvements: ['Road'] },
      '3,2': { improvements: ['Road', 'Railroad'] },
      '3,1': { improvements: ['Road', 'Railroad'] },
    }),
    2,
    2
  ),
  [
    [
      'terrain/land@0,0',
      'terrain/grassland_nesw@0,0',
      'improvements/road_n@0,0',
      'improvements/railroad_ne@0,0',
      'improvements/railroad_e@0,0',
    ],
    [
      'ground/land@0,0',
      'land/grassland/n-e-s-w@0,0',
      'ways/road/n@0,0',
      'ways/rail/e@0,0',
    ],
  ]
);

expect(
  "a road that joins nothing the family looks at is the tileset's dot, here a 3px one",
  both(
    Landscape,
    makeWorld(5, 5, {
      '2,2': { improvements: ['Road'] },
      // Civ1's roads look at the corners too; the stub's only at the edges.
      '3,1': { improvements: ['Road'] },
    }),
    2,
    2
  ),
  [
    [
      'terrain/land@0,0',
      'terrain/grassland_nesw@0,0',
      'improvements/road_ne@0,0',
    ],
    [
      'ground/land@0,0',
      'land/grassland/n-e-s-w@0,0',
      'fillStyle=#123',
      'beginPath()',
      'rect(13,13,6,6)',
      'fill()',
    ],
  ]
);

expect(
  "Civ1's lone road is its 2px brown dot",
  drawn(
    Landscape,
    civ1,
    makeWorld(5, 5, { '2,2': { improvements: ['Road'] } }),
    2,
    2
  ),
  [
    'terrain/land@0,0',
    'terrain/grassland_nesw@0,0',
    'fillStyle=#8c5828',
    'beginPath()',
    'rect(14,14,4,4)',
    'fill()',
  ]
);

expect(
  'on a tile wider than it is tall, the dot is in the middle across and down',
  drawn(
    Landscape,
    civ1,
    makeWorld(5, 5, { '2,2': { improvements: ['Road'] } }),
    2,
    2,
    { width: 32, height: 16 }
  ),
  [
    'terrain/land@0,0',
    'terrain/grassland_nesw@0,0',
    'fillStyle=#8c5828',
    'beginPath()',
    'rect(30,14,4,4)',
    'fill()',
  ]
);

expect(
  "and a lone railroad is Civ1's 2px black dot, or the stub's sprite",
  both(
    Landscape,
    makeWorld(5, 5, { '2,2': { improvements: ['Road', 'Railroad'] } }),
    2,
    2
  ),
  [
    [
      'terrain/land@0,0',
      'terrain/grassland_nesw@0,0',
      'fillStyle=#000',
      'beginPath()',
      'rect(14,14,4,4)',
      'fill()',
    ],
    ['ground/land@0,0', 'land/grassland/n-e-s-w@0,0', 'ways/rail/alone@0,0'],
  ]
);

expect(
  'fog: one sprite per unknown edge for Civ1, one for all of them for the stub',
  both(
    Fog,
    makeWorld(5, 5, {
      '2,1': { terrain: 'Unknown' },
      '1,2': { terrain: 'Unknown' },
      '1,1': { terrain: 'Unknown' },
    }),
    2,
    2
  ),
  [['map/fog_n@0,0', 'map/fog_w@0,0'], ['fog/nw@0,0']]
);
expect(
  'and a tileset with no fog draws none there (Civ2 has none)',
  drawn(
    Fog,
    { ...civ1, families: { ...civ1.families, fog: undefined } },
    makeWorld(5, 5, {
      '2,1': { terrain: 'Unknown' },
      '1,2': { terrain: 'Unknown' },
      '1,1': { terrain: 'Unknown' },
    }),
    2,
    2
  ),
  []
);

// On another grid the directions are that grid's: a hexagonal world's six, in the order its topology gives them. River
//  mouths are only drawn on a coast, and Civ1's coast is cut for square tiles, so they wait for a hexagonal pack's
//  coast (#94/#97).
const hexTopology = createTopology('hex-odd-r', 6, 4),
  hexDirections = hexTopology.directions(),
  // A hexagonal world with `changes` on 2,1 and every tile around it.
  hexWorld = (changes: TileChanges): World =>
    makeWorld(
      6,
      4,
      Object.fromEntries([
        ['2,1', changes],
        ...hexDirections.map((direction) => [
          hexTopology.neighbour(2, 1, direction)!.join(','),
          changes,
        ]),
      ]),
      'hex-odd-r'
    );

expect("a hexagonal grid's directions", hexDirections, [
  'ne',
  'e',
  'se',
  'sw',
  'w',
  'nw',
]);
expect(
  'fog on a hexagonal world is named for its six edges',
  drawn(
    Fog,
    civ1,
    makeWorld(
      6,
      4,
      Object.fromEntries(
        hexDirections.map((direction) => [
          hexTopology.neighbour(2, 1, direction)!.join(','),
          { terrain: 'Unknown' },
        ])
      ),
      'hex-odd-r'
    ),
    2,
    1
  ),
  hexDirections.map((direction) => `map/fog_${direction}@0,0`)
);
expect(
  'and so are its roads',
  drawn(Landscape, civ1, hexWorld({ improvements: ['Road'] }), 2, 1).filter(
    (sprite) => sprite.startsWith('improvements/')
  ),
  hexDirections.map((direction) => `improvements/road_${direction}@0,0`)
);

// What the canvases a draw made had put on them: the sprites drawn on them and the pixels recoloured on them.
const madeDraws = (draw: () => unknown): string[] => {
  madeCanvases.length = 0;

  draw();

  return madeCanvases
    .flat()
    .filter(
      (call) =>
        call.startsWith('putImageData') ||
        /^drawImage\([a-z-]+\/[a-z_-]+,/.test(call)
    );
};

// ---------------------------------------------------------------------------------------------------------------------
// Isometric scenery (#97): the Civ2-shaped fixture, tests/ui/fixtures/iso-tileset.json, on the staggered isometric
//  grid, with synthetic 64 × 32 tiles. Each check names exactly the sprites drawn and where, at 2×.
// ---------------------------------------------------------------------------------------------------------------------

const isoTileset: TilesetDescriptor =
    require('@civ-clone/ui-assets/tilesets/TilesetDescriptor').readDescriptor(
      require('./fixtures/iso-tileset.json')
    ),
  isoTile = { width: 64, height: 32 },
  isoTopology = createTopology('staggered-iso', 6, 8),
  // Where each neighbour of 2,4 (an even row) is, by the name the topology gives it.
  isoAt = (direction: string): string =>
    isoTopology.neighbour(2, 4, direction as any)!.join(','),
  // A staggered isometric world 6 × 8 with `centre` on 2,4 and `around` on the neighbours it names. `makeWorld` works
  //  a coast out over the square grid's neighbours, so it is worked out again here over the topology's.
  isoWorld = (
    centre: TileChanges,
    around: { [direction: string]: TileChanges } = {}
  ): World => {
    const world = makeWorld(
      6,
      8,
      {
        '2,4': centre,
        ...Object.fromEntries(
          Object.entries(around).map(([direction, changes]) => [
            isoAt(direction),
            changes,
          ])
        ),
      },
      'staggered-iso'
    );

    world.tiles().forEach((tile) => {
      (tile as { isCoast: boolean }).isCoast =
        tile.isWater &&
        isoTopology
          .directions()
          .some(
            (direction) => world.getNeighbour(tile, direction as any).isLand
          );
    });

    return world;
  },
  // The quarters put on the canvases a draw made.
  isoMadeDraws = (draw: () => unknown): string[] => {
    madeCanvases.length = 0;

    draw();

    return madeCanvases
      .flat()
      .filter((call) => call.startsWith('drawImage(iso-test/'));
  },
  isoDrawn = (
    Layer: typeof Landscape | typeof Fog,
    world: World,
    tileset: TilesetDescriptor = isoTileset
  ): string[] => drawn(Layer, tileset, world, 2, 4, isoTile);

expect(
  'the isometric fixture is read, and the map can draw all of it, its units and cities too',
  require('@civ-clone/ui-assets/tilesets/TilesetDescriptor').notDrawnYet(
    isoTileset
  ),
  null
);

expect(
  "isometric land: each terrain's own base, named as the tileset names the terrain; one with no overlay has only that",
  [
    isoDrawn(Landscape, isoWorld({ terrain: 'Grassland' })),
    isoDrawn(Landscape, isoWorld({ terrain: 'Arctic' })),
  ],
  [['terrain/grassland/base-0@0,0'], ['terrain/glacier/base-0@0,0']]
);

expect(
  'hills, forest and mountains over the base they are drawn on, joined over the four edges, written ne-se-sw-nw',
  [
    // A corner neighbour (`n`) of the same terrain is not a join: only the edges are.
    isoDrawn(
      Landscape,
      isoWorld(
        { terrain: 'Hills' },
        {
          ne: { terrain: 'Hills' },
          sw: { terrain: 'Hills' },
          n: { terrain: 'Hills' },
        }
      )
    ),
    isoDrawn(
      Landscape,
      isoWorld(
        { terrain: 'Forest' },
        {
          ne: { terrain: 'Forest' },
          se: { terrain: 'Forest' },
          sw: { terrain: 'Forest' },
          nw: { terrain: 'Forest' },
        }
      )
    ),
    isoDrawn(
      Landscape,
      isoWorld({ terrain: 'Mountains' }, { e: { terrain: 'Mountains' } })
    ),
  ],
  [
    ['terrain/grassland/base-0@0,0', 'terrain/hills/ne-sw@0,0'],
    ['terrain/grassland/base-0@0,0', 'terrain/forest/ne-se-sw-nw@0,0'],
    ['terrain/grassland/base-0@0,0', 'terrain/mountains/isolated@0,0'],
  ]
);

expect(
  "a terrain the tileset doesn't put over another's base is drawn over its own",
  isoDrawn(Landscape, isoWorld({ terrain: 'Forest' }), {
    ...isoTileset,
    families: {
      ...isoTileset.families,
      base: { ...isoTileset.families.base, under: { River: 'Grassland' } },
    },
  }),
  ['terrain/forest/base-0@0,0', 'terrain/forest/isolated@0,0']
);

expect(
  "Civ1's River: the grassland base, and the river over it, joined to River and to water over the edges",
  isoDrawn(
    Landscape,
    isoWorld(
      { terrain: 'River' },
      {
        se: { terrain: 'River' },
        nw: { terrain: 'Ocean' },
        // A corner neighbour is not a join, of River or of water.
        s: { terrain: 'River' },
        w: { terrain: 'Ocean' },
      }
    )
  ),
  ['terrain/grassland/base-0@0,0', 'terrain/river/se-nw@0,0']
);

// Civ2's River is a terrain feature on any land (M2a, #1008), where Civ1's is a terrain: Civ2's pack draws it with the
//  terrain family, over the square's own terrain (over its hills, as Civ2 draws it), joined to a river beside it,
//  feature or terrain, and to water, and never as a special. Its mouths are by the edge a river is on, either kind.
{
  const civ2 = validateDescriptor(civ2Json),
    civ2Drawn = (world: World): string[] => isoDrawn(Landscape, world, civ2),
    ocean = Object.fromEntries(
      ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'].map((direction) => [
        direction,
        { terrain: 'Ocean' },
      ])
    );

  expect(
    "Civ2's River feature: on grassland's base, joined over the edges to a River feature, Civ1's River and water, with its shield still a special",
    [
      civ2Drawn(
        isoWorld(
          { terrain: 'Grassland', features: ['River', 'Shield'] },
          {
            se: { terrain: 'Plains', features: ['River'] },
            nw: { terrain: 'Ocean' },
            sw: { terrain: 'River' },
            ne: { terrain: 'Grassland' },
            // A corner neighbour is not a join.
            s: { terrain: 'Plains', features: ['River'] },
          }
        )
      ),
      civ2Drawn(
        isoWorld(
          { terrain: 'Hills', features: ['River'] },
          { ne: { terrain: 'Hills' } }
        )
      ),
      civ2Drawn(isoWorld({ terrain: 'Plains', features: ['River', 'Wheat'] })),
    ],
    [
      [
        'terrain/grassland/base-0@0,0',
        'terrain/river/se-sw-nw@0,0',
        'terrain/grassland/resources@0,0',
      ],
      [
        'terrain/hills/base-0@0,0',
        'terrain/hills/ne@0,0',
        'terrain/river/isolated@0,0',
      ],
      [
        'terrain/plains/base-0@0,0',
        'terrain/river/isolated@0,0',
        'terrain/plains/wheat@0,0',
      ],
    ]
  );

  expect(
    "Civ2's River feature: a river mouth on the ocean by the edge it is on, as for Civ1's River",
    civ2Drawn(
      isoWorld(
        { terrain: 'Ocean' },
        { ...ocean, ne: { terrain: 'Desert', features: ['River'] } }
      )
    ).filter((name) => name.startsWith('terrain/river-mouth/')),
    ['terrain/river-mouth/ne@0,0']
  );

  expect(
    "Civ2's Glacier is its base alone, and its specials are each terrain's own, Oil as Desert's or Glacier's",
    [
      civ2Drawn(isoWorld({ terrain: 'Glacier' })),
      civ2Drawn(isoWorld({ terrain: 'Glacier', features: ['Oil'] })),
      civ2Drawn(isoWorld({ terrain: 'Desert', features: ['Oil'] })),
      civ2Drawn(isoWorld({ terrain: 'Ocean', features: ['Whales'] })),
    ],
    [
      ['terrain/glacier/base-0@0,0'],
      ['terrain/glacier/base-0@0,0', 'terrain/glacier/glacier-oil@0,0'],
      ['terrain/desert/base-0@0,0', 'terrain/desert/desert-oil@0,0'],
      ['terrain/ocean/base-0@0,0', 'terrain/ocean/whales@0,0'],
    ]
  );
}

// The coast's quarters, loaded under the fixture's own prefix so they can be drawn. Coast tiles are cached by tileset
//  and the bits each quarter was picked by, so each set of neighbours below is drawn here and nowhere else.
[
  'n-011',
  'e-100',
  's-000',
  'w-000',
  'n-000',
  'e-000',
  's-001',
  'n-100',
  'w-111',
  'e-011',
  's-100',
].forEach((quarter) =>
  preloadImage(`iso-test/terrain/coast/${quarter}`, 32, 16)
);

const isoCoastWorld = () =>
  isoWorld(
    { terrain: 'Ocean' },
    {
      // The top quarter touches nw, n and ne; the right-hand one ne, e and se.
      n: { terrain: 'Grassland' },
      ne: { terrain: 'Grassland' },
      nw: { terrain: 'Ocean' },
      e: { terrain: 'Ocean' },
      se: { terrain: 'Ocean' },
      s: { terrain: 'Ocean' },
      sw: { terrain: 'Ocean' },
      w: { terrain: 'Ocean' },
    }
  );

expect(
  "a coast tile: the ocean's base, then the tile put together from the four named quarters, each at its place",
  [
    isoMadeDraws(() => isoDrawn(Landscape, isoCoastWorld())),
    isoDrawn(Landscape, isoCoastWorld()),
    // Asked again, the tile comes from the cache.
    isoMadeDraws(() => isoDrawn(Landscape, isoCoastWorld())),
  ],
  [
    [
      // Land to the n and ne: the top quarter is 011, the right one 100, and the two with no land beside them 000.
      'drawImage(iso-test/terrain/coast/n-011,16,0)',
      'drawImage(iso-test/terrain/coast/e-100,32,8)',
      'drawImage(iso-test/terrain/coast/s-000,16,16)',
      'drawImage(iso-test/terrain/coast/w-000,0,8)',
    ],
    ['terrain/ocean/base-0@0,0', 'drawImage(object,0,0,128,64)'],
    [],
  ]
);

// Civ2's own pack (#97): each quarter is named for its neighbours last-clockwise first, as the art is drawn (the top
//  quarter's `n-001` has land along its NW edge), so land at one edge neighbour picks the quarters on that side.
{
  const civ2 =
      require('@civ-clone/ui-assets/tilesets/TilesetDescriptor').validateDescriptor(
        require('@civ-clone/ui-tileset-civ2/civ2.json')
      ) as TilesetDescriptor,
    ocean = Object.fromEntries(
      ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'].map((direction) => [
        direction,
        { terrain: 'Ocean' },
      ])
    ),
    quarters = (land: string): string[] => {
      madeCanvases.length = 0;

      drawn(
        Landscape,
        civ2,
        isoWorld(
          { terrain: 'Ocean' },
          { ...ocean, [land]: { terrain: 'Grassland' } }
        ),
        2,
        4,
        isoTile
      );

      return madeCanvases
        .flat()
        .filter((call) => call.startsWith('drawImage(civ2/terrain/coast/'))
        .map((call) =>
          call.replace(/^drawImage\(civ2\/terrain\/coast\/|,.*$/g, '')
        );
    };

  ['n', 'e', 's', 'w'].forEach((corner) =>
    ['000', '001', '100'].forEach((bits) =>
      preloadImage(`civ2/terrain/coast/${corner}-${bits}`, 32, 16)
    )
  );

  expect(
    "Civ2's coast: land at one edge neighbour picks the two quarters beside it, each named last neighbour first",
    ['nw', 'ne', 'se', 'sw'].map(quarters),
    [
      ['n-001', 'e-000', 's-000', 'w-100'],
      ['n-100', 'e-001', 's-000', 'w-000'],
      ['n-000', 'e-100', 's-001', 'w-000'],
      ['n-000', 'e-000', 's-100', 'w-001'],
    ]
  );
}

const isoMouthWorld = () =>
  isoWorld(
    { terrain: 'Ocean' },
    {
      sw: { terrain: 'River' },
      n: { terrain: 'Ocean' },
      ne: { terrain: 'Ocean' },
      e: { terrain: 'Ocean' },
      se: { terrain: 'Ocean' },
      s: { terrain: 'Ocean' },
      w: { terrain: 'Ocean' },
      nw: { terrain: 'Ocean' },
    }
  );

expect(
  'a river mouth by the edge the River is on; a quarter not loaded is left out, and the tile is not kept without it',
  [
    isoMadeDraws(() => isoDrawn(Landscape, isoMouthWorld())),
    // Not kept without the quarter, so drawn again in full.
    isoMadeDraws(() => isoDrawn(Landscape, isoMouthWorld())),
    // The sprites first, then what else was drawn on the canvas.
    isoDrawn(Landscape, isoMouthWorld()),
  ],
  [
    [
      'drawImage(iso-test/terrain/coast/n-000,16,0)',
      'drawImage(iso-test/terrain/coast/e-000,32,8)',
      'drawImage(iso-test/terrain/coast/s-001,16,16)',
    ],
    [
      'drawImage(iso-test/terrain/coast/n-000,16,0)',
      'drawImage(iso-test/terrain/coast/e-000,32,8)',
      'drawImage(iso-test/terrain/coast/s-001,16,16)',
    ],
    [
      'terrain/ocean/base-0@0,0',
      'terrain/river-mouth/sw@0,0',
      'drawImage(object,0,0,128,64)',
    ],
  ]
);

// An ocean tile with land on `land`'s sides and water on the rest.
const isoShoreWorld = (...land: string[]) =>
  isoWorld(
    { terrain: 'Ocean' },
    Object.fromEntries(
      isoTopology
        .directions()
        .map((direction) => [
          direction,
          { terrain: land.includes(direction) ? 'Grassland' : 'Ocean' },
        ])
    )
  );

expect(
  "each quarter at its own place, by its own neighbours in its own order: the left-hand quarter's are sw, w and nw",
  [
    // Land on the whole left side: w-111, the top quarter's nw (its first) and the bottom one's sw (its last).
    isoMadeDraws(() => isoDrawn(Landscape, isoShoreWorld('sw', 'w', 'nw'))),
    // Land to the e and se: the right-hand quarter's last two, the bottom one's first.
    isoMadeDraws(() => isoDrawn(Landscape, isoShoreWorld('e', 'se'))),
  ],
  [
    [
      'drawImage(iso-test/terrain/coast/n-100,16,0)',
      'drawImage(iso-test/terrain/coast/e-000,32,8)',
      'drawImage(iso-test/terrain/coast/s-001,16,16)',
      'drawImage(iso-test/terrain/coast/w-111,0,8)',
    ],
    [
      'drawImage(iso-test/terrain/coast/n-000,16,0)',
      'drawImage(iso-test/terrain/coast/e-011,32,8)',
      'drawImage(iso-test/terrain/coast/s-100,16,16)',
      'drawImage(iso-test/terrain/coast/w-000,0,8)',
    ],
  ]
);

// A coast tile whose only land the player has not seen: an unseen tile is not land to the map.
const isoUnseenShoreWorld = () => {
  const world = isoWorld(
    { terrain: 'Ocean' },
    Object.fromEntries(
      isoTopology
        .directions()
        .map((direction) => [
          direction,
          { terrain: direction === 'ne' ? 'Unknown' : 'Ocean' },
        ])
    )
  );

  Object.assign(world.get(2, 4), { isCoast: true });
  Object.assign(
    world.get(...(isoAt('ne').split(',').map(Number) as [number, number])),
    {
      isLand: false,
      isWater: false,
    }
  );

  return world;
};

expect(
  'a coast tile whose land is unseen has no coast drawn, only the ocean',
  [
    isoMadeDraws(() => isoDrawn(Landscape, isoUnseenShoreWorld())),
    isoDrawn(Landscape, isoUnseenShoreWorld()),
  ],
  [[], ['terrain/ocean/base-0@0,0']]
);

expect(
  'the open ocean, water on every side, is its base alone',
  isoDrawn(Landscape, isoShoreWorld()),
  ['terrain/ocean/base-0@0,0']
);

expect(
  'roads and railroads join over all eight directions, in the order the topology gives them, or are drawn on their own',
  [
    isoDrawn(
      Landscape,
      isoWorld(
        { improvements: ['Road', 'Railroad'] },
        {
          n: { improvements: ['Road'] },
          e: { improvements: ['Road', 'Railroad'] },
          sw: { improvements: ['Road'] },
        }
      )
    ),
    isoDrawn(Landscape, isoWorld({ improvements: ['Road'] })),
    isoDrawn(Landscape, isoWorld({ improvements: ['Road', 'Railroad'] })),
  ],
  [
    [
      'terrain/grassland/base-0@0,0',
      'improvements/road/n@0,0',
      'improvements/road/sw@0,0',
      'improvements/railroad/e@0,0',
    ],
    ['terrain/grassland/base-0@0,0', 'improvements/road/isolated@0,0'],
    ['terrain/grassland/base-0@0,0', 'improvements/railroad/isolated@0,0'],
  ]
);

expect(
  'irrigation, mines, pollution, specials by the names the tileset gives them, and huts',
  [
    isoDrawn(
      Landscape,
      isoWorld({
        terrain: 'Plains',
        features: ['Horse'],
        improvements: ['Irrigation', 'Mine', 'Pollution'],
        goodyHut: true,
      })
    ),
    isoDrawn(Landscape, isoWorld({ terrain: 'Arctic', features: ['Seal'] })),
  ],
  [
    [
      'terrain/plains/base-0@0,0',
      'improvements/irrigation@0,0',
      'improvements/mine@0,0',
      'improvements/pollution@0,0',
      'terrain/plains/buffalo@0,0',
      'map/hut@0,0',
    ],
    ['terrain/glacier/base-0@0,0', 'terrain/glacier/ivory@0,0'],
  ]
);

expect(
  'no fog edges on the isometric map: the fixture, as Civ2, has no fog',
  isoDrawn(
    Fog,
    isoWorld({}, { ne: { terrain: 'Unknown' }, n: { terrain: 'Unknown' } })
  ),
  []
);

const isoAnchored: TilesetDescriptor = {
  ...isoTileset,
  geometry: { ...isoTileset.geometry, anchor: { x: 2, y: -8 } },
};

expect(
  "the scenery goes where the tileset's geometry anchors a tile-sized sprite, at the map's scale: the coast tile too",
  [
    isoDrawn(
      Landscape,
      isoWorld({ terrain: 'Hills', improvements: ['Road'] }),
      isoAnchored
    ),
    // The coast tile put together above, from the cache, moved as a whole.
    isoDrawn(Landscape, isoCoastWorld(), isoAnchored),
    // And no fog, wherever it is anchored.
    isoDrawn(Fog, isoWorld({}, { ne: { terrain: 'Unknown' } }), isoAnchored),
  ],
  [
    [
      'terrain/grassland/base-0@4,-16',
      'terrain/hills/isolated@4,-16',
      'improvements/road/isolated@4,-16',
    ],
    ['terrain/ocean/base-0@4,-16', 'drawImage(object,4,-16,128,64)'],
    [],
  ]
);

// End of the isometric scenery checks.
// ---------------------------------------------------------------------------------------------------------------------

const stackWorld = () =>
  makeWorld(5, 5, {
    '2,2': {
      units: [
        { _: 'Settlers', busy: 'Fortified', fortified: true },
        { _: 'Settlers' },
      ],
    },
  });

// At 2× on 16px tiles: Civ1's copy behind a stack goes a step up and left, and the letter is centred three quarters of
//  the way down in 16px; the stub's copy goes two steps right and one down, and its letter a quarter across and half
//  way down in 12px.
expect(
  'a stack: the copy behind it where the tileset moves it, the unit, and its busy letter where the tileset puts it',
  both(Units, stackWorld(), 2, 2),
  [
    [
      'drawImage(object,-2,-2,6,2)',
      'drawImage(object,0,0,6,2)',
      'font=bold 16px sans-serif',
      'textAlign=center',
      'fillStyle=black',
      'fillText(string,18,24)',
      'fillStyle=white',
      'fillText(string,16,22)',
    ],
    [
      'drawImage(object,4,2,6,2)',
      'drawImage(object,0,0,6,2)',
      'font=bold 12px sans-serif',
      'textAlign=center',
      'fillStyle=black',
      'fillText(string,10,16)',
      'fillStyle=white',
      'fillText(string,8,14)',
    ],
  ]
);

// A player of its own, green and yellow, so these are drawn afresh rather than found in the cache the stack above
//  filled.
const fortifiedSettlers = {
  _: 'Settlers',
  player: {
    ...player,
    civilization: {
      attributes: [{ name: 'colors', value: ['#00ff00', '#ffff00'] }],
    },
  },
  improvements: [{ _: 'Fortified' }],
} as any;

expect(
  "a unit is the tileset's sprite, its keys swapped for the player's colours the tileset names, under its overlay",
  [civ1, stub].map((tileset) =>
    madeDraws(() => renderUnit(fortifiedSettlers, tileset))
  ),
  [
    [
      'drawImage(units/settlers,0,0,3,1)',
      // Civ1's keys take the player's colours in order.
      'putImageData(#00ff00,#ffff00,#123456)',
      'drawImage(map/fortify,0,0)',
    ],
    [
      'drawImage(troops/colonists,0,0,3,1)',
      // Both of the stub's take the second.
      'putImageData(#ffff00,#ffff00,#123456)',
      'drawImage(troops/dug-in,0,0)',
    ],
  ]
);

expect(
  'and the copy behind a stack reaches past the tile on the sides the tileset moves it to',
  [civ1, stub].map((tileset) => {
    class Reaching extends Units {
      tileset(): TilesetDescriptor {
        return tileset;
      }

      reachNow() {
        return this.reach();
      }
    }

    return new Reaching(
      stackWorld(),
      2,
      { width: 16, height: 16 },
      recordingCanvas(200, 200).canvas
    ).reachNow();
  }),
  [
    { top: 2, right: 0, bottom: 0, left: 2 },
    { top: 0, right: 4, bottom: 2, left: 0 },
  ]
);

// A player of their own each, so nothing is found in a cache an earlier check filled.
const playerWith = (colours: string[]) => ({
  ...player,
  civilization: { attributes: [{ name: 'colors', value: colours }] },
});

// A city state's unit (#2299) is told by black: an edge just inside the outline of its sprite, whatever shape that is,
//  or a base under a sprite (Civ2's) with the ground showing round it. Whether it's drawn with each: the edge is cut
//  from the sprite's shape, on a canvas the shape's drawn on ten times (once, and once each way). And whether the edge
//  is drawn over what fortifies it.
const cityStateMarks = (
  tileset: TilesetDescriptor,
  cityState: boolean,
  type = 'Settlers',
  fortified = false
): [boolean, boolean, boolean] => {
  madeCanvases.length = 0;

  renderUnit(
    {
      _: type,
      player: {
        ...player,
        civilization: {
          _: 'Venetian',
          attributes: [
            { name: 'colors', value: ['#fa1234', '#12fa34'] },
            ...(cityState ? [{ name: 'cityState', value: true }] : []),
          ],
        },
      },
      improvements: fortified ? [{ _: 'Fortified' }] : [],
    } as any,
    tileset
  );

  const draws = madeCanvases.map((calls) =>
    calls.filter((call) => call.startsWith('drawImage('))
  );

  return [
    madeCanvases.flat().some((call) => call.startsWith('ellipse(')),
    draws.some(({ length }) => length === 10),
    draws.some(
      (calls) =>
        calls.at(-2)?.startsWith('drawImage(map/fortify') === true &&
        calls.at(-1) === 'drawImage(object,0,0)'
    ),
  ];
};

expect(
  "a city state's unit has a black edge, over what fortifies it, and whether or not it has a picture, on square and hexagonal pixel art, and another civilization's has none",
  [
    cityStateMarks(civ1, true),
    cityStateMarks(civ1, true, 'Settlers', true),
    cityStateMarks(civ1, true, 'NoSuchUnit'),
    cityStateMarks(hexPixelArtJson as unknown as TilesetDescriptor, true),
    cityStateMarks(civ1, false),
  ],
  [
    [false, true, false],
    [false, true, true],
    [false, true, false],
    [false, true, false],
    [false, false, false],
  ]
);

expect(
  'a civilization with fewer colours than the keys take, or a key taking a colour past its last, gets its first',
  [
    madeDraws(() =>
      renderUnit(
        {
          _: 'Settlers',
          player: playerWith(['#00ffff']),
          improvements: [],
        } as any,
        civ1
      )
    ),
    madeDraws(() =>
      renderUnit(
        {
          _: 'Settlers',
          player: playerWith(['#ff00ff', '#888888']),
          improvements: [],
        } as any,
        {
          ...stub,
          id: 'past-the-end',
          units: {
            ...stub.units,
            colouring: {
              mode: 'replaceColours',
              keys: ['#60E064', '#2C7800'],
              colours: [5, 1],
            },
          },
        }
      )
    ),
  ].map((draws) => draws.filter((call) => call.startsWith('putImageData'))),
  [
    ['putImageData(#00ffff,#00ffff,#123456)'],
    ['putImageData(#ff00ff,#888888,#123456)'],
  ]
);

// The city in the action buttons is drawn as the map draws it: on the civilization's first colour, a pixel in, with
//  its black swapped for the second.
expect(
  "the action buttons' city: the civilization's first colour inset as the tileset says, and its keys swapped",
  (() => {
    const { calls, canvas } = recordingCanvas(16, 16);

    Object.assign(canvas, { clientWidth: 16 });
    (globalThis as any).devicePixelRatio = 1;

    const made = madeDraws(() =>
      drawUnitActionIcon(canvas, [
        { type: 'city', text: null, colours: ['#00ff00', '#ff00ff'] },
      ])
    );

    return [
      calls.filter((call) => /^(fillStyle|fillRect|drawImage)/.test(call)),
      made.filter((call) => call.startsWith('putImageData')),
    ];
  })(),
  [
    ['fillStyle=#00ff00', 'fillRect(1,1,14,14)', 'drawImage(object,1,1)'],
    ['putImageData(#ff00ff,#123456)'],
  ]
);

const cityWorld = (disorder = false) =>
  makeWorld(5, 5, {
    '2,2': { city: { size: 3, disorder }, units: [{ _: 'Settlers' }] },
  });

madeCanvases.length = 0;

// Civ1's city is on black when it has units, in a box of the player's first colour a pixel in, with its black swapped
//  for the player's second colour; the stub's is on grey, three pixels in, with its key swapped for the first.
expect(
  "a city with units in it: the tileset's occupied colour, the player's box inset as it says, and its sprite",
  both(Cities, cityWorld(), 2, 2),
  [
    [
      'map/city@2,2',
      'fillStyle=#000',
      'fillRect(0,0,32,32)',
      'fillStyle=#ff0000',
      'fillRect(2,2,28,28)',
      'drawImage(object,2,2,4,2)',
    ],
    [
      'towns/city@6,6',
      'fillStyle=#444444',
      'fillRect(0,0,32,32)',
      'fillStyle=#ff0000',
      'fillRect(6,6,20,20)',
      'drawImage(object,6,6,4,2)',
    ],
  ]
);
expect(
  "with the city's colour keys swapped for the player's colours the tileset names",
  madeCanvases.flat().filter((call) => call.startsWith('putImageData')),
  ['putImageData(#0000ff,#123456)', 'putImageData(#ff0000,#123456)']
);

// A walled city (#688): Civ1 draws the fortified unit's frame over it, a pixel in, last, as v474.05 does; the stub has no
//  walls to draw. A city that isn't walled, or whose rules don't say, has none.
const walledWorld = (walled?: boolean): World => {
    const world = makeWorld(5, 5, { '2,2': { city: { size: 3 } } });

    if (walled !== undefined) {
      Object.assign(world.get(2, 2).city!, { walled });
    }

    return world;
  },
  spritesOf = (calls: string[]): string[] =>
    calls.filter((call) => call.includes('@'));

expect(
  "a walled city: Civ1's fortified frame over it, a pixel in; a pack without walls draws none",
  both(Cities, walledWorld(true), 2, 2).map(spritesOf),
  [['map/city@2,2', 'map/fortify@2,2'], ['towns/city@6,6']]
);
expect(
  'the walls are cut off at the tile, so walls drawn past it leave nothing behind when they go',
  drawn(Cities, civ1, walledWorld(true), 2, 2).filter((call) =>
    /^(save|beginPath|rect|clip|restore)\b/.test(call)
  ),
  ['save()', 'beginPath()', 'rect(0,0,32,32)', 'clip()', 'restore()']
);
// The pixel art's, which ships with civ.one: its own fortified frame, a pixel in on the square grid as Civ1's is, so a
//  garrisoned city's occupied box still shows on its top and left; at the hexagon's corner on the hexagonal grid.
expect(
  "the pixel art's walls: its fortified frame, a pixel in on the square grid, at the corner on the hexagonal grid",
  [pixelArtJson, hexPixelArtJson].map(
    (json) => validateDescriptor(json).cities.walls
  ),
  [{ sprite: 'map/fortify', at: { x: 1, y: 1 } }, { sprite: 'map/fortify' }]
);
expect(
  "a city that isn't walled, or whose rules don't say, has no walls",
  [walledWorld(false), walledWorld()].map((world) =>
    spritesOf(drawn(Cities, civ1, world, 2, 2))
  ),
  [['map/city@2,2'], ['map/city@2,2']]
);

// Civ1's size is centred three quarters of the way down and its name hangs 1.6 tiles down, in 16px; the stub's are a
//  quarter across, half way and a tile and a quarter down, in 12px.
expect(
  "a city's labels go where the tileset puts them, in its font size",
  both(CityNames, cityWorld(), 2, 2),
  [
    [
      'font=bold 16px sans-serif',
      'textAlign=center',
      'fillStyle=black',
      'fillText(string,18,24)',
      'fillText(string,18,51.2)',
      'fillStyle=white',
      'fillText(string,16,22)',
      'fillText(string,16,49.2)',
    ],
    [
      'font=bold 12px sans-serif',
      'textAlign=center',
      'fillStyle=black',
      'fillText(string,10,16)',
      'fillText(string,10,40)',
      'fillStyle=white',
      'fillText(string,8,14)',
      'fillText(string,8,38)',
    ],
  ]
);
expect(
  "and a city in disorder's unhappy citizen goes where the tileset puts it, in place of the size",
  both(CityNames, cityWorld(true), 2, 2).map((calls) =>
    calls.filter((call) => call.startsWith('drawImage'))
  ),
  [
    ['drawImage(city/people_unhappy_m,10,2,6,6)'],
    ['drawImage(city/people_unhappy_m,4,6,6,6)'],
  ]
);

// Units and cities on the isometric grid (#97, R7): a Civ2-shaped descriptor's units and cities, with Civ1's terrain,
//  which this block doesn't draw. Synthetic sprites only: a unit 64 × 48 drawn 16 px above its 64 × 32 tile, a
//  shield and a back-shield over it at the unit's own anchor, and cities by style, size and walls with a flag at each
//  sprite's own anchor, in the player's colours.
{
  const isoTileset: TilesetDescriptor = {
      ...JSON.parse(JSON.stringify(isoJson)),
      id: 'iso-units',
      storage: { prefix: './assets/iso-units/', ext: '.png' },
      families: JSON.parse(JSON.stringify(civ1.families)),
      ui: civ1.ui,
    },
    // Two pixels of colour key and one left alone, for the overlays; the unit and cities are left as they are.
    isoSprites: [string, number, number, string[]][] = [
      ['units/settlers', 64, 48, []],
      ['units/shield', 3, 1, ['#ff0000', '#ff0000', '#123456']],
      ['units/shield-back', 3, 1, ['#ff0000', '#123456', '#123456']],
      ['city/ancient/0', 64, 48, []],
      ['city/medieval/walled-1', 64, 48, []],
      ['units/legion', 64, 48, []],
      ['city/ancient/2', 64, 48, []],
      ['city/flag', 3, 1, ['#ff0000', '#800000', '#123456']],
    ],
    isoPlayer = (colours: string[], civilization = 'Babylonian') => ({
      ...player,
      civilization: {
        _: civilization,
        attributes: [{ name: 'colors', value: colours }],
      },
    }),
    // What the canvases a draw made had put on them, of this pack's sprites: each sprite drawn, and each recolouring.
    isoDraws = (draw: () => unknown): string[] => {
      madeCanvases.length = 0;

      draw();

      return madeCanvases
        .flat()
        .filter(
          (call) =>
            call.startsWith('putImageData') ||
            /^drawImage\((iso-units\/|object)/.test(call)
        );
    };

  isoSprites.forEach(([path, width, height, colours]) => {
    preloadImage(`iso-units/${path}`, width, height);
    pixels[`iso-units/${path}`] = colours;
  });

  const isoAnchors = {
    'units/settlers': { shield: { x: 5, y: 3 } },
    'city/ancient/0': { flag: { x: 40, y: 6 }, size: { x: 2, y: 20 } },
    'city/medieval/walled-1': { flag: { x: 7, y: 2 }, size: { x: 1, y: 4 } },
  };

  setSpriteAnchors('iso-units', isoAnchors);

  expect(
    'a Civ2-shaped pack with Civ1’s terrain is one the map can draw: its shields, styles cities and tall sprites',
    (() => {
      try {
        validateDescriptor(isoTileset);

        return null;
      } catch (error) {
        return (error as Error).message;
      }
    })(),
    null
  );

  expect(
    "a unit with an overlay: the sprite as it is, and the shield over it at the unit's own anchor, its key swapped for the player's first colour",
    isoDraws(() =>
      renderUnit(
        {
          _: 'Settlers',
          player: isoPlayer(['#00ff00', '#ffff00']),
          improvements: [],
        } as any,
        isoTileset
      )
    ),
    [
      'drawImage(iso-units/units/settlers,0,0)',
      'drawImage(object,5,3)',
      'drawImage(iso-units/units/shield,0,0,3,1)',
      'putImageData(#00ff00,#00ff00,#123456)',
    ]
  );

  expect(
    "a city state's unit stands on a black base under its sprite, which shows the ground round it, and has no edge",
    cityStateMarks(isoTileset, true),
    [true, false, false]
  );

  expect(
    'and one of a stack: the back-shield behind the shield, where the colouring moves it from the anchor',
    isoDraws(() =>
      renderUnit(
        {
          _: 'Settlers',
          player: isoPlayer(['#0000ff', '#ffff00']),
          improvements: [],
        } as any,
        isoTileset,
        true
      )
    ),
    [
      'drawImage(iso-units/units/settlers,0,0)',
      'drawImage(object,1,-1)',
      'drawImage(object,5,3)',
      'drawImage(iso-units/units/shield-back,0,0,3,1)',
      'putImageData(#0000ff,#123456,#123456)',
      'drawImage(iso-units/units/shield,0,0,3,1)',
      'putImageData(#0000ff,#0000ff,#123456)',
    ]
  );

  expect(
    'a unit whose sprite has no anchor for its shield is drawn without one, rather than at its corner',
    isoDraws(() =>
      renderUnit(
        {
          _: 'Warriors',
          player: isoPlayer(['#00ffff']),
          improvements: [],
        } as any,
        isoTileset
      )
    ).filter((call) => call.includes('shield')),
    []
  );

  const isoWorld = (changes: { [at: string]: TileChanges }) =>
      makeWorld(4, 4, changes, 'staggered-iso'),
    isoDrawn = (
      Layer: typeof Units | typeof Cities | typeof CityNames,
      world: World
    ) => drawn(Layer, isoTileset, world, 1, 1, { width: 64, height: 32 });

  expect(
    'on the map, a stack is its top unit 16 px above the tile at 2×, with no copy behind it, and its letter on the tile',
    isoDrawn(
      Units,
      isoWorld({
        '1,1': {
          units: [{ _: 'Settlers', busy: 'Fortified' }, { _: 'Settlers' }],
        },
      })
    ),
    [
      'drawImage(object,0,-32,128,96)',
      'font=bold 16px sans-serif',
      'textAlign=center',
      'fillStyle=black',
      'fillText(string,66,48)',
      'fillStyle=white',
      'fillText(string,64,46)',
    ]
  );

  // A city of your own, which the page is told the walls of, and a rival's, which it isn't.
  const cityAt = (
    city: { size: number; disorder?: boolean },
    owner: ReturnType<typeof isoPlayer>,
    walled: boolean | undefined
  ): World => {
    const world = isoWorld({ '1,1': { city } }),
      tile = world.get(1, 1);

    // Walled as the rules send it (#688); left out, as under rules that don't say.
    Object.assign(tile.city!, {
      player: owner,
      ...(walled === undefined ? {} : { walled }),
    });

    return world;
  };

  madeCanvases.length = 0;

  expect(
    "a styles city: the sprite for its civilization's style, its size's bucket and its walls, 16 px up, with no box, and its flag at the sprite's own anchor",
    [
      isoDrawn(
        Cities,
        cityAt({ size: 5 }, isoPlayer(['#00ff00', '#008000'], 'English'), true)
      ),
      isoDrawn(
        Cities,
        cityAt({ size: 3 }, isoPlayer(['#ffff00', '#808000']), undefined)
      ),
    ],
    [
      [
        'city/medieval/walled-1@0,-32',
        'city/flag@14,-28',
        'drawImage(iso-units/city/medieval/walled-1,0,-32,128,96)',
        'drawImage(object,14,-28,6,2)',
      ],
      [
        'city/ancient/0@0,-32',
        'city/flag@80,-20',
        'drawImage(iso-units/city/ancient/0,0,-32,128,96)',
        'drawImage(object,80,-20,6,2)',
      ],
    ]
  );
  expect(
    "with the flag's keys swapped for the player's colours",
    madeCanvases.flat().filter((call) => call.startsWith('putImageData')),
    [
      'putImageData(#00ff00,#008000,#123456)',
      'putImageData(#ffff00,#808000,#123456)',
    ]
  );

  // A styles pack whose sprites show no walls draws its walls over a walled city (#688), as the hexagonal pixel art
  //  does: over the city's sprite, from the tile's corner where it says, and under the flag, which stays in front.
  const overlaidWalls: TilesetDescriptor = {
    ...isoTileset,
    cities: {
      ...isoTileset.cities,
      sprite: 'city/{style}/{size}',
      styles: {
        ...isoTileset.cities.styles!,
        walls: { plain: '', walled: '' },
      },
      walls: { sprite: 'units/shield', at: { x: 1, y: 2 } },
    },
  };

  expect(
    'a styles pack with walls of its own to draw over a city: valid, refused with {walls} in its sprite, and refused with walls placed past the tile',
    (
      [
        [overlaidWalls, { x: 0, y: 0 }],
        [isoTileset, { x: 0, y: 0 }],
        [overlaidWalls, { x: 64, y: 0 }],
      ] as const
    ).map(([tileset, at]) => {
      try {
        validateDescriptor({
          ...tileset,
          cities: {
            ...tileset.cities,
            walls: { sprite: 'units/shield', at },
          },
        });

        return null;
      } catch (error) {
        return (error as Error).message;
      }
    }),
    [
      null,
      'Tileset "iso-units": cities.walls is for city sprites that show no walls: cities.sprite has {walls}, which shows them.',
      'Tileset "iso-units": cities.walls.at must have a whole x and y in px, within the tile.',
    ]
  );
  expect(
    "a styles city's walls: over its sprite, from the tile's corner, and under its flag",
    drawn(
      Cities,
      overlaidWalls,
      cityAt({ size: 3 }, isoPlayer(['#ffff00', '#808000']), true),
      1,
      1,
      { width: 64, height: 32 }
    ).filter((call) => call.includes('@')),
    ['city/ancient/0@0,-32', 'units/shield@2,4', 'city/flag@80,-20']
  );

  // A styles city with units in it: none of them over it, and a box in its player's colours, the first edged with the
  //  second, on the tile's left halfway down (19 of 128 px across, 12 px square at 2×); edged in black for a player with
  //  one colour.
  const occupiedAt = (colours: string[]): World => {
    const world = cityAt({ size: 3 }, isoPlayer(colours), undefined);

    world
      .get(1, 1)
      .units.push(
        ...isoWorld({ '1,1': { units: [{ _: 'Settlers' }] } }).get(1, 1).units
      );

    return world;
  };

  expect(
    "a styles city with units in it shows a box in its player's colours rather than a unit over it",
    [
      isoDrawn(Cities, occupiedAt(['#ffff00', '#808000'])).slice(-4),
      isoDrawn(Cities, occupiedAt(['#ffff00'])).slice(-4),
      isoDrawn(Units, occupiedAt(['#ffff00', '#808000'])),
    ],
    [
      [
        'fillStyle=#808000',
        'fillRect(19,26,12,12)',
        'fillStyle=#ffff00',
        'fillRect(21,28,8,8)',
      ],
      [
        'fillStyle=#000',
        'fillRect(19,26,12,12)',
        'fillStyle=#ffff00',
        'fillRect(21,28,8,8)',
      ],
      [],
    ]
  );

  expect(
    "a styles city's size is written from its sprite's own anchor for it, and its name centred below the tile",
    isoDrawn(
      CityNames,
      cityAt({ size: 5 }, isoPlayer(['#00ff00'], 'English'), true)
    ),
    [
      'font=bold 16px sans-serif',
      'textAlign=center',
      'fillStyle=black',
      'fillText(string,66,102.4)',
      'fillStyle=white',
      'fillText(string,64,100.4)',
      'textAlign=left',
      'fillStyle=black',
      'fillText(string,4,-8)',
      'fillStyle=white',
      'fillText(string,2,-10)',
    ]
  );

  expect(
    "the interface's art over the map comes from the interface's tileset, not the map's: a city's unhappy citizen and the yields",
    (() => {
      const before = askedFor().length,
        { canvas } = recordingCanvas(200, 200),
        world = isoWorld({});

      isoDrawn(
        CityNames,
        cityAt({ size: 5, disorder: true }, isoPlayer(['#00ff00']), undefined)
      );

      class IsoYields extends Yields {
        override tileset(): TilesetDescriptor {
          return isoTileset;
        }

        draw(tile: Tile): void {
          this.drawTile(tile, 0, 0);
        }
      }

      new IsoYields(world, 2, { width: 64, height: 32 }, canvas).draw({
        ...world.get(1, 1),
        yields: [{ _: 'Food', value: 1 }],
      } as unknown as Tile);

      return [...new Set(askedFor().slice(before))];
    })(),
    ['./assets/city/people_unhappy_m.png', './assets/city/food.png']
  );

  // A game's plugin's yield (#1820): drawn with the icon it registers; one with no picture at all drawn as its initial,
  //  not left blank.
  {
    const scope = new GameScope(),
      before = askedFor().length,
      { calls, canvas } = recordingCanvas(200, 200),
      world = isoWorld({});

    scope.register(yieldKinds, 'FixtureFaith', {
      icon: 'city/bulb',
      order: 65,
      row: true,
    });

    class IsoYields extends Yields {
      override tileset(): TilesetDescriptor {
        return isoTileset;
      }

      draw(tile: Tile): void {
        this.drawTile(tile, 0, 0);
      }
    }

    const { error } = console;

    console.error = () => {};

    try {
      new IsoYields(world, 2, { width: 64, height: 32 }, canvas).draw({
        ...world.get(1, 1),
        yields: [
          { _: 'FixtureFaith', value: 1 },
          { _: 'FixtureZeal', value: 1 },
        ],
      } as unknown as Tile);
    } finally {
      console.error = error;
    }

    expect(
      "a plugin's yield is drawn with the icon it registers",
      askedFor().slice(before).includes('./assets/city/bulb.png'),
      true
    );
    expect(
      'a yield with no picture is drawn as its initial',
      calls.some((call) => call.startsWith('fillText(string,')),
      true
    );

    scope.dispose();
  }

  // A pack with no yield icons of its own on a grid whose tiles have a shape (#1122): the interface's icons go inside the
  //  largest near-square box in the tile's shape, not at the box's fractions, which put them on the neighbours.
  {
    const rounded = (area: object) =>
      Object.fromEntries(
        Object.entries(area).map(([key, value]) => [
          key,
          Math.round((value as number) * 1000) / 1000,
        ])
      );

    const hexPixelArt = validateDescriptor(hexPixelArtJson);

    expect(
      "the box for the interface's icons in a pointy-topped hexagon, 32 × 36, and in the isometric grid's diamond, 64 × 32",
      [
        rounded(
          innerArea(
            projectionFor(hexPixelArt, hexWorld({}), { width: 32, height: 36 })
              .outline!(),
            { width: 32, height: 36 }
          )
        ),
        rounded(
          innerArea(
            projectionFor(isoTileset, isoWorld({}), {
              width: 64,
              height: 32,
            }).outline!(),
            { width: 64, height: 32 }
          )
        ),
      ],
      [
        { x: 0.15, y: 0.175, width: 0.7, height: 0.65 },
        { x: 0.325, y: 0.175, width: 0.35, height: 0.65 },
      ]
    );

    ['food', 'production', 'trade'].forEach((name) =>
      preloadImage(`city/${name}`, 14, 14)
    );

    const { calls, canvas } = recordingCanvas(200, 200),
      world = hexWorld({});

    class HexYields extends Yields {
      override tileset(): TilesetDescriptor {
        return hexPixelArt;
      }

      draw(tile: Tile): void {
        this.drawTile(tile, 0, 0);
      }
    }

    new HexYields(world, 1, { width: 32, height: 36 }, canvas).draw({
      ...world.get(2, 1),
      yields: [
        { _: 'Food', value: 2 },
        { _: 'Production', value: 1 },
        { _: 'Trade', value: 1 },
      ],
    } as unknown as Tile);

    expect(
      "a hexagonal map with no yield icons of its own: the interface's, two by two inside the hexagon",
      calls.filter((call) => call.startsWith('drawImage(')),
      [
        'drawImage(city/food,5,6,14,14)',
        'drawImage(city/food,13,6,14,14)',
        'drawImage(city/production,5,16,14,14)',
        'drawImage(city/trade,13,16,14,14)',
      ]
    );

    // While the interface's yield icons are drawn in code (#1463, on the 3D map), the 2D map's are too, as the classic
    //  city screen draws its squares on one (#1704): each fitted to the place its sprite would take, and smoothed, as
    //  it's kept far larger; one with no drawing is its sprite still, sharp.
    {
      preloadImage('drawn/food', 64, 64);
      preloadImage('drawn/trade', 64, 64);
      useDrawnSprites(
        new Map([
          ['city/food', './assets/drawn/food.png'],
          ['city/trade', './assets/drawn/trade.png'],
        ])
      );

      const { calls, canvas } = recordingCanvas(200, 200),
        world = hexWorld({});

      class HexYields extends Yields {
        override tileset(): TilesetDescriptor {
          return hexPixelArt;
        }

        draw(tile: Tile): void {
          this.drawTile(tile, 0, 0);
        }
      }

      new HexYields(world, 2, { width: 64, height: 72 }, canvas).draw({
        ...world.get(2, 1),
        yields: [
          { _: 'Food', value: 1 },
          { _: 'Production', value: 1 },
          { _: 'Trade', value: 1 },
        ],
      } as unknown as Tile);

      useDrawnSprites(null);

      expect(
        'while yield icons are drawn in code, the 2D map draws them too: each as large as its sprite and smoothed, and a sprite with no drawing as it was',
        calls.filter(
          (call) =>
            call.startsWith('drawImage(') ||
            call.startsWith('imageSmoothingEnabled=')
        ),
        [
          'imageSmoothingEnabled=true',
          'drawImage(drawn/food,36,44,28,28)',
          'imageSmoothingEnabled=false',
          'drawImage(city/production,64,44,28,28)',
          'imageSmoothingEnabled=true',
          'drawImage(drawn/trade,36,72,28,28)',
        ]
      );
    }
  }

  // Civ2's own yield icons (#999): the map takes them from its pack when the player has imported ICONS.GIF, and the
  //  interface's (Civ1's) otherwise, icon by icon, laid out in the middle of the diamond rather than from the box's
  //  corner, which is the neighbours'. Synthetic sprites: Civ1's 8 × 8, Civ2's small ones 10 × 10.
  {
    const civ2 = validateDescriptor(civ2Json),
      squareYields = [
        { _: 'Food', value: 2 },
        { _: 'Production', value: 1 },
        { _: 'Trade', value: 1 },
      ],
      yieldsDrawn = (yields: unknown[], scale = 1): string[] => {
        const { calls, canvas } = recordingCanvas(200, 200),
          world = isoWorld({});

        class Civ2Yields extends Yields {
          override tileset(): TilesetDescriptor {
            return civ2;
          }

          draw(tile: Tile): void {
            this.drawTile(tile, 0, 0);
          }
        }

        new Civ2Yields(world, scale, { width: 64, height: 32 }, canvas).draw({
          ...world.get(1, 1),
          yields,
        } as unknown as Tile);

        return calls.filter((call) => call.startsWith('drawImage('));
      };

    ['food', 'production', 'trade'].forEach((name) =>
      preloadImage(`city/${name}`, 8, 8)
    );

    expect(
      "Civ2's map without ICONS.GIF: the interface's icons, two by two in the middle of the diamond",
      yieldsDrawn(squareYields),
      [
        'drawImage(city/food,24,8,8,8)',
        'drawImage(city/food,32,8,8,8)',
        'drawImage(city/production,24,16,8,8)',
        'drawImage(city/trade,32,16,8,8)',
      ]
    );

    ['food', 'shield'].forEach((name) =>
      preloadImage(`civ2/icons/small/${name}`, 10, 10)
    );

    expect(
      "Civ2's map with some of its icons imported: its own where it has them, the interface's for the rest, spaced for the larger and centred in its place",
      yieldsDrawn(squareYields),
      [
        'drawImage(civ2/icons/small/food,22,6,10,10)',
        'drawImage(civ2/icons/small/food,32,6,10,10)',
        'drawImage(civ2/icons/small/shield,22,16,10,10)',
        'drawImage(city/trade,33,17,8,8)',
      ]
    );

    preloadImage('civ2/icons/small/trade', 10, 10);

    expect(
      "Civ2's map with ICONS.GIF: its own food, shield and trade, centred, and at 2× twice as far in and twice the size",
      [yieldsDrawn(squareYields), yieldsDrawn(squareYields, 2)],
      [
        [
          'drawImage(civ2/icons/small/food,22,6,10,10)',
          'drawImage(civ2/icons/small/food,32,6,10,10)',
          'drawImage(civ2/icons/small/shield,22,16,10,10)',
          'drawImage(civ2/icons/small/trade,32,16,10,10)',
        ],
        [
          'drawImage(civ2/icons/small/food,44,12,20,20)',
          'drawImage(civ2/icons/small/food,64,12,20,20)',
          'drawImage(civ2/icons/small/shield,44,32,20,20)',
          'drawImage(civ2/icons/small/trade,64,32,20,20)',
        ],
      ]
    );

    const faith = [{ _: 'Faith', value: 1 }];

    expect(
      "Civ2's map: a game's plugin's yield has no icon of its own until the plugin's, by the yield's name",
      [
        yieldsDrawn(faith),
        (preloadImage('civ2/icons/small/faith', 10, 10), yieldsDrawn(faith)),
      ],
      [[], ['drawImage(civ2/icons/small/faith,27,11,10,10)']]
    );

    // While yield icons are drawn in code (#1463), a drawing comes before the pack's own, so one screen doesn't show
    //  both kinds: as large as the pack's own, whose place it takes.
    preloadImage('drawn/food', 64, 64);
    useDrawnSprites(new Map([['city/food', './assets/drawn/food.png']]));

    const mixed = yieldsDrawn(squareYields);

    useDrawnSprites(null);

    expect(
      "Civ2's map with ICONS.GIF while food's icon is drawn in code: the drawing for food, as large as the pack's own in its place, and the pack's own for the rest",
      mixed,
      [
        'drawImage(drawn/food,22,6,10,10)',
        'drawImage(drawn/food,32,6,10,10)',
        'drawImage(civ2/icons/small/shield,22,16,10,10)',
        'drawImage(civ2/icons/small/trade,32,16,10,10)',
      ]
    );
    expect(
      "Civ2's map: one icon alone is in the diamond's middle, and twelve, six across, close up to stay within its middle half",
      [
        yieldsDrawn([{ _: 'Food', value: 1 }]),
        yieldsDrawn([
          { _: 'Food', value: 4 },
          { _: 'Production', value: 4 },
          { _: 'Trade', value: 4 },
        ]).map((call) => call.replace(/^drawImage\([^,]*,|,10,10\)$/g, '')),
      ],
      [
        ['drawImage(civ2/icons/small/food,27,11,10,10)'],
        [
          '16,6',
          '20,6',
          '25,6',
          '29,6',
          '34,6',
          '38,6',
          '16,16',
          '20,16',
          '25,16',
          '29,16',
          '34,16',
          '38,16',
        ],
      ]
    );
  }

  expect(
    "a square the city can't work is filled as the tile's diamond, not its box",
    (() => {
      const { calls, canvas } = recordingCanvas(200, 200),
        world = isoWorld({});

      class IsoUnworkable extends Unworkable {
        override tileset(): TilesetDescriptor {
          return isoTileset;
        }

        draw(tile: Tile): void {
          this.drawTile(tile, 0, 0);
        }
      }

      const layer = new IsoUnworkable(
        world,
        2,
        { width: 64, height: 32 },
        canvas
      );

      layer.setCity({ id: 'City-mine' } as any);
      layer.draw({
        ...world.get(1, 1),
        workedBy: { id: 'City-theirs' },
      } as unknown as Tile);

      return calls;
    })(),
    [
      'fillStyle=rgba(200, 64, 64, 0.5)',
      'beginPath()',
      'moveTo(64,0)',
      'lineTo(128,32)',
      'lineTo(64,64)',
      'lineTo(0,32)',
      'closePath()',
      'fill()',
    ]
  );

  expect(
    "the active unit is drawn 16 px above its tile, and ringed by the tile's own diamond round its box, not its sprite's",
    (() => {
      const { canvas } = recordingCanvas(400, 400),
        world = isoWorld({ '1,2': { units: [{ _: 'Settlers' }] } });

      class IsoActiveUnit extends ActiveUnit {
        override tileset(): TilesetDescriptor {
          return isoTileset;
        }
      }

      const layer = new IsoActiveUnit(
        world,
        2,
        { width: 64, height: 32 },
        canvas
      );

      // One copy of the tile, on a world that stops at the poles.
      layer.setWrapVertical(false);
      // The world's units don't say their tile: it's given as the tile the unit is moving to.
      layer.setActiveUnit(world.get(1, 2).units[0]!, { x: 1, y: 2 });
      layer.render();

      return [layer.squares(), layer.outline()];
    })(),
    // Tile 1,2's box is at 128,64 at 2×, odd rows half a tile across and each row half a tile down.
    [
      [{ x: 128, y: 64, width: 128, height: 64 }],
      [
        [0.5, 0],
        [1, 0.5],
        [0.5, 1],
        [0, 0.5],
      ],
    ]
  );

  expect(
    'on the isometric grid the ring is drawn on the map under the unit (#97), as wide as the scale makes it, and taken away with null',
    (() => {
      const { canvas, calls } = recordingCanvas(400, 400),
        world = isoWorld({ '1,2': { units: [{ _: 'Settlers' }] } });

      class IsoActiveUnit extends ActiveUnit {
        override tileset(): TilesetDescriptor {
          return isoTileset;
        }
      }

      const layer = new IsoActiveUnit(
        world,
        2,
        { width: 64, height: 32 },
        canvas
      );

      layer.setWrapVertical(false);
      layer.setActiveUnit(world.get(1, 2).units[0]!, { x: 1, y: 2 });
      layer.render();

      const before = calls.filter((call) => call === 'stroke()').length,
        from = calls.length,
        changed = layer.setRing({ colour: '#e0b85a', halo: '#000' }),
        again = layer.setRing({ colour: '#e0b85a', halo: '#000' }),
        drawn = calls.slice(from),
        firstStroke = drawn.indexOf('stroke()'),
        unit = drawn.findIndex((call) => call.startsWith('drawImage(')),
        widths = drawn.filter((call) => call.startsWith('lineWidth=')),
        // The corners the ring is drawn through, and so how far its widest stroke, with its round joins, reaches.
        points = drawn
          .filter((call) => /^(moveTo|lineTo)\(/.test(call))
          .map((call) =>
            call
              .replace(/^\w+\(|\)$/g, '')
              .split(',')
              .map(Number)
          ),
        reach = 8 / 2,
        extent = {
          left: Math.min(...points.map(([x]) => x!)) - reach,
          top: Math.min(...points.map(([, y]) => y!)) - reach,
          right: Math.max(...points.map(([x]) => x!)) + reach,
          bottom: Math.max(...points.map(([, y]) => y!)) + reach,
        };

      calls.length = 0;
      layer.setRing(null);

      return [
        before,
        changed,
        again,
        firstStroke > -1 && firstStroke < unit,
        widths,
        calls.includes('stroke()'),
        // Inside tile 1,2's box, 128,64 and 128 × 64 at 2×, which the layer clears when the ring moves.
        extent.left >= 128 &&
          extent.top >= 64 &&
          extent.right <= 256 &&
          extent.bottom <= 128,
      ];
    })(),
    [0, true, false, true, ['lineWidth=8', 'lineWidth=4'], false, true]
  );

  expect(
    "a window's unit is shown whole, on its tile and the room above it its sprite takes: 64 × 48 for Civ2's, at its own size when asked for Civ1's 2× (#97)",
    (() => {
      madeCanvases.length = 0;

      const unit = new HudUnit(
        {
          _: 'Settlers',
          player: isoPlayer(['#ff00ff']),
          improvements: [],
          busy: null,
        } as any,
        2,
        isoTileset
      ).element();

      return [
        unitBox(isoTileset),
        unitBox(civ1),
        [unit.width, unit.height],
        madeCanvases[0]!.filter((call) => call.startsWith('drawImage')),
      ];
    })(),
    [
      { width: 64, height: 48, tileX: 0, tileY: 16 },
      { width: 16, height: 16, tileX: 0, tileY: 0 },
      [64, 48],
      ['drawImage(object,0,0,64,48)'],
    ]
  );

  expect(
    "a unit drawn before its sprite's anchors are set is kept without its shield, until they are, and then drawn with it",
    (() => {
      const legion = {
          _: 'Legion',
          player: isoPlayer(['#ff8800']),
          improvements: [],
        } as any,
        first = renderUnit(legion, isoTileset),
        again = renderUnit(legion, isoTileset);

      setSpriteAnchors('iso-units', {
        ...isoAnchors,
        'units/legion': { shield: { x: 30, y: 4 } },
      });

      const drawn = isoDraws(() => renderUnit(legion, isoTileset));

      return [
        again === first,
        drawn.filter((call) => call.startsWith('drawImage')),
      ];
    })(),
    [
      true,
      [
        'drawImage(iso-units/units/legion,0,0)',
        'drawImage(object,30,4)',
        'drawImage(iso-units/units/shield,0,0,3,1)',
      ],
    ]
  );

  expect(
    "a plugin's unit has its shield where the plugin says, until the plugin goes, and the pack's own anchor comes first",
    (() => {
      preloadImage('iso-units/units/warriors', 64, 48);

      // In a new colour each time: `renderUnit` keeps what it has drawn until the sprites change, as they do on the page
      //  whenever a plugin's art comes or goes (`assetStore`).
      const shieldOf = (type: string, colour: string): string[] =>
          isoDraws(() =>
            renderUnit(
              {
                _: type,
                player: isoPlayer([colour]),
                improvements: [],
              } as any,
              isoTileset
            )
          ).filter((call) => call.startsWith('drawImage(object')),
        before = shieldOf('Warriors', '#110000'),
        drop = pluginArt.register('test-anchors', {
          packs: ['iso-units'],
          sprites: {},
          anchors: {
            'units/warriors': { shield: { x: 42, y: 12 } },
            'units/settlers': { shield: { x: 1, y: 1 } },
          },
        }),
        during = [
          shieldOf('Warriors', '#220000'),
          shieldOf('Settlers', '#220000'),
        ];

      drop();

      return [before, during, shieldOf('Warriors', '#330000')];
    })(),
    [[], [['drawImage(object,42,12)'], ['drawImage(object,5,3)']], []]
  );

  // Size 8, in the third bucket: a sprite with no anchors yet.
  const bigCity = () =>
    cityAt({ size: 8 }, isoPlayer(['#ff8800', '#884400']), undefined);

  expect(
    "a styles city's sprite without a size anchor has its size centred on the tile, where the labels' x and sizeBaseline put it",
    isoDrawn(CityNames, bigCity()),
    [
      'font=bold 16px sans-serif',
      'textAlign=center',
      'fillStyle=black',
      'fillText(string,66,48)',
      'fillText(string,66,102.4)',
      'fillStyle=white',
      'fillText(string,64,46)',
      'fillText(string,64,100.4)',
    ]
  );

  setSpriteAnchors('iso-units', {
    ...isoAnchors,
    'city/ancient/2': { flag: { x: 62, y: 0 } },
  });

  expect(
    "a flag reaching past its city's sprite is cut off at the sprite's edge, as far as the layer's reach leaves room for",
    isoDrawn(Cities, bigCity()),
    [
      'city/ancient/2@0,-32',
      'city/flag@124,-32',
      'drawImage(iso-units/city/ancient/2,0,-32,128,96)',
      'save()',
      'beginPath()',
      'rect(0,-32,128,96)',
      'clip()',
      'drawImage(object,124,-32,6,2)',
      'restore()',
    ]
  );

  expect(
    "a box city's size written at a point of its own is from its sprite, which is inset from the tile's corner",
    drawn(
      CityNames,
      {
        ...stub,
        id: 'box-size',
        cities: {
          ...stub.cities,
          labels: { ...stub.cities.labels, size: { x: 1, y: 2 } },
        },
      },
      cityWorld(),
      2,
      2
    ).filter(
      (call) => call.startsWith('fillText') || call.startsWith('textAlign')
    ),
    [
      'textAlign=center',
      'fillText(string,10,40)',
      'fillText(string,8,38)',
      'textAlign=left',
      'fillText(string,10,22)',
      'fillText(string,8,20)',
    ]
  );

  expect(
    'a unit drawn right and down of its tile, with a copy behind a stack up and left of it, reaches as far as the unit does',
    (() => {
      const tileset: TilesetDescriptor = {
        ...stub,
        id: 'units-down-right',
        units: {
          ...stub.units,
          anchor: { x: 2, y: 2 },
          stackOffset: { x: -1, y: -1 },
        },
      };

      class Reaching extends Units {
        override tileset(): TilesetDescriptor {
          return tileset;
        }

        reachNow() {
          return this.reach();
        }
      }

      return new Reaching(
        stackWorld(),
        1,
        { width: 16, height: 16 },
        recordingCanvas(200, 200).canvas
      ).reachNow();
    })(),
    { top: 1, right: 2, bottom: 2, left: 1 }
  );

  expect(
    // A marker with its initial, a tile's size, never nothing (#1822), and as that's how it's meant to be drawn, its
    //  sprite isn't reported missing (#1877).
    "a window's unit whose sprite isn't there is drawn as a marker rather than throwing, and isn't reported missing",
    (() => {
      madeCanvases.length = 0;

      const { error } = console,
        logged: string[] = [];

      console.error = (...args: unknown[]) => logged.push(args.join(' '));

      try {
        new HudUnit(
          {
            _: 'Musketeers',
            player: isoPlayer(['#ff00ff']),
            improvements: [],
            busy: null,
          } as any,
          2,
          isoTileset
        );
      } finally {
        console.error = error;
      }

      return [
        madeCanvases[0]!.filter((call) => call.startsWith('drawImage')),
        madeCanvases.some((calls) =>
          calls.some((call) => call.startsWith('fillText(string,'))
        ),
        logged.filter((line) => line.startsWith('Missing image')),
      ];
    })(),
    [['drawImage(object,0,8,64,32)'], true, []]
  );

  expect(
    "a window's unit drawn with the map's art is drawn again with the art chosen since, on its own canvas; one drawn with art of its own isn't (#1142)",
    (() => {
      const unit = {
          _: 'Settlers',
          player: isoPlayer(['#ff00ff']),
          improvements: [],
          busy: null,
        } as any,
        following = new HudUnit(unit).element(),
        own = new HudUnit(unit, 2, civ1).element(),
        before = [following.width, following.height];

      setMapGrid('staggered-iso');
      redrawWindowUnits({
        querySelectorAll: () => [following, own],
      } as unknown as ParentNode);
      setMapGrid('square');

      return [
        before,
        mapTileset('staggered-iso').id,
        [following.width, following.height],
        [own.width, own.height],
      ];
    })(),
    [[32, 32], 'civ2', [64, 48], [32, 32]]
  );

  clearSpriteAnchors();
}

// The sprites are bitmaps since #730, not `<img>`s: a recoloured one is still drawn once and then taken from the cache,
//  until a load replaces the sprites.
const bitmap = { width: 3, height: 1 } as unknown as CanvasImageSource,
  recoloured = replaceColours(bitmap, ['#abcdef'], ['#ffffff']),
  again = replaceColours(bitmap, ['#abcdef'], ['#ffffff']),
  otherColours = replaceColours(bitmap, ['#abcdef'], ['#000000']);

setSprites(new Map());

expect(
  'a bitmap recoloured is cached by the bitmap and the colours, until the sprites are loaded again',
  [
    again === recoloured,
    otherColours === recoloured,
    replaceColours(bitmap, ['#abcdef'], ['#ffffff']) === recoloured,
  ],
  [true, false, false]
);

// A terrain's other pictures (`families.terrain.variants`, `flavour`): where it is fully joined, a square may be drawn
//  with a variant of its sprite, and a flavour picture over it, picked by a stable hash of its position. A set that
//  declares neither, as Civ1's and Civ2's art don't, is drawn exactly as before.
{
  const varied: TilesetDescriptor = {
      ...stub,
      families: {
        ...stub.families,
        terrain: {
          ...stub.families.terrain,
          variants: {
            sprite: 'land/{terrain}/v{variant}',
            counts: { Grassland: 2 },
          },
          flavour: {
            sprite: 'land/{terrain}/flavour-{variant}',
            counts: { Grassland: 3 },
            chance: 0.3,
          },
        },
      },
    },
    world = makeWorld(12, 12, { '5,5': { terrain: 'Hills' } }),
    terrainOf = (tileset: TilesetDescriptor, x: number, y: number) =>
      drawn(Landscape, tileset, world, x, y)
        .filter((sprite) => /^land\//.test(sprite))
        .map((sprite) => sprite.replace(/@.*$/, '')),
    joinedToHills = ['5,4', '4,5', '6,5', '5,6'],
    squares: [number, number][] = [];

  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      if (`${x},${y}` !== '5,5') {
        squares.push([x, y]);
      }
    }
  }

  // The variants' sprites are loaded, as a set's sheet has them; the flavour's needn't be, to be asked for.
  const word = terrainOf(stub, 0, 0)[0]!.split('/')[1];

  setSprites(
    new Map(
      [`${word}/v1`, `${word}/v2`, 'mark'].map((name) => [
        `./assets/land/${name}.png`,
        new FakeImage(`land/${name}`, 1, 1) as unknown as CanvasImageSource,
      ])
    )
  );

  const usual = squares.map(([x, y]) => terrainOf(stub, x, y)),
    picked = squares.map(([x, y]) => terrainOf(varied, x, y)),
    full = squares
      .map(([x, y], index) => ({ at: `${x},${y}`, sprites: picked[index]! }))
      .filter(({ at }) => !joinedToHills.includes(at)),
    names = new Set(full.map(({ sprites }) => sprites[0])),
    flavoured = full.filter(({ sprites }) => sprites.length > 1);

  expect(
    'a set with variants and flavour is one the renderer reads, and one whose variants name no {variant} is refused',
    [
      (() => {
        try {
          validateDescriptor(varied);

          return null;
        } catch (error) {
          return (error as Error).message;
        }
      })(),
      (() => {
        try {
          validateDescriptor({
            ...varied,
            families: {
              ...varied.families,
              terrain: {
                ...varied.families.terrain,
                variants: {
                  sprite: 'land/{terrain}/v',
                  counts: { Grassland: 2 },
                },
              },
            },
          });

          return null;
        } catch (error) {
          return /families\.terrain\.variants\.sprite must have \{variant\}/.test(
            (error as Error).message
          );
        }
      })(),
    ],
    [null, true]
  );
  expect(
    'without variants or flavour, every square of a stretch is drawn with the usual sprite alone',
    usual.every(
      (sprites) => sprites.length === 1 && !/\/(v\d|flavour-)/.test(sprites[0]!)
    ),
    true
  );
  expect(
    'a square not joined on every edge is drawn as without them',
    joinedToHills.map((at) => {
      const index = squares.findIndex(([x, y]) => `${x},${y}` === at);

      return JSON.stringify(picked[index]) === JSON.stringify(usual[index]);
    }),
    [true, true, true, true]
  );
  expect(
    'fully joined, a square is drawn with the usual sprite or one of its variants, every one turning up across a stretch',
    [...names].sort(),
    [usual[0]![0], 'land/gr/v1', 'land/gr/v2']
      .map((name) =>
        name!.replace(/^land\/[^/]+/, `land/${usual[0]![0]!.split('/')[1]}`)
      )
      .sort()
  );
  expect(
    'and some of them, roughly the chance, have one flavour picture over them, of those the terrain has',
    [
      flavoured.length > full.length * 0.15 &&
        flavoured.length < full.length * 0.45,
      flavoured.every(
        ({ sprites }) =>
          sprites.length === 2 &&
          /^land\/[^/]+\/flavour-[123]$/.test(sprites[1]!)
      ),
      new Set(flavoured.map(({ sprites }) => sprites[1])).size,
    ],
    [true, true, 3]
  );
  // A plugin's mark drawn over the tile takes the flavour's place, as a special does.
  {
    const unmark = tileMarks.register('test-flavour', {
        order: 1,
        mark: () => ({
          id: 'mark',
          draw: () => undefined,
          sprite: { name: 'land/mark' },
        }),
      }),
      marked = full.map(({ at }) => {
        const [x, y] = at.split(',').map(Number);

        return terrainOf(varied, x!, y!);
      });

    unmark();

    expect(
      "a tile a plugin's mark is drawn over has no flavour picture under it",
      marked.filter((sprites) =>
        sprites.some((sprite) => /flavour/.test(sprite))
      ).length,
      0
    );
  }

  // On a city's map a square is a copy at the small map's coordinates, carrying where it is in the world.
  const copyOf = (x: number, y: number): string[] => {
    const tile = world.get(x, y),
      copy = { ...tile, x: 1, y: 1, worldPosition: { x, y } } as Tile,
      copies = makeWorld(3, 3, {}),
      sprites: string[] = [];

    class Copy extends (Landscape as any) {
      tileset(): TilesetDescriptor {
        return varied;
      }

      protected drawImage(path: string): void {
        sprites.push(path);
      }
    }

    new (Copy as any)(
      copies,
      2,
      { width: 16, height: 16 },
      recordingCanvas(50, 50).canvas
    ).drawTile(copy, 0, 0);

    return sprites.filter((sprite) => /^land\//.test(sprite));
  };

  expect(
    "a city map's copy of a square, at the small map's coordinates, is drawn as the square is on the world's map",
    squares
      .map(([x, y], index) => ({ x, y, index }))
      .filter(({ x, y }) => !joinedToHills.includes(`${x},${y}`))
      .every(
        ({ x, y, index }) =>
          JSON.stringify(copyOf(x, y)) === JSON.stringify(picked[index])
      ),
    true
  );
  {
    const [{ at }] = flavoured,
      [fx, fy] = at.split(',').map(Number) as [number, number],
      sprites = (changes: TileChanges) =>
        drawn(
          Landscape,
          varied,
          makeWorld(12, 12, { '5,5': { terrain: 'Hills' }, [at]: changes }),
          fx,
          fy
        ).filter((sprite) => /flavour-/.test(sprite));

    expect(
      'but a square with a special or a hut has no flavour, as those are what a player looks for there',
      [
        sprites({}).length,
        sprites({ features: ['Shield'] }),
        sprites({ goodyHut: true }),
      ],
      [1, [], []]
    );

    // A feature the terrain family draws as terrain of its own (Civ2's River) isn't a special: the flavour stays.
    const withRiver: TilesetDescriptor = {
      ...varied,
      families: {
        ...varied.families,
        terrain: { ...varied.families.terrain, features: ['River'] },
      },
    };

    expect(
      "a feature the terrain family draws as terrain (Civ2's River) keeps the square's flavour",
      drawn(
        Landscape,
        withRiver,
        makeWorld(12, 12, {
          '5,5': { terrain: 'Hills' },
          [at]: { features: ['River'] },
        }),
        fx,
        fy
      ).filter((sprite) => /flavour-/.test(sprite)).length,
      1
    );
  }
  {
    const missing: TilesetDescriptor = {
      ...varied,
      families: {
        ...varied.families,
        terrain: {
          ...varied.families.terrain,
          variants: {
            sprite: 'land/{terrain}/missing{variant}',
            counts: { Grassland: 2 },
          },
        },
      },
    };

    expect(
      "a variant the art hasn't got is drawn as the usual sprite, rather than leaving the square bare",
      squares.every(
        ([x, y], index) => terrainOf(missing, x, y)[0] === usual[index]![0]
      ),
      true
    );
  }
  expect(
    'and the same square is drawn the same way every time',
    squares.every(
      ([x, y], index) =>
        JSON.stringify(terrainOf(varied, x, y)) ===
        JSON.stringify(picked[index])
    ),
    true
  );

  const civ2 = validateDescriptor(civ2Json as unknown);

  expect(
    "Civ1's and Civ2's art declare neither, so their maps are drawn as before",
    [civ1, civ2].map(({ families: { terrain } }) => [
      terrain.variants,
      terrain.flavour,
    ]),
    [
      [undefined, undefined],
      [undefined, undefined],
    ]
  );
}

finished = true;

// A game's plugin's improvement (#1822): drawn from its pack's `improvements/<name>` sprite where the pack has it loaded,
//  over the square; nothing where it hasn't, nor for one the map draws itself.
{
  setSprites(
    new Map([
      [
        spriteKey(stub, 'improvements/mine'),
        new FakeImage(
          'improvements/mine',
          1,
          1
        ) as unknown as CanvasImageSource,
      ],
      [
        spriteKey(stub, 'improvements/fixtureholysite'),
        new FakeImage(
          'improvements/fixtureholysite',
          1,
          1
        ) as unknown as CanvasImageSource,
      ],
      [
        spriteKey(stub, 'improvements/fixtureholysite-modern'),
        new FakeImage(
          'improvements/fixtureholysite-modern',
          1,
          1
        ) as unknown as CanvasImageSource,
      ],
    ])
  );

  const world = makeWorld(5, 5, {
    '2,2': {
      terrain: 'Grassland',
      improvements: ['FixtureHolySite', 'FixtureUndrawn', 'Mine'],
    },
  });

  // One of a player's own, in the age they are in: the pack has a picture for the modern age's alone.
  const inAge = (era?: string): string[] => {
    const owned = makeWorld(5, 5, {
      '2,2': { terrain: 'Grassland', improvements: ['FixtureHolySite'] },
    });

    Object.assign(owned.get(2, 2).improvements[0]!, {
      player: era === undefined ? null : { era },
    });

    return drawn(Landscape, stub, owned, 2, 2).filter((call) =>
      call.startsWith('improvements/')
    );
  };

  expect(
    'a plugin’s improvement of a player’s own is drawn in their age where the pack has a picture of it, and else as any',
    [inAge('modern'), inAge('medieval'), inAge()],
    [
      ['improvements/fixtureholysite-modern@0,0'],
      ['improvements/fixtureholysite@0,0'],
      ['improvements/fixtureholysite@0,0'],
    ]
  );

  expect(
    'a plugin’s improvement is drawn from its pack’s sprite where it has one, after what the map draws itself, and not at all where it hasn’t, nor again for one the map draws itself',
    drawn(Landscape, stub, world, 2, 2).filter((call) =>
      call.startsWith('improvements/')
    ),
    ['improvements/fixtureholysite@0,0']
  );

  setSprites(new Map());
}

// A game's plugin's natural wonder (`naturalWonderLooks`): drawn as a special is, from its pack's sprite by the special
//  family's name for it (`spec/fixturepeak` on the stub), where the pack has it; nothing, and nothing said, where it
//  hasn't. A feature with no look is still drawn as a special, and its missing sprite said, as before.
{
  const scope = new GameScope(),
    said: string[] = [],
    quiet = console.error;

  scope.register(naturalWonderLooks, 'FixturePeak', { shape: 'peak' });
  scope.register(naturalWonderLooks, 'FixtureReef', { shape: 'reef' });
  setSprites(
    new Map([
      [
        spriteKey(stub, 'spec/fixturepeak'),
        new FakeImage('spec/fixturepeak', 1, 1) as unknown as CanvasImageSource,
      ],
    ])
  );
  console.error = (message: unknown) => {
    said.push(String(message));
  };

  try {
    const specials = (features: string[], terrain = 'Grassland') =>
      drawn(
        Landscape,
        stub,
        makeWorld(5, 5, { '2,2': { terrain, features } }),
        2,
        2
      ).filter((call) => call.startsWith('spec/'));

    expect(
      'a plugin’s natural wonder is drawn from its pack’s sprite as a special is where the pack has it, and not at all, nor said missing, where it hasn’t; a feature with no look is drawn as a special still, and said missing',
      [
        specials(['FixturePeak']),
        specials(['FixtureReef'], 'Ocean'),
        said.filter((message) => message.includes('fixturereef')),
        specials(['FixtureUnlooked']),
        said.filter((message) => message.includes('fixtureunlooked')),
      ],
      [
        ['spec/fixturepeak@0,0'],
        [],
        [],
        ['spec/fixtureunlooked@0,0'],
        ['Missing image: spec/fixtureunlooked.'],
      ]
    );

    // Civ3's mountains stand taller than their tile, and would show behind a wonder that fills one and no more.
    const { terrain: family } = stub.families,
      tall = {
        ...stub,
        families: {
          ...stub.families,
          terrain: { ...family, anchors: { Hills: { x: 0, y: -8 } } },
        },
      },
      onHills = (tileset: TilesetDescriptor, features: string[]) =>
        drawn(
          Landscape,
          tileset,
          makeWorld(5, 5, { '2,2': { terrain: 'Hills', features } }),
          2,
          2
        ).some((call) => call.startsWith('land/hl/'));

    expect(
      'and it takes the place of its terrain’s own picture where that rises above the tile, but not where that fits it, nor where the pack has no picture of the wonder',
      [
        onHills(tall, ['FixturePeak']),
        onHills(tall, []),
        onHills(tall, ['FixtureReef']),
        onHills(stub, ['FixturePeak']),
      ],
      [false, true, true, true]
    );

    // The hills beside it aren't drawn as running on into it (the stub joins `land/hl/…` by the sides that match).
    const beside = (features: string[]) =>
      drawn(
        Landscape,
        tall,
        makeWorld(5, 5, {
          '2,2': { terrain: 'Hills' },
          '3,2': { terrain: 'Hills', features },
        }),
        2,
        2
      ).filter((call) => call.startsWith('land/hl/'));

    expect(
      'the same terrain beside it doesn’t join up with it, and does with one that has its picture',
      [beside(['FixturePeak']), beside([])],
      [['land/hl/alone@0,-16'], ['land/hl/e@0,-16']]
    );
    expect(
      'and the ground is still drawn beneath it',
      drawn(
        Landscape,
        tall,
        makeWorld(5, 5, {
          '2,2': { terrain: 'Hills', features: ['FixturePeak'] },
        }),
        2,
        2
      ).filter((call) => call.includes('@')),
      ['ground/land@0,0', 'spec/fixturepeak@0,0']
    );
  } finally {
    console.error = quiet;
    scope.dispose();
    setSprites(new Map());
  }
}

// The active unit's layer draws what a game's plugins mark it with (`unitMarks`), as the units layer does, at its tile's
//  top right-hand corner (#2066).
{
  const { canvas } = recordingCanvas(200, 200),
    world = makeWorld(5, 5, { '2,2': { units: [{ _: 'Settlers' }] } }),
    boxes: unknown[] = [],
    unregister = unitMarks.register('test-active-mark', {
      order: 1,
      mark: () => ({ text: '!', draw: (_context, box) => boxes.push(box) }),
    });

  try {
    const layer = new ActiveUnit(world, 2, { width: 16, height: 16 }, canvas);

    layer.setWrapVertical(false);
    layer.setActiveUnit(world.get(2, 2).units[0]!, { x: 2, y: 2 });
    layer.render();
  } finally {
    unregister();
  }

  // Tile 2,2's box is at 64,64 at 2×, 32 across: a mark as large as the busy letter's capitals (12) at its right. Only
  //  the tile's own copy: how many the world's wrapping draws is the layer's business.
  expect(
    "the active unit's marks, at its tile's top right-hand corner",
    boxes[0],
    { x: 84, y: 64, size: 12 }
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL tilesetDrawing (${
      failures.length
    } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS tilesetDrawing (${checks} checks)\n`);
