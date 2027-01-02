import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { Tile } from '@civ-clone/ui-protocol/types';

/** What's drawn of a tile's land. */
export type DrawnLand = {
  // A terrain the maps know, or one's shape with what covers it from another, `Hills+Forest`.
  terrain: string;
  // The features to draw on it, by name.
  features: string[];
  // And the improvements.
  improvements: string[];
};

/**
 * How a game's tiles are drawn, where its rules put the land together otherwise than the maps do: Civilization IV's
 *  hills and woods are features of Grassland or Plains, say, where the maps draw `Hills` and `Forest` as terrains. Given
 *  a tile as the rules have it, which it leaves as it is. Only what's drawn changes: what a tile is called, and everything
 *  that reads it, stays the rules'.
 */
export type TileLook = (tile: Tile) => DrawnLand;

export const tileLooks = new Registry<TileLook>('tile look');

// Read for each tile as it's drawn, so kept as a list, and most games have none.
let looks: TileLook[] = [];

tileLooks.onChange((): void => {
  looks = tileLooks.entries().map(([, look]) => look);
});

/** The name of what covers the ground of `terrain`, for a map that draws it flat: `Forest` of `Hills+Forest`. */
export const coverOf = (terrain: string): string =>
  terrain.slice(terrain.lastIndexOf('+') + 1);

/** `tile` as it's drawn: itself, but where the game played has a look for its land. */
export const drawnTile = (tile: Tile): Tile => {
  if (looks.length === 0 || tile.terrain._ === 'Unknown') {
    return tile;
  }

  return looks.reduce((drawn: Tile, look): Tile => {
    const { terrain, features, improvements } = look(drawn);

    return {
      ...drawn,
      terrain: {
        ...drawn.terrain,
        _: terrain,
        features: features.map(
          (name) =>
            drawn.terrain.features.find(({ _ }) => _ === name) ??
            ({ _: name } as Tile['terrain']['features'][number])
        ),
      },
      improvements: improvements.map(
        (name) =>
          drawn.improvements.find(({ _ }) => _ === name) ??
          ({ _: name } as Tile['improvements'][number])
      ),
    };
  }, tile);
};

/** `tile` as a flat map draws it, its ground's shape left out where something covers it. */
export const drawnFlat = (tile: Tile): Tile => {
  const drawn = drawnTile(tile),
    cover = coverOf(drawn.terrain._);

  return cover === drawn.terrain._
    ? drawn
    : { ...drawn, terrain: { ...drawn.terrain, _: cover } };
};

export default drawnTile;
