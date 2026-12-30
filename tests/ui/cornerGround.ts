// A ground drawn by corners (Civ3's): pictures whose four corners are the middles of four tiles, so that each lies across
//  a quarter of each. There are no such pictures here, and nothing of Civ3's: the software canvas makes up each sprite's
//  pixels from its name, so a wrong picture, or the right one in the wrong place, shows.
//
// The map draws it a tile at a time, each tile cut out of the four pictures round it. So the canvas has to be what
//  drawing the pictures whole, where they go, would leave: over a world that wraps, on odd and even rows, at more than
//  one scale, after a tile changes, and with nothing of a picture over what's drawn on another tile.

// Must stay first: it gives the layers a `document` and the preloaded images to draw with.
import { preloadImage, reloadSprites } from './lib/fakeCanvas';
import './lib/grids';
import './lib/artPacks';

import {
  Pixels,
  SoftwareCanvas,
  differences,
  setSpriteMask,
  softwareCanvas,
  useSoftwareCanvases,
} from './lib/softwareCanvas';
import {
  TilesetDescriptor,
  readDescriptor,
  validateDescriptor,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import {
  cornerGround,
  cornerSprites,
} from '../../packages/map/lib/cornerGround';
import Landscape from '@civ-clone/ui-map/components/Map/Landscape';
import { Tile } from '@civ-clone/ui-protocol/types';
import World from '@civ-clone/ui-client/lib/World';
import { createTopology } from '@civ-clone/core-world/topologies';
import { getPreloadedImage } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import isoJson from './fixtures/iso-tileset.json';

useSoftwareCanvases();

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL cornerGround: stopped before the end\n');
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

// A layer catches what a tile throws and logs it (#32), so anything logged is a failure here.
console.error = (...args: unknown[]) =>
  failures.push(
    args.map((arg) => String((arg as Error)?.stack ?? arg)).join(' ')
  );

const { coast: _coast, ...isoFamilies } = isoJson.families,
  corners = {
    sprite: 'corners/{sheet}/{digits}',
    composed: 'corners/composed/{grounds}',
    sheets: {
      tgc: ['tundra', 'grassland', 'coast'],
      ggc: ['grassland', 'grassland', 'coast'],
      gdt: ['grassland', 'desert', 'tundra'],
      cs: ['coast', 'sea'],
    },
    uniform: { grassland: 'ggc', coast: 'cs' },
    water: { coast: 'coast', open: 'sea' },
  },
  json = (changes: { [field: string]: unknown } = {}, families = {}) => ({
    ...isoJson,
    id: 'corners-test',
    storage: { prefix: './assets/corners-test/', ext: '.png' },
    families: {
      ...isoFamilies,
      base: { ...isoJson.families.base, corners: { ...corners, ...changes } },
      ...families,
    },
  }),
  tileset: TilesetDescriptor = readDescriptor(json()),
  ground = tileset.families.base.corners!,
  { width: tileWidth, height: tileHeight } = tileset.tile;

// --- Which pictures --------------------------------------------------------------------------------------------------

expect(
  'a picture from each sheet with all four grounds, its digits in the order north, west, east, south',
  cornerSprites(ground, ['tundra', 'grassland', 'grassland', 'tundra']),
  ['corners/tgc/0110', 'corners/gdt/2002']
);
expect(
  'a sheet with a ground twice is left out of any mix, as the edges of the two do not meet',
  cornerSprites(ground, ['grassland', 'grassland', 'coast', 'coast']),
  ['corners/tgc/1122']
);
expect(
  'one ground all round keeps to its own sheet, if it has one, and is any of its pictures there',
  [
    cornerSprites(ground, Array(4).fill('grassland')).length,
    cornerSprites(ground, Array(4).fill('coast')),
    cornerSprites(ground, Array(4).fill('tundra')),
  ],
  [16, ['corners/cs/0000'], ['corners/tgc/0000', 'corners/gdt/2222']]
);
expect(
  'grounds no sheet has together are the picture put together for them',
  cornerSprites(ground, ['desert', 'coast', 'grassland', 'tundra']),
  ['corners/composed/desert-coast-grassland-tundra']
);

// --- Where -----------------------------------------------------------------------------------------------------------

const WIDTH = 6,
  HEIGHT = 8,
  topology = createTopology('staggered-iso', WIDTH, HEIGHT),
  terrains = ['Grassland', 'Tundra', 'Desert', 'Hills', 'Ocean', 'Ocean'],
  // A small, plain generator, so each world is the same every run.
  random = (seed: number) => () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;

    return seed / 0x80000000;
  },
  makeWorld = (terrainAt: (x: number, y: number) => string): World => {
    const isWater = (x: number, y: number) => terrainAt(x, y) === 'Ocean',
      tiles: Tile[] = [];

    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const terrain = terrainAt(x, y);

        if (terrain === 'Unknown') {
          continue;
        }

        tiles.push({
          _: 'Tile',
          id: `Tile-${x}-${y}`,
          x,
          y,
          city: null,
          units: [],
          goodyHut: null,
          improvements: [],
          // As the engine works it out, from tiles the player may not have seen.
          isCoast:
            isWater(x, y) &&
            topology
              .directions()
              .some((way) => !isWater(...topology.neighbour(x, y, way)!)),
          isLand: !isWater(x, y),
          isWater: isWater(x, y),
          terrain: { _: terrain, features: [] },
        } as unknown as Tile);
      }
    }

    return new World({
      width: WIDTH,
      height: HEIGHT,
      tiles,
      topologyId: 'staggered-iso',
    } as any);
  },
  mixed = (seed: number, unseen = 0): string[][] => {
    const next = random(seed);

    return Array.from({ length: HEIGHT }, () =>
      Array.from({ length: WIDTH }, () =>
        next() < unseen
          ? 'Unknown'
          : terrains[Math.floor(next() * terrains.length)]!
      )
    );
  },
  worldOf = (rows: string[][]) => makeWorld((x, y) => rows[y]![x]!),
  each = (visit: (x: number, y: number) => void) => {
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        visit(x, y);
      }
    }
  },
  groundOf = (world: World, x: number, y: number) => {
    const tile = world.get(x, y);

    return cornerGround(tile, tileset, ground, (way) =>
      world.getNeighbour(tile, way)
    );
  },
  isSeen = (world: World, x: number, y: number) =>
    world.get(x, y).terrain._ !== 'Unknown';

// Each picture by its north tile, and which of the four on each of its tiles it is: the top one on its south tile, and
//  so on, in the order `cornerGround` gives them.
const sharing = (x: number, y: number): [number, number, number][] => [
    [x, y, 2],
    [...topology.neighbour(x, y, 'sw')!, 1],
    [...topology.neighbour(x, y, 'se')!, 3],
    [...topology.neighbour(x, y, 's')!, 0],
  ],
  disagreements = (world: World): string[] => {
    const found: string[] = [];

    each((x, y) => {
      const sprites = sharing(x, y)
        .filter(([x, y]) => isSeen(world, x, y))
        .map(([x, y, part]) => groundOf(world, x, y)[part]!.sprite);

      if (new Set(sprites).size > 1) {
        found.push(`${x},${y}: ${sprites.join(' ')}`);
      }
    });

    return found;
  };

expect(
  'the four tiles a picture lies across all pick the same one, seen or not, over the seam and on odd and even rows',
  [1, 2, 3, 4, 5].flatMap((seed) => [
    ...disagreements(worldOf(mixed(seed))),
    ...disagreements(worldOf(mixed(seed, 0.3))),
  ]),
  []
);

{
  // Alone in what's been seen, a tile is all its own ground, and says nothing about what's round it.
  const world = makeWorld((x, y) =>
    x === 2 && y === 3 ? 'Desert' : 'Unknown'
  );

  expect(
    'a tile with nothing seen round it is its own ground all over',
    groundOf(world, 2, 3).map(({ at: { x, y }, sprite }) => [x, y, sprite]),
    [
      [0, -16, 'corners/gdt/1111'],
      [32, 0, 'corners/gdt/1111'],
      [0, 16, 'corners/gdt/1111'],
      [-32, 0, 'corners/gdt/1111'],
    ]
  );
}

{
  const pairs: string[] = [];

  [1, 2, 3, 4, 5].forEach((seed) => {
    const world = worldOf(mixed(seed));

    each((x, y) =>
      groundOf(world, x, y).forEach(({ sprite }) => {
        if (/sea/.test(sprite)) {
          pairs.push(sprite);
        }
      })
    );
  });

  expect('land never meets the open sea, only the coast', pairs, []);
}

// --- What's drawn ----------------------------------------------------------------------------------------------------

// Every sprite is the tile's diamond.
setSpriteMask((_path, x, y, width, height) =>
  Math.abs(2 * x + 1 - width) / width + Math.abs(2 * y + 1 - height) / height <
  1
    ? 1
    : 0
);

const load = (name: string) =>
    preloadImage(`corners-test/${name}`, tileWidth, tileHeight),
  digits = (count: number): string[] =>
    Array.from({ length: count ** 4 }, (_, index) =>
      index.toString(count).padStart(4, '0')
    ),
  words = ['tundra', 'grassland', 'desert', 'coast', 'sea'];

Object.entries(corners.sheets).forEach(([sheet, has]) =>
  digits(has.length).forEach((name) => load(`corners/${sheet}/${name}`))
);
digits(words.length).forEach((name) =>
  load(
    `corners/composed/${[...name]
      .map((digit) => words[Number(digit)])
      .join('-')}`
  )
);
[...words, 'ocean'].forEach((word) => load(`terrain/${word}/base-0`));
load('improvements/road/isolated');
reloadSprites();

class CornerLandscape extends Landscape {
  protected override tileset(): TilesetDescriptor {
    return tileset;
  }
}

const rowStep = tileHeight / 2,
  layerOf = (world: World, scale: number) => {
    const canvas = softwareCanvas(1, 1),
      layer = new CornerLandscape(
        world,
        scale,
        tileset.tile,
        canvas as unknown as HTMLCanvasElement
      );

    layer.setViewport(
      0,
      0,
      WIDTH * tileWidth * scale,
      HEIGHT * rowStep * scale
    );

    return { layer, canvas };
  },
  // The whole world with each picture drawn whole, once, half a tile down from its north tile; then `over` on tiles.
  whole = (
    world: World,
    scale: number,
    over: [string, number, number][] = []
  ): Pixels => {
    const canvas = new SoftwareCanvas(
        WIDTH * tileWidth * scale,
        HEIGHT * rowStep * scale
      ),
      context = canvas.getContext(),
      put = (sprite: string, x: number, y: number, down: number) =>
        [-1, 0, 1].forEach((across) =>
          [-1, 0, 1].forEach((up) =>
            context.drawImage(
              getPreloadedImage(sprite, tileset),
              ((x + across * WIDTH) * tileWidth + (y % 2) * (tileWidth / 2)) *
                scale,
              ((y + up * HEIGHT) * rowStep + down) * scale,
              tileWidth * scale,
              tileHeight * scale
            )
          )
        );

    each((x, y) => put(groundOf(world, x, y)[2]!.sprite, x, y, rowStep));
    over.forEach(([sprite, x, y]) => put(sprite, x, y, 0));

    return canvas.snapshot();
  },
  flat = (rows: string[][]) =>
    rows.map((row) =>
      row.map((terrain) => (terrain === 'Hills' ? 'Grassland' : terrain))
    );

[1, 2].forEach((scale) => {
  const world = worldOf(flat(mixed(7)));

  expect(
    `the ground is the pictures whole, every pixel of it, at ${scale}×`,
    [
      differences(layerOf(world, scale).canvas.snapshot(), whole(world, scale))
        .length,
      // Nothing is left undrawn for the two to agree on.
      Array.from(whole(world, scale).alpha).filter((alpha) => alpha !== 255)
        .length,
    ],
    [0, 0]
  );
});

{
  const world = worldOf(flat(mixed(8)));

  world.get(2, 3).improvements = [{ _: 'Road' }] as any;
  world.get(4, 4).improvements = [{ _: 'Road' }] as any;

  expect(
    'no picture lies over what is drawn on the tiles round it',
    differences(
      layerOf(world, 1).canvas.snapshot(),
      whole(world, 1, [
        ['improvements/road/isolated', 2, 3],
        ['improvements/road/isolated', 4, 4],
      ])
    ).length,
    0
  );
}

{
  const rows = flat(mixed(9)),
    world = worldOf(rows),
    { layer, canvas } = layerOf(world, 1),
    before = canvas.snapshot(),
    wrong: string[] = [];
  let changed = 0;

  each((x, y) => {
    const next = rows.map((row) => [...row]);

    next[y]![x] = next[y]![x] === 'Ocean' ? 'Tundra' : 'Ocean';

    const after = worldOf(next),
      updated: Tile[] = [];

    // The tiles the engine sends: the one changed, and those whose coast did with it.
    each((x, y) => {
      const was = world.get(x, y),
        is = after.get(x, y);

      if (was.terrain._ !== is.terrain._ || was.isCoast !== is.isCoast) {
        updated.push(was);
      }

      Object.assign(was, is);
    });

    layer.update(updated);

    if (differences(canvas.snapshot(), whole(after, 1)).length > 0) {
      wrong.push(`${x},${y}`);
    }

    if (differences(canvas.snapshot(), before).length > 0) {
      changed++;
    }

    // And back again, for the next.
    const back = worldOf(rows);

    each((x, y) => Object.assign(world.get(x, y), back.get(x, y)));
    layer.update(updated);

    if (differences(canvas.snapshot(), before).length > 0) {
      wrong.push(`${x},${y} back`);
    }
  });

  expect(
    'a changed tile, and its neighbours, are redrawn as drawing it all again would',
    [wrong, changed],
    [[], WIDTH * HEIGHT]
  );
}

{
  const rows = flat(mixed(10, 0.3)),
    world = worldOf(rows),
    drawn = layerOf(world, 1).canvas.snapshot(),
    pixel = (x: number, y: number) => {
      const px = x * tileWidth + (y % 2) * (tileWidth / 2) + tileWidth / 2,
        py = y * rowStep + rowStep;

      return drawn.alpha[
        (py % drawn.height) * drawn.width + (px % drawn.width)
      ];
    },
    wrong: string[] = [];

  each((x, y) => {
    if (pixel(x, y) !== (isSeen(world, x, y) ? 255 : 0)) {
      wrong.push(`${x},${y}`);
    }
  });

  expect('nothing is drawn on a tile not seen', wrong, []);
}

{
  // A picture that isn't there leaves the tile's own ground, not a hole, and is drawn once it has come.
  const world = makeWorld((x, y) => (x === 2 && y === 3 ? 'Swamp' : 'Unknown')),
    swamp = readDescriptor(
      json({ sheets: { ...corners.sheets, s: ['swamp'] } })
    );

  load('terrain/swamp/base-0');
  reloadSprites();

  class Swamp extends Landscape {
    protected override tileset(): TilesetDescriptor {
      return swamp;
    }
  }

  const canvas = softwareCanvas(1, 1),
    layer = new Swamp(
      world,
      1,
      tileset.tile,
      canvas as unknown as HTMLCanvasElement
    ),
    shown = () => {
      layer.setViewport(0, 0, WIDTH * tileWidth, HEIGHT * rowStep);
      layer.render();

      return canvas.snapshot();
    },
    only = (sprite: string, places: [number, number][]): Pixels => {
      const tile = new SoftwareCanvas(tileWidth, tileHeight),
        on = new SoftwareCanvas(WIDTH * tileWidth, HEIGHT * rowStep);

      places.forEach(([x, y]) =>
        tile.getContext().drawImage(getPreloadedImage(sprite, swamp), x, y)
      );
      tile.getContext().globalCompositeOperation = 'destination-in';
      tile
        .getContext()
        .drawImage(getPreloadedImage('terrain/swamp/base-0', swamp), 0, 0);
      on.getContext().drawImage(
        tile,
        2 * tileWidth + tileWidth / 2,
        3 * rowStep
      );

      return on.snapshot();
    },
    logged = failures.length,
    without = differences(shown(), only('terrain/swamp/base-0', [[0, 0]]));

  // The map says a sprite is missing, which here it is.
  const said = failures.splice(logged);

  // On its own, not as part of a new set, which would have every tile put together again.
  load('corners/s/0000');

  expect(
    'a picture not loaded leaves the tile’s own ground in its place, until it is',
    [
      said,
      without.length,
      differences(
        shown(),
        only('corners/s/0000', [
          [0, -tileHeight / 2],
          [tileWidth / 2, 0],
          [0, tileHeight / 2],
          [-tileWidth / 2, 0],
        ])
      ).length,
    ],
    [['Missing image: corners/s/0000.'], 0, 0]
  );
}

// --- What a tileset can say ------------------------------------------------------------------------------------------

const refused = (json: unknown): string | null => {
  try {
    validateDescriptor(json);

    return null;
  } catch (error) {
    return (error as Error).message.replace('Tileset "corners-test": ', '');
  }
};

expect(
  'a ground of corners is read, and one that cannot be drawn is refused',
  [
    json(),
    json({}, { coast: isoJson.families.coast }),
    json({ sprite: 'corners/{digits}' }),
    json({ sprite: 'corners/{sheet}/{digits}/{dir}' }),
    json({ composed: 'corners/composed' }),
    json({ sheets: { ...corners.sheets, many: Array(11).fill('coast') } }),
    json({ sheets: { ...corners.sheets, none: [] } }),
    json({ uniform: { desert: 'tgc' } }),
    json({ uniform: { desert: 'toString' } }),
    json({ water: { coast: 'coast', open: 'lake' } }),
    json({ water: { coast: 'coast' } }),
    json({ spare: true }),
    { ...json(), grid: 'hex-odd-r' },
    { ...json(), tile: { width: 64, height: 33 } },
  ].map(refused),
  [
    null,
    'families.coast is for a ground that has no corners: families.base.corners draws the coast with it.',
    'families.base.corners.sprite must have {sheet} and {digits}, so that each of its pictures has a sprite of its own.',
    'families.base.corners.sprite has {dir}, but the map fills only {sheet}, {digits} here.',
    'families.base.corners.composed must have {grounds}, so that each of its pictures has a sprite of its own.',
    'families.base.corners.sheets.many must have 10 grounds at most.',
    "families.base.corners.sheets must list each sheet's grounds.",
    'families.base.corners.uniform.desert is "tgc", which is not one of its sheets with that ground.',
    'families.base.corners.uniform.desert is "toString", which is not one of its sheets with that ground.',
    'families.base.corners.water.open is "lake", which none of its sheets has.',
    "families.base.corners.water must name the coast's ground and the open water's.",
    'families.base.corners must have a sprite, sheets, composed and water.',
    'families.base.corners is for the staggered-iso grid, not hex-odd-r.',
    'families.base.corners needs a tile an even number of px across and down.',
  ]
);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL cornerGround (${failures.length} of ${checks})\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS cornerGround (${checks} checks)\n`);
}
