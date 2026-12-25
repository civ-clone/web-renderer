// Whether the player has chosen the 3D map (Options' Map, docs/3d-renderer-plan.md M7), as the options keep it, and
//  whether this page draws on it.

import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { MAP_OPTION, mapFor } from './map3dOptions';

/** Whether the 3D map is chosen now. */
export const map3dChosen = (
  kept: Pick<typeof options, 'get'> = options
): boolean => mapFor(kept.get(MAP_OPTION, '2d')) === '3d';

/** Whether this browser can draw the 3D map: three.js's renderer needs WebGL2. The context asked for is let go. */
export const hasWebGL2 = (): boolean => {
  try {
    const context = document.createElement('canvas').getContext('webgl2');

    context?.getExtension('WEBGL_lose_context')?.loseContext();

    return context !== null;
  } catch {
    return false;
  }
};

// Whether this page draws on the 3D map, once it's been asked.
let latched: boolean | null = null;

/**
 * Whether this page draws its games on the 3D map: as the player had chosen when it was first asked, for as long as
 *  the page lasts. What's drawn keeps its picture (`useDrawnArt`), so the other map takes a new page: Options loads
 *  one at once before a game, and hands a game over to one during it, or the choice waits for the next load.
 */
export const map3dHere = (): boolean => (latched ??= map3dChosen());

/**
 * Whether the page's 3D map's own options apply: whether it draws on the 3D map, once that's settled, and otherwise
 *  whether it's chosen, for the next game.
 */
export const map3dOptionsApply = (): boolean => latched ?? map3dChosen();

/** Whether the map chosen isn't the one this page draws on, which takes a new page: false before it's settled. */
export const map3dChoiceWaits = (): boolean =>
  latched !== null && latched !== map3dChosen();

/** Whether this page has drawn a map, so choosing the other takes a new page. */
export const map3dSettled = (): boolean => latched !== null;

/** Forgets which map this page draws on, as a fresh page would: for the tests. */
export const forgetMap3dHere = (): void => {
  latched = null;
};

export default map3dChosen;
