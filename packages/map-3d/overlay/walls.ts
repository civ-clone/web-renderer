// The Great Wall's run on the 3D map (docs/3d-renderer.md §7.6, plan 5.2): where its wall runs across each square of
//  its run (`wonders.ts`'s `wallRuns`). Pure: `overlayMesh.ts` draws it. Each square's piece is worked out alone, from
//  what it and the squares it joins share, so two pieces meet where they're laid apart: at the edge between them, a
//  little out from its middle, away from the city.

/** A point on the map, across and down. */
type Point = readonly [number, number];

/** The wall's size: how thick and tall, its towers' width and height, and how far out a joint is along its edge. */
export const WALL = {
  thick: 0.024,
  tall: 0.045,
  tower: 0.042,
  towerTall: 0.075,
  joint: 0.15,
  // How far out from its square's middle a run's end turns back to, past the room round a unit there.
  end: 0.06,
  // The gap either side of what crosses it: a walk's, past its own width.
  gap: 0.035,
  // How many straight lengths each piece is drawn as.
  samples: 12,
} as const;

/** The wall's stone. */
export const WALL_STONE = '#cbb27c';

const length = ([u, v]: Point): number => Math.hypot(u, v);

/**
 * Where a wall meets the next square of its run, across the edge between the squares whose middles are `a` and `b`:
 *  that edge's middle, `out` along it (`WALL.joint`), away from the city's middle, `city`. The same point from either
 *  side.
 */
export const wallJoint = (
  a: Point,
  b: Point,
  city: Point,
  out: number = WALL.joint
): [number, number] => {
  const middle: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    across = length([b[0] - a[0], b[1] - a[1]]) || 1,
    // Along the edge: square to the way from one middle to the other.
    along: [number, number] = [-(b[1] - a[1]) / across, (b[0] - a[0]) / across],
    side = along[0] * (middle[0] - city[0]) + along[1] * (middle[1] - city[1]),
    // Where the city's in line with the two squares, the same end from either side: towards +u, or +v along the edge.
    away =
      Math.abs(side) > 1e-6
        ? Math.sign(side)
        : Math.abs(along[0]) > 1e-6
        ? Math.sign(along[0])
        : Math.sign(along[1]);

  return [middle[0] + along[0] * away * out, middle[1] + along[1] * away * out];
};

// A point along the curve from `from` to `to`, drawn out towards `pull`, at `t` of the way.
const bezier = (
  from: Point,
  pull: Point,
  to: Point,
  t: number
): [number, number] => [
  (1 - t) ** 2 * from[0] + 2 * (1 - t) * t * pull[0] + t ** 2 * to[0],
  (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * pull[1] + t ** 2 * to[1],
];

/**
 * Which way a run's end turns back to from its square's middle, as an angle from +u towards +v: away from its city
 *  (`toCity`), turned away from its one joint, `joint`, to halfway between the two ways units walk off the square
 *  (`ways`, each the way to where it goes) either side of it, so it ends between them rather than along one. Straight
 *  away from the city where there are none.
 */
export const wallEnd = (
  centre: Point,
  joint: Point,
  toCity: Point,
  ways: readonly Point[]
): number => {
  const away = Math.atan2(-toCity[1], -toCity[0]),
    turn = (angle: number): number =>
      Math.atan2(Math.sin(angle - away), Math.cos(angle - away)),
    // Turned away from the joint: the other way round from straight out.
    side =
      turn(Math.atan2(joint[1] - centre[1], joint[0] - centre[0])) > 0 ? -1 : 1,
    // Each way, as how far round from straight out it is, on that side.
    round = ways
      .filter(([u, v]) => Math.hypot(u, v) > 1e-9)
      .map(([u, v]) => turn(Math.atan2(v, u)) * side);

  if (round.length === 0) {
    return away;
  }

  // The nearest way at or before straight out, and the next past it, on that side.
  const before = Math.max(...round.filter((each) => each <= 1e-9), -Math.PI),
    after = Math.min(...round.filter((each) => each > 1e-9), Math.PI);

  return away + ((before + after) / 2) * side;
};

/**
 * The wall's course across a square whose middle is `centre`, as `WALL.samples` + 1 points: from one joint to the other
 *  (`joints`, as `wallJoint` gives them), or, at a run's end, from its one joint to a point out from the middle, the way
 *  `end` says (`wallEnd`), or straight away from the city (`toCity`, the way to its middle) where none is given; bowed
 *  away from the city as far as it needs to stay `clear` of the middle, where a unit stands. None for a square with no
 *  joint.
 */
export const wallCourse = (
  centre: Point,
  joints: readonly Point[],
  toCity: Point,
  clear: number,
  end?: number
): [number, number][] => {
  if (joints.length === 0) {
    return [];
  }

  const out = length(toCity) || 1,
    outward: [number, number] = [-toCity[0] / out, -toCity[1] / out],
    from = joints[0]!,
    ending: [number, number] =
      end === undefined ? outward : [Math.cos(end), Math.sin(end)],
    to: Point = joints[1] ?? [
      centre[0] + ending[0] * (clear + WALL.end),
      centre[1] + ending[1] * (clear + WALL.end),
    ],
    halfway: [number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
    curve = (bow: number): [number, number][] => {
      const pull: Point = [
        halfway[0] + outward[0] * bow,
        halfway[1] + outward[1] * bow,
      ];

      return Array.from({ length: WALL.samples + 1 }, (_, index) =>
        bezier(from, pull, to, index / WALL.samples)
      );
    },
    // How near the middle its straight lengths come, not only their ends, as towers stand along them.
    nearest = (points: readonly Point[]): number =>
      Math.min(
        ...points.slice(1).map((next, index) => {
          const [u, v] = points[index]!,
            run: Point = [next[0] - u, next[1] - v],
            span = length(run) || 1,
            t = Math.min(
              1,
              Math.max(
                0,
                ((centre[0] - u) * run[0] + (centre[1] - v) * run[1]) /
                  (span * span)
              )
            );

          return length([
            u + run[0] * t - centre[0],
            v + run[1] * t - centre[1],
          ]);
        })
      );

  // As little bow as keeps it clear, a fiftieth at a time.
  for (let bow = 0; bow <= 1.5; bow += 0.02) {
    const points = curve(bow);

    if (nearest(points) >= clear) {
      return points;
    }
  }

  // None of them does: nowhere on the grids there are, which the wonderSites suite holds it to (#1486).
  return curve(1.5);
};

/**
 * Where along `course` (by how far along it, from its start) what crosses it does: each of `crossings`, a line from one
 *  point to another and how far either side of it is to be kept open; with as wide a gap as that and `WALL.gap` more
 *  either side; and about each of its points one comes as near as that to, running along it. Merged where they meet,
 *  in order.
 */
export const wallGaps = (
  course: readonly Point[],
  crossings: readonly (readonly [Point, Point, number])[]
): [number, number][] => {
  const gaps: [number, number][] = [];
  let travelled = 0;

  course.slice(1).forEach((to, index) => {
    const from = course[index]!,
      run: [number, number] = [to[0] - from[0], to[1] - from[1]],
      span = length(run);

    crossings.forEach(([a, b, half]) => {
      const cross: [number, number] = [b[0] - a[0], b[1] - a[1]],
        denominator = run[0] * cross[1] - run[1] * cross[0];

      if (Math.abs(denominator) < 1e-12) {
        return;
      }

      const t =
          ((a[0] - from[0]) * cross[1] - (a[1] - from[1]) * cross[0]) /
          denominator,
        s =
          ((a[0] - from[0]) * run[1] - (a[1] - from[1]) * run[0]) / denominator;

      if (t >= 0 && t <= 1 && s >= 0 && s <= 1) {
        const at = travelled + t * span,
          // As wide as it is across the wall, where it crosses aslant.
          sine =
            Math.abs(run[0] * cross[1] - run[1] * cross[0]) /
            (span * (length(cross) || 1) || 1),
          open = (half + WALL.gap) / Math.max(sine, 0.3);

        gaps.push([at - open, at + open]);
      }
    });

    travelled += span;
  });

  // And where one runs along it, near a point of it, without crossing between two: open about that point.
  let along = 0;

  course.forEach((point, index) => {
    if (index > 0) {
      along += length([
        point[0] - course[index - 1]![0],
        point[1] - course[index - 1]![1],
      ]);
    }

    crossings.forEach(([a, b, half]) => {
      const run: [number, number] = [b[0] - a[0], b[1] - a[1]],
        span = length(run) || 1,
        t = Math.min(
          1,
          Math.max(
            0,
            ((point[0] - a[0]) * run[0] + (point[1] - a[1]) * run[1]) /
              (span * span)
          )
        ),
        off = length([
          point[0] - (a[0] + run[0] * t),
          point[1] - (a[1] + run[1] * t),
        ]),
        open = half + WALL.gap;

      if (off < open) {
        gaps.push([along - open, along + open]);
      }
    });
  });

  return gaps
    .sort((a, b) => a[0] - b[0])
    .reduce<[number, number][]>((merged, gap) => {
      const last = merged[merged.length - 1];

      if (last !== undefined && gap[0] <= last[1]) {
        last[1] = Math.max(last[1], gap[1]);
      } else {
        merged.push([...gap]);
      }

      return merged;
    }, []);
};

/**
 * The lengths of wall to draw along `course`, each from one point to the next, but where `gaps` open it (by how far
 *  along), cut where a gap begins or ends: each length's ends.
 */
export const wallLengths = (
  course: readonly Point[],
  gaps: readonly (readonly [number, number])[]
): { from: Point; to: Point }[] => {
  const pieces: { from: Point; to: Point }[] = [];
  let travelled = 0;

  course.slice(1).forEach((to, index) => {
    const from = course[index]!,
      span = length([to[0] - from[0], to[1] - from[1]]),
      at = (distance: number): [number, number] => {
        const t = span === 0 ? 0 : (distance - travelled) / span;

        return [
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
        ];
      };
    // The stretches of this length outside every gap.
    let start = travelled;

    gaps
      .filter(([open, close]) => close > travelled && open < travelled + span)
      .forEach(([open, close]) => {
        if (open > start) {
          pieces.push({
            from: at(start),
            to: at(Math.min(open, travelled + span)),
          });
        }

        start = Math.max(start, close);
      });

    if (start < travelled + span) {
      pieces.push({ from: at(start), to: at(travelled + span) });
    }

    travelled += span;
  });

  return pieces.filter(
    ({ from, to }) => length([to[0] - from[0], to[1] - from[1]]) > 1e-6
  );
};

/** How long `course` is, from end to end. */
export const courseLength = (course: readonly Point[]): number =>
  course
    .slice(1)
    .reduce(
      (sum, to, index) =>
        sum + length([to[0] - course[index]![0], to[1] - course[index]![1]]),
      0
    );

/** The point `distance` along `course`, from its start. */
export const alongCourse = (
  course: readonly Point[],
  distance: number
): [number, number] => {
  let travelled = 0;

  for (let index = 1; index < course.length; index++) {
    const from = course[index - 1]!,
      to = course[index]!,
      span = length([to[0] - from[0], to[1] - from[1]]);

    if (travelled + span >= distance || index === course.length - 1) {
      const t =
        span === 0
          ? 0
          : Math.min(1, Math.max(0, (distance - travelled) / span));

      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    }

    travelled += span;
  }

  return [course[0]![0], course[0]![1]];
};
