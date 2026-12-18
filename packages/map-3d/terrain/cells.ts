// How the land's mesh cuts each of its cells into two triangles (`chunks.ts`), for all that's laid on it to follow.

/**
 * How high a cell of the land's mesh has to have a corner under for its triangles to be cut to keep under the water
 *  (`splitsDown`): the sea's level, as the water's drawn only where the land it reads is under it, which needs a corner
 *  under it. Elsewhere they're cut the same way everywhere, as they always were.
 */
export const SPLIT_NEAR_WATER = 0;

/**
 * Whether a cell of the land's mesh, its corners as high as these, is cut between its top-left and bottom-right
 *  corners rather than between the other two: where a corner's under the sea's level, along the lower of its two
 *  diagonals, so its triangles are nowhere over the surface blended between its corners, which is where the water
 *  reads the land (`water.ts`), and the land never stands up through the water in a straight line across a cell. So a
 *  swamp's small pool, a cell or two across, keeps its rounded shore.
 */
export const splitsDown = (
  topLeft: number,
  topRight: number,
  bottomLeft: number,
  bottomRight: number
): boolean =>
  Math.min(topLeft, topRight, bottomLeft, bottomRight) < SPLIT_NEAR_WATER &&
  topLeft + bottomRight < topRight + bottomLeft;

/**
 * The height across a cell of the land's mesh at (`fu`, `fv`) of the way across and down it, as its triangles draw it
 *  (`splitsDown`).
 */
export const cellHeight = (
  topLeft: number,
  topRight: number,
  bottomLeft: number,
  bottomRight: number,
  fu: number,
  fv: number
): number =>
  splitsDown(topLeft, topRight, bottomLeft, bottomRight)
    ? fv >= fu
      ? topLeft + (bottomRight - bottomLeft) * fu + (bottomLeft - topLeft) * fv
      : topLeft + (topRight - topLeft) * fu + (bottomRight - topRight) * fv
    : fu + fv <= 1
    ? topLeft + (topRight - topLeft) * fu + (bottomLeft - topLeft) * fv
    : bottomRight +
      (bottomLeft - bottomRight) * (1 - fu) +
      (topRight - bottomRight) * (1 - fv);
