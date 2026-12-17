// Where your cities' aqueducts run on the 3D map (docs/3d-renderer.md §7.3): each from water near its city to its
//  square, a square at a time across their edges, as the Great Wall's run is laid (`wonders.ts`'s `wallRuns`). Pure:
//  `Land.ts` says what each square is, and `overlayMesh.ts` draws each square's piece.
//
// Its water is taken from a spring in the nearest hills or mountains among the city's squares, as a Roman aqueduct's
//  was; where there are none, from the nearest river. Never from the sea. Where none's in reach, it runs a square out
//  from the city, towards no water it can be seen to reach. As with the Wonders, what's chosen hangs only on what
//  changes seldom: the land, the sea, the city's squares, what's built on them (a mine, a hut, a field's pond), and
//  the Wonders, walls and earlier cities' runs it keeps off.

import { WallPiece, WonderCity, WonderPlace } from './wonders';
import { citySeed } from './sprawl';

/** Where an aqueduct's run takes its water from: a spring in the hills, a river; or none in reach. */
export type AqueductSource = 'spring' | 'river' | 'none';

/**
 * One square of an aqueduct's run: its city, by its square's key; the squares it joins, the city's own for the square
 *  beside it; and, at its far end, where its water comes from.
 */
export type AqueductPiece = {
  city: string;
  joins: string[];
  source?: AqueductSource;
};

// Which of a city's squares each source is, in the order they're tried.
const SOURCES: readonly [
  Exclude<AqueductSource, 'none'>,
  (square: WonderCity['ground'][number]) => boolean
][] = [
  ['spring', ({ hill, steep }) => hill || steep],
  ['river', ({ river }) => river],
];

/**
 * The runs of the aqueducts of `cities` that have one (`aqueduct`), by square: each from its city out, through the
 *  squares of its own beside each other across an edge (`edges`, by key), to the nearest of them that's a source, by
 *  how many squares it crosses, springs first, then rivers; ties, and which of its ways the run takes,
 *  by a seed from the city and the square. It crosses only land a Wonder could stand on, clear of every Wonder's square
 *  (`placed`), the Great Wall's runs (`walls`) and other aqueducts', and ends on its source, which may be a mountain.
 *  Where none's in reach, a square out, by the seed. Each city in turn by its square, so one's run never moves
 *  another's laid before it. None for a city with no land beside it to run on.
 */
export const aqueductRuns = (
  cities: readonly WonderCity[],
  placed: ReadonlyMap<string, WonderPlace>,
  walls: ReadonlyMap<string, WallPiece>,
  edges: (key: string) => readonly string[]
): Map<string, AqueductPiece> => {
  const runs = new Map<string, AqueductPiece>();

  [...cities]
    .filter(({ aqueduct }) => aqueduct === true)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .forEach((city) => {
      const grounds = new Map(city.ground.map((square) => [square.at, square])),
        free = (key: string): boolean => {
          const square = grounds.get(key);

          return (
            square !== undefined &&
            square.ring > 0 &&
            square.land &&
            !square.taken &&
            !placed.has(key) &&
            !walls.has(key) &&
            !runs.has(key)
          );
        },
        // Crossed on the way: not too steep to build on.
        crossed = (key: string): boolean =>
          free(key) && !grounds.get(key)!.steep,
        rank = (key: string): number =>
          citySeed(`${city.seed}:aqueduct:${key}`),
        byRank = (a: string, b: string): number =>
          rank(a) - rank(b) || (a < b ? -1 : 1),
        // How far each square is from the city, crossing only those it can, and the square it's reached from.
        from = new Map<string, string | null>([[city.at, null]]),
        steps = new Map<string, number>([[city.at, 0]]);
      let edge = [city.at];

      while (edge.length > 0) {
        const next: string[] = [];

        edge.forEach((at) =>
          [...edges(at)].sort(byRank).forEach((key) => {
            if (!from.has(key) && free(key)) {
              from.set(key, at);
              steps.set(key, steps.get(at)! + 1);

              // A mountain can be a source, but isn't crossed.
              if (crossed(key)) {
                next.push(key);
              }
            }
          })
        );
        edge = next.sort(byRank);
      }

      const reached = [...steps.keys()].filter((key) => key !== city.at);
      let source: Exclude<AqueductSource, 'none'> | null = null,
        end: string | null = null;

      for (const [kind, is] of SOURCES) {
        const found = reached
          .filter((key) => is(grounds.get(key)!))
          .sort((a, b) => steps.get(a)! - steps.get(b)! || byRank(a, b));

        if (found.length > 0) {
          source = kind;
          end = found[0]!;

          break;
        }
      }

      if (end === null) {
        // None in reach: a square out, on land it can cross.
        const out = edges(city.at).filter(crossed).sort(byRank)[0];

        if (out !== undefined) {
          runs.set(out, { city: city.at, joins: [city.at], source: 'none' });
        }

        return;
      }

      // From its source back to the city, each square joining the one before it and the one after.
      const path: string[] = [];

      for (let at: string | null = end; at !== null; at = from.get(at)!) {
        path.unshift(at);
      }

      path.slice(1).forEach((key, index) => {
        const last = index === path.length - 2;

        runs.set(key, {
          city: city.at,
          joins: [path[index]!, ...(last ? [] : [path[index + 2]!])],
          ...(last ? { source: source! } : {}),
        });
      });
    });

  return runs;
};

/** A point on the map, across and down. */
type Point = readonly [number, number];

/** How many straight lengths an aqueduct's course across a tile is worked out as. */
export const AQUEDUCT_SAMPLES = 32;

// The way from `from` to `to`, a unit long.
const wayOf = (from: Point, to: Point): Point => {
  const along = [to[0] - from[0], to[1] - from[1]] as const,
    long = Math.hypot(...along);

  return long === 0 ? [1, 0] : [along[0] / long, along[1] / long];
};

// Where a curve from `from` to `to` is, `t` of the way along it, setting off the way `leaving` and arriving the way
//  `arriving`.
const curveAt = (
  from: Point,
  leaving: Point,
  to: Point,
  arriving: Point,
  t: number
): [number, number] => {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]),
    part = (axis: 0 | 1): number =>
      (2 * t ** 3 - 3 * t ** 2 + 1) * from[axis] +
      (t ** 3 - 2 * t ** 2 + t) * long * leaving[axis] +
      (3 * t ** 2 - 2 * t ** 3) * to[axis] +
      (t ** 3 - t ** 2) * long * arriving[axis];

  return [part(0), part(1)];
};

/**
 * An aqueduct's course across a tile whose middle is `centre`, as `AQUEDUCT_SAMPLES` + 1 points: a curve from `from` to
 *  `to`, setting off the way `leaving` and arriving the way `arriving` (each a unit long), so it carries straight on
 *  from the next tile's; where they're not given, straight for `to`, and round as evenly as it set off. Where that
 *  doesn't keep `clear` of the middle, where a unit stands, it's drawn out to the side away from the middle, as little
 *  as keeps it so, a fiftieth at a time.
 */
export const aqueductCourse = (
  centre: Point,
  from: Point,
  to: Point,
  clear: number,
  leaving?: Point,
  arriving?: Point
): [number, number][] => {
  const along = wayOf(from, to),
    off = leaving ?? along,
    straight = along[0] * off[0] + along[1] * off[1],
    // As a ring's arc arrives, where nothing says.
    on = arriving ?? [
      2 * straight * along[0] - off[0],
      2 * straight * along[1] - off[1],
    ],
    // Square to it, on the side away from the middle: the side the middle isn't, or either where it's on the line.
    side =
      Math.sign(
        (centre[0] - from[0]) * along[1] - (centre[1] - from[1]) * along[0]
      ) || 1,
    halfway: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
    curve = (bow: number): [number, number][] => {
      const by: Point = [
        halfway[0] - side * along[1] * bow,
        halfway[1] + side * along[0] * bow,
      ];

      return Array.from({ length: AQUEDUCT_SAMPLES + 1 }, (_, index) => {
        const t = index / AQUEDUCT_SAMPLES;

        return bow === 0
          ? curveAt(from, off, to, on, t)
          : t <= 0.5
          ? curveAt(from, off, by, along, t * 2)
          : curveAt(by, along, to, on, t * 2 - 1);
      });
    },
    nearest = (points: readonly Point[]): number =>
      Math.min(
        ...points.map(([u, v]) => Math.hypot(u - centre[0], v - centre[1]))
      );

  for (let bow = 0; bow <= 1.5; bow += 0.02) {
    const points = curve(bow);

    if (nearest(points) >= clear) {
      return points;
    }
  }

  return curve(1.5);
};

/**
 * How high an aqueduct's channel is at each point along its course, a smooth line its water can run along, from
 *  `from` at one end to `to` at the other, setting off climbing as steeply as `leaving` and arriving as steeply as
 *  `arriving` (how much it rises for each unit along), so it carries on from the next tile's: over `least`, how high it
 *  has to be at each point, lifted over it as a taut line is, its corners rounded, with no step or dip.
 */
export const aqueductTops = (
  least: readonly number[],
  long: number,
  from: number,
  to: number,
  leaving: number,
  arriving: number
): number[] => {
  const last = least.length - 1,
    line = least.map((_, index) => {
      const t = index / last;

      return (
        (2 * t ** 3 - 3 * t ** 2 + 1) * from +
        (t ** 3 - 2 * t ** 2 + t) * long * leaving +
        (3 * t ** 2 - 2 * t ** 3) * to +
        (t ** 3 - t ** 2) * long * arriving
      );
    }),
    // How much it has to be lifted at each point, its ends held where they are.
    short = line.map((height, index) =>
      index === 0 || index === last ? 0 : Math.max(0, least[index]! - height)
    ),
    // The line pulled taut over those, from end to end: at each point, the highest of the straight lines between any
    //  two either side of it.
    tautOver = (heights: readonly number[]) =>
      heights.map((_, at) => {
        let highest = heights[at]!;

        for (let a = 0; a < at; a++) {
          for (let b = at + 1; b <= last; b++) {
            highest = Math.max(
              highest,
              heights[a]! + ((heights[b]! - heights[a]!) * (at - a)) / (b - a)
            );
          }
        }

        return highest;
      }),
    taut = tautOver(short);

  // Its corners rounded off, where it leaves its ends and over what lifts it; and eased in from none at each end, as
  //  flat as it is there, so it leaves and arrives as steeply as the line does (`ease`).
  const near = Math.max(2, Math.round(last / 5)),
    ease = (at: number) => {
      const t = Math.min(1, Math.min(at, last - at) / near);

      return t * t * (3 - 2 * t);
    },
    rounded = (heights: readonly number[]) => {
      let lift = heights;

      for (let pass = 0; pass < 6; pass++) {
        lift = lift.map((height, at) =>
          at === 0 || at === last
            ? 0
            : (lift[at - 1]! + 2 * height + lift[at + 1]!) / 4
        );
      }

      return lift.map((height, at) => height * ease(at));
    };
  let lift = rounded(taut);

  // Rounding and easing take some of it off: where that leaves it under `least`, lifted again by what's short, as
  //  smoothly, a few times over.
  for (let again = 0; again < 4; again++) {
    const still = lift.map((height, at) =>
      at === 0 || at === last ? 0 : Math.max(0, least[at]! - line[at]! - height)
    );

    if (still.every((height) => height < 1e-4)) {
      break;
    }

    const more = rounded(tautOver(still.map((height) => height * 1.6)));

    lift = lift.map((height, at) => height + more[at]!);
  }

  return line.map((height, at) => height + lift[at]!);
};
