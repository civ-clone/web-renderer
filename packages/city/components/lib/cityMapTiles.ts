import {
  City as CityData,
  Coordinate,
  PlayerTile,
} from '@civ-clone/ui-protocol/types';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import Transport from '@civ-clone/ui-client/Transport';

/**
 * Tiles a game's plugin has the city screen's map show beyond the city's own (#1976), such as the ring a city's
 *  borders can still grow into. `tiles` gives them for a city, by where they are in the world, or none. They're drawn
 *  dimmed, as tiles the city doesn't work, round its own; with no entry, or none giving any, the map is as it was.
 * `unusable`, where it's given, names tiles of the city's own that it can't work, though nothing else on the map says
 *  so, such as one another city's borders hold, each with why, in words, where the plugin can say: they're dimmed as
 *  those beyond are, said not to be workable, and a click on one doesn't work it.
 */
export type CityMapExtent = {
  order: number;
  tiles: (city: CityData) => Coordinate[];
  unusable?: (city: CityData) => CityMapUnusable[];
};

/** A tile of the city's own it can't work (`CityMapExtent#unusable`): where it is, and why, where that's known. */
export type CityMapUnusable = Coordinate & { reason?: string };

/**
 * What a tile's action can use: how to reach the game. Only asked for on a city the player can change: a screen that
 *  only shows a city has no buttons on its map.
 */
export type CityTileActionContext = {
  transport: Transport;
};

/**
 * What a plugin offers to do with a tile on the city screen's map, as a click on it: what it's called (its cost said
 *  in it), whether it can be done now, and why not where it can't. `run` does it, asking the player first where it
 *  spends anything: the renderer knows nothing of what it is.
 * `mark`, where it's given, is drawn on the tile itself, a few characters such as its price (a marked yield,
 *  `yieldMark`, drawn as its icon), and the tile is ringed: so the player sees which tiles a click does something on
 *  without pointing at each. Its label says it in words, for the keyboard and a screen reader: it may mark yields
 *  too, as the city screen's text does, and the tile's tooltip and label say it without them.
 */
export type CityTileAction = {
  enabled: boolean;
  label: string;
  mark?: string;
  reason?: string;
  // What it gives back is ignored, but for a promise, whose failure is logged.
  run: () => unknown;
};

/**
 * An action a game's plugin offers for a tile on the city screen's map (#1976), such as buying it with gold: `action`
 *  gives it for a tile and the city, or nothing. A tile with an action does that on a click, rather than being
 *  worked or freed, so offer one only for a tile the city can't work: one it doesn't hold, say.
 */
export type CityTileActionEntry = {
  action: (
    tile: PlayerTile,
    city: CityData,
    context: CityTileActionContext
  ) => CityTileAction | null;
  order: number;
};

const ordered = (id: string, order: unknown): void => {
  if (!Number.isFinite(order)) {
    throw new TypeError(`${id}'s order must be a number.`);
  }
};

export const cityMapExtents = new Registry<CityMapExtent>(
  'city map extent',
  (extent, id): void => {
    const { order, tiles, unusable } = (extent ?? {}) as Partial<CityMapExtent>;

    ordered(id, order);

    if (typeof tiles !== 'function') {
      throw new TypeError(`${id} must have a tiles function.`);
    }

    if (unusable !== undefined && typeof unusable !== 'function') {
      throw new TypeError(`${id}'s unusable must be a function.`);
    }
  }
);

export const cityTileActions = new Registry<CityTileActionEntry>(
  'city tile action',
  (entry, id): void => {
    const { action, order } = (entry ?? {}) as Partial<CityTileActionEntry>;

    ordered(id, order);

    if (typeof action !== 'function') {
      throw new TypeError(`${id} must have an action function.`);
    }
  }
);

// Each registry's entries in order, sorted once until it changes: the city map asks for every tile it draws.
const sorted = new WeakMap<Registry<any>, [string, any][]>(),
  watched = new WeakSet<Registry<any>>();

const byOrder = <Entry extends { order: number }>(
  registry: Registry<Entry>
): [string, Entry][] => {
  const known = sorted.get(registry);

  if (known !== undefined) {
    return known;
  }

  const entries = registry.entries().sort(([, a], [, b]) => a.order - b.order);

  // Watched once, the first time it's sorted.
  if (!watched.has(registry)) {
    watched.add(registry);
    registry.onChange(() => sorted.delete(registry));
  }

  sorted.set(registry, entries);

  return entries;
};

const isCoordinate = (value: unknown): value is Coordinate =>
  typeof value === 'object' &&
  value !== null &&
  Number.isInteger((value as Coordinate).x) &&
  Number.isInteger((value as Coordinate).y);

/**
 * The tiles the plugins have the city's map show beyond the city's own, each once, none of the city's. One that
 *  fails, or gives something else, is logged and left out.
 */
export const cityMapExtra = (city: CityData): Coordinate[] => {
  const own = new Set(city.tiles.map(({ x, y }) => `${x},${y}`)),
    found = new Map<string, Coordinate>();

  byOrder(cityMapExtents).forEach(([id, extent]) => {
    try {
      const tiles = extent.tiles(city);

      if (!Array.isArray(tiles) || !tiles.every(isCoordinate)) {
        throw new TypeError(`${String(tiles)} are no tiles.`);
      }

      tiles.forEach(({ x, y }) => {
        const key = `${x},${y}`;

        if (!own.has(key) && !found.has(key)) {
          found.set(key, { x, y });
        }
      });
    } catch (error) {
      console.error(`The ${id} city map extent couldn't be read:`, error);
    }
  });

  return [...found.values()];
};

/**
 * The tiles of the city's own the plugins say it can't work (`CityMapExtent#unusable`), by where they are in the
 *  world (`x,y`), each with why, or `null` where none says. The first to name a tile says why. One that fails, or
 *  gives something else, is logged and left out; a tile that isn't one of the city's own is left out.
 */
export const cityMapUnusable = (city: CityData): Map<string, string | null> => {
  const own = new Set(city.tiles.map(({ x, y }) => `${x},${y}`)),
    found = new Map<string, string | null>();

  byOrder(cityMapExtents).forEach(([id, extent]) => {
    if (extent.unusable === undefined) {
      return;
    }

    try {
      const tiles = extent.unusable(city);

      if (
        !Array.isArray(tiles) ||
        !tiles.every(
          (tile) =>
            isCoordinate(tile) &&
            ((tile as CityMapUnusable).reason === undefined ||
              typeof (tile as CityMapUnusable).reason === 'string')
        )
      ) {
        throw new TypeError(`${String(tiles)} are no tiles.`);
      }

      tiles.forEach(({ x, y, reason }) => {
        const key = `${x},${y}`;

        if (own.has(key) && !found.has(key)) {
          found.set(key, reason?.trim() || null);
        }
      });
    } catch (error) {
      console.error(
        `The ${id} city map extent's unusable tiles couldn't be read:`,
        error
      );
    }
  });

  return found;
};

/**
 * The actions the plugins offer for a tile on the city's map, in order. One that fails, or gives something else, is
 *  logged and left out.
 */
export const cityTileActionsFor = (
  tile: PlayerTile,
  city: CityData,
  context: CityTileActionContext
): CityTileAction[] =>
  byOrder(cityTileActions).flatMap(([id, entry]): CityTileAction[] => {
    try {
      const action = entry.action(tile, city, context);

      if (action === null || action === undefined) {
        return [];
      }

      if (
        typeof action !== 'object' ||
        typeof action.label !== 'string' ||
        typeof action.enabled !== 'boolean' ||
        typeof action.run !== 'function' ||
        (action.mark !== undefined && typeof action.mark !== 'string')
      ) {
        throw new TypeError(`${String(action)} is no action.`);
      }

      // One that fails when it's done is logged with whose it is, as one that fails to be read is.
      const failed = (error: unknown): void =>
        console.error(`The ${id} city tile action failed:`, error);

      return [
        {
          ...action,
          run: (): void => {
            try {
              const done = action.run();

              if (done instanceof Promise) {
                done.catch(failed);
              }
            } catch (error) {
              failed(error);
            }
          },
        },
      ];
    } catch (error) {
      console.error(`The ${id} city tile action couldn't be read:`, error);

      return [];
    }
  });
