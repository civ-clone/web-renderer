// The 3D map, chosen in Options (Map, docs/3d-renderer-plan.md M7, docs/3d-renderer.md §2.4, §14), and which map a
//  game is drawn on.
//
// The 3D map is a script of its own, `dist/map3d.js`, fetched the first time a game starts or loads in 3D, before the
//  worker is told to start it: the game itself then starts as it always has, all at once, on whichever map is ready.
//  A player who hasn't chosen it, or a browser without WebGL2, never fetches it. Nothing here stops a game starting:
//  failing anything, the map is 2D, and the player is told why once, in a window, as the map's art falling back is
//  (`sayMapArtFellBack`).

import { drawnTile } from '@civ-clone/ui-client/lib/drawnTile';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { beginProgress } from '@civ-clone/ui-platform/lib/progress';
import { tell as tellPlayer } from '@civ-clone/ui-client/lib/messages';
import type { Notification } from '@civ-clone/ui-hud/components/Notifications';
import build from '@civ-clone/ui-client/lib/build';
import hostedModelSets from '@civ-clone/ui-models-hosted';
import {
  Colours,
  coloursFor,
  MAP3D_COLOURS_OPTION,
  MAP3D_GRID_OPTION,
  MAP3D_QUALITY_MEASURED_OPTION,
  MAP3D_QUALITY_OPTION,
  MAP3D_RIVALS_WALK_OPTION,
  MAP3D_UNIT_BASES_OPTION,
  MAP3D_UNIT_SIZE_OPTION,
  MAP3D_WALKS_OPTION,
  map3dModelsAsked,
  Quality,
  qualityFor,
  unitSizeFor,
  walkSpeedFor,
} from '@civ-clone/ui-client/lib/map3dOptions';
import {
  CreateMapView3D,
  MAP3D_GLOBAL,
  Map3DScript,
  MapView3DDeps,
  NamedLandmark,
} from '@civ-clone/ui-map/MapView3DFactory';
import cityLabels from '@civ-clone/ui-map/components/Map/cityLabels';
import { CityNames } from '@civ-clone/ui-map/components/Map/CityNames';
import MapRenderer from '@civ-clone/ui-map/MapRenderer';
import World from '@civ-clone/ui-client/lib/World';
import {
  defaultZoom,
  mapTileset,
  nativeTileSize,
  setMapGrid,
  zoomFor,
  zoomOption,
  scaleOfZoom,
} from '@civ-clone/ui-assets/lib/tilesets';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { unitStatus } from '@civ-clone/ui-assets/lib/renderUnit';
import {
  FlagMark,
  hasUnitMarks,
  unitFlagMarksFor,
} from '@civ-clone/ui-client/lib/unitMarks';
import { TileMarkLook } from '@civ-clone/ui-client/lib/tileMarkLook';
import {
  hasTileMarks,
  tileMarks,
  tileMarksFor,
} from '@civ-clone/ui-client/lib/tileMarks';
import { Tile, Unit } from '@civ-clone/ui-protocol/types';
import { yieldDrawing, yieldKinds } from '@civ-clone/ui-assets/lib/yieldKinds';
import {
  getPreloadedImage,
  hasPreloadedImage,
  onPreloadedImagesChanged,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import {
  interfaceArt,
  interfaceSpriteName,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import {
  TilesetDescriptor,
  expandName,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import MapView2D, { MapView2DDeps, ringColours } from '../MapView2D';
import mapSquares from './mapSquares';
import useDrawnArt from './drawnArt';
import map3dChosen, {
  forgetMap3dHere,
  hasWebGL2,
  map3dHere,
} from '@civ-clone/ui-client/lib/map3dChoice';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import {
  onLandmarksChanged,
  shownLandmarks,
} from '@civ-clone/ui-client/lib/landmarks';
import {
  landmarkNamesShown,
  onLandmarkNamesChanged,
} from '@civ-clone/ui-client/lib/landmarkNames';
import {
  onTileIconsChanged,
  tileIconsShown,
} from '@civ-clone/ui-client/lib/tileIcons';
import { unitMarkerMode } from '@civ-clone/ui-map/lib/unitMarkerMode';
import unitLooks from '@civ-clone/ui-map/lib/unitLooks';
import landmarkLooks from '@civ-clone/ui-map/lib/landmarkLooks';
import improvementLooks from '@civ-clone/ui-map/lib/improvementLooks';
import naturalWonderLooks from '@civ-clone/ui-map/lib/naturalWonderLooks';

/** The option the 3D camera's distance is kept in, as each set's zoom is kept in its own (`zoomOption`). */
export const MAP3D_DISTANCE_OPTION = 'map3dDistance';

// How long the script has to arrive before the game starts in 2D without it.
const LOAD_TIMEOUT = 30000;

// Where the page and its menus both read it.
export { map3dChosen };

export { hasWebGL2 };

/**
 * Fetches `dist/map3d.js`, versioned by the build so a cached copy doesn't outlive a deploy, and resolves its factory.
 *  Rejects if it can't be fetched, puts nothing on the page, or takes longer than `timeout` ms.
 */
export const loadMap3DScript = (
  timeout: number = LOAD_TIMEOUT
): Promise<CreateMapView3D> =>
  new Promise((resolve, reject) => {
    // One that arrived after an earlier start had stopped waiting for it: not fetched again.
    const arrived = (window as unknown as { [MAP3D_GLOBAL]?: Map3DScript })[
      MAP3D_GLOBAL
    ];

    if (arrived !== undefined) {
      resolve(arrived.createMapView3D);

      return;
    }

    const script = document.createElement('script'),
      timer = window.setTimeout(() => {
        // Left to arrive, if it does, for the next start to find.
        reject(new Error('dist/map3d.js took too long to fetch'));
      }, timeout);

    script.src = `dist/map3d.js?v=${encodeURIComponent(build.version)}`;
    script.async = true;
    script.addEventListener('load', () => {
      window.clearTimeout(timer);

      const loaded = (window as unknown as { [MAP3D_GLOBAL]?: Map3DScript })[
        MAP3D_GLOBAL
      ];

      if (loaded === undefined) {
        reject(new Error('dist/map3d.js put no map on the page'));

        return;
      }

      resolve(loaded.createMapView3D);
    });
    script.addEventListener('error', () => {
      window.clearTimeout(timer);
      reject(new Error('dist/map3d.js could not be fetched'));
    });

    document.head.append(script);
  });

/** Tells the player why the map is 2D, in a window that stays until it's closed. */
export const sayMap3DFellBack = (text: string): void => {
  tellPlayer({ title: plainText('Map3D.fell-back-title'), text });
};

/** What the player's told with, once the 3D map has timed itself and draws less (`keepMeasuredQuality`). */
export const DETAIL_LOWERED_NOTICE = 'Map3D.detail-lowered';

/**
 * Says `text` to the player under `title`, in a window that stays until it's closed. Through the game's notices
 *  (`notify`, `Notifications#receive`) it waits its turn as the game's help does, behind any notice, choice or
 *  question, so it never takes the keys from one being answered; with none, it's shown at once.
 */
export const sayLater =
  (notify?: (notification: Notification) => void) =>
  (title: string, text: string): void => {
    if (notify === undefined) {
      tellPlayer({ title, text });

      return;
    }

    notify({
      key: DETAIL_LOWERED_NOTICE,
      data: {},
      open: () => tellPlayer({ title, text, modal: true }),
    });
  };

/**
 * Keeps how much the 3D map found it can draw fast enough, its first game (docs/3d-renderer.md §9.4), and that it's
 *  been timed, so it isn't again. Where that's less than everything, the player is told (`say`), as it's changed how
 *  the map looks without their asking.
 */
export const keepMeasuredQuality = (
  quality: Quality,
  kept: Pick<typeof options, 'set'> = options,
  say: (title: string, text: string) => void = sayLater()
): void => {
  kept.set(MAP3D_QUALITY_MEASURED_OPTION, true);

  if (quality === 'high') {
    return;
  }

  kept.set(MAP3D_QUALITY_OPTION, quality);
  say(
    t('Map3D.detail-lowered-title'),
    t('Map3D.detail-lowered', { context: quality })
  );
};

/**
 * Whether the 3D map is to time itself this game: only until it has once, and never where the player has chosen how
 *  much it draws.
 */
export const measuringWanted = (
  kept: Pick<typeof options, 'get' | 'chosen'> = options
): boolean =>
  kept.get(MAP3D_QUALITY_MEASURED_OPTION, false) !== true &&
  !kept.chosen(MAP3D_QUALITY_OPTION);

export type PrepareMap3DOptions = {
  // Whether the player has chosen the 3D map, as the game starts.
  chosen?: boolean;
  // The page's query string, which may ask for a set of models to try (`?models=`).
  search?: string;
  webgl2?: () => boolean;
  load?: () => Promise<CreateMapView3D>;
  // How the player is told why the map is 2D.
  say?: (text: string) => void;
};

// The 3D map's factory, once its script has loaded; the script being fetched; whether the player has been told why the
//  map is 2D, and how; and the set of models the page asked to try out, if it did.
let factory: CreateMapView3D | null = null,
  loading: Promise<CreateMapView3D> | null = null,
  told = false,
  say: (text: string) => void = sayMap3DFellBack,
  modelsAsked: { url: string } | undefined;

const tell = (text: string): void => {
  if (!told) {
    told = true;
    say(text);
  }
};

/**
 * Readies the 3D map, if the player chose it and this browser can draw it: its script is fetched once, however many
 *  starts ask for it, and every game after is drawn on it (`makeMapView`). Otherwise, or if the script can't be
 *  fetched, the map is 2D, and the player is told why, once.
 */
export const prepareMap3D = async ({
  chosen = map3dHere(),
  search = globalThis.location?.search ?? '',
  webgl2 = hasWebGL2,
  load = loadMap3DScript,
  say: sayWith = sayMap3DFellBack,
}: PrepareMap3DOptions = {}): Promise<void> => {
  if (factory !== null || !chosen) {
    return;
  }

  modelsAsked = map3dModelsAsked(search);

  say = sayWith;

  if (!webgl2()) {
    tell(t('Map3D.no-webgl2'));

    return;
  }

  const waiting = beginProgress('Loading.map-3d');

  try {
    loading ??= load();
    factory = await loading;
  } catch (error) {
    console.error(error);
    // Tried again by the next start, if there is one.
    loading = null;
    tell(t('Map3D.not-loaded'));
  } finally {
    waiting.end();
  }
};

/** Forgets the 3D map's script and what the player's been told, as a fresh page would: for the tests. */
export const forgetMap3D = (): void => {
  factory = null;
  forgetMap3dHere();
  loading = null;
  told = false;
  say = sayMap3DFellBack;
  modelsAsked = undefined;
};

/**
 * The icon for a yield, as the 2D map draws it over a square with `y` (`Yields`): the map's pack's own, where it has one
 *  and it's imported, or the interface's, or nothing where neither has been loaded.
 */
export const yieldIconFrom =
  (tileset: () => TilesetDescriptor) =>
  (name: string): CanvasImageSource | null => {
    const set = tileset();

    if (set.yields !== undefined) {
      // One the pack has no word for, a game's plugin's, goes by its own name, as on the 2D map.
      const path = expandName(set.yields.sprite, {
        yield: set.yields.names[name] ?? name.toLowerCase(),
      });

      if (hasPreloadedImage(path, set)) {
        return getPreloadedImage(path, set);
      }
    }

    const art = interfaceArt(),
      path = interfaceSpriteName(`city/${name.toLowerCase()}`, art);

    return hasPreloadedImage(path, art) ? getPreloadedImage(path, art) : null;
  };

/**
 * Tells `changed` whenever the theme, light or dark, or the fonts loaded change, as the 2D map's banners are drawn again
 *  then (`MapView2D`), returning what stops it. Nothing where the page has none of these (the tests' DOM).
 */
export const onRestyled = (changed: () => void): (() => void) => {
  const observer =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => changed()),
    scheme = window.matchMedia?.('(prefers-color-scheme: dark)') ?? null,
    fonts = document.fonts ?? null,
    handler = (): void => changed();

  observer?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-ui-theme'],
  });
  // Older Safari's list has only `addListener`: there, they follow the theme only when it's chosen.
  scheme?.addEventListener?.('change', handler);
  fonts?.addEventListener?.('loadingdone', handler);

  return (): void => {
    observer?.disconnect();
    scheme?.removeEventListener?.('change', handler);
    fonts?.removeEventListener?.('loadingdone', handler);
  };
};

/**
 * The interface's banners, for the 3D map to hang below its cities (docs/3d-renderer.md §7.5): each city's painted
 *  alone, on a canvas of its own, by the layer the 2D map draws them with, at the 2D map's scale (`scale`), `density`
 *  of the canvas's pixels to each of the map's. Nothing where that layer paints none (the classic label), and painted
 *  again as the theme or the fonts loaded change, where they follow the theme. None at all for an interface whose layer
 *  paints no banner.
 */
export const cityBannersFor = (
  world: World,
  tileset: () => TilesetDescriptor,
  scale: () => number
): MapView3DDeps['cityBanners'] => {
  const labels = cityLabels.current();

  if (labels.layer.prototype.paintBanner === CityNames.prototype.paintBanner) {
    return undefined;
  }

  // The layer, laid out as the 2D map lays it now, over `canvas`: made afresh each time, so it reads the theme as it is.
  const layer = (canvas = document.createElement('canvas')) =>
    new labels.layer(world, scale(), nativeTileSize(tileset()), canvas);

  return {
    paint: (tile, density) => {
      const canvas = document.createElement('canvas'),
        painted = layer(canvas).paintBanner(tile, density);

      return painted === null ? null : { image: canvas, ...painted };
    },
    key: (tile) => layer().bannerKey(tile),
    giveWayToYields: labels.giveWayToYields,
    restyled: (changed) =>
      labels.followTheme ? onRestyled(changed) : (): void => {},
  };
};

// A canvas that a WebGL context has been taken on can't give a 2D one: one in its place, the same size, for the 2D map.
const canvasFor2D = (canvas: HTMLCanvasElement): HTMLCanvasElement => {
  if (canvas.getContext('2d') !== null) {
    return canvas;
  }

  const fresh = canvas.cloneNode(false) as HTMLCanvasElement;

  fresh.width = canvas.width;
  fresh.height = canvas.height;
  canvas.replaceWith(fresh);

  return fresh;
};

/** Whether games are drawn on the 3D map: asked for, and readied (`prepareMap3D`). */
export const map3dReady = (): boolean => factory !== null;

/**
 * The map a game is drawn on: the 3D map, once `prepareMap3D` has readied it, or else the 2D map. The 3D map is given
 *  what the 2D map is, with the world made here and the 2D art's sizes read as the 2D map's portal reads them, which
 *  the city screen still draws with. A 3D map that can't be made here after all (WebGL2 refused on the map's own
 *  canvas) leaves the game on the 2D map, and the player told why.
 */
export const makeMapView = (
  deps: MapView2DDeps,
  {
    debug = false,
    notify,
  }: {
    debug?: boolean;
    // The game's notices (`Notifications#receive`), which what the map has to say waits its turn among.
    notify?: (notification: Notification) => void;
  } = {}
): MapRenderer => {
  if (factory === null) {
    return new MapView2D(deps);
  }

  const world = new World(deps.world),
    tileset = () => mapTileset(world.topologyId()),
    zoom = (): number => {
      const set = tileset();

      return zoomFor(set, deps.options.get(zoomOption(set), defaultZoom(set)));
    };

  // The city screen's map is drawn with the art for the world's grid, as under the 2D map.
  setMapGrid(world.topologyId());

  try {
    return factory({
      activateUnit: deps.activateUnit,
      unitLooks: (type: string) => unitLooks.get(type),
      landmarkLooks: (type: string) => landmarkLooks.get(type),
      improvementLooks: (type: string) => improvementLooks.get(type),
      naturalWonderLooks: (type: string) => naturalWonderLooks.get(type),
      drawnTile,
      art: {
        id: () => tileset().id,
        scale: () => scaleOfZoom(zoom()),
        zoom,
      },
      // An option of its own (docs/3d-renderer.md §11), as each set's zoom is.
      cameraDistance: {
        // None chosen yet (`0`, the default), or nothing that's a distance: the camera's own.
        get: (): number | null => {
          const distance = options.get(MAP3D_DISTANCE_OPTION, 0);

          return typeof distance === 'number' &&
            Number.isFinite(distance) &&
            distance > 0
            ? distance
            : null;
        },
        set: (distance: number): void =>
          options.set(MAP3D_DISTANCE_OPTION, distance),
      },
      cityBanners: cityBannersFor(world, tileset, () => scaleOfZoom(zoom())),
      cityName,
      cityOpener: deps.cityOpener,
      coveredBy: deps.coveredBy ?? [],
      debug,
      lockVerticalEdges: deps.options.get('lockVerticalEdges', false),
      mapCanvas: deps.mapPortal,
      minimapCanvas: deps.minimapCanvas,
      // A set of models to try out, where the page asked for one, or else the ones that ship with civ.one: 0 A.D.'s
      //  ancient units and the realistic ones.
      models:
        modelsAsked !== undefined
          ? [modelsAsked]
          : hostedModelSets.map(({ manifest }) => ({ url: manifest })),
      playerId: deps.playerId,
      squares: mapSquares,
      transport: deps.transport,
      // An option of its own (docs/3d-renderer.md §6.2), changed in Options as the game goes on.
      unitSize: {
        get: (): number => unitSizeFor(options.get(MAP3D_UNIT_SIZE_OPTION, 1)),
        onChange: (changed: () => void): (() => void) =>
          options.onChange((key): void => {
            if (key === MAP3D_UNIT_SIZE_OPTION) {
              changed();
            }
          }),
      },
      unitBases: {
        get: (): boolean =>
          options.get(MAP3D_UNIT_BASES_OPTION, true) !== false,
        onChange: (changed: () => void): (() => void) =>
          options.onChange((key): void => {
            if (key === MAP3D_UNIT_BASES_OPTION) {
              changed();
            }
          }),
      },
      unitStatus,
      // What the game's plugins mark a unit with, on its flag: nothing asked of a unit while they mark nothing.
      unitMarks: (unit: Unit): readonly FlagMark[] =>
        hasUnitMarks() ? unitFlagMarksFor(unit) : [],
      // Whether the grid's lines are drawn (docs/3d-renderer.md §4.6), changed in Options as the game goes on.
      grid: {
        get: (): boolean => options.get(MAP3D_GRID_OPTION, false) === true,
        // `g` on the map: the option itself changed, so Options shows it and it's kept.
        toggle: (): void =>
          options.set(
            MAP3D_GRID_OPTION,
            options.get(MAP3D_GRID_OPTION, false) !== true
          ),
        onChange: (changed: () => void): (() => void) =>
          options.onChange((key): void => {
            if (key === MAP3D_GRID_OPTION) {
              changed();
            }
          }),
      },
      // How the colours are drawn (docs/3d-renderer.md §9.3), changed in Options as the game goes on.
      colours: {
        get: (): Colours =>
          coloursFor(options.get(MAP3D_COLOURS_OPTION, 'neutral')),
        onChange: (changed: () => void): (() => void) =>
          options.onChange((key): void => {
            if (key === MAP3D_COLOURS_OPTION) {
              changed();
            }
          }),
      },
      // How much is drawn (docs/3d-renderer.md §9.4), changed in Options as the game goes on.
      quality: {
        get: (): Quality =>
          qualityFor(options.get(MAP3D_QUALITY_OPTION, 'high')),
        onChange: (changed: () => void): (() => void) =>
          options.onChange((key): void => {
            if (key === MAP3D_QUALITY_OPTION) {
              changed();
            }
          }),
        // The first game times it, and draws less where it's slow.
        measure: {
          wanted: (): boolean => measuringWanted(),
          done: (quality: Quality): void =>
            keepMeasuredQuality(quality, options, sayLater(notify)),
        },
      },
      // How the unit awaiting orders is marked, as on the 2D map: the player's choice in Options, or the theme's.
      unitMarker: () => unitMarkerMode(options.get('unitMarker', 'theme')),
      // And in the theme's colour, as the 2D map's ring is.
      unitRing: () => ringColours().colour,
      // Options of their own (docs/3d-renderer.md §8.2), read at each move.
      walks: {
        speed: () => walkSpeedFor(options.get(MAP3D_WALKS_OPTION, 'normal')),
        rivals: (): boolean =>
          options.get(MAP3D_RIVALS_WALK_OPTION, true) !== false,
        onChange: (changed: () => void): (() => void) =>
          options.onChange((key): void => {
            if (
              key === MAP3D_WALKS_OPTION ||
              key === MAP3D_RIVALS_WALK_OPTION
            ) {
              changed();
            }
          }),
      },
      world,
      yieldIcon: yieldIconFrom(tileset),
      // A plugin's yield drawn in code (#1463), drawn again as one's registered or its game is left.
      yieldDrawing,
      // What the game's plugins mark a tile with, if they mark any.
      tileMarks: (): ((tile: Tile) => readonly TileMarkLook[]) | null =>
        hasTileMarks() ? tileMarksFor : null,
      // Whether all of them have their badges, changed in Options or with `v` as the game goes on.
      tileIcons: { get: tileIconsShown, onChange: onTileIconsChanged },
      // The names of the map's landmarks, written along them unless the player has them hidden (Options, or `n`):
      //  told as a landmark is found, more of one is seen, or the player's choice changes.
      landmarkNames: {
        get: (): readonly NamedLandmark[] =>
          landmarkNamesShown() ? shownLandmarks()?.all() ?? [] : [],
        whose: (): string => shownLandmarks()?.whose ?? '',
        onChange: (changed: () => void): (() => void) => {
          const stopLandmarks = onLandmarksChanged(changed),
            stopShown = onLandmarkNamesChanged(changed);

          return (): void => {
            stopLandmarks();
            stopShown();
          };
        },
      },
      artChanged: (changed: () => void): (() => void) => {
        const stopImages = onPreloadedImagesChanged(changed),
          stopYields = yieldKinds.onChange(changed),
          stopMarks = tileMarks.onChange(changed);

        return (): void => {
          stopImages();
          stopMarks();
          stopYields();
        };
      },
    });
  } catch (error) {
    console.error(error);
    tell(t('Map3D.not-started'));
    // The art's own icons from here on, as on the 2D map: what's drawn already keeps the 3D map's.
    useDrawnArt(false);

    return new MapView2D({ ...deps, mapPortal: canvasFor2D(deps.mapPortal) });
  }
};
