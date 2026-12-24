// The interface's icons while a game is on the 3D map (#1463): every yield's, in every screen, is the one drawn in
//  code for that map (`drawnIcons.ts`), not the theme's or the game's pixel art, so the map and the screens round it
//  are of a piece. On the 2D map they're the art's own, as before. Chosen as a game starts, before anything of it is
//  drawn: what's drawn keeps its picture, so the other map takes a new page, as it does anyway (`map3dHere`). A
//  plugin's yield with a drawing of its own (`yieldKinds`) is drawn so too, from when it's registered to when its game
//  is left.

import {
  DRAWN_ICONS,
  drawIcon,
  drawsIcon,
} from '@civ-clone/ui-client/lib/drawnIcons';
import { DrawnSprite, assetStore } from '@civ-clone/ui-assets/AssetStore';
import { CORRUPTION_SPRITE } from '@civ-clone/ui-assets/components/lib/corruptionIcon';
import { groupIcons } from '@civ-clone/ui-assets/lib/groupIcons';
import {
  orderMarkSprite,
  orderMarks,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import { useDrawnSprites } from '@civ-clone/ui-assets/lib/interfaceArt';
import { yieldKinds } from '@civ-clone/ui-assets/lib/yieldKinds';

/**
 * The interface's name for each sprite drawn in code, and the drawing it is: each group of yields', corruption's, and
 *  the status bar's suns, from calm to hot (#1806), and the Heal order's cross (`orderMarks`).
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
    [orderMarkSprite('heal'), 'OrderHeal'] as [string, string],
  ].filter(([, drawing]) => drawsIcon(drawing));

/** Where the asset store keeps the drawing `drawing`: by which drawings these are, so a change of them is a new key. */
export const drawnKey = (drawing: string): string =>
  `drawn/${DRAWN_ICONS}/${drawing}`;

/**
 * The interface's name for each plugin's yield drawn in code (`YieldKind.drawn`), the key it's kept by, with its
 *  version, so a picture of an older drawing isn't used, and what draws it in a box one unit across. Not a yield drawn
 *  here already, or one with no sprite to stand in for, or one whose sprite a built-in drawing is (`city/gold`): those
 *  keep theirs. And each order mark a plugin draws so (`OrderMark.drawn`), as `order/<name>`, but for a built-in one.
 */
export const drawnPluginSprites = (): [
  sprite: string,
  key: string,
  draw: (context: CanvasRenderingContext2D) => void
][] => {
  const builtIn = new Set(drawnInterfaceSprites().map(([sprite]) => sprite));

  return [
    ...yieldKinds
      .entries()
      .filter(
        ([name, { icon, drawn }]) =>
          icon !== undefined &&
          drawn !== undefined &&
          !drawsIcon(name) &&
          !builtIn.has(icon) &&
          // An order mark's sprite is the mark's.
          !icon.startsWith('order/')
      )
      .map(
        ([name, { icon, drawn }]): [
          string,
          string,
          (context: CanvasRenderingContext2D) => void
        ] => [icon!, `drawn/plugin/${name}/${drawn!.version}`, drawn!.draw]
      ),
    ...orderMarks
      .entries()
      .filter(
        ([name, { drawn }]) =>
          drawn !== undefined && !builtIn.has(orderMarkSprite(name))
      )
      .map(
        ([name, { drawn }]): [
          string,
          string,
          (context: CanvasRenderingContext2D) => void
        ] => [
          orderMarkSprite(name),
          `drawn/plugin-order/${name}/${drawn!.version}`,
          drawn!.draw,
        ]
      ),
  ];
};

// Each drawing's sprite, made once, so the store knows it for the one it has drawn already (#1881).
const spritesMade = new WeakMap<
  (context: CanvasRenderingContext2D) => void,
  DrawnSprite
>();

const sprite = (
  draw: (context: CanvasRenderingContext2D) => void
): DrawnSprite => {
  const made: DrawnSprite =
    spritesMade.get(draw) ?? ((size) => paint(draw, size));

  spritesMade.set(draw, made);

  return made;
};

// The built-in icons' drawings, by name, each the one function.
const builtInDraws = new Map(
  drawnInterfaceSprites().map(([, name]) => [
    name,
    (context: CanvasRenderingContext2D): void =>
      drawIcon(context, name, 0, 0, 1),
  ])
);

const paint = (
  draw: (context: CanvasRenderingContext2D) => void,
  size: number
): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');

  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext('2d');

  if (context !== null) {
    context.save();
    context.scale(size, size);

    // A plugin's drawing that fails leaves its picture empty, not the screen.
    try {
      draw(context);
      context.restore();
    } catch (error) {
      console.error(error);
      // What it drew before it failed, and what it did to the canvas, gone with it.
      canvas.width = size;
    }
  }

  return canvas;
};

let drawing = false;

// What's drawn in code now, and where each is kept: the built-in icons', and the plugins' yields'.
const apply = (): void => {
  const sprites: [as: string, key: string, sprite: DrawnSprite][] = drawing
    ? [
        ...drawnInterfaceSprites().map(
          ([as, name]): [string, string, DrawnSprite] => [
            as,
            drawnKey(name),
            sprite(builtInDraws.get(name)!),
          ]
        ),
        ...drawnPluginSprites().map(
          ([as, key, draw]): [string, string, DrawnSprite] => [
            as,
            key,
            sprite(draw),
          ]
        ),
      ]
    : [];

  // The names first: the store tells what's drawn already that the sprites have changed, which asks by name.
  useDrawnSprites(
    drawing ? new Map(sprites.map(([as, key]) => [as, key])) : null
  );
  assetStore.setDrawn(new Map(sprites.map(([, key, made]) => [key, made])));
};

// A plugin's yield or order mark drawn as it's registered, and its picture gone again as its game is left.
[yieldKinds, orderMarks].forEach((registry) =>
  registry.onChange((): void => {
    if (drawing) {
      apply();
    }
  })
);

/**
 * Has every screen draw the icons made for the 3D map (`drawn`), or the art's own again. Nothing where it's as asked
 *  already.
 */
export const useDrawnArt = (drawn: boolean): void => {
  if (drawn === drawing) {
    return;
  }

  drawing = drawn;
  apply();
};

export default useDrawnArt;
