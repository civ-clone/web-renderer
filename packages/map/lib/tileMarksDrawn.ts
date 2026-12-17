import { hasTileMarks, tileMarksFor } from '@civ-clone/ui-client/lib/tileMarks';
import { Tile } from '@civ-clone/ui-protocol/types';
import { TileMarkLook } from '@civ-clone/ui-client/lib/tileMarkLook';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { hasPreloadedImage } from '@civ-clone/ui-assets/lib/getPreloadedImage';

/** How a tile's marks (`tileMarks`) are drawn on the 2D map. */
export type TileMarksDrawn = {
  /** The one drawn over the whole tile, as a special is, with its sprite, or null. */
  sprite: NonNullable<TileMarkLook['sprite']> | null;
  /** The rest, drawn as badges in the tile's corner. */
  badges: readonly TileMarkLook[];
};

const NONE: TileMarksDrawn = { sprite: null, badges: [] };

/**
 * Which of `tile`'s marks is drawn over it with a sprite of `tileset`'s (by `Landscape`), and which are badges (by
 *  `TileMarks`): one answer for both layers, so each mark is drawn once. The first mark that names a sprite the pack has
 *  is the one, as a second would cover it; and none is on a tile with something else to see there, a hut or a special the
 *  sprite doesn't stand in for (`insteadOf`), which it would cover too.
 */
export const tileMarksDrawn = (
  tile: Tile,
  tileset: TilesetDescriptor
): TileMarksDrawn => {
  if (!hasTileMarks()) {
    return NONE;
  }

  const looks = tileMarksFor(tile),
    drawnAsTerrain = tileset.families.terrain.features ?? [],
    shown = looks.find(
      ({ sprite }) =>
        sprite !== undefined &&
        !tile.goodyHut &&
        hasPreloadedImage(sprite.name, tileset) &&
        (tile.terrain.features ?? []).every(
          ({ _ }) => drawnAsTerrain.includes(_) || sprite.insteadOf?.includes(_)
        )
    );

  return {
    sprite: shown?.sprite ?? null,
    badges: looks.filter((look) => look !== shown),
  };
};

export default tileMarksDrawn;
