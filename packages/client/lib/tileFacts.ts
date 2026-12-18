// What's true of a tile, as every map draws it (#2182): what's on it, whether it's been seen, whether it's water, its
//  river, and the ways its road and railroad go. The 2D and 3D maps each choose their own pictures or shapes for it, from
//  the same answers.

import { Tile } from '@civ-clone/ui-protocol/types';

/** Whether `on`, a tile or a city, has the improvement, or building, named `name`. */
export const hasImprovement = (
  on: { improvements?: readonly { _: string }[] | null },
  name: string
): boolean => (on.improvements ?? []).some(({ _ }) => _ === name);

/** Whether the land of `tile` has the feature named `name`. */
export const hasTerrainFeature = (
  tile: Pick<Tile, 'terrain'>,
  name: string
): boolean => (tile.terrain?.features ?? []).some(({ _ }) => _ === name);

/** Whether a river runs through `tile`: Civ1's River terrain, or Civ2's River feature on any land. */
export const hasRiver = (tile: Pick<Tile, 'terrain'>): boolean =>
  tile.terrain?._ === 'River' || hasTerrainFeature(tile, 'River');

/** Whether the player has seen `tile`: one they haven't is sent as nothing, and stands in the world as `Unknown`. */
export const isSeen = (tile: Partial<Pick<Tile, 'terrain'>>): boolean =>
  (tile.terrain?._ ?? 'Unknown') !== 'Unknown';

/** Whether `tile` is water, sea or lake: the engine says so (`isWater`), or it's Ocean, however it was sent. */
export const isSea = (
  tile: Partial<Pick<Tile, 'isWater' | 'terrain'>>
): boolean => tile.isWater === true || tile.terrain?._ === 'Ocean';

/** A neighbour a road may go to: the way to it, as the map that asks names it, and what's there. */
export type RouteNeighbour<Way> = {
  way: Way;
  tile: Partial<Pick<Tile, 'city' | 'improvements'>>;
};

/** The ways a road or railroad leaves its tile, or that it's drawn on its own (`alone`). */
export type Route<Way> = { joins: Way[]; alone: boolean };

/** A tile's road and its railroad, each `null` where none is drawn. */
export type Routes<Way> = {
  road: Route<Way> | null;
  railroad: Route<Way> | null;
};

/**
 * How `tile`'s road and railroad join its neighbours. A road joins each neighbour with a road; a railroad joins each with
 *  a railroad or a city; and no road is drawn under a railroad going the same way. Where neither has anything to join,
 *  the tile's is drawn on its own, as a railroad if it is one: a road beside only a city isn't, and joins nothing. A
 *  railroad needs a road under it.
 *
 * `beside` gives the neighbours either may join, for a map that looks in different directions for each: it's only asked
 *  about a tile with a road. The two lists' ways are compared as they are, so one that isn't a string has to be the same
 *  object in both.
 */
export const routesOn = <Way>(
  tile: { improvements?: readonly { _: string }[] | null },
  beside: (kind: 'road' | 'railroad') => readonly RouteNeighbour<Way>[]
): Routes<Way> => {
  if (!hasImprovement(tile, 'Road')) {
    return { road: null, railroad: null };
  }

  const railroad = hasImprovement(tile, 'Railroad'),
    roads = beside('road')
      .filter(({ tile }) => hasImprovement(tile, 'Road'))
      .map(({ way }) => way),
    // Looked for on a road too: a road beside a railroad or a city isn't on its own.
    railroads = beside('railroad')
      .filter(
        ({ tile }) => Boolean(tile.city) || hasImprovement(tile, 'Railroad')
      )
      .map(({ way }) => way),
    alone = roads.length === 0 && railroads.length === 0;

  return {
    road: {
      joins: railroad ? roads.filter((way) => !railroads.includes(way)) : roads,
      alone: alone && !railroad,
    },
    railroad: railroad ? { joins: railroads, alone } : null,
  };
};
