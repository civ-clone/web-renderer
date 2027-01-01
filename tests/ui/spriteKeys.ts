// The map finds each sprite by its whole key (#56): `./assets/terrain/land.png` for Civ1's `terrain/land`. It used to
//  take any preloaded image whose key ended in `terrain/land.png`, which would have found another pack's sprite of the
//  same name once a second pack is kept under a prefix of its own (`./assets/<id>/`).
//
// Every sprite the map asks for is found as it was before: the same image, or the same miss. The names come from the
//  render-geometry run (what its layers asked for, and what it preloaded), from the tileset's name templates over every
//  Civ1 terrain, special and unit, from the sprites drawn by name in the layers, and from the tileset's own lists. Each
//  is looked up the old way, by the end of the key, and the new way, over everything the import stores.

// Must stay first: it gives the test a `document`.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import * as fs from 'fs';
import * as path from 'path';
import * as TerrainFeatures from '@civ-clone/civ1-world/TerrainFeatures';
import * as Terrains from '@civ-clone/civ1-world/Terrains';
import * as Units from '@civ-clone/civ1-unit/Units';
import getPreloadedImage, {
  setSprites,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import validateDescriptor, {
  expandName,
  spriteKey,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import SquareTopology from '@civ-clone/core-world/SquareTopology';
import civ1Json from '@civ-clone/ui-tileset-civ1/civ1.json';
import currentTileset from '@civ-clone/ui-assets/lib/tilesets';
import extractData from '@civ-clone/civ1-asset-extractor/extract-data.json';
import {
  citizenSprites,
  specialistSprites,
} from '@civ-clone/ui-client/lib/citizens';
import { groupIcons } from '@civ-clone/ui-assets/lib/groupIcons';
import { interfaceNames } from '@civ-clone/ui-assets/lib/interfaceArt';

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
    process.stderr.write(`FAIL spriteKeys: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

const logged: string[] = [];

console.error = (...args: unknown[]) =>
  logged.push(args.map((arg) => String(arg)).join(' '));

const civ1 = currentTileset(),
  { families, names, units, cities } = civ1,
  lower = (name: string): string => name.toLowerCase();

// What the import stores: `./assets/<path><name>.png` for every sprite the extractor cuts out
//  (Civ1's import, `tileset-civ1/lib/civ1Import.ts`), whichever list of the tileset's it is on.
const imported: string[] = [];

Object.values((extractData as any).files).forEach((definitions: any) =>
  Object.entries(definitions).forEach(([assetPath, rows]: [string, any]) =>
    rows.forEach((row: any) =>
      row.contents.forEach((sprite: any) =>
        imported.push(`./assets/${assetPath}${sprite.name}.png`)
      )
    )
  )
);

// The sprites the render-geometry run asked for, and the ones it preloaded, from `tools/sprite-keys.js`.
const harness: { asked: string[]; preloaded: string[] } = JSON.parse(
  fs.readFileSync(process.argv[2], 'utf8')
);

const civ1Name = (key: string): string | null => {
  const { prefix, ext } = civ1.storage;

  return key.startsWith(prefix) && key.endsWith(ext)
    ? key.slice(prefix.length, key.length - ext.length)
    : null;
};

expect(
  'the render-geometry run asked for sprites, each by its Civ1 key',
  [
    harness.asked.length > 0,
    harness.asked.filter((key) => civ1Name(key) === null),
  ],
  [true, []]
);

// Every name the map asks for: the templates expanded as the layers expand them.
const edges = new SquareTopology(3, 3).edgeDirections() as string[],
  all = new SquareTopology(3, 3).directions() as string[],
  combinations = (directions: string[]): string[][] =>
    new Array(1 << directions.length)
      .fill(null)
      .map((_, mask) =>
        directions.filter((direction, bit) => mask & (1 << bit))
      ),
  terrainName = (terrain: string): string =>
    names.terrain[terrain] ?? lower(terrain),
  // `Landscape`: each land terrain alone and joined to its neighbours, river mouths, roads, railroads, specials (and
  //  Forest's doe), the hut, the base squares, the coast and the improvements; `Fog`; `renderUnit`; `Cities` and
  //  `unitActionIcon`; `Yields`; `CityNames`' disorder icon.
  templated = [
    ...Object.keys(Terrains)
      .filter((terrain) => !families.terrain.skip!.includes(terrain))
      .flatMap((terrain) =>
        combinations(edges).map((directions) =>
          directions.length === 0
            ? expandName(families.terrain.isolated as string, {
                terrain: terrainName(terrain),
              })
            : expandName(families.terrain.sprite, {
                terrain: terrainName(terrain),
                dirs: directions.join(families.terrain.join!),
              })
        )
      ),
    // A terrain a unit's action leaves, as `unitActionIcon` draws it.
    ...Object.keys(Terrains).map((terrain) => `terrain/${lower(terrain)}`),
    ...edges.map((dir) => expandName(families.riverMouth.sprite, { dir })),
    ...edges.map((dir) => expandName(families.fog!.sprite, { dir })),
    ...all.map((dir) => expandName(families.road.sprite, { dir })),
    ...all.map((dir) => expandName(families.railroad.sprite, { dir })),
    ...Object.keys(TerrainFeatures).map((special) =>
      expandName(families.special.sprite, { special: lower(special) })
    ),
    ...Object.values(names.special).map((special) =>
      expandName(families.special.sprite, { special })
    ),
    ...Object.keys(Units).map((unit) =>
      expandName(units.sprite, { unit: names.unit[unit] ?? lower(unit) })
    ),
    families.base.land,
    families.base.ocean,
    families.coast!.strip!.sprite,
    families.irrigation.sprite,
    families.mine.sprite,
    families.pollution.sprite,
    families.hut.sprite,
    units.fortified!,
    cities.sprite,
    ...['Food', 'Production', 'Trade'].map((yieldName) =>
      lower(`city/${yieldName}`)
    ),
    'city/people_unhappy_m',
  ],
  // And names that are not sprites, which both ways miss: a unit from a plugin, a join Ocean is never drawn with, fog
  //  on a corner, and the render-geometry run's own plain square.
  absent = ['units/warship', 'terrain/ocean_n', 'map/fog_ne', 'map/plain'],
  asked = [
    ...new Set([
      ...harness.asked.map((key) => civ1Name(key)!),
      ...harness.preloaded,
      ...templated,
      ...civ1.assets.required,
      ...civ1.assets.optional,
      ...absent,
    ]),
  ].sort();

const container = (keys: string[]): HTMLElement => {
  const element = document.createElement('div');

  keys.forEach((key) => {
    const image = document.createElement('img');

    image.setAttribute('data-path', key);
    element.append(image);
  });

  return element as unknown as HTMLElement;
};

// The sprites `AssetStore.load` would decode from `preload`'s images, by their keys (#730).
const load = (preload: HTMLElement): void =>
  setSprites(
    new Map(
      [...preload.children].map((image): [string, CanvasImageSource] => [
        image.getAttribute('data-path')!,
        image as unknown as CanvasImageSource,
      ])
    )
  );

const keyOf = (image: unknown): string | null =>
  image instanceof (globalThis as any).HTMLImageElement
    ? (image as HTMLImageElement).getAttribute('data-path')
    : null;

// The old way: the first image whose key ends in the name (`[data-path$="…"]`).
const before = (preload: HTMLElement, name: string): string | null =>
  keyOf(preload.querySelector(`[data-path$="${name}.png"]`));

// The new way, through the map's own lookup: for the current tileset, or for `tileset`.
const after = (
  name: string,
  tileset?: ReturnType<typeof currentTileset>
): string | null =>
  keyOf(
    tileset === undefined
      ? getPreloadedImage(name)
      : getPreloadedImage(name, tileset)
  );

// Everything the import stores, loaded before the map looks.
const civ1Preload = container(imported),
  results = (preload: HTMLElement) =>
    asked.map((name) => [name, before(preload, name), after(name)]);

load(civ1Preload);

const indexed = results(civ1Preload);

// Asked for again, each missing sprite is not reported again.
absent.forEach((name) => [after(name), after(name)]);

const reported = logged.splice(0),
  differing = (rows: (string | null)[][]) =>
    rows.filter(([, old, now]) => old !== now),
  count = (rows: (string | null)[][], found: boolean) =>
    rows.filter(([, old]) => (old !== null) === found).length;

expect(
  'every sprite the map asks for is found as it was: the same image, or the same miss',
  differing(indexed),
  []
);
expect(
  'which is every sprite the import stores, each by its own key, and none of the names that are not sprites',
  [
    asked.length,
    count(indexed, true),
    count(indexed, false),
    indexed
      .filter(([, , now]) => now !== null)
      .every(([name, , now]) => now === spriteKey(civ1, name!)),
    indexed.filter(([, , now]) => now === null).map(([name]) => name),
  ],
  [
    imported.length + absent.length,
    imported.length,
    absent.length,
    true,
    [...absent].sort(),
  ]
);
expect(
  'the render-geometry run and the templates ask only for sprites the import stores, and the plain square',
  [
    ...new Set([
      ...harness.asked.map((key) => civ1Name(key)!),
      ...harness.preloaded,
      ...templated,
    ]),
  ].filter((name) => !imported.includes(spriteKey(civ1, name))),
  ['map/plain']
);
expect(
  'a missing sprite is reported once, not on every lookup',
  reported,
  absent.map((name) => `Missing image: ${name}.`).sort()
);
expect(
  "only a name the map never asks for, the end of a sprite's key, was found before and is not now",
  [before(civ1Preload, 'land'), after('land')],
  ['./assets/terrain/land.png', null]
);

// A miss is not kept: a sprite a later load brings is found.
logged.length = 0;

load(container([]));

const missed = [after('units/settlers'), after('units/settlers')];

load(container(['./assets/units/settlers.png']));

expect(
  'a sprite missing from one load is reported once, and found once a load brings it',
  [missed, after('units/settlers'), logged],
  [
    [null, null],
    './assets/units/settlers.png',
    ['Missing image: units/settlers.'],
  ]
);

// A second pack, kept under its own prefix, with the same names as Civ1's and one of its own, preloaded first.
const other = validateDescriptor({
    ...JSON.parse(JSON.stringify(civ1Json)),
    id: 'other',
    storage: { prefix: './assets/other/', ext: '.png' },
  }),
  bothKeys = [
    ...imported.map((key) => key.replace('./assets/', './assets/other/')),
    './assets/other/terrain/x.png',
    ...imported,
  ],
  sprites = asked.filter((name) => !absent.includes(name)),
  bothIndexed = container(bothKeys);

expect(
  "by the end of the key, Civ1's sprites would have been the other pack's",
  [
    sprites.filter(
      (name) => before(bothIndexed, name) !== spriteKey(other, name)
    ),
    before(bothIndexed, 'terrain/x'),
  ],
  [[], './assets/other/terrain/x.png']
);

// Found by the whole key once both are loaded.
const twoPacks = (when: string): void => {
  expect(
    `by the whole key, Civ1's sprites are Civ1's, and the other pack's its own (${when})`,
    [
      sprites.filter((name) => after(name) !== spriteKey(civ1, name)),
      sprites.filter((name) => after(name, other) !== spriteKey(other, name)),
    ],
    [[], []]
  );
  expect(
    `a sprite only the other pack has is not taken for Civ1's (${when})`,
    [after('terrain/x'), after('terrain/x', other)],
    [null, './assets/other/terrain/x.png']
  );
};

load(bothIndexed);
twoPacks('loaded');

// The renderer's own source files.
const sources = (directory: string): string[] =>
  fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? sources(path.join(directory, entry.name))
        : /\.ts$/.test(entry.name)
        ? [path.join(directory, entry.name)]
        : []
    );

// The page's own code: `src/js` and the frontend's packages (#825). A package's `node_modules` holds only links, which
//  aren't followed.
const frontendSources = (): string[] => [
  ...sources(path.resolve('src/js')),
  ...sources(path.resolve('packages')),
];

// Outside the map, the yield icons, the citizens, the cursor and the action panels are asked for by the interface's
//  names too (#728, #1063), so the theme's art is shown, whoever's it is. Every name they use is one of the interface's
//  (`interfaceNames`): those the lists give, and those written out as `interfaceSpriteKey('city/bulb')`, or as
//  `spriteKey(currentTileset(), 'city/bulb')` by a call that slipped back to Civ1's.
const tilesetSprites = interfaceNames.map(({ name }) => name),
  writtenOut = frontendSources().flatMap((file) =>
    [
      ...fs
        .readFileSync(file, 'utf8')
        .matchAll(
          /(?:interfaceSpriteKey\(|spriteKey\(\s*currentTileset\(\),)\s*'([^']+)'/g
        ),
    ].map(([, name]) => name)
  ),
  uiSprites = [
    ...Object.values(groupIcons),
    ...citizenSprites(['happy', 'content', 'unhappy'], 'Rome'),
    ...citizenSprites(['happy', 'content', 'unhappy'], 'Babylon'),
    ...specialistSprites(
      ['TaxCollector', 'Scientist', 'Entertainer'],
      0,
      'Rome'
    ).flat(),
    ...specialistSprites(
      ['TaxCollector', 'Scientist', 'Entertainer'],
      0,
      'Babylon'
    ).flat(),
    ...writtenOut,
  ];

expect(
  'the sprites written out by name are found (the cursor and the action panels)',
  writtenOut.length >= 8,
  true
);
expect(
  "every sprite the UI asks for by name is one of the interface's",
  uiSprites.filter((name) => !tilesetSprites.includes(name)),
  []
);

// And nothing builds Civ1's key by hand (`'./assets/city/food.png'`), which finds Civ1's sprite under any tileset.
//  Civ1's import is the exception: it stores what it extracts under the extractor's own paths. So is where Civ2's pack
//  says where its sprites are kept (#97), as civ1.json does Civ1's.
const handBuilt = frontendSources()
  .filter(
    (file) =>
      !file.endsWith(path.join('tileset-civ1', 'lib', 'civ1Import.ts')) &&
      !file.endsWith(path.join('assets', 'lib', 'packs.ts'))
  )
  .flatMap((file) =>
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map((line, index) => ({ line, at: `${file}:${index + 1}` }))
      .filter(
        ({ line }) =>
          !/^\s*(\/\/|\*|\/\*)/.test(line) && /['"`]\.\/assets\//.test(line)
      )
      .map(({ at }) => path.relative(process.cwd(), at))
  );

expect('no sprite key is built by hand', handBuilt, []);

// A record keeps its sprite as a PNG `blob` since #730, and only an import from before that has a data URI: the
//  interface asks the store for a URL (`spriteURL`, `shownAtURL`) rather than reading a record's `uri`. Only the store,
//  which turns an old one into a blob, and the import, which turns the extractor's, read it.
const readsUri = frontendSources()
  .filter(
    (file) =>
      !file.endsWith('AssetStore.ts') &&
      !file.endsWith(path.join('tileset-civ1', 'lib', 'civ1Import.ts'))
  )
  .filter((file) => /\.uri\b/.test(fs.readFileSync(file, 'utf8')))
  .map((file) => path.relative(process.cwd(), file));

expect("no part of the interface reads a record's uri", readsUri, []);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL spriteKeys (${failures.length} of ${checks} checks)\n  ${failures
      .slice(0, 20)
      .join('\n  ')}\n`
  );
  process.exit(1);
}

console.log(
  `PASS spriteKeys (${checks} checks: ${asked.length} sprite names, ${
    harness.asked.length
  } asked for by the render-geometry run, ${count(
    indexed,
    true
  )} found and ${count(indexed, false)} missed the same way before and after)`
);
