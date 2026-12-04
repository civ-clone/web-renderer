// Fields' plots (docs/3d-renderer.md §5.4, #1512): an irrigated square is a patchwork of a few plots, each its own
//  size, sown or ripe or lying fallow, with field margins between them, rather than one block of rows. They're laid
//  at an angle of their own: along the land's contours where it slopes, so a hillside's rows run across it, and
//  otherwise at the angle of the patch the square's in (`standAt`, as its crop is), so squares in one patch line up.
//  Each plot's rows run along it or across it. Everything here is geometry, worked out in a frame turned to the
//  fields' angle: `fields` in `overlayMesh.ts` lays the rows and sows them.

import { standAt } from './stands';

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
 * How fields are laid out: how far out from the middle they reach, against the square's outline; about how big a plot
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
 * How often a plot's at each stage, after the square's first, which is ripe (or the first with rows, where cutting
 *  the first to the outline leaves it none, as `fields` lays them), so a square always shows its crop: irrigated land
 *  lies fallow now and then; farmland, worked harder, never does.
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

/** A plot: in its frame (its rows along `s`), from corner to corner, at its stage. */
export type Plot = {
  frame: Frame;
  from: readonly [number, number];
  to: readonly [number, number];
  stage: Stage;
};

/** A ditch along a margin between plots: along `t` in `frame`, from `s` to `s`. */
export type Ditch = {
  frame: Frame;
  t: number;
  span: readonly [number, number];
};

/**
 * A square's fields' plots, about `centre`, inside its `outline` as far out as `FIELD.reach`, in a frame turned
 *  `angle`: in bands across it, each split along it, each about `FIELD.plot` across, `FIELD.margin` apart, a seeded
 *  way (`fraction(n)`, the square's `n`th number). Each plot's rows run along the frame, or where the land isn't
 *  steep (`contour` under a half), across it now and then. The ditches run along the margins between bands.
 */
export const plotsOf = ({
  centre,
  outline,
  angle,
  contour,
  kind,
  fraction,
}: {
  centre: readonly [number, number];
  outline: readonly (readonly [number, number])[];
  angle: number;
  contour: boolean;
  kind: 'irrigation' | 'farmland';
  fraction: (n: number) => number;
}): { plots: Plot[]; ditches: Ditch[] } => {
  const frame = frameOf(centre, angle),
    across = frameOf(centre, angle + Math.PI / 2),
    polygon = reachIn(frame, outline),
    ts = polygon.map(([, t]) => t),
    low = Math.min(...ts),
    high = Math.max(...ts),
    // Bands across the frame, their edges moved a seeded way by up to a quarter of a band.
    bands = Math.max(1, Math.round((high - low) / FIELD.plot)),
    edges = Array.from({ length: bands + 1 }, (_, at) =>
      at === 0 || at === bands
        ? low + ((high - low) * at) / bands
        : low + ((high - low) * (at + (fraction(500 + at) - 0.5) * 0.5)) / bands
    ),
    plots: Plot[] = [],
    ditches: Ditch[] = [],
    half = FIELD.margin / 2,
    odds = STAGES[kind];

  for (let band = 0; band < bands; band++) {
    const t0 = edges[band]! + (band === 0 ? 0 : half),
      t1 = edges[band + 1]! - (band === bands - 1 ? 0 : half),
      // How far along the frame the band reaches, over its whole width.
      span = [t0, (t0 + t1) / 2, t1]
        .map((t) => spanInside(polygon, t, 0))
        .filter((span): span is [number, number] => span !== null);

    // A ditch along the margin before the band, but the first, as far along as the land between them reaches.
    if (band > 0) {
      const ditch = spanInside(polygon, edges[band]!, 0);

      if (ditch !== null) {
        ditches.push({ frame, t: edges[band]!, span: ditch });
      }
    }

    if (t1 - t0 < FIELD.margin || span.length === 0) {
      continue;
    }

    const s0 = Math.min(...span.map(([a]) => a)),
      s1 = Math.max(...span.map(([, b]) => b)),
      pieces = Math.max(1, Math.round((s1 - s0) / FIELD.plot)),
      cuts = Array.from({ length: pieces + 1 }, (_, at) =>
        at === 0 || at === pieces
          ? s0 + ((s1 - s0) * at) / pieces
          : s0 +
            ((s1 - s0) * (at + (fraction(520 + band * 8 + at) - 0.5) * 0.5)) /
              pieces
      );

    for (let piece = 0; piece < pieces; piece++) {
      const a = cuts[piece]! + (piece === 0 ? 0 : half),
        b = cuts[piece + 1]! - (piece === pieces - 1 ? 0 : half),
        n = 540 + band * 16 + piece * 2,
        roll = fraction(n),
        stage: Stage =
          plots.length === 0
            ? 'ripe'
            : roll < odds.fallow
            ? 'fallow'
            : roll < odds.fallow + odds.young
            ? 'young'
            : 'ripe',
        turned = !contour && fraction(n + 1) < 0.4;

      if (b - a < FIELD.margin) {
        continue;
      }

      plots.push(
        turned
          ? // Its rows across the frame: in the frame turned a quarter, `s` there is `t` here, and `t` there `-s`.
            { frame: across, from: [t0, -b], to: [t1, -a], stage }
          : { frame, from: [a, t0], to: [b, t1], stage }
      );
    }
  }

  return { plots, ditches };
};

/** The square's own outline, as `frame` has it, as far out as `FIELD.reach`: where its fields lie, in that frame. */
export const reachIn = (
  frame: Frame,
  outline: readonly (readonly [number, number])[]
): (readonly [number, number])[] =>
  outline.map(([u, v]) => {
    const [s, t] = frame.into(u, v);

    return [s * FIELD.reach, t * FIELD.reach] as const;
  });
