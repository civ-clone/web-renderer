import { isSeen } from '@civ-clone/ui-client/lib/tileFacts';
import { Direction } from '@civ-clone/ui-client/lib/topologyFor';
import { Map } from '../Map';
import {
  CORNER_RADIUS,
  CORNER_STEPS,
  Point,
  TERRITORY_FADE,
  TERRITORY_FILL_OPACITY,
  Territories,
  cornerFacing,
  fadeAt,
  sideFacing,
  withOpacity,
} from '../../lib/territory';
import { Projection } from '../../lib/projection';
import { Tile } from '@civ-clone/ui-protocol/types';
import { playerColours } from '@civ-clone/ui-assets/lib/renderUnit';

// How many steps a border's fade is drawn in, from the line to the tint.
const FADE_STEPS = 3;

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
    if (!isSeen(tile)) {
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

    const thickness = Math.max(1, Math.round(this.scale() * 1.5)),
      radius = thickness * CORNER_RADIUS;

    // The fade, from the line in to the tint, in steps.
    fadeSteps(thickness).forEach(({ depth, opacity }) => {
      context.fillStyle = withOpacity(colour, opacity);
      fill(borderShapes(corners, bordered, caps, depth, radius));
    });

    context.fillStyle = colour;
    // The line: whole pixels, a scale step and a half wide, so it stays crisp.
    fill(borderShapes(corners, bordered, caps, thickness, radius));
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
 * The steps a border `thickness` wide fades in, from its line to the tint (`TERRITORY_FADE`), deepest first, as they're
 *  drawn: how deep each step's shape reaches (`borderShapes`), covering it and every step nearer the line, so they meet
 *  with no seam; and how solid it is, so that over the tint and the steps deeper it makes its own as solid as the fade
 *  is halfway across it (`fadeAt`).
 */
export const fadeSteps = (
  thickness: number
): { depth: number; opacity: number }[] => {
  const clear = (step: number): number =>
    step > FADE_STEPS
      ? 1 - TERRITORY_FILL_OPACITY
      : 1 - fadeAt((step - 0.5) / FADE_STEPS);

  return Array.from({ length: FADE_STEPS }, (_, at) => FADE_STEPS - at).map(
    (step) => ({
      depth: thickness * (1 + (TERRITORY_FADE * step) / FADE_STEPS),
      opacity: 1 - clear(step) / clear(step + 1),
    })
  );
};

/**
 * The shapes covering what's within `depth` of a square's border, inside its shape `corners` (each side from that
 *  corner to the next): along each side in `bordered`, `depth` in, its corners rounded where two of them meet, the
 *  outer curve `radius` round and those further in round the same middle (sharp, once deeper than `radius`); and at
 *  each corner in `caps`, where the square's border turns inward round a square of another's meeting it there, a
 *  rounded piece joining what's drawn of the squares either side. Where its next side has none, what's along a side
 *  ends along that side, so it meets the next square's along their shared edge. As deep as the line's wide, the line;
 *  deeper, its fade.
 */
export const borderShapes = (
  corners: readonly Point[],
  bordered: ReadonlySet<number>,
  caps: readonly number[],
  depth: number,
  radius: number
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
    // Whether both a corner's sides are bordered, so it's rounded.
    turns = (at: number): boolean =>
      bordered.has(previous(at)) && bordered.has(at),
    // `deep` in from both a corner's sides.
    mitre = (at: number, deep: number): Point => {
      const [x, y] = corners[at]!,
        [px, py] = inwards[previous(at)]!,
        [nx, ny] = inwards[at]!,
        mitred = 1 + px * nx + py * ny || 1;

      return [x + ((px + nx) / mitred) * deep, y + ((py + ny) / mitred) * deep];
    },
    // `CORNER_STEPS` + 1 points round `[x, y]`, `round` out, from the way `from` to the way `to`, the shorter way.
    arc = ([x, y]: Point, round: number, from: Point, to: Point): Point[] => {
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

        return [x + Math.cos(angle) * round, y + Math.sin(angle) * round];
      });
    },
    // Where what's `deep` in meets the corner `at`, from the side before it to the side after: a curve round the
    //  rounded corner's middle where both sides are bordered; else along the side that isn't, as far as puts it `deep`
    //  in from the side that is; or the corner itself, at the outline.
    contour = (at: number, deep: number): Point[] => {
      if (turns(at)) {
        const [px, py] = inwards[previous(at)]!,
          [nx, ny] = inwards[at]!;

        return arc(
          mitre(at, Math.max(radius, deep)),
          Math.max(0, radius - deep),
          [-px, -py],
          [-nx, -ny]
        );
      }

      const [x, y] = corners[at]!;

      if (deep === 0) {
        return [[x, y]];
      }

      const side = bordered.has(at) ? at : previous(at),
        [ox, oy] = corners[side === at ? previous(at) : following(at)]!,
        length = Math.hypot(ox - x, oy - y) || 1,
        [ux, uy] = [(ox - x) / length, (oy - y) / length],
        [wx, wy] = inwards[side]!,
        reach = deep / (ux * wx + uy * wy || 1);

      return [[x + ux * reach, y + uy * reach]];
    },
    outer = corners.map((_, at) => contour(at, 0)),
    inner = corners.map((_, at) => contour(at, depth)),
    strips = [...bordered].map((side): Point[] => {
      const next = following(side);

      return [
        outer[side]!.at(-1)!,
        outer[next]![0]!,
        inner[next]![0]!,
        inner[side]!.at(-1)!,
      ];
    }),
    rounded = corners
      .map((_, at) => at)
      .filter(turns)
      .flatMap((at) =>
        outer[at]!.slice(1).map((point, step): Point[] => [
          outer[at]![step]!,
          point,
          inner[at]![step + 1]!,
          inner[at]![step]!,
        ])
      ),
    // An inward piece reaches as far along each side as what it joins does: that's cut along those sides, so on a
    //  corner that isn't square, further than it's deep.
    inward = caps.map((at): Point[] => [
      corners[at]!,
      ...arc(
        corners[at]!,
        depth /
          (Math.abs(
            alongs[previous(at)]![0] * alongs[at]![1] -
              alongs[previous(at)]![1] * alongs[at]![0]
          ) || 1),
        [-alongs[previous(at)]![0], -alongs[previous(at)]![1]],
        alongs[at]!
      ),
    ]);

  // All wound the same way round, so where any two meet in the one path they fill (non-zero) rather than cancel.
  return [...strips, ...rounded, ...inward].map((shape) =>
    shape.reduce((area, [x, y], at) => {
      const [nx, ny] = shape[(at + 1) % shape.length]!;

      return area + x * ny - nx * y;
    }, 0) < 0
      ? shape.reverse()
      : shape
  );
};

export default Borders;
