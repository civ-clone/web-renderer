// Importing Civilization III's art (#2548) from the folder it's installed in: the sheets and animations found there are
//  cut up and kept under the names the map asks for. Every file here is made up: no Civilization III art is needed.

// Must stay first: modules read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import '@civ-clone/ui-tileset-civ1';
import {
  cutAll,
  civ3Import,
  flag,
  flagAnchor,
  metadataOf,
  oneWay,
  placed,
  withFixedColours,
} from '../../packages/tileset-civ3/lib/civ3Import';
import { flc, pcx } from './lib/civ3Files';
import {
  buildingPictures,
  interfaceKeptAs,
  interfaceSheets,
} from '../../packages/tileset-civ3/lib/interfaceSheets';
import landNotHeld from '@civ-clone/ui-client/lib/landNotHeld';
import { keptAs, unitKeptAs } from '../../packages/tileset-civ3/lib/names';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import ImportAssetsWindow from '@civ-clone/ui-menus/components/ImportAssetsWindow';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import {
  bundledTilesets,
  registerTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import civ3 from '../../packages/tileset-civ3/civ3.json';
import extractData from '@civ-clone/civ3-asset-extractor/extract-data.json';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';
import { isExplainedError } from '@civ-clone/ui-assets/lib/packImports';
import { unitBox } from '@civ-clone/ui-hud/components/Unit';
import validateDescriptor, {
  readDescriptor,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import citySprite from '@civ-clone/ui-assets/lib/citySprite';
import {
  replacementColours,
  shaded,
} from '@civ-clone/ui-assets/lib/renderUnit';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ3Import: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const expect = (what: string, actual: unknown, expected: unknown): void => {
  const [was, wanted] = [actual, expected].map((value) =>
    JSON.stringify(value)
  );

  checks++;

  if (was !== wanted) {
    failures.push(`${what}: ${was}, not ${wanted}`);
  }
};

type Bytes = Uint8Array<ArrayBuffer> | string;

const files: {
    [file: string]: { optional?: boolean; grids: { [key: string]: any }[] };
  } = extractData.files,
  grounds = Object.keys(files).filter((file) => files[file]!.optional !== true),
  CELL = [128, 64] as const,
  // A cell's number, from 1, as the colour it's drawn in.
  ground = pcx(
    CELL[0] * 9,
    CELL[1] * 9,
    (x, y) => 1 + Math.floor(x / CELL[0]) + 9 * Math.floor(y / CELL[1])
  ),
  chosen = (path: string, bytes: Bytes): File => {
    const file = new File([bytes], path.split('/').pop()!);

    Object.defineProperty(file, 'webkitRelativePath', { value: path });

    return file;
  },
  folder = (more: { [path: string]: Bytes } = {}, without?: string): File[] =>
    [
      ...grounds
        .filter((file) => file !== without)
        .map((file): [string, Bytes] => [file, ground]),
      ...Object.entries(more),
    ].map(([path, bytes]) => chosen(`Civ3/${path}`, bytes)),
  options = { progress: (): void => {}, wanted: (): boolean => true },
  pixel = (
    { width, data }: { width: number; data: ArrayLike<number> },
    x: number,
    y: number
  ): number[] =>
    Array.from({ length: 4 }, (_, i) => data[(y * width + x) * 4 + i]!);

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('../../src/js/translations');
  await import('../../packages/tileset-civ3/translations/en');

  // Nothing registers it where the page's address doesn't ask for Civilization III.
  await import('@civ-clone/ui-tileset-civ3');
  expect(
    'it is not there unless the address asks for it',
    bundledTilesets().some(({ id }) => id === civ3.id),
    false
  );

  // A folder without all of the ground.
  expect(
    'a sheet of ground missing is named',
    await cutAll(folder({}, grounds[1]), options).then(
      () => 'imported',
      ({ message }: Error) => message.includes(grounds[1]!.split('/').pop()!)
    ),
    true
  );

  // Each is all the window shows, so it is told as it is, slashes and all.
  const told = (wrong: Parameters<typeof folder>) =>
    cutAll(folder(...wrong), options).then(
      () => 'imported',
      (error: unknown) => isExplainedError(error) && error.message
    );

  expect(
    'what is wrong with a folder, or a sheet of the ground, in the player’s words',
    [await told([{}, grounds[1]]), await told([{ [grounds[1]!]: 'no' }])],
    [
      `That folder doesn’t have all of Civilization III’s ground in it. Missing: ${grounds[1]}.`,
      `Civ3/${grounds[1]} can’t be read, so nothing was imported. Check that it is the file that came with the game, and try again.`,
    ]
  );
  expect(
    'nothing is cut once it isn’t wanted',
    await cutAll(folder(), { ...options, wanted: () => false }),
    []
  );

  // The city screen's sheets, each cell in a colour of its own, and the fog's, from black to white.
  const cells = (
      width: number,
      height: number,
      across: number,
      down: number,
      left = 0
    ) =>
      pcx(
        width,
        height,
        (x, y) =>
          1 +
          ((Math.floor((x - left) / across) + 10 * Math.floor(y / down)) % 250)
      ),
    screenArt = await cutAll(
      folder({
        'Art/SmallHeads/popHeads.pcx': cells(500, 1050, 50, 50),
        'Art/city screen/CityIcons.pcx': cells(776, 32, 31, 32),
        'Art/city screen/buildings-small.pcx': cells(448, 3000, 448, 33),
        'Art/Terrain/FogOfWar.pcx': pcx(
          1152,
          576,
          (x) => (x % 128 < 64 ? 0 : 200),
          (index) => [index, index, index]
        ),
      }),
      options
    ),
    keptUnder = (start: string) =>
      screenArt.filter(({ name }) => name.startsWith(start)),
    first = (name: string) => screenArt.find((sprite) => sprite.name === name)!;

  expect(
    'the city screen’s people, icons, buildings and the edge of what’s seen are kept',
    [
      keptUnder('people/').length,
      keptUnder('icons/').length,
      keptUnder('buildings/').length,
      keptUnder('map/fog/')
        .map(({ name }) => name.slice(8))
        .sort(),
    ],
    [
      4 * (4 * 2 * 5 + 5 * 2),
      7,
      buildingPictures.length,
      ['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'unseen', 'w'],
    ]
  );
  expect(
    'a face is cut from its age, its mood and its column',
    [
      pixel(first('people/ancient/content-male'), 0, 0)[0],
      pixel(first('people/renaissance/unhappy-female'), 0, 0)[0],
      pixel(first('people/modern/policeman-female'), 0, 0)[0],
      pixel(first('people/ancient/asian/content-male'), 0, 0)[0],
      pixel(first('people/renaissance/american/unhappy-female'), 0, 0)[0],
    ],
    [2, 1 + 70 + 6, 1 + 190 + 8, 1 + 4, 1 + 70 + 5]
  );
  const before = await cutAll(
    folder({ 'Art/SmallHeads/popHeads.pcx': cells(500, 1000, 50, 50) }),
    options
  );

  expect(
    'the original game’s faces are kept too, which have only the first three specialists',
    [
      before.filter(({ name }) => name.startsWith('people/')).length,
      before.some(({ name }) => name.includes('policeman')),
    ],
    [4 * (4 * 2 * 5 + 3 * 2), false]
  );
  expect(
    'an icon is kept without the room round it',
    [first('icons/shield').width, first('icons/shield').height],
    [24, 24]
  );
  expect(
    'the edge of what’s seen is black, as see-through as it was light',
    [0, 100].map((x) => pixel(first('map/fog/n'), x, 32)),
    [
      [0, 0, 0, 255],
      [0, 0, 0, 55],
    ]
  );
  expect(
    'each of them is one the set lists',
    Object.keys(interfaceSheets).length > 0 &&
      [...keptUnder('people/'), ...keptUnder('buildings/')].every(({ name }) =>
        (civ3.assets.optional as string[]).includes(name)
      ),
    true
  );
  expect(
    'the extractor’s own pictures are left to it',
    interfaceKeptAs({ name: 'icons/units/3' }),
    null
  );

  const rome = { id: 'rome', civilization: { _: 'Roman' } },
    zulu = { id: 'zulu', civilization: { _: 'Zulu' } },
    land = (id: string, x: number, holder: unknown) => ({
      id,
      x,
      y: 0,
      holder,
    });

  expect(
    'a city can’t work land its civilization doesn’t hold, and is told who does, if they’ve met',
    landNotHeld({
      player: rome,
      tile: { id: 'centre' },
      tiles: [
        land('centre', 0, null),
        land('own', 1, rome),
        land('theirs', 2, zulu),
        land('free', 3, null),
        { ...land('stranger’s', 4, zulu), holderMet: false },
        { id: 'unseen', x: 5, y: 0 },
      ],
    } as any),
    [
      { x: 2, y: 0, reason: 'inside the borders of the Zulus' },
      { x: 3, y: 0, reason: 'outside the city’s borders' },
      {
        x: 4,
        y: 0,
        reason: 'inside the borders of a civilization you haven’t met',
      },
    ]
  );

  const warned: unknown[] = [],
    { warn } = console;

  console.warn = (message: unknown) => warned.push(message);

  const cut = await cutAll(
    folder({
      'Art/Terrain/xhills.pcx': 'not a picture',
      'Art/Units/Palettes/ntp00.pcx': pcx(
        1,
        1,
        () => 0,
        (index) => [index, 99, 99]
      ),
      'Art/Units/Warrior/Warrior.ini':
        '[Animations]\r\nDEFAULT=WarriorDefault.flc\r\n',
      // The third way it faces is all in the 18th colour of a player's, which is nobody's own, and the rest in the 1st.
      'Art/Units/Warrior/WarriorDefault.flc': flc(20, 10, 8, (direction) =>
        direction === 2 ? 17 : 0
      ),
      'Art/Units/Spearman/Spearman.ini': '[Animations]\r\n',
      'Art/Units/Nobody/Nobody.ini':
        '[Animations]\r\nDEFAULT=NobodyDefault.flc\r\n',
    }),
    options
  ).finally(() => {
    console.warn = warn;
  });

  const named = new Map(cut.map((sprite) => [sprite.name, sprite])),
    warrior = named.get('units/warrior');

  expect(
    'a damaged file, and a unit with no picture, cost only their own',
    warned.length,
    2
  );
  expect(
    'all the ground is cut, and what is made of it',
    civ3.assets.required.filter((name) => !named.has(name)),
    []
  );
  expect(
    'nothing is kept that the map doesn’t ask for',
    cut
      .map(({ name }) => name)
      .filter(
        (name) =>
          !civ3.assets.required.includes(name) &&
          !civ3.assets.optional.includes(name)
      ),
    []
  );
  expect(
    'a ground on its own is the sheet’s first cell',
    pixel(named.get('terrain/ground/desert')!, 64, 32),
    [1, 0, 128, 255]
  );
  expect(
    'a unit faces south-east, in the middle of its canvas, in the colours all players share',
    [
      [warrior?.width, warrior?.height],
      pixel(warrior!, 64, 72),
      pixel(warrior!, 2, 2),
    ],
    [
      [128, 96],
      [17, 99, 99, 255],
      [0, 0, 0, 0],
    ]
  );

  // Where a picture goes on its canvas.
  const dot = {
    width: 2,
    height: 2,
    data: Uint8ClampedArray.from([1, 2, 3, 4].flatMap((v) => [v, v, v, 255])),
  };

  expect(
    'a picture past the edge is cut off there',
    [
      ...placed(dot, { name: 'a', width: 2, height: 2, x: -1, y: 1 }).data,
    ].filter((_, i) => i % 4 === 0),
    [0, 0, 2, 0]
  );
  expect(
    'a unit with one way to face has that',
    [
      ...oneWay({
        sprite: { name: 'a', width: 2, height: 2, data: dot.data },
        frame: { width: 1, height: 2 },
        frames: 2,
      } as never).data,
    ].filter((_, i) => i % 4 === 0),
    [1, 3]
  );
  expect(
    'a tall unit is moved the least it can be to fit',
    [
      unitKeptAs('a', { width: 20, height: 40 }, { x: -10, y: -90 }),
      unitKeptAs('a', { width: 200, height: 40 }, { x: -100, y: -20 }),
    ].map(({ x, y }) => [x, y]),
    [
      [54, 0],
      [-36, 52],
    ]
  );

  // The player's colours: only every other one from the 18th is everybody's.
  const marks = Uint8ClampedArray.from(
    [16, 17, 18, 63].flatMap((entry) => [255, 0, entry * 4, 255])
  );

  withFixedColours(
    marks,
    Array.from({ length: 64 }, (_, entry) => [7, 7, entry])
  );
  expect(
    'which colours are everybody’s',
    [0, 4, 8, 12].map((at) => marks[at] === 7),
    [false, true, false, true]
  );

  // Names.
  const kept = (name: string, width = 128, height = 64): string[] =>
    keptAs({ name, width, height }).map(({ name }) => name);

  expect(
    'scattered ground is numbered in one list',
    [
      'terrain/forest/grassland/large-0',
      'terrain/forest/grassland/small-0',
      'terrain/forest/grassland/pines-2',
      'terrain/marsh/small-3',
      'terrain/forest/tundra/large-0',
    ].map((name) => kept(name)),
    [
      ['terrain/forest/1'],
      ['terrain/forest/9'],
      ['terrain/forest/21'],
      ['terrain/marsh/12'],
      [],
    ]
  );
  expect(
    'grassland that gives a shield has its mark',
    kept('terrain/details/3'),
    ['resources/shield']
  );
  expect(
    'walls show on a town alone',
    ['walled', 'town', 'metropolis'].map((size) =>
      kept(`cities/roman/ancient/${size}`)
    ),
    [
      ['city/roman/ancient/walled-0'],
      ['city/roman/ancient/0'],
      ['city/roman/ancient/2', 'city/roman/ancient/walled-2'],
    ]
  );

  // The flag stands on what is in the middle of the city.
  const city = {
    name: 'city/roman/ancient/0',
    width: 40,
    height: 60,
    data: new Uint8ClampedArray(40 * 60 * 4),
  };

  city.data.fill(255, 40 * 40 * 4);
  expect('the flag’s place', flagAnchor(city), {
    x: 13,
    y: 43 - flag.height,
  });
  city.data.fill(255);
  expect('and never off the picture', flagAnchor(city).y, 0);

  // One imported again beside those that are kept says where its own flag goes, and leaves theirs.
  const held = { flag: { x: 1, y: 2 } };

  expect(
    'a picture that is kept keeps its flag’s place',
    metadataOf(
      { anchors: { 'city/roman/ancient/1': held }, colours: {} } as never,
      [city]
    ).anchors,
    {
      'city/roman/ancient/1': held,
      'city/roman/ancient/0': { flag: { x: 13, y: 0 } },
    }
  );

  // The window asks for a folder, and a unit has a box of its own there.
  expect(
    'a folder is chosen',
    new ImportAssetsWindow(civ3Import)
      .element()
      .querySelector('input[type="file"]')
      ?.hasAttribute('webkitdirectory'),
    true
  );
  expect('a unit’s box', unitBox(validateDescriptor(civ3)), {
    width: 64,
    height: 64,
    tileX: 0,
    tileY: 0,
  });

  // What its descriptor has that no other pack's does: a city's picture for each era, and a player's colour in shades.
  const tileset = validateDescriptor(civ3),
    cityOf = (more: object): string =>
      citySprite(tileset, {
        player: { civilization: { _: 'Roman' } },
        growth: { size: 8 },
        ...more,
      } as never),
    refused = (change: (json: any) => void): string | null => {
      const json = structuredClone(civ3);

      change(json);

      try {
        readDescriptor(json);

        return null;
      } catch (error) {
        return (error as Error).message;
      }
    };

  expect(
    'a city is drawn in its era, or in the first where none is sent',
    [
      cityOf({ style: { era: 'medieval' } }),
      cityOf({ style: { era: 'modern' }, walled: true }),
      cityOf({}),
      cityOf({ style: { era: 'renaissance' } }),
    ],
    [
      'city/mediterranean/middle-ages/1',
      'city/mediterranean/modern/walled-1',
      'city/mediterranean/ancient/1',
      'city/mediterranean/ancient/1',
    ]
  );
  expect(
    'a colour made lighter or darker',
    [shaded('#204060', 0), shaded('#204060', 0.5), shaded('#246', -1)],
    ['#204060', '#90a0b0', '#000000']
  );
  expect(
    'each of a sprite’s keys has its own shade of its player’s colour',
    replacementColours(
      {
        mode: 'replaceColours',
        keys: ['#ff0000', '#ff0004', '#ff0008'],
        colours: [0, 1, 0],
        shades: [0, 1, -1],
      },
      ['#123456', '#654321']
    ),
    ['#123456', '#ffffff', '#000000']
  );
  expect(
    'a descriptor that couldn’t be drawn from is refused',
    [
      refused(() => {}),
      refused(({ units }) => units.colouring.shades.pop()),
      refused(({ cities }) => (cities.styles.eraWords = {})),
      refused(
        ({ families }) => (families.base.corners.water.named.Ocean = 'lake')
      ),
    ].map((message) => message?.match(/[\w.]*[a-z]\.[\w.]+/)?.[0] ?? null),
    [
      null,
      'units.colouring.shades',
      'cities.styles.eraWords',
      'families.base.corners.water.named.Ocean',
    ]
  );

  // What the import says of itself, with so many of its pictures stored: it's asked only where its tileset is there.
  registerTileset(validateDescriptor(civ3), { metadata: true });

  const { importedCount, hasAllAssets } = assetStore,
    all = civ3.assets.required.length + civ3.assets.optional.length,
    said = async (stored: number | null) => {
      assetStore.hasAllAssets = async (): Promise<boolean> =>
        (stored ?? 0) >= civ3.assets.required.length;
      assetStore.importedCount = async (): Promise<number> => {
        if (stored === null) {
          throw new Error('The store can’t be read.');
        }

        return stored;
      };

      return civ3Import.status!();
    },
    statuses = [
      await said(all),
      await said(all - 1),
      await said(all - 200),
      await said(all - 1400),
      await said(0),
      await said(null),
    ];

  assetStore.importedCount = importedCount;
  assetStore.hasAllAssets = hasAllAssets;
  expect(
    'an import that skipped some pictures says how many, and is only incomplete where the map can’t be drawn without them; one with them all, or none, says nothing',
    statuses.map(({ lines, incomplete }) => [
      lines.map((line) => line.split(' missing')[0]),
      incomplete,
    ]),
    [
      [[], false],
      [['One of Civilization III’s pictures is'], false],
      [['200 of Civilization III’s pictures are'], false],
      [['1,400 of Civilization III’s pictures are'], true],
      [[], false],
      [[], false],
    ]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3Import (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3Import (${checks} checks)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL civ3Import: ${error?.stack ?? error}\n`);
  process.exit(1);
});
