import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import getPreloadedImage from './getPreloadedImage';
import { imageSize, isDrawable } from './imageSize';
import {
  Colouring,
  TilesetDescriptor,
  expandName,
} from '../tilesets/TilesetDescriptor';
import {
  gameInterfaceArt,
  hasInterfaceArt,
  interfaceArt,
  drawnSpriteImage,
  interfaceSprite,
  interfaceSpriteName,
} from './interfaceArt';
import citySprite from './citySprite';
import replaceColours from './replaceColours';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { YieldDrawing, checkDrawing } from './yieldKinds';
import renderUnit, { replacementColours } from './renderUnit';

// What a unit action's button shows (#348), as layers drawn one over another. `unitActionIconLayers` decides it from
//  the action alone, so it can be checked without a canvas; `drawUnitActionIcon` paints it.
export type IconLayer =
  // A sprite of the art the icons are drawn with (`terrain/land`), or, `interface`, one of the interface's own
  //  (`city/trade`), drawn from wherever the game's interface art takes it (`interfaceSprite`).
  | { type: 'image'; path: string; interface?: boolean }
  | { type: 'unit'; unit: Unit; fortified: boolean; status: string }
  // A mark drawn in code over what's beneath it, at the picture's bottom right, by its name in `orderMarks` (`heal`,
  //  a cross): nothing for one not registered.
  | { type: 'mark'; mark: string }
  | {
      type: 'city';
      text: string | null;
      colours: string[] | null;
      // Whose city, by civilization, for a tileset that draws each one's in its own style (Civ2's).
      civilization?: string;
    };

export const iconSize = 16;

/**
 * A mark an order's picture can carry over what's beneath it (`{ type: 'mark', mark: name }`), drawn in code rather
 *  than cut from any art, so every pack has it:
 *  - as pixels on the picture's own grid, so it's of a piece with the pixel art round it: `small` for a 16 px picture
 *    (Civ1's), `large` for the rest, each of its pixels as many of the picture's as the picture has 32 (two on Civ2's
 *    64). Each row a string, each character a pixel, coloured by `colours` (`{ K: '#1b222c', F: '#3fbf5f' }`), and
 *    any character `colours` doesn't name left clear. Drawn at the picture's bottom right, a pixel in from its edges.
 *  - `drawn`, while the screens draw their icons as the 3D map does (`useDrawnArt`), its drawing in that style, as a
 *    yield's is (`YieldKind.drawn`): `draw` draws it in a box one unit across, from its top left, and `version` names
 *    the drawing, so a picture kept of an older one isn't used. Drawn over the picture's bottom right half. Without
 *    one, the pixels are drawn then too.
 */
export type OrderMark = {
  colours: { readonly [pixel: string]: string };
  small: readonly string[];
  large: readonly string[];
  drawn?: YieldDrawing;
};

/** The interface sprite an order mark's 3D-style drawing is kept as (`drawnSpriteImage`): `order/<name>`. */
export const orderMarkSprite = (name: string): string => `order/${name}`;

// Rows of pixels, at most `most` across and down, so the mark leaves its picture room: 8 on a 16 px picture, 16 on the
//  rest (each pixel of which may be more of the picture's).
const isPixels = (rows: unknown, most: number): rows is string[] =>
  Array.isArray(rows) &&
  rows.length > 0 &&
  rows.length <= most &&
  rows.every(
    (row) => typeof row === 'string' && row !== '' && [...row].length <= most
  );

/**
 * The marks an order's picture can carry, by name (`OrderMark`). A game's UI package adds its own
 *  (`scope.register(orderMarks, 'promote', { colours, small, large, drawn })`) and draws it on its order's button by
 *  registering the order's picture (`unitActionIcons`) with a `{ type: 'mark', mark: 'promote' }` layer. Built in:
 *  `heal`, the Heal order's green cross (green, as the red cross on white is an emblem kept for medical services),
 *  whose 3D-style drawing is the built-in `OrderHeal` (`drawnIcons`).
 */
export const orderMarks = new Registry<OrderMark>(
  'order mark',
  (entry, name): void => {
    const { colours, small, large, drawn } = (entry ??
      {}) as Partial<OrderMark>;

    // A word, as it's part of the sprite its drawing is kept as.
    if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) {
      throw new TypeError(`${name} isn't a word an order mark can be named.`);
    }

    if (
      typeof colours !== 'object' ||
      colours === null ||
      !Object.entries(colours).every(
        ([pixel, colour]) =>
          [...pixel].length === 1 && typeof colour === 'string' && colour !== ''
      )
    ) {
      throw new TypeError(
        `${name}'s colours must be a colour for each pixel's character.`
      );
    }

    if (!isPixels(small, 8) || !isPixels(large, 16)) {
      throw new TypeError(
        `${name} must have its small pixels, at most 8 by 8, and its large, at most 16 by 16, a row a string.`
      );
    }

    checkDrawing(drawn, name);
  }
);

orderMarks.register('heal', {
  colours: { K: '#1b222c', F: '#3fbf5f' },
  small: ['.KKK.', 'KKFKK', 'KFFFK', 'KKFKK', '.KKK.'],
  large: [
    '...KKKKK...',
    '...KFFFK...',
    '...KFFFK...',
    'KKKKFFFKKKK',
    'KFFFFFFFFFK',
    'KFFFFFFFFFK',
    'KFFFFFFFFFK',
    'KKKKFFFKKKK',
    '...KFFFK...',
    '...KFFFK...',
    '...KKKKK...',
  ],
});

// The marks asked for that aren't registered, each said once.
const unknownMarks = new Set<string>();

// How many times the marks have changed: for a button's picture to be drawn again when its mark is registered or
//  dropped after it was drawn (`orderMarksGeneration`).
let marksGeneration = 0;

orderMarks.onChange((): void => {
  marksGeneration++;
  unknownMarks.clear();
});

/** A number that changes whenever `orderMarks` does: part of what an order button's picture is drawn from. */
export const orderMarksGeneration = (): number => marksGeneration;

/**
 * `mark`'s pixels (`orderMarks`), filled one by one at the picture's bottom right, a pixel in from its edges: nothing
 *  for a mark not registered.
 */
export const drawPixelMark = (
  context: CanvasRenderingContext2D,
  mark: string,
  pictureSize: number
): void => {
  const entry = orderMarks.get(mark);

  if (entry === undefined) {
    if (!unknownMarks.has(mark)) {
      unknownMarks.add(mark);
      console.warn(`No order mark is registered as ${mark}.`);
    }

    return;
  }

  const { colours, small, large } = entry,
    rows: readonly string[] = pictureSize < 32 ? small : large,
    cell = pictureSize < 32 ? 1 : Math.max(1, Math.floor(pictureSize / 32)),
    width = Math.max(...rows.map((row) => [...row].length)) * cell,
    left = pictureSize - cell - width,
    top = pictureSize - cell - rows.length * cell;

  rows.forEach((row, y) =>
    [...row].forEach((pixel, x) => {
      const colour = colours[pixel];

      if (colour !== undefined) {
        context.fillStyle = colour;
        context.fillRect(left + x * cell, top + y * cell, cell, cell);
      }
    })
  );
};

/**
 * The art the order icons are drawn with (#1053): the game's own (`gameInterfaceArt`, Civ2's in a Civ2 game), whose
 *  units every unit there is has a sprite in, or else the theme's (`interfaceArt`), as every Civ1 game has.
 */
export const orderIconArt = (): TilesetDescriptor =>
  gameInterfaceArt() ?? interfaceArt();

const image = (path: string): IconLayer => ({ type: 'image', path });

// A square of `terrain`, as the map draws it (`Landscape`): the land beneath, a sprite per terrain or one under all of
//  it, and the terrain's own sprite over that unless the tileset draws none there, split so a layer can go between.
const ground = (
  tileset: TilesetDescriptor,
  terrain: string
): { base: IconLayer; over: IconLayer[] } => {
  const { base, terrain: family } = tileset.families,
    word = (name: string): string =>
      tileset.names.terrain[name] ?? name.toLowerCase(),
    under = base.under?.[terrain] ?? terrain,
    isolated =
      typeof family.isolated === 'string' &&
      !(family.skip ?? []).includes(terrain)
        ? expandName(family.isolated, { terrain: word(terrain) })
        : null;

  return {
    base: image(expandName(base.land, { terrain: word(under) })),
    over: isolated === null ? [] : [image(isolated)],
  };
};

// A neutral square for the improvements to be shown on, Grassland: nothing about the terrain they would really go on.
const square = (
  tileset: TilesetDescriptor,
  ...paths: string[]
): IconLayer[] => {
  const { base, over } = ground(tileset, 'Grassland');

  return [base, ...over, ...paths.map(image)];
};

// A road or railroad across the square, west to east, by the tileset's own names.
const across = (sprite: string): string[] =>
  ['w', 'e'].map((dir) => expandName(sprite, { dir }));

// The civilization's colours: the first is what a city is drawn on, the second its outline.
const civilizationColours = (unit: Unit): string[] | null =>
  unit.player?.civilization?.attributes?.find(
    (attribute) => attribute.name === 'colors'
  )?.value ?? null;

const unitLayer = (
  unit: Unit,
  status: string,
  fortified = false
): IconLayer => ({
  type: 'unit',
  unit,
  fortified,
  status,
});

/** What an order's picture is drawn for: the action, its unit and the unit's tile, the unit's status mark, and the art. */
export type UnitActionIconContext = {
  action: UnitAction;
  unit: Unit;
  tile: Tile | null;
  status: string;
  tileset: TilesetDescriptor;
};

/** The layers of one order's picture. One with none of its own is the unit, with its status mark over it. */
export type UnitActionIcon = (context: UnitActionIconContext) => IconLayer[];

/**
 * Each order's picture by its action's name (#166): read by `unitActionIconLayers`, so a game's plugin gives its order a
 *  picture by registering one (`scope.register(unitActionIcons, name, icon)`), not by editing this file. Every
 *  interface's order icons that draw from the game's art read it (`orderIcons`).
 */
export const unitActionIcons = new Registry<UnitActionIcon>(
  'unit action icon',
  (icon, name): void => {
    if (typeof icon !== 'function') {
      throw new TypeError(`${name}'s icon must be a function.`);
    }
  }
);

const city = (unit: Unit, text: string | null): IconLayer => ({
  type: 'city',
  text,
  colours: civilizationColours(unit),
  civilization: unit.player?.civilization?._,
});

// What the land becomes, as the engine sends it: the unit, with its mark, where it doesn't.
const becomes: UnitActionIcon = ({ action, unit, status, tileset }) => {
  if (!action.result) {
    return [unitLayer(unit, status)];
  }

  const { base, over } = ground(tileset, action.result);

  return [base, ...over];
};

/**
 * An order's picture for building an improvement: `sprite` (`improvements/mine`, or one a game's plugin brings through
 *  `pluginArt`) on a neutral tile, as a mine's is. A plugin's order is registered with it:
 *  `scope.register(unitActionIcons, 'BuildCamp', improvementIcon('improvements/camp'))`.
 */
export const improvementIcon =
  (sprite: string): UnitActionIcon =>
  ({ tileset }) =>
    square(tileset, sprite);

const road: UnitActionIcon = ({ tileset }) =>
    square(tileset, ...across(tileset.families.road.sprite)),
  railroad: UnitActionIcon = ({ tileset }) =>
    square(tileset, ...across(tileset.families.railroad.sprite));

(
  [
    ['Fortify', ({ unit, status }) => [unitLayer(unit, status, true)]],
    ['FoundCity', ({ unit }) => [city(unit, null)]],
    [
      'JoinCity',
      ({ unit, tile }) => [
        city(unit, String((tile?.city?.growth.size ?? 0) + 1)),
      ],
    ],
    // The unit, with a cross over it: held until it has healed (base-unit-action-heal).
    [
      'HealUnit',
      ({ unit }) => [unitLayer(unit, ''), { type: 'mark', mark: 'heal' }],
    ],
    // The city, marked as the unit's own, so it isn't mistaken for No orders.
    ['SetHomeCity', ({ unit, status }) => [city(unit, status)]],
    // Sent by the engine, which is what knows what the action leaves.
    ['ClearForest', becomes],
    ['ClearJungle', becomes],
    ['ClearSwamp', becomes],
    ['PlantForest', becomes],
    [
      'BuildIrrigation',
      ({ tileset }) => {
        // As the map draws it (`Landscape`): beneath the terrain, or over it when the tileset says so.
        const { sprite, overTerrain } = tileset.families.irrigation,
          irrigation = image(sprite),
          { base, over } = ground(tileset, 'Grassland');

        return [
          base,
          ...(overTerrain ? [...over, irrigation] : [irrigation, ...over]),
        ];
      },
    ],
    [
      'BuildMine',
      ({ tileset }) => square(tileset, tileset.families.mine.sprite),
    ],
    [
      'CleanPollution',
      ({ tileset }) => square(tileset, tileset.families.pollution.sprite),
    ],
    ['BuildRoad', road],
    ['RoadTo', road],
    ['BuildRailroad', railroad],
    ['RailroadTo', railroad],
    [
      'Unload',
      ({ unit, tile, status }) => {
        // The units aboard are not sent with the transport, so these are the stowed units on its tile.
        const cargo = (tile?.units ?? []).filter(
          (other) => other.busy?._ === 'Stowed'
        );

        return cargo.length > 0
          ? cargo.slice(0, 4).map((other) => unitLayer(other, ''))
          : [unitLayer(unit, status)];
      },
    ],
    [
      'EstablishTradeRoute',
      () => [{ type: 'image', path: 'city/trade', interface: true }],
    ],
  ] as [string, UnitActionIcon][]
).forEach(([name, icon]) => unitActionIcons.register(name, icon));

/**
 * @param status The text drawn over the unit for actions that have no picture of their own: the same short marks the
 *  map puts on a busy unit.
 * @param tile The unit's tile as the world holds it, for the city and the cargo on it.
 *
 * The unit, with its mark, for an action with no picture of its own (`unitActionIcons`), and for one whose picture
 *  fails, which is logged: one order's picture mustn't stop the others being drawn.
 */
export const unitActionIconLayers = (
  action: UnitAction,
  unit: Unit,
  tile: Tile | null,
  status: string,
  tileset: TilesetDescriptor = orderIconArt()
): IconLayer[] => {
  const fallback = [unitLayer(unit, status)],
    icon = unitActionIcons.get(action._);

  if (icon === undefined) {
    return fallback;
  }

  try {
    const layers = icon({ action, unit, tile, status, tileset });

    if (!Array.isArray(layers)) {
      throw new TypeError(`${String(layers)} is no list of layers.`);
    }

    return layers;
  } catch (error) {
    console.error(`The ${action._} order's picture couldn't be drawn:`, error);

    return fallback;
  }
};

// The part of a picture that has anything drawn in it, as [left, top, width, height]: a Civ1 unit is 15 pixels of
//  drawing in a 16 pixel square, its empty column and row on the right and at the bottom, so centring the square
//  leaves the unit up and to the left. Kept per picture, as the pictures are shared and never change.
const drawnAreas = new WeakMap<object, [number, number, number, number]>();

const drawnArea = (
  image: CanvasImageSource
): [number, number, number, number] => {
  const [width, height] = imageSize(image),
    known = drawnAreas.get(image);

  if (known) {
    return known;
  }

  let area: [number, number, number, number] = [0, 0, width, height];

  try {
    const canvas = document.createElement('canvas'),
      context = canvas.getContext('2d');

    if (context) {
      canvas.width = width;
      canvas.height = height;
      context.drawImage(image, 0, 0);

      const { data } = context.getImageData(0, 0, width, height);
      let left = width,
        right = -1,
        top = height,
        bottom = -1;

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3]! > 0) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
      }

      if (right >= left) {
        area = [left, top, right - left + 1, bottom - top + 1];
      }
    }
  } catch {
    // A picture that can't be read is centred by its size.
  }

  drawnAreas.set(image, area);

  return area;
};

// Centred in the icon by what is drawn in it, as the unit and city pictures are narrower than it. At the screen's
//  scale, to a whole pixel there, so a half-pixel shift doesn't blur or unevenly stretch the pixel art.
const drawCentred = (
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  offset = 0,
  scale = 1,
  pictureSize = iconSize
): void => {
  if (!isDrawable(image)) {
    return;
  }

  const [left, top, width, height] = drawnArea(image),
    centre = (start: number, size: number): number =>
      Math.round(((pictureSize - size) / 2 - start) * scale) / scale;

  context.drawImage(
    image,
    centre(left, width) + offset,
    centre(top, height) + offset
  );
};

// Its drawing, what's drawn in it (`drawnArea`), enlarged or shrunk to fill most of the picture and centred: for a
//  tileset whose sprites leave much of their tile empty, as Civ2's units and cities do in its 64 px tiles, which would
//  otherwise be too small to make out on a button (#1053). Only for the game's own art: the theme's are drawn as ever.
const drawFilled = (
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  pictureSize: number,
  offset = 0
): void => {
  if (!isDrawable(image)) {
    return;
  }

  const [left, top, width, height] = drawnArea(image),
    fit = (pictureSize * 0.9) / Math.max(width, height, 1);

  context.save();
  context.translate(
    Math.round((pictureSize - width * fit) / 2) + offset,
    Math.round((pictureSize - height * fit) / 2) + offset
  );
  context.scale(fit, fit);
  context.drawImage(image, -left, -top);
  context.restore();
};

// Fitted into the middle of the picture: enlarged a whole number of times to most of it, or shrunk to fit it.
const drawFitted = (
  context: CanvasRenderingContext2D,
  image: CanvasImageSource,
  pictureSize: number
): void => {
  if (!isDrawable(image)) {
    return;
  }

  const [width, height] = imageSize(image),
    largest = Math.max(width, height, 1),
    fit =
      largest <= pictureSize
        ? Math.max(1, Math.floor((pictureSize * 0.75) / largest))
        : pictureSize / largest;

  context.save();
  context.translate(
    Math.round((pictureSize - width * fit) / 2),
    Math.round((pictureSize - height * fit) / 2)
  );
  context.scale(fit, fit);
  context.drawImage(image, 0, 0);
  context.restore();
};

// Offset as the map's unit and city labels are, a pixel of the picture apart.
const drawMark = (context: CanvasRenderingContext2D, text: string): void => {
  context.font = 'bold 8px sans-serif';
  context.textAlign = 'center';
  context.fillStyle = 'black';
  context.fillText(text, iconSize / 2 + 1, iconSize * 0.75);
  context.fillStyle = 'white';
  context.fillText(text, iconSize / 2, iconSize * 0.75 - 1);
};

// The sprites' own tile, which may be larger than the picture (the pixel art's 32 px): the picture is fitted into it.
export const iconPictureSize = (
  tileset: TilesetDescriptor = orderIconArt()
): number => Math.max(iconSize, tileset.tile.width);

/**
 * How many pixels across an icon's canvas is drawn (#1118): a whole number of the sprites' own size, so each of their
 *  pixels is the same number of the canvas's, and never fewer than the screen shows it at (#352), so the marks are
 *  written at that size and no sprite pixel is dropped. Where that's more than the screen shows, the browser shrinks
 *  the whole drawing smoothly. A canvas not laid out yet is shown at the picture's own size.
 */
export const iconCanvasSize = (
  canvas: HTMLCanvasElement,
  tileset: TilesetDescriptor = orderIconArt()
): number => {
  const pictureSize = iconPictureSize(tileset),
    shown =
      (canvas.clientWidth || iconSize) * (globalThis.devicePixelRatio || 1);

  // Less a little, so a size that is already a whole number of sprites, give or take rounding, isn't taken up a step.
  return pictureSize * Math.max(1, Math.ceil(shown / pictureSize - 1e-6));
};

export const drawUnitActionIcon = (
  canvas: HTMLCanvasElement,
  layers: IconLayer[]
): void => {
  const context = canvas.getContext('2d');

  if (!context) {
    return;
  }

  // The interface's own art (#1063), or the game's own (#1053): a button's picture is the same whatever pack the map
  //  is drawn with, unless the game's rule set brings art of its own (Civ2's).
  const tileset = orderIconArt(),
    size = iconCanvasSize(canvas, tileset),
    stacked = layers.filter((layer) => layer.type === 'unit').length > 1,
    // The game's own art (Civ2's) fills the picture with its units and cities, which leave much of its tiles empty.
    fills = !hasInterfaceArt(tileset),
    pictureSize = iconPictureSize(tileset),
    // How many of the canvas's pixels make one of the picture's, for the marks; and one of the sprites', always whole.
    scale = size / iconSize,
    spriteScale = size / pictureSize,
    // Drawn in the sprites' own pixels; the sprites are enlarged pixel by pixel, and the marks written at full size,
    //  in the picture's.
    drawSprites = (): void =>
      context.setTransform(spriteScale, 0, 0, spriteScale, 0, 0),
    mark = (text: string): void => {
      context.setTransform(scale, 0, 0, scale, 0, 0);
      drawMark(context, text);
      drawSprites();
    };

  canvas.width = size;
  canvas.height = size;

  drawSprites();
  context.imageSmoothingEnabled = false;

  layers.forEach((layer, index) => {
    if (layer.type === 'mark') {
      // The 3D map's drawing of it, over the picture's bottom right half, smoothed, flush with the corner as the
      //  drawing leaves its own margin; or its pixels, a pixel in from the corner (`drawPixelMark`).
      const drawn = drawnSpriteImage(orderMarkSprite(layer.mark));

      if (drawn !== null) {
        const markSize = Math.round(pictureSize / 2);

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(
          drawn,
          pictureSize - markSize,
          pictureSize - markSize,
          markSize,
          markSize
        );
        context.imageSmoothingEnabled = false;

        return;
      }

      drawPixelMark(context, layer.mark, pictureSize);

      return;
    }

    if (layer.type === 'image') {
      // One of the interface's sprites (`city/trade`), from wherever the game takes it (`interfaceSprite`), fitted into
      //  the picture; or a sprite of the art the icons are drawn with (`terrain/land`), by its own name.
      if (layer.interface) {
        const drawn = drawnSpriteImage(layer.path);

        // One drawn in code (#1463), far larger than it's shown: fitted to most of the picture, smoothed.
        if (drawn !== null) {
          const inset = Math.round(pictureSize / 8);

          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(
            drawn,
            inset,
            inset,
            pictureSize - inset * 2,
            pictureSize - inset * 2
          );
          context.imageSmoothingEnabled = false;

          return;
        }

        const from = interfaceSprite(layer.path).tileset,
          picture = getPreloadedImage(
            interfaceSpriteName(layer.path, from),
            from
          );

        // The theme's own sprite, as it always was; another set's, enlarged a whole number of times to most of the
        //  picture, as a Civ2 icon is far smaller than its 64 px tile.
        if (from === tileset && hasInterfaceArt(tileset)) {
          drawCentred(context, picture, 0, spriteScale, pictureSize);
        } else {
          drawFitted(context, picture, pictureSize);
        }

        return;
      }

      const sprite = getPreloadedImage(layer.path, tileset);

      // The game's own art's map sprites (Civ2's terrain, roads and mines), each a whole tile, laid where the tile is in
      //  the middle of the picture, so a road's halves meet across it; the theme's centred by what's drawn, as ever.
      if (fills) {
        if (isDrawable(sprite)) {
          const [width, height] = imageSize(sprite);

          context.drawImage(
            sprite,
            Math.round((pictureSize - width) / 2),
            Math.round((pictureSize - height) / 2)
          );
        }

        return;
      }

      drawCentred(context, sprite, 0, spriteScale, pictureSize);

      return;
    }

    if (layer.type === 'city' && tileset.cities.mode === 'styles') {
      // A city of the civilization's own style, the smallest (Civ2's), as the map draws one without its flag.
      const city = getPreloadedImage(
        citySprite(tileset, {
          player: { civilization: { _: layer.civilization ?? '' } } as any,
          growth: { size: 1 } as any,
        }),
        tileset
      );

      if (fills) {
        drawFilled(context, city, pictureSize);
      } else {
        drawCentred(context, city, 0, spriteScale, pictureSize);
      }

      if (layer.text !== null) {
        mark(layer.text);
      }

      return;
    }

    if (layer.type === 'city') {
      // As the map does (`Cities`): the civilization's first colour behind the city, inset as the tileset says, and
      //  the city's colour keys swapped for the ones the tileset names: the interface's art, Civ1's, which boxes its
      //  cities.
      const { sprite, colouring } = tileset.cities,
        // Civ1's box city, whose inset is always given.
        inset = tileset.cities.inset!,
        replaceKeys = colouring as Extract<
          Colouring,
          { mode: 'replaceColours' }
        >,
        colours = layer.colours ?? [],
        [background] = colours;

      if (background) {
        context.fillStyle = background;
        context.fillRect(
          inset,
          inset,
          pictureSize - inset * 2,
          pictureSize - inset * 2
        );
      }

      const city = getPreloadedImage(sprite, tileset),
        // Recoloured only when the civilization has every colour the keys take.
        replacements = replacementColours(replaceKeys, colours);

      if (isDrawable(city)) {
        context.drawImage(
          replacements.every(Boolean)
            ? replaceColours(city, replaceKeys.keys, replacements)
            : city,
          inset,
          inset
        );
      }

      if (layer.text !== null) {
        mark(layer.text);
      }

      return;
    }

    // Cargo is a stack, each unit a little further along than the last: two of the picture's pixels, in the sprites'
    //  own, so a larger tile's stack is spread as Civ1's is.
    const offset = stacked ? (index * 2 * pictureSize) / iconSize : 0,
      unitPicture = renderUnit(
        {
          _: layer.unit._,
          player: layer.unit.player,
          improvements: layer.fortified ? [{ _: 'Fortified' } as any] : [],
        },
        tileset
      );

    if (fills) {
      drawFilled(context, unitPicture, pictureSize, offset);
    } else {
      drawCentred(context, unitPicture, offset, spriteScale, pictureSize);
    }

    if (layer.status) {
      mark(layer.status);
    }
  });
};
