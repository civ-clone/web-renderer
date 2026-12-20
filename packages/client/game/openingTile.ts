import { Player, Tile } from '@civ-clone/ui-protocol/types';

// Where the map opens as a game's first turn is handed over (#2176), or before it, where a loaded game goes on with
//  another player's turn (#2266), rather than wherever that happens to be in view
//  from the map's corner, which is often unexplored, and black.
//
// A new game opens on the player's start (#705): their first unit. A loaded one opens on the player's first city, or
//  their first unit if they have no city (#826). A unit waiting for orders elsewhere is then brought into view as
//  usual. A game being watched stays as it is, and so does every turn after the first.

export type OpeningTileOptions = {
  /** Whether the map is yet to be opened since the game was started or loaded on this page. */
  firstTurn: boolean;
  /** Whether a save was loaded, rather than a new game started. */
  loaded: boolean;
  /** Whether the game is watched rather than played (#607). */
  observing: boolean;
};

export const openingTile = (
  player: Pick<Player, 'cities' | 'units'>,
  { firstTurn, loaded, observing }: OpeningTileOptions
): Tile | undefined =>
  firstTurn && !observing
    ? (loaded ? player.cities[0]?.tile : undefined) ?? player.units[0]?.tile
    : undefined;

export default openingTile;
