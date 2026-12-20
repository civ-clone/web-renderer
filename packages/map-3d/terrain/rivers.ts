// Rivers' courses on the land (docs/3d-renderer.md §5.3, plan 3.3): their shape, and how they cut into it. Pure maths,
//  for `relief.ts`, which lays them out on the world and gives them their levels.
//
// - **Course:** a river runs from each river square's middle to each neighbour across an edge with a river, as the 2D
//   map joins them (both tilesets' `River` joins `River` and water, by edges), of those its network keeps: joined as a
//   tree, with one mouth (`joins.ts`, #1903). Its ends stay at the squares' middles,
//   so where several meet they join, and it leaves each the way that square's river goes through it (`leavingWay`, as
//   roads' halves do), so a river through a square is one curve, not two meeting at an angle, and one joining it
//   merges in like a fork. Between, it bends a little more its own way (`MEANDER`), so a river isn't a row of straight
//   lines. It's a curve, sampled at `STEPS` points.
// - **Into the sea:** to a neighbour across an edge that's water, where its network's mouth is, it runs on into the sea, opening out as it comes to
//   the coast (`FLARE`).
// - **Alone:** a river square with neither is a pool.
// - **Where it rises:** the end of a river that nothing runs into is a spring, where relief says it is
//   (`Course#spring`): the river narrows into it (`TAPER`), as it does to any end nothing else meets (`Course#lone`),
//   and the ground round it's damp (`SPRING`).
// - **Level:** what its channel's cut under, at each point along it: under the land round it as it would be with no
//   rivers (`underLand`), so the channel's always a channel; but never under `OVER_SEA` (**The sea**, below), which
//   wins where the land's lower than that, by the coast, where there's no cut. Where courses meet, they're at one level at the square's
//   middle; away from it, each at its own. So near where they meet, one falling faster than another (a mouth to the
//   sea, say) can cut the land beside the other's channel lower than the other's level: the water (the next part)
//   lies on the land as it's drawn, not at the level, so that's never water standing over the ground.
// - **Channel:** across its water and `FLOOR` past it, the land is cut flat across to the channel's bed, under the
//   level. That's wider than the water by about the land's mesh's diagonal (`chunks.ts`, 8 points a unit), so the
//   mesh under the water is the flat bed, wherever its points fall. Past that, the bank rises back to
//   the land over `BANK`. Its level and width are taken by where a point falls along the course's line
//   (`chordAlong`), so the land has no step anywhere.
// - **The sea:** a river's level is never under `OVER_SEA`, but along a mouth, where it comes down to the sea's at the
//   coast: there, its bed's under the sea's surface, which shows in its channel, and the sea is its water. Elsewhere
//   its bed stays above the sea's, so the sea never shows inland, even between two squares by the coast.

/** How many lines each course's curve is sampled into. */
export const STEPS = 8;

/**
 * How far either way a course's middle bends off the line between its ends, at most, in world units, besides how it
 *  leaves its ends: a seeded bow that's straight at both ends.
 */
export const MEANDER = 0.1;

/**
 * How far a river's way through a square turns from the straight line between the two ways it joins there, at most,
 *  either way, in radians (`Leaving#sway`): more than a road's, as rivers wander.
 */
export const RIVER_SWAY = 0.35;

/**
 * How far a course leaves either end off the straight line between its ends, at most, in radians (`Leaving#turn`):
 *  a right-angle bend's 45°, or the sharpest turn it sweeps round's 60° (`RIVER_SHARPEST`), with a little sway.
 */
export const RIVER_TURN = (65 * Math.PI) / 180;

/**
 * The sharpest turn a river sweeps round through a square, as the least angle between the two ways it joins there
 *  (`Leaving#sharpest`, #2275): a hex's two edges side by side, 60° apart, so a river turning back on itself there bends
 *  round through its middle rather than meeting itself at a corner. A square's two edges at 45° are still a corner.
 */
export const RIVER_SHARPEST = Math.PI / 3 - 1e-6;

/**
 * How far a course `length` long can bend off the line between its ends, at most, in world units: as far as leaving
 *  both ends `RIVER_TURN` off it, the same way round, takes it (a quarter of its length times the turn's tangent, at
 *  its middle, by `leaveAt`), and `MEANDER` more.
 */
export const bendOf = (length: number): number =>
  (Math.tan(RIVER_TURN) * length) / 4 + MEANDER;

/**
 * How far off the line between a course's ends it is at `t` along it for leaving its first end at a slope of 1 (a share
 *  of its length), the last flat: a cubic that's 0 at both ends and flat at the last, as a cubic curve between two ways
 *  is, so a bend's spread along the whole course, nearly a circle's arc, and sweeps round (#2275). Where two courses meet
 *  at a square's middle they go the same way, so the river doesn't turn there; once, a quintic straight at both ends
 *  kept them from bending there too, but squeezed every bend into the course between, too tight. The last end's is the
 *  same, back from it: `leaveAt(1 - t)`.
 */
export const leaveAt = (t: number): number => t * (1 - t) ** 2;

/**
 * How tightly a course may curve, at its tightest, as the radius of its bend, in world units: as broadly as a river
 *  sweeps round a bend (#2275), and wider than a route along its bank keeps from it (`BANK_ROOM`, 0.22, in
 *  `overlay/banks.ts`), so its bank never folds back on itself round the inside of a bend. A course's seeded bow is cut down as far as it takes to keep to it; where how it leaves its ends
 *  alone curves it tighter (a corner turned sharply), as little bow as curves it least.
 */
export const RIVER_RADIUS = 0.45;

// How far off the line between a course's ends it is at `t`, how fast that changes and how fast that does, for leaving
//  its ends at slopes `m0` and `m1` with a bow `bend` (as `courseFrom` lays it), by t.
const sideOf = (t: number, m0: number, m1: number, bend: number) => {
  const h = t * (1 - t),
    s = 1 - t,
    slopeOf = (at: number) => 1 - 4 * at + 3 * at ** 2,
    curveOf = (at: number) => -4 + 6 * at;

  return {
    slope:
      m0 * slopeOf(t) + m1 * slopeOf(s) + bend * 192 * h ** 2 * (1 - 2 * t),
    curve:
      m0 * curveOf(t) -
      m1 * curveOf(s) +
      bend * 64 * (6 * h * (1 - 2 * t) ** 2 - 6 * h ** 2),
  };
};

// The most a course `length` long curves anywhere along it (one over its tightest radius), leaving its ends at slopes
//  `m0` and `m1` with a bow `bend`.
const tightestOf = (
  length: number,
  m0: number,
  m1: number,
  bend: number
): number => {
  let most = 0;

  for (let at = 0; at <= 32; at++) {
    const { slope, curve } = sideOf(at / 32, m0, m1, bend);

    most = Math.max(
      most,
      Math.abs(curve / length ** 2) / (1 + (slope / length) ** 2) ** 1.5
    );
  }

  return most;
};

// A course's seeded bow, `bend`, cut down as little as keeps it from curving tighter than `RIVER_RADIUS`, or to as
//  little as curves it least, where none does.
const bowOf = (
  length: number,
  m0: number,
  m1: number,
  bend: number
): number => {
  let best = bend,
    least = Infinity;

  for (let share = 20; share >= 0; share--) {
    const tried = (bend * share) / 20,
      tightest = tightestOf(length, m0, m1, tried);

    if (tightest <= 1 / RIVER_RADIUS) {
      return tried;
    }

    if (tightest < least) {
      least = tightest;
      best = tried;
    }
  }

  return best;
};

/** Half a river's width, in world units: its water's, where nothing says how much of it there is (`RIVER_WIDTHS`). */
export const RIVER_WIDTH = 0.08;

/**
 * How wide a river is by how many river squares drain through its square (`drainageOf`, `terrain/flow.ts`, #1572):
 *  half its width `widths[n]` from `through[n]` squares, itself and those upstream of it. So it's narrow near its
 *  source and wider downstream, and wider below where another joins it. In a few steps rather than by every square, so
 *  a square seen far upstream changes a river's width, and so its channel, only where it crosses one.
 */
export const RIVER_WIDTHS = {
  through: [1, 2, 4, 7, 12],
  widths: [0.055, 0.068, 0.08, 0.095, 0.11],
} as const;

/** Half the width of a river through whose square `through` squares drain (`RIVER_WIDTHS`). */
export const riverWidthOf = (through: number): number => {
  let width: number = RIVER_WIDTHS.widths[0];

  RIVER_WIDTHS.through.forEach((from, at) => {
    if (through >= from) {
      width = RIVER_WIDTHS.widths[at]!;
    }
  });

  return width;
};

/** Half a pool's width. */
export const POOL_WIDTH = 0.12;

/**
 * A spring (#1590): where a river rises, at the end of it that nothing runs into. Once a small round pool; now the river
 *  narrows into it (`TAPER`, #2275), and the ground round it's damp, darker than a river's banks, out to about `damp`
 *  from it, fading.
 */
export const SPRING = { damp: 0.3 } as const;

/**
 * How a river narrows to its end where nothing else meets it (`Course#lone`, #2275): a spring, or a river that stops
 *  inland. Rather than a round end, its water narrows over the last `along` of its points to `least` of its width, so
 *  it rises out of the ground, or soaks into it, rather than ending in a round pool. Its channel's cut as it always was,
 *  under its level all the way, so its water lies as flat to its end, and doesn't break white climbing out of it.
 */
export const TAPER = { along: 3, least: 0.15 } as const;

/**
 * A pond (#1509): a river square with no river or water beside it, and every square beside it seen, has a pond round
 *  its middle rather than a pool. Its shore's about `radius` out, lobed as much as `wobble` of that either way (two,
 *  three and four lobes round, each its own way), never nearer than `least`; `sides` points round.
 */
export const POND = {
  radius: 0.3,
  wobble: 0.22,
  least: POOL_WIDTH,
  sides: 24,
  // Where the land round it falls further than `drop` across, it's drawn in, by the first of `shrinks` that's no
  //  further, or the last (`relief.ts`), so it isn't cut into the hillside as a quarry.
  drop: 0.08,
  shrinks: [1, 0.85, 0.7, 0.6] as readonly number[],
};

/**
 * How a river's mouth opens out as it comes to the coast, halfway to its neighbour's middle in the sea, like a trumpet:
 *  from `from` of the way there, wider and wider (by the square of how far it's come), to `coast` times `RIVER_WIDTH`
 *  at the coast, however wide the river (`RIVER_WIDTHS`); and past it, under the sea, where its water's not drawn, back to its water's width by `back` of
 *  the way, so its channel's end cuts no further into the land past the sea than a river's (a one-square sea's far
 *  shore, say).
 */
export const FLARE = { from: 0, coast: 4.5, back: 0.875 };

/** How much wider than its water a river's mouth is at its widest, at the coast (`FLARE`). */
export const MOUTH = FLARE.coast;

/**
 * How far a river's mouth has opened out `t` of the way to its neighbour's middle in the sea (`FLARE`): 1 at the coast,
 *  0 where it's the river's own width.
 */
export const openedAt = (t: number): number =>
  t <= 0.5
    ? Math.max(0, (t - FLARE.from) / (0.5 - FLARE.from)) ** 2
    : Math.max(0, 1 - (t - 0.5) / (FLARE.back - 0.5));

/** Half a mouth's width `t` of the way to its neighbour's middle in the sea, from a river `river` wide (`FLARE`). */
export const mouthWidthAt = (t: number, river: number): number =>
  river + (RIVER_WIDTH * FLARE.coast - river) * openedAt(t);

/**
 * How far past its water the channel's bed runs, flat across, either side: about the diagonal of the land's mesh, so
 *  every triangle under the water has its points on the bed.
 */
export const FLOOR = 0.18;

/**
 * How far from its middle line a river's channel's bed is flat, where its water's `width` wide either side: `FLOOR`
 *  past its water, or past `RIVER_WIDTH` where it's narrower (`RIVER_WIDTHS`, #1572), so a narrow river's water still
 *  lies on flat ground, its channel cut as it always was, and only a wider one's is wider.
 */
export const bedWidthOf = (width: number): number =>
  Math.max(width, RIVER_WIDTH) + FLOOR;

/** How far past the bed the bank rises back to the land. */
export const BANK = 0.14;

/** How far a river's level lies under the lowest of the land round it, at most (`underLand`). */
export const MARGIN = 0.003;

/** How far the bed lies under a river's level, where there's room above the sea. */
export const DEPTH = 0.004;

/**
 * The lowest a river's level is, but where a mouth comes down to the sea: over the sea's, so its bed is too (`bedOf`),
 *  and the sea never shows in its channel. Without it, a river between two squares by the coast took its level from
 *  the land falling away under the sea at their shores, so the sea ran up its whole channel, inland: a ring of sea
 *  round a sliver of land where three river squares meet on the hex grid, or a strait across a neck of land.
 */
export const OVER_SEA = 0.002;

/**
 * A course: its points, from the middle of the square that makes it, (`u`, `v`) by turns, from one end to the other;
 *  and at each point, how wide its water is either side, and its level, once it's given one. Where it's a mouth, its
 *  far end is in the sea. A circle round all it reaches, past which it's nothing: (`cu`, `cv`), and the radius,
 *  squared.
 */
export type Course = {
  points: number[];
  widths: number[];
  // How sharply it bends at each point (`bendsOf`): one over the radius it turns on, to its left as it runs along its
  //  points over 0, to its right under; 0 along a pool or a pond.
  bends: number[];
  levels: readonly number[];
  mouth: boolean;
  cu: number;
  cv: number;
  reach: number;
  // A pond's shore (`pondShore`), how far out it is each way round, its widths all its furthest; none for the rest.
  pond: number[] | null;
  // Which of its points the river rises at, as a spring (`SPRING`): its first or its last, or none. Relief's to say
  //  (`relief.ts`), once it knows which way every course flows.
  spring: number | null;
  // Which of its points are a river's ends that nothing else meets (`TAPER`): its first, its last, both (a river two
  //  squares long on its own) or neither; a spring's among them. Relief's to say, as for `spring`.
  lone: number[];
};

/**
 * A course placed on the world: the middle of the square that makes it at (`u`, `v`), and which way it flows
 *  (`terrain/flow.ts`), 1 along its points, -1 back along them, 0 (or none given) still.
 */
export type PlacedCourse = {
  course: Course;
  u: number;
  v: number;
  flow?: number;
};

// A square's own fraction from 0 to 1, from its co-ordinates, the seed and what it's for.
const chance = (x: number, y: number, seed: number, salt: number): number => {
  let h =
    (Math.imul(x, 461845907) +
      Math.imul(y, 1597334677) +
      Math.imul(seed, 2654435761) +
      Math.imul(salt, 2246822519)) |
    0;

  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h ^= h >>> 13;

  return (h >>> 0) / 4294967296;
};

/**
 * The shore of a pond round the middle of the square at (`x`, `y`), for `seed` (`POND`): how far out it is at each of
 *  `POND.sides` ways round, the first along +`u` and on towards +`v`.
 */
export const pondShore = (x: number, y: number, seed: number): number[] => {
  const lobes = [2, 3, 4].map((round, n) => ({
      round,
      share: 0.3 + chance(x, y, seed, 0x90 + n),
      turn: chance(x, y, seed, 0xa0 + n) * Math.PI * 2,
    })),
    shares = lobes.reduce((sum, { share }) => sum + share, 0);

  return Array.from({ length: POND.sides }, (_, side) => {
    const angle = (side / POND.sides) * Math.PI * 2,
      lobed =
        lobes.reduce(
          (sum, { round, share, turn }) =>
            sum + share * Math.cos(round * angle - turn),
          0
        ) / shares;

    return Math.max(POND.least, POND.radius * (1 + POND.wobble * lobed));
  });
};

/** How far out a pond's `shore` (`pondShore`) is at `angle`, in radians from +`u` towards +`v`: between its points. */
export const pondAt = (shore: readonly number[], angle: number): number => {
  const sides = shore.length,
    at = ((((angle / (Math.PI * 2)) * sides) % sides) + sides) % sides,
    side = Math.floor(at),
    t = at - side;

  return (shore[side] ?? 0) * (1 - t) + (shore[(side + 1) % sides] ?? 0) * t;
};

/** A number of the river square at (`x`, `y`)'s own, for `seed`: what its way through sways by (`WayPlace#seed`). */
export const riverSeed = (x: number, y: number, seed: number): number =>
  Math.floor(chance(x, y, seed, 0x5ee) * 4294967296) | 0;

/**
 * How a river's width varies along a course, so it's not one width all the way (#1906): wider round a bend, as a river
 *  scours the outside of one, by up to `bend` of its width, by how sharp the bend is (`sharpnessOf`), and more or less
 *  as its own, by up to `wobble` of it either way, once along it. Neither at its ends, the squares' middles, so courses
 *  meeting there are as wide as each other; most halfway. Not a mouth's, which opens out (`FLARE`), nor a pool's.
 */
export const WIDEN = { bend: 0.22, wobble: 0.08 } as const;

/** The most a river's widened by (`WIDEN`), of its width (`RIVER_WIDTHS`). */
export const MOST_WIDENED = 1 + WIDEN.bend + WIDEN.wobble;

/**
 * How sharply a course along `points` (`u`, `v` by turns) bends at each of them: one over the radius of the circle
 *  through it and the points either side, to the left over 0; at its ends, as at the points next to them, as a river
 *  runs on through a square's middle the way it came.
 */
export const bendsOf = (points: readonly number[]): number[] => {
  const count = points.length / 2,
    inside = Array.from({ length: count }, (_, at) => {
      if (at === 0 || at === count - 1) {
        return 0;
      }

      const au = points[at * 2 - 2]!,
        av = points[at * 2 - 1]!,
        bu = points[at * 2]!,
        bv = points[at * 2 + 1]!,
        cu = points[at * 2 + 2]!,
        cv = points[at * 2 + 3]!,
        cross = (bu - au) * (cv - bv) - (bv - av) * (cu - bu),
        sides =
          Math.hypot(bu - au, bv - av) *
          Math.hypot(cu - bu, cv - bv) *
          Math.hypot(cu - au, cv - av);

      return sides === 0 ? 0 : (2 * cross) / sides;
    });

  if (count > 2) {
    inside[0] = inside[1]!;
    inside[count - 1] = inside[count - 2]!;
  }

  return inside;
};

/**
 * The course from the middle of the square at (`x`, `y`), to (`tu`, `tv`) from it: a neighbour's middle. It leaves
 *  its first end the way `start` goes and comes to its last the way `end` goes (each a unit way, as `leavingWay` gives
 *  them, no more than `RIVER_TURN` off the line between its ends), or, where either's not given, along that line; and
 *  bows its own way between (`MEANDER`), by the square, the way it runs and `seed`. Each of its points falls on the
 *  line between its ends as far along as it is along the curve (`chordAlong`). A mouth opens out as it comes to the
 *  coast, which is halfway, and on into the sea (`mouthWidthAt`). Half its water's width is `widths[0]` at its first
 *  end and `widths[1]` at its last, and between, from one to the other, so every course to a square's middle is as
 *  wide there as the river through it (`RIVER_WIDTHS`); a mouth's is `widths[0]` but for its flare. `tu` and `tv` both
 *  0 make a pool, or, as `pond` says, a pond (`pondShore`), its widths its shore's furthest. Where the sea's beside
 *  it, `away` says which way its bow goes, so it keeps off the coast rather than leaving a sliver of land between
 *  (#2275): to its left (1), its right (-1), or none, with the sea either side (0); by the seed where it's not given.
 */
export const courseFrom = (
  x: number,
  y: number,
  tu: number,
  tv: number,
  {
    mouth = false,
    salt = 0,
    seed = 1,
    start = null,
    end = null,
    pond = false,
    widths: [first, last] = [RIVER_WIDTH, RIVER_WIDTH],
    away = null,
  }: {
    widths?: readonly [number, number];
    mouth?: boolean;
    salt?: number;
    seed?: number;
    start?: readonly [number, number] | null;
    end?: readonly [number, number] | null;
    pond?: boolean;
    away?: number | null;
  } = {}
): Course => {
  const length = Math.hypot(tu, tv),
    pool = length === 0,
    shore = pool && pond ? pondShore(x, y, seed) : null,
    seeded = (chance(x, y, seed, salt) * 2 - 1) * MEANDER,
    // Kept off the sea (`away`): as far as seeded, but to the side away from it, or none between two.
    bend = pool ? 0 : away === null ? seeded : Math.abs(seeded) * away,
    // Across the line between its ends, a unit, to its left.
    nu = pool ? 0 : -tv / length,
    nv = pool ? 0 : tu / length,
    // How fast it leaves the line going `way`: how far across the line it'd go over the line's whole length at that
    //  rate, the tangent of its angle off it (no more than `RIVER_TURN`) times the line's length.
    slope = (way: readonly [number, number] | null): number => {
      if (way === null || pool) {
        return 0;
      }

      const along = (way[0] * tu + way[1] * tv) / length,
        across = way[0] * nu + way[1] * nv,
        angle = Math.max(
          -RIVER_TURN,
          Math.min(RIVER_TURN, Math.atan2(across, along))
        );

      return Math.tan(angle) * length;
    },
    m0 = slope(start),
    m1 = slope(end),
    // Its bow, as little less than seeded as keeps it from curving tighter than `RIVER_RADIUS`.
    bow = pool ? 0 : bowOf(length, m0, m1, bend),
    points: number[] = [],
    widths: number[] = [];

  for (let step = 0; step <= STEPS; step++) {
    // Along the line from its first end to its last evenly, and across it 0 at both ends, leaving the first at `m0`
    //  and coming to the last at `m1` (`leaveAt`), and the bow, which is flat at both, so courses meeting at a square's
    //  middle go the same way there.
    const t = step / STEPS,
      side =
        m0 * leaveAt(t) -
        m1 * leaveAt(1 - t) +
        64 * bow * t ** 3 * (1 - t) ** 3;

    points.push(t * tu + side * nu, t * tv + side * nv);
    widths.push(
      shore !== null
        ? Math.max(...shore)
        : pool
        ? POOL_WIDTH
        : mouth
        ? mouthWidthAt(t, first)
        : first + (last - first) * t
    );
  }

  const bends = pool ? widths.map(() => 0) : bendsOf(points);

  // Wider round its bends, and more or less as its own (`WIDEN`), but at its ends.
  if (!pool && !mouth) {
    const phase = chance(x, y, seed, salt + 0x3d) * Math.PI * 2;

    widths.forEach((width, step) => {
      const t = step / STEPS;

      widths[step] =
        width *
        (1 +
          Math.sin(Math.PI * t) *
            (WIDEN.bend * sharpnessOf(bends[step]!) +
              WIDEN.wobble * Math.sin(Math.PI * 2 * t + phase)));
    });
  }

  // As far as any of it reaches, as wide as a river's always been where it's narrower (`RIVER_WIDTHS`), so what keeps
  //  off a river beside it (a route along its bank, `overlay/banks.ts`) is told of it as far off as ever.
  const cu = tu / 2,
    cv = tv / 2,
    furthest = Math.max(
      ...widths.map(
        (width, at) =>
          Math.hypot(
            (points[at * 2] ?? 0) - cu,
            (points[at * 2 + 1] ?? 0) - cv
          ) + Math.max(width, RIVER_WIDTH)
      )
    ),
    reach = furthest + FLOOR + BANK;

  return {
    points,
    widths,
    bends,
    levels: widths.map(() => 0),
    mouth,
    cu,
    cv,
    reach: reach * reach,
    pond: shore,
    spring: null,
    lone: [],
  };
};

/**
 * Where on `course` is nearest the point (`pu`, `pv`), from the middle of the square that made it: how far away it is,
 *  and how far along, as a point's place in its list (from 0 to `STEPS`, between points between them).
 */
export const nearestOn = (
  course: Course,
  pu: number,
  pv: number
): [distance: number, along: number] => {
  const { points } = course;
  let best = Infinity,
    along = 0;

  for (let step = 0; step < STEPS; step++) {
    const su = points[step * 2] ?? 0,
      sv = points[step * 2 + 1] ?? 0,
      du = (points[step * 2 + 2] ?? 0) - su,
      dv = (points[step * 2 + 3] ?? 0) - sv,
      length = du * du + dv * dv,
      t =
        length === 0
          ? 0
          : Math.max(
              0,
              Math.min(1, ((pu - su) * du + (pv - sv) * dv) / length)
            ),
      distance = Math.hypot(pu - su - du * t, pv - sv - dv * t);

    if (distance < best) {
      best = distance;
      along = step + t;
    }
  }

  return [best, along];
};

/** A value kept at each of a course's points, between them where `along` is (`nearestOn`). */
export const alongOf = (values: readonly number[], along: number): number => {
  const step = Math.min(STEPS - 1, Math.floor(along)),
    t = along - step;

  return (values[step] ?? 0) * (1 - t) + (values[step + 1] ?? 0) * t;
};

// How far from 0 at its nearest lone end (`Course#lone`) to 1 `over` points from it a point `along` `course` is,
//  smoothly; 1 with no lone end.
const fromLone = (course: Course, along: number, over: number): number =>
  course.lone.reduce(
    (least, end) => Math.min(least, smooth(Math.abs(along - end) / over)),
    1
  );

/**
 * How wide `course`'s water is either side `along` it (`nearestOn`): its width there (`Course#widths`), narrowing to
 *  its lone end, if it has one (`TAPER`).
 */
export const widthAlong = (course: Course, along: number): number =>
  alongOf(course.widths, along) *
  (TAPER.least + (1 - TAPER.least) * fromLone(course, along, TAPER.along));

/**
 * How far along a mouth, by its `levels`, its level first comes down to the sea's, between the two points either side:
 *  0 where it starts at the sea's level or under, all the way along where it never does.
 */
export const meetsSea = (levels: readonly number[]): number => {
  for (let step = 0; step < levels.length; step++) {
    const level = levels[step] ?? 0;

    if (level <= 0) {
      const before = levels[step - 1] ?? 0;

      return step === 0 ? 0 : step - 1 + before / (before - level);
    }
  }

  return levels.length - 1;
};

/**
 * Where a mouth's level comes down to the sea's for the last time (`meetsSea` past its last point over it), as a count
 *  of its points along: where a level dips under the sea's and comes back over it, where the land round it does, the
 *  dip's the river's still (#1528), its water and its bed (`cutBy`). At its start where it's never over it.
 */
export const leavesForSea = (levels: readonly number[]): number => {
  const over = levels.reduce((last, level, at) => (level > 0 ? at : last), -1);

  return over < 0 ? 0 : over + meetsSea(levels.slice(over));
};

// Each mouth's `leavesForSea`, by its levels, which are only ever replaced whole.
const leaving = new WeakMap<readonly number[], number>();

const leavesOf = (levels: readonly number[]): number => {
  let leaves = leaving.get(levels);

  if (leaves === undefined) {
    leaves = leavesForSea(levels);
    leaving.set(levels, leaves);
  }

  return leaves;
};

/**
 * A river's level under land as low as `low`: `MARGIN` under it, or, nearer the sea's level than twice that, under it
 *  by half as far as it is from the sea's level, so land over the sea's level keeps its river over it (at half its
 *  height), and land under it its river under it (at half as far again). Smoothly either side of the sea's level.
 */
export const underLand = (low: number): number =>
  low - Math.min(MARGIN, Math.abs(low) / 2);

/**
 * The bed of a river at `level`: `DEPTH` under it where there's room over the sea, and over the sea where its level is;
 *  at the sea's level, at it; under the sea's, as far under its level as its level is under the sea's, to `DEPTH`. Each
 *  smoothly into the next, so there's no step in the land where a river comes down to the sea.
 */
export const bedOf = (level: number): number =>
  level >= 0
    ? Math.max(level - DEPTH, level * 0.2)
    : level - Math.min(DEPTH, -level);

// Smoothly from 0 to 1 as `t` goes from 0 to 1.
const smooth = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));

  return clamped * clamped * (3 - 2 * clamped);
};

/**
 * How far along `course` the point (`pu`, `pv`) is, from the middle of the square that made it, as a point's place in
 *  its list (from 0 to `STEPS`), by where it falls on the straight line between its ends. A course's curve is drawn
 *  so each of its points falls on that line as far along as it is along the curve, so on the curve this is how far
 *  along it is; off it, unlike the nearest point on the curve, which jumps from one side of a bend to the other, it
 *  changes smoothly, so the level and width taken by it leave no step in the land.
 */
export const chordAlong = (course: Course, pu: number, pv: number): number => {
  const tu = course.points[STEPS * 2] ?? 0,
    tv = course.points[STEPS * 2 + 1] ?? 0,
    length = tu * tu + tv * tv;

  return length === 0
    ? 0
    : Math.max(0, Math.min(1, (pu * tu + pv * tv) / length)) * STEPS;
};

/**
 * Sand on the inside of a river's bends (#1906), where it slows and drops what it carries, as the outside's scoured
 *  (`WIDEN`): as much of `share` as the bend's sharp (`sharpnessOf`); across its water and out from its edge as far as `out`, times how much there is, so a sharp bend's is
 *  a wide bar of it and a gentle one's a strip; across its water from none at its middle line, and none at its ends,
 *  coming in over `ends` of its points.
 */
export const SAND = {
  from: 0.7,
  full: 1.5,
  share: 0.85,
  out: 0.16,
  ends: 1.5,
} as const;

/**
 * How sharp a bend `bend` sharp (`bendsOf`) is, for how much it's scoured (`WIDEN`) and sanded (`SAND`): none where it
 *  bends no more sharply than `SAND.from` of as sharply as `RIVER_RADIUS` (a straight run's seeded bow, `MEANDER`, or a
 *  gentle turn), all from `SAND.full` of it (a turn of a hex's two edges side by side, say), smoothly between.
 */
export const sharpnessOf = (bend: number): number =>
  smooth((Math.abs(bend) * RIVER_RADIUS - SAND.from) / (SAND.full - SAND.from));

/**
 * The land at (`pu`, `pv`), `height` high, as `course` cuts it, from the middle of the square that made it: down to
 *  its bed across its water and `FLOOR` past, then rising back over `BANK`. And how wet it is there, from 1 at the
 *  water's edge to 0 as the bank's halfway up; and how sandy, on the inside of a bend (`SAND`). Never higher than it
 *  was.
 */
export const cutBy = (
  course: Course,
  pu: number,
  pv: number,
  height: number
): [height: number, wet: number, sand: number] => {
  if ((pu - course.cu) ** 2 + (pv - course.cv) ** 2 >= course.reach) {
    return [height, 0, 0];
  }

  const [distance] = nearestOn(course, pu, pv),
    along = chordAlong(course, pu, pv),
    // A pond's as far out as its shore is that way round.
    width =
      course.pond === null
        ? widthAlong(course, along)
        : pondAt(course.pond, Math.atan2(pv, pu)),
    floor = bedWidthOf(width),
    // Damp round a spring (`SPRING`), as well as by its water.
    spring =
      course.spring === null
        ? 0
        : (() => {
            const [su, sv] = pointAlong(course, course.spring);

            return 1 - smooth(Math.hypot(pu - su, pv - sv) / SPRING.damp);
          })(),
    // Its banks as wet as a river's full width would leave them, where it narrows to an end too (`TAPER`), and damper
    //  still round a spring.
    banks =
      1 -
      smooth(
        (distance -
          (course.pond === null ? alongOf(course.widths, along) : width)) /
          (FLOOR + BANK / 2)
      ),
    wet = 1 - (1 - banks) * (1 - spring),
    sand = (() => {
      const bend = course.pond === null ? alongOf(course.bends, along) : 0,
        sharp = sharpnessOf(bend);

      if (sharp === 0) {
        return 0;
      }

      // Which way it runs there, from half a point before to half a point after, which turns smoothly round a bend, as
      //  the way each piece between two points runs doesn't.
      const [nu, nv] = pointAlong(course, along),
        [au, av] = pointAlong(course, Math.min(STEPS, along + 0.5)),
        [bu, bv] = pointAlong(course, Math.max(0, along - 0.5)),
        du = au - bu,
        dv = av - bv,
        length = Math.hypot(du, dv),
        // How far to the inside of the bend the point is from its middle line, across it, by how far along it is
        //  (`chordAlong`), which, unlike the nearest point, doesn't jump from one side of a bend to the other: to its left over 0, as a
        //  bend is, and the other way round where it bends right.
        inside =
          length === 0
            ? 0
            : ((du * (pv - nv) - dv * (pu - nu)) / length) * Math.sign(bend);

      // From none at its middle line to all at its water's edge, so there's no edge to it under the water; and none at
      //  its ends, a square's middle, past which which side's the inside's not told by the way it runs.
      return (
        SAND.share *
        sharp *
        smooth(inside / width) *
        smooth(Math.min(along, STEPS - along) / SAND.ends) *
        (1 - smooth((distance - width) / (SAND.out * sharp)))
      );
    })();

  if (distance >= floor + BANK) {
    return [height, spring, 0];
  }

  // A mouth's bed in a dip under the sea's level before it last comes down to it, at the sea's level, so the sea's
  //  surface isn't drawn there, over the river's water (`leavesForSea`).
  const level = alongOf(course.levels, along),
    bed = bedOf(
      course.mouth && level < 0 && along < leavesOf(course.levels) ? 0 : level
    );

  if (bed >= height) {
    return [height, wet, sand];
  }

  return [
    distance <= floor
      ? bed
      : bed + (height - bed) * smooth((distance - floor) / BANK),
    wet,
    sand,
  ];
};

/**
 * Where on `course` it is `along` (from 0 to `STEPS`), from the middle of the square that made it, and which way it runs
 *  there, not a unit long: (`u`, `v`, `du`, `dv`). A pool runs no way.
 */
export const pointAlong = (
  course: Course,
  along: number
): [u: number, v: number, du: number, dv: number] => {
  const { points } = course,
    step = Math.max(0, Math.min(STEPS - 1, Math.floor(along))),
    t = along - step,
    su = points[step * 2] ?? 0,
    sv = points[step * 2 + 1] ?? 0,
    eu = points[step * 2 + 2] ?? 0,
    ev = points[step * 2 + 3] ?? 0;

  return [su + (eu - su) * t, sv + (ev - sv) * t, eu - su, ev - sv];
};
