// How a mark on a tile looks (`tileMarks`), apart from the registry, which the 3D map's script can't have a copy of.

/**
 * How a mark looks: `draw` draws it in a box one unit across, from its top left, in code, as a plugin's yields are drawn
 *  (`yieldKinds`' `drawn`), on either map at any size. `id` says which look it is, with its version: the same id is the
 *  same drawing, which the 3D map draws once and puts on every tile that has it.
 */
export type TileMarkLook = {
  id: string;
  draw: (context: CanvasRenderingContext2D) => void;
};

/** How much of a tile’s width a mark takes: half, so one drawn 16 pixels square is drawn pixel for pixel on a 32 pixel tile. */
export const TILE_MARK_SIZE = 0.5;
