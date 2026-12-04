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
 *  before its rows begin to follow its contours (`slopeFrom`), and where they follow them (`slopeTo`).
 */
export const FIELD = {
  reach: 0.9,
  plot: 0.42,
  margin: 0.045,
  angles: 12,
  slopeFrom: 0.15,
  slopeTo: 0.4,
  slopeStep: 0.15,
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
  period: { u: number; v: number | null };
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
};

/** A ditch along a margin between plots: along `t` in `frame`, from `s` to `s`. */
export type Ditch = {
  frame: Frame;
  t: number;
  span: readonly [number, number];
};

// A seeded fraction for a cell of the fields' grid: the `n`th for the cell (`k`, `j`) of the grid at `angle`, the
//  same for every square that lays that grid, so neighbours at one angle agree on it. The angle's taken to a ten
//  thousandth of a radian, a half turn round, as a patch's angle is exactly the same on each of its squares.
const cellFraction = (
  angle: number,
  k: number,
  j: number,
  n: number
): number => {
  const turn = Math.round((((angle % Math.PI) + Math.PI) % Math.PI) * 10000);

  return seededFraction(
    Math.imul(turn, 73856093) ^ Math.imul(k, 19349663) ^ Math.imul(j, 83492791),
    n
  );
};

/**
 * A square's fields' plots, about `centre`, inside `reach` (`reachOf`), in a frame turned `angle`: in bands across
 *  it, each split along it, each about `FIELD.plot` across, `FIELD.margin` apart. The bands and the cuts along them
 *  are a grid laid across the whole world at that angle, moved a seeded way by up to a quarter of a plot, cell by cell
 *  (`cellFraction`), so a neighbour at the same angle lays the same grid, its plots and ditches carrying on from this
 *  square's across their edge, each at the same stage and turned the same way. Each plot's rows run along the frame,
 *  or where the land isn't steep (`contour` false), across it now and then. The ditches run along the margins between
 *  bands.
 */
export const plotsOf = ({
  centre,
  reach,
  angle,
  contour,
  kind,
}: {
  centre: readonly [number, number];
  reach: readonly (readonly [number, number])[];
  angle: number;
  contour: boolean;
  kind: 'irrigation' | 'farmland';
}): { plots: Plot[]; ditches: Ditch[] } => {
  const frame = frameOf(centre, angle),
    across = frameOf(centre, angle + Math.PI / 2),
    polygon = reachIn(frame, reach),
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
    plots: Plot[] = [],
    ditches: Ditch[] = [],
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
      const ditch = spanInside(polygon, e0, 0);

      if (ditch !== null) {
        ditches.push({ frame, t: e0, span: ditch });
      }
    }

    // The whole band, as the grid has it, whatever of it's inside the reach, so a neighbour's half of it is the same
    //  and their rows line up: its rows are cut to the reach as they're laid.
    const t0 = e0 + half,
      t1 = e1 - half,
      inside = Math.min(t1, high) - Math.max(t0, low),
      // How far along the frame the band reaches, over its whole width.
      span = spanAcross(polygon, (t0 + t1) / 2, t1 - t0);

    if (inside < FIELD.margin || span === null) {
      continue;
    }

    const [s0, s1] = span,
      from = Math.floor((s0 + alongWorld) / P) - 1,
      to = Math.ceil((s1 + alongWorld) / P) + 1;

    for (let j = from; j < to; j++) {
      const c0 = cutAt(k, j),
        c1 = cutAt(k, j + 1);

      if (c1 <= s0 || c0 >= s1) {
        continue;
      }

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
        turned = !contour && cellFraction(angle, k, j, 541) < 0.4;

      if (Math.min(b, s1) - Math.max(a, s0) < FIELD.margin) {
        continue;
      }

      plots.push(
        turned
          ? // Its rows across the frame: in the frame turned a quarter, `s` there is `t` here, and `t` there `-s`.
            { frame: across, from: [t0, -b], to: [t1, -a], stage, cell: [k, j] }
          : { frame, from: [a, t0], to: [b, t1], stage, cell: [k, j] }
      );
    }
  }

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
    lines = outline.map(([au, av], at) => {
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

      const inset = fielded([cu + 2 * distance * nu, cv + 2 * distance * nv])
        ? FIELD.margin / 2
        : (1 - FIELD.reach) * distance;

      return [nu, nv, distance - inset] as const;
    });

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
