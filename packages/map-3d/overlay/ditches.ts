// The ways ditches and the channel feeding them take across fields (docs/3d-renderer.md §5.4): smooth curves, rather
//  than straight lines with corners. All geometry, on the ground; `fields` in `overlayMesh.ts` lays their water.

type Point = readonly [number, number];

/**
 * How a ditch winds along its margin (`FIELD.margin`): how far it's off the margin's line at most, which with its own
 *  width keeps it between the plots either side; how far apart its bends are, at two sizes that don't repeat
 *  together; how long its steps are; and how it goes round a building in its way: how far off its line at most, by
 *  how much more each try, and how far before and after the building it begins and ends going round.
 */
export const WINDING = {
  sway: 0.012,
  bends: [0.62, 0.37],
  step: 0.03,
  round: 0.14,
  more: 0.01,
  ease: 0.14,
} as const;

/**
 * How far off its margin's line a ditch is, `along` the fields' grid from the world's corner, on the edge of the grid's
 *  `band`th band: the same for every tile that lays that grid (`sameGrid`), so a ditch carries on across an edge
 *  between two.
 */
export const swayAt = (along: number, band: number): number => {
  const [long, short] = WINDING.bends,
    turn = Math.PI * 2,
    // Each band's bends begin somewhere of their own, a golden angle on from the last's.
    from = band * 2.399963;

  return (
    WINDING.sway *
    (0.65 * Math.sin((along / long) * turn + from) +
      0.35 * Math.sin((along / short) * turn + from * 1.7))
  );
};

/**
 * How far off its line a ditch on the edge of the `band`th band of a tile's fields is, `s` along `frame` (`plotsOf`'s,
 *  about the tile's middle at `centre`): its sway at that point of the world's grid (`swayAt`).
 */
export const ditchSway =
  (
    frame: { readonly angle: number },
    centre: readonly [number, number],
    band: number
  ) =>
  (s: number): number =>
    swayAt(
      s + centre[0] * Math.cos(frame.angle) + centre[1] * Math.sin(frame.angle),
      band
    );

// From 0 at `from` to 1 at `to`, smoothly.
const ease = (from: number, to: number, at: number): number => {
  const t = Math.max(0, Math.min(1, (at - from) / (to - from)));

  return t * t * (3 - 2 * t);
};

/**
 * How a ditch goes from `from` to `to` along its line, given the `clear` runs of it between what's in its way and
 *  whether a piece of its way between two points is `free`: each gap between two runs is gone round, to one side or
 *  the other, as little off the line as keeps it free; or where nothing within `WINDING.round` does, the ditch stops
 *  short of it and carries on past it, as two. Its ways, each as `s` along the line and `t` off it.
 */
export const ditchWays = (
  clear: readonly (readonly [number, number])[],
  sway: (s: number) => number,
  free: (a: Point, b: Point) => boolean
): [number, number][][] => {
  // The runs joined so far, each with how far off its line it's taken in each gap it goes round.
  type Round = {
    low: number;
    high: number;
    from: number;
    to: number;
    by: number;
  };

  const ways: { span: [number, number]; rounds: Round[] }[] = [],
    offAt = (rounds: readonly Round[], s: number): number =>
      rounds.reduce(
        (off, { low, high, from, to, by }) =>
          off + by * Math.min(ease(from, low, s), ease(to, high, s)),
        sway(s)
      ),
    pointsOf = (
      [from, to]: readonly [number, number],
      rounds: readonly Round[]
    ): [number, number][] => {
      const steps = Math.max(1, Math.ceil((to - from) / WINDING.step));

      return Array.from({ length: steps + 1 }, (_, at) => {
        const s = from + ((to - from) * at) / steps;

        return [s, offAt(rounds, s)];
      });
    };

  clear.forEach((run) => {
    const before = ways[ways.length - 1];

    if (before !== undefined) {
      const low = before.span[1],
        high = run[0],
        from = Math.max(before.span[0], low - WINDING.ease),
        to = Math.min(run[1], high + WINDING.ease);

      for (
        let off: number = WINDING.more;
        off <= WINDING.round + 1e-9;
        off += WINDING.more
      ) {
        for (const by of [off, -off]) {
          const round = { low, high, from, to, by },
            rounds = [...before.rounds, round],
            points = pointsOf([from, to], rounds);

          if (
            points.every(
              (point, at) => at === 0 || free(points[at - 1]!, point)
            )
          ) {
            before.span[1] = run[1];
            before.rounds.push(round);

            return;
          }
        }
      }
    }

    ways.push({ span: [...run], rounds: [] });
  });

  return ways.map(({ span, rounds }) => pointsOf(span, rounds));
};

/**
 * A curve from `from`, setting off along `leaving`, to `to`, arriving along `arriving` (each a way and how strongly it
 *  holds to it), `t` from 0 to 1 along it (a cubic Hermite curve).
 */
export const sweep =
  (
    from: Point,
    leaving: Point,
    to: Point,
    arriving: Point
  ): ((t: number) => [number, number]) =>
  (t) => {
    const h1 = t * t * (3 - 2 * t),
      h0 = 1 - h1,
      h2 = t * (1 - t) * (1 - t),
      h3 = -t * t * (1 - t);

    return [0, 1].map(
      (axis) =>
        h0 * from[axis]! +
        h1 * to[axis]! +
        h2 * leaving[axis]! +
        h3 * arriving[axis]!
    ) as [number, number];
  };

/** How long the way along `points` is. */
export const lengthOf = (points: readonly Point[]): number =>
  points
    .slice(1)
    .reduce(
      (sum, [u, v], at) =>
        sum + Math.hypot(u - points[at]![0], v - points[at]![1]),
      0
    );

/** The point of the way along `points` nearest (`u`, `v`): where it is, how far from there, and how far along. */
export const nearestAlong = (
  points: readonly Point[],
  u: number,
  v: number
): { at: [number, number]; distance: number; along: number } => {
  let before = 0,
    best = {
      at: [points[0]![0], points[0]![1]] as [number, number],
      distance: Math.hypot(points[0]![0] - u, points[0]![1] - v),
      along: 0,
    };

  points.slice(1).forEach((b, index) => {
    const a = points[index]!,
      du = b[0] - a[0],
      dv = b[1] - a[1],
      length = Math.hypot(du, dv),
      t =
        length === 0
          ? 0
          : Math.max(
              0,
              Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / length ** 2)
            ),
      at: [number, number] = [a[0] + du * t, a[1] + dv * t],
      distance = Math.hypot(u - at[0], v - at[1]);

    if (distance < best.distance) {
      best = { at, distance, along: before + length * t };
    }

    before += length;
  });

  return best;
};

/** The way along `points` from `from` to `to` along it; backwards, where `to` is nearer its start. */
export const partOf = (
  points: readonly Point[],
  from: number,
  to: number
): [number, number][] => {
  const [low, high] = [Math.min(from, to), Math.max(from, to)],
    part: [number, number][] = [];
  let before = 0;

  points.slice(1).forEach((b, index) => {
    const a = points[index]!,
      length = Math.hypot(b[0] - a[0], b[1] - a[1]),
      at = (along: number): [number, number] => {
        const t = length === 0 ? 0 : (along - before) / length;

        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      };

    if (length > 0 && before + length >= low && before <= high) {
      if (part.length === 0) {
        part.push(at(Math.max(low, before)));
      }

      if (Math.min(high, before + length) > Math.max(low, before) + 1e-9) {
        part.push(at(Math.min(high, before + length)));
      }
    }

    before += length;
  });

  return from <= to ? part : part.reverse();
};
