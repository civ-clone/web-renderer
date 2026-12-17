// How a mark on a tile looks (`tileMarks`), apart from the registry, which the 3D map's script can't have a copy of.

/**
 * How a mark looks: `draw` draws it in a box one unit across, from its top left, in code, as a plugin's yields are drawn
 *  (`yieldKinds`' `drawn`), on either map at any size. `id` says which look it is, with its version: the same id is the
 *  same drawing, which the 3D map draws once and puts on every tile that has it.
 *
 * `sprite` is how it looks on the 2D map in a pack that has that sprite (`name`, as the pack names it, such as
 *  `terrain/depositiron`, which the plugin brings through `pluginArt`; or several, the first the pack has being drawn):
 *  over the whole tile, as the pack's specials are, in place of the badge, or with it while the player has the icons
 *  shown (`tileIcons`). Only the first of a tile's marks that has one is drawn so, the rest being badges. `insteadOf`
 *  names the specials it stands in for (the engine's class names, `Iron`), which aren't drawn under it. On a tile with
 *  any other, or a hut, it's the badge, so both can be seen.
 *
 * `special` is the special the 3D map draws on the tile, as if the tile had that feature (the engine's class name,
 *  `Horse`), in place of the badge, or with it as a `sprite` is: for a mark that stands for one its game no longer tells
 *  the map of. Left out, none.
 */
export type TileMarkLook = {
  id: string;
  draw: (context: CanvasRenderingContext2D) => void;
  sprite?: {
    name: string | readonly string[];
    insteadOf?: readonly string[];
  };
  special?: string;
};

/** How much of a tile’s width a mark takes: half, so one drawn 16 pixels square is drawn pixel for pixel on a 32 pixel tile. */
export const TILE_MARK_SIZE = 0.5;
