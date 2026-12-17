// Fields' plots on the 3D map (#1512, docs/3d-renderer.md §5.4):
//  - a frame turned to the fields' angle maps the ground into it and back;
//  - a strip's span inside a square's outline, as the frame has it, and as far as any of it reaches; a shape cut to it;
//  - how far a square's fields reach: 0.9 of the way to an edge, but to within half a margin of one with fields
//    across it, on squares and hexes;
//  - the fields' angle: one of a few a patch's squares share on flat land, along the contours on a slope;
//  - a square's plots: a few, apart by their margins, each meeting its fields, farmland never fallow, along the frame
//    where the land's steep; ditches between their bands;
//  - neighbours at one angle lay one grid: their bands and ditches line up across their edge, and a plot cut by it
//    is at one stage and turned one way on both sides;
//  - a square's neighbours with fields, for its own: not a city, a Wonder's square or one without; and those that are
//    sea, to feed them from;
//  - laid: every square shows its crop ripe, some a young or fallow plot, farmland none fallow;
//  - laid: a crop's plants stand on ripe rows on every square, where the only ripe plots graze its reach, or have
//    no room for one, too;
//  - laid: a young plot's plants are smaller than a ripe one's;
//  - laid on a shore: the rows stop where the land along their middles goes under the sea's level (`ashore`);
//  - textured: its rows' points carry the way they run, nothing else's does;
//  - and a plot's texture runs on across the edge between two chunks, at every angle;
//  - its ditches are water, flowing slower than a river, deep down their middles; fed by a channel from a river through
//    it or from the sea beside it, none of it on the sea, each piece flowing away from where it's fed; none fed where
//    there's no water, nor from a neighbour's river reaching in; a pond feeding it from inside its shore; the channel
//    clear of buildings, and the rows giving way to it.

import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  DITCH_FLOW,
  DITCH_WIDE,
  FALLOW,
  FIELD_COLOURS,
  FEEDER,
  LIFT,
  OverlayPlace,
  feederOf,
  PLANT_NUMBERS,
  SHOOTS,
  Soup,
  ashore,
  grainOf,
  grainShiftOf,
  layOverlay,
  soup,
  youngOf,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import {
  FIELD,
  Plot,
  fieldAngle,
  frameOf,
  clipTo,
  edgesOf,
  plotsOf,
  reachIn,
  reachOf,
  sameGrid,
  ripened,
  spanAcross,
  spanInside,
} from '@civ-clone/ui-map-3d/overlay/plots';
import {
  ditchWays,
  swayAt,
  ditchSway,
} from '@civ-clone/ui-map-3d/overlay/ditches';
import { CROPS, CropKind, cropAt } from '@civ-clone/ui-map-3d/overlay/crops';
import { Color } from 'three';
import { FIELD_TILE } from '@civ-clone/ui-map-3d/terrain/surfaces';
import { RIVER_WIDTH, pondAt } from '@civ-clone/ui-map-3d/terrain/rivers';
import { GAP } from '@civ-clone/ui-map-3d/overlay/sprawl';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

type Point = readonly [number, number];

const near = (a: number, b: number, within = 1e-9) => Math.abs(a - b) <= within,
  squareAt = (x: number, y: number): Point[] => [
    [x, y],
    [x + 1, y],
    [x + 1, y + 1],
    [x, y + 1],
  ],
  // A hex's corners round (`u`, `v`), `r` from its middle to each, pointy at top and bottom.
  hexAt = (u: number, v: number, r: number): Point[] =>
    Array.from({ length: 6 }, (_, at) => {
      const turn = Math.PI / 6 + (at * Math.PI) / 3;

      return [u + r * Math.cos(turn), v + r * Math.sin(turn)] as const;
    }),
  period = { u: 64, v: null },
  flat = () => 0.2;

// A frame maps the ground into it and back, `s` along its angle.
{
  const frame = frameOf([3.5, 2.5], 0.7),
    [u, v] = frame.at(...frame.into(4.1, 1.9)),
    [au, av] = frame.at(1, 0);

  expect(
    'a frame maps the ground into it and back, along its angle',
    [
      near(u, 4.1) && near(v, 1.9),
      near(au - 3.5, Math.cos(0.7)) && near(av - 2.5, Math.sin(0.7)),
    ],
    [true, true]
  );
}

// A strip's span inside a convex outline: all the way across a square; less across a diamond the further it is off
//  its middle, as far as its narrower edge reaches; nowhere past its corner.
{
  const square: Point[] = [
      [-0.5, -0.5],
      [0.5, -0.5],
      [0.5, 0.5],
      [-0.5, 0.5],
    ],
    diamond: Point[] = [
      [0, -0.5],
      [0.5, 0],
      [0, 0.5],
      [-0.5, 0],
    ],
    across = spanInside(square, 0, 0.2),
    off = spanInside(diamond, 0.25, 0.1);

  expect(
    'a strip spans a square from edge to edge, a diamond as far as its narrower edge, and nothing past its corner',
    [
      across !== null && near(across[0], -0.5) && near(across[1], 0.5),
      off !== null && near(off[0], -0.2) && near(off[1], 0.2),
      spanInside(diamond, 0.48, 0.1),
    ],
    [true, true, null]
  );
}

// As far as any of a strip reaches inside a convex outline: past where both its edges are, to a corner between them;
//  and a shape cut to an outline keeps what's inside.
{
  const diamond: Point[] = [
      [0, -0.5],
      [0.5, 0],
      [0, 0.5],
      [-0.5, 0],
    ],
    reached = spanAcross(diamond, 0, 0.2),
    edged = spanAcross(diamond, 0.25, 0.1),
    cut = clipTo(
      [
        [0, -0.1],
        [1, -0.1],
        [1, 0.1],
        [0, 0.1],
      ],
      diamond
    ),
    area = (points: readonly Point[]) =>
      Math.abs(
        points.reduce((sum, [x, y], at) => {
          const [nx, ny] = points[(at + 1) % points.length]!;

          return sum + x * ny - nx * y;
        }, 0) / 2
      );

  expect(
    'a strip reaches a diamond’s corner between its edges, and as far as its wider edge off the middle; a shape cut to it keeps what’s inside, either way round',
    [
      reached !== null && near(reached[0], -0.5) && near(reached[1], 0.5),
      edged !== null && near(edged[0], -0.3) && near(edged[1], 0.3),
      cut.every(
        ([x, y]) => x >= -1e-9 && Math.abs(x) + Math.abs(y) <= 0.5 + 1e-9
      ),
      near(area(cut), 0.5 * 0.2 - 0.1 * 0.1, 1e-9),
      near(area(clipTo(cut, [...diamond].reverse())), area(cut), 1e-9),
      spanAcross(diamond, 0.7, 0.2),
    ],
    [true, true, true, true, true, null]
  );
}

// How far a square's fields reach: 0.9 of the way to each edge, as its outline scaled about its middle; to within half
//  a margin of an edge with fields across it, the rest as they were; a hex's the same, by the neighbour across each
//  edge, whichever way round its outline goes.
{
  const centre: Point = [3.5, 2.5],
    square = squareAt(3, 2),
    alone = reachOf({ centre, outline: square, fielded: () => false }),
    // Fields to the east, across the edge whose mirror of the middle is (4.5, 2.5).
    east = reachOf({
      centre,
      outline: square,
      fielded: ([u, v]) => near(u, 4.5, 1e-6) && near(v, 2.5, 1e-6),
    }),
    hex = hexAt(3.5, 2.5, 0.5),
    apothem = 0.5 * Math.cos(Math.PI / 6),
    // Fields across the hex's eastern edge, its neighbour 2 apothems east.
    hexEast = reachOf({
      centre,
      outline: [...hex].reverse(),
      fielded: ([u, v]) =>
        near(u, 3.5 + 2 * apothem, 1e-6) && near(v, 2.5, 1e-6),
    }),
    us = (points: readonly Point[]) => points.map(([u]) => u),
    vs = (points: readonly Point[]) => points.map(([, v]) => v);

  expect(
    'fields reach 0.9 of the way to an edge, but to within half a margin of one with fields across it, on a square and a hex',
    [
      alone.every(
        ([u, v], at) =>
          near(u - 3.5, (square[at]![0] - 3.5) * FIELD.reach, 1e-9) &&
          near(v - 2.5, (square[at]![1] - 2.5) * FIELD.reach, 1e-9)
      ),
      near(Math.max(...us(east)), 4 - FIELD.margin / 2, 1e-9),
      near(Math.min(...us(east)), 3 + (1 - FIELD.reach) * 0.5, 1e-9),
      near(Math.max(...vs(east)), 3 - (1 - FIELD.reach) * 0.5, 1e-9),
      near(Math.max(...us(hexEast)), 3.5 + apothem - FIELD.margin / 2, 1e-9),
      near(Math.min(...us(hexEast)), 3.5 - apothem * FIELD.reach, 1e-9),
    ],
    [true, true, true, true, true, true]
  );
}

// The fields' angle on flat land: one of `FIELD.angles` over a half turn, by its patch, so squares side by side often
//  share it and squares far apart often don't; on land steeper than `FIELD.slopeTo`, along its contours, whichever
//  way it rises; on land gentler than `FIELD.slopeFrom`, its patch's.
{
  const angles = Array.from({ length: 40 }, (_, x) =>
      fieldAngle({ centre: [x + 0.5, 7.5], period, heightAt: flat })
    ),
    steps = angles.map((angle) => (angle * FIELD.angles) / Math.PI),
    // How often squares `apart` across share their angle.
    sharing = (apart: number) =>
      angles.filter(
        (angle, x) => x + apart < 40 && near(angle, angles[x + apart]!)
      ).length /
      (40 - apart),
    // Rows along which `angle` runs, against `way`, a half turn being the same.
    along = (angle: number, way: number) =>
      near(Math.abs(Math.sin(angle - way)), 0, 1e-9),
    rising =
      (du: number, dv: number, steep: number) => (u: number, v: number) =>
        (steep * (u * du + v * dv)) / Math.hypot(du, dv),
    east = fieldAngle({
      centre: [10.5, 7.5],
      period,
      heightAt: rising(1, 0, FIELD.slopeTo * 1.5),
    }),
    diagonal = fieldAngle({
      centre: [10.5, 7.5],
      period,
      heightAt: rising(1, 1, FIELD.slopeTo * 1.5),
    }),
    gentle = fieldAngle({
      centre: [10.5, 7.5],
      period,
      heightAt: rising(1, 0, FIELD.slopeFrom * 0.5),
    });

  expect(
    'on flat land, one of the angles over a half turn, shared side by side more often than far apart, more than one; along the contours where it’s steep, its patch’s where it’s gentle',
    [
      steps.every((step) => near(step, Math.round(step), 1e-9)),
      new Set(steps.map((step) => Math.round(step))).size > 2,
      sharing(1) > sharing(8) && sharing(1) > 0.3,
      along(east, Math.PI / 2),
      along(diagonal, (3 * Math.PI) / 4),
      near(gentle, angles[10]!),
    ],
    [true, true, true, true, true, true]
  );
}

// A plot's corners on the ground.
const cornersOf = ({ frame, from, to }: Plot): Point[] => [
    frame.at(from[0], from[1]),
    frame.at(to[0], from[1]),
    frame.at(to[0], to[1]),
    frame.at(from[0], to[1]),
  ],
  // How far apart two convex shapes are along the line that best parts them (less than none where they overlap).
  apart = (a: Point[], b: Point[]): number =>
    Math.max(
      ...[a, b].flatMap((shape) =>
        shape.map(([pu, pv], index) => {
          const [qu, qv] = shape[(index + 1) % shape.length]!,
            length = Math.hypot(qu - pu, qv - pv),
            on = (points: Point[]) =>
              points.map(
                ([u, v]) =>
                  ((v - pv) * (qu - pu) - (u - pu) * (qv - pv)) / length
              ),
            p = on(a),
            q = on(b);

          return Math.max(
            Math.min(...q) - Math.max(...p),
            Math.min(...p) - Math.max(...q)
          );
        })
      )
    ),
  layout = (
    x: number,
    {
      kind = 'irrigation',
      contour = false,
      outline = squareAt(x, 7),
    }: {
      kind?: 'irrigation' | 'farmland';
      contour?: boolean;
      outline?: Point[];
    } = {}
  ) => {
    const centre: Point = [x + 0.5, 7.5],
      angle = fieldAngle({ centre, period, heightAt: flat }),
      reach = reachOf({ centre, outline, fielded: () => false });

    return {
      angle,
      outline: reach,
      ...plotsOf({ centre, reach, angle, contour, kind }),
    };
  };

// A square's plots, on 40 squares: a few each; none nearer another than the margin between them; each meeting the
//  square's fields where its rows are laid (half way across it); some ripe, some young, some fallow, but on farmland
//  none fallow; each along the fields' angle or across it, and along it where the land's steep; a ditch
//  along each margin between bands, inside the fields.
{
  const squares = Array.from({ length: 40 }, (_, x) => layout(x)),
    hexes = Array.from({ length: 40 }, (_, x) =>
      layout(x, { outline: hexAt(x + 0.5, 7.5, 0.5) })
    ),
    farmland = Array.from({ length: 40 }, (_, x) =>
      layout(x, { kind: 'farmland' })
    ),
    steep = Array.from({ length: 40 }, (_, x) => layout(x, { contour: true })),
    // Whether the fields overlap the plot somewhere across it: along one of nine lines across it, its own length.
    meets = ({ outline }: { outline: Point[] }, plot: Plot) =>
      Array.from({ length: 9 }, (_, at) => {
        const span = spanInside(
          reachIn(plot.frame, outline),
          plot.from[1] + ((plot.to[1] - plot.from[1]) * (at + 0.5)) / 9,
          0
        );

        return span !== null && span[0] < plot.to[0] && span[1] > plot.from[0];
      }).some((meeting) => meeting),
    stages = squares.flatMap(({ plots }) => plots.map(({ stage }) => stage)),
    // How many quarter turns a plot's frame is from the fields' angle, a half turn round (0 along it, 1 across).
    turnedBy = (angle: number, plot: Plot) =>
      ((Math.round(((plot.frame.angle - angle) * 2) / Math.PI) % 2) + 2) % 2;

  expect(
    'a few plots each, apart by their margins, each meeting its fields; some ripe, some young and fallow, farmland never fallow; along the angle or across it, along it where steep; ditches between bands inside the fields, between plots; each plot whole inside its reach',
    [
      [...squares, ...hexes].every(
        ({ plots }) => plots.length >= 2 && plots.length <= 12
      ),
      [...squares, ...hexes].every(({ plots }) =>
        plots.every((plot, at) =>
          plots
            .slice(at + 1)
            .every(
              (other) =>
                apart(cornersOf(plot), cornersOf(other)) >= FIELD.margin - 1e-9
            )
        )
      ),
      [...squares, ...hexes].every((square) =>
        square.plots.every((plot) => meets(square, plot))
      ),
      stages.includes('ripe') &&
        stages.includes('young') &&
        stages.includes('fallow'),
      farmland.every(({ plots }) =>
        plots.every(({ stage }) => stage !== 'fallow')
      ),
      [
        ...new Set(
          squares.flatMap(({ angle, plots }) =>
            plots.map((plot) => turnedBy(angle, plot))
          )
        ),
      ].sort(),
      steep.every(({ angle, plots }) =>
        plots.every((plot) => turnedBy(angle, plot) === 0)
      ),
      squares.every(({ ditches, outline }) =>
        ditches.every(({ frame, t, span }) => {
          // Inside the fields, both its ends on the ground inside their reach, and between bands, not along their
          //  edge: a margin's width either side of it is inside them too.
          const polygon = reachIn(frame, outline),
            within = ([u, v]: readonly [number, number]) =>
              outline.every(([au, av], index) => {
                const [bu, bv] = outline[(index + 1) % outline.length]!;

                return (bu - au) * (v - av) - (bv - av) * (u - au) >= -1e-9;
              });

          return (
            span[0] < span[1] &&
            within(frame.at(span[0], t)) &&
            within(frame.at(span[1], t)) &&
            spanInside(polygon, t, FIELD.margin * 2) !== null
          );
        })
      ),
      squares.some(({ ditches }) => ditches.length > 0),
      // Each ditch runs only as far as plots on both sides of it reach, not on into the grass past them (#1551).
      [...squares, ...hexes].every(({ plots, ditches }) =>
        ditches.every(({ frame, t, span }) => {
          const boxes = plots.map((plot) => {
              const points = cornersOf(plot).map(([u, v]) => frame.into(u, v)),
                ss = points.map(([ps]) => ps),
                ts = points.map(([, pt]) => pt);

              return [
                Math.min(...ss),
                Math.max(...ss),
                Math.min(...ts),
                Math.max(...ts),
              ] as const;
            }),
            reached = (side: typeof boxes) =>
              side.length > 0 &&
              Math.min(...side.map(([s0]) => s0)) <= span[0] + 1e-9 &&
              Math.max(...side.map(([, s1]) => s1)) >= span[1] - 1e-9;

          return (
            reached(
              boxes.filter(([, , t0]) => t0 > t && t0 < t + FIELD.plot / 2)
            ) &&
            reached(
              boxes.filter(([, , , t1]) => t1 < t && t1 > t - FIELD.plot / 2)
            )
          );
        })
      ),
      // With no fields across any edge, every plot's whole inside the reach: none cut along an edge (#1551).
      [...squares, ...hexes, ...farmland, ...steep].every(
        ({ outline, plots }) =>
          plots.every((plot) =>
            cornersOf(plot).every(([u, v]) =>
              outline.every(([au, av], index) => {
                const [bu, bv] = outline[(index + 1) % outline.length]!,
                  side = (bu - au) * (v - av) - (bv - av) * (u - au),
                  way = Math.sign(
                    outline.reduce((sum, [x, y], at) => {
                      const [nx, ny] = outline[(at + 1) % outline.length]!;

                      return sum + x * ny - nx * y;
                    }, 0)
                  );

                return side * way >= -1e-9;
              })
            )
          )
      ),
    ],
    [true, true, true, true, true, [0, 1], true, true, true, true, true]
  );
}

// How much of the edge at `u` between two squares a plot's across, where both lay fields along it (not past 0.9 of
//  the way to its ends): as wide as it's seen there, from either side.
const seamOf = (plot: Plot, u: number): number => {
  const corners = cornersOf(plot),
    vs = corners.flatMap(([au, av], index) => {
      const [bu, bv] = corners[(index + 1) % corners.length]!;

      return (au - u) * (bu - u) <= 0 && au !== bu
        ? [av + ((bv - av) * (u - au)) / (bu - au)]
        : [];
    });

  return vs.length === 0
    ? 0
    : Math.max(
        0,
        Math.min(7.95, Math.max(...vs)) - Math.max(7.05, Math.min(...vs))
      );
};

// Neighbours at one angle lay one grid: on pairs of squares side by side at the same angle, each with fields across
//  the edge between them, their ditches are on the same lines across the world, where both have one by a band; and
//  many share plots (not where a cut of the grid falls near the edge, as each lays its own whole), each the same on the
//  ground on both sides (a cell of the grid), at the same stage and turned the same way.
{
  const pairs = Array.from({ length: 39 }, (_, x) => x).filter(
      (x) =>
        fieldAngle({ centre: [x + 0.5, 7.5], period, heightAt: flat }) ===
        fieldAngle({ centre: [x + 1.5, 7.5], period, heightAt: flat })
    ),
    laidAt = (x: number, fielded: (across: Point) => boolean) => {
      const centre: Point = [x + 0.5, 7.5],
        angle = fieldAngle({ centre, period, heightAt: flat }),
        reach = reachOf({ centre, outline: squareAt(x, 7), fielded });

      return plotsOf({
        centre,
        reach,
        angle,
        contour: false,
        kind: 'irrigation',
        outline: squareAt(x, 7),
        // At the same angle, so joined where there are fields across.
        joined: edgesOf(centre, squareAt(x, 7)).map(({ across }) =>
          fielded(across)
        ),
      });
    },
    // A line across the frame, as the world has it: how far across it is from the world's origin.
    worldT = (angle: number, [u, v]: Point) =>
      -u * Math.sin(angle) + v * Math.cos(angle),
    round = (value: number) => Math.round(value * 1e6) / 1e6,
    checked = pairs.map((x) => {
      const west = laidAt(x, ([u]) => near(u, x + 1.5, 1e-6)),
        east = laidAt(x + 1, ([u]) => near(u, x + 0.5, 1e-6)),
        ditchLines = (square: typeof west) =>
          new Set(
            square.ditches.map(({ frame, t }) =>
              round(worldT(frame.angle, frame.at(0, t)))
            )
          ),
        // A plot's corners on the ground, to a millionth.
        // A plot's rows' lines across the world, to a millionth: where its sides along them are.
        placed = (plot: Plot) =>
          [plot.from[1], plot.to[1]]
            .map((t) => {
              const [u, v] = plot.frame.at(0, t);

              return round(
                -u * Math.sin(plot.frame.angle) + v * Math.cos(plot.frame.angle)
              );
            })
            .join(' '),
        both = west.plots.flatMap((plot) => {
          const other = east.plots.find(
            ({ cell }) => cell[0] === plot.cell[0] && cell[1] === plot.cell[1]
          );

          return other === undefined ? [] : [[plot, other] as const];
        });

      return {
        // Where both have a ditch by a band, on the same line: none within half a plot of another's but on it.
        lined: [...ditchLines(west)].every((line) =>
          [...ditchLines(east)].every(
            (other) => other === line || Math.abs(other - line) > FIELD.plot / 2
          )
        ),
        shared: [...ditchLines(west)].some((line) =>
          ditchLines(east).has(line)
        ),
        both: both.length,
        same: both.every(
          ([a, b]) =>
            a.stage === b.stage &&
            near(a.frame.angle, b.frame.angle, 1e-9) &&
            placed(a) === placed(b) &&
            near(seamOf(a, x + 1), seamOf(b, x + 1), 1e-9)
        ),
      };
    });

  expect(
    'neighbours at one angle share their ditches’ lines, and plots across the edge between them: the same on the ground, at one stage, turned one way',
    [
      pairs.length > 3,
      checked.every(({ lined }) => lined),
      checked.filter(({ shared }) => shared).length >= pairs.length / 3,
      checked.filter(({ both }) => both > 0).length >= pairs.length / 3,
      checked.every(({ same }) => same),
    ],
    [true, true, true, true, true]
  );
}

// Neighbours at one angle still line up where only one has fields across another edge, at another angle: every plot
//  cut across the edge between them is laid on both sides, its rows on the same lines across the world, as wide across
//  the edge on both (#1551).
{
  const pairs = Array.from({ length: 79 }, (_, x) => x).filter((x) =>
      sameGrid(
        fieldAngle({ centre: [x + 0.5, 7.5], period, heightAt: flat }),
        fieldAngle({ centre: [x + 1.5, 7.5], period, heightAt: flat })
      )
    ),
    // `x`, with fields at its angle across the edge to `other`, and where `north`, at another across its north edge.
    laidAt = (x: number, other: number, north: boolean) => {
      const centre: Point = [x + 0.5, 7.5],
        outline = squareAt(x, 7),
        angle = fieldAngle({ centre, period, heightAt: flat }),
        towards = ([u, v]: Point) =>
          near(u, other + 0.5, 1e-6) && near(v, 7.5, 1e-6),
        fielded = ([u, v]: Point) =>
          towards([u, v]) || (north && near(u, x + 0.5, 1e-6) && v < 7);

      return {
        x,
        ...plotsOf({
          centre,
          reach: reachOf({ centre, outline, fielded }),
          angle,
          contour: false,
          kind: 'irrigation',
          outline,
          joined: edgesOf(centre, outline).map(({ across }) => towards(across)),
        }),
      };
    },
    // A plot's rows' lines across the world: where its sides along them are, to a millionth.
    rowsOf = (plot: Plot) =>
      [plot.from[1], plot.to[1]]
        .map((t) => {
          const [u, v] = plot.frame.at(0, t),
            angle = plot.frame.angle;

          return Math.round((-u * Math.sin(angle) + v * Math.cos(angle)) * 1e6);
        })
        .join(' '),
    // Its plots crossing the edge between them, at `u`, each laid on the other side too, if shrunk short of it there
    //  to keep inside an edge of its own: some of the edge inside them, where both lay fields along it
    //  (not past 0.9 of the way to its ends, as neither has fields across its south edge).
    crossing = (square: ReturnType<typeof laidAt>, u: number) =>
      square.plots.filter((plot) => {
        const corners = cornersOf(plot);

        return Array.from({ length: 181 }, (_, at) => 7.05 + at / 200).some(
          (v) =>
            corners.every(([au, av], index) => {
              const [bu, bv] = corners[(index + 1) % corners.length]!;

              return (bu - au) * (v - av) - (bv - av) * (u - au) > 1e-9;
            }) ||
            corners.every(([au, av], index) => {
              const [bu, bv] = corners[(index + 1) % corners.length]!;

              return (bu - au) * (v - av) - (bv - av) * (u - au) < -1e-9;
            })
        );
      }),
    checked = pairs.map((x) => {
      const west = laidAt(x, x + 1, true),
        east = laidAt(x + 1, x, false),
        edge = x + 1,
        fromWest = crossing(west, edge),
        fromEast = crossing(east, edge),
        match = (plot: Plot, others: Plot[]) =>
          others.find(
            ({ cell }) => cell[0] === plot.cell[0] && cell[1] === plot.cell[1]
          );

      return {
        crossed: fromWest.length + fromEast.length,
        both:
          fromWest.every((plot) => match(plot, east.plots) !== undefined) &&
          fromEast.every((plot) => match(plot, west.plots) !== undefined),
        lined: [
          ...fromWest.map((plot) => [plot, match(plot, east.plots)] as const),
          ...fromEast.map((plot) => [plot, match(plot, west.plots)] as const),
        ].every(
          ([plot, other]) =>
            other !== undefined &&
            near(plot.frame.angle, other.frame.angle, 1e-9) &&
            rowsOf(plot) === rowsOf(other) &&
            near(seamOf(plot, edge), seamOf(other, edge), 1e-9)
        ),
      };
    });

  expect(
    'neighbours at one angle, one with fields at another across its north edge: every plot cut across their edge laid on both sides, its rows on the same lines, as wide across the edge either side',
    [
      pairs.length > 6 &&
        checked.filter(({ crossed }) => crossed > 0).length > pairs.length / 2,
      checked.every(({ both }) => both),
      checked.every(({ lined }) => lined),
    ],
    [true, true, true]
  );
}

// Neighbours that lay one grid (`sameGrid`) lay it exactly alike, though one's angle is a half turn round from the
//  other's, or a hair either side of a quarter turn, and though one's steep enough for its rows to follow its contours
//  and the other's not: every plot the two share across their edge is on the same lines, turned the same way.
{
  const sharedAlike = (
    x: number,
    [westAngle, eastAngle]: readonly [number, number],
    [westContour, eastContour]: readonly [boolean, boolean]
  ): { shared: number; alike: boolean } => {
    const laid = (
        at: number,
        other: number,
        angle: number,
        contour: boolean
      ) => {
        const centre: Point = [at + 0.5, 7.5],
          outline = squareAt(at, 7),
          towards = ([u, v]: Point) =>
            near(u, other + 0.5, 1e-6) && near(v, 7.5, 1e-6);

        return plotsOf({
          centre,
          reach: reachOf({ centre, outline, fielded: towards }),
          angle,
          contour,
          kind: 'irrigation',
          outline,
          joined: edgesOf(centre, outline).map(({ across }) => towards(across)),
        }).plots;
      },
      west = laid(x, x + 1, westAngle, westContour),
      east = laid(x + 1, x, eastAngle, eastContour),
      rowsOf = (plot: Plot) =>
        [plot.from[1], plot.to[1]]
          .map((t) => {
            const [u, v] = plot.frame.at(0, t),
              angle = plot.frame.angle;

            return Math.round(
              (-u * Math.sin(angle) + v * Math.cos(angle)) * 1e6
            );
          })
          .join(' '),
      pairs = west
        .filter(({ cut }) => cut === true)
        .map(
          (plot) =>
            [
              plot,
              east.find(
                ({ cell }) =>
                  cell[0] === plot.cell[0] && cell[1] === plot.cell[1]
              ),
            ] as const
        );

    return {
      shared: pairs.length,
      alike: pairs.every(
        ([plot, other]) =>
          other !== undefined &&
          near(plot.frame.angle, other.frame.angle, 1e-9) &&
          rowsOf(plot) === rowsOf(other)
      ),
    };
  };

  const angles = [0.3, 1.1, 2.4],
    cases = [
      ...angles.map(
        (angle) =>
          [
            [angle, angle - Math.PI],
            [false, false],
          ] as const
      ),
      [
        [Math.PI / 2 - 1e-7, -Math.PI / 2 + 1e-7],
        [false, false],
      ] as const,
      // And either side of none, or of a half turn, which are one.
      [
        [1e-7, -1e-7],
        [false, false],
      ] as const,
      [
        [1e-7, Math.PI - 1e-7],
        [false, false],
      ] as const,
      ...angles.map(
        (angle) =>
          [
            [angle, angle],
            [true, false],
          ] as const
      ),
    ],
    checked = cases.map(([pair, contours]) =>
      Array.from({ length: 12 }, (_, x) => sharedAlike(x * 3, pair, contours))
    );

  expect(
    'neighbours laying one grid, a half turn round, a hair either side of a quarter turn, or one following its contours, lay the plots they share alike',
    [
      // Each case with some plots shared to check.
      checked.every((squares) => squares.some(({ shared }) => shared > 0)),
      checked.flat().every(({ alike }) => alike),
    ],
    [true, true]
  );
}

// With fields at its angle across its east edge only, at the patches' angles and square with the edge, a square's plots
//  past its reach are only those cut across that edge (and so maybe past the edges either side of it, near its ends):
//  across at least `FIELD.smallest` of the middle 0.9 of it (`seamOf`), with that much inside the fields on either side,
//  beside that middle; every other's shrunk whole inside its reach, none narrower than `FIELD.smallest`. Where none's as
//  wide (a square too small), the biggest is laid (#1551).
{
  const xs = Array.from({ length: 64 }, (_, x) => x),
    laid = xs.flatMap((x) => {
      const centre: Point = [x + 0.5, 7.5],
        outline = squareAt(x, 7),
        east = ([u]: Point) => near(u, x + 1.5, 1e-6),
        reach = reachOf({ centre, outline, fielded: east }),
        joined = edgesOf(centre, outline).map(({ across }) => east(across));

      return [
        fieldAngle({ centre, period, heightAt: flat }),
        0,
        Math.PI / 2,
      ].map((angle) => ({
        x,
        reach,
        ...plotsOf({
          centre,
          reach,
          angle,
          contour: false,
          kind: 'irrigation',
          outline,
          joined,
        }),
      }));
    }),
    // How far a plot's corner furthest past each edge of the reach is past it.
    pastOf = (reach: readonly Point[], plot: Plot) =>
      reach.map(([au, av], index) => {
        const [bu, bv] = reach[(index + 1) % reach.length]!,
          length = Math.hypot(bu - au, bv - av);

        return Math.max(
          ...cornersOf(plot).map(
            ([u, v]) => ((v - av) * (bu - au) - (u - au) * (bv - av)) / -length
          )
        );
      }),
    deep = FIELD.smallest + FIELD.margin / 2,
    checked = laid.map(({ x, reach, plots, ditches }) => {
      const edge = x + 1,
        // Its ditches' ends' `u`.
        ends = ditches.flatMap(({ frame, t, span }) =>
          span.map((s) => frame.at(s, t)[0])
        ),
        // The reach's east edge: the one whose corners are both at its east.
        eastAt = reach.findIndex(
          ([u], index) =>
            u > x + 0.9 && reach[(index + 1) % reach.length]![0] > x + 0.9
        ),
        sorted = plots.map((plot) => {
          const past = pastOf(reach, plot),
            // Its corners' `u`, beside the edge: cut to between 7.05 and 7.95, where both squares' fields reach.
            us = [7.05, 7.95]
              .reduce(
                (corners, at, end) =>
                  corners.flatMap(([u, v], index) => {
                    const [nu, nv] = corners[(index + 1) % corners.length]!,
                      keep = end === 0 ? 1 : -1,
                      here = (v - at) * keep,
                      there = (nv - at) * keep;

                    return [
                      ...(here >= 0 ? [[u, v] as Point] : []),
                      ...(here * there < 0
                        ? [[u + ((nu - u) * (at - v)) / (nv - v), at] as Point]
                        : []),
                    ];
                  }),
                cornersOf(plot)
              )
              .map(([u]) => u);

          return {
            plot,
            outside: past.some((over) => over > 1e-9),
            pastEast: past[eastAt]! > 1e-9,
            cut:
              seamOf(plot, edge) >= FIELD.smallest - 1e-9 &&
              Math.max(...us) - edge >= deep - 1e-9 &&
              edge - Math.min(...us) >= deep - 1e-9,
            size: Math.min(
              plot.to[0] - plot.from[0],
              plot.to[1] - plot.from[1]
            ),
          };
        });

      return {
        // Ditches on to the edge, between plots carried on across it, and none past it.
        ditched: ends.some((u) => near(u, edge, 1e-9)),
        notPast: ends.every((u) => u <= edge + 1e-9),
        cut: sorted.filter(({ outside }) => outside).length,
        right: sorted.every(({ outside, pastEast, cut, size }) =>
          outside ? pastEast && cut : !cut && size >= FIELD.smallest - 1e-9
        ),
      };
    }),
    // A square too small for any plot as wide as `FIELD.smallest`, and one with room for a few.
    tinyOf = (side: number) => {
      const outline: Point[] = [
          [3, 7],
          [3 + side, 7],
          [3 + side, 7 + side],
          [3, 7 + side],
        ],
        centre: Point = [3 + side / 2, 7 + side / 2];

      return plotsOf({
        centre,
        reach: reachOf({ centre, outline, fielded: () => false }),
        angle: Math.PI / 12,
        contour: false,
        kind: 'irrigation',
        outline,
      }).plots;
    },
    tiny = tinyOf(0.12);

  expect(
    'with fields at its angle across its east edge, plots past the reach are those cut across the middle of that edge, with room either side; every other is whole inside it, none too narrow; where none’s wide enough, the biggest; ditches on to the edge between those cut, none past it',
    [
      checked.filter(({ cut }) => cut > 0).length > laid.length / 4,
      checked.every(({ right }) => right),
      tiny.length,
      Math.min(
        ...tiny.map((plot) =>
          Math.min(plot.to[0] - plot.from[0], plot.to[1] - plot.from[1])
        )
      ) < FIELD.smallest,
      tinyOf(1).length > 1,
      checked.some(({ ditched }) => ditched),
      checked.every(({ notPast }) => notPast),
    ],
    [true, true, 1, true, true, true, true]
  );
}

// Two squares, or hexes side by side or a row apart, at one angle, with fields at it across the edge between them, and
//  at others or none across their other edges, at random: every plot laid across that edge by one is laid across it
//  by the other, at all 12 angles, whichever way round their outlines go (#1551).
{
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    edgeSides = (plot: Plot, [au, av]: Point, [bu, bv]: Point) => {
      const length = Math.hypot(bu - au, bv - av),
        across = cornersOf(plot).map(
          ([u, v]) => ((bu - au) * (v - av) - (bv - av) * (u - au)) / length
        );

      return (
        Math.max(...across) > FIELD.margin / 2 + 1e-9 &&
        Math.min(...across) < -FIELD.margin / 2 - 1e-9
      );
    },
    counts = (
      [
        ['square', [1, 0]],
        ['hex', [Math.sqrt(3) / 2, 0]],
        ['hex', [Math.sqrt(3) / 4, -0.75]],
      ] as const
    ).map(([kind, [du, dv]]) => {
      let across = 0,
        unmatched = 0;

      for (let n = 0; n < 300; n++) {
        const flip = random() < 0.5,
          a: Point = [20 + random() * 40, 5 + random() * 30],
          b: Point = [a[0] + du, a[1] + dv],
          angle =
            (Math.floor(random() * FIELD.angles) * Math.PI) / FIELD.angles,
          others = new Map<string, boolean>(),
          otherFielded = ([u, v]: Point) => {
            const key = `${Math.round(u * 1e3)},${Math.round(v * 1e3)}`;

            if (!others.has(key)) {
              others.set(key, random() < 0.5);
            }

            return others.get(key)!;
          },
          lay = (centre: Point, other: Point) => {
            const corners =
                kind === 'square'
                  ? squareAt(centre[0] - 0.5, centre[1] - 0.5)
                  : hexAt(centre[0], centre[1], 0.5),
              outline = flip ? [...corners].reverse() : corners,
              toOther = ([u, v]: Point) =>
                near(u, other[0], 1e-6) && near(v, other[1], 1e-6),
              edge = edgesOf(centre, outline).findIndex(({ across }) =>
                toOther(across)
              );

            return {
              edge: [
                outline[edge]!,
                outline[(edge + 1) % outline.length]!,
              ] as const,
              plots: plotsOf({
                centre,
                reach: reachOf({
                  centre,
                  outline,
                  fielded: (beside) => toOther(beside) || otherFielded(beside),
                }),
                angle,
                contour: false,
                kind: 'irrigation',
                outline,
                joined: edgesOf(centre, outline).map(({ across }) =>
                  toOther(across)
                ),
              }).plots,
            };
          },
          sides = [lay(a, b), lay(b, a)];

        sides.forEach(({ edge, plots }, side) =>
          plots
            .filter((plot) => edgeSides(plot, ...edge))
            .forEach((plot) => {
              across++;
              unmatched += sides[1 - side]!.plots.some(
                ({ cell }) =>
                  cell[0] === plot.cell[0] && cell[1] === plot.cell[1]
              )
                ? 0
                : 1;
            })
        );
      }

      return [across > 100, unmatched];
    });

  expect(
    'squares and hexes at one angle, with fields at it across their edge and at random across others: every plot laid across that edge by one, by the other too',
    counts,
    [
      [true, 0],
      [true, 0],
      [true, 0],
    ]
  );
}

// A square's neighbours with fields, for its own fields: irrigated or farmland, but not a city's square or a Wonder's;
//  none listed for a square with no fields, nor a Wonder's square, as its neighbours list it as none of theirs.
{
  const tile = (improvements: string[], city: unknown = null) => ({
      improvements: improvements.map((_) => ({ _ })),
      terrain: { _: 'Grassland', features: [] },
      goodyHut: null,
      city,
    }),
    around = [
      { offset: [0, -1], tile: tile(['Irrigation']) },
      { offset: [1, 0], tile: tile(['Irrigation', 'Farmland']) },
      { offset: [0, 1], tile: tile(['Irrigation'], { name: 'A' }) },
      { offset: [-1, 0], tile: tile(['Irrigation']), wonder: true },
      { offset: [1, 1], tile: tile(['Road']) },
      { offset: [-1, -1], tile: tile(['Farmland']) },
    ];

  expect(
    'a square with fields lists its neighbours with fields, not a city or a Wonder’s square; one without, or a Wonder’s, lists none',
    [
      overlayFor(tile(['Irrigation']) as never, around as never)?.fields,
      overlayFor(tile(['Road']) as never, around as never)?.fields,
      overlayFor(
        tile(['Irrigation']) as never,
        around as never,
        {
          name: 'Pyramids',
          kind: 'land',
        } as never
      )?.fields,
    ],
    [
      [
        [0, -1],
        [1, 0],
        [-1, -1],
      ],
      undefined,
      undefined,
    ]
  );

  const plains = (offset: [number, number]) => ({
    offset,
    tile: { ...tile(['Irrigation']), terrain: { _: 'Plains', features: [] } },
  });

  expect(
    'of those, a square lists those whose fields are like its own: as irrigated, or farmland, on the same terrain',
    [
      overlayFor(
        tile(['Irrigation']) as never,
        [...around, plains([1, -1])] as never
      )?.alike,
      overlayFor(tile(['Irrigation', 'Farmland']) as never, around as never)
        ?.alike,
    ],
    [
      [[0, -1]],
      [
        [1, 0],
        [-1, -1],
      ],
    ]
  );

  const sea = (offset: [number, number]) => ({
      offset,
      tile: { ...tile([]), terrain: { _: 'Ocean', features: [] } },
    }),
    coast = [...around, sea([0, 1]), sea([1, -1])];

  expect(
    'a square with fields lists its neighbours that are sea, to feed them from; one without lists none',
    [
      overlayFor(tile(['Irrigation']) as never, coast as never)?.watered,
      overlayFor(tile(['Irrigation']) as never, around as never)?.watered,
      overlayFor(tile(['Road']) as never, coast as never)?.watered,
    ],
    [
      [
        [0, 1],
        [1, -1],
      ],
      [],
      undefined,
    ]
  );
}

// The plot made ripe so a square shows its crop standing: the one where most of its plants would stand, where none
//  stands on a ripe one (one ripe where none would doesn't count); none where some stand on a ripe one already, or
//  where none would stand anywhere.
expect(
  'where no plant stands on a ripe plot, the one where most would is made ripe; none where some do, or none would',
  [
    ripened(['young', 'fallow', 'young'], [0, 2, 5]),
    ripened(['ripe', 'young', 'fallow'], [0, 3, 2]),
    ripened(['young', 'ripe', 'fallow'], [4, 1, 0]),
    ripened(['young', 'fallow'], [0, 0]),
  ],
  [2, 1, -1, -1]
);

// A square of grassland `x` along, with `improvements`, its land as high as `heightAt` says, with fields across the
//  edges to its neighbours `fields` (by offset), and beside water at `watered` (by offset), laid.
const farmOn = (
  x: number,
  improvements: string[],
  heightAt: (u: number, v: number) => number = flat,
  fields: (readonly [number, number])[] = [],
  extra: Partial<OverlayPlace> = {},
  watered: (readonly [number, number])[] = [],
  // Those with fields like its own, by default all of them.
  alike: (readonly [number, number])[] = fields
): { laid: Soup; farm: ReturnType<typeof layOverlay>['farm'] } => {
  const laid = soup(),
    place: OverlayPlace = {
      centre: [x + 0.5, 7.5],
      toward: ([dx, dy]) => [x + 0.5 + dx, 7.5 + dy],
      radius: 0.5,
      inner: 0.5,
      heightAt,
      seed: x * 7919 + 7,
      latitude: 0.5,
      outline: squareAt(x, 7),
      owns: (u, v) => Math.floor(u) === x && Math.floor(v) === 7,
      around: [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ],
      period,
      ...extra,
    };

  const { farm } = layOverlay(
    {
      ...overlayFor(
        {
          improvements: improvements.map((_) => ({ _ })),
          terrain: { _: 'Grassland', features: [] },
          goodyHut: null,
          city: null,
        } as never,
        []
      )!,
      fields,
      watered,
      alike,
    },
    place,
    laid
  );

  return { laid, farm };
};

// The same, laid, without its farm's buildings.
const layOn = (...args: Parameters<typeof farmOn>): Soup =>
  farmOn(...args).laid;

// Laid with fields like its own at its angle across its east edge, a square's plots carried on across it run on to the
//  edge, cut along it there (a side of a triangle along it, not a corner stepped back from it), on most squares, its
//  plants too; and none past it, as the neighbour's half runs on from there (#1551). Not where the neighbour's fields aren't like its
//  own (farmland, or another terrain), or are sown with another crop, nor across the world's seam, where the neighbour
//  lays its grid from its own copy (`home`): there, to within half a margin of it, and not cut along it. With none
//  across it, none past 0.9 of the way there, nor past it to the west.
{
  const hex = (css: string) => new Color(css).getHexString(),
    rowColours = new Set(
      (Object.keys(CROPS) as CropKind[]).flatMap((crop) => [
        hex(CROPS[crop].ground),
        hex(youngOf(crop)),
      ])
    ).add(hex(FALLOW)),
    // How far east and west a square's rows reach, from its middle.
    reaching = (
      x: number,
      fields: (readonly [number, number])[],
      extra: Partial<OverlayPlace> = {},
      alike = fields
    ) => {
      const laid = layOn(
          x,
          ['Irrigation'],
          flat,
          fields,
          // Given models' names, so its plants are listed where they stand.
          { plantModel: (kind: string) => `model-${kind}`, ...extra },
          [],
          alike
        ),
        // Triangles of its rows with a side along a line `u`: its rows' ends cut along it, not stepped back from it.
        alongAt = (u: number) => {
          let along = 0;

          for (let point = 0; point < laid.positions.length / 3; point += 3) {
            const on = [0, 1, 2].filter((corner) =>
              near(laid.positions[(point + corner) * 3]!, u, 1e-6)
            ).length;

            along += on >= 2 ? 1 : 0;
          }

          return along;
        };
      let east = -Infinity,
        west = Infinity;

      for (let point = 0; point < laid.positions.length / 3; point++) {
        if (
          rowColours.has(
            new Color(
              laid.colours[point * 3]!,
              laid.colours[point * 3 + 1]!,
              laid.colours[point * 3 + 2]!
            ).getHexString()
          )
        ) {
          east = Math.max(east, laid.positions[point * 3]! - (x + 0.5));
          west = Math.min(west, laid.positions[point * 3]! - (x + 0.5));
        }
      }

      // How far east its plants stand.
      const planted = Math.max(
        ...[...laid.plants.values()].flatMap((numbers) =>
          Array.from(
            { length: numbers.length / PLANT_NUMBERS },
            (_, n) => numbers[n * PLANT_NUMBERS]! - (x + 0.5)
          )
        )
      );

      // Along the edge, and half a margin short of it.
      return [
        east,
        west,
        alongAt(x + 1),
        alongAt(x + 1 - FIELD.margin / 2),
        planted,
      ];
    },
    angleAt = (x: number) =>
      fieldAngle({ centre: [x + 0.5, 7.5], period, heightAt: flat }),
    xs = Array.from({ length: 60 }, (_, x) => x),
    // Its neighbour's fields at the same angle, so they lay one grid; and at another, not square with the edge.
    joining = xs.filter((x) => sameGrid(angleAt(x), angleAt(x + 1))),
    turned = xs.filter(
      (x) =>
        !sameGrid(angleAt(x), angleAt(x + 1)) &&
        Math.abs(Math.sin(2 * angleAt(x))) > 0.1
    ),
    met = joining.map((x) => reaching(x, [[1, 0]])),
    unmet = turned.map((x) => reaching(x, [[1, 0]])),
    alone = xs.slice(0, 20).map((x) => reaching(x, [])),
    // Its neighbour across the world's seam, laying its fields from its own copy of the world, a period away.
    seamed = joining.map((x) =>
      reaching(x, [[1, 0]], {
        home: ([dx, dy]) => [x + 0.5 + dx - period.u, 7.5 + dy],
      })
    ),
    // Its neighbour's fields not like its own; and like its own, but sown with another crop.
    unlike = joining.map((x) => reaching(x, [[1, 0]], {}, [])),
    cropOf = (x: number) =>
      cropAt('Grassland', x + 0.5, 7.5, period, () => 0.5),
    otherCrop = Array.from({ length: 200 }, (_, x) => x)
      .filter(
        (x) =>
          sameGrid(angleAt(x), angleAt(x + 1)) && cropOf(x) !== cropOf(x + 1)
      )
      .slice(0, 6)
      .map((x) => reaching(x, [[1, 0]])),
    short = ([east, , atEdge, atInset, planted]: number[]) =>
      east! <= 0.5 - FIELD.margin / 2 + 1e-9 &&
      atEdge === 0 &&
      atInset === 0 &&
      planted! < 0.5 - FIELD.margin / 2;

  expect(
    'with fields like its own at its angle across its east edge, a square’s plots carried on across it run on to it, cut along it, and no further; not like its own, at another angle, or across the world’s seam, to within half a margin of it, not cut along it; without, 0.9 of the way',
    [
      joining.length >= 6 && turned.length >= 10,
      met.every(([east]) => east! <= 0.5 + 1e-9),
      met.filter(([east, , atEdge]) => near(east!, 0.5, 1e-6) && atEdge! > 0)
        .length >
        met.length / 2,
      met.every(([, west]) => west! >= -0.45 - 1e-9),
      // Its plants too, on into the neighbour's half, never past the edge: on these squares, some further than 0.42,
      //  where none stood past 0.417 when they kept within the reach (a cut plot's rows are never turned, so fewer run
      //  east to west than once did, and its plants stop a little shorter).
      met.every(([, , , , planted]) => planted! < 0.5) &&
        met.filter(([, , , , planted]) => planted! > 0.42).length >= 3,
      unmet.every(short),
      alone.every(
        ([east, west]) => east! <= 0.45 + 1e-9 && west! >= -0.45 - 1e-9
      ),
      seamed.every(short),
      unlike.every(short),
      otherCrop.length > 0 && otherCrop.every(short),
    ],
    [true, true, true, true, true, true, true, true, true, true]
  );
}

// Laid on 30 squares of grassland, and on 40 on slopes rising every way, steep enough that their rows follow the
//  contours: every square shows its crop ripe; some a plot young, some fallow; farmland none fallow.
{
  const laidOn = (
      x: number,
      improvements: string[],
      heightAt: (u: number, v: number) => number = flat
    ) => {
      const laid = layOn(x, improvements, heightAt),
        colours = new Set<string>();

      for (let at = 0; at < laid.colours.length; at += 3) {
        colours.add(
          new Color(
            laid.colours[at]!,
            laid.colours[at + 1]!,
            laid.colours[at + 2]!
          ).getHexString()
        );
      }

      return colours;
    },
    hex = (css: string) => new Color(css).getHexString(),
    crops = Object.keys(CROPS) as CropKind[],
    irrigated = Array.from({ length: 30 }, (_, x) => laidOn(x, ['Irrigation'])),
    // Rising a way of its own, its rows along its contours at `angle`, out of the sea.
    slopedAt = (x: number, angle: number) => {
      const way = angle - Math.PI / 2;

      return laidOn(
        x,
        ['Irrigation'],
        (u, v) =>
          1 +
          FIELD.slopeTo *
            1.5 *
            ((u - x - 0.5) * Math.cos(way) + (v - 7.5) * Math.sin(way))
      );
    },
    sloped = Array.from({ length: 40 }, (_, x) =>
      slopedAt(x, (x * Math.PI) / 40)
    ),
    farmed = Array.from({ length: 30 }, (_, x) =>
      laidOn(x, ['Irrigation', 'Farmland'])
    );

  expect(
    'laid, every square shows its crop ripe, on slopes too; some a plot young, some fallow; farmland none fallow',
    [
      [...irrigated, ...sloped].every((colours) =>
        crops.some((crop) => colours.has(hex(CROPS[crop].ground)))
      ),
      irrigated.some((colours) =>
        crops.some((crop) => colours.has(hex(youngOf(crop))))
      ),
      irrigated.some((colours) => colours.has(hex(FALLOW))),
      farmed.every((colours) => !colours.has(hex(FALLOW))),
    ],
    [true, true, true, true]
  );
}

// Laid on 30 squares, on one (59) where the only ripe plots but graze the fields' reach, their rows too short to sow,
//  and on five orchards where a ripe plot's rows are too short for a tree, or where the trees have no room: a crop's
//  plants, bigger than a shoot, stand on ripe rows on every square, not only young ones (given models' names, so
//  they're listed where they stand, at the built-in set's room).
{
  const ripe = new Set(
      (Object.keys(CROPS) as CropKind[]).map((crop) =>
        new Color(CROPS[crop].ground).getHexString()
      )
    ),
    // Whether (`u`, `v`) is inside the triangle `at` (its first point's index) of what's laid, on the ground.
    inside = (laid: Soup, at: number, u: number, v: number) => {
      const [ax, az, bx, bz, cx, cz] = [0, 1, 2].flatMap((corner) => [
          laid.positions[(at + corner) * 3]!,
          laid.positions[(at + corner) * 3 + 2]!,
        ]),
        sides = [
          (bx! - ax!) * (v - az!) - (bz! - az!) * (u - ax!),
          (cx! - bx!) * (v - bz!) - (cz! - bz!) * (u - bx!),
          (ax! - cx!) * (v - cz!) - (az! - cz!) * (u - cx!),
        ];

      return (
        sides.every((side) => side >= 0) || sides.every((side) => side <= 0)
      );
    },
    ripeStanding = (x: number) => {
      const laid = layOn(x, ['Irrigation'], flat, [], {
          plantModel: (kind: string) => `model-${kind}`,
        }),
        triangles = Array.from(
          { length: laid.positions.length / 9 },
          (_, n) => n * 3
        ).filter((at) =>
          ripe.has(
            new Color(
              laid.colours[at * 3]!,
              laid.colours[at * 3 + 1]!,
              laid.colours[at * 3 + 2]!
            ).getHexString()
          )
        );

      return [...laid.plants.values()].some((numbers) =>
        Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) => [
          numbers[n * PLANT_NUMBERS]!,
          numbers[n * PLANT_NUMBERS + 2]!,
          numbers[n * PLANT_NUMBERS + 3]!,
        ]).some(
          ([u, v, tall]) =>
            tall! > SHOOTS && triangles.some((at) => inside(laid, at, u!, v!))
        )
      );
    };

  expect(
    'laid, a crop’s plants stand on ripe rows on every square, where the only ripe plots graze its reach, or a ripe plot has no room for one, too',
    [
      ...Array.from({ length: 30 }, (_, x) => x),
      59,
      165,
      280,
      363,
      491,
      1363,
    ].filter((x) => !ripeStanding(x)),
    []
  );
}

// A young plot's plants are smaller than a ripe one's: on 30 squares, given models' names (so they're listed where
//  they stand), how tall those standing on young rows are on average, for each as tall on ripe rows.
{
  const colourOf = (laid: Soup, at: number) =>
      new Color(
        laid.colours[at * 3]!,
        laid.colours[at * 3 + 1]!,
        laid.colours[at * 3 + 2]!
      ).getHexString(),
    ripe = new Set(
      (Object.keys(CROPS) as CropKind[]).map((crop) =>
        new Color(CROPS[crop].ground).getHexString()
      )
    ),
    young = new Set(
      (Object.keys(CROPS) as CropKind[]).map((crop) =>
        new Color(youngOf(crop)).getHexString()
      )
    ),
    // Whether (`u`, `v`) is inside the triangle whose first point is `at`, on the ground.
    on = (laid: Soup, at: number, u: number, v: number) => {
      const [ax, az, bx, bz, cx, cz] = [0, 1, 2].flatMap((corner) => [
          laid.positions[(at + corner) * 3]!,
          laid.positions[(at + corner) * 3 + 2]!,
        ]),
        sides = [
          (bx! - ax!) * (v - az!) - (bz! - az!) * (u - ax!),
          (cx! - bx!) * (v - bz!) - (cz! - bz!) * (u - bx!),
          (ax! - cx!) * (v - cz!) - (az! - cz!) * (u - cx!),
        ];

      return (
        sides.every((side) => side >= 0) || sides.every((side) => side <= 0)
      );
    },
    talls = { ripe: [] as number[], young: [] as number[] };

  Array.from({ length: 30 }, (_, x) => x).forEach((x) => {
    const laid = layOn(x, ['Irrigation'], flat, [], {
        plantModel: (kind: string) => `model-${kind}`,
      }),
      triangles = Array.from(
        { length: laid.positions.length / 9 },
        (_, n) => n * 3
      ),
      ripeRows = triangles.filter((at) => ripe.has(colourOf(laid, at))),
      youngRows = triangles.filter((at) => young.has(colourOf(laid, at)));

    [...laid.plants.values()].forEach((numbers) =>
      Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) => [
        numbers[n * PLANT_NUMBERS]!,
        numbers[n * PLANT_NUMBERS + 2]!,
        numbers[n * PLANT_NUMBERS + 3]!,
      ]).forEach(([u, v, tall]) => {
        if (youngRows.some((at) => on(laid, at, u!, v!))) {
          talls.young.push(tall!);
        } else if (ripeRows.some((at) => on(laid, at, u!, v!))) {
          talls.ripe.push(tall!);
        }
      })
    );
  });

  const mean = (each: number[]) =>
      each.reduce((sum, tall) => sum + tall, 0) / each.length,
    share = mean(talls.young) / mean(talls.ripe);

  expect(
    'a young plot’s plants are smaller than a ripe one’s, by about 0.6',
    [
      talls.young.length > 20,
      talls.ripe.length > 20,
      share > 0.45 && share < 0.75,
    ],
    [true, true, true]
  );
}

// On a shore, the rows stop where the land along their middles goes under the sea's level: on 30 squares of land
//  sloping down into the sea (0.3 a square), four ways round, its waterline through the square, no point of a row is
//  further under than half a row's width down that slope, and some reach to within that of it. Where the land along a
//  row is out of the water (`ashore`): all of it, none, from where it comes up, to where it goes down, and either side
//  of a dip.
{
  const fieldColours = new Set(
      FIELD_COLOURS.map((css) => new Color(css).getHexString())
    ),
    // The rows' points, how high the land is under each.
    rowGrounds = Array.from({ length: 30 }, (_, x) => x).flatMap((x) =>
      [0, 1, 2, 3].flatMap((way) => {
        const [du, dv] = [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ][way]!,
          heightAt = (u: number, v: number) =>
            0.03 + 0.3 * ((u - x - 0.5) * du! + (v - 7.5) * dv!),
          laid = layOn(x, ['Irrigation'], heightAt);

        return Array.from(
          { length: laid.positions.length / 3 },
          (_, at) => at
        ).flatMap((at) =>
          fieldColours.has(
            new Color(
              laid.colours[at * 3]!,
              laid.colours[at * 3 + 1]!,
              laid.colours[at * 3 + 2]!
            ).getHexString()
          )
            ? [heightAt(laid.positions[at * 3]!, laid.positions[at * 3 + 2]!)]
            : []
        );
      })
    ),
    // Half the widest row's width (on irrigated land, 0.8 of a quarter of 0.9 of the square), down the slope.
    under = 0.3 * ((0.8 * 0.9) / 4),
    near = (got: [number, number][], want: [number, number][]) =>
      got.length === want.length &&
      got.every(
        ([a, b], at) =>
          Math.abs(a - want[at]![0]) < 1e-3 && Math.abs(b - want[at]![1]) < 1e-3
      );

  expect(
    'on a shore, rows stop where the land along their middles goes under the sea’s level; where a row is ashore',
    [
      Math.min(...rowGrounds) >= -under - 1e-6,
      rowGrounds.some((ground) => ground < 0),
      ashore(0, 1, () => 0.1),
      ashore(0, 1, () => -0.1),
      near(
        ashore(0, 1, (s) => s - 0.25),
        [[0.25, 1]]
      ),
      near(
        ashore(0, 1, (s) => 0.5 - s),
        [[0, 0.5]]
      ),
      near(
        ashore(0, 1, (s) => Math.abs(s - 0.5) - 0.2),
        [
          [0, 0.3],
          [0.7, 1],
        ]
      ),
    ],
    [true, true, [[0, 1]], [], true, true, true]
  );
}

// Textured along their rows: each field's row's points carry which way its rows run (`OverlayMesh#grain`), and
//  nothing else's do, its ditches' and its farm's not; a plot's rows run along the fields' angle, or across it, and
//  on a slope along its contours.
{
  const hex = (css: string) => new Color(css).getHexString(),
    rowColours = new Set(
      (Object.keys(CROPS) as CropKind[]).flatMap((crop) => [
        hex(CROPS[crop].ground),
        hex(youngOf(crop)),
      ])
    ).add(hex(FALLOW)),
    // Rising eastward and a little southward, so its contours run north-north-east.
    rising = (u: number, v: number) => FIELD.slopeTo * 1.5 * (u + 0.3 * v),
    squares = [
      ...Array.from({ length: 12 }, (_, x) => ({
        x,
        laid: layOn(x, ['Irrigation']),
        heightAt: flat,
      })),
      ...Array.from({ length: 12 }, (_, x) => ({
        x: x + 20,
        laid: layOn(x + 20, ['Irrigation'], rising),
        heightAt: rising,
      })),
    ],
    checked = squares.map(({ x, laid, heightAt }) => {
      const grain = grainOf(laid),
        points = laid.positions.length / 3,
        angle = fieldAngle({
          centre: [x + 0.5, 7.5],
          period,
          heightAt,
        }),
        wrong: string[] = [];
      let grained = 0,
        rows = 0;

      for (let point = 0; point < points; point++) {
        const east = grain[point * 2]!,
          south = grain[point * 2 + 1]!,
          isRow = rowColours.has(
            new Color(
              laid.colours[point * 3]!,
              laid.colours[point * 3 + 1]!,
              laid.colours[point * 3 + 2]!
            ).getHexString()
          ),
          // Along the fields' angle or square to it: either way round, as rows look the same turned a half turn.
          along = Math.abs(east * Math.cos(angle) + south * Math.sin(angle)),
          across = Math.abs(-east * Math.sin(angle) + south * Math.cos(angle));

        rows += isRow ? 1 : 0;

        if (east === 0 && south === 0) {
          if (isRow) {
            wrong.push(`row ${point} plain`);
          }

          continue;
        }

        grained++;

        if (!isRow) {
          wrong.push(`${point} not a row's, grained`);
        }

        if (Math.abs(Math.hypot(east, south) - 1) > 1e-6) {
          wrong.push(`${point} not a unit way`);
        }

        if (Math.min(Math.abs(along - 1), Math.abs(across - 1)) > 1e-6) {
          wrong.push(`${point} neither along nor across`);
        }
      }

      return {
        wrong,
        lengths: grain.length === points * 2,
        rows: grained === rows && rows > 0,
        // Its rows' ways, on a slope: along its contours, square to the way it rises (the gradient's (1, 0.3)).
        contour: [...Array(points).keys()].every(
          (point) =>
            (grain[point * 2] === 0 && grain[point * 2 + 1] === 0) ||
            Math.abs(grain[point * 2]! + 0.3 * grain[point * 2 + 1]!) <
              0.02 * Math.hypot(1, 0.3)
        ),
      };
    });

  expect(
    'a field’s rows’ points carry the way they run, a unit along the fields’ angle or across it, and nothing else’s do; on a slope, along the contours',
    [
      checked.flatMap(({ wrong }) => wrong).slice(0, 3),
      checked.every(({ lengths, rows }) => lengths && rows),
      checked.slice(12).every(({ contour }) => contour),
      // Some square has a plot turned across its fields' angle, on flat land.
      squares.slice(0, 12).some(({ laid }) => {
        const grain = grainOf(laid),
          ways = new Set<string>();

        for (let at = 0; at < grain.length; at += 2) {
          if (grain[at] !== 0 || grain[at + 1] !== 0) {
            ways.add(
              `${Math.abs(grain[at]!).toFixed(3)},${Math.abs(
                grain[at + 1]!
              ).toFixed(3)}`
            );
          }
        }

        return ways.size > 1;
      }),
    ],
    [[], true, true, true]
  );
}

// A plot's texture runs on across the edge between two chunks: at a point on the ground, at each of the fields'
//  angles, where it is in the texture (along its rows and across them, in a tile) is the same from either chunk's
//  corner, east of it or south of it; and nothing's shifted that isn't a field's rows.
{
  const corners: [number, number][] = [
      [0, 0],
      [16, 0],
      [0, 16],
      [48, 32],
    ],
    within = (distance: number) =>
      distance - Math.floor(distance / FIELD_TILE) * FIELD_TILE,
    // Where (`x`, `y`) on the ground is in the texture, from the chunk at `corner`, its rows running `angle`: as the
    //  overlay's shader has it, from its chunk's own co-ordinates and the corner's shift.
    textureAt = (
      angle: number,
      [u, v]: [number, number],
      x: number,
      y: number
    ) => {
      const grain = new Float32Array([Math.cos(angle), Math.sin(angle)]),
        [along, across] = grainShiftOf(grain, u, v),
        [east, south] = grain,
        du = x - u,
        dv = y - v;

      return [
        within(du * east! + dv * south! + along!),
        within(dv * east! - du * south! + across!),
      ];
    },
    // Apart by less than a hair, or by a whole tile, either way round.
    same = (a: number, b: number) =>
      Math.min(Math.abs(a - b), FIELD_TILE - Math.abs(a - b)) < 1e-4,
    astray = Array.from({ length: FIELD.angles }, (_, n) => {
      const angle = (n * Math.PI) / FIELD.angles;

      return [
        [15.7, 3.2],
        [16.4, 9.9],
        [5.5, 16.05],
        [47.9, 31.3],
      ].filter(([x, y]) => {
        const [first, ...others] = corners.map((corner) =>
          textureAt(angle, corner, x!, y!)
        );

        return !others.every(
          (other) => same(other[0]!, first![0]!) && same(other[1]!, first![1]!)
        );
      }).length;
    });

  expect(
    'a plot’s texture runs on across the edge between two chunks, at every angle; nothing else is shifted',
    [
      astray.reduce((sum, count) => sum + count, 0),
      [...grainShiftOf(new Float32Array([0, 0, 0.6, 0.8]), 17, 5)].map(
        (shift) => shift !== 0
      ),
    ],
    [0, [false, false, true, true]]
  );
}

// A square's water (`Soup#water`), each point of it: where it is, how fast and which way it flows, and how deep.
type Wet = { u: number; v: number; flow: Point; speed: number; deep: number };

const wetOf = ({ water }: Soup): Wet[] =>
    Array.from({ length: water.positions.length / 3 }, (_, at) => {
      const flow = [water.flow[at * 2]!, water.flow[at * 2 + 1]!] as const;

      return {
        u: water.positions[at * 3]!,
        v: water.positions[at * 3 + 2]!,
        flow,
        speed: Math.hypot(...flow),
        deep: water.deep[at]!,
      };
    }),
  // A ditch's water, and a feeder's, by how fast it flows.
  ditchesOf = (wet: Wet[]) =>
    wet.filter(({ speed }) => near(speed, DITCH_FLOW, 1e-6)),
  feedersOf = (wet: Wet[]) =>
    wet.filter(({ speed }) => near(speed, FEEDER.flow, 1e-6)),
  xs = Array.from({ length: 12 }, (_, at) => at * 2);

// With no water beside it, a square's ditches are water, flowing as a river's does but slower, deepest down their
//  middles and shallow at their banks, inside the square; with nothing to feed them from, there's no channel.
{
  const wet = xs.map((x) => [x, wetOf(layOn(x, ['Irrigation']))] as const);

  expect(
    'ditches are water, flowing slower than a river, deep down their middles, none at their banks, inside the square; with no water beside it, no channel feeds them',
    [
      wet.filter(([, points]) => points.length > 0).length >= 10,
      wet.every(([, points]) => ditchesOf(points).length === points.length),
      wet.every(([, points]) =>
        points.every(({ deep }) => deep >= 0 && deep <= 1)
      ),
      wet.every(
        ([, points]) =>
          points.length === 0 ||
          (points.some(({ deep }) => deep > 0.9) &&
            points.some(({ deep }) => deep < 0.1))
      ),
      wet.every(([x, points]) =>
        points.every(
          ({ u, v }) =>
            u >= x - 1e-9 && u <= x + 1 + 1e-9 && v >= 7 - 1e-9 && v <= 8 + 1e-9
        )
      ),
    ],
    [true, true, true, true, true]
  );
}

// With a river down its west side, a channel feeds its ditches from the river: from inside the river's water, to a
//  ditch, flowing east, away from the river, faster than the ditches; and the ditches flow away from where it
//  meets them, most of their water.
{
  const fed = xs.map((x) => {
    const course = x + 0.15,
      river = {
        points: [
          [course, 7],
          [course, 7.5],
          [course, 8],
        ] as const,
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.15, 0.15, 0.15],
      },
      wet = wetOf(layOn(x, ['Irrigation'], flat, [], { rivers: [river] })),
      feeder = feedersOf(wet),
      ditches = ditchesOf(wet),
      // Down its middle, where it starts, by the river (furthest west, as it flows east), and where it meets a ditch.
      middle = feeder.filter(({ deep }) => deep > 1 - 1e-6),
      ditchMiddles = ditches.filter(({ deep }) => deep > 1 - 1e-6),
      start = middle.reduce<Wet | null>(
        (best, point) => (best === null || point.u < best.u ? point : best),
        null
      ),
      apart = (a: Wet, b: Wet) => Math.hypot(a.u - b.u, a.v - b.v),
      //  Their water's one where they overlap (#1548), so it's where the ditch's water divides, flowing either way,
      //  by the channel.
      divides = ditchMiddles
        .filter((point) =>
          middle.some((feeding) => apart(point, feeding) <= FEEDER.wide)
        )
        .flatMap((one) =>
          ditchMiddles
            .filter(
              (other) =>
                one.flow[0] * other.flow[0] + one.flow[1] * other.flow[1] < 0
            )
            .map((other) => ({ one, other, apart: apart(one, other) }))
        )
        .reduce<{ one: Wet; other: Wet; apart: number } | null>(
          (best, pair) =>
            best === null || pair.apart < best.apart ? pair : best,
          null
        ),
      meets: Wet | null =
        divides === null
          ? null
          : {
              u: (divides.one.u + divides.other.u) / 2,
              v: (divides.one.v + divides.other.v) / 2,
              flow: [0, 0],
              speed: 0,
              deep: 1,
            },
      // How a ditch's point flows, against the way from `from` to it: 1 straight away from there, -1 straight to it.
      awayFrom = (from: Wet, { u, v, flow }: Wet) =>
        ((u - from.u) * flow[0] + (v - from.v) * flow[1]) /
        (Math.hypot(u - from.u, v - from.v) * Math.hypot(...flow)),
      byMeeting = ditchMiddles.filter(
        (point) =>
          meets !== null &&
          apart(point, meets) > DITCH_WIDE &&
          apart(point, meets) < DITCH_WIDE * 6
      );

    return {
      feeder,
      ditches,
      fromRiver:
        feeder.length > 0 &&
        Math.min(...feeder.map(({ u }) => u)) <= course + RIVER_WIDTH,
      toDitch:
        meets !== null &&
        ditches.some(
          ({ u, v }) => Math.hypot(u - meets.u, v - meets.v) <= FEEDER.wide
        ),
      // As it sets off; it turns along the ditch it joins by its end.
      east: middle
        .filter(({ u }) => start !== null && u < start.u + 0.1)
        .every(({ flow }) => flow[0] > 0),
      // Where it meets a ditch along it, the ditch flows away from there both ways.
      split: byMeeting.some((one) =>
        byMeeting.some(
          (other) =>
            one.flow[0] * other.flow[0] + one.flow[1] * other.flow[1] < 0
        )
      ),
      // Nothing by there flows back to it.
      away:
        meets === null ||
        byMeeting.every((point) => awayFrom(meets, point) > -0.5),
    };
  });

  expect(
    'with a river beside its fields, a channel feeds them from inside its water to a ditch, flowing away from the river, faster than the ditches, which flow away from it',
    [
      fed.filter(
        ({ feeder, ditches }) => feeder.length > 0 && ditches.length > 0
      ).length >= 8,
      fed.every(({ feeder, fromRiver }) => feeder.length === 0 || fromRiver),
      fed.every(
        ({ feeder, toDitch, ditches }) =>
          feeder.length === 0 || ditches.length === 0 || toDitch
      ),
      fed.every(({ east }) => east),
      fed.every(({ away }) => away),
      fed.some(({ split }) => split),
      FEEDER.flow > DITCH_FLOW && FEEDER.wide > DITCH_WIDE,
    ],
    [true, true, true, true, true, true, true]
  );
}

// Where its channel meets a ditch, the water's as deep whichever of the two a point's laid with, so no seam shows (#1548).
{
  const seams = xs.map((x) => {
    const course = x + 0.15,
      wet = wetOf(
        layOn(x, ['Irrigation'], flat, [], {
          rivers: [
            {
              points: [
                [course, 7],
                [course, 7.5],
                [course, 8],
              ],
              widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
              levels: [0.15, 0.15, 0.15],
            },
          ],
        })
      ),
      ditches = ditchesOf(wet).filter(({ deep }) => deep > 1 - 1e-6),
      // The channel's bank, where it's over a ditch's middle.
      over = wet.filter(({ u, v }) =>
        ditches.some((ditch) => Math.hypot(ditch.u - u, ditch.v - v) < 1e-3)
      );

    return over.every(({ deep }) => deep > 0.8);
  });

  expect(
    'where a channel meets a ditch, its banks are as deep as the ditch they’re over, with no seam between them',
    seams.every((none) => none),
    true
  );
}

// Beside the sea to the east, its shore 0.85 across the square, a channel feeds its ditches from where it comes
//  ashore, from just under the sea's edge, so there's no gap between them, none of it further out; with the sea there but not said to be, none.
{
  const coast = xs.map((x) => {
    const shore = x + 0.85,
      heightAt = (u: number) => Math.min(0.2, (shore - u) * 0.5),
      feeder = feedersOf(
        wetOf(layOn(x, ['Irrigation'], heightAt, [], {}, [[1, 0]]))
      ),
      unsaid = feedersOf(wetOf(layOn(x, ['Irrigation'], heightAt)));

    return {
      feeder,
      // On out until the land's as far under the sea's level as it's drawn, a rise of one for every two across here.
      ashore: feeder.every(
        ({ u }) => u <= shore + FEEDER.under * 2 + FEEDER.wide
      ),
      under: feeder.some(({ u }) => u > shore + FEEDER.under),
      reaches:
        feeder.length > 0 && Math.max(...feeder.map(({ u }) => u)) >= shore,
      unsaid: unsaid.length,
    };
  });

  expect(
    'beside the sea, a channel feeds its fields from just under the sea’s edge, none of it further out; none where the sea isn’t said to be beside it',
    [
      coast.filter(({ feeder }) => feeder.length > 0).length >= 8,
      coast.every(({ ashore }) => ashore),
      coast.every(({ feeder, reaches }) => feeder.length === 0 || reaches),
      coast.every(({ feeder, under }) => feeder.length === 0 || under),
      coast.every(({ unsaid }) => unsaid === 0),
    ],
    [true, true, true, true, true]
  );
}

// A river's course that only reaches in from the neighbour to the west feeds nothing; with the sea beside it to the
//  east too, the channel comes from the sea. A pond in the square feeds it from inside its shore that way, wherever
//  its shore's widest.
{
  const shore = Array.from({ length: 12 }, (_, at) =>
      at >= 5 && at <= 7 ? 0.3 : 0.12
    ),
    results = xs.map((x) => {
      const beside = {
          points: [
            [x - 0.05, 7],
            [x - 0.05, 7.5],
            [x - 0.05, 8],
          ] as const,
          widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
          levels: [0.15, 0.15, 0.15],
        },
        coastal = (u: number) => Math.min(0.2, (x + 0.85 - u) * 0.5),
        alone = feedersOf(
          wetOf(layOn(x, ['Irrigation'], flat, [], { rivers: [beside] }))
        ),
        fromSea = feedersOf(
          wetOf(
            layOn(x, ['Irrigation'], coastal, [], { rivers: [beside] }, [
              [1, 0],
            ])
          )
        ),
        middle: Point = [x + 0.2, 7.5],
        pond = {
          points: [middle],
          // As a pond's are, its shore's furthest.
          widths: [0.3],
          levels: [0.15],
          pond: shore,
        },
        fromPond = feedersOf(
          wetOf(layOn(x, ['Irrigation'], flat, [], { rivers: [pond] }))
        ).filter(({ deep }) => deep > 1 - 1e-6),
        // Its start: its middle's point nearest the pond's.
        start = fromPond.reduce<Wet | null>(
          (best, point) =>
            best === null ||
            Math.hypot(point.u - middle[0], point.v - middle[1]) <
              Math.hypot(best.u - middle[0], best.v - middle[1])
              ? point
              : best,
          null
        );

      return {
        alone: alone.length,
        fromSea:
          fromSea.length > 0 &&
          Math.min(...fromSea.map(({ u }) => u)) > x + 0.3,
        fromPond: fromPond.length > 0,
        inside:
          start === null ||
          Math.hypot(start.u - middle[0], start.v - middle[1]) <=
            pondAt(
              shore,
              Math.atan2(start.v - middle[1], start.u - middle[0])
            ) +
              1e-6,
      };
    });

  expect(
    'a river only reaching in from a neighbour feeds nothing, and the sea beside it does instead; a pond feeds it from inside its shore that way',
    [
      results.every(({ alone }) => alone === 0),
      results.filter(({ fromSea }) => fromSea).length >= 8,
      results.filter(({ fromPond }) => fromPond).length >= 8,
      results.every(({ inside }) => inside),
    ],
    [true, true, true, true]
  );
}

// Fed from a river, the channel keeps clear of the farm's buildings, and the crops' rows give way to it: none of a
//  row's points lies in its water.
{
  const hex = (css: string) => new Color(css).getHexString(),
    rowColours = new Set(
      (Object.keys(CROPS) as CropKind[]).flatMap((crop) => [
        hex(CROPS[crop].ground),
        hex(youngOf(crop)),
      ])
    ).add(hex(FALLOW)),
    // Whether (`u`, `v`) is inside the triangle `a`, `b`, `c`, by more than a hair.
    inside = (u: number, v: number, a: Wet, b: Wet, c: Wet) => {
      const side = (p: Wet, q: Wet) =>
          (q.u - p.u) * (v - p.v) - (q.v - p.v) * (u - p.u),
        [ab, bc, ca] = [side(a, b), side(b, c), side(c, a)];

      return (
        (ab > 1e-9 && bc > 1e-9 && ca > 1e-9) ||
        (ab < -1e-9 && bc < -1e-9 && ca < -1e-9)
      );
    },
    results = xs.map((x) => {
      const course = x + 0.15,
        river = {
          points: [
            [course, 7],
            [course, 7.5],
            [course, 8],
          ] as const,
          widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
          levels: [0.15, 0.15, 0.15],
        },
        { laid, farm } = farmOn(x, ['Irrigation'], flat, [], {
          rivers: [river],
        }),
        wet = wetOf(laid),
        feeder = feedersOf(wet),
        triangles = Array.from(
          { length: laid.water.indices.length / 3 },
          (_, at) =>
            [0, 1, 2].map(
              (corner) => wet[laid.water.indices[at * 3 + corner]!]!
            )
        ).filter((corners) =>
          corners.every(({ speed }) => near(speed, FEEDER.flow, 1e-6))
        ),
        // The rows' triangles, each's three corners.
        rows = Array.from(
          { length: laid.positions.length / 9 },
          (_, at) => at * 3
        )
          .filter((at) =>
            rowColours.has(
              new Color(
                laid.colours[at * 3]!,
                laid.colours[at * 3 + 1]!,
                laid.colours[at * 3 + 2]!
              ).getHexString()
            )
          )
          .map((at) =>
            [0, 1, 2].map(
              (corner) =>
                ({
                  u: laid.positions[(at + corner) * 3]!,
                  v: laid.positions[(at + corner) * 3 + 2]!,
                } as Wet)
            )
          );

      return {
        fed: feeder.length > 0,
        farmed: farm.length > 0,
        clear: feeder.every(({ u, v }) =>
          farm.every(
            (corners) =>
              u < Math.min(...corners.map(([cu]) => cu)) - GAP ||
              u > Math.max(...corners.map(([cu]) => cu)) + GAP ||
              v < Math.min(...corners.map(([, cv]) => cv)) - GAP ||
              v > Math.max(...corners.map(([, cv]) => cv)) + GAP
          )
        ),
        // None of its water's points in a row, nor any of a row's in its water.
        giveWay:
          feeder.every(({ u, v }) =>
            rows.every(([a, b, c]) => !inside(u, v, a!, b!, c!))
          ) &&
          rows.every((corners) =>
            corners.every(({ u, v }) =>
              triangles.every(([a, b, c]) => !inside(u, v, a!, b!, c!))
            )
          ),
      };
    });

  expect(
    'fed from a river, the channel keeps clear of the farm’s buildings, and the crops’ rows give way to it',
    [
      results.filter(({ fed, farmed }) => fed && farmed).length >= 6,
      results.every(({ clear }) => clear),
      results.every(({ giveWay }) => giveWay),
    ],
    [true, true, true]
  );
}

// The channel keeps clear of a building in its way, bending the other way or going straight; where none of those is
//  clear, there's none.
{
  const x = 4,
    place: OverlayPlace = {
      centre: [x + 0.5, 7.5],
      toward: ([dx, dy]) => [x + 0.5 + dx, 7.5 + dy],
      radius: 0.5,
      inner: 0.5,
      heightAt: flat,
      seed: 11,
      latitude: 0.5,
      outline: squareAt(x, 7),
      owns: (u, v) => Math.floor(u) === x && Math.floor(v) === 7,
      around: [],
      period,
      rivers: [
        {
          points: [[x + 0.1, 7.5]],
          widths: [RIVER_WIDTH],
          levels: [0.15],
        },
      ],
    },
    // A ditch across its way, to the east.
    pieces = [
      [
        [x + 0.8, 7.2],
        [x + 0.8, 7.8],
      ],
    ] as const,
    box = (u: number, v: number, r: number) =>
      [
        [u - r, v - r],
        [u + r, v - r],
        [u + r, v + r],
        [u - r, v + r],
      ] as Point[],
    free = feederOf({ place }, pieces, [], [], [])!,
    // A building on its way, where it bends furthest.
    middle = free[Math.floor(free.length / 2)]!,
    around = feederOf(
      { place },
      pieces,
      [],
      [],
      [box(middle[0], middle[1], 0.01)]
    ),
    blocked = feederOf({ place }, pieces, [], [], [box(x + 0.45, 7.5, 0.2)]),
    clearOf = (
      way: [number, number][] | null,
      [u, v]: readonly [number, number],
      r: number
    ) =>
      way !== null &&
      way.every(
        ([wu, wv]) =>
          Math.max(Math.abs(wu - u), Math.abs(wv - v)) >
          r + GAP + FEEDER.wide / 2 - 1e-9
      );

  expect(
    'the channel keeps clear of a building in its way, the other way round it; with none clear, there’s none',
    [
      free.length > 2,
      clearOf(free, middle, 0.01),
      clearOf(around, middle, 0.01),
      blocked,
    ],
    [true, false, true, null]
  );
}

// With the sea only diagonally beside it, past its south-east corner, the channel comes ashore on the square itself,
//  never across a neighbour's land beside that corner.
{
  const results = xs.map((x) => {
    const heightAt = (u: number, v: number) =>
        Math.min(0.2, (x + 7.9 - u - v + 1) * 0.5),
      feeder = feedersOf(
        wetOf(layOn(x, ['Irrigation'], heightAt, [], {}, [[1, 1]]))
      ),
      w = FEEDER.wide;

    return {
      fed: feeder.length > 0,
      own: feeder.every(
        ({ u, v }) => u >= x - w && u <= x + 1 + w && v >= 7 - w && v <= 8 + w
      ),
    };
  });

  expect(
    'with the sea only diagonally beside it, the channel comes ashore on the square itself',
    [
      results.filter(({ fed }) => fed).length >= 6,
      results.every(({ own }) => own),
    ],
    [true, true]
  );
}

// Ditches wind within their margins, the same on both sides of an edge; one goes round a building in its way, in one
//  piece, or where there's no room to, stops short of it and carries on past it. The channel's one smooth curve, and
//  joins the ditch along it.
{
  const runs: [number, number][] = [
      [-0.4, -0.05],
      [0.05, 0.4],
    ],
    blocked = (reach: number) => (a: Point, b: Point) =>
      [a, b].every(([s, t]) => Math.abs(s) >= 0.05 || Math.abs(t) >= reach),
    round = ditchWays(runs, () => 0, blocked(0.04)),
    split = ditchWays(runs, () => 0, blocked(1)),
    turnsOf = (way: readonly Point[]) =>
      way.slice(2).map(([u, v], at) => {
        const [a, b] = [way[at]!, way[at + 1]!],
          turn = Math.abs(
            Math.atan2(v - b[1], u - b[0]) -
              Math.atan2(b[1] - a[1], b[0] - a[0])
          );

        return Math.min(turn, Math.PI * 2 - turn);
      }),
    x = 4,
    ditch: Point[] = [
      [x + 0.8, 7.1],
      [x + 0.8, 7.9],
    ],
    feeder = feederOf(
      {
        place: {
          centre: [x + 0.5, 7.5],
          toward: ([dx, dy]) => [x + 0.5 + dx, 7.5 + dy],
          radius: 0.5,
          inner: 0.5,
          heightAt: flat,
          seed: 11,
          latitude: 0.5,
          outline: squareAt(x, 7),
          owns: (u, v) => Math.floor(u) === x && Math.floor(v) === 7,
          around: [],
          period,
          rivers: [
            { points: [[x + 0.1, 7.5]], widths: [RIVER_WIDTH], levels: [0.15] },
          ],
        },
      },
      [ditch],
      [],
      [],
      []
    )!,
    [before, end] = feeder.slice(-2) as unknown as [Point, Point];

  expect(
    'ditches wind within their margins and go round a building, or stop either side where there’s no room; the channel’s one smooth curve, joining the ditch along it',
    [
      Array.from({ length: 400 }, (_, at) => swayAt(at * 0.037, 3.21)).every(
        (off) => Math.abs(off) + DITCH_WIDE / 2 <= FIELD.margin / 2
      ),
      round.length,
      Math.max(...round[0]!.map(([, t]) => Math.abs(t))) >= 0.04,
      Math.max(...turnsOf(round[0]!)) < 0.5,
      split.length,
      Math.max(...turnsOf(feeder)) < 0.5,
      near(end[0], x + 0.8, 1e-6),
      Math.abs(end[1] - before[1]) > Math.abs(end[0] - before[0]) * 3,
    ],
    [true, 1, true, true, 2, true, true, true]
  );
}

// On land just over the sea's level, ditches are as high over it as anywhere: only the channel from the sea comes down
//  onto the land into the sea's water.
{
  const low = xs.map((x) => {
    const heightAt = () => FEEDER.under / 3,
      { water } = layOn(x, ['Irrigation'], heightAt, [], {}, [[1, 0]]),
      wet = wetOf({ water } as Soup),
      // The ditches' water, which the channel from the sea runs into.
      ditches = ditchesOf(wet);

    // Every ditch's water, and the channel's where it joins one, as high as a ditch is, so there's no step there.
    return wet.every(
      ({ u, v, speed }, at) =>
        (!near(speed, DITCH_FLOW, 1e-6) &&
          !ditches.some(
            (ditch) => Math.hypot(ditch.u - u, ditch.v - v) < DITCH_WIDE / 2
          )) ||
        near(
          water.positions[at * 3 + 1]!,
          FEEDER.under / 3 + LIFT.ditch,
          0.0015
        )
    );
  });

  expect(
    'on land just over the sea’s level, the ditches are as high over it as anywhere, and the channel from the sea as high where it joins one',
    low.every((same) => same),
    true
  );
}

// A ditch sways the same at a point on the edge between two tiles laying one grid, as each of them lays it, though
//  their angles differ by less than the grid's step and lie either side of a half turn, far from the world's corner:
//  each ditch the second tile lays on the same line as the first's, with its own band.
{
  const seams = [-0.40001, 0.30001, 1.20001, Math.PI - 0.00001].flatMap(
    (angle) =>
      [3, 40, 75].flatMap((x) => {
        const [a, b] = [
          [x + 0.5, 7.5],
          [x + 1.5, 7.5],
        ].map((centre, at) => ({
          centre: centre as [number, number],
          laid: plotsOf({
            centre: centre as [number, number],
            reach: squareAt(x + at, 7),
            angle: angle + at * 0.00002,
            contour: false,
            kind: 'irrigation',
          }),
        }));

        return a!.laid.ditches.flatMap((ditch) => {
          // Where its line crosses their edge, and the second tile's ditch along it, if any.
          const edge = ditch.frame.at(0.4, ditch.t),
            other = b!.laid.ditches.find(
              (next) => Math.abs(next.frame.into(...edge)[1] - next.t) < 1e-6
            );

          return other === undefined
            ? []
            : [
                Array.from({ length: 9 }, (_, at) => {
                  const [u, v] = ditch.frame.at(-0.4 + at * 0.1, ditch.t),
                    [sa] = ditch.frame.into(u, v),
                    [sb] = other.frame.into(u, v);

                  return Math.abs(
                    ditchSway(ditch.frame, a!.centre, ditch.band)(sa) -
                      ditchSway(other.frame, b!.centre, other.band)(sb)
                  );
                }),
              ];
        });
      })
  );

  expect(
    'a ditch sways the same at a point, as either of two tiles laying one grid lays it, each its own ditch on the line',
    [seams.length >= 12, seams.flat().every((apart) => apart < 1e-6)],
    [true, true]
  );
}

if (failures.length > 0) {
  console.error(
    `FAIL plots: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}`
  );
  process.exit(1);
}

console.log(`PASS plots (${checks} checks)`);
