import {
  CityRegistry,
  instance as cityRegistryInstance,
} from '@civ-clone/core-city/CityRegistry';
import { Rubble, instance as rubbleInstance } from '../lib/rubble';
import {
  Turn,
  instance as turnInstance,
} from '@civ-clone/core-turn-based-game/Turn';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Tile from '@civ-clone/core-world/Tile';
import UndiscoveredTile from '@civ-clone/core-player-world/UndiscoveredTile';

/**
 * The rubble of a city destroyed on a square, as it breaks down over the turns after (`lib/rubble.ts`): who built the
 *  city, and how far it's gone, for the 3D map to draw. `null` where there's none, and the tile's then sent without it
 *  (`fullTile`, `Client/visibilityFilter.ts`). `null` for a tile the player hasn't discovered too, whatever's there: it's
 *  sent with its place, which is all rubble's looked up by.
 */
export const rubble = (
  rubbles: Rubble = rubbleInstance,
  cities: CityRegistry = cityRegistryInstance,
  turn: Turn = turnInstance
): AdditionalData =>
  new AdditionalData(Tile, 'rubble', (tile: Tile) =>
    tile instanceof UndiscoveredTile
      ? null
      : rubbles.on(tile, turn.value(), cities)
  );

export default rubble;
