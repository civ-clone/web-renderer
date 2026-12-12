// The square under the pointer on the 3D map (docs/3d-renderer.md §4.6, plan 3.5): a soft band of light inside its
//  outline, brightest at the edge and fading to nothing inward, laid on the land as it's drawn (`lay`), over what's
//  laid flat on it (fields, roads, railroads and runways) and on the sea's surface over the sea. Pure: the view says
//  which square, and the stage draws it.

import { GroundLayout } from './layouts';
import { Ground, RibbonMesh, lay } from './terrain/ribbons';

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
 *  (`borders.ts`): along the sides where its player's land meets another's.
 */
export const bandOf = (
  layout: GroundLayout,
  ground: Ground,
  x: number,
  y: number,
  sides: readonly number[] | null,
  band: { readonly width: number; readonly lift: number; readonly edge: number }
): HighlightMesh => {
  const corners = layout.outline(x, y),
    [cu, cv] = layout.centre(x, y),
    { width, lift, edge } = band,
    along = (at: number): boolean => sides === null || sides.includes(at),
    // Each side's way in, a unit long: across it, towards the middle.
    inwards = corners.map(([au, av], at): Point => {
      const [bu, bv] = corners[(at + 1) % corners.length]!,
        length = Math.hypot(bu - au, bv - av) || 1,
        [nu, nv] = [-(bv - av) / length, (bu - au) / length],
        toward = nu * (cu - (au + bu) / 2) + nv * (cv - (av + bv) / 2);

      return toward >= 0 ? [nu, nv] : [-nu, -nv];
    }),
    // A ring of corners `depth` in from the outline, each where the bands along its two sides meet, so it's `depth` in
    //  from each: the outline itself, `RINGS` between, and the band's inner edge. Where only one of a corner's sides has
    //  a band, along the side that has none, as far as puts it `depth` in from the side that has, so the band stays
    //  inside the square and meets its neighbour's along their shared side.
    ring = (depth: number): Point[] =>
      corners.map(([u, v], at): Point => {
        const before = (at + corners.length - 1) % corners.length,
          [pu, pv] = inwards[before]!,
          [nu, nv] = inwards[at]!,
          mitre = 1 + pu * nu + pv * nv;

        if (!along(before) || !along(at)) {
          const [ou, ov] = along(at)
              ? corners[before]!
              : corners[(at + 1) % corners.length]!,
            length = Math.hypot(ou - u, ov - v) || 1,
            [du, dv] = [(ou - u) / length, (ov - v) / length],
            [wu, wv] = along(at) ? [nu, nv] : [pu, pv],
            reach = depth / (du * wu + dv * wv || 1);

          return [u + du * reach, v + dv * reach];
        }

        return [
          u + ((pu + nu) / mitre) * depth,
          v + ((pv + nv) / mitre) * depth,
        ];
      }),
    rings = Array.from({ length: RINGS + 2 }, (_, at) =>
      ring((width * at) / (RINGS + 1))
    ),
    // A strip along each side between each ring and the next, so its light fades as it says between them, not
    //  straight from the outline to the inner edge.
    shapes = rings.slice(1).flatMap((within, step) => {
      const without = rings[step]!;

      return corners.flatMap((_, at) => {
        const next = (at + 1) % corners.length;

        return along(at)
          ? [[without[at]!, without[next]!, within[next]!, within[at]!]]
          : [];
      });
    }),
    into: RibbonMesh = {
      positions: [],
      indices: [],
      foam: [],
      deep: [],
      toSea: [],
      land: [],
      flow: [],
    };

  lay(into, shapes, ground, {
    lift,
    sea: lift,
    shade: (u, v) =>
      edge *
      shareAt(
        Math.min(
          ...corners.map((corner, at) =>
            along(at)
              ? offSegment([u, v], corner, corners[(at + 1) % corners.length]!)
              : Infinity
          )
        ) / width
      ),
  });

  return {
    positions: new Float32Array(into.positions),
    indices: new Uint32Array(into.indices),
    brightness: new Float32Array(into.foam),
  };
};

export default highlightOf;
