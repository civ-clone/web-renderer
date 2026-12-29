import { Tile } from '@civ-clone/ui-protocol/types';

const at = ({ x, y }: Tile): string => `${x},${y}`;

/**
 * What a layer of the map last drew for each tile, so an update can leave a tile alone whose picture is what it was
 *  (#1236). `pictureOf` says what a tile's picture is now, the same for the same picture, or `null` where the layer
 *  can't say, whose tiles are always drawn again.
 *
 * A tile isn't always drawn whole: a scroll, or a neighbour's redraw, draws the part of it in a region. Then it's only
 *  known to look the same all over if it was that before.
 */
export class DrawnTiles<Picture = string> {
  // Each tile's picture as it was last drawn, as text, or `null` where that isn't known of the whole of it.
  #drawn: Map<string, string | null> = new Map();
  // Those a full redraw couldn't draw at one of the places they land, as others may follow.
  #failed: Set<string> = new Set();
  #pictureOf: (tile: Tile) => Picture | null;
  // The tiles an update draws whole; and while everything is.
  #updating: Set<string> = new Set();
  #whole: boolean = false;

  constructor(pictureOf: (tile: Tile) => Picture | null) {
    this.#pictureOf = pictureOf;
  }

  /** Whether anything was drawn for `tile`, that hasn't been forgotten. */
  has(tile: Tile): boolean {
    return this.#drawn.has(at(tile));
  }

  /** Whether `tile`'s picture isn't what was last drawn for it, or isn't known to be. */
  changed(tile: Tile): boolean {
    const key = this.#keyOf(this.#picture(tile));

    return key === null || this.#drawn.get(at(tile)) !== key;
  }

  /** `tile` has nothing drawn for it any more. */
  forget(tile: Tile): void {
    this.#drawn.delete(at(tile));
  }

  /** What's drawn for `tile` isn't known, though something may be. */
  unsure(tile: Tile): void {
    if (this.has(tile)) {
      this.#drawn.set(at(tile), null);
    }
  }

  /** `draw`s the whole canvas from nothing. */
  rendering(draw: () => void): void {
    this.#drawn.clear();
    this.#failed.clear();
    this.#whole = true;

    try {
      draw();
    } finally {
      this.#whole = false;
    }
  }

  /** `draw`s an update, which draws the whole of each of `tiles`. */
  updating(tiles: Tile[], draw: () => void): void {
    this.#updating = new Set(tiles.map(at));

    try {
      draw();
    } finally {
      this.#updating.clear();
    }
  }

  /**
   * `draw`s `tile`, or a part of it, given its picture where that's known. One that couldn't be drawn isn't known, though
   *  it's drawn at another place it lands, so its next update tries again.
   */
  drawing(tile: Tile, draw: (picture: Picture | null) => void): void {
    const place = at(tile),
      picture = this.#picture(tile),
      key = this.#keyOf(picture),
      whole =
        (this.#whole && !this.#failed.has(place)) ||
        this.#updating.has(place) ||
        this.#drawn.get(place) === key;

    this.#drawn.set(place, null);

    try {
      draw(picture);
    } catch (error) {
      this.#failed.add(place);
      this.#updating.delete(place);

      throw error;
    }

    this.#drawn.set(place, whole ? key : null);
  }

  #keyOf(picture: Picture | null): string | null {
    return picture === null || typeof picture === 'string'
      ? (picture as string | null)
      : JSON.stringify(picture);
  }

  // Unknown where it can't be worked out: one tile mustn't stop the rest (#32), and drawing it says why.
  #picture(tile: Tile): Picture | null {
    try {
      return this.#pictureOf(tile);
    } catch {
      return null;
    }
  }
}

export default DrawnTiles;
