// A game's plugin's art (#1822): the sprites it registers for a pack are drawn as that pack's own once loaded, and on no
//  other pack; a unit a pack has no picture of is drawn as a marker, never as nothing; and the plugin's sprites go when
//  its game is left.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/artPacks';

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import {
  bundledTilesets,
  registerTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import getPreloadedImage from '@civ-clone/ui-assets/lib/getPreloadedImage';
import pluginArt from '@civ-clone/ui-assets/lib/pluginArt';
import {
  lookUpPluginUnits,
  unitLook,
} from '@civ-clone/ui-models-builtin/units';
import unitLooks from '@civ-clone/ui-map/lib/unitLooks';
import { spriteKey } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';

const failures: string[] = [];
let checks = 0,
  finished = false;

const check = (description: string, passed: boolean): void => {
  checks++;

  if (!passed) {
    failures.push(description);
  }
};

const run = async (): Promise<void> => {
  const [withArt, withoutArt] = bundledTilesets(),
    sprite = document.createElement('canvas');

  sprite.width = 16;
  sprite.height = 16;

  // A sprite the pack has of its own, as the store draws from it.
  const packOwn = 'units/fixtureown',
    own = document.createElement('canvas');

  assetStore.setDrawn(new Map([[spriteKey(withArt!, packOwn), () => own]]));

  const ownBefore = getPreloadedImage(packOwn, withArt);

  const scope = new GameScope(),
    { error } = console,
    errors: string[] = [];

  console.error = (...args: unknown[]) => errors.push(args.join(' '));

  try {
    scope.register(pluginArt, 'fixtureMissionaryArt', {
      packs: [withArt!.id],
      sprites: {
        'units/fixturemissionary': async () => sprite,
        // One the pack has already: the pack's own is drawn.
        [packOwn]: async () => sprite,
        // One that throws at once, rather than rejecting.
        'units/fixturethrows': () => {
          throw new Error('broken at once');
        },
        'units/fixturebroken': async () => {
          throw new Error('broken');
        },
      },
    });

    await assetStore.pluginArtReady;

    check(
      "a plugin's sprite is drawn as its pack's own",
      getPreloadedImage('units/fixturemissionary', withArt) === sprite
    );
    check(
      'and on no other pack',
      getPreloadedImage('units/fixturemissionary', withoutArt) !== sprite
    );
    check(
      "a plugin's sprite never stands in for the pack's own, and is said",
      ownBefore === own &&
        getPreloadedImage(packOwn, withArt) === own &&
        errors.some((line) => line.includes(`${packOwn} is`))
    );
    check(
      "a sprite that can't be loaded is said, and leaves the rest drawn",
      errors.some((line) => line.includes('units/fixturebroken')) &&
        errors.some((line) => line.includes('units/fixturethrows'))
    );

    let refused = 0;

    for (const bad of [
      { packs: [], sprites: {} },
      { packs: ['civ1'], sprites: { 'units/x': 3 } },
    ]) {
      try {
        scope.register(
          pluginArt,
          `fixtureBad${refused}`,
          bad as unknown as Parameters<typeof pluginArt.register>[1]
        );
      } catch {
        refused++;
      }
    }

    check(
      'art with no packs, or a sprite that is no image, is refused',
      refused === 2
    );

    const missionary = {
      shape: 'foot',
      era: 'medieval',
      gear: 'case',
      squad: 1,
    } as const;

    scope.register(unitLooks, 'FixtureMissionary', missionary);
    // As the 3D map is handed them.
    lookUpPluginUnits((type) => unitLooks.get(type));

    check(
      "a plugin's unit is drawn on the 3D map as it says",
      unitLook('FixtureMissionary') === missionary
    );

    let lookRefused = 0;

    for (const [type, look] of [
      ['Settlers', missionary],
      ['FixtureOdd', { shape: 'blob', era: 'medieval', squad: 1 }],
      ['FixtureNone', { shape: 'foot', era: 'medieval', squad: 0 }],
    ] as const) {
      try {
        scope.register(unitLooks, type, look as typeof missionary);
      } catch {
        lookRefused++;
      }
    }

    check(
      "a look for a unit the table has, or that the map can't draw, is refused",
      lookRefused === 3
    );

    // A pack that's only there after the plugin's art is: it has the plugin's sprite once it's drawn from.
    scope.register(pluginArt, 'fixtureLatePackArt', {
      packs: ['fixture-late-pack'],
      sprites: { 'units/fixturemissionary': async () => sprite },
    });

    await assetStore.pluginArtReady;

    const latePack = registerTileset({
      ...withArt!,
      id: 'fixture-late-pack',
      storage: { ...withArt!.storage, prefix: 'fixture-late-pack/' },
    });

    assetStore.setDrawn(new Map([[spriteKey(withArt!, packOwn), () => own]]));

    check(
      "a pack installed after a plugin's art is drawn with it",
      getPreloadedImage('units/fixturemissionary', latePack) === sprite
    );

    // The pack's own coming after the plugin's, as a hosted sheet or an import that loads later does.
    const later = 'units/fixturelater',
      laterOwn = document.createElement('canvas');

    scope.register(pluginArt, 'fixtureLaterArt', {
      packs: [withArt!.id],
      sprites: { [later]: async () => sprite },
    });

    await assetStore.pluginArtReady;

    const drawnFirst = getPreloadedImage(later, withArt) === sprite;

    assetStore.setDrawn(
      new Map([
        [spriteKey(withArt!, packOwn), () => own],
        [spriteKey(withArt!, later), () => laterOwn],
      ])
    );

    check(
      "a pack's own sprite that comes after a plugin's is drawn in its place",
      drawnFirst && getPreloadedImage(later, withArt) === laterOwn
    );

    scope.dispose();

    await assetStore.pluginArtReady;

    check(
      "and leaving the game leaves the pack's own as it was",
      getPreloadedImage(packOwn, withArt) === ownBefore
    );
    check(
      "leaving the game takes the plugin's unit looks out",
      unitLook('FixtureMissionary').gear !== 'case'
    );
    check(
      "and stays when the plugin's game is left",
      getPreloadedImage(later, withArt) === laterOwn
    );
    check(
      "leaving the game takes the plugin's sprites out",
      getPreloadedImage('units/fixturemissionary', withArt) !== sprite
    );
  } finally {
    console.error = error;
  }

  finished = true;
};

run()
  .then(() => {
    if (failures.length > 0 || !finished) {
      process.stderr.write(
        `FAIL pluginArt (${failures.length} of ${checks} checks)\n` +
          failures.map((failure) => `  - ${failure}\n`).join('')
      );
      process.exit(1);
    }

    process.stdout.write(`PASS pluginArt (${checks} checks)\n`);
  })
  .catch((error) => {
    process.stderr.write(`FAIL pluginArt: ${error?.stack ?? error}\n`);
    process.exit(1);
  });
