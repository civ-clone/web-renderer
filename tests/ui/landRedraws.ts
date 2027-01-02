// What the land's layers draw again when tiles are updated (#1236). A tile is updated whenever anything on it changes, a
//  unit moving over it for one, and its land is mostly what it was: then `Landscape` and `Fog` leave it alone. Whatever
//  they leave has to be right, so random play, with updates that come late and scrolling between, is compared pixel by
//  pixel with a layer drawn from nothing, on each grid.

// Must stay first: it gives the layers a `document` to draw with.
import { FakeImage } from './lib/fakeCanvas';
import './lib/grids';
import './lib/artPacks';

import Fog from '@civ-clone/ui-map/components/Map/Fog';
import Landscape from '@civ-clone/ui-map/components/Map/Landscape';
import { Tile } from '@civ-clone/ui-protocol/types';
import World from '@civ-clone/ui-client/lib/World';
import { mapTileset } from '@civ-clone/ui-assets/lib/tilesets';
import { tileLooks } from '@civ-clone/ui-client/lib/drawnTile';
import tileLookOfCiv4 from '@civ-clone/ui-page-civ4/tileLook';
import { setSprites } from '@civ-clone/ui-assets/lib/getPreloadedImage';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL landRedraws: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const hash = (text: string, from = 7): number => {
  let value = from;

  for (let index = 0; index < text.length; index++) {
    value = (Math.imul(value, 31) + text.charCodeAt(index)) | 0;
  }

  return value;
};

// Every sprite there could be, each by its own name: small enough to stay in its tile wherever its anchor puts it.
class AnySprite extends Map<string, CanvasImageSource> {
  constructor(readonly pack: string) {
    super();
  }

  has(): boolean {
    return true;
  }

  get(key: string): CanvasImageSource {
    const size = /special|terrain\/(oil|gold|hut|shield)|hut/.test(key) ? 2 : 8;

    return new FakeImage(
      `${this.pack}:${key}`,
      size,
      size
    ) as unknown as CanvasImageSource;
  }
}

let packs = 0;

// Another pack each time, none of whose sprites look like the last one's.
const loadSprites = (): void => setSprites(new AnySprite(`pack ${++packs}`));

loadSprites();

// A canvas of numbers. Each pixel is made of everything drawn there since it was cleared, in order, so a sprite left
//  out, drawn twice or drawn in another order shows, as it would where sprites are partly see-through.
const pixelCanvas = (width: number, height: number) => {
  let pixels = new Int32Array(width * height),
    clip = [0, 0, width, height],
    path = [0, 0, 0, 0],
    draws = 0;

  const kept: number[][] = [],
    fill = ([x, y, w, h]: number[], value: (now: number) => number): void => {
      const left = Math.max(clip[0]!, Math.floor(x!)),
        top = Math.max(clip[1]!, Math.floor(y!)),
        right = Math.min(clip[2]!, Math.ceil(x! + w!)),
        bottom = Math.min(clip[3]!, Math.ceil(y! + h!));

      for (let row = top; row < bottom; row++) {
        for (let column = left; column < right; column++) {
          pixels[row * width + column] = value(pixels[row * width + column]!);
        }
      }
    },
    canvas = { width, height, getContext: () => context } as any,
    context: { [key: string]: any } = {
      save: () => kept.push(clip),
      restore: () => (clip = kept.pop()!),
      beginPath: () => (path = [0, 0, 0, 0]),
      rect: (...box: number[]) => (path = box),
      clip: () => {
        const [x, y, w, h] = path as [number, number, number, number];

        clip = [
          Math.max(clip[0]!, x),
          Math.max(clip[1]!, y),
          Math.min(clip[2]!, x + w),
          Math.min(clip[3]!, y + h),
        ];
      },
      clearRect: (...box: number[]) => fill(box, () => 0),
      fill: () => {
        draws++;
        fill(path, (now) => hash(String(context.fillStyle), now + 1));
      },
      drawImage: (image: any, x: number, y: number, w: number, h: number) => {
        // The canvas moved over itself, as a scroll does.
        if (image === canvas) {
          const before = pixels;

          pixels = new Int32Array(width * height);

          for (let row = 0; row < height; row++) {
            for (let column = 0; column < width; column++) {
              const [fromX, fromY] = [column - x, row - y];

              if (fromX >= 0 && fromY >= 0 && fromX < width && fromY < height) {
                pixels[row * width + column] = before[fromY * width + fromX]!;
              }
            }
          }

          return;
        }

        draws++;
        fill([x, y, w, h], (now) => hash(image.path, now + 1));
      },
    };

  return { canvas, draws: () => draws, pixels: () => pixels };
};

let failing: string | null = null,
  // How many more times it fails.
  timesLeft = Infinity;

// The coast is put together on a canvas of its own, which isn't what is looked at here: a picture named for its pieces.
const testable = <T extends new (...args: any[]) => Landscape | Fog>(
  Layer: T
) =>
  class extends (Layer as any) {
    drawCoast(art: object, offsetX: number, offsetY: number): void {
      this.putImage(new FakeImage(JSON.stringify(art), 8, 8), offsetX, offsetY);
    }

    drawImage(path: string, ...rest: any[]): void {
      if (path === failing && timesLeft-- > 0) {
        throw new Error(`${path} can't be drawn`);
      }

      super.drawImage(path, ...rest);
    }
  } as unknown as T;

const layers = { Landscape: testable(Landscape), Fog: testable(Fog) },
  grids = ['square', 'staggered-iso', 'hex-odd-r'] as const;

let seed = 1;

const random = (): number =>
    (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000,
  upTo = (count: number): number => Math.floor(random() * count),
  oneOf = <T>(values: readonly T[]): T => values[upTo(values.length)]!;

const land = (): object => {
    const terrain = oneOf([
        'Grassland',
        'Grassland',
        'Hills',
        'Forest',
        'Ocean',
        'Ocean',
        'Unknown',
      ]),
      isWater = terrain === 'Ocean';

    return {
      terrain: {
        _: terrain,
        features:
          !isWater && terrain !== 'Unknown' && random() < 0.2
            ? [{ _: oneOf(['Shield', 'River']) }]
            : [],
      },
      isWater,
      isLand: !isWater && terrain !== 'Unknown',
      isCoast: isWater,
      goodyHut: random() < 0.05 ? {} : null,
      improvements: ['Road', 'Railroad', 'Irrigation', 'Mine']
        .filter(() => !isWater && random() < 0.2)
        .map((_) => ({ _ })),
    };
  },
  worldOf = (
    topologyId: string,
    [width, height]: readonly [number, number] = [12, 12],
    wraps: boolean = true
  ): World => {
    const tiles: object[] = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        tiles.push({ x, y, city: null, units: [], yields: [], ...land() });
      }
    }

    return new World({
      width,
      height,
      tiles,
      topologyId,
      wrapsX: wraps,
      wrapsY: wraps,
    } as any);
  },
  drawn = (
    name: keyof typeof layers,
    world: World,
    [x, y]: [number, number],
    [width, height]: [number, number] = [260, 200]
  ) => {
    const canvas = pixelCanvas(width, height),
      layer = new layers[name](
        world,
        2,
        mapTileset(world.topologyId()).tile,
        canvas.canvas
      );

    layer.setViewport(x, y, width, height);
    layer.render();
    layer.clearDirty();

    return { layer, ...canvas };
  },
  wrong = (
    name: keyof typeof layers,
    world: World,
    at: [number, number],
    pixels: Int32Array,
    size?: [number, number]
  ): number => {
    const fresh = drawn(name, world, at, size).pixels();

    return pixels.reduce(
      (count, pixel, index) => (pixel === fresh[index] ? count : count + 1),
      0
    );
  };

const { error } = console;

(Object.keys(layers) as (keyof typeof layers)[]).forEach((name) =>
  grids.forEach((grid) => {
    // Random play. A tile changes before its update comes, some updates come late, and the map scrolls between.
    let bad = 0;

    for (let run = 1; run <= 40; run++) {
      seed = run * 7919 + 1;

      // Mostly a world bigger than the canvas; one so small that its tiles land there several times over; and one with
      //  edges.
      const world = worldOf(
          grid,
          run % 4 === 0 ? [4, 4] : [12, 12],
          run % 4 !== 1
        ),
        tiles = world.tiles(),
        at: [number, number] = [upTo(200), upTo(200)],
        { layer, pixels } = drawn(name, world, at),
        waiting = new Set<Tile>(),
        before = new Map<Tile, object>();

      for (let step = 0; step < 40; step++) {
        const what = random(),
          tile = oneOf(tiles);

        if (what < 0.4) {
          const { terrain, isWater, isLand, isCoast, goodyHut, improvements } =
            tile;

          before.set(tile, {
            terrain,
            isWater,
            isLand,
            isCoast,
            goodyHut,
            improvements,
          });
          Object.assign(tile, land());
          waiting.add(tile);
        } else if (what < 0.5 && before.size > 0) {
          // Back as it was, perhaps before anything was told it had changed.
          const [changed, was] = oneOf([...before]);

          Object.assign(changed, was);
          waiting.add(changed);
        } else if (what < 0.6) {
          waiting.add(tile);
        } else if (what < 0.8) {
          at[0] += upTo(161) - 80;
          at[1] += upTo(121) - 60;
          layer.setViewport(at[0], at[1], 260, 200);
        } else {
          const told = [...waiting].filter(() => random() < 0.7);

          told.forEach((tile) => waiting.delete(tile));
          layer.update(told);
        }
      }

      layer.update([...waiting]);

      if (wrong(name, world, at, pixels()) > 0) {
        bad++;
      }
    }

    expect(`${name}, ${grid}: games not drawn as from nothing, of 40`, bad, 0);

    // Something else on the tiles changed, on a world that goes round and on one with edges.
    [true, false].forEach((wraps) => {
      seed = 5;

      const world = worldOf(grid, [12, 12], wraps),
        { layer, draws } = drawn(name, world, [0, 0]),
        drew = draws();

      world.tiles().forEach((tile) => Object.assign(tile, { units: [{}] }));
      layer.update(world.tiles());

      expect(
        `${name}, ${grid}${
          wraps ? '' : ' with edges'
        }: tiles whose land is as it was aren't drawn, or composited, again`,
        [draws() - drew, layer.dirtyRects().length],
        [0, 0]
      );
    });

    seed = 5;

    const world = worldOf(grid),
      { layer, pixels } = drawn(name, world, [0, 0]);

    // Other sprites by the same names.
    loadSprites();

    // Civ2's tileset, the isometric map's, has no fog to look different.
    if (name === 'Landscape' || mapTileset(grid).families.fog !== undefined) {
      expect(
        `${name}, ${grid}: other sprites by the same names look different`,
        wrong(name, world, [0, 0], pixels()) > 0,
        true
      );
    }

    layer.update(world.tiles());

    expect(
      `${name}, ${grid}: every tile updated is drawn from the sprites loaded since`,
      wrong(name, world, [0, 0], pixels()),
      0
    );
  })
);

// Where a game puts its land together otherwise than the map does (`tileLooks`), each tile and its neighbours are drawn
//  as it has them, and drawn again when what covers one goes.
grids.forEach((grid) => {
  seed = 11;

  const features = (...names: string[]) => names.map((_) => ({ _ })),
    ours = worldOf(grid),
    theirs = worldOf(grid),
    each = (
      terrain: (x: number, y: number) => object,
      world: World,
      tiles = world.tiles()
    ): void =>
      tiles.forEach((tile) =>
        Object.assign(tile, {
          terrain: terrain(tile.x, tile.y),
          isWater: false,
          isLand: true,
          isCoast: false,
          goodyHut: null,
          improvements: [],
        })
      ),
    wooded = (x: number, y: number): boolean => (x * 7 + y * 3) % 5 < 3;

  each(
    (x, y) => ({
      _: 'Plains',
      features: wooded(x, y) ? features('Hill', 'Forest') : features('Hill'),
    }),
    ours
  );
  each(
    (x, y) => ({ _: wooded(x, y) ? 'Forest' : 'Hills', features: [] }),
    theirs
  );

  const stop = tileLooks.register('civ4', tileLookOfCiv4),
    { layer, pixels } = drawn('Landscape', ours, [0, 0]),
    as = (world: World): number => wrong('Landscape', world, [0, 0], pixels());

  expect(
    `${grid}: wooded hills are drawn as woods, and bare as hills`,
    as(theirs),
    0
  );

  const cleared = ours.get(2, 2);

  each(() => ({ _: 'Plains', features: features('Hill') }), ours, [cleared]);
  each(() => ({ _: 'Hills', features: [] }), theirs, [theirs.get(2, 2)]);
  layer.update([cleared]);

  expect(`${grid}: and a wood cleared is drawn as its hill`, as(theirs), 0);

  stop();

  expect(`${grid}: which they aren't without it`, as(ours) > 0, true);
});

// One that couldn't be drawn is tried again by its next update, though its land hasn't changed since.
grids.forEach((grid) => {
  seed = 9;

  const world = worldOf(grid);

  // The only mine there is, as any other the redraw reaches would be missing its part too.
  world.tiles().forEach((tile) => Object.assign(tile, { improvements: [] }));

  const { layer, pixels } = drawn('Landscape', world, [0, 0]),
    tile = world.get(2, 2);

  Object.assign(tile, land(), {
    terrain: { _: 'Grassland', features: [] },
    isWater: false,
    isLand: true,
    isCoast: false,
    improvements: [{ _: 'Mine' }],
  });

  failing = mapTileset(grid).families.mine.sprite;
  timesLeft = Infinity;
  console.error = () => {};
  layer.update([tile]);
  failing = null;
  console.error = error;

  expect(
    `${grid}: a mine that can't be drawn is missing`,
    wrong('Landscape', world, [0, 0], pixels()) > 0,
    true
  );

  layer.update([tile]);

  expect(
    `${grid}: and is there after the next update`,
    wrong('Landscape', world, [0, 0], pixels()),
    0
  );
});

// So is one drawn at several places, that failed at only the first of them, or the first few: some are off the
//  canvas, which is big enough here for the hexes' to be on it more than once.
grids.forEach((grid) => {
  seed = 11;

  const world = worldOf(grid, [4, 4]),
    size: [number, number] = [520, 400];

  world.tiles().forEach((tile) => Object.assign(tile, { improvements: [] }));

  const tile = world.get(2, 2),
    mined = {
      terrain: { _: 'Grassland', features: [] },
      isWater: false,
      isLand: true,
      isCoast: false,
      goodyHut: null,
      improvements: [{ _: 'Mine' }],
    };

  (['an update', 'a full redraw'] as const).forEach((how) => {
    const missing: number[] = [],
      left: number[] = [];

    for (let times = 1; times <= 12; times++) {
      Object.assign(tile, mined, { improvements: [] });

      const { layer, pixels } = drawn('Landscape', world, [0, 0], size);

      Object.assign(tile, mined);
      failing = mapTileset(grid).families.mine.sprite;
      timesLeft = times;
      console.error = () => {};

      if (how === 'an update') {
        layer.update([tile]);
      } else {
        layer.render();
      }

      failing = null;
      console.error = error;
      missing.push(wrong('Landscape', world, [0, 0], pixels(), size));

      layer.update([tile]);
      left.push(wrong('Landscape', world, [0, 0], pixels(), size));
    }

    expect(
      `${grid}: a mine is missing from some of its places after ${how}`,
      missing.some((count) => count > 0),
      true
    );
    expect(
      `${grid}: and is in all of them after the next update, after ${how}`,
      left.filter((count) => count > 0),
      []
    );
  });
});

// And one whose land is what it was, that failed as a scroll brought it back: it was drawn whole before, and isn't now.
grids.forEach((grid) => {
  seed = 13;

  const world = worldOf(grid);

  world.tiles().forEach((tile) => Object.assign(tile, { improvements: [] }));

  const tile = world.get(1, 2);

  Object.assign(tile, {
    terrain: { _: 'Grassland', features: [] },
    isWater: false,
    isLand: true,
    isCoast: false,
    improvements: [{ _: 'Mine' }],
  });

  const { layer, pixels } = drawn('Landscape', world, [0, 0]);

  layer.setViewport(180, 0, 260, 200);
  failing = mapTileset(grid).families.mine.sprite;
  timesLeft = Infinity;
  console.error = () => {};
  layer.setViewport(0, 0, 260, 200);
  failing = null;
  console.error = error;

  expect(
    `${grid}: a mine that couldn't be drawn as the map scrolled is missing`,
    wrong('Landscape', world, [0, 0], pixels()) > 0,
    true
  );

  layer.update([tile]);

  expect(
    `${grid}: and is there after the next update, its land as it was`,
    wrong('Landscape', world, [0, 0], pixels()),
    0
  );
});

finished = true;

if (failures.length > 0) {
  console.error(`FAIL landRedraws\n  ${failures.join('\n  ')}`);
  process.exitCode = 1;
} else {
  console.log(`PASS landRedraws (${checks} checks)`);
}
