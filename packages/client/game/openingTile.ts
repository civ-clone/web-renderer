import { Player, Tile } from '@civ-clone/ui-protocol/types';

// Where the map opens as a game's first turn is handed over (#2176), or before it, where a loaded game goes on with
//  another player's turn (#2266), rather than wherever that happens to be in view
//  from the map's corner, which is often unexplored, and black.
//
// It opens on the player's capital, the city with their Palace, or their first city where none has one: in a loaded
//  game (#826), and in a new one that starts with cities, as a scenario's does (#2353). With no city, as a new game
//  of Civilization starts, it opens on their first unit (#705). Where the map has edges and the capital is near one,
//  the view stops at the edge, so the capital is in view but not in the middle. A unit waiting for orders elsewhere is then brought into view as
//  usual. A game being watched stays as it is, and so does every turn after the first.

export type OpeningTileOptions = {
  /** Whether the map is yet to be opened since the game was started or loaded on this page. */
  firstTurn: boolean;
  /** Whether a save was loaded, rather than a new game started: it opens the same either way. */
  loaded: boolean;
  /** Whether the game is watched rather than played (#607). */
  observing: boolean;
};

export const openingTile = (
  player: Pick<Player, 'cities' | 'units'>,
  { firstTurn, observing }: OpeningTileOptions
): Tile | undefined =>
  firstTurn && !observing
    ? (
        player.cities.find((city) =>
          (city.improvements ?? []).some(({ _ }) => _ === 'Palace')
        ) ?? player.cities[0]
      )?.tile ?? player.units[0]?.tile
    : undefined;

export default openingTile;
