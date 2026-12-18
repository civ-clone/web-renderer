// Rivers' water on the 3D map (docs/3d-renderer.md §5.3, plan 3.3): a strip along each course, laid on its channel's
//  bed (`rivers.ts`) as the land's mesh draws it, a little over it, so it's never under the land nor left standing over
//  it, wherever another course's channel has cut it lower. Its shapes are cut along the land's cells and their
//  diagonals, so each piece lies over one of the land's triangles, and both are flat there: the water's exactly its
//  lift over the land everywhere. Where it falls steeply, it breaks white (`RAPIDS`). Pure: the land's chunks carry it
//  (`chunks.ts`), and the stage draws it.

import { splitsDown } from './cells';
import {
  Course,
  MOUTH,
  PlacedCourse,
  RIVER_WIDTH,
  SPRING,
  STEPS,
  alongOf,
  leavesForSea,
  meetsSea,
  nearestOn,
  pointAlong,
  pondAt,
} from './rivers';

export { leavesForSea, meetsSea } from './rivers';

/**
 * A river's water, as three.js takes it: its points, three numbers each, and its triangles, three points each; and at
 *  each point, how white it is, from 0, still, to 1, all white water (`foamAt`), how far into the water it is, from 0
 *  at its bank to 1 down its middle (`deepAt`), how much it's the sea's water, from 0 up a river to 1 where a mouth
 *  comes down to the sea's level (`toSeaAt`), how high the land under it is, as drawn there, not lifted nor held at the
 *  sea's level (`land`), and which way it flows, two numbers, across and down, at most a unit long, none where it's
 *  still (`flowAt`).
 */
export type RibbonMesh = {
  positions: number[];
  indices: number[];
  foam: number[];
  deep: number[];
  toSea: number[];
  land: number[];
  flow: number[];
};

/**
 * How far from a course's square's middle its water can reach, across or down: to its neighbour's middle, a unit away,
 *  and as wide as a mouth's water past it (a pond's reaches less far), with a little over.
 */
export const WATER_REACH = 1 + RIVER_WIDTH * MOUTH + 0.05;

/**
 * The land the water's laid on: how high its mesh draws it at (`u`, `v`), and how far apart its points are, across and
 *  down, each cell split along a diagonal (`splitsDown` in `chunks.ts`), a point of it at (0, 0).
 */
export type Ground = {
  at(u: number, v: number): number;
  spacingU: number;
  spacingV: number;
};

/** How far over the land, as its mesh draws it, a river's water lies. */
export const RIVER_LIFT = 0.004;

/**
 * How steeply a river's water falls, as it's laid, where it starts to break white (`from`), and where it's all white
 *  (`full`): rise over run, any way. Civ1's rivers, in their valleys, are nearly flat, their water no steeper than about
 *  0.095 where I first measured, across a mouth, and up to about 0.12 where a mouth comes down to the sea, however its
 *  course bends (#1572), so they don't break; Civ2's, over hills and mountains, fall as steeply as 0.5 to 0.75 in
 *  places since mountains rose (#1391), 0.3 to 0.5 before.
 */
export const RAPIDS = { from: 0.13, full: 0.25 } as const;

/**
 * How high over the sea's level a river's water is where it stops breaking white (`from`), down to none at all (`to`):
 *  by the sea it's slack, however its bed tilts under it. A mouth's water, there, lies on land a hair over the sea's
 *  level or under it, tilting as steeply as about 0.16 across its bed on some bends (#1572).
 */
export const SLACK = { from: 0.01, to: 0.006 } as const;

// How far either side of a point its water's slope is taken, as a share of the land's spacing.
const PROBE = 1 / 32;

// Smoothly from 0 to 1 as `t` goes from 0 to 1.
const smooth = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));

  return clamped * clamped * (3 - 2 * clamped);
};

/**
 * How white a river's water is at (`u`, `v`), laid on `ground`: by how steeply it falls there, taken just either side
 *  of it (`PROBE` of the land's spacing), so by the land's triangles that meet there, under the water, and not the bank
 *  half a cell off. Drawn between its points, a drop over one of the land's cells whitens the water a little above and
 *  below it too. By where it is alone, so wherever two strips or discs share a point, or overlap, they're as white as
 *  each other.
 */
export const foamAt = (ground: Ground, u: number, v: number): number => {
  const water = (pu: number, pv: number) =>
      Math.max(0, ground.at(pu, pv) + RIVER_LIFT),
    eu = ground.spacingU * PROBE,
    ev = ground.spacingV * PROBE,
    slope = Math.hypot(
      (water(u + eu, v) - water(u - eu, v)) / (eu * 2),
      (water(u, v + ev) - water(u, v - ev)) / (ev * 2)
    );

  return (
    smooth((slope - RAPIDS.from) / (RAPIDS.full - RAPIDS.from)) *
    smooth((water(u, v) - SLACK.to) / (SLACK.from - SLACK.to))
  );
};

// How many sides a pool has, and the disc at each end of a course where it joins others.
const ROUND = 12;

type Point = readonly [u: number, v: number];

// The triangle between points `a`, `b` and `c`, wound to face up: anticlockwise seen from above, with `v` south as
//  three.js's `z`, as the land's are.
const triangle = (into: RibbonMesh, a: number, b: number, c: number): void => {
  const { positions } = into,
    cross =
      ((positions[b * 3] ?? 0) - (positions[a * 3] ?? 0)) *
        ((positions[c * 3 + 2] ?? 0) - (positions[a * 3 + 2] ?? 0)) -
      ((positions[b * 3 + 2] ?? 0) - (positions[a * 3 + 2] ?? 0)) *
        ((positions[c * 3] ?? 0) - (positions[a * 3] ?? 0));

  into.indices.push(...(cross < 0 ? [a, b, c] : [a, c, b]));
};

// Twice the area of the polygon `points`, either way round.
const area = (points: readonly Point[]): number =>
  Math.abs(
    points.reduce((sum, [u, v], at) => {
      const [nu, nv] = points[(at + 1) % points.length]!;

      return sum + u * nv - nu * v;
    }, 0)
  );

// The convex polygon `points` cut by the line where `f` is `k`, into the part on each side, where it crosses it.
const cut = (
  points: readonly Point[],
  f: (point: Point) => number,
  k: number
): Point[][] => {
  const under: Point[] = [],
    over: Point[] = [];

  points.forEach((point, at) => {
    const next = points[(at + 1) % points.length]!,
      here = f(point) - k,
      there = f(next) - k;

    if (here <= 0) {
      under.push(point);
    }

    if (here >= 0) {
      over.push(point);
    }

    if ((here < 0 && there > 0) || (here > 0 && there < 0)) {
      const t = here / (here - there),
        crossing: Point = [
          point[0] + (next[0] - point[0]) * t,
          point[1] + (next[1] - point[1]) * t,
        ];

      under.push(crossing);
      over.push(crossing);
    }
  });

  return [under, over].filter((part) => part.length >= 3 && area(part) > 1e-12);
};

// The convex polygon `points` cut along every line of the land's that crosses it, as `f` gives the lines (where it's a
//  whole number).
const cutAll = (
  points: readonly Point[],
  f: (point: Point) => number
): Point[][] => {
  const values = points.map(f);
  let parts: Point[][] = [[...points]];

  for (
    let k = Math.floor(Math.min(...values)) + 1;
    k < Math.max(...values);
    k++
  ) {
    parts = parts.flatMap((part) => cut(part, f, k));
  }

  return parts;
};

/**
 * The convex shape `points`, flat, cut along the land's cells, `spacingU` across and `spacingV` down, and their
 *  diagonals, as its mesh splits them (`splitsDown`, by the land's height at each cell's corners, `at`): pieces, each
 *  over one of the land's triangles and flat as it is, so a shape laid on the land through its pieces lies exactly on
 *  it. Each piece is wound as `points` are.
 */
export const cutAlong = (
  points: readonly Point[],
  spacingU: number,
  spacingV: number,
  at: (u: number, v: number) => number
): Point[][] =>
  cutAll(points, ([u]) => u / spacingU)
    .flatMap((part) => cutAll(part, ([, v]) => v / spacingV))
    .flatMap((part) => {
      // The cell it's in, by its middle, and the diagonal it's cut along.
      const middleU = part.reduce((sum, [u]) => sum + u, 0) / part.length,
        middleV = part.reduce((sum, [, v]) => sum + v, 0) / part.length,
        a = Math.floor(middleU / spacingU),
        b = Math.floor(middleV / spacingV),
        corner = (du: number, dv: number) =>
          at((a + du) * spacingU, (b + dv) * spacingV);

      return splitsDown(corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1))
        ? cut(part, ([u, v]) => u / spacingU - v / spacingV, a - b)
        : cut(part, ([u, v]) => u / spacingU + v / spacingV, a + b + 1);
    });

/**
 * Lays `shapes`, flat and each convex, on `ground`: each cut along the land's cells (across and down) and their
 *  diagonals (`cutAlong`), so each piece is over one of the land's triangles, then each point of each piece `lift` over
 *  the land there (`RIVER_LIFT`, a river's water's), but never under `sea` (the sea's level, where its surface is) nor
 *  over `top`, and with `shade` there in `foam` (a river's white water, `foamAt`, unless said), `deep` there in `deep`
 *  (how far into the water it is, all the way unless said), `toSea` there in `toSea` (how much it's the sea's, none
 *  unless said) and `flow` there in `flow` (which way it flows, still unless said). It's drawn on under the sea's
 *  water until the land's `under` the sea's level (`RibbonMesh#land`, that much higher than it is), none unless said.
 *  Points in the same place are one point.
 */
export const lay = (
  into: RibbonMesh,
  shapes: readonly (readonly Point[])[],
  ground: Ground,
  {
    lift = RIVER_LIFT,
    sea = 0,
    top = () => Infinity,
    shade = (u: number, v: number) => foamAt(ground, u, v),
    deep = () => 1,
    toSea = () => 0,
    flow = () => STILL,
    under = 0,
  }: {
    lift?: number | ((u: number, v: number) => number);
    sea?: number;
    top?: (u: number, v: number) => number;
    shade?: (u: number, v: number) => number;
    deep?: (u: number, v: number) => number;
    toSea?: (u: number, v: number) => number;
    flow?: (u: number, v: number) => readonly [number, number];
    under?: number;
  } = {}
): void => {
  const { spacingU, spacingV } = ground,
    // Each point by where it is, to a millionth, so pieces either side of a line share their points there.
    points = new Map<string, number>(),
    pointAt = ([u, v]: Point): number => {
      const key = `${Math.round(u * 1e6)},${Math.round(v * 1e6)}`;
      let index = points.get(key);

      if (index === undefined) {
        index = into.positions.length / 3;
        into.positions.push(
          u,
          Math.min(
            top(u, v),
            Math.max(
              sea,
              ground.at(u, v) + (typeof lift === 'number' ? lift : lift(u, v))
            )
          ),
          v
        );
        into.foam.push(shade(u, v));
        into.deep.push(deep(u, v));
        into.toSea.push(toSea(u, v));
        into.land.push(ground.at(u, v) + under);
        into.flow.push(...flow(u, v));
        points.set(key, index);
      }

      return index;
    };

  shapes.forEach((flat) =>
    cutAlong(flat, spacingU, spacingV, ground.at).forEach((piece) => {
      const indices = piece.map(pointAt);

      for (let at = 1; at < indices.length - 1; at++) {
        const [a, b, c] = [indices[0]!, indices[at]!, indices[at + 1]!];

        if (a !== b && b !== c && a !== c) {
          triangle(into, a, b, c);
        }
      }
    })
  );
};

// Water round (`u`, `v`) out to `out` at each of its sides' points, evenly round: a piece from its middle to each two of
//  them, the way round it goes, so it has a point at its middle, where it's deepest.
const fan = (u: number, v: number, out: readonly number[]): Point[][] =>
  out.map((_, side) => {
    const at = (way: number): Point => {
      const angle = (way / out.length) * Math.PI * 2,
        reach = out[way % out.length] ?? 0;

      return [u + Math.cos(angle) * reach, v + Math.sin(angle) * reach];
    };

    return [[u, v], at(side), at(side + 1)];
  });

// A disc, flat: `radius` across at (`u`, `v`), as a fan of `ROUND` pieces.
const disc = (u: number, v: number, radius: number): Point[][] =>
  fan(u, v, Array(ROUND).fill(radius) as number[]);

// Whether `course` is a pool's or a pond's, all at its middle.
const still = ({ points }: Course): boolean =>
  (points[STEPS * 2] ?? 0) === 0 && (points[STEPS * 2 + 1] ?? 0) === 0;

// Still water's flow: none.
const STILL: readonly [number, number] = [0, 0];

/**
 * How far past its water's edge a course's way counts towards the water's flow there (`waterOf`): far enough that its
 *  flow's as strong at its bank as down its middle, and where courses meet, one's way turns into the other's, or
 *  either way from a divide into still water, over about a third of a unit, not a river's width, so the pattern
 *  carried along it isn't folded (`riverMaterial.ts`, `FLOW`).
 */
export const FLOW_REACH = 0.3;

/**
 * How far past its water's edge a mouth's water counts as its mouth's (`mouthAt`), for the sea's foam (`water.ts`): so
 *  the foam comes back smoothly past its banks, over more than one of the land's points (an eighth of a unit apart),
 *  rather than stopping at them. Within `FLOW_REACH`, so a course reaching a point reaches it with this too.
 */
export const MOUTH_REACH = 0.2;

// How much a course's way counts at `off` from its middle, its water `width` out each side: all of it down its middle,
//  falling smoothly to none `FLOW_REACH` past its edge.
const flowWeight = (off: number, width: number): number => {
  const t = Math.min(1, off / (width + FLOW_REACH));

  return 1 - t * t * (3 - 2 * t);
};

/**
 * The water of `course`, its square's middle at (`u`, `v`), at (`cu`, `cv`), by its own alone: how far into it the
 *  point is (`deepAt`), how much it's the sea's (`toSeaAt`), and which way it runs there, a unit long (none, still).
 *  Its line's nearest point to it found once for all three.
 */
const waterAt = (
  course: Course,
  u: number,
  v: number,
  cu: number,
  cv: number
): [
  deep: number,
  toSea: number,
  du: number,
  dv: number,
  weight: number,
  mouth: number,
  across: number
] => {
  if (still(course)) {
    const out =
        course.pond === null
          ? course.widths[0] ?? 0
          : pondAt(course.pond, Math.atan2(cv - v, cu - u)),
      off = Math.hypot(cu - u, cv - v);

    return [
      Math.max(0, 1 - off / Math.max(out, 1e-9)),
      0,
      0,
      0,
      flowWeight(off, out),
      0,
      0,
    ];
  }

  const [off, along] = nearestOn(course, cu - u, cv - v),
    width = alongOf(course.widths, along),
    // Where it rises as a spring (`SPRING`), its pool's too, from its middle out to its edge.
    [su, sv] =
      course.spring === null ? [0, 0] : pointAlong(course, course.spring),
    deep = Math.max(
      0,
      1 - off / Math.max(width, 1e-9),
      course.spring === null
        ? 0
        : 1 - Math.hypot(cu - u - su, cv - v - sv) / SPRING.radius
    ),
    start = course.levels[0] ?? 0,
    // How much the sea's its water is across here: none up a river. Down a mouth, from none at its square's middle to
    //  all of it where its level first comes down to the sea's (`meetsSea`, by the coast, halfway along it), smoothly along it
    //  rather than by its level as it's cut, which can step down where the land dips (#1572).
    seaShare = !course.mouth
      ? 0
      : start <= 0
      ? 1
      : 1 - smooth(Math.max(0, 1 - along / meetsSea(course.levels))),
    // Out of its water, another course's, which it says nothing of.
    toSea = off > width + 1e-6 ? 0 : seaShare,
    // As much across its water, however much its water's the sea's, falling smoothly to none past its banks: a mouth's
    //  or any river's, which runs into the sea where its square's at the coast, `MOUTH_REACH` past its banks.
    across = 1 - smooth((off - width) / MOUTH_REACH),
    // And as much as its water's the sea's, for a mouth's foam.
    mouth = seaShare * across,
    [, , du, dv] = pointAlong(course, along),
    length = Math.hypot(du, dv) || 1;

  return [
    deep,
    toSea,
    du / length,
    dv / length,
    flowWeight(off, width),
    mouth,
    across,
  ];
};

/**
 * How far into the water of `course`, its square's middle at (`u`, `v`), the point (`cu`, `cv`) is: 1 down its middle,
 *  0 at its bank and past it, between by how far it is from its middle over how wide its water is there. A pool's and a
 *  pond's from their middles, out to their edge or shore. Its water alone: past its ends, where another course's
 *  water carries on, it falls away round its end, so where courses meet, their water's as deep as the deepest of them
 *  there (`waterOf`).
 */
export const deepAt = (
  course: Course,
  u: number,
  v: number,
  cu: number,
  cv: number
): number => waterAt(course, u, v, cu, cv)[0];

/**
 * How much the water of `course`, its square's middle at (`u`, `v`), is the sea's at (`cu`, `cv`): none but in a mouth's
 *  water (out to its banks), and there from none at its start, where the river it carries on from meets it, to all of it
 *  where its level comes down to the sea's, by how far its level's come down from its start's (all of it, if it starts
 *  at the sea's level or under).
 */
export const toSeaAt = (
  course: Course,
  u: number,
  v: number,
  cu: number,
  cv: number
): number => waterAt(course, u, v, cu, cv)[1];

/**
 * How much of the mouth of `course`, its square's middle at (`u`, `v`), the point (`cu`, `cv`) is, for the sea's foam
 *  (`water.ts`): as much as its water's the sea's across it (`toSeaAt`), falling smoothly to none `MOUTH_REACH` past
 *  its banks, so the foam's gone from across its mouth and comes back past its banks. None up a river, or a pool.
 */
export const mouthAt = (
  course: Course,
  u: number,
  v: number,
  cu: number,
  cv: number
): number => waterAt(course, u, v, cu, cv)[5];

/**
 * How deep and how much the sea's (`deepAt`, `toSeaAt`) a river's water is at each point, laid with `lay`, and which
 *  way it flows there (`flowAt`); how much of a mouth's it is (`mouthAt`), for the sea's foam; and how far across a
 *  river's water it is, as that is, a mouth's or not, however much of its water's the sea's (`across`), for the sea's
 *  foam where the land's under the sea's level, where a river runs into the sea before its level's come down to the
 *  sea's (`chunks.ts`).
 */
export type WaterAt = {
  deep(u: number, v: number): number;
  toSea(u: number, v: number): number;
  flow(u: number, v: number): readonly [number, number];
  mouth(u: number, v: number): number;
  across(u: number, v: number): number;
};

/**
 * How deep and how much the sea's the water of `courses` is at each point, each course at its square's middle (`u`,
 *  `v`): the most any course reaching there gives (`WATER_REACH`), so where courses meet and their strips and discs
 *  overlap, each is laid the same there, as their foam is. Its flow, each course's way along it as it flows
 *  (`PlacedCourse#flow`), counting fully across its water and falling smoothly to nothing `FLOW_REACH` past its edge
 *  (`flowWeight`), so where courses meet, it turns smoothly from one's to the other's, and where they run either way
 *  from a divide, it's still between.
 */
export const waterOf = (courses: readonly PlacedCourse[]): WaterAt => {
  // How far each course's water reaches, across and down: a river's no further than its widest past its points, and its
  //  way counts `FLOW_REACH` further, so a point past that is in none of its water, as deep nor the sea's, nor flows
  //  its way; a pool's or a pond's, as far as any course's.
  const reaches = courses.map(
      ({ course, u, v }): [number, number, number, number] => {
        if (still(course)) {
          return [
            u - WATER_REACH,
            u + WATER_REACH,
            v - WATER_REACH,
            v + WATER_REACH,
          ];
        }

        const { points, widths } = course,
          // As far as its way counts (`FLOW_REACH`).
          past = Math.max(...widths) + FLOW_REACH + 1e-6;
        let [minU, maxU, minV, maxV] = [
          Infinity,
          -Infinity,
          Infinity,
          -Infinity,
        ];

        for (let at = 0; at < points.length; at += 2) {
          minU = Math.min(minU, u + points[at]!);
          maxU = Math.max(maxU, u + points[at]!);
          minV = Math.min(minV, v + points[at + 1]!);
          maxV = Math.max(maxV, v + points[at + 1]!);
        }

        return [minU - past, maxU + past, minV - past, maxV + past];
      }
    ),
    // Which courses' water reaches into each unit square, by its corner, so each point asks only those.
    near = new Map<string, number[]>();

  reaches.forEach(([minU, maxU, minV, maxV], index) => {
    for (let cellU = Math.floor(minU); cellU <= Math.floor(maxU); cellU++) {
      for (let cellV = Math.floor(minV); cellV <= Math.floor(maxV); cellV++) {
        const key = `${cellU},${cellV}`,
          here = near.get(key);

        if (here === undefined) {
          near.set(key, [index]);
        } else {
          here.push(index);
        }
      }
    }
  });

  // Each point's water worked out once, as `lay` asks all three of the same point in turn: the deepest any course's
  //  there, the most the sea's, and its flow (`flowAt`).
  let lastU = NaN,
    lastV = NaN,
    last: [
      deep: number,
      toSea: number,
      flow: readonly [number, number],
      mouth: number,
      across: number
    ] = [0, 0, STILL, 0, 0];

  const at = (
    cu: number,
    cv: number
  ): [
    deep: number,
    toSea: number,
    flow: readonly [number, number],
    mouth: number,
    across: number
  ] => {
    if (cu === lastU && cv === lastV) {
      return last;
    }

    let deep = 0,
      toSea = 0,
      mouth = 0,
      across = 0,
      weights = 0,
      flowU = 0,
      flowV = 0;

    for (const index of near.get(`${Math.floor(cu)},${Math.floor(cv)}`) ?? []) {
      const [minU, maxU, minV, maxV] = reaches[index]!,
        { course, u, v, flow = 0 } = courses[index]!;

      if (cu >= minU && cu <= maxU && cv >= minV && cv <= maxV) {
        const [d, s, du, dv, w, m, a] = waterAt(course, u, v, cu, cv);

        deep = Math.max(deep, d);
        toSea = Math.max(toSea, s);
        mouth = Math.max(mouth, m);
        across = Math.max(across, a);
        weights += w;
        flowU += du * flow * w;
        flowV += dv * flow * w;
      }
    }

    lastU = cu;
    lastV = cv;
    last = [
      deep,
      toSea,
      weights > 0 ? [flowU / weights, flowV / weights] : STILL,
      mouth,
      across,
    ];

    return last;
  };

  return {
    deep: (cu, cv) => at(cu, cv)[0],
    toSea: (cu, cv) => at(cu, cv)[1],
    flow: (cu, cv) => at(cu, cv)[2],
    mouth: (cu, cv) => at(cu, cv)[3],
    across: (cu, cv) => at(cu, cv)[4],
  };
};

// Whether the shape `points` is convex, each turn the same way, none straight on.
const convex = (points: readonly Point[]): boolean => {
  const turns = points.map(([u, v], at) => {
    const [bu, bv] = points[(at + 1) % points.length]!,
      [cu, cv] = points[(at + 2) % points.length]!;

    return (bu - u) * (cv - bv) - (bv - v) * (cu - bu);
  });

  return turns.every((turn) => turn > 0) || turns.every((turn) => turn < 0);
};

/**
 * `course`'s water, its square's middle at (`u`, `v`), laid on `ground` (`lay`): a strip along it, as wide as its
 *  water, and a disc at each end, so where courses meet, or bend, they join. Only where its level's over the sea's, and
 *  on to where it meets it: where it's at the sea's or under, the sea's its water. A mouth's runs on down its channel
 *  under the sea's surface, where it's not drawn (`riverMaterial.ts`), so it stops at the coast. How deep and how much
 *  the sea's each point is, by `water`: its own alone, unless the courses it meets are given (`waterOf`).
 */
export const ribbonOf = (
  course: Course,
  u: number,
  v: number,
  into: RibbonMesh,
  ground: Ground,
  water: WaterAt = waterOf([{ course, u, v }])
): void => {
  const { points, widths, levels } = course,
    above = (along: number): boolean => alongOf(levels, along) > 0,
    // A point's drawn where it's over the sea, or one next to it is: the strip runs on to the sea either way.
    drawn = (along: number): boolean =>
      above(along) ||
      (along > 0 && above(along - 1)) ||
      (along < STEPS && above(along + 1)),
    // As few shapes as there can be, as each is cut along the land's cells: the fewer shapes, the fewer triangles.
    shapes: Point[][] = [],
    { deep, toSea, flow } = water;

  // A pool's all one disc; a pond's out to its shore (`pondShore`), a fan of pieces round its middle, each convex, as
  //  its shore's lobed.
  if (still(course)) {
    if (above(0)) {
      shapes.push(
        ...(course.pond === null
          ? disc(u, v, widths[0] ?? 0)
          : fan(u, v, course.pond))
      );
    }

    lay(into, shapes, ground, { deep, toSea, flow });

    return;
  }

  // Its ends, where they're over the sea: not a mouth's in the sea.
  [0, STEPS].forEach((end) => {
    if (above(end) && (end === 0 || !course.mouth)) {
      const [pu, pv] = pointAlong(course, end);

      // Its end, or where it rises there, a spring's pool (`SPRING`).
      shapes.push(
        ...disc(
          u + pu,
          v + pv,
          end === course.spring
            ? Math.max(SPRING.radius, widths[end] ?? 0)
            : widths[end] ?? 0
        )
      );
    }
  });

  let previous: [Point, Point, Point] | null = null;

  // A mouth's water runs on down its channel to a point past its last over the sea's level, but past where that last
  //  comes down to the sea's (`leavesForSea`), never over its level where that's at the sea's or under, so a dip under
  //  the sea's level mid-river is the river's, lifted over its land, not the sea's showing through; and never lifted to
  //  the sea's: so wherever the land or its level goes under the sea's surface, so does its water, which isn't drawn
  //  there (`riverMaterial.ts`), and it stops at the coast, whichever way the coast runs across it, rather than lying
  //  on the sea.
  const meets = course.mouth ? leavesForSea(levels) : null,
    over = levels.reduce((last, level, at) => (level > 0 ? at : last), -1),
    last = meets === null ? STEPS : Math.min(STEPS, over + 1);

  for (let along = 0; along <= last; along++) {
    if (meets === null ? !drawn(along) : over < 0) {
      previous = null;

      continue;
    }

    // Which way it runs: from half a point before to half a point after, so it turns smoothly at each point.
    const [pu, pv] = pointAlong(course, along),
      [bu, bv] = pointAlong(course, Math.max(0, along - 0.5)),
      [au, av] = pointAlong(course, Math.min(STEPS, along + 0.5)),
      length = Math.hypot(au - bu, av - bv) || 1,
      width = alongOf(widths, along),
      // Across, to its left as it runs.
      lu = ((av - bv) / length) * width,
      lv = (-(au - bu) / length) * width,
      row: [Point, Point, Point] = [
        [u + pu + lu, v + pv + lv],
        [u + pu, v + pv],
        [u + pu - lu, v + pv - lv],
      ];

    if (previous !== null) {
      const [l0, m0, r0] = previous,
        [l1, m1, r1] = row;

      // Each section in two, either side of its middle, where it's deepest: one shape a side, or two triangles where a
      //  sharp bend leaves it not convex.
      [
        [l0, m0, m1, l1],
        [m0, r0, r1, m1],
      ].forEach((side) => {
        const [a, b, c, d] = side as [Point, Point, Point, Point];

        if (convex(side)) {
          shapes.push(side);
        } else {
          shapes.push([a, b, d], [b, c, d]);
        }
      });
    }

    previous = row;
  }

  lay(into, shapes, ground, {
    deep,
    toSea,
    flow,
    // A mouth's under the sea's surface past the coast, and its level; a river's on it.
    sea: course.mouth ? -Infinity : 0,
    top:
      meets === null
        ? undefined
        : (pu, pv) => {
            const along = nearestOn(course, pu - u, pv - v)[1],
              level = alongOf(levels, along);

            return along > meets && level <= 0 ? level : Infinity;
          },
  });
};
