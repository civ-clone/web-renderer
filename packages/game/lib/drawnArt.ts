// The interface's icons while a game is on the 3D map (#1463): every yield's, in every screen, is the one drawn in
//  code for that map (`drawnIcons.ts`), not the theme's or the game's pixel art, so the map and the screens round it
//  are of a piece. On the 2D map they're the art's own, as before. Chosen as a game starts, before anything of it is
//  drawn: what's drawn keeps its picture, so the other map takes a new page, as it does anyway (`map3dHere`).

import {
  DRAWN_ICONS,
  drawIcon,
  drawsIcon,
} from '@civ-clone/ui-client/lib/drawnIcons';
import { DrawnSprite, assetStore } from '@civ-clone/ui-assets/AssetStore';
import { CORRUPTION_SPRITE } from '@civ-clone/ui-assets/components/lib/corruptionIcon';
import { groupIcons } from '@civ-clone/ui-assets/lib/groupIcons';
import { useDrawnSprites } from '@civ-clone/ui-assets/lib/interfaceArt';

/**
 * The interface's name for each sprite drawn in code, and the drawing it is: each group of yields', corruption's, and
 *  the status bar's suns, from calm to hot (#1806).
 */
export const drawnInterfaceSprites = (): [sprite: string, drawing: string][] =>
  [
    ...Object.entries(groupIcons).map(([group, sprite]): [string, string] => [
      sprite,
      group,
    ]),
    [CORRUPTION_SPRITE, 'Corruption'] as [string, string],
    ...[0, 25, 50, 75].map((warming): [string, string] => [
      `status/pollution_${warming}`,
      `Sun${warming}`,
    ]),
  ].filter(([, drawing]) => drawsIcon(drawing));

/** Where the asset store keeps the drawing `drawing`: by which drawings these are, so a change of them is a new key. */
export const drawnKey = (drawing: string): string =>
  `drawn/${DRAWN_ICONS}/${drawing}`;

const sprite =
  (drawing: string): DrawnSprite =>
  (size) => {
    const canvas = document.createElement('canvas');

    canvas.width = size;
    canvas.height = size;

    const context = canvas.getContext('2d');

    if (context !== null) {
      drawIcon(context, drawing, 0, 0, size);
    }

    return canvas;
  };

let drawing = false;

/**
 * Has every screen draw the icons made for the 3D map (`drawn`), or the art's own again. Nothing where it's as asked
 *  already.
 */
export const useDrawnArt = (drawn: boolean): void => {
  if (drawn === drawing) {
    return;
  }

  drawing = drawn;

  const sprites = drawn ? drawnInterfaceSprites() : [];

  // The names first: the store tells what's drawn already that the sprites have changed, which asks by name.
  useDrawnSprites(
    drawn ? new Map(sprites.map(([as, name]) => [as, drawnKey(name)])) : null
  );
  assetStore.setDrawn(
    new Map(sprites.map(([, name]) => [drawnKey(name), sprite(name)]))
  );
};

export default useDrawnArt;
