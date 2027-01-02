import { drawnFlat } from '@civ-clone/ui-client/lib/drawnTile';
import {
  CoastCorner,
  CoastStrip,
  TilesetDescriptor,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import {
  CoastQuartersArt,
  CoastStripArt,
  GroundCornersArt,
  TileArt,
  tileArt,
} from '../../lib/tileArt';
import TerrainAbstract from './TerrainAbstract';
import { Tile } from '@civ-clone/ui-protocol/types';
import { isDrawable } from '@civ-clone/ui-assets/lib/imageSize';
import { onPreloadedImagesChanged } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import LatestUsed from '../../lib/LatestUsed';
import { s } from '@dom111/element';

// The composed coast tile is a pure function of the tileset and the 8-neighbour
// bitmask, and is always built at the sprite's own size, so this tops out at 256
// small canvases a tileset instead of allocating one per coast tile per render.
// A coast of named quarters is cached the same way, by the bits each quarter was
// picked by.
const coastTileCache = new Map<string, HTMLCanvasElement>();

// A ground drawn by corners is kept put together too, by the pictures on it. There are far more ways those can meet, so
//  only so many are, the ones drawn the latest: enough for every tile of a 3840 × 2160 px map of tiles
//  128 × 64 px with plenty to spare round its edges, some 100 MB when full. A map showing more tiles than that puts some together again each time it's all
//  drawn.
const groundTileCache = new LatestUsed<HTMLCanvasElement>(3200);

onPreloadedImagesChanged(() => {
  coastTileCache.clear();
  groundTileCache.clear();
});

// We divide the tile into four quarters (8x8 in Civ1) and for each of these we
// want a 3 bit bitmask of the surrounding tiles. We do this by looking at the 3
// least significant bits for the top left quarter and shift the mask to the right
// as we are going around the tile. This way we are "rotating" our bitmask. The
// result are our column offsets into the strip (ter257.pic in Civ1), each column
// `cell` px wide.
const buildCoastTile = (
  sprite: CanvasImageSource,
  bitmask: number,
  tilesetId: string,
  { cell, quarter }: CoastStrip
): HTMLCanvasElement => {
  const key = `${tilesetId}:${bitmask}`,
    cached = coastTileCache.get(key);

  if (cached) {
    return cached;
  }

  const topLeftSubtileOffset = bitmask & 7,
    topRightSubtileOffset = (bitmask >> 2) & 7,
    bottomRightSubtileOffset = (bitmask >> 4) & 7,
    bottomLeftSubtileOffset = ((bitmask >> 6) & 7) | ((bitmask & 1) << 2),
    image = s<HTMLCanvasElement>(
      `<canvas height="${cell}" width="${cell}"></canvas>`
    ),
    imageContext = image.getContext('2d') as CanvasRenderingContext2D;

  imageContext.drawImage(
    sprite,
    topLeftSubtileOffset * cell,
    0,
    quarter,
    quarter,
    0,
    0,
    quarter,
    quarter
  );
  imageContext.drawImage(
    sprite,
    topRightSubtileOffset * cell + quarter,
    0,
    quarter,
    quarter,
    quarter,
    0,
    quarter,
    quarter
  );
  imageContext.drawImage(
    sprite,
    bottomRightSubtileOffset * cell + quarter,
    quarter,
    quarter,
    quarter,
    quarter,
    quarter,
    quarter,
    quarter
  );
  imageContext.drawImage(
    sprite,
    bottomLeftSubtileOffset * cell,
    quarter,
    quarter,
    quarter,
    0,
    quarter,
    quarter,
    quarter
  );

  coastTileCache.set(key, image);

  return image;
};

/**
 * A coast tile put together from named quarter sprites (Civ2's): each of `quarters`, the sprite its neighbours picked,
 *  at its `at` in a canvas the tile's size. Cached by `key` only when every quarter could be drawn,
 *  so a sprite that is not loaded yet is not left out for the rest of the session.
 */
const buildCornersTile = (
  quarters: { at: CoastCorner['at']; sprite: CanvasImageSource }[],
  key: string,
  { width, height }: TilesetDescriptor['tile']
): HTMLCanvasElement | null => {
  const drawable = quarters.filter(({ sprite }) => isDrawable(sprite));

  if (drawable.length === 0) {
    return null;
  }

  const image = s<HTMLCanvasElement>(
      `<canvas height="${height}" width="${width}"></canvas>`
    ),
    imageContext = image.getContext('2d') as CanvasRenderingContext2D;

  drawable.forEach(({ at: { x, y }, sprite }) =>
    imageContext.drawImage(sprite, x, y)
  );

  if (drawable.length === quarters.length) {
    coastTileCache.set(key, image);
  }

  return image;
};

/**
 * A tile's ground, of the pictures that meet on it: each at its `at` over the tile's `whole` ground, and all of it cut to
 *  that one's shape, which every picture has, so tiles side by side show the pictures whole. The whole ground shows
 *  where a picture isn't loaded, and then `complete` is false.
 */
const buildGroundTile = (
  whole: CanvasImageSource,
  corners: { at: { x: number; y: number }; sprite: CanvasImageSource }[],
  { width, height }: TilesetDescriptor['tile']
): { image: HTMLCanvasElement; complete: boolean } => {
  const image = s<HTMLCanvasElement>(
      `<canvas height="${height}" width="${width}"></canvas>`
    ),
    imageContext = image.getContext('2d') as CanvasRenderingContext2D,
    drawable = corners.filter(({ sprite }) => isDrawable(sprite));

  imageContext.drawImage(whole, 0, 0);

  drawable.forEach(({ at: { x, y }, sprite }) =>
    imageContext.drawImage(sprite, x, y)
  );

  imageContext.globalCompositeOperation = 'destination-in';
  imageContext.drawImage(whole, 0, 0);

  return { image, complete: drawable.length === corners.length };
};

/**
 * The tile's own scenery: land/ocean, irrigation, terrain, improvements,
 * terrain features and goody huts.
 *
 * These were six separate world-sized canvases that the portal composited in
 * this order on every render, even though none of them is ever toggled
 * independently and they only change when a tile changes. Drawing them onto one
 * canvas in the same order is the same picture for a sixth of the memory and a
 * sixth of the compositing.
 */
export class Landscape extends TerrainAbstract {
  protected override art(tile: Tile): readonly TileArt[] {
    return tileArt(drawnFlat(tile), this.artView(tile));
  }

  protected override drawCoast(
    art: CoastStripArt | CoastQuartersArt,
    offsetX: number,
    offsetY: number
  ): void {
    const image =
      'strip' in art
        ? this.stripCoast(art.strip)
        : this.quartersCoast(art.quarters);

    if (image !== null) {
      this.putImage(image, offsetX, offsetY);
    }
  }

  protected override drawGround(
    { ground, corners }: GroundCornersArt,
    offsetX: number,
    offsetY: number
  ): void {
    const tileset = this.tileset(),
      // The pictures' places are always the same four, in the same order.
      key = `${tileset.id}:${ground}:${corners
        .map(({ sprite }) => sprite)
        .join(':')}`,
      kept = groundTileCache.get(key);

    if (kept !== undefined) {
      this.putImage(kept, offsetX, offsetY);

      return;
    }

    const whole = this.getPreloadedImage(ground);

    if (!isDrawable(whole)) {
      return;
    }

    const { image, complete } = buildGroundTile(
      whole,
      corners.map(({ at, sprite }) => ({
        at,
        sprite: this.getPreloadedImage(sprite),
      })),
      tileset.tile
    );

    if (complete) {
      groundTileCache.set(key, image);
    }

    this.putImage(image, offsetX, offsetY);
  }

  /**
   * Civ1's coast tile for `bitmask`, or null while its strip is missing, as an empty tile would be kept for the
   *  session.
   */
  protected stripCoast(bitmask: number): HTMLCanvasElement | null {
    // Only a tileset whose coast is a strip has this drawn.
    const strip = this.tileset().families.coast!.strip!,
      sprite = this.getPreloadedImage(strip.sprite);

    return isDrawable(sprite)
      ? buildCoastTile(sprite, bitmask, this.tileset().id, strip)
      : null;
  }

  /** Civ2's coast tile of `quarters`. */
  protected quartersCoast(
    quarters: CoastQuartersArt['quarters']
  ): HTMLCanvasElement | null {
    const tileset = this.tileset(),
      key = `${tileset.id}:${quarters.map(({ bits }) => bits).join(':')}`;

    // The sprites are only looked up for a tile not already put together.
    return (
      coastTileCache.get(key) ??
      buildCornersTile(
        quarters.map(({ at, sprite }) => ({
          at,
          sprite: this.getPreloadedImage(sprite),
        })),
        key,
        tileset.tile
      )
    );
  }
}

export default Landscape;
