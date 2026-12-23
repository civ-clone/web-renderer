import { Tile } from '@civ-clone/ui-protocol/types';
import Map from '../Map';
import { Rect } from '../../lib/viewport';
import { ShadedTile, drawZoneShade, featherOf } from '../../lib/zoneShade';

/**
 * The city screen's map's shading (#1976): each tile someone holds tinted in their colour, and over them the map's
 *  zones (`drawZoneShade`): the city's own tiles unshaded, those a plugin marks lightly shaded, and every other tile
 *  beyond the city's own darker, fading into each other where two zones meet. By where the tiles are in the map's
 *  small world. Told nothing, it draws nothing.
 */
export class CityMapShade extends Map {
  #zones = new globalThis.Map<string, number>();
  #tints = new globalThis.Map<string, string>();
  #drawn: Tile[] = [];

  /**
   * `zones`: each tile's shade, by `x,y`, every tile drawn with one, the city's own too (as `zoneShadeOf` gives it);
   *  `tints`: each held tile's tint, a colour with its opacity.
   */
  setShade(
    zones: globalThis.Map<string, number>,
    tints: globalThis.Map<string, string>
  ): void {
    this.#zones = zones;
    this.#tints = tints;
  }

  /**
   * The whole map: each tint's tiles filled as one path, so no seam shows where two tiles meet, as the edges two fills
   *  share would each be drawn half covered, and the two halves show through; then the zones over them.
   */
  override render(tiles: Tile[] = this.visibleTiles()): void {
    this.clear();
    this.#drawn = tiles;

    const tinted = new globalThis.Map<string, [number, number][]>(),
      shaded: ShadedTile[] = [];

    tiles.forEach(({ x, y }) => {
      const tile = this.world().get(x, y),
        key = `${tile.x},${tile.y}`,
        tint = this.#tints.get(key),
        shade = this.#zones.get(key);

      this.placements(tile).forEach((at) => {
        if (tint !== undefined) {
          tinted.set(tint, [...(tinted.get(tint) ?? []), at]);
        }

        if (shade !== undefined) {
          shaded.push({ outline: this.#outline(at), shade });
        }
      });
    });

    tinted.forEach((places, style) => this.#fill(style, places));
    drawZoneShade(
      this.context(),
      shaded,
      featherOf(this.projection().footprint().width)
    );
  }

  // A zone's edge fades across its neighbours: one tile drawn again is the whole map drawn again.
  override renderTile(): void {
    this.render(this.#drawn);
  }

  override update(): void {
    this.render(this.#drawn);
  }

  // A region drawn again, as a scroll uncovers one, is the whole map drawn once, kept to the region: not once for each
  //  tile in it (#2018), nor tile by tile where tiles overlap, which would draw no zones at all.
  protected override renderRegion(rect: Rect): void {
    const context = this.context();

    context.save();
    context.beginPath();
    context.rect(rect.x, rect.y, rect.width, rect.height);
    context.clip();

    try {
      this.render(this.#drawn);
    } finally {
      context.restore();
    }
  }

  // The outline of the tile drawn at `at`: its own shape where it isn't its box, as fractions of the box, a diamond on
  //  the isometric grid, which a box would spill out of on to its neighbours.
  #outline([offsetX, offsetY]: [number, number]): [number, number][] {
    const projection = this.projection(),
      { width, height } = projection.footprint(),
      outline = projection.outline?.() ?? [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ];

    return outline.map(([x, y]) => [offsetX + x * width, offsetY + y * height]);
  }

  // `style` over each of the tiles drawn at `places`, as one path.
  #fill(style: string, places: [number, number][]): void {
    const context = this.context();

    context.fillStyle = style;
    context.beginPath();
    places.forEach((at) => {
      this.#outline(at).forEach(([x, y], index) =>
        index === 0 ? context.moveTo(x, y) : context.lineTo(x, y)
      );
      context.closePath();
    });
    context.fill();
  }
}

export default CityMapShade;
