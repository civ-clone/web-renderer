import { Direction } from '@civ-clone/ui-client/lib/topologyFor';
import { Map } from '../Map';
import { Point, Territories, sideFacing } from '../../lib/territory';
import { Projection } from '../../lib/projection';
import { Tile } from '@civ-clone/ui-protocol/types';
import { playerColours } from '@civ-clone/ui-assets/lib/renderUnit';

// A square's own corners, as parts of its box across and down, where its projection gives it no shape of its own: the
//  square grid's, from the north-west corner, clockwise.
const box: readonly Point[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/**
 * Borders (#1975): where one player's land meets another's or no one's, a line in the player's colour along the edge,
 *  inside each square that player holds, on every grid. Who holds a square is the game's to say (`City.territory`,
 *  `Territories`); a game without territory has no owners, and the layer is hidden and draws nothing, so it costs
 *  nothing to composite or scroll. Over the land and the fog, under the yields, units and cities. A square never seen
 *  has no border drawn on it; one seen before is drawn as its cities were last seen.
 *
 * Each square draws inside its own shape, so a change of owner redraws the squares it changed and those across an
 *  edge from them, and nothing else.
 */
export class Borders extends Map {
  #territories: Territories | null = null;
  // Which side of a square's shape faces each way, by the way and whether the row's shifted, for the projection.
  #sides: {
    projection: Projection;
    sides: globalThis.Map<string, number>;
  } | null = null;

  constructor(...args: ConstructorParameters<typeof Map>) {
    super(...args);

    // Until a square has an owner: shown with the first.
    this.setVisible(false);
  }

  override render(tiles?: Tile[]): void {
    if (!this.#owners().any() && !this.isVisible()) {
      return;
    }

    this.setVisible(true);
    super.render(tiles);
  }

  override update(tilesToUpdate: Tile[]): void {
    const territories = this.#owners(),
      changed = territories.update(tilesToUpdate);

    if (!this.isVisible()) {
      if (territories.any()) {
        this.render();
      }

      return;
    }

    if (changed.length === 0) {
      super.update(tilesToUpdate);

      return;
    }

    const world = this.world(),
      seen = new Set<string>(),
      tiles = [...tilesToUpdate, ...territories.around(changed)].filter(
        ({ x, y }) => {
          const key = `${x},${y}`;

          if (seen.has(key)) {
            return false;
          }

          seen.add(key);

          return true;
        }
      );

    super.update(tiles.map(({ x, y }) => world.get(x, y)));
  }

  /** The squares' owners, read from the whole world the first time. */
  territories(): Territories {
    return this.#owners();
  }

  // With nothing drawn, there's nothing to move.
  protected override scrollTo(originX: number, originY: number): void {
    if (!this.isVisible()) {
      this.setOrigin(originX, originY);

      return;
    }

    super.scrollTo(originX, originY);
  }

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    if (tile.terrain._ === 'Unknown') {
      return;
    }

    const territories = this.#owners(),
      ways = territories.borders(tile.x, tile.y);

    if (ways.length === 0) {
      return;
    }

    const projection = this.projection(),
      { width, height } = projection.footprint(),
      outline = projection.outline?.(),
      context = this.context(),
      // Whole pixels, a scale step and a half wide, so a line stays crisp.
      thickness = Math.max(1, Math.round(this.scale() * 1.5)),
      sides = ways.map((way) => this.#sideOf(tile, way, outline ?? box));

    // Every civilization has at least one colour.
    context.fillStyle = playerColours(territories.ownerOf(tile.x, tile.y)!)[0]!;

    // A square's box: a strip along each side.
    if (outline === undefined) {
      sides.forEach((side) =>
        context.fillRect(
          side === 1 ? offsetX + width - thickness : offsetX,
          side === 2 ? offsetY + height - thickness : offsetY,
          side === 0 || side === 2 ? width : thickness,
          side === 1 || side === 3 ? height : thickness
        )
      );

      return;
    }

    // A shape of its own (a diamond, a hexagon): a strip `thickness` wide inside each side.
    const corners = outline.map(([x, y]): Point => [x * width, y * height]),
      [cx, cy] = [width / 2, height / 2],
      bordered = new Set(sides),
      // Each side's way in, a pixel long: across it, towards the middle.
      inwards = corners.map(([ax, ay], at): Point => {
        const [bx, by] = corners[(at + 1) % corners.length]!,
          length = Math.hypot(bx - ax, by - ay) || 1,
          [nx, ny] = [-(by - ay) / length, (bx - ax) / length];

        return nx * (cx - (ax + bx) / 2) + ny * (cy - (ay + by) / 2) >= 0
          ? [nx, ny]
          : [-nx, -ny];
      }),
      // Each corner `thickness` in: where the strips along its two sides meet, where both have one; otherwise along the
      //  side that has none, as far as puts it `thickness` in from the side that has, so the strip stays inside the
      //  square and meets the next square's strip along their shared edge.
      inner = corners.map(([x, y], at): Point => {
        const before = (at + corners.length - 1) % corners.length,
          [px, py] = inwards[before]!,
          [nx, ny] = inwards[at]!;

        if (!bordered.has(before) || !bordered.has(at)) {
          const [ox, oy] = bordered.has(at)
              ? corners[before]!
              : corners[(at + 1) % corners.length]!,
            length = Math.hypot(ox - x, oy - y) || 1,
            [ux, uy] = [(ox - x) / length, (oy - y) / length],
            [wx, wy] = bordered.has(at) ? [nx, ny] : [px, py],
            along = thickness / (ux * wx + uy * wy || 1);

          return [x + ux * along, y + uy * along];
        }

        const mitre = 1 + px * nx + py * ny;

        return [
          x + ((px + nx) / mitre) * thickness,
          y + ((py + ny) / mitre) * thickness,
        ];
      });

    // Each point at a whole pixel of the square's own, so a square is drawn the same pixels wherever it lands on the
    //  canvas, as a scroll or a region redrawn needs: a point on a diamond's edge falls exactly on pixel centres, which
    //  rounding error would otherwise put one side or the other of by where the square is.
    context.beginPath();
    sides.forEach((side) => {
      const next = (side + 1) % corners.length;

      [corners[side]!, corners[next]!, inner[next]!, inner[side]!].forEach(
        ([x, y], index) =>
          index === 0
            ? context.moveTo(offsetX + Math.round(x), offsetY + Math.round(y))
            : context.lineTo(offsetX + Math.round(x), offsetY + Math.round(y))
      );
      context.closePath();
    });
    context.fill();
  }

  // The square's owners, made the first time they're asked for.
  #owners(): Territories {
    if (this.#territories === null) {
      this.#territories = new Territories(this.world());
      this.#territories.update([]);
    }

    return this.#territories;
  }

  // The side of `corners`, the square's shape, that faces the square across it `way`: the one facing its middle, as the
  //  projection places it. The same on every row of a parity.
  #sideOf(tile: Tile, way: Direction, corners: readonly Point[]): number {
    const projection = this.projection();

    if (this.#sides?.projection !== projection) {
      this.#sides = { projection, sides: new globalThis.Map() };
    }

    const key = `${way},${Math.abs(tile.y % 2)}`,
      known = this.#sides.sides.get(key);

    if (known !== undefined) {
      return known;
    }

    const { width, height } = projection.footprint(),
      [dx, dy] = this.world().topology().offset(way, tile.x, tile.y),
      [fromX, fromY] = projection.tileToPixel(tile.x, tile.y),
      [toX, toY] = projection.tileToPixel(tile.x + dx, tile.y + dy),
      side = sideFacing(
        corners.map(([x, y]): Point => [x * width, y * height]),
        [width / 2, height / 2],
        [width / 2 + toX - fromX, height / 2 + toY - fromY]
      );

    this.#sides.sides.set(key, side);

    return side;
  }
}

export default Borders;
