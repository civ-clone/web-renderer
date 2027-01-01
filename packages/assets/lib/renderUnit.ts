import {
  Colouring,
  Point,
  Size,
  TilesetDescriptor,
  expandName,
  spriteKey,
} from '../tilesets/TilesetDescriptor';
import { onSpriteAnchorsChanged, resolveAnchor } from './spriteAnchors';
import { mapTileset, nativeTileSize } from './tilesets';
import getPreloadedImage, {
  onPreloadedImagesChanged,
  spriteAt,
} from './getPreloadedImage';
import { Unit as UnitData } from '@civ-clone/ui-protocol/types';
import {
  cityStateColour,
  isCityState,
} from '@civ-clone/ui-protocol/lib/cityState';
import { entityName } from '@civ-clone/ui-platform/lib/entity';
import { imageSize, isDrawable } from './imageSize';
import replaceColours from './replaceColours';
import { s } from '@dom111/element';

// Keyed on everything that affects the output, so it is bounded by tileset x unit
// type x civilization colours x fortified (x stacked, for an overlay that shows
// a stack) — a few hundred entries at most for a given game, rather than one
// canvas per unit per render. The anchors an overlay is drawn at are the pack's,
// so a change to them empties it, as a change to the sprites does.
const renderedUnitCache = new Map<string, HTMLCanvasElement>();

onPreloadedImagesChanged(() => renderedUnitCache.clear());
onSpriteAnchorsChanged(() => renderedUnitCache.clear());

/**
 * The letter shown over a busy unit: the locale's icon for its busy state, or the capitals of the state's name. The 3D
 * map writes it on the unit's flag.
 */
export const unitStatus = (unit: Pick<UnitData, 'busy'>): string | null =>
  unit.busy
    ? entityName(
        unit.busy,
        'unit',
        'Busy',
        'icon',
        entityName(unit.busy, 'unit', 'Busy').replace(/[a-z]+/g, '')
      )
    : null;

/** `colour`, a `#rrggbb` or `#rgb`, `shade` of the way to white, or to black where it's less than 0. */
export const shaded = (colour: string, shade: number): string => {
  const digits = colour.slice(1),
    size = digits.length === 3 ? 1 : 2;

  return `#${[0, 1, 2]
    .map((channel) => {
      const from = parseInt(
        digits.slice(channel * size, (channel + 1) * size).repeat(3 - size),
        16
      );

      return Math.round(from + ((shade < 0 ? 0 : 255) - from) * Math.abs(shade))
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
};

/**
 * The player's colours that replace `colouring`'s keys, one for each: the ones its `colours` names, or the player's
 * first, second, … in order (#56). A colour the player has none of is their first: a civilization with fewer colours
 * than the tileset asks for is drawn in the one it has rather than not at all. Each is as light as its key's `shades`.
 */
export const replacementColours = (
  colouring: Colouring,
  playerColours: string[]
): string[] =>
  colouring.keys.map((key, index) => {
    // Every civilization has at least one colour.
    const colour =
        playerColours[colouring.colours?.[index] ?? index] ?? playerColours[0]!,
      shade =
        colouring.mode === 'replaceColours'
          ? colouring.shades?.[index]
          : undefined;

    return shade === undefined ? colour : shaded(colour, shade);
  });

/** A player's colours, as their civilization's `colors` attribute lists them. */
export const playerColours = (player: UnitData['player']): string[] =>
  player.civilization.attributes.filter(
    (attribute) => attribute.name === 'colors'
    // Every civilization carries its colours.
  )[0]!.value;

/**
 * The black base a city state's unit stands on (#2299), under its sprite, so it's told from a civilization's whatever
 *  its colours: a disc across the foot of the tile, edged with its player's first colour to show on dark land.
 */
const drawCityStateBase = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colour: string
): void => {
  const line = Math.max(1, Math.round(width / 16)),
    radiusX = width / 2 - line / 2,
    radiusY = Math.min(height / 2 - line / 2, radiusX * 0.75);

  context.beginPath();
  context.ellipse(
    width / 2,
    height - radiusY - line / 2,
    radiusX,
    radiusY,
    0,
    0,
    Math.PI * 2
  );
  context.fillStyle = cityStateColour;
  context.fill();
  context.strokeStyle = colour;
  context.lineWidth = line;
  context.stroke();
};

/**
 * The black edge of a city state's unit (#2299), `line` thick, just inside the outline of what's drawn on `canvas`:
 *  round a tile that a sprite fills, a hexagon, or the shape an isometric one stands as, and round what fortifies it.
 */
const drawCityStateEdge = (canvas: HTMLCanvasElement, line: number): void => {
  const { width, height } = canvas,
    layer = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const made = s<HTMLCanvasElement>('<canvas></canvas>');

      made.width = width;
      made.height = height;

      return [made, made.getContext('2d')!];
    },
    [shape, shapeContext] = layer(),
    [inner, innerContext] = layer();

  // Its shape, all black.
  shapeContext.drawImage(canvas, 0, 0);
  shapeContext.globalCompositeOperation = 'source-in';
  shapeContext.fillStyle = cityStateColour;
  shapeContext.fillRect(0, 0, width, height);

  // What of the shape is further than `line` from its outline: where it's on itself, moved that far each way.
  innerContext.drawImage(shape, 0, 0);
  innerContext.globalCompositeOperation = 'destination-in';
  [-line, 0, line].forEach((x) =>
    [-line, 0, line].forEach((y) => innerContext.drawImage(shape, x, y))
  );

  // The rest of it is its edge.
  shapeContext.globalCompositeOperation = 'destination-out';
  shapeContext.drawImage(inner, 0, 0);
  canvas.getContext('2d')!.drawImage(shape, 0, 0);
};

/**
 * Writes a busy unit's letter onto `context`, over the unit drawn at
 * `offsetX`/`offsetY` and `scale` times its size (#352), on a tile `tileSize`
 * native px across and down, where `tileset` puts it: its `x` is a part of the
 * tile's width and its baseline of its height.
 *
 * It is written at the size it is shown at, as the city labels are, rather than
 * into the sprite, which is then enlarged pixel by pixel.
 */
export const drawUnitStatus = (
  context: CanvasRenderingContext2D,
  unit: Pick<UnitData, 'busy'>,
  offsetX: number,
  offsetY: number,
  scale: number,
  tileSize: Size = nativeTileSize(mapTileset()),
  tileset: TilesetDescriptor = mapTileset()
): void => {
  const status = unitStatus(unit);

  if (status === null) {
    return;
  }

  // if (unit.busy._ === 'Sleeping') {} // TODO: fade the unit like in Civ 1
  const { x, baseline: down, fontSize: size } = tileset.units.status,
    centreX = offsetX + tileSize.width * scale * x,
    baseline = offsetY + tileSize.height * scale * down,
    fontSize = size * scale;

  context.font = `bold ${fontSize}px sans-serif`;
  context.textAlign = 'center';
  context.fillStyle = 'black';
  context.fillText(status, centreX + scale, baseline);
  context.fillStyle = 'white';
  context.fillText(status, centreX, baseline - scale);
};

/**
 * Draws a damaged unit's hit points as a small bar over it (M2b): green while it has more than two thirds of its most,
 * yellow down to a third, then red, on a dark ground the width of the whole. A unit at full strength, or one whose rules
 * send no hit points (Civ1's), has none. Drawn at the size it is shown at, as `drawUnitStatus` writes the busy letter,
 * and never into `renderUnit`'s cached sprite, which would then need one for every number of hit points. It is centred
 * where the letter is and above it, as wide as two letters or three quarters of the tile, whichever is less.
 */
export const drawUnitHitPoints = (
  context: CanvasRenderingContext2D,
  unit: Pick<UnitData, 'hitPoints'>,
  offsetX: number,
  offsetY: number,
  scale: number,
  tileSize: Size = nativeTileSize(mapTileset()),
  tileset: TilesetDescriptor = mapTileset()
): void => {
  const hitPoints = unit.hitPoints;

  if (!hitPoints || hitPoints.max <= 0 || hitPoints.current >= hitPoints.max) {
    return;
  }

  const { x, baseline: down, fontSize: size } = tileset.units.status,
    share = Math.max(0, hitPoints.current) / hitPoints.max,
    width = Math.round(Math.min(tileSize.width * 0.75, size * 2) * scale),
    height = Math.max(2, Math.round(size / 4)) * scale,
    // The dark edge round the lit share: a screen pixel or so, however large the map is drawn.
    edge = Math.max(1, Math.round(scale / 2)),
    left = Math.round(offsetX + tileSize.width * scale * x - width / 2),
    top = Math.round(
      offsetY + tileSize.height * scale * down - (size + 3) * scale - height
    );

  context.fillStyle = 'black';
  context.fillRect(left, top, width, height);
  context.fillStyle =
    share > 2 / 3 ? '#20c020' : share > 1 / 3 ? '#e0c000' : '#e02020';
  context.fillRect(
    left + edge,
    top + edge,
    Math.max(0, Math.round((width - 2 * edge) * share)),
    height - 2 * edge
  );
};

/**
 * Renders `unit` with its civilization's colours and any fortified overlay, as `tileset` draws them (the game's map's
 * unless another is given, `mapTileset`, #1063): its colour keys
 * swapped for the player's (Civ1's), or its overlay (Civ2's shield) swapped so and drawn over it at its anchor, with
 * the overlay's `stack` sprite behind that when the unit is `stacked`, one of several on its square. The overlay and
 * the stack's sprite are drawn within the unit's sprite, cut off where they would go past it. A busy unit's letter is
 * drawn by `drawUnitStatus`, once the unit is in place.
 *
 * The result may be a shared cache entry, so callers must treat it as immutable.
 */
/**
 * A unit with no picture, as a disc in its player's colours with its initial, filling the smaller side of `width` ×
 *  `height`.
 */
const drawMarker = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  [fill = '#ffffff', edge = '#000000']: string[],
  name: string
): void => {
  const radius = Math.max(1, Math.min(width, height) / 2 - 1);

  context.fillStyle = fill;
  context.strokeStyle = edge;
  context.lineWidth = Math.max(1, radius / 8);
  context.beginPath();
  context.arc(width / 2, height / 2, radius, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = edge;
  context.font = `bold ${Math.round(radius * 1.2)}px sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(
    Array.from(name)[0]?.toLocaleUpperCase() ?? '?',
    width / 2,
    height / 2
  );
};

export const renderUnit = (
  unit: Pick<UnitData, '_' | 'player' | 'improvements'>,
  tileset: TilesetDescriptor = mapTileset(),
  stacked: boolean = false
): CanvasImageSource => {
  const { units, names } = tileset,
    { colouring } = units,
    colours = playerColours(unit.player),
    cityState = isCityState(unit.player),
    fortified =
      unit.improvements?.some((improvement) => improvement._ === 'Fortified') ??
      false,
    // Only an overlay shows a stack in the unit itself; Civ1's is shown by a copy of it, which the map draws.
    showsStack =
      stacked && colouring.mode === 'overlay' && colouring.stack !== undefined,
    key = [
      tileset.id,
      unit._,
      colours.join(','),
      fortified ? 'fortified' : '',
      ...(showsStack ? ['stacked'] : []),
      ...(cityState ? ['city state'] : []),
    ].join('|');

  if (renderedUnitCache.has(key)) {
    return renderedUnitCache.get(key)!;
  }

  const spriteName = expandName(units.sprite, {
      unit: names.unit[unit._] ?? unit._.toLowerCase(),
    }),
    // A unit the pack has no picture of (a game's plugin's, #1822, or an import without it) is drawn as a marker the
    //  size of a tile, so it's never drawn as nothing. That's how it's meant to be drawn, so its sprite is looked up
    //  without being reported missing (#1877).
    source = spriteAt(spriteKey(tileset, spriteName)),
    missing = source === null || !isDrawable(source),
    replacements = replacementColours(colouring, colours),
    // Civ1's sprite recoloured, or Civ2's as it is, under its overlay.
    recoloured =
      source === null
        ? null
        : colouring.mode === 'replaceColours'
        ? replaceColours(source, colouring.keys, replacements)
        : source,
    [width, height] =
      missing || recoloured === null
        ? [tileset.tile.width, tileset.tile.height]
        : imageSize(recoloured),
    // `replaceColours` may hand back a shared cache entry, so the overlays below
    // go onto a canvas of our own rather than drawing onto it.
    unitCanvas = s<HTMLCanvasElement>('<canvas></canvas>'),
    context = unitCanvas.getContext('2d')!;
  // Whether every sprite this unit is drawn with was there to draw: one drawn without one would stay that way in the
  //  cache after it is loaded. A marker is cached too, as the cache is emptied when the sprites change.
  let complete = true;

  unitCanvas.width = width;
  unitCanvas.height = height;

  context.imageSmoothingEnabled = false;

  // Civ2's sprites are the unit alone, with the ground showing round it.
  const onBase = !missing && colouring.mode === 'overlay';

  if (cityState && onBase) {
    drawCityStateBase(context, width, height, colours[0]!);
  }

  if (missing || recoloured === null) {
    drawMarker(context, width, height, colours, unit._);
  } else {
    context.drawImage(recoloured, 0, 0);
  }

  if (!missing && colouring.mode === 'overlay') {
    const anchor = resolveAnchor(tileset, spriteName, colouring.anchor),
      // The overlay's sprite, or the stack's, with its keys swapped for the player's colours, where the anchor puts
      //  the overlay and `offset` from that.
      overlay = (sprite: string, { x, y }: Point): void => {
        const image = getPreloadedImage(sprite, tileset);

        if (!isDrawable(image)) {
          complete = false;

          return;
        }

        context.drawImage(
          replaceColours(image, colouring.keys, replacements),
          anchor!.x + x,
          anchor!.y + y
        );
      };

    // A sprite without the anchor is drawn without its shield, and cached so: setting the pack's anchors empties the
    //  cache, so it is drawn again with them.
    if (anchor !== null) {
      if (showsStack) {
        overlay(colouring.stack!.sprite, colouring.stack!.offset);
      }

      overlay(colouring.sprite, { x: 0, y: 0 });
    }
  }

  if (fortified && units.fortified !== undefined) {
    const fortify = getPreloadedImage(units.fortified, tileset);

    if (isDrawable(fortify)) {
      context.drawImage(fortify, 0, 0);
    }
  }

  // Last, so nothing hides it, and thinner over what fortifies it, to leave that showing inside.
  if (cityState && !onBase) {
    const line = Math.min(width, height) / 11;

    drawCityStateEdge(
      unitCanvas,
      Math.max(1, Math.round(fortified ? (line * 2) / 3 : line))
    );
  }

  if (complete) {
    renderedUnitCache.set(key, unitCanvas);
  }

  return unitCanvas;
};

export default renderUnit;
