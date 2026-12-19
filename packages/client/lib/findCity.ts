import { City, Tile } from '@civ-clone/ui-protocol/types';
import { OpenedFindCity, gameWindows } from './gameWindows';
import { cityNameText } from '../components/lib/city';
import { closesWithGame } from '@civ-clone/ui-platform/lib/opened';

// Find City (#346): every city on the tiles the player holds, their own and the rivals' they've seen, by name. What the
//  map already knows, so nothing is asked of the engine (#274).

/** A city that can be found, and where it is. */
export type KnownCity = { city: City; tile: Tile };

/** Each city on `tiles`, by name. */
export const knownCities = (tiles: Tile[]): KnownCity[] =>
  tiles
    .filter((tile) => tile.city)
    .map((tile) => ({ city: tile.city as City, tile }))
    .sort((a, b) => cityNameText(a.city).localeCompare(cityNameText(b.city)));

// The one open now: the menu's row can ask again while it's up, and two would only be in each other's way.
let open: OpenedFindCity | null = null;

/** Asks which of the cities on `tiles` to `show`. */
export const openFindCity = (
  tiles: Tile[],
  show: (tile: Tile) => void
): OpenedFindCity => {
  if (open !== null) {
    open.focus();

    return open;
  }

  const opened = closesWithGame(
    gameWindows.current().findCity(knownCities(tiles), show)
  );

  open = opened;
  opened.on('close', () => {
    if (open === opened) {
      open = null;
    }
  });

  return opened;
};

export default openFindCity;
