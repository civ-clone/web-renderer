/**
 * The shading of a city's map in zones (#1976), drawn the same on the 2D city map (`CityMapShade`) and over the 3D
 *  map's opening: the tiles a plugin marks an action on lightly shaded, wherever they are, the city's own others
 *  unshaded, and every other tile shown darker, each zone fading into the next across their shared edges, and not where two tiles of one zone
 *  meet, nor at the edge of the tiles drawn.
 */

/** How dark each zone is drawn, as black's opacity. */
export const ZONE_SHADE = {
  // The city's own tiles a plugin doesn't mark: unshaded.
  own: 0,
  // A tile with a plugin's mark on it, such as one to buy, the city's own or beyond them.
  marked: 0.3,
  // Any other tile beyond them.
  beyond: 0.5,
} as const;

/** A tile's zone shade: marked, else the city's own, else beyond. */
export const zoneShadeOf = (own: boolean, marked: boolean): number =>
  marked ? ZONE_SHADE.marked : own ? ZONE_SHADE.own : ZONE_SHADE.beyond;

/** One tile to shade: its outline, its corners in the canvas's own units, and its zone's shade. */
export type ShadedTile = {
  outline: readonly (readonly [number, number])[];
  shade: number;
};

/** The tiles by their shade, the lightest first, each set filled as one path, so no seam shows inside a zone. */
export const shadeGroups = (
  tiles: readonly ShadedTile[]
): { shade: number; outlines: ShadedTile['outline'][] }[] => {
  const groups = new Map<number, ShadedTile['outline'][]>();

  tiles.forEach(({ outline, shade }) =>
    groups.set(shade, [...(groups.get(shade) ?? []), outline])
  );

  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([shade, outlines]) => ({ shade, outlines }));
};

/** How far a zone's edge fades either side of it: a twelfth of a tile's width, a pixel at least. */
export const featherOf = (tileWidth: number): number =>
  Math.max(1, tileWidth / 12);

/** The canvas the zones are drawn on before they're softened: a fresh one, unless a test gives its own. */
export type MakeCanvas = (width: number, height: number) => HTMLCanvasElement;

const newCanvas: MakeCanvas = (width, height) => {
  const canvas = document.createElement('canvas');

  canvas.width = width;
  canvas.height = height;

  return canvas;
};

// The outlines as one path on `context`.
const trace = (
  context: CanvasRenderingContext2D,
  outlines: readonly ShadedTile['outline'][]
): void => {
  context.beginPath();
  outlines.forEach((outline) => {
    outline.forEach(([x, y], index) =>
      index === 0 ? context.moveTo(x, y) : context.lineTo(x, y)
    );
    context.closePath();
  });
};

const black = (shade: number): string => `rgba(0, 0, 0, ${shade})`;

/**
 * Draws `tiles`' zones on `context`, over what's there, their edges softened by `feather` (in the context's units):
 *  - on a canvas of its own, with a margin round it, each zone's tiles, grown outwards by the blur's reach, the lighter first, each taking
 *    the place of what's under it, so past the edge of the tiles drawn each zone carries on as it is, and the edge
 *    doesn't fade;
 *  - the tiles themselves on top, each zone as it is;
 *  - that blurred on to `context`, kept inside the tiles drawn. Two tiles of one zone are one shade, which the blur
 *    leaves as it is: only where two zones meet does it fade, as far either side as the feather.
 *  Or, given `outside`, everything round the tiles is shaded that dark too, as where the map shows more than the
 *  tiles (the 3D map's opening): the tiles drawn on it as they are, each fading into it, and none of it clipped.
 *  Without a canvas filter (an older browser), the zones are drawn with hard edges. Nothing at all where every tile,
 *  and what's round them, is unshaded.
 */
export const drawZoneShade = (
  context: CanvasRenderingContext2D,
  tiles: readonly ShadedTile[],
  feather: number,
  makeCanvas: MakeCanvas = newCanvas,
  outside: number | null = null
): void => {
  if (tiles.every(({ shade }) => shade <= 0) && !(outside! > 0)) {
    return;
  }

  const { width, height } = context.canvas,
    {
      a = 1,
      b = 0,
      c = 0,
      d = 1,
      e = 0,
      f = 0,
    } = context.getTransform?.() ?? {},
    // The feather in the canvas's own pixels, as the blur's drawn with no transform.
    scale = Math.hypot(a, b) || 1,
    // A margin round the map, which the zones carry on into, so the blur doesn't fade the map's edge into nothing.
    margin = Math.ceil(feather * scale * 4),
    groups = shadeGroups(tiles),
    all = tiles.map(({ outline }) => outline),
    zones = makeCanvas(width + margin * 2, height + margin * 2).getContext(
      '2d'
    );

  // No canvas to draw on (a browser that couldn't make one): the zones straight on to `context`, unsoftened, what's
  //  round them too.
  if (zones === null) {
    if (outside !== null) {
      context.save();
      context.fillStyle = black(outside);
      trace(context, all);
      context.rect(0, 0, width, height);
      context.fill('evenodd');
      context.restore();
    }

    groups.forEach(({ shade, outlines }) => {
      context.fillStyle = black(shade);
      trace(context, outlines);
      context.fill();
    });

    return;
  }

  zones.setTransform(a, b, c, d, e + margin, f + margin);
  zones.lineJoin = 'round';
  // Grown by three feathers: as far as the blur reaches.
  zones.lineWidth = feather * 6;

  // What's round the tiles, given, over the whole canvas, its margin too; else each zone grown outwards, in place of
  //  what's under it.
  if (outside !== null) {
    zones.save();
    zones.setTransform(1, 0, 0, 1, 0, 0);
    zones.fillStyle = black(outside);
    zones.fillRect(0, 0, width + margin * 2, height + margin * 2);
    zones.restore();
  }

  (outside === null ? groups : []).forEach(({ shade, outlines }) => {
    trace(zones, outlines);
    zones.globalCompositeOperation = 'destination-out';
    zones.fillStyle = zones.strokeStyle = '#000';
    zones.fill();
    zones.stroke();
    zones.globalCompositeOperation = 'source-over';
    zones.fillStyle = zones.strokeStyle = black(shade);
    zones.fill();
    zones.stroke();
  });

  // The tiles as they are, over that.
  trace(zones, all);
  zones.globalCompositeOperation = 'destination-out';
  zones.fillStyle = '#000';
  zones.fill();
  zones.globalCompositeOperation = 'source-over';
  groups.forEach(({ shade, outlines }) => {
    zones.fillStyle = black(shade);
    trace(zones, outlines);
    zones.fill();
  });

  // Softened on to the map, inside the tiles drawn, or all of it where what's round them is shaded too.
  context.save();

  if (outside === null) {
    trace(context, all);
    context.clip();
  }

  context.setTransform(1, 0, 0, 1, 0, 0);

  if ('filter' in context) {
    context.filter = `blur(${feather * scale}px)`;
  }

  context.drawImage(zones.canvas, -margin, -margin);
  context.restore();
};
