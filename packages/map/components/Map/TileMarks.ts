import { TILE_MARK_SIZE } from '@civ-clone/ui-client/lib/tileMarkLook';
import Map from '../Map';
import { Tile } from '@civ-clone/ui-protocol/types';
import { TileArea } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { drawTileMark } from '@civ-clone/ui-client/lib/tileMarks';
import { innerArea } from './Yields';
import tileMarksDrawn from '../../lib/tileMarksDrawn';

/**
 * What a game's plugins mark the tiles with (`tileMarks`), each a badge in the lower left of the tile, side by side; but
 *  for one the pack has a sprite for, which is drawn with the land (`Landscape`).
 */
export class TileMarks extends Map {
  // The largest box inside the tile's shape, as last worked out, and what for: every tile marked asks for it.
  #area: {
    area: TileArea;
    height: number;
    outline: readonly (readonly [number, number])[];
    width: number;
  } | null = null;

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const { badges: looks } = tileMarksDrawn(tile, this.tileset());

    if (looks.length === 0) {
      return;
    }

    const { width, height } = this.projection().footprint(),
      outline = this.projection().outline?.(),
      // On a grid whose tiles aren't their boxes, the corner of the largest box inside the tile's shape.
      area =
        outline === undefined
          ? { x: 0, y: 0, width: 1, height: 1 }
          : this.#innerArea(outline, width, height),
      size = Math.round(Math.min(width, height) * TILE_MARK_SIZE),
      left = Math.round(offsetX + width * area.x),
      top = Math.round(offsetY + height * (area.y + area.height)) - size,
      fit = Math.max(1, Math.floor((width * area.width) / size));

    looks.slice(0, fit).forEach((look, index) => {
      const x = left + index * size;

      drawTileMark(this.context(), look, x, top, size);
      this.markDirty(x, top, size, size);
    });
  }

  #innerArea(
    outline: readonly (readonly [number, number])[],
    width: number,
    height: number
  ): TileArea {
    const kept = this.#area;

    if (
      kept?.outline === outline &&
      kept.width === width &&
      kept.height === height
    ) {
      return kept.area;
    }

    const area = innerArea(outline, { width, height });

    this.#area = { area, height, outline, width };

    return area;
  }
}

export default TileMarks;
