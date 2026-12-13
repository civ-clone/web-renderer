import { Tile } from '@civ-clone/ui-protocol/types';
import Map from '../Map';

/** How dark a tile beyond the city's own is drawn on its map (#1976). */
export const BEYOND_SHADE = 'rgba(0, 0, 0, 0.45)';

/**
 * The city screen's map's shading (#1976): each tile someone holds tinted in their colour, and the tiles beyond the
 *  city's own, which a plugin has the map show, dimmed. Both by where the tiles are in the map's small world. Told
 *  nothing, it draws nothing.
 */
export class CityMapShade extends Map {
  #beyond = new Set<string>();
  #tints = new globalThis.Map<string, string>();

  /** `beyond`: the tiles to dim; `tints`: each held tile's tint, a colour with its opacity. */
  setShade(beyond: Set<string>, tints: globalThis.Map<string, string>): void {
    this.#beyond = beyond;
    this.#tints = tints;
  }

  /**
   * The whole map: each style's tiles filled as one path, so no seam shows where two tiles meet, as the edges two fills
   *  share would each be drawn half covered, and the two halves show through.
   */
  override render(tiles: Tile[] = this.visibleTiles()): void {
    this.clear();

    const shapes = new globalThis.Map<string, [number, number][]>(),
      add = (style: string, at: [number, number]): void => {
        shapes.set(style, [...(shapes.get(style) ?? []), at]);
      };

    tiles.forEach(({ x, y }) => {
      const tile = this.world().get(x, y),
        key = `${tile.x},${tile.y}`,
        tint = this.#tints.get(key),
        dim = this.#beyond.has(key);

      this.placements(tile).forEach((at) => {
        if (tint !== undefined) {
          add(tint, at);
        }

        if (dim) {
          add(BEYOND_SHADE, at);
        }
      });
    });

    // The tints under the shade, as one tile drawn alone has them.
    [...shapes.keys()]
      .sort((a, b) => Number(a === BEYOND_SHADE) - Number(b === BEYOND_SHADE))
      .forEach((style) => this.#fill(style, shapes.get(style)!));
  }

  // One tile, where only some are drawn again.
  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const key = `${tile.x},${tile.y}`,
      tint = this.#tints.get(key);

    if (tint !== undefined) {
      this.#fill(tint, [[offsetX, offsetY]]);
    }

    if (this.#beyond.has(key)) {
      this.#fill(BEYOND_SHADE, [[offsetX, offsetY]]);
    }
  }

  // `style` over each of the tiles drawn at `places`, as one path.
  #fill(style: string, places: [number, number][]): void {
    const projection = this.projection(),
      { width, height } = projection.footprint(),
      context = this.context(),
      // The tile's own shape where it isn't its box, as fractions of the box: a diamond on the isometric grid, which
      //  a box would spill out of on to its neighbours.
      outline = projection.outline?.() ?? [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ];

    context.fillStyle = style;
    context.beginPath();
    places.forEach(([offsetX, offsetY]) => {
      outline.forEach(([x, y], index) =>
        index === 0
          ? context.moveTo(offsetX + x * width, offsetY + y * height)
          : context.lineTo(offsetX + x * width, offsetY + y * height)
      );
      context.closePath();
    });
    context.fill();
  }
}

export default CityMapShade;
