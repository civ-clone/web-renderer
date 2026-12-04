// Roads and railroads beside a river (docs/3d-renderer.md §5.3, #1541): where a route between two squares follows the
//  river that links them, it keeps to one bank, `BANK_ROOM` off its middle all the way, rather than lying along it on a
//  bridge; and where a river runs through a square's middle, its routes meet off it, on that bank, so they cross the
//  water only where they have to. Pure: the square's middle, its neighbours', its outline and the rivers through it
//  (`OverlayPlace`), so what's drawn, what's laid round it and the way units walk along it agree.

import { RiverPath } from '../terrain/relief';
import { riverNear } from './overlayMesh';

/**
 * How far a route's middle keeps from a river's, across it, where there's room: past where a bridge's deck still
 *  stands over the land beside the water, its ballast's edge too (the deck falls `BRIDGE.slope` past `BRIDGE.past`,
 *  and the land's on the river's bed out to `FLOOR`, rising from there).
 */
export const BANK_ROOM = 0.22;

/**
 * How far past the ends of the edge it leaves by, its corners, a route beside a river may cross it: on a hexagon's
 *  short edges (about 0.58 long), with a river through them and a bank's width between them, it'd keep to one bank
 *  only where the river crosses near an end, and switch banks, crossing the river, wherever it didn't.
 */
export const BANK_CORNER = 0.1;

/** How far along a route beside a river it's eased from where the square's routes meet onto the river's bank. */
const EASE = 0.5;

/** How far from its middle a square's routes may meet beside the rivers through it, at most. */
export const BANK_FURTHEST = 0.4;

/**
 * The places round a square's middle its routes may meet beside the rivers through it, as offsets from it: on rings
 *  from `BANK_ROOM` out to `BANK_FURTHEST`, each every 15° round from +`u`.
 */
export const JUNCTION_TRIED: readonly (readonly [number, number])[] = Array.from(
  { length: Math.round((BANK_FURTHEST - BANK_ROOM) / 0.02) + 1 },
  (_, ring) => BANK_ROOM + ring * 0.02
).flatMap((out) =>
  Array.from({ length: 24 }, (_, at): [number, number] => [
    Math.cos((at * Math.PI) / 12) * out,
    Math.sin((at * Math.PI) / 12) * out,
  ])
);

// How many places along the way from a square's routes' meeting to a bank are read for a river's water.
const JUNCTION_SAMPLES = 12;

// How many places along a bank are tried for the nearest to where a square's routes meet.
const NEAREST = 32;

// How far from where a square's routes meet a route beside a river joins its bank, at most: further, it's across the
//  river from it.
const JOIN = BANK_ROOM * 1.5;

export type BankPlace = {
  centre: readonly [number, number];
  toward(offset: readonly [number, number]): readonly [number, number];
  outline: readonly (readonly [number, number])[];
  rivers?: readonly RiverPath[];
};

// How near two points are to be one.
const SAME = 1e-6;

const same = (
  [au, av]: readonly [number, number],
  [bu, bv]: readonly [number, number]
): boolean => Math.abs(au - bu) < SAME && Math.abs(av - bv) < SAME;

/**
 * The river's course that links the square to its neighbour `offset` away, from one middle to the other, whichever
 *  made it; or none. A pool or pond's isn't one.
 */
export const linkOf = (
  place: BankPlace,
  offset: readonly [number, number]
): RiverPath | null => {
  const there = place.toward(offset);

  return (
    (place.rivers ?? []).find(({ points }) => {
      const first = points[0],
        last = points[points.length - 1];

      return (
        first !== undefined &&
        last !== undefined &&
        points.length > 2 &&
        ((same(first, place.centre) && same(last, there)) ||
          (same(last, place.centre) && same(first, there)))
      );
    }) ?? null
  );
};

/**
 * A point along a course, `t` from its first end (0) to its last (1), on a smooth curve through its points (a
 *  Catmull-Rom spline), and the way it runs there, as its points do, a unit.
 */
export const alongCourse = (
  { points }: RiverPath,
  t: number
): { point: [number, number]; way: [number, number] } => {
  const steps = points.length - 1,
    at = Math.max(0, Math.min(steps, t * steps)),
    step = Math.min(steps - 1, Math.floor(at)),
    s = at - step,
    p = (index: number): readonly [number, number] =>
      points[Math.max(0, Math.min(steps, index))]!,
    [p0, p1, p2, p3] = [p(step - 1), p(step), p(step + 1), p(step + 2)],
    point = [0, 1].map(
      (axis) =>
        0.5 *
        (2 * p1[axis]! +
          (-p0[axis]! + p2[axis]!) * s +
          (2 * p0[axis]! - 5 * p1[axis]! + 4 * p2[axis]! - p3[axis]!) * s * s +
          (-p0[axis]! + 3 * p1[axis]! - 3 * p2[axis]! + p3[axis]!) * s * s * s)
    ) as [number, number],
    way = [0, 1].map(
      (axis) =>
        0.5 *
        (-p0[axis]! +
          p2[axis]! +
          2 * (2 * p0[axis]! - 5 * p1[axis]! + 4 * p2[axis]! - p3[axis]!) * s +
          3 * (-p0[axis]! + 3 * p1[axis]! - 3 * p2[axis]! + p3[axis]!) * s * s)
    ),
    size = Math.hypot(way[0]!, way[1]!);

  return {
    point,
    way:
      size === 0
        ? [1, 0]
        : [way[0]! / size, way[1]! / size],
  };
};

/**
 * A point `BANK_ROOM` across a course from `t` along it, on its `side`: 1 its left as its points run (seen from above,
 *  `v` growing south), -1 its right; and the way the course runs there.
 */
export const onBank = (
  course: RiverPath,
  side: number,
  t: number
): { point: [number, number]; way: [number, number] } => {
  const {
    point: [u, v],
    way,
  } = alongCourse(course, t);

  return {
    point: [u + way[1] * side * BANK_ROOM, v - way[0] * side * BANK_ROOM],
    way,
  };
};

/**
 * How a route from the square to its neighbour `offset` away keeps beside the river that links them: the course, its
 *  side of it (as `onBank` has it), how far along the course its own square's middle is (0 or 1) and where it crosses
 *  the edge the squares share, `t` along the course, there `point`, going `way` (a unit, towards the neighbour). On the
 *  river's left bank as it flows (`RiverPath#flow`; as its points run, where it's still), or, where that crosses the
 *  edge further past its ends than `BANK_CORNER`, its other bank. None where neither does, no river links them, or the
 *  edge is only a corner. The neighbour, asked the way back, has the same course, side and point, and the opposite way,
 *  as the edge, the river and which way it flows are its too.
 */
export const bankOf = (
  place: BankPlace,
  offset: readonly [number, number]
): {
  course: RiverPath;
  side: number;
  from: number;
  t: number;
  point: [number, number];
  way: [number, number];
} | null => {
  const course = linkOf(place, offset);

  if (course === null) {
    return null;
  }

  const [cu, cv] = place.centre,
    [tu, tv] = place.toward(offset),
    mu = (cu + tu) / 2,
    mv = (cv + tv) / 2,
    apart = Math.hypot(tu - cu, tv - cv),
    // Along the line between the squares' middles, and along their edge, across it.
    lu = (tu - cu) / apart,
    lv = (tv - cv) / apart,
    nu = -lv,
    nv = lu,
    // The edge's ends, how far each is along it from the middle of the line: the outline's side that line crosses.
    [low, high] = place.outline.reduce<[number, number]>(
      (found, a, at, outline) => {
        const b = outline[(at + 1) % outline.length]!,
          sideA = (a[0] - mu) * nu + (a[1] - mv) * nv,
          sideB = (b[0] - mu) * nu + (b[1] - mv) * nv;

        return Math.abs((a[0] - mu) * lu + (a[1] - mv) * lv) < SAME &&
          Math.abs((b[0] - mu) * lu + (b[1] - mv) * lv) < SAME &&
          Math.sign(sideA) !== Math.sign(sideB)
          ? [Math.min(sideA, sideB), Math.max(sideA, sideB)]
          : found;
      },
      [0, 0]
    );

  if (high - low < SAME) {
    return null;
  }

  const from = same(course.points[0]!, place.centre) ? 0 : 1,
    // Where the bank on `side` crosses the edge: how far across the line between the middles a point is, from the edge,
    //  falls as the bank runs towards the neighbour, from about half a square either side.
    crossing = (side: number) => {
      const beyond = (t: number) => {
        const [u, v] = onBank(course, side, t).point;

        return (u - mu) * lu + (v - mv) * lv;
      };
      let near = from === 0 ? 0.1 : 0.9,
        far = from === 0 ? 0.9 : 0.1;

      if (beyond(near) > 0 || beyond(far) < 0) {
        return null;
      }

      for (let step = 0; step < 40; step++) {
        const t = (near + far) / 2;

        if (beyond(t) <= 0) {
          near = t;
        } else {
          far = t;
        }
      }

      const t = (near + far) / 2,
        { point, way } = onBank(course, side, t),
        along = (point[0] - mu) * nu + (point[1] - mv) * nv,
        toward = way[0] * lu + way[1] * lv >= 0 ? 1 : -1;

      return along < low - BANK_CORNER || along > high + BANK_CORNER
        ? null
        : {
            course,
            side,
            from,
            t,
            // On the edge exactly, as the neighbour has it.
            point: [mu + nu * along, mv + nv * along] as [number, number],
            way: [way[0] * toward, way[1] * toward] as [number, number],
          };
    },
    left = (course.flow ?? 0) < 0 ? -1 : 1;

  return crossing(left) ?? crossing(-left);
};

/** Where a route from the square to its neighbour `offset` away leaves it beside a river, and the way it goes there. */
export const bankEnd = (
  place: BankPlace,
  offset: readonly [number, number]
): { point: [number, number]; way: [number, number] } | null => {
  const bank = bankOf(place, offset);

  return bank === null ? null : { point: bank.point, way: bank.way };
};

/**
 * Places along the bank a route beside a river keeps to (`bankOf`), from the square's middle to the edge, `NEAREST`
 *  apart: how far along the course each is, and whether it's clear of every river through the square, a bank's width
 *  from each, give or take how their curves are drawn between their points.
 */
const bankPoints = (
  place: BankPlace,
  bank: NonNullable<ReturnType<typeof bankOf>>
): { t: number; point: [number, number]; clear: boolean }[] =>
  Array.from({ length: NEAREST + 1 }, (_, step) => {
    const t = bank.from + ((bank.t - bank.from) * step) / NEAREST,
      point = onBank(bank.course, bank.side, t).point;

    return {
      t,
      point,
      clear: (place.rivers ?? []).every(
        (river) => riverNear(river, ...point)[0] >= BANK_ROOM - 0.02
      ),
    };
  });

/**
 * The half of a route from where the square's routes meet (`from`, on the ground) towards its neighbour `offset` away,
 *  beside the river that links them (`bankOf`): from where they meet onto the river's bank where it's nearest and clear
 *  of the rivers (`bankPoints`), eased onto it over its first `EASE`, then along it, `BANK_ROOM` off the river, to the
 *  edge; `pieces` long. None where no river links them, or where they meet is `JOIN` or more from it (across the river,
 *  as on a city's lot, where they meet at its middle).
 */
export const bankHalf = (
  place: BankPlace,
  offset: readonly [number, number],
  from: readonly [number, number],
  pieces: number
): { points: [number, number][]; ways: [number, number][] } | null => {
  const bank = bankOf(place, offset);

  if (bank === null) {
    return null;
  }

  // Where along the course the bank's nearest where they meet, between the middle and the edge, where it's clear of
  //  the rivers through the square: near the middle, inside a bend, it's on the other river.
  let start = bank.from,
    gap = Infinity;

  bankPoints(place, bank).forEach(({ t, point: [u, v], clear }) => {
    const apart = Math.hypot(u - from[0], v - from[1]);

    if (clear && apart < gap - 1e-12) {
      start = t;
      gap = apart;
    }
  });

  if (gap >= JOIN) {
    return null;
  }

  const first = onBank(bank.course, bank.side, start).point,
    gapU = from[0] - first[0],
    gapV = from[1] - first[1],
    points = Array.from({ length: pieces + 1 }, (_, index) => {
      const share = index / pieces,
        [u, v] = onBank(
          bank.course,
          bank.side,
          start + (bank.t - start) * share
        ).point,
        // From where the routes meet onto the bank, smoothly: all of the gap at the start, none from `EASE` on.
        ease =
          share >= EASE
            ? 0
            : (1 - share / EASE) ** 2 * (1 + (2 * share) / EASE);

      return [u + gapU * ease, v + gapV * ease] as [number, number];
    });

  // Its ends exactly where they meet and on the edge.
  points[0] = [from[0], from[1]];
  points[pieces] = bank.point;

  return {
    points,
    ways: points.map(([u, v], index) => {
      if (index === pieces) {
        return bank.way;
      }

      const [nu, nv] = points[index + 1]!,
        [pu, pv] = points[Math.max(0, index - 1)]!,
        du = nu - (index === 0 ? u : pu),
        dv = nv - (index === 0 ? v : pv),
        size = Math.hypot(du, dv);

      return size === 0 ? bank.way : [du / size, dv / size];
    }),
  };
};

/**
 * Where the square's routes meet beside the rivers through its middle, as an offset from it, given the ways they leave
 *  it (`ways`): the place round the middle (`JUNCTION_TRIED`) a bank's width or more from every river through the
 *  square from which most of the routes beside a river (`bankOf`) reach their bank without crossing one, halfway along
 *  it; of as many, the nearest those banks, then the nearest the middle, then the nearest where the rest leave the square, halfway to their
 *  neighbours, then the first tried. None where no river runs through its middle, where one pools or ponds there, as a
 *  road crosses to the middle of one on a bridge, or where no place tried is clear.
 */
export const bankJunction = (
  place: BankPlace,
  ways: readonly (readonly [number, number])[]
): [number, number] | null => {
  const rivers = place.rivers ?? [],
    [cu, cv] = place.centre,
    through = rivers.filter(({ points }) =>
      [points[0], points[points.length - 1]].some(
        (end) => end !== undefined && same(end, place.centre)
      )
    );

  if (
    ways.length === 0 ||
    through.length === 0 ||
    through.some(
      ({ points, pond }) =>
        (pond !== null && pond !== undefined) ||
        points.every((point) => same(point, place.centre))
    )
  ) {
    return null;
  }

  const banks = ways.map((way) => bankOf(place, way)),
    // Each route beside a river's bank, from the middle to the edge, where it's clear of the rivers.
    beside = banks.flatMap((bank) =>
      bank === null
        ? []
        : [
            bankPoints(place, bank)
              .filter(({ clear }) => clear)
              .map(({ point }) => point),
          ]
    ),
    rest = ways
      .filter((_, at) => banks[at] === null)
      .map((way) => {
        const [tu, tv] = place.toward(way);

        return [(cu + tu) / 2, (cv + tv) / 2] as const;
      }),
    nearest = (u: number, v: number) =>
      Math.min(...rivers.map((river) => riverNear(river, u, v)[0])),
    // Whether the straight way between two places crosses no river's water.
    dry = (
      [au, av]: readonly [number, number],
      [bu, bv]: readonly [number, number]
    ) => {
      for (let step = 1; step < JUNCTION_SAMPLES; step++) {
        const t = step / JUNCTION_SAMPLES;

        if (nearest(au + (bu - au) * t, av + (bv - av) * t) < BANK_ROOM / 2) {
          return false;
        }
      }

      return true;
    },
    places = JUNCTION_TRIED.flatMap(([du, dv]) => {
      const point: [number, number] = [cu + du, cv + dv];

      return nearest(...point) < BANK_ROOM - 1e-9
        ? []
        : [
            {
              point,
              // How many banks it reaches dry, halfway along them, and how far it is from them all, where it'd join
              //  each (`bankHalf`).
              by: beside.filter(
                (bank) =>
                  bank.length > 0 && dry(point, bank[Math.floor(bank.length / 2)]!)
              ).length,
              gap: Math.round(
                beside.reduce(
                  (sum, bank) =>
                    sum +
                    Math.min(
                      BANK_FURTHEST * 2,
                      ...bank.map(([u, v]) =>
                        Math.hypot(u - point[0], v - point[1])
                      )
                    ),
                  0
                ) * 1e6
              ),
              out: Math.round(Math.hypot(du, dv) * 1e6),
              far: rest.reduce(
                (sum, [u, v]) => sum + Math.hypot(u - point[0], v - point[1]),
                0
              ),
            },
          ];
    }).sort(
      (a, b) => b.by - a.by || a.gap - b.gap || a.out - b.out || a.far - b.far
    );

  const chosen = places[0]?.point;

  return chosen === undefined ? null : [chosen[0] - cu, chosen[1] - cv];
};
