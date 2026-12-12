// The square under the pointer on the 3D map (docs/3d-renderer.md §4.6, plan 3.5): a soft band of light inside its
//  outline, brightest at the edge and fading to nothing inward, laid on the land as it's drawn (`lay`), over what's
//  laid flat on it (fields, roads, railroads and runways) and on the sea's surface over the sea. Pure: the view says
//  which square, and the stage draws it.

import { GroundLayout } from './layouts';
import { Ground, RibbonMesh, lay } from './terrain/ribbons';
import { CORNER_STEPS } from '@civ-clone/ui-map/lib/territory';

/**
 * How wide the band is, in from the outline; how far over the land it lies, over the highest of what's laid flat on it
 *  (a runway's markings, `LIFT.marking`, 0.024 over the land, and 0.036 over it where they're on a bridge's deck over a
 *  river at the outline); and how bright it is at the outline, from 0 to 1.
 */
export const HIGHLIGHT = { width: 0.09, lift: 0.04, edge: 0.55 } as const;

/** The band, as three.js takes it: its points, three numbers each; its triangles; and how bright it is at each point. */
export type HighlightMesh = {
  positions: Float32Array;
  indices: Uint32Array;
  brightness: Float32Array;
};

type Point = readonly [u: number, v: number];

/**
 * How many rings of points the band has between its outline and its inner edge, for its light to fade smoothly: two
 *  at least, as a battle's band is drawn in two tones, one out from each (`litColours`).
 */
export const RINGS = 2;

// How far `point` is from the segment from `a` to `b`.
const offSegment = (
  [u, v]: Point,
  [au, av]: Point,
  [bu, bv]: Point
): number => {
  const du = bu - au,
    dv = bv - av,
    length = du * du + dv * dv,
    t =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((u - au) * du + (v - av) * dv) / length));

  return Math.hypot(u - au - du * t, v - av - dv * t);
};

// Smoothly from 0 to 1 as `t` goes from 0 to 1.
const smooth = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));

  return clamped * clamped * (3 - 2 * clamped);
};

// How bright the band is `across` its width in from its outline, from 0 there to 1 at its inner edge, as a share of how
//  bright it is at the outline: smoothly less, to none.
const shareAt = (across: number): number => 1 - smooth(across);

/**
 * How bright the band is at its `ring`th ring of points in from its outline, 0 the outline itself and `RINGS + 1` its
 *  inner edge, as a share of how bright it is at the outline (`HIGHLIGHT.edge`), as `highlightOf` shades it.
 */
export const ringShare = (ring: number): number => shareAt(ring / (RINGS + 1));

/**
 * The band inside the outline of the square at (`x`, `y`), as `layout` lays it, on `ground`: a strip `HIGHLIGHT.width`
 *  wide along each side, its inner corners where the strips' inner edges meet, so it's as wide all round. Each point
 *  as bright as `HIGHLIGHT.edge` at the outline, smoothly less the further in, to none at the band's inner edge.
 */
export const highlightOf = (
  layout: GroundLayout,
  ground: Ground,
  x: number,
  y: number
): HighlightMesh => bandOf(layout, ground, x, y, null, HIGHLIGHT);

/**
 * A band as `highlightOf` lays one, inside the outline of the square at (`x`, `y`), along only the `sides` given (each
 *  the side from that corner of `layout.outline` to the next), or every side for `null`; `band` wide, `lift` over the
 *  land, and as bright as `edge` at those sides, smoothly less the further from the nearest of them. A border's
 *  (`borders.ts`): along the sides where its player's land meets another's, rounded `radius` round where two of them
 *  meet (and what's further in round the same middle, sharp once deeper than `radius`); and at each corner in `caps`,
 *  where the border turns inward round a square of another's meeting this one there, a rounded piece joining the bands
 *  of the squares either side, brightest at the corner. Its rings of points `depths` in, and each point as bright as
 *  `shade` says for how far it is in from the border, if given.
 */
export const bandOf = (
  layout: GroundLayout,
  ground: Ground,
  x: number,
  y: number,
  sides: readonly number[] | null,
  band: {
    readonly width: number;
    readonly lift: number;
    readonly edge: number;
  },
  {
    radius = null,
    caps = [],
    depths = null,
    shade = null,
  }: {
    radius?: number | null;
    caps?: readonly number[];
    depths?: readonly number[] | null;
    shade?: ((depth: number) => number) | null;
  } = {}
): HighlightMesh => {
  const corners = layout.outline(x, y),
    count = corners.length,
    [cu, cv] = layout.centre(x, y),
    { width, lift, edge } = band,
    along = (at: number): boolean => sides === null || sides.includes(at),
    previous = (at: number): number => (at + count - 1) % count,
    // Each side's way in, a unit long: across it, towards the middle.
    inwards = corners.map(([au, av], at): Point => {
      const [bu, bv] = corners[(at + 1) % count]!,
        length = Math.hypot(bu - au, bv - av) || 1,
        [nu, nv] = [-(bv - av) / length, (bu - au) / length],
        toward = nu * (cu - (au + bu) / 2) + nv * (cv - (av + bv) / 2);

      return toward >= 0 ? [nu, nv] : [-nu, -nv];
    }),
    // Whether a corner's rounded: both its sides have the band.
    turns = (at: number): boolean =>
      radius !== null && along(previous(at)) && along(at),
    round = radius ?? 0,
    // `depth` in from both a corner's sides, where the bands along them meet.
    mitre = (at: number, depth: number): Point => {
      const [u, v] = corners[at]!,
        [pu, pv] = inwards[previous(at)]!,
        [nu, nv] = inwards[at]!,
        mitred = 1 + pu * nu + pv * nv;

      return [
        u + ((pu + nu) / mitred) * depth,
        v + ((pv + nv) / mitred) * depth,
      ];
    },
    // `CORNER_STEPS` + 1 points round `[u, v]`, `radius` out, from the way `from` to the way `to`, the shorter way round.
    arc = ([u, v]: Point, radius: number, from: Point, to: Point): Point[] => {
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

        return [u + Math.cos(angle) * radius, v + Math.sin(angle) * radius];
      });
    },
    // A ring of corners `depth` in from the outline, each where the bands along its two sides meet, so it's `depth` in
    //  from each: the outline itself, `RINGS` between, and the band's inner edge. Where only one of a corner's sides has
    //  a band, along the side that has none, as far as puts it `depth` in from the side that has, so the band stays
    //  inside the square and meets its neighbour's along their shared side. A rounded corner is a curve round its middle
    //  (`radius` in from both sides), from the side before to the side after, smaller the further in, to a point once
    //  deeper than `radius`.
    ring = (depth: number): Point[][] =>
      corners.map(([u, v], at): Point[] => {
        const before = previous(at),
          [pu, pv] = inwards[before]!,
          [nu, nv] = inwards[at]!;

        if (turns(at)) {
          return arc(
            mitre(at, Math.max(round, depth)),
            Math.max(0, round - depth),
            [-pu, -pv],
            [-nu, -nv]
          );
        }

        if (!along(before) || !along(at)) {
          const [ou, ov] = along(at)
              ? corners[before]!
              : corners[(at + 1) % count]!,
            length = Math.hypot(ou - u, ov - v) || 1,
            [du, dv] = [(ou - u) / length, (ov - v) / length],
            [wu, wv] = along(at) ? [nu, nv] : [pu, pv],
            reach = depth / (du * wu + dv * wv || 1);

          return [[u + du * reach, v + dv * reach]];
        }

        return [mitre(at, depth)];
      }),
    ringDepths =
      depths ??
      Array.from({ length: RINGS + 2 }, (_, at) => (width * at) / (RINGS + 1)),
    rings = ringDepths.map(ring),
    // How much further an inward piece reaches along each of its corner's sides than it's deep: as far as the bands it
    //  joins, cut along those sides, do.
    reachOf = (at: number): number => {
      const [pu, pv] = inwards[previous(at)]!,
        [nu, nv] = inwards[at]!;

      return 1 / (Math.abs(pu * nv - pv * nu) || 1);
    },
    // A rounded piece at each corner in `caps`, out from the corner, in rings as the band's.
    capRings = caps.map((at) => {
      const [u, v] = corners[at]!,
        [pu, pv] = corners[previous(at)]!,
        [nu, nv] = corners[(at + 1) % count]!;

      return ringDepths.map((depth) =>
        arc([u, v], depth * reachOf(at), [pu - u, pv - v], [nu - u, nv - v])
      );
    }),
    // Between two runs of points, one quad for each step along them.
    between = (outer: readonly Point[], inner: readonly Point[]): Point[][] =>
      outer
        .slice(1)
        .map((point, step) => [
          outer[step]!,
          point,
          inner[step + 1]!,
          inner[step]!,
        ]),
    // A strip along each side between each ring and the next, so its light fades as it says between them, not
    //  straight from the outline to the inner edge; and each rounded corner and inward piece, likewise.
    shapes = [
      ...rings.slice(1).flatMap((within, step) => {
        const without = rings[step]!;

        return corners.flatMap((_, at) => {
          const next = (at + 1) % count;

          return along(at)
            ? [
                [
                  without[at]!.at(-1)!,
                  without[next]![0]!,
                  within[next]![0]!,
                  within[at]!.at(-1)!,
                ],
              ]
            : [];
        });
      }),
      ...rings
        .slice(1)
        .flatMap((within, step) =>
          corners.flatMap((_, at) =>
            turns(at) ? between(rings[step]![at]!, within[at]!) : []
          )
        ),
      ...capRings.flatMap((pieces) =>
        pieces.slice(1).flatMap((outer, step) => between(outer, pieces[step]!))
      ),
    ],
    into: RibbonMesh = {
      positions: [],
      indices: [],
      foam: [],
      deep: [],
      toSea: [],
      land: [],
      flow: [],
    },
    // Where each rounded corner's curves are round, and how far in its band's outer curve is from its corners'.
    middles = corners
      .map((_, at) => at)
      .filter(turns)
      .map((at) => ({ at, middle: mitre(at, round) }));

  lay(into, shapes, ground, {
    lift,
    sea: lift,
    shade: (u, v) => {
      const depth = Math.min(
        ...corners.map((corner, at) =>
          along(at)
            ? offSegment([u, v], corner, corners[(at + 1) % count]!)
            : Infinity
        ),
        // In a rounded corner, between the ways out from its middle to where its curve meets each side, as far in as
        //  from its outer curve.
        ...middles.map(({ at, middle: [mu, mv] }) => {
          const [pu, pv] = inwards[previous(at)]!,
            [nu, nv] = inwards[at]!,
            [du, dv] = [u - mu, v - mv],
            turn = pu * nv - pv * nu,
            within =
              (-pu * dv + pv * du) * turn >= 0 &&
              (du * -nv + dv * nu) * turn >= 0;

          return within ? Math.max(0, round - Math.hypot(du, dv)) : Infinity;
        }),
        // In an inward piece, as far from its corner, as deep as that puts it.
        ...caps.map((at) => {
          const [pu, pv] = corners[at]!;

          return Math.hypot(u - pu, v - pv) / reachOf(at);
        })
      );

      return shade === null ? edge * shareAt(depth / width) : shade(depth);
    },
  });

  return {
    positions: new Float32Array(into.positions),
    indices: new Uint32Array(into.indices),
    brightness: new Float32Array(into.foam),
  };
};

export default highlightOf;
