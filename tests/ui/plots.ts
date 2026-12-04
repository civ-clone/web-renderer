// Fields' plots on the 3D map (#1512, docs/3d-renderer.md §5.4):
//  - a frame turned to the fields' angle maps the ground into it and back;
//  - a strip's span inside a square's outline, as the frame has it;
//  - the fields' angle: one of a few a patch's squares share on flat land, along the contours on a slope;
//  - a square's plots: a few, apart by their margins, each meeting its fields, the first ripe, farmland never fallow,
//    along the frame where the land's steep; ditches between their bands;
//  - laid: every square shows its crop ripe, some a young or fallow plot, farmland none fallow;
//  - textured: its rows' points carry the way they run, nothing else's does.

import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  FALLOW,
  OverlayPlace,
  Soup,
  grainOf,
  layOverlay,
  meshOf,
  soup,
  youngOf,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import {
  FIELD,
  Plot,
  fieldAngle,
  frameOf,
  plotsOf,
  reachIn,
  spanInside,
} from '@civ-clone/ui-map-3d/overlay/plots';
import { CROPS, CropKind } from '@civ-clone/ui-map-3d/overlay/crops';
import { seededFraction } from '@civ-clone/ui-map-3d/ways';
import { Color } from 'three';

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
      angle = fieldAngle({ centre, period, heightAt: flat });

    return {
      angle,
      outline,
      ...plotsOf({
        centre,
        outline,
        angle,
        contour,
        kind,
        fraction: (n) => seededFraction(x * 7919 + 7, n),
      }),
    };
  };

// A square's plots, on 40 squares: a few each; none nearer another than the margin between them; each meeting the
//  square's fields where its rows are laid (half way across it); the first ripe; some young, some fallow, but on
//  farmland none fallow; each along the fields' angle or across it, and along it where the land's steep; a ditch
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
    turnedBy = (angle: number, plot: Plot) =>
      Math.round(((plot.frame.angle - angle) * 2) / Math.PI);

  expect(
    'a few plots each, apart by their margins, each meeting its fields; the first ripe, some young and fallow, farmland never fallow; along the angle or across it, along it where steep; ditches between bands inside the fields',
    [
      [...squares, ...hexes].every(
        ({ plots }) => plots.length >= 2 && plots.length <= 9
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
      squares.every(({ plots }) => plots[0]!.stage === 'ripe'),
      stages.includes('young') && stages.includes('fallow'),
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
          // Inside the fields, and between bands, not along their edge: a margin's width either side of it is
          //  inside them too.
          const polygon = reachIn(frame, outline),
            inside = spanInside(polygon, t, 0);

          return (
            inside !== null &&
            span[0] >= inside[0] - 1e-9 &&
            span[1] <= inside[1] + 1e-9 &&
            spanInside(polygon, t, FIELD.margin * 2) !== null
          );
        })
      ),
      squares.some(({ ditches }) => ditches.length > 0),
    ],
    [true, true, true, true, true, true, [0, 1], true, true, true]
  );
}

// A square of grassland `x` along, with `improvements`, its land as high as `heightAt` says, laid.
const layOn = (
  x: number,
  improvements: string[],
  heightAt: (u: number, v: number) => number = flat
): Soup => {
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
    };

  layOverlay(
    overlayFor(
      {
        improvements: improvements.map((_) => ({ _ })),
        terrain: { _: 'Grassland', features: [] },
        goodyHut: null,
        city: null,
      } as never,
      []
    )!,
    place,
    laid
  );

  return laid;
};

// Laid on 30 squares of grassland, and on 40 on slopes rising every way, steep enough that their rows follow the
//  contours, and on three of them where the first plot, cut to the outline, has no rows: every square shows its crop
//  ripe; some a plot young, some fallow; farmland none fallow.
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
    // Rising a way of its own, its rows along its contours at `angle`.
    slopedAt = (x: number, angle: number) => {
      const way = angle - Math.PI / 2;

      return laidOn(
        x,
        ['Irrigation'],
        (u, v) => FIELD.slopeTo * 1.5 * (u * Math.cos(way) + v * Math.sin(way))
      );
    },
    sloped = [
      ...Array.from({ length: 40 }, (_, x) => slopedAt(x, (x * Math.PI) / 40)),
      // Where the first plot cut to the outline has no rows, and every other's young or fallow.
      ...[
        [274, 5],
        [341, 5],
        [341, 6],
      ].map(([x, k]) => slopedAt(x!, (k! * Math.PI) / 40)),
    ],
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
        mesh: [...meshOf(0, 0, laid).grain].every(
          (value, at) => value === grain[at]
        ),
        // Its rows' ways, on a slope: along its contours, square to the way it rises (the gradient's (1, 0.3)).
        contour: [...Array(points).keys()].every(
          (point) =>
            Math.abs(grain[point * 2]! + 0.3 * grain[point * 2 + 1]!) <
            0.02 * Math.hypot(1, 0.3)
        ),
      };
    });

  expect(
    'a field’s rows’ points carry the way they run, a unit along the fields’ angle or across it, and nothing else’s do; on a slope, along the contours',
    [
      checked.flatMap(({ wrong }) => wrong).slice(0, 3),
      checked.every(({ lengths, rows, mesh }) => lengths && rows && mesh),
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

if (failures.length > 0) {
  console.error(
    `FAIL plots: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}`
  );
  process.exit(1);
}

console.log(`PASS plots (${checks} checks)`);
