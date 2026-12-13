// The squares a city works, lit on the 3D map while the mouse rests on it (docs/3d-renderer.md §4.6, plan 3.5), and
//  while its screen is opened onto the map (#1444): a band on each, as the square under the pointer has
//  (`highlight.ts`), in two tones of blue (`litColours`), apart from the pointer's warm white, a battle's orange and
//  the active unit's ring; and what each yields it. Only where the game says which city works a square (`workedBy`)
//  and which squares are a city's, as it does for the player's own cities. Pure: the view says which city, and the
//  stage draws them.

import { HighlightMesh } from './highlight';

/**
 * How solid the bands are, a share of a band's own brightness (`HIGHLIGHT.edge` at the outline), as a battle's light's
 *  `peak` is for its own: a little more than the pointer's, so the dark edge and the light core each stand out by how
 *  dark or light they are, and less than a battle's, which is more urgent.
 */
export const WORKED_LIGHT = 1.3;

/** A square, as a city has its own. */
export type Square = { readonly x: number; readonly y: number };

/**
 * The squares `city` works, by key (`x,y`), of its own (`tiles`), as `tileAt` has each now: those that say it's the
 *  city working them (`workedBy`), its own square among them, each once. None for a city whose squares the game
 *  doesn't send, as a rival's.
 */
export const workedSquares = (
  city: { readonly id: string; readonly tiles?: readonly Square[] },
  tileAt: (
    x: number,
    y: number
  ) => { readonly workedBy?: { readonly id: string } | null } | null
): string[] => [
  ...new Set(
    (city.tiles ?? [])
      .filter(({ x, y }) => tileAt(x, y)?.workedBy?.id === city.id)
      .map(({ x, y }) => `${x},${y}`)
  ),
];

/**
 * The squares of `city`'s own (`tiles`), those it may work, by key (`x,y`), each once: none for a city whose squares
 *  the game doesn't send, as a rival's.
 */
export const citySquares = (city: {
  readonly tiles?: readonly Square[];
}): string[] => [...new Set((city.tiles ?? []).map(({ x, y }) => `${x},${y}`))];

/**
 * The squares the camera keeps in view while `city`'s screen is opened onto the map (#1444): its own, and any other
 *  that has a button in the opening (`shown`), as the tiles a plugin has the city's map show beyond its own (#1976),
 *  so each can be seen and clicked. Each once, by key (`x,y`).
 */
export const framedSquares = (
  city: { readonly tiles?: readonly Square[] },
  shown: readonly Square[]
): string[] => [
  ...new Set([...citySquares(city), ...shown.map(({ x, y }) => `${x},${y}`)]),
];

/** `meshes` as one band (`HighlightMesh`), each one's points and triangles after the last's, to be drawn at once. */
export const mergedBands = (
  meshes: readonly HighlightMesh[]
): HighlightMesh => {
  const points = meshes.reduce(
      (sum, { brightness }) => sum + brightness.length,
      0
    ),
    triangles = meshes.reduce((sum, { indices }) => sum + indices.length, 0),
    merged: HighlightMesh = {
      positions: new Float32Array(points * 3),
      indices: new Uint32Array(triangles),
      brightness: new Float32Array(points),
    };
  let point = 0,
    index = 0;

  meshes.forEach(({ positions, indices, brightness }) => {
    merged.positions.set(positions, point * 3);
    merged.brightness.set(brightness, point);
    indices.forEach((at, each) => (merged.indices[index + each] = at + point));
    point += brightness.length;
    index += indices.length;
  });

  return merged;
};

export default workedSquares;
