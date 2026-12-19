import { City, Tile } from '@civ-clone/ui-protocol/types';
import { netTileYields, squareCity, squareYields } from './yieldMap';
import { isSeen } from './tileFacts';

// What the tooltips over the map are about, and what's true of the tile one describes (#2183): an interface words them
//  and draws them.

/** What a tooltip over the map is about: a city comes with the tile it's on, where tiles have tooltips. */
export type TooltipSubject =
  | { about: 'city'; city: City; tile: Tile | null }
  | { about: 'tile'; tile: Tile };

/**
 * What a tooltip is about, over `city`'s banner, if it's over one, and `tile`: a city seen in full, which is one of the
 *  player's own, has what it's building (#747), and any other has nothing more to say than its tile (#274). A tile has one
 *  where `tiles` says they're shown (#748), and the player has seen it. With one of the player's own cities on it, it's
 *  about both, as its banner is.
 */
export const tooltipSubject = (
  tile: Tile | null,
  city: City | null,
  tiles: boolean
): TooltipSubject | null => {
  const shown = tiles && tile !== null && isSeen(tile) ? tile : null,
    own = [city, shown?.city].find((on) => on?.build);

  if (own) {
    return { about: 'city', city: own, tile: shown };
  }

  return shown === null ? null : { about: 'tile', tile: shown };
};

/** What a tile's tooltip says of it. Names are the engine's, for the interface to word. */
export type TileSummary = {
  terrain: string;
  /** A special resource, or a river. */
  features: string[];
  /** In the order the map draws them: Food, Production, Trade. */
  yields: { _: string; value: number }[];
  /** How much better a unit defends there, as a share (`0.5` is half as well again), or nothing where it's no better. */
  defenceBonus: number | null;
  /** The moves it takes to go there, or nothing where no unit can, or the rules don't say. */
  movementCost: number | null;
  improvements: string[];
  city: City | null;
  /** The city there is another civilization's. */
  rival: boolean;
  /** The player's own city working it, where there's no city on it: a rival's isn't said, as the map doesn't show it. */
  workedBy: City | null;
};

/**
 * What `tile` is, as `playerId` sees it: all of it is what the client already holds or the engine sends with the
 *  terrain (#274).
 */
export const tileSummary = (
  tile: Tile,
  playerId: string | null
): TileSummary => {
  const { city, improvements, terrain, workedBy } = tile;

  return {
    terrain: terrain._,
    features: terrain.features.map(({ _ }) => _),
    // What the tile yields the city on it or working it, where the rules say that differs (M2c, Civ2).
    yields: netTileYields(squareYields(tile, squareCity(tile))).sort(
      (a, b) => a._.charCodeAt(0) - b._.charCodeAt(0)
    ),
    defenceBonus:
      terrain.defence !== undefined && terrain.defence > 1
        ? terrain.defence - 1
        : null,
    movementCost: terrain.movementCost ?? null,
    improvements: improvements.map(({ _ }) => _),
    city: city ?? null,
    rival: !!city && city.player.id !== playerId,
    workedBy: !city && workedBy?.player.id === playerId ? workedBy! : null,
  };
};

export default tileSummary;
