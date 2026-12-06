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

/** How many straight lengths an aqueduct's course across a square is drawn as. */
export const AQUEDUCT_SAMPLES = 12;

/**
 * An aqueduct's course across a square whose middle is `centre`, as `AQUEDUCT_SAMPLES` + 1 points: from `from` to `to`,
 *  straight where that keeps `clear` of the middle, where a unit stands, else bowed to the side away from the middle as
 *  little as keeps it so, a fiftieth at a time.
 */
export const aqueductCourse = (
  centre: Point,
  from: Point,
  to: Point,
  clear: number
): [number, number][] => {
  const run: [number, number] = [to[0] - from[0], to[1] - from[1]],
    span = Math.hypot(...run) || 1,
    // Square to it, on the side away from the middle: the side the middle isn't, or either where it's on the line.
    side = Math.sign(
      (centre[0] - from[0]) * run[1] - (centre[1] - from[1]) * run[0]
    ),
    away: [number, number] = [
      (-(side || 1) * run[1]) / span,
      ((side || 1) * run[0]) / span,
    ],
    halfway: [number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
    curve = (bow: number): [number, number][] => {
      const pull = [halfway[0] + away[0] * bow, halfway[1] + away[1] * bow];

      return Array.from({ length: AQUEDUCT_SAMPLES + 1 }, (_, index) => {
        const t = index / AQUEDUCT_SAMPLES;

        return [
          (1 - t) ** 2 * from[0] + 2 * (1 - t) * t * pull[0]! + t ** 2 * to[0],
          (1 - t) ** 2 * from[1] + 2 * (1 - t) * t * pull[1]! + t ** 2 * to[1],
        ];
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
