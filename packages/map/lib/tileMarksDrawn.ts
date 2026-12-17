import { hasTileMarks, tileMarksFor } from '@civ-clone/ui-client/lib/tileMarks';
import { Tile } from '@civ-clone/ui-protocol/types';
import { TileMarkLook } from '@civ-clone/ui-client/lib/tileMarkLook';
import { tileIconsShown } from '@civ-clone/ui-client/lib/tileIcons';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { hasPreloadedImage } from '@civ-clone/ui-assets/lib/getPreloadedImage';

/** How a tile's marks (`tileMarks`) are drawn on the 2D map. */
export type TileMarksDrawn = {
  /** The one drawn over the whole tile, as a special is, with its sprite, or null. */
  sprite: { name: string; insteadOf?: readonly string[] } | null;
  /** Those drawn as badges in the tile's corner: the rest, or every one while the player has the icons shown. */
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
    // The first of the look's sprites the pack has.
    nameOf = ({ sprite }: TileMarkLook): string | undefined =>
      [sprite?.name ?? []]
        .flat()
        .find((name) => hasPreloadedImage(name, tileset)),
    shown = looks.find(
      (look) =>
        !tile.goodyHut &&
        nameOf(look) !== undefined &&
        (tile.terrain.features ?? []).every(
          ({ _ }) =>
            drawnAsTerrain.includes(_) || look.sprite?.insteadOf?.includes(_)
        )
    );

  return {
    sprite:
      shown === undefined
        ? null
        : {
            name: nameOf(shown)!,
            insteadOf: shown.sprite?.insteadOf,
          },
    badges: tileIconsShown() ? looks : looks.filter((look) => look !== shown),
  };
};

export default tileMarksDrawn;
