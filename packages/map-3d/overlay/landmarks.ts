// A city's landmarks on the 3D map (docs/3d-renderer.md §7.3, plan 4.0 and 4.2): those of its buildings the map draws
//  among its houses, by their type names, as the rules name them, each where its sprawl finds room for it
//  (`sprawl.ts`), built by code in its owner's era (`overlayMesh.ts`). So far a capital's palace. A rival's buildings
//  aren't sent, so only your own cities have landmarks.

/** The buildings the map draws as landmarks, by type name, in the order they're found room for. */
export const LANDMARKS = ['Palace'] as const;

/** A building the map draws as a landmark. */
export type Landmark = (typeof LANDMARKS)[number];

/** Which of the buildings named `names` the map draws as landmarks, in `LANDMARKS`' order, whatever theirs is. */
export const landmarksOf = (names: readonly string[]): Landmark[] =>
  LANDMARKS.filter((name) => names.includes(name));

/**
 * How wide a palace is across its front, and how deep: about three lots by two. With a street out every way, there's
 *  room for it on the square and diamond grids only on the last ring out its sprawl tries inside the walls, so a
 *  larger one would leave some capitals with none: the sprawl suite's check says where.
 */
export const PALACE = { width: 0.16, depth: 0.1 } as const;

export default landmarksOf;
