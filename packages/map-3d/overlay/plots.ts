// Fields' plots (docs/3d-renderer.md §5.4, #1512): an irrigated square is a patchwork of a few plots, each its own
//  size, sown or ripe or lying fallow, with field margins between them, rather than one block of rows. They're laid
//  at an angle of their own: along the land's contours where it slopes, so a hillside's rows run across it, and
//  otherwise at the angle of the patch the square's in (`standAt`, as its crop is), so squares in one patch line up.
//  Each plot's rows run along it or across it. Everything here is geometry, worked out in a frame turned to the
//  fields' angle: `fields` in `overlayMesh.ts` lays the rows and sows them.

import { standAt } from './stands';
import { seededFraction } from '../ways';

/** A frame turned `angle` from the ground's axes about `centre`: `s` along it, `t` across it. */
export type Frame = {
  readonly angle: number;
  // Where (`s`, `t`) in the frame is on the ground.
  at(s: number, t: number): [number, number];
  // Where (`u`, `v`) on the ground is in the frame.
  into(u: number, v: number): [number, number];
};

export const frameOf = (
  centre: readonly [number, number],
  angle: number
): Frame => {
  const cos = Math.cos(angle),
    sin = Math.sin(angle),
    [cu, cv] = centre;

  return {
    angle,
    at: (s, t) => [cu + s * cos - t * sin, cv + s * sin + t * cos],
    into: (u, v) => {
      const du = u - cu,
        dv = v - cv;

      return [du * cos + dv * sin, -du * sin + dv * cos];
    },
  };
};

/**
 * How fields are laid out: how far out from the middle they reach, against the square's outline, where they've no
 *  neighbour's beside them (`reachOf`); about how big a plot
 *  is, across and along; how wide the margin between two is; how many angles a patch's fields may lie at, over a half
 *  turn; and how steep the land is, rising for a unit across (from the heights `slopeStep` either side of the middle),
 *  before its rows begin to follow its contours (`slopeFrom`), and where they follow them (`slopeTo`); and how narrow
 *  a plot may be, shrunk to keep inside an edge with no fields at its angle across it, and still be laid (`plotsOf`,
 *  #1551).
 */
export const FIELD = {
  reach: 0.9,
  plot: 0.42,
  margin: 0.045,
  angles: 12,
  slopeFrom: 0.15,
  slopeTo: 0.4,
  slopeStep: 0.15,
  smallest: 0.12,
} as const;

/** How a plot is: ripe, its crop grown; young, its crop green and smaller; or fallow, bare earth. */
export type Stage = 'ripe' | 'young' | 'fallow';

/**
 * How often a plot's at each stage, seeded by its cell of the fields' grid (where a square has no ripe plot with rows,
 *  `fields` ripens its first, so it always shows its crop): irrigated land lies fallow now and then; farmland, worked
 *  harder, never does.
 */
export const STAGES = {
  irrigation: { young: 0.3, fallow: 0.15 },
  farmland: { young: 0.3, fallow: 0 },
} as const;

/** How far round a field's rows lie on a square at `centre`, by its patch's angle and by how its land slopes. */
export const fieldAngle = ({
  centre,
  period,
  heightAt,
}: {
  centre: readonly [number, number];
  period: { u: number | null; v: number | null };
  heightAt: (u: number, v: number) => number;
}): number => {
  const [u, v] = centre,
    // The patch's, one of `FIELD.angles` over a half turn, as rows look the same turned a half turn.
    patch =
      (standAt({
        u,
        v,
        own: 0.5,
        period,
        latitudeAt: () => 0,
        weights: () => Array<number>(FIELD.angles).fill(1),
        pick: 1000,
      }) *
        Math.PI) /
      FIELD.angles,
    e = FIELD.slopeStep,
    du = (heightAt(u + e, v) - heightAt(u - e, v)) / (2 * e),
    dv = (heightAt(u, v + e) - heightAt(u, v - e)) / (2 * e),
    steep = Math.hypot(du, dv),
    // Along its contours: square to the way it rises.
    contour = Math.atan2(dv, du) + Math.PI / 2,
    t = Math.min(
      1,
      Math.max(0, (steep - FIELD.slopeFrom) / (FIELD.slopeTo - FIELD.slopeFrom))
    ),
    follow = t * t * (3 - 2 * t),
    // Between the two by how steep it is, each counted twice round, as a half turn's the same.
    x = (1 - follow) * Math.cos(2 * patch) + follow * Math.cos(2 * contour),
    y = (1 - follow) * Math.sin(2 * patch) + follow * Math.sin(2 * contour);

  return Math.atan2(y, x) / 2;
};

/**
 * Where a strip `wide` across, along `t` in a frame, lies wholly inside the convex `polygon` (the frame's): from where
 *  to where along it, or nowhere.
 */
export const spanInside = (
  polygon: readonly (readonly [number, number])[],
  t: number,
  wide: number
): [number, number] | null => {
  let low = -Infinity,
    high = Infinity;

  for (const line of [t - wide / 2, t + wide / 2]) {
    let from = Infinity,
      to = -Infinity;

    polygon.forEach(([as, at], index) => {
      const [bs, bt] = polygon[(index + 1) % polygon.length]!;

      if ((at - line) * (bt - line) > 0 || at === bt) {
        return;
      }

      const s = as + ((bs - as) * (line - at)) / (bt - at);

      from = Math.min(from, s);
      to = Math.max(to, s);
    });

    if (from > to) {
      return null;
    }

    low = Math.max(low, from);
    high = Math.min(high, to);
  }

  return low < high ? [low, high] : null;
};

/**
 * A plot: in its frame (its rows along `s`), from corner to corner, at its stage; and its cell of the fields' grid,
 *  its band and its place along it, which a neighbour at the same angle shares where the plot runs on across their
 *  edge.
 */
export type Plot = {
  frame: Frame;
  from: readonly [number, number];
  to: readonly [number, number];
  stage: Stage;
  cell: readonly [number, number];
  // Whether it's cut across a joined edge, the neighbour laying the rest of it: its rows run on to the edge
  //  (`seamReach`), and it's not the one made ripe (`ripened`), so both halves are alike.
  cut?: boolean;
};

/**
 * A ditch along a margin between plots: along `t` in `frame`, from `s` to `s`; the edge of the fields' grid's `band`th
 *  band, which a neighbour laying the same grid numbers alike.
 */
export type Ditch = {
  frame: Frame;
  t: number;
  band: number;
  span: readonly [number, number];
};

// The turn the fields' grid at `angle` is laid at, in ten thousandths of a radian, a half turn round (a half turn on
//  is the same grid, its rows looking the same), so neighbours whose angles differ by less, or by a half turn, lay one
//  grid; and a seeded fraction for a cell of that grid: the `n`th for the cell (`k`, `j`), the same for every square
//  that lays it, so neighbours at one angle agree on it.
const HALF_TURN = Math.round(Math.PI * 10000),
  turnOf = (angle: number): number =>
    Math.round((((angle % Math.PI) + Math.PI) % Math.PI) * 10000) % HALF_TURN,
  cellFraction = (angle: number, k: number, j: number, n: number): number => {
    const turn = turnOf(angle);

    return seededFraction(
      Math.imul(turn, 73856093) ^
        Math.imul(k, 19349663) ^
        Math.imul(j, 83492791),
      n
    );
  };

/** Whether fields at `a` and at `b` lay one grid (`plotsOf`): their angles the same, a half turn round. */
export const sameGrid = (a: number, b: number): boolean =>
  turnOf(a) === turnOf(b);

/**
 * A square's fields' plots, about `centre`, inside `reach` (`reachOf`), in a frame turned `angle`: in bands across
 *  it, each split along it, each about `FIELD.plot` across, `FIELD.margin` apart. The bands and the cuts along them
 *  are a grid laid across the whole world at that angle, moved a seeded way by up to a quarter of a plot, cell by cell
 *  (`cellFraction`), so a neighbour at the same angle lays the same grid, its plots and ditches carrying on from this
 *  square's across their edge, each at the same stage and turned the same way. Each plot's rows run along the frame,
 *  or where the land isn't steep (`contour` false), across it now and then. The ditches run along the margins between
 *  bands, as far as there are plots beside them.
 *
 * Only across the reach's edges that are `joined`, by the edge (the `n`th from the `n`th corner, as of the square's
 *  `outline`), with a neighbour's fields at the same angle (`sameGrid`), are plots cut, as the neighbour lays the rest:
 *  those across at least `FIELD.smallest` of the middle `FIELD.reach` of that edge of the outline, with that much of
 *  them inside the fields on both sides of it. The neighbour shares the edge, so both agree on which they are, and lay
 *  them alike, so they're as wide either side of it. Every other plot is shrunk to fit inside the reach, its corner
 *  past each edge cut off square, as leaves it biggest. One left narrower than `FIELD.smallest` is left out, but for
 *  the biggest where none's as wide, so the square has fields (#1551). The fields' edge is ragged then, whole plots
 *  rather than ones cut in half or slivers.
 */
export const plotsOf = ({
  centre,
  reach,
  angle: given,
  contour,
  kind,
  outline = [],
  joined = [],
}: {
  centre: readonly [number, number];
  reach: readonly (readonly [number, number])[];
  angle: number;
  contour: boolean;
  kind: 'irrigation' | 'farmland';
  outline?: readonly (readonly [number, number])[];
  joined?: readonly boolean[];
}): { plots: Plot[]; ditches: Ditch[] } => {
  // Laid at its grid's turn (`turnOf`), so a neighbour that lays the same grid (`sameGrid`) lays it exactly alike.
  const angle = turnOf(given) / 10000,
    frame = frameOf(centre, angle),
    across = frameOf(centre, angle + Math.PI / 2),
    polygon = reachIn(frame, reach),
    seam = reachIn(frame, seamReach(reach, outline, joined)),
    ts = polygon.map(([, t]) => t),
    low = Math.min(...ts),
    high = Math.max(...ts),
    // Where the square's middle is on the world's grid, along it and across it.
    alongWorld = centre[0] * Math.cos(angle) + centre[1] * Math.sin(angle),
    acrossWorld = -centre[0] * Math.sin(angle) + centre[1] * Math.cos(angle),
    P = FIELD.plot,
    // The `k`th band's edge across the frame, and the `j`th cut along its `k`th band, moved a seeded way.
    edgeAt = (k: number): number =>
      (k + (cellFraction(angle, k, 0, 500) - 0.5) * 0.5) * P - acrossWorld,
    cutAt = (k: number, j: number): number =>
      (j + (cellFraction(angle, k, j, 520) - 0.5) * 0.5) * P - alongWorld,
    // The reach's edges' lines, as the frame has them: which way each faces out, and how far out it is.
    lines = polygon.map(([ps, pt], at) => {
      const [qs, qt] = polygon[(at + 1) % polygon.length]!,
        length = Math.hypot(qs - ps, qt - pt);
      let ns = length === 0 ? 0 : (qt - pt) / length,
        nt = length === 0 ? 0 : -(qs - ps) / length,
        out = ps * ns + pt * nt;

      if (out < 0) {
        ns = -ns;
        nt = -nt;
        out = -out;
      }

      return { ns, nt, out };
    }),
    // The joined edges of the outline, as the frame has them: only `FIELD.reach` of each, about its middle, which both
    //  squares' fields reach along, whatever's across their other edges.
    shared = outline.flatMap((corner, at) => {
      if (joined[at] !== true) {
        return [];
      }

      const [ps, pt] = frame.into(...corner),
        [qs, qt] = frame.into(...outline[(at + 1) % outline.length]!),
        trim = (1 - FIELD.reach) / 2;

      return [
        [
          [ps + (qs - ps) * trim, pt + (qt - pt) * trim],
          [qs - (qs - ps) * trim, qt - (qt - pt) * trim],
        ] as const,
      ];
    }),
    // How much of an edge is inside the box, from `s` to `s` and `t` to `t`.
    crossing = (
      [[ps, pt], [qs, qt]]: readonly [
        readonly [number, number],
        readonly [number, number]
      ],
      [a, b, t0, t1]: readonly [number, number, number, number]
    ): number => {
      let from = 0,
        to = 1;

      for (const [d, low, high, p] of [
        [qs - ps, a, b, ps],
        [qt - pt, t0, t1, pt],
      ] as const) {
        if (Math.abs(d) < 1e-12) {
          if (p <= low || p >= high) {
            return 0;
          }
        } else {
          const enter = (low - p) / d,
            leave = (high - p) / d;

          from = Math.max(from, Math.min(enter, leave));
          to = Math.min(to, Math.max(enter, leave));
        }
      }

      return Math.max(0, to - from) * Math.hypot(qs - ps, qt - pt);
    },
    // Whether a plot's cut across a joined edge, as the neighbour across it lays the rest of it: across `FIELD.smallest`
    //  of the edge at least, and at least that much of it inside the fields on either side, beside the edge (between
    //  the lines square with it through its ends), where both squares' fields reach. The edge is the same to both
    //  squares, so they agree on which are; and so a plot that's only clipped by the edge, or that runs on past its
    //  ends, is shrunk on the side with more of it instead, and left out on the other.
    crosses = (
      edge: (typeof shared)[number],
      box: readonly [number, number, number, number]
    ): boolean => {
      if (crossing(edge, box) < FIELD.smallest) {
        return false;
      }

      const [[ps, pt], [qs, qt]] = edge,
        length = Math.hypot(qs - ps, qt - pt),
        es = (qs - ps) / length,
        et = (qt - pt) / length,
        [a, b, t0, t1] = box,
        deep = FIELD.smallest + FIELD.margin / 2;
      // The box's corners, along the edge from its start and across it from its line; cut to beside the edge.
      let corners = (
        [
          [a, t0],
          [b, t0],
          [b, t1],
          [a, t1],
        ] as const
      ).map(
        ([s, t]) =>
          [
            (s - ps) * es + (t - pt) * et,
            (s - ps) * et - (t - pt) * es,
          ] as const
      );

      for (const [keep, at] of [
        [1, 0],
        [-1, length],
      ] as const) {
        corners = corners.flatMap((corner, index) => {
          const next = corners[(index + 1) % corners.length]!,
            here = (corner[0] - at) * keep,
            there = (next[0] - at) * keep,
            crossed =
              here * there < 0
                ? [
                    [
                      at,
                      corner[1] +
                        ((next[1] - corner[1]) * (at - corner[0])) /
                          (next[0] - corner[0]),
                    ] as const,
                  ]
                : [];

          return here >= 0 ? [corner, ...crossed] : crossed;
        });
      }

      const across = corners.map(([, y]) => y);

      return (
        across.length > 0 &&
        Math.max(...across) >= deep &&
        -Math.min(...across) >= deep
      );
    },
    // How far the box's corner furthest out across a line is past it.
    past = (
      { ns, nt, out }: (typeof lines)[number],
      [a, b, t0, t1]: readonly [number, number, number, number]
    ): number =>
      (ns > 0 ? ns * b : ns * a) + (nt > 0 ? nt * t1 : nt * t0) - out,
    // Where plots might be: each with the box, from `s` to `s` and `t` to `t`, it's shrunk to, and how much of its
    //  cell that leaves.
    candidates: {
      box: [number, number, number, number];
      size: number;
      cut: boolean;
      band: number;
      turned: boolean;
      stage: Stage;
      cell: [number, number];
    }[] = [],
    crossings: { band: number; t: number; span: [number, number] }[] = [],
    half = FIELD.margin / 2,
    odds = STAGES[kind],
    first = Math.floor((low + acrossWorld) / P) - 1,
    last = Math.ceil((high + acrossWorld) / P) + 1;

  for (let k = first; k < last; k++) {
    const e0 = edgeAt(k),
      e1 = edgeAt(k + 1);

    if (e1 <= low || e0 >= high) {
      continue;
    }

    // A ditch along the margin before the band, as far along as the land between them reaches: where there's room for
    //  a band either side of it, inside the reach.
    if (e0 - half - low >= FIELD.margin && high - e0 - half >= FIELD.margin) {
      // On to a joined edge, as the neighbour's carries on from it.
      const ditch = spanInside(seam, e0, 0);

      if (ditch !== null) {
        crossings.push({ band: k, t: e0, span: ditch });
      }
    }

    // The whole band, as the grid has it, whatever of it's inside the reach, so a neighbour's half of it is the same
    //  and their rows line up: its rows are cut to the reach as they're laid.
    const t0 = e0 + half,
      t1 = e1 - half,
      inside = Math.min(t1, high) - Math.max(t0, low),
      // How far along the frame the band reaches, over its whole width; and so whether it's a band of the square's
      //  own. A plot cut across a joined edge is laid whether it is or not, as the neighbour lays it.
      span = spanAcross(polygon, (t0 + t1) / 2, t1 - t0),
      own = inside >= FIELD.margin && span !== null;

    if (!own && shared.length === 0) {
      continue;
    }

    const [s0, s1] = own ? span! : [Infinity, -Infinity],
      reaching = [
        ...(own ? span! : []),
        ...shared.flatMap(([[ps], [qs]]) => [ps, qs]),
      ],
      from = Math.floor((Math.min(...reaching) + alongWorld) / P) - 1,
      to = Math.ceil((Math.max(...reaching) + alongWorld) / P) + 1;

    for (let j = from; j < to; j++) {
      const c0 = cutAt(k, j),
        c1 = cutAt(k, j + 1);

      // The whole cell along the band too, for a turned plot's rows to line up with a neighbour's.
      const a = c0 + half,
        b = c1 - half,
        roll = cellFraction(angle, k, j, 540),
        stage: Stage =
          roll < odds.fallow
            ? 'fallow'
            : roll < odds.fallow + odds.young
            ? 'young'
            : 'ripe',
        box: [number, number, number, number] = [a, b, t0, t1],
        // Cut across a joined edge, as the neighbour lays the rest of it.
        cut = shared.some((edge) => crosses(edge, box)),
        // Its rows turned across the frame now and then, but on one cut across a joined edge, as the neighbour, which
        //  may be steeper or less steep (`contour`), lays its rows the other side alike.
        turned = !contour && !cut && cellFraction(angle, k, j, 541) < 0.4;

      // Shrunk inside the reach's edges, past each in turn (shrinking it only ever brings it further inside the
      //  others), but where it's cut across a joined edge.

      if (!cut && Math.min(b, s1) - Math.max(a, s0) < FIELD.margin) {
        continue;
      }

      lines.forEach((line) => {
        const over = past(line, box);

        // One cut across a joined edge is left as it is, to be cut by the reach where it reaches past it: the
        //  neighbour lays the rest of it as its own edges have it, which this square can't know, so shrinking it here
        //  could leave the two sides of it different widths where they meet.
        if (cut || over <= 0) {
          return;
        }

        const ns = Math.abs(line.ns),
          nt = Math.abs(line.nt),
          w = box[1] - box[0],
          h = box[3] - box[2];

        // Its corner past the line cut off square: by `x` along the frame and `y` across it, `ns·x + nt·y` taking it
        //  back to the line, as leaves the biggest box.
        const x =
            ns < 1e-9
              ? 0
              : nt < 1e-9
              ? over / ns
              : Math.min(
                  over / ns,
                  Math.max(0, (w * ns - h * nt + over) / (2 * ns))
                ),
          y = nt < 1e-9 ? 0 : Math.max(0, (over - ns * x) / nt);

        box[line.ns > 0 ? 1 : 0] += line.ns > 0 ? -x : x;
        box[line.nt > 0 ? 3 : 2] += line.nt > 0 ? -y : y;
      });

      if (box[1] <= box[0] || box[3] <= box[2]) {
        continue;
      }

      candidates.push({
        box,
        size: Math.min(box[1] - box[0], box[3] - box[2]),
        cut,
        band: k,
        turned,
        stage,
        cell: [k, j],
      });
    }
  }

  // Those big enough, and those cut across a joined edge, whose neighbour lays the rest; or where none's big enough,
  //  the biggest, so the square has fields.
  const enough = candidates.filter(
      ({ size, cut }) => cut || size >= FIELD.smallest
    ),
    kept =
      enough.length > 0 || candidates.length === 0
        ? enough
        : [
            candidates.reduce((best, candidate) =>
              candidate.size > best.size ? candidate : best
            ),
          ],
    plots = kept.map(
      ({ box: [a, b, t0, t1], turned, stage, cell, cut }): Plot =>
        turned
          ? // Its rows across the frame: in the frame turned a quarter, `s` there is `t` here, and `t` there `-s`.
            { frame: across, from: [t0, -b], to: [t1, -a], stage, cell, cut }
          : { frame, from: [a, t0], to: [b, t1], stage, cell, cut }
    ),
    // Each ditch, as far along as there are plots beside it on both sides, not on into the grass past them.
    ditches = crossings.flatMap(({ band, t, span }): Ditch[] => {
      const sides = [band - 1, band].map((side) =>
          kept.filter((plot) => plot.band === side).map(({ box }) => box)
        ),
        from = Math.max(
          span[0],
          ...sides.map((boxes) => Math.min(...boxes.map((box) => box[0])))
        ),
        to = Math.min(
          span[1],
          ...sides.map((boxes) => Math.max(...boxes.map((box) => box[1])))
        );

      return to - from >= FIELD.margin
        ? [{ frame, t, band, span: [from, to] }]
        : [];
    });

  return { plots, ditches };
};

/**
 * Which of a square's plots, at their `stages`, with `standing` how many of their plants would stand there ripe, is
 *  made ripe, so the square shows its crop standing: the one where the most would, where none stands on a ripe one;
 *  otherwise none (-1), nor where none would stand anywhere.
 */
export const ripened = (
  stages: readonly Stage[],
  standing: readonly number[]
): number => {
  if (
    stages.some((stage, plot) => (standing[plot] ?? 0) > 0 && stage === 'ripe')
  ) {
    return -1;
  }

  const most = standing.reduce(
    (best, count, plot) => (count > (standing[best] ?? 0) ? plot : best),
    0
  );

  return (standing[most] ?? 0) > 0 ? most : -1;
};

/**
 * A square's fields' `reach` (`reachOf`), but out to its `outline`'s edges that are `joined` (`plotsOf`), where a plot
 *  cut across one runs on to it, as the neighbour's half of it does from the other side, without a margin between.
 */
export const seamReach = (
  reach: readonly (readonly [number, number])[],
  outline: readonly (readonly [number, number])[],
  joined: readonly boolean[]
): (readonly [number, number])[] => {
  if (!joined.some((join) => join) || outline.length !== reach.length) {
    return [...reach];
  }

  // Each edge's line, by a point on it and its way: the outline's where it's joined, the reach's otherwise.
  const lines = reach.map((corner, at) => {
    const next = (at + 1) % reach.length,
      [pu, pv] = joined[at] === true ? outline[at]! : corner,
      [qu, qv] = joined[at] === true ? outline[next]! : reach[next]!;

    return [pu, pv, qu - pu, qv - pv] as const;
  });

  // Each corner, where the lines either side of it meet.
  return lines.map(([pu, pv, du, dv], at) => {
    const [ru, rv, eu, ev] = lines[(at + lines.length - 1) % lines.length]!,
      det = eu * dv - ev * du;

    if (Math.abs(det) < 1e-12) {
      return [pu, pv] as const;
    }

    const k = ((pu - ru) * dv - (pv - rv) * du) / det;

    return [ru + eu * k, rv + ev * k] as const;
  });
};

/**
 * Each edge of a square's convex `outline`, about `centre`: which way it faces out, how far out it is, and where the
 *  neighbour across it has its middle, as the edge's mirror of this square's.
 */
export const edgesOf = (
  centre: readonly [number, number],
  outline: readonly (readonly [number, number])[]
): {
  normal: [number, number];
  distance: number;
  across: [number, number];
}[] => {
  const [cu, cv] = centre;

  return outline.map(([au, av], at) => {
    const [bu, bv] = outline[(at + 1) % outline.length]!,
      length = Math.hypot(bu - au, bv - av) || 1;
    let nu = (bv - av) / length,
      nv = -(bu - au) / length,
      distance = (au - cu) * nu + (av - cv) * nv;

    // Facing out, whichever way round the outline goes.
    if (distance < 0) {
      nu = -nu;
      nv = -nv;
      distance = -distance;
    }

    return {
      normal: [nu, nv],
      distance,
      across: [cu + 2 * distance * nu, cv + 2 * distance * nv],
    };
  });
};

/**
 * How far out a square's fields reach, about `centre`, inside its `outline` (convex): to `FIELD.reach` of the way to
 *  each edge, but within half a margin of an edge with fields across it (`fielded`, given where the neighbour across
 *  it has its middle, as the edge's mirror of this square's), so the two squares' fields meet there with a margin
 *  between, as two plots do.
 */
export const reachOf = ({
  centre,
  outline,
  fielded,
}: {
  centre: readonly [number, number];
  outline: readonly (readonly [number, number])[];
  fielded: (across: readonly [number, number]) => boolean;
}): (readonly [number, number])[] => {
  const [cu, cv] = centre,
    // Each edge's line, moved in: which way it faces out, and how far out from the middle it now is.
    lines = edgesOf(centre, outline).map(
      ({ normal: [nu, nv], distance, across }) => {
        const inset = fielded(across)
          ? FIELD.margin / 2
          : (1 - FIELD.reach) * distance;

        return [nu, nv, distance - inset] as const;
      }
    );

  // Each corner, where the lines either side of it meet.
  return lines.map(([nu, nv, d], at) => {
    const [mu, mv, e] = lines[(at + lines.length - 1) % lines.length]!,
      det = mu * nv - mv * nu;

    return Math.abs(det) < 1e-12
      ? ([cu + nu * d, cv + nv * d] as const)
      : ([cu + (e * nv - d * mv) / det, cv + (d * mu - e * nu) / det] as const);
  });
};

/** A square's fields' reach (`reachOf`), as `frame` has it. */
export const reachIn = (
  frame: Frame,
  reach: readonly (readonly [number, number])[]
): (readonly [number, number])[] => reach.map(([u, v]) => frame.into(u, v));

/**
 * Where a strip `wide` across, along `t` in a frame, lies at all inside the convex `polygon` (the frame's): from
 *  where to where along it, or nowhere. A row's ends there are cut to the polygon (`clipTo`).
 */
export const spanAcross = (
  polygon: readonly (readonly [number, number])[],
  t: number,
  wide: number
): [number, number] | null => {
  let low = Infinity,
    high = -Infinity;

  for (const line of [t - wide / 2, t + wide / 2]) {
    const span = spanInside(polygon, line, 0);

    if (span !== null) {
      low = Math.min(low, span[0]);
      high = Math.max(high, span[1]);
    }
  }

  // A corner between its edges reaches further than either.
  polygon.forEach(([s, pt]) => {
    if (Math.abs(pt - t) <= wide / 2) {
      low = Math.min(low, s);
      high = Math.max(high, s);
    }
  });

  return low < high ? [low, high] : null;
};

/** The convex `shape` cut to the convex `polygon`, both in one frame, either way round: what of it's inside. */
export const clipTo = (
  shape: readonly (readonly [number, number])[],
  polygon: readonly (readonly [number, number])[]
): [number, number][] => {
  const turn = (points: readonly (readonly [number, number])[]): number =>
      points.reduce((sum, [x, y], at) => {
        const [nx, ny] = points[(at + 1) % points.length]!;

        return sum + x * ny - nx * y;
      }, 0),
    way = Math.sign(turn(polygon)) || 1;
  let kept: [number, number][] = shape.map(([x, y]) => [x, y]);

  polygon.forEach(([ax, ay], at) => {
    const [bx, by] = polygon[(at + 1) % polygon.length]!,
      // How far inside the edge a point is, by the way the polygon turns.
      inside = ([x, y]: readonly [number, number]): number =>
        way * ((bx - ax) * (y - ay) - (by - ay) * (x - ax)),
      next: [number, number][] = [];

    kept.forEach((point, index) => {
      const after = kept[(index + 1) % kept.length]!,
        here = inside(point),
        there = inside(after);

      if (here >= 0) {
        next.push(point);
      }

      if (here >= 0 !== there >= 0) {
        const f = here / (here - there);

        next.push([
          point[0] + (after[0] - point[0]) * f,
          point[1] + (after[1] - point[1]) * f,
        ]);
      }
    });

    kept = next;
  });

  return kept;
};
