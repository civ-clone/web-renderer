// The pictures a game's plugin borrows for its own classes (#2353, `spriteAliases`): a unit or a building of its own
//  is drawn with the sprite it names of whichever pack is drawing, by that pack's own name for it, the first of
//  several the pack has; with the anchors of the sprite borrowed, for Civ2's shield; as it is without art where the
//  pack has none of them; never in place of a pack's or a plugin's own sprite; and no longer once its game is left.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/artPacks';

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { bundledTilesets } from '@civ-clone/ui-assets/lib/tilesets';
import { spriteAt } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import pluginArt, {
  isPluginSprite,
  packSpriteName,
  spriteAliases,
} from '@civ-clone/ui-assets/lib/pluginArt';
import {
  resolveAnchor,
  setSpriteAnchors,
} from '@civ-clone/ui-assets/lib/spriteAnchors';
import renderUnit from '@civ-clone/ui-assets/lib/renderUnit';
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

const run = async (): Promise<void> => {
  const packs = bundledTilesets(),
    ids = packs.map(({ id }) => id).sort(),
    canvas = (): HTMLCanvasElement => {
      const made = document.createElement('canvas');

      made.width = 16;
      made.height = 16;

      return made;
    },
    // Each pack's own picture of each class borrowed from, under the pack's own name for it.
    own = new Map<string, HTMLCanvasElement>(),
    has = (packId: string, name: string): void => {
      const pack = packs.find(({ id }) => id === packId)!;

      own.set(spriteKey(pack, packSpriteName(pack, name)), canvas());
    },
    drawn = (packId: string, name: string): string | null => {
      const pack = packs.find(({ id }) => id === packId)!,
        image = spriteAt(spriteKey(pack, name));

      return (
        [...own].find(([, picture]) => picture === image)?.[0] ??
        (image === null ? null : 'another')
      );
    };

  expect('the packs civ.one draws with are all here', ids, [
    'civ1',
    'civ1-pixelart',
    'civ2',
    'hex-pixelart',
    'iso-pixelart',
  ]);

  expect(
    "a class's sprite is found by each pack's own name for it",
    packs
      .filter(({ id }) => id === 'civ1' || id === 'civ2')
      .map((pack) => [
        pack.id,
        packSpriteName(pack, 'units/knight'),
        packSpriteName(pack, 'units/settlers'),
        packSpriteName(pack, 'city-improvements/temple'),
        packSpriteName(pack, 'units/halberdier'),
      ])
      .sort(),
    [
      [
        'civ1',
        'units/knight',
        'units/settlers',
        'city-improvements/temple',
        'units/halberdier',
      ],
      [
        'civ2',
        'units/knights',
        'units/settlers',
        'buildings/temple',
        'units/halberdier',
      ],
    ]
  );

  // Every pack has Settlers, a Knight and a Temple; only some have a Pikeman, the others a Spearman; none a Barracks.
  ids.forEach((id) => {
    has(id, 'units/settlers');
    has(id, 'units/knight');
    has(id, 'units/spearman');
    has(id, 'city-improvements/temple');
  });
  ['civ1-pixelart', 'civ2'].forEach((id) => has(id, 'units/pikeman'));
  // And one pack has a Halberdier of its own already.
  has('hex-pixelart', 'units/halberdier');

  assetStore.setDrawn(
    new Map([...own].map(([key, picture]) => [key, () => picture]))
  );

  const scope = new GameScope(),
    key = (packId: string, name: string): string => {
      const pack = packs.find(({ id }) => id === packId)!;

      return spriteKey(pack, packSpriteName(pack, name));
    };

  expect(
    'nothing is borrowed until a plugin says so',
    [drawn('civ1', 'units/migrants'), isPluginSprite('civ2', 'units/migrants')],
    [null, false]
  );

  scope.register(spriteAliases, 'fixtureAliases', {
    'units/migrants': 'units/settlers',
    'units/halberdier': ['units/pikeman', 'units/spearman'],
    'units/lancer': 'units/knight',
    'city-improvements/ancestralshrine': 'city-improvements/temple',
    'city-improvements/beacontower': 'city-improvements/barracks',
  });

  await assetStore.pluginArtReady;

  expect(
    "a plugin's unit is drawn with the sprite it borrows, in every pack, by the pack's own name for it",
    ids.map((id) => [
      drawn(id, 'units/migrants'),
      drawn(id, 'units/lancer'),
      drawn(id, 'city-improvements/ancestralshrine'),
    ]),
    ids.map((id) => [
      key(id, 'units/settlers'),
      key(id, 'units/knight'),
      key(id, 'city-improvements/temple'),
    ])
  );
  expect(
    "the first of several the pack has is the one drawn, and a pack's own sprite of that name is left alone",
    ids.map((id) => drawn(id, 'units/halberdier')),
    ids.map((id) =>
      id === 'hex-pixelart'
        ? key(id, 'units/halberdier')
        : key(
            id,
            id === 'civ1-pixelart' || id === 'civ2'
              ? 'units/pikeman'
              : 'units/spearman'
          )
    )
  );
  expect(
    'where the pack has none of them nothing is drawn for it, so a unit is a marker and a building is named',
    ids.map((id) => drawn(id, 'city-improvements/beacontower')),
    ids.map(() => null)
  );
  expect(
    "what is borrowed counts as the plugin's sprite for the game's art, which has no word for it",
    [
      isPluginSprite('civ2', 'city-improvements/ancestralshrine'),
      isPluginSprite('civ2', 'city-improvements/temple'),
    ],
    [true, false]
  );

  // Civ2's shield goes where it does on the unit borrowed.
  const civ2 = packs.find(({ id }) => id === 'civ2')!;

  setSpriteAnchors('civ2', { 'units/knights': { shield: { x: 7, y: 9 } } });

  expect(
    'a borrowed sprite has the anchors of the one it borrows, and one borrowing nothing has none',
    [
      resolveAnchor(civ2, 'units/lancer', 'shield'),
      resolveAnchor(civ2, 'units/migrants', 'shield'),
      resolveAnchor(civ2, 'units/fixturenone', 'shield'),
    ],
    [{ x: 7, y: 9 }, null, null]
  );

  // As a unit is drawn, on the map, in a city and in every list of units (`renderUnit`): what each canvas was asked
  //  to draw is kept, as node has no canvas of its own.
  const drawnOn = new WeakMap<object, [string, unknown[]][]>(),
    prototype = Object.getPrototypeOf(canvas()),
    { getContext } = prototype,
    contexts = new WeakMap<object, unknown>();

  prototype.getContext = function (this: HTMLCanvasElement): unknown {
    if (!contexts.has(this)) {
      const calls: [string, unknown[]][] = [];

      drawnOn.set(this, calls);
      contexts.set(
        this,
        new Proxy(
          {},
          {
            get:
              (_, method: string) =>
              (...args: unknown[]): unknown => {
                calls.push([method, args]);

                return method === 'getImageData'
                  ? {
                      data: new Uint8ClampedArray(
                        (args[2] as number) * (args[3] as number) * 4
                      ),
                      width: args[2],
                      height: args[3],
                    }
                  : undefined;
              },
            set: (): boolean => true,
          }
        )
      );
    }

    return contexts.get(this);
  };

  try {
    const player = {
        civilization: {
          attributes: [{ name: 'colors', value: ['#ff0000', '#00ff00'] }],
        },
      } as never,
      civ1 = packs.find(({ id }) => id === 'civ1')!,
      // What the unit's own canvas was asked for: a marker is a disc and a letter, a sprite is drawn.
      asked = (_: string, pack: typeof civ1): string[] =>
        (
          drawnOn.get(
            renderUnit({ _, player, improvements: [] }, pack) as object
          ) ?? []
        )
          .filter(([method]) =>
            ['arc', 'fillText', 'drawImage'].includes(method)
          )
          .map(([method, args]) =>
            method === 'fillText'
              ? `fillText ${args[0]}`
              : method === 'drawImage'
              ? `drawImage${
                  args[0] === own.get(key('civ2', 'units/knight'))
                    ? ' knight'
                    : ''
                } at ${args[1]},${args[2]}`
              : method
          );

    expect(
      "a plugin's unit is drawn as the unit it borrows, in its player's colours as that unit is, and one borrowing nothing the pack has is the marker with its initial",
      [
        civ1.units.colouring.mode,
        asked('Lancer', civ1),
        asked('BeaconGuard', civ1),
      ],
      ['replaceColours', ['drawImage at 0,0'], ['arc', 'fillText B']]
    );

    // Civ2's own shield, at the place the borrowed unit has for it.
    const shield =
      civ2.units.colouring.mode === 'overlay'
        ? civ2.units.colouring.sprite
        : '';

    own.set(spriteKey(civ2, shield), canvas());
    assetStore.setDrawn(
      new Map(
        [...own].map(([spriteName, picture]) => [spriteName, () => picture])
      )
    );
    await assetStore.pluginArtReady;

    expect(
      "on Civ2's art it is the borrowed unit under the player's shield, where that unit carries it",
      [civ2.units.colouring.mode, asked('Lancer', civ2)],
      ['overlay', ['drawImage knight at 0,0', 'drawImage at 7,9']]
    );
  } finally {
    prototype.getContext = getContext;
  }

  // Art the plugin brings for a pack is drawn there rather than what it borrows.
  const brought = canvas();

  scope.register(pluginArt, 'fixtureBroughtArt', {
    packs: ['civ1'],
    sprites: { 'units/migrants': async () => brought },
  });

  await assetStore.pluginArtReady;

  expect(
    "a plugin's own art for a pack is drawn there, and what it borrows on the others",
    [
      spriteAt(
        spriteKey(packs.find(({ id }) => id === 'civ1')!, 'units/migrants')
      ) === brought,
      drawn('civ2', 'units/migrants'),
    ],
    [true, key('civ2', 'units/settlers')]
  );

  let refused = 0;

  for (const bad of [
    null,
    { 'units/x': '' },
    { 'units/x': [] },
    { 'units/x': 3 },
  ]) {
    try {
      spriteAliases.check('fixtureBad', bad as never);
    } catch {
      refused++;
    }
  }

  expect('aliases that name nothing to draw are refused', refused, 4);

  scope.dispose();
  await assetStore.pluginArtReady;

  expect(
    "and nothing is borrowed once the plugin's game is left, the packs' own sprites staying",
    [
      ...ids.map((id) => drawn(id, 'units/migrants')),
      drawn('civ1', 'units/settlers'),
      drawn('hex-pixelart', 'units/halberdier'),
    ],
    [
      ...ids.map(() => null),
      key('civ1', 'units/settlers'),
      key('hex-pixelart', 'units/halberdier'),
    ]
  );

  // Three Kingdoms' own page part borrows nothing now: its units and buildings have pictures of their own, in every
  //  pack (#2476).
  const ownScope = new GameScope(),
    units = ['migrants', 'halberdier', 'crossbowman', 'lancer', 'towership'],
    buildings = ['beacontower', 'ancestralshrine'],
    theirs = (): [string, string[]][] =>
      pluginArt
        .entries()
        .filter(([name]) => name.startsWith('three-kingdoms'))
        .flatMap(([, { packs: into, sprites }]) =>
          into.map((pack): [string, string[]] => [
            pack,
            Object.keys(sprites).sort(),
          ])
        );

  threeKingdomsPage(ownScope);

  expect(
    "Three Kingdoms' page part borrows no picture",
    spriteAliases.entries(),
    []
  );
  expect(
    'and gives every pack a picture of each of its units and of both its buildings',
    ids.map((id) => [
      id,
      theirs()
        .filter(([pack]) => pack === id)
        .flatMap(([, names]) => names)
        .sort(),
    ]),
    ids.map((id) => [
      id,
      [
        ...buildings.map((name) => `city-improvements/${name}`),
        ...units.map((name) => `units/${name}`),
      ].sort(),
    ])
  );

  ownScope.dispose();
  await assetStore.pluginArtReady;

  expect('and they go with the game', theirs(), []);
};

run()
  .then(() => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL spriteAliases (${failures.length} of ${checks} checks)\n` +
          failures.map((failure) => `  - ${failure}\n`).join('')
      );
      process.exit(1);
    }

    process.stdout.write(`PASS spriteAliases (${checks} checks)\n`);
  })
  .catch((error) => {
    process.stderr.write(`FAIL spriteAliases: ${error?.stack ?? error}\n`);
    process.exit(1);
  });
