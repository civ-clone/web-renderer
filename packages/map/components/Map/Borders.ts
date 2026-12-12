import { Direction } from '@civ-clone/ui-client/lib/topologyFor';
import { Map } from '../Map';
import {
  CORNER_STEPS,
  Point,
  TERRITORY_FILL_OPACITY,
  Territories,
  cornerFacing,
  sideFacing,
  withOpacity,
} from '../../lib/territory';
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
 * Borders (#1975): every square a player holds tinted in their colour (`TERRITORY_FILL_OPACITY`), and where their land
 *  meets another's or no one's, a line in the colour along the edge, inside each square that player holds, its corners
 *  rounded, on every grid. Who holds a square is the game's to say (`City.territory`,
 *  `Territories`); a game without territory has no owners, and the layer is hidden and draws nothing, so it costs
 *  nothing to composite or scroll. Over the land and the fog, under the yields, units and cities. A square never seen
 *  has no border drawn on it; one seen before is drawn as its cities were last seen.
 *
 * Each square draws inside its own shape, so a change of owner redraws the squares it changed and those beside them,
 *  and nothing else.
 */
export class Borders extends Map {
  #territories: Territories | null = null;
  // Which side or corner of a square's shape faces each way, by the way and whether the row's shifted, for the
  //  projection.
  #facings: {
    projection: Projection;
    found: globalThis.Map<string, number>;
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
      owner = territories.ownerOf(tile.x, tile.y);

    if (owner === null) {
      return;
    }

    const projection = this.projection(),
      { width, height } = projection.footprint(),
      outline = projection.outline?.() ?? box,
      corners = outline.map(([x, y]): Point => [x * width, y * height]),
      context = this.context(),
      // Every civilization has at least one colour.
      colour = playerColours(owner)[0]!,
      // Each point at a whole pixel of the square's own, so a square is drawn the same pixels wherever it lands on the
      //  canvas, as a scroll or a region redrawn needs: a point on a diamond's edge falls exactly on pixel centres,
      //  which rounding error would otherwise put one side or the other of by where the square is.
      fill = (shapes: readonly (readonly Point[])[]): void => {
        context.beginPath();
        shapes.forEach((shape) => {
          shape.forEach(([x, y], index) =>
            index === 0
              ? context.moveTo(offsetX + Math.round(x), offsetY + Math.round(y))
              : context.lineTo(offsetX + Math.round(x), offsetY + Math.round(y))
          );
          context.closePath();
        });
        context.fill();
      };

    // The whole square tinted, under its border.
    context.fillStyle = withOpacity(colour, TERRITORY_FILL_OPACITY);
    fill([corners]);

    const sides = territories
        .borders(tile.x, tile.y)
        .map((way) => this.#facing(tile, way, outline, sideFacing)),
      bordered = new Set(sides),
      caps = territories
        .corners(tile.x, tile.y)
        .map((way) => this.#facing(tile, way, outline, cornerFacing))
        .filter(
          (corner) =>
            !bordered.has(corner) &&
            !bordered.has((corner + corners.length - 1) % corners.length)
        );

    if (sides.length === 0 && caps.length === 0) {
      return;
    }

    context.fillStyle = colour;
    // Whole pixels, a scale step and a half wide, so a line stays crisp.
    fill(
      borderShapes(
        corners,
        bordered,
        caps,
        Math.max(1, Math.round(this.scale() * 1.5))
      )
    );
  }

  // The square's owners, made the first time they're asked for.
  #owners(): Territories {
    if (this.#territories === null) {
      this.#territories = new Territories(this.world());
      this.#territories.update([]);
    }

    return this.#territories;
  }

  // The side (`sideFacing`) or corner (`cornerFacing`) of the square's shape, `outline`, that faces the square `way`
  //  from it: the one facing its middle, as the projection places it. The same on every row of a parity.
  #facing(
    tile: Tile,
    way: Direction,
    outline: readonly Point[],
    facing: typeof sideFacing
  ): number {
    const projection = this.projection();

    if (this.#facings?.projection !== projection) {
      this.#facings = { projection, found: new globalThis.Map() };
    }

    const key = `${facing === sideFacing ? 'side' : 'corner'},${way},${Math.abs(
        tile.y % 2
      )}`,
      known = this.#facings.found.get(key);

    if (known !== undefined) {
      return known;
    }

    const { width, height } = projection.footprint(),
      [dx, dy] = this.world().topology().offset(way, tile.x, tile.y),
      [fromX, fromY] = projection.tileToPixel(tile.x, tile.y),
      [toX, toY] = projection.tileToPixel(tile.x + dx, tile.y + dy),
      found = facing(
        outline.map(([x, y]): Point => [x * width, y * height]),
        [width / 2, height / 2],
        [width / 2 + toX - fromX, height / 2 + toY - fromY]
      );

    this.#facings.found.set(key, found);

    return found;
  }
}

/**
 * The shapes a square's border is drawn in, inside its shape `corners` (each side from that corner to the next): a
 *  strip `thickness` wide along each side in `bordered`, the corners where two of them meet rounded, as far round as
 *  the strip's wide; and at each corner in `caps`, where the square's border turns inward round a square of another's
 *  meeting it there, a rounded piece joining the strips of the squares either side. A strip whose next side has none
 *  ends along that side, so it meets the next square's strip along their shared edge.
 */
export const borderShapes = (
  corners: readonly Point[],
  bordered: ReadonlySet<number>,
  caps: readonly number[],
  thickness: number
): Point[][] => {
  const count = corners.length,
    [cx, cy] = corners
      .reduce(([sx, sy], [x, y]) => [sx + x, sy + y], [0, 0])
      .map((sum) => sum / count) as [number, number],
    previous = (at: number): number => (at + count - 1) % count,
    following = (at: number): number => (at + 1) % count,
    // Each side's way along it and way in, a unit long.
    alongs = corners.map(([ax, ay], at): Point => {
      const [bx, by] = corners[following(at)]!,
        length = Math.hypot(bx - ax, by - ay) || 1;

      return [(bx - ax) / length, (by - ay) / length];
    }),
    inwards = corners.map(([ax, ay], at): Point => {
      const [ux, uy] = alongs[at]!,
        [bx, by] = corners[following(at)]!,
        [nx, ny] = [-uy, ux];

      return nx * (cx - (ax + bx) / 2) + ny * (cy - (ay + by) / 2) >= 0
        ? [nx, ny]
        : [-nx, -ny];
    }),
    // Whether both a corner's sides have strips, so it's rounded.
    turns = (at: number): boolean =>
      bordered.has(previous(at)) && bordered.has(at),
    // Where the strips along a corner's two sides meet, `thickness` in from each: a rounded corner's middle.
    mitre = (at: number): Point => {
      const [x, y] = corners[at]!,
        [px, py] = inwards[previous(at)]!,
        [nx, ny] = inwards[at]!,
        mitred = 1 + px * nx + py * ny || 1;

      return [
        x + ((px + nx) / mitred) * thickness,
        y + ((py + ny) / mitred) * thickness,
      ];
    },
    // Where a rounded corner's curve meets side `side`: straight out from its middle.
    touches = (at: number, side: number): Point => {
      const [mx, my] = mitre(at),
        [nx, ny] = inwards[side]!;

      return [mx - nx * thickness, my - ny * thickness];
    },
    // A strip's inner corner where its next side has none: along that side, `thickness` in from the strip's.
    slid = (at: number, side: number): Point => {
      const [x, y] = corners[at]!,
        [ox, oy] = corners[side === at ? previous(at) : following(at)]!,
        length = Math.hypot(ox - x, oy - y) || 1,
        [ux, uy] = [(ox - x) / length, (oy - y) / length],
        [wx, wy] = inwards[side]!,
        reach = thickness / (ux * wx + uy * wy || 1);

      return [x + ux * reach, y + uy * reach];
    },
    // `steps` + 1 points round `[x, y]`, `radius` out, from the way `from` to the way `to`, the shorter way round.
    arc = ([x, y]: Point, radius: number, from: Point, to: Point): Point[] => {
      const start = Math.atan2(from[1], from[0]);
      let sweep = Math.atan2(to[1], to[0]) - start;

      while (sweep > Math.PI) {
        sweep -= Math.PI * 2;
      }

      while (sweep < -Math.PI) {
        sweep += Math.PI * 2;
      }

      return Array.from({ length: CORNER_STEPS + 1 }, (_, step): Point => {
        const angle = start + (sweep * step) / CORNER_STEPS;

        return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
      });
    },
    strips = [...bordered].map((side): Point[] => {
      const next = following(side);

      return [
        turns(side) ? touches(side, side) : corners[side]!,
        turns(next) ? touches(next, side) : corners[next]!,
        turns(next) ? mitre(next) : slid(next, side),
        turns(side) ? mitre(side) : slid(side, side),
      ];
    }),
    rounded = corners
      .map((_, at) => at)
      .filter(turns)
      .map((at): Point[] => {
        const [px, py] = inwards[previous(at)]!,
          [nx, ny] = inwards[at]!;

        return [
          mitre(at),
          ...arc(mitre(at), thickness, [-px, -py], [-nx, -ny]),
        ];
      }),
    // An inward piece reaches as far along each side as the strips it joins do: they're cut along those sides, so on
    //  a corner that isn't square, further than they're wide.
    inward = caps.map((at): Point[] => [
      corners[at]!,
      ...arc(
        corners[at]!,
        thickness /
          (Math.abs(
            alongs[previous(at)]![0] * alongs[at]![1] -
              alongs[previous(at)]![1] * alongs[at]![0]
          ) || 1),
        [-alongs[previous(at)]![0], -alongs[previous(at)]![1]],
        alongs[at]!
      ),
    ]);

  return [...strips, ...rounded, ...inward];
};

export default Borders;
