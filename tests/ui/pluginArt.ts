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
import getPreloadedImage, {
  onPreloadedImagesChanged,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import pluginArt from '@civ-clone/ui-assets/lib/pluginArt';
import buildingIcon from '@civ-clone/ui-assets/components/lib/buildingIcon';
import { interfaceArt } from '@civ-clone/ui-assets/lib/interfaceArt';
import {
  lookUpPluginUnits,
  unitLook,
} from '@civ-clone/ui-models-builtin/units';
import unitLooks from '@civ-clone/ui-map/lib/unitLooks';
import landmarkLooks from '@civ-clone/ui-map/lib/landmarkLooks';
import improvementLooks from '@civ-clone/ui-map/lib/improvementLooks';
import {
  improvementLookOf,
  lookUpPluginImprovements,
} from '@civ-clone/ui-models-builtin/improvements';
import {
  landmarkLookOf,
  lookUpPluginLandmarks,
} from '@civ-clone/ui-models-builtin/landmarks';
import naturalWonderLooks from '@civ-clone/ui-map/lib/naturalWonderLooks';
import {
  NaturalWonderLook,
  lookUpPluginNaturalWonders,
  naturalWonderLookOf,
} from '@civ-clone/ui-models-builtin/naturalWonders';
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

    // Drawn before it's loaded, as the map is as a game starts: not yet there, and not said to be missing.
    const early = getPreloadedImage('units/fixturemissionary', withArt);

    await assetStore.pluginArtReady;

    check(
      "a plugin's sprite drawn before it's loaded isn't said to be missing",
      early !== sprite &&
        !errors.some((line) =>
          line.includes('Missing image: units/fixturemissionary')
        )
    );
    check(
      'but one that never loads is, once the rest are there',
      (getPreloadedImage('units/fixturebroken', withArt),
      errors.some((line) =>
        line.includes('Missing image: units/fixturebroken')
      ))
    );
    check(
      "and another pack's lookup is said as before",
      (getPreloadedImage('units/fixturenone', withArt),
      errors.some((line) => line.includes('Missing image: units/fixturenone')))
    );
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
      { packs: ['civ1'], sprites: {}, anchors: { 'units/x': { shield: 3 } } },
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
      'art with no packs, a sprite that is no image, or an anchor that is no point, is refused',
      refused === 3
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

    // A plugin's city building drawn on the 3D map as a built-in landmark, scaled (`landmarkLooks`).
    const shrine = { like: 'Temple', scale: 0.6 } as const;

    scope.register(landmarkLooks, 'FixtureShrine', shrine);
    // As the 3D map is handed them.
    lookUpPluginLandmarks((type) => landmarkLooks.get(type));

    check(
      "a plugin's building is drawn as a landmark on the 3D map as it says",
      landmarkLookOf('FixtureShrine') === shrine
    );

    const landmarkRefused = (
      [
        // A building the map draws already, which a plugin can't draw as something else.
        ['Temple', shrine],
        // Not an engine's class name.
        ['Fixture Shrine', shrine],
        ['', shrine],
        ['toString', shrine],
        ['constructor', shrine],
        // Like nothing the map draws.
        ['FixtureOdd', { like: 'Pyramid', scale: 1 }],
        ['FixtureOwn', { like: 'hasOwnProperty', scale: 1 }],
        ['FixtureNoLike', { scale: 1 }],
        // Out of its scale's range.
        ['FixtureNone', { like: 'Temple', scale: 0 }],
        ['FixtureTiny', { like: 'Temple', scale: 0.49 }],
        ['FixtureBack', { like: 'Temple', scale: -1 }],
        ['FixtureHuge', { like: 'Temple', scale: 1.6 }],
        ['FixtureEndless', { like: 'Temple', scale: Infinity }],
        ['FixtureNaN', { like: 'Temple', scale: NaN }],
        ['FixtureWords', { like: 'Temple', scale: '1' }],
        ['FixtureEmpty', null],
      ] as const
    ).filter(([type, look]) => {
      try {
        scope.register(landmarkLooks, type, look as unknown as typeof shrine);

        return false;
      } catch {
        return true;
      }
    }).length;

    check(
      "a landmark look for a building the map draws, a name that's no class's, or one the map can't draw, is refused",
      landmarkRefused === 16
    );
    check(
      'and the smallest and largest scales are taken',
      (() => {
        try {
          scope.register(landmarkLooks, 'FixtureSmallest', {
            like: 'Temple',
            scale: 0.5,
          });
          scope.register(landmarkLooks, 'FixtureLargest', {
            like: 'Palace',
            scale: 1.5,
          });

          return (
            landmarkLookOf('FixtureSmallest')?.scale === 0.5 &&
            landmarkLookOf('FixtureLargest')?.scale === 1.5
          );
        } catch {
          return false;
        }
      })()
    );

    // A plugin's tile improvement drawn on the 3D map as a built-in landmark, scaled (`improvementLooks`).
    const holySite = {
      like: 'Temple',
      scale: 1,
      clears: true,
      takes: true,
    } as const;

    scope.register(improvementLooks, 'FixtureHolySite', holySite);
    scope.register(improvementLooks, 'FixturePlainSite', {
      like: 'Library',
      scale: 0.5,
    });
    // As the 3D map is handed them.
    lookUpPluginImprovements((type) => improvementLooks.get(type));

    check(
      "a plugin's tile improvement is drawn on the 3D map as it says, with or without clearing and taking its ground",
      improvementLookOf('FixtureHolySite') === holySite &&
        improvementLookOf('FixturePlainSite')?.scale === 0.5
    );

    const improvementRefused = (
      [
        // Those the map draws already.
        ...[
          'Road',
          'Railroad',
          'Irrigation',
          'Farmland',
          'Mine',
          'Fortress',
          'Airbase',
          'Pollution',
        ].map((type) => [type, holySite] as const),
        // Not an engine's class name, or one every object has.
        ['Holy Site', holySite],
        ['', holySite],
        ['toString', holySite],
        ['constructor', holySite],
        // Like nothing the map draws.
        ['FixtureOdd', { like: 'Pyramid', scale: 1 }],
        ['FixtureOwn', { like: 'hasOwnProperty', scale: 1 }],
        ['FixtureNoLike', { scale: 1 }],
        // Out of its scale's range.
        ['FixtureTiny', { like: 'Temple', scale: 0.49 }],
        ['FixtureHuge', { like: 'Temple', scale: 1.6 }],
        ['FixtureNaN', { like: 'Temple', scale: NaN }],
        ['FixtureWords', { like: 'Temple', scale: '1' }],
        // Clearing or taking that's neither true nor false.
        ['FixtureClears', { like: 'Temple', scale: 1, clears: 'yes' }],
        ['FixtureTakes', { like: 'Temple', scale: 1, takes: 1 }],
        ['FixtureEmpty', null],
      ] as const
    ).filter(([type, look]) => {
      try {
        scope.register(
          improvementLooks,
          type,
          look as unknown as typeof holySite
        );

        return false;
      } catch {
        return true;
      }
    }).length;

    check(
      "an improvement look for one the map draws, a name that's no class's, or one the map can't draw, is refused",
      improvementRefused === 22
    );

    // A plugin's natural wonder drawn on the map as one of a few shapes of the land, scaled (`naturalWonderLooks`).
    const fuji: NaturalWonderLook = { shape: 'peak' };

    scope.register(naturalWonderLooks, 'FixtureFuji', fuji);
    scope.register(naturalWonderLooks, 'FixtureUluru', {
      shape: 'rock',
      scale: 1.5,
    });
    scope.register(naturalWonderLooks, 'FixtureReef', {
      shape: 'reef',
      scale: 0.5,
    });
    // As the 3D map is handed them.
    lookUpPluginNaturalWonders((type) => naturalWonderLooks.get(type));

    check(
      "a plugin's natural wonder is drawn as it says, at its own size or scaled",
      naturalWonderLookOf('FixtureFuji') === fuji &&
        naturalWonderLookOf('FixtureUluru')?.scale === 1.5 &&
        naturalWonderLookOf('FixtureReef')?.shape === 'reef'
    );

    const naturalRefused = (
      [
        // Features the map draws already: specials, and rivers.
        ...['Horse', 'Oil', 'Whales', 'Shield', 'Coal', 'River'].map(
          (type) => [type, fuji] as const
        ),
        // Not an engine's class name, or one every object has.
        ['Mount Fuji', fuji],
        ['', fuji],
        ['Tundra:Game', fuji],
        ['toString', fuji],
        ['constructor', fuji],
        // A shape the map doesn't draw, or none.
        ['FixtureOdd', { shape: 'Pyramid' }],
        ['FixtureOwn', { shape: 'hasOwnProperty' }],
        ['FixtureNoShape', {}],
        ['FixtureEmpty', null],
        ['FixtureWord', 'peak'],
        // Out of its scale's range.
        ['FixtureTiny', { shape: 'peak', scale: 0.49 }],
        ['FixtureHuge', { shape: 'peak', scale: 1.6 }],
        ['FixtureNaN', { shape: 'peak', scale: NaN }],
        ['FixtureWords', { shape: 'peak', scale: '1' }],
        ['FixtureNull', { shape: 'peak', scale: null }],
      ] as const
    ).filter(([type, look]) => {
      try {
        scope.register(
          naturalWonderLooks,
          type,
          look as unknown as NaturalWonderLook
        );

        return false;
      } catch {
        return true;
      }
    }).length;

    check(
      "a natural wonder look for a feature the map draws, a name that's no class's, or one the map can't draw, is refused",
      naturalRefused === 21 &&
        naturalWonderLookOf('Horse') === undefined &&
        naturalWonderLookOf('toString') === undefined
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
      "and its landmarks' looks",
      landmarkLookOf('FixtureShrine') === undefined &&
        landmarkLookOf('FixtureLargest') === undefined &&
        landmarkLookOf('FixtureSmallest') === undefined &&
        landmarkLooks.entries().length === 0
    );
    check(
      "and its improvements' looks",
      improvementLookOf('FixtureHolySite') === undefined &&
        improvementLookOf('FixturePlainSite') === undefined &&
        improvementLooks.entries().length === 0
    );
    check(
      "and its natural wonders' looks",
      naturalWonderLookOf('FixtureFuji') === undefined &&
        naturalWonderLookOf('FixtureUluru') === undefined &&
        naturalWonderLooks.entries().length === 0
    );
    check(
      "and stays when the plugin's game is left",
      getPreloadedImage(later, withArt) === laterOwn
    );
    check(
      "leaving the game takes the plugin's sprites out",
      getPreloadedImage('units/fixturemissionary', withArt) !== sprite
    );

    // A sprite whose loader never settles is given up on in time (#1926): the rest are drawn, and it's said to be
    //  missing, rather than its lookups going unsaid for as long as the game lasts.
    {
      const timeout = assetStore.pluginArtTimeout,
        hangingScope = new GameScope();

      assetStore.pluginArtTimeout = 20;
      errors.length = 0;

      try {
        hangingScope.register(pluginArt, 'fixtureHangingArt', {
          packs: [withArt!.id],
          sprites: {
            'units/fixturehanging': () => new Promise(() => {}),
            'units/fixturequick': async () => sprite,
          },
        });

        getPreloadedImage('units/fixturehanging', withArt);

        const quiet = !errors.some((line) =>
            line.includes('Missing image: units/fixturehanging')
          ),
          settled = await Promise.race([
            assetStore.pluginArtReady.then(() => true),
            new Promise<false>((resolve) => setTimeout(resolve, 2000, false)),
          ]);

        check(
          "a sprite whose loader never settles isn't said to be missing while it's awaited",
          quiet
        );
        check(
          "but it's given up on, and the rest are drawn",
          settled &&
            errors.some(
              (line) =>
                line.includes('units/fixturehanging') &&
                line.includes("didn't come within 20 ms")
            ) &&
            getPreloadedImage('units/fixturequick', withArt) === sprite
        );
        check(
          'and is said to be missing from then on',
          (getPreloadedImage('units/fixturehanging', withArt),
          errors.some((line) =>
            line.includes('Missing image: units/fixturehanging')
          ))
        );
      } finally {
        assetStore.pluginArtTimeout = timeout;
        hangingScope.dispose();
        await assetStore.pluginArtReady;
      }
    }

    // A city screen's picture of a plugin's building, asked for while its art is still loading, is there once it is
    //  (#1926).
    {
      const { shownAtURL } = assetStore,
        buildingScope = new GameScope();
      let load: (image: CanvasImageSource) => void = () => {};

      assetStore.shownAtURL = async (key: string) => `sprite:${key}`;

      try {
        buildingScope.register(pluginArt, 'fixtureBuildingArt', {
          packs: [interfaceArt().id],
          sprites: {
            'city-improvements/fixtureshrine': () =>
              new Promise((resolve) => (load = resolve)),
          },
        });

        const icon = buildingIcon('FixtureShrine', false);

        await new Promise((resolve) => setTimeout(resolve, 10));

        const early = icon.querySelector('img');

        load(sprite);
        await assetStore.pluginArtReady;
        await new Promise((resolve) => setTimeout(resolve, 10));

        check(
          "a building's picture from a plugin still loading is put in once it's here",
          early === null && icon.querySelector('img') !== null
        );
      } finally {
        assetStore.shownAtURL = shownAtURL;
        buildingScope.dispose();
        await assetStore.pluginArtReady;
      }
    }

    // And one that comes after it's given up waiting for, in a city screen already open (#2404).
    {
      const { shownAtURL, pluginArtTimeout } = assetStore,
        lateScope = new GameScope(),
        later = (ms: number) =>
          new Promise((resolve) => setTimeout(resolve, ms));
      let load: (image: CanvasImageSource) => void = () => {};

      assetStore.shownAtURL = async (key: string) => `sprite:${key}`;
      assetStore.pluginArtTimeout = 20;

      try {
        lateScope.register(pluginArt, 'fixtureLateBuildingArt', {
          packs: [interfaceArt().id],
          sprites: {
            'city-improvements/fixturelateshrine': () =>
              new Promise((resolve) => (load = resolve)),
          },
        });

        const icon = buildingIcon('FixtureLateShrine', false);

        await assetStore.pluginArtReady;
        await later(10);

        const without = icon.querySelector('img');

        load(sprite);
        await later(10);
        await assetStore.pluginArtReady;
        await later(10);

        check(
          "a building's picture that comes after it's given up waiting for is put in an icon already drawn, once",
          without === null && icon.querySelectorAll('img').length === 1
        );
      } finally {
        assetStore.shownAtURL = shownAtURL;
        assetStore.pluginArtTimeout = pluginArtTimeout;
        lateScope.dispose();
        await assetStore.pluginArtReady;
      }
    }

    // One that comes after it's given up waiting for is drawn all the same, and said (#1929); its loader is told by
    //  its signal once it's given up for good: left too long, or the plugin's art gone.
    {
      const timeout = assetStore.pluginArtTimeout,
        giveUp = assetStore.pluginArtGiveUp,
        slowScope = new GameScope(),
        signals: { [name: string]: AbortSignal } = {},
        finish: { [name: string]: (image: CanvasImageSource) => void } = {},
        slow =
          (name: string) =>
          (signal?: AbortSignal): Promise<CanvasImageSource> => {
            signals[name] = signal!;

            return new Promise((resolve) => (finish[name] = resolve));
          },
        later = (ms: number) =>
          new Promise((resolve) => setTimeout(resolve, ms));
      let told = 0;
      const stop = assetStore.onPluginArtLate(() => told++);

      assetStore.pluginArtTimeout = 20;
      errors.length = 0;

      try {
        slowScope.register(pluginArt, 'fixtureSlowArt', {
          packs: [withArt!.id],
          sprites: { 'units/fixtureslow': slow('late') },
        });
        await assetStore.pluginArtReady;

        const without =
          getPreloadedImage('units/fixtureslow', withArt) !== sprite &&
          !signals['late']!.aborted;

        finish['late']!(sprite);
        await later(10);
        await assetStore.pluginArtReady;

        check(
          "a sprite that comes after it's given up waiting for is drawn, and what drew without it is told",
          without &&
            told === 1 &&
            getPreloadedImage('units/fixtureslow', withArt) === sprite
        );

        assetStore.pluginArtGiveUp = 40;
        slowScope.register(pluginArt, 'fixtureLostArt', {
          packs: [withArt!.id],
          sprites: { 'units/fixturelost': slow('lost') },
        });
        await assetStore.pluginArtReady;

        const waiting = !signals['lost']!.aborted;

        await later(60);
        finish['lost']!(sprite);
        await later(10);

        check(
          "one left too long is given up for good: its loader's told, and what it makes after isn't drawn",
          waiting &&
            signals['lost']!.aborted &&
            told === 1 &&
            getPreloadedImage('units/fixturelost', withArt) !== sprite
        );

        assetStore.pluginArtGiveUp = giveUp;

        const goneScope = new GameScope();

        goneScope.register(pluginArt, 'fixtureGoneArt', {
          packs: [withArt!.id],
          sprites: { 'units/fixturegone': slow('gone') },
        });
        await assetStore.pluginArtReady;

        const wanted = !signals['gone']!.aborted;

        goneScope.dispose();
        await assetStore.pluginArtReady;

        check(
          "a loader is told as its plugin's art goes",
          wanted && signals['gone']!.aborted
        );
      } finally {
        stop();
        assetStore.pluginArtTimeout = timeout;
        assetStore.pluginArtGiveUp = giveUp;
        slowScope.dispose();
        await assetStore.pluginArtReady;
      }
    }

    // A load that fails as it's drawn from, superseded by another that fails too, is said, not left unhandled (#1926).
    {
      const unhandled: unknown[] = [],
        onUnhandled = (reason: unknown): void => {
          unhandled.push(reason);
        },
        stopThrowing = onPreloadedImagesChanged(() => {
          throw new Error('fixture handler broken');
        }),
        failingScope = new GameScope();

      process.on('unhandledRejection', onUnhandled);
      errors.length = 0;

      try {
        failingScope.register(pluginArt, 'fixtureFirstArt', {
          packs: [withArt!.id],
          sprites: { 'units/fixturefirst': async () => sprite },
        });

        const superseded = assetStore.pluginArtReady;

        failingScope.register(pluginArt, 'fixtureSecondArt', {
          packs: [withArt!.id],
          sprites: { 'units/fixturesecond': async () => sprite },
        });

        const outcomes = await Promise.allSettled([
          superseded,
          assetStore.pluginArtReady,
        ]);

        // Unhandled rejections are told after the microtasks run out.
        await new Promise((resolve) => setTimeout(resolve, 10));

        check(
          'a load that fails as it is drawn from resolves, superseded or not, and is said',
          outcomes.every(({ status }) => status === 'fulfilled') &&
            unhandled.length === 0 &&
            errors.some((line) => line.includes('fixture handler broken'))
        );
      } finally {
        process.off('unhandledRejection', onUnhandled);
        stopThrowing();
        failingScope.dispose();
        await assetStore.pluginArtReady;
      }
    }
  } finally {
    console.error = error;
    lookUpPluginLandmarks(() => undefined);
    lookUpPluginImprovements(() => undefined);
    lookUpPluginNaturalWonders(() => undefined);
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
