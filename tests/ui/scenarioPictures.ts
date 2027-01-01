// The pictures a scenario brings for its own units and buildings (#2476), really loaded (#2487): each is read from its
//  file, reaches the asset store under the name each pack looks it up by, and is what the unit is drawn from, at the
//  size that pack's are, rather than the marker a unit without a picture is. And loading them says nothing: not a load
//  that a later one has replaced, though a picture that can't be read is still said, once.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/artPacks';
import { DecodedPng } from './lib/pngDecoder';
import './lib/pngDecoder';

import normanConquestPage from '@civ-clone/ui-norman-conquest/page';
import pluginArt, {
  packSpriteName,
  spriteAliases,
} from '@civ-clone/ui-assets/lib/pluginArt';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { bundledTilesets } from '@civ-clone/ui-assets/lib/tilesets';
import recordDrawing from './lib/recordDrawing';
import renderUnit from '@civ-clone/ui-assets/lib/renderUnit';
import { spriteAt } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { spriteKey } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import threeKingdomsPage from '@civ-clone/ui-three-kingdoms/page';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: got ${JSON.stringify(actual)}, not ${JSON.stringify(
        expected
      )}`
    );
  }
};

type Scenario = {
  title: string;
  page: (scope: GameScope) => void;
  units: string[];
  buildings: string[];
  // What's built on a tile, drawn over it.
  improvements?: string[];
};

// Each scenario's own, by the classes its worker part declares, and how big each pack's pictures of them are.
const SCENARIOS: Scenario[] = [
    {
      title: 'the Three Kingdoms',
      page: threeKingdomsPage,
      units: ['Migrants', 'Halberdier', 'Crossbowman', 'Lancer', 'TowerShip'],
      buildings: ['BeaconTower', 'AncestralShrine'],
      improvements: ['depot'],
    },
    {
      title: 'the Norman Conquest',
      page: normanConquestPage,
      units: [
        'Huscarl',
        'Fyrdman',
        'NormanKnight',
        'NormanFoot',
        'NormanArcher',
        'NormanShip',
        'NorseWarrior',
        'BridgeAxeman',
        'KingHarold',
        'DukeWilliam',
        'KingHardrada',
        'EarlTostig',
        'EarlEdwin',
        'EarlMorcar',
      ],
      buildings: ['NormanCastle'],
    },
  ],
  SIZES: { [pack: string]: { unit: string; building: string } } = {
    civ1: { unit: '15x15', building: '18x10' },
    'civ1-pixelart': { unit: '32x32', building: '18x12' },
    civ2: { unit: '64x48', building: '36x20' },
    'hex-pixelart': { unit: '32x36', building: '18x12' },
    'iso-pixelart': { unit: '64x48', building: '18x12' },
  };

const run = async ({
  title,
  page,
  units: UNITS,
  buildings: BUILDINGS,
  improvements: IMPROVEMENTS = [],
}: Scenario): Promise<void> => {
  const scope = new GameScope(),
    // As a plugin names them.
    NAMES = [
      ...BUILDINGS.map((name) => `city-improvements/${name.toLowerCase()}`),
      ...IMPROVEMENTS.map((name) => `improvements/${name}`),
      ...UNITS.map((name) => `units/${name.toLowerCase()}`),
    ].sort(),
    packs = bundledTilesets(),
    said: string[] = [],
    error = console.error,
    spriteOf = (packId: string, name: string): DecodedPng | null => {
      const pack = packs.find(({ id }) => id === packId)!;

      return spriteAt(
        spriteKey(pack, packSpriteName(pack, name.toLowerCase()))
      ) as unknown as DecodedPng | null;
    },
    sizeOf = (packId: string, name: string): string | null => {
      const sprite = spriteOf(packId, name);

      return sprite === null ? null : `${sprite.width}x${sprite.height}`;
    },
    inkOf = (packId: string, name: string): string =>
      Buffer.from(spriteOf(packId, name)?.data ?? []).toString('base64');

  expect(
    'the packs are those civ.one draws with',
    packs.map(({ id }) => id).sort(),
    Object.keys(SIZES)
  );

  console.error = (...what: unknown[]) =>
    void said.push(what.map(String).join(' '));

  try {
    // Each registration starts another load, so all but the last of these are replaced as they go.
    page(scope);
    await assetStore.pluginArtReady;

    expect(`${title}: it borrows no picture`, spriteAliases.entries(), []);
    expect(
      'and brings no picture by any other name',
      [
        ...new Set(
          pluginArt.entries().flatMap(([, { sprites }]) => Object.keys(sprites))
        ),
      ].sort(),
      NAMES
    );

    for (const [pack, { unit, building }] of Object.entries(SIZES)) {
      expect(
        `each of its units has a picture on ${pack}, the size of that pack's`,
        UNITS.map((name) => sizeOf(pack, `units/${name}`)),
        UNITS.map(() => unit)
      );
      expect(
        `and each of its buildings, on ${pack}`,
        BUILDINGS.map((name) => sizeOf(pack, `city-improvements/${name}`)),
        BUILDINGS.map(() => building)
      );
      expect(
        `each a picture of its own, on ${pack}, with something in it`,
        new Set(
          [
            ...UNITS.map((name) => inkOf(pack, `units/${name}`)),
            ...BUILDINGS.map((name) =>
              inkOf(pack, `city-improvements/${name}`)
            ),
          ].filter((ink) => /[^A]/.test(ink.replace(/=+$/, '')))
        ).size,
        UNITS.length + BUILDINGS.length
      );
    }

    const recorder = recordDrawing(),
      player = {
        civilization: {
          attributes: [{ name: 'colors', value: ['#ff0000', '#00ff00'] }],
        },
      } as never,
      // A marker is a disc and a letter; a picture is drawn, once its pixels are in its player's colours.
      drawnAs = (_: string, pack: (typeof packs)[number]): string => {
        const asked = recorder
          .on(renderUnit({ _, player, improvements: [] }, pack))
          .map(([method]) => method);

        return asked.includes('fillText')
          ? 'marker'
          : asked.includes('drawImage')
          ? 'picture'
          : 'nothing';
      };

    try {
      expect(
        'and each unit is drawn from its picture on every pack, where one with none is a marker',
        packs.map((pack) => [
          pack.id,
          [...UNITS, 'FixtureNone'].map((name) => drawnAs(name, pack)),
        ]),
        packs.map(({ id }) => [id, [...UNITS.map(() => 'picture'), 'marker']])
      );
    } finally {
      recorder.stop();
    }

    // Civilization II's own shield, which it draws over a unit, is the player's to import: nobody has here.
    expect(
      'and none of it says that anything went wrong with them',
      said.filter((line) => line !== 'Missing image: units/shield.'),
      []
    );

    // One that can't be read, with another registered at once after it, so that its first load is replaced.
    scope.register(pluginArt, 'fixtureUnreadable', {
      packs: ['civ1'],
      sprites: { 'units/fixtureunreadable': 'data:image/png;base64,AAAA' },
    });
    scope.register(pluginArt, 'fixtureAfter', {
      packs: ['civ1'],
      sprites: { 'units/fixtureafter': async () => ({} as CanvasImageSource) },
    });
    await assetStore.pluginArtReady;

    expect(
      'one that cannot be read is said, once, though its first load was replaced',
      said
        .filter((line) => line.includes("couldn't be loaded"))
        .map((line) => line.split(':')[0]),
      ["fixtureUnreadable's sprite units/fixtureunreadable couldn't be loaded"]
    );

    said.length = 0;
    scope.dispose();
    await assetStore.pluginArtReady;

    expect(
      'and with the game they all go, with nothing said',
      [
        packs.flatMap(({ id }) =>
          NAMES.map((name) => sizeOf(id, name)).filter((size) => size !== null)
        ),
        said,
      ],
      [[], []]
    );

    // A game left while its pictures are still loading: they're dropped, which is nothing gone wrong (#2487).
    const left = new GameScope();

    page(left);
    left.dispose();
    await assetStore.pluginArtReady;

    expect('and one left as they load says nothing either', said, []);
  } finally {
    console.error = error;
  }
};

SCENARIOS.reduce(
  (before, scenario) => before.then(() => run(scenario)),
  Promise.resolve()
)
  .then(() => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL scenarioPictures (${failures.length} of ${checks} checks)\n` +
          failures.map((failure) => `  - ${failure}\n`).join('')
      );
      process.exit(1);
    }

    process.stdout.write(`PASS scenarioPictures (${checks} checks)\n`);
  })
  .catch((error) => {
    process.stderr.write(`FAIL scenarioPictures: ${error?.stack ?? error}\n`);
    process.exit(1);
  });
