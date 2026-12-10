// Roads and railroads beside a river (docs/3d-renderer.md §5.3, #1541): where a route between two squares follows the
//  river that links them, it keeps to one bank, `BANK_ROOM` off its middle all the way, rather than lying along it on a
//  bridge; and where a river runs through a square's middle, its routes meet off it, on that bank, so they cross the
//  water only where they have to. Pure: the square's middle, its neighbours', its outline and the rivers through it
//  (`OverlayPlace`), so what's drawn, what's laid round it and the way units walk along it agree.

import { RiverPath } from '../terrain/relief';
import { BRIDGE, riverNear } from './overlayMesh';
import { RIVER_WIDTH, RIVER_WIDTHS } from '../terrain/rivers';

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
export const EASE = 0.5;

/** How far from its middle a square's routes may meet beside the rivers through it, at most. */
export const BANK_FURTHEST = 0.4;

/**
 * The places round a square's middle its routes may meet beside the rivers through it, as offsets from it: on rings
 *  from `BANK_ROOM` out to `BANK_FURTHEST`, each every 15° round from +`u`.
 */
export const JUNCTION_TRIED: readonly (readonly [number, number])[] =
  Array.from(
    { length: Math.round((BANK_FURTHEST - BANK_ROOM) / 0.02) + 1 },
    (_, ring) => BANK_ROOM + ring * 0.02
  ).flatMap((out) =>
    Array.from({ length: 24 }, (_, at): [number, number] => [
      Math.cos((at * Math.PI) / 12) * out,
      Math.sin((at * Math.PI) / 12) * out,
    ])
  );

// How many places along a bank are read for how near it is to where a square's routes might meet.
const NEAREST = 32;

// How far from where a square's routes meet a route beside a river joins its bank, at most: further, it's across the
//  river from it.
const JOIN = BANK_ROOM * 1.5;

/**
 * How far a route keeps off a river's water where it's beside it rather than crossing it: past where a bridge's deck
 *  reaches over the land beside the water (`BRIDGE.past`), with its ballast's edge, off a river `RIVER_WIDTH` wide.
 *  Worked out when it's asked for, as `overlayMesh.ts`, which has `BRIDGE`, loads this first.
 */
export const deckClear = (): number => RIVER_WIDTH + BRIDGE.past + 0.05;

// How many pieces a half's looked at in for whether it keeps off the water (`offTheRivers`).
const CLEAR_PIECES = 24;

/**
 * How far (`u`, `v`) is off `river`'s water, as though it were `RIVER_WIDTH` wide there: less where it's wider. A
 *  mouth's flare past the widest river, by its middle line, as it's no wider than it was; not a river's, widened round
 *  a bend (`WIDEN`), which a mouth's told from by `RiverPath#mouth`, where it's said.
 */
export const offTheWater = (river: RiverPath, u: number, v: number): number => {
  const [distance, width] = riverNear(river, u, v);

  return river.mouth !== false && width > RIVER_WIDTHS.widths.at(-1)! + 1e-9
    ? distance
    : distance - (Math.max(width, RIVER_WIDTH) - RIVER_WIDTH);
};

// Whether a half keeps `deckClear` off every river's water in the square as it eases from where the routes meet onto
//  its bank, over its first `EASE`: past that it's along the bank, off its own river's water wherever they meet.
const keepsOff = (
  place: BankPlace,
  half: { points: [number, number][] } | null
): boolean =>
  half === null ||
  half.points
    .slice(0, Math.ceil((half.points.length - 1) * EASE) + 1)
    .every(([u, v]) =>
      (place.rivers ?? []).every(
        (river) => offTheWater(river, u, v) >= deckClear()
      )
    );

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
  // Worked out an axis at a time, with no arrays made on the way: every bank asks for many of these.
  const steps = points.length - 1,
    at = Math.max(0, Math.min(steps, t * steps)),
    step = Math.min(steps - 1, Math.floor(at)),
    s = at - step,
    p0 = points[Math.max(0, Math.min(steps, step - 1))]!,
    p1 = points[Math.max(0, Math.min(steps, step))]!,
    p2 = points[Math.max(0, Math.min(steps, step + 1))]!,
    p3 = points[Math.max(0, Math.min(steps, step + 2))]!,
    pointOn = (axis: 0 | 1): number =>
      0.5 *
      (2 * p1[axis] +
        (-p0[axis] + p2[axis]) * s +
        (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * s * s +
        (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * s * s * s),
    wayOn = (axis: 0 | 1): number =>
      0.5 *
      (-p0[axis] +
        p2[axis] +
        2 * (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * s +
        3 * (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * s * s),
    wu = wayOn(0),
    wv = wayOn(1),
    size = Math.hypot(wu, wv);

  return {
    point: [pointOn(0), pointOn(1)],
    way: size === 0 ? [1, 0] : [wu / size, wv / size],
  };
};

// A point `BANK_ROOM` straight across a course from `t` along it, on its `side`, and the way the course runs there: on
//  the inside of a bend tighter than `BANK_ROOM`, these fold back on themselves.
const acrossFrom = (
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

/** How many pieces a bank's looked at in for where it folds (`bankOf`), and the course for how near it comes. */
const BANK_SAMPLES = 64;
const COURSE_SAMPLES = 256;

// Each course's banks, by its widths (kept for as long as the relief that made them), its shape from its first point
//  and side: where along it (`t`) the bank's kept, in order, dropping where it folds, as far from its first point. Its
//  points are made afresh for every square and copy of the world it's asked for at, so the same course comes back
//  wherever it's moved to; and widths can be shared by courses of another shape, so its shape's in the key too.
const banks = new WeakMap<
  RiverPath['widths'],
  Map<string, { t: number; offset: [number, number] }[]>
>();

// And by its points as they are, and side: what's asked for again and again for one course, as its bank's walked.
const placed = new WeakMap<
  RiverPath['points'],
  Map<number, { t: number; point: [number, number] }[]>
>();

// A course's bank on `side`, as `acrossFrom` has it at `BANK_SAMPLES` places along it, less any that come nearer the
//  course than `BANK_ROOM` (a little less, for how the curve's sampled) or that go back against the way it runs from
//  the last kept: where it folds round the inside of a tight bend.
const bankAlong = (
  course: RiverPath,
  side: number
): { t: number; point: [number, number] }[] => {
  const known = placed.get(course.points)?.get(side);

  if (known !== undefined) {
    return known;
  }

  const kept = bankShaped(course, side);

  placed.set(
    course.points,
    (placed.get(course.points) ?? new Map()).set(side, kept)
  );

  return kept;
};

const bankShaped = (
  course: RiverPath,
  side: number
): { t: number; point: [number, number] }[] => {
  const [ou, ov] = course.points[0]!,
    key = `${side}:${course.points
      .map(([u, v]) => `${(u - ou).toFixed(6)},${(v - ov).toFixed(6)}`)
      .join(';')}`,
    known = banks.get(course.widths)?.get(key);

  if (known !== undefined) {
    return known.map(({ t, offset: [u, v] }) => ({
      t,
      point: [ou + u, ov + v],
    }));
  }

  const line = Array.from(
      { length: COURSE_SAMPLES + 1 },
      (_, at) => alongCourse(course, at / COURSE_SAMPLES).point
    ),
    nearest = ([u, v]: readonly [number, number]) => {
      let best = Infinity;

      for (let at = 0; at < COURSE_SAMPLES; at++) {
        const [au, av] = line[at]!,
          [bu, bv] = line[at + 1]!,
          du = bu - au,
          dv = bv - av,
          length = du * du + dv * dv,
          f =
            length === 0
              ? 0
              : Math.max(
                  0,
                  Math.min(1, ((u - au) * du + (v - av) * dv) / length)
                );

        best = Math.min(best, Math.hypot(u - au - du * f, v - av - dv * f));
      }

      return best;
    },
    kept: { t: number; point: [number, number] }[] = [];

  for (let at = 0; at <= BANK_SAMPLES; at++) {
    const t = at / BANK_SAMPLES,
      { point, way } = acrossFrom(course, side, t),
      last = kept[kept.length - 1];

    if (
      // Its ends always: where the bank leaves a square's middle and comes to the next's.
      at === 0 ||
      at === BANK_SAMPLES ||
      (nearest(point) >= BANK_ROOM - 2e-3 &&
        (last === undefined ||
          (point[0] - last.point[0]) * way[0] +
            (point[1] - last.point[1]) * way[1] >
            0))
    ) {
      kept.push({ t, point });
    }
  }

  banks.set(
    course.widths,
    (banks.get(course.widths) ?? new Map()).set(
      key,
      kept.map(({ t, point: [u, v] }) => ({ t, offset: [u - ou, v - ov] }))
    )
  );

  return kept;
};

/**
 * A point `BANK_ROOM` across a course from `t` along it, on its `side`: 1 its left as its points run (seen from above,
 *  `v` growing south), -1 its right; and the way the course runs there. Round the inside of a bend tighter than
 *  `BANK_ROOM`, where straight across would fold back on itself, it cuts across the bend's inside instead, straight
 *  from where the bank's last clear of it to where it's next clear.
 */
export const onBank = (
  course: RiverPath,
  side: number,
  t: number
): { point: [number, number]; way: [number, number] } => {
  const kept = bankAlong(course, side),
    next = Math.max(
      1,
      kept.findIndex((each) => each.t >= t)
    ),
    after = kept[next] ?? kept[kept.length - 1]!,
    before = kept[next - 1]!,
    across = acrossFrom(course, side, t);

  // Between two that are side by side, none dropped between them: straight across, as it is.
  if (
    after.t - before.t <= 1 / BANK_SAMPLES + 1e-9 ||
    t <= before.t ||
    t >= after.t
  ) {
    return across;
  }

  const share = (t - before.t) / (after.t - before.t);

  return {
    point: [
      before.point[0] + (after.point[0] - before.point[0]) * share,
      before.point[1] + (after.point[1] - before.point[1]) * share,
    ],
    way: across.way,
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
 *  apart.
 */
const bankPoints = (
  bank: NonNullable<ReturnType<typeof bankOf>>
): [number, number][] =>
  Array.from(
    { length: NEAREST + 1 },
    (_, step) =>
      onBank(
        bank.course,
        bank.side,
        bank.from + ((bank.t - bank.from) * step) / NEAREST
      ).point
  );

/**
 * Where a route from where the square's routes meet (`from`) towards its neighbour `offset` away joins the bank it
 *  keeps to beside the river that links them (`bankOf`): where the bank's nearest, between the square's middle and
 *  the edge, of where it gets to going the way the bank runs on, not back against it round a bend (any, where none
 *  does), so it never doubles back; how far along the course that is (`start`), the way out from the river there
 *  and the way the bank runs on from there, units. None where no river links them, or where they meet is `JOIN` or more
 *  from it (across the river, as on a city's lot, where they meet at its middle), or across its water from it.
 */
export const bankStart = (
  place: BankPlace,
  offset: readonly [number, number],
  from: readonly [number, number]
): {
  bank: NonNullable<ReturnType<typeof bankOf>>;
  start: number;
  first: [number, number];
  out: [number, number];
  run: [number, number];
} | null => {
  const bank = bankOf(place, offset);

  if (bank === null) {
    return null;
  }

  const placed = bankPoints(bank),
    // Towards the edge, as the bank runs from each.
    onwards = bank.t >= bank.from ? 1 : -1,
    // Going its way: from `from`, not back against the way the bank runs on from it, round a bend.
    withIt = placed.map(([u, v], step) => {
      const { way } = alongCourse(
        bank.course,
        bank.from + ((bank.t - bank.from) * step) / NEAREST
      );

      return (
        (u - from[0]) * way[0] * onwards + (v - from[1]) * way[1] * onwards >= 0
      );
    }),
    nearestOf = (allowed: (step: number) => boolean) =>
      placed.reduce<number | null>(
        (best, [u, v], step) =>
          allowed(step) &&
          (best === null ||
            Math.hypot(u - from[0], v - from[1]) <
              Math.hypot(
                placed[best]![0] - from[0],
                placed[best]![1] - from[1]
              ))
            ? step
            : best,
        null
      ),
    nearest = nearestOf((step) => withIt[step]!) ?? nearestOf(() => true)!,
    start = bank.from + ((bank.t - bank.from) * nearest) / NEAREST,
    first = placed[nearest]!;

  // Too far, or across the river from where they meet: from the land on its other side, through its water (beside a
  //  mountain's peak, say, #1554). From in the water, at a pond's middle, it comes out onto its bank.
  const inWater = ([u, v]: readonly [number, number]) => {
    const [distance, width] = riverNear(bank.course, u, v);

    return distance < width;
  };

  if (
    Math.hypot(from[0] - first[0], from[1] - first[1]) >= JOIN ||
    (!inWater(from) &&
      Array.from({ length: 9 }, (_, step) => step / 8).some((t) =>
        inWater([
          from[0] + (first[0] - from[0]) * t,
          from[1] + (first[1] - from[1]) * t,
        ])
      ))
  ) {
    return null;
  }

  const [ru, rv] = alongCourse(bank.course, start).point,
    outAt = Math.hypot(first[0] - ru, first[1] - rv),
    { way } = alongCourse(bank.course, start),
    // Towards the edge, as the bank runs from there.
    onward = bank.t >= start ? 1 : -1;

  return {
    bank,
    start,
    first,
    out: [(first[0] - ru) / outAt, (first[1] - rv) / outAt],
    run: [way[0] * onward, way[1] * onward],
  };
};

/**
 * The way a route through the square leaves where its routes meet (`from`), `leaving` for its half towards `offset`
 *  and back to back with it for its half towards `other` (as `routeLeaving` pairs them), kept off the rivers they keep
 *  to the banks of (`bankStart`): its way towards either river taken out, so neither half swings into it before it
 *  comes back out to its bank. None, where what's left of it would start either half back the way its bank comes
 *  from, a hairpin: each half then eases onto its bank its own way. Worked out the same for either half, so the two
 *  agree.
 */
export const offTheRivers = (
  place: BankPlace,
  from: readonly [number, number],
  offset: readonly [number, number],
  other: readonly [number, number] | null,
  leaving: readonly [number, number]
): [number, number] | null => {
  // In the same order for either half, so both work it out the same.
  const swap =
      other !== null &&
      (other[0] < offset[0] ||
        (other[0] === offset[0] && other[1] < offset[1])),
    one = swap ? other! : offset,
    two = swap ? offset : other,
    sign = swap ? -1 : 1,
    starts = [
      { start: bankStart(place, one, from), sign: 1 },
      ...(two === null
        ? []
        : [{ start: bankStart(place, two, from), sign: -1 }]),
    ];
  let [u, v] = [leaving[0] * sign, leaving[1] * sign];

  // Each river's way out of it, twice round, so taking one out doesn't put the other back.
  for (let round = 0; round < 2; round++) {
    starts.forEach(({ start, sign: facing }) => {
      if (start === null) {
        return;
      }

      const towards = Math.min(
        0,
        (u * start.out[0] + v * start.out[1]) * facing
      );

      u -= towards * start.out[0] * facing;
      v -= towards * start.out[1] * facing;
    });
  }

  const size = Math.hypot(u, v);

  if (
    size < SAME ||
    starts.some(
      ({ start, sign: facing }) =>
        start !== null && (u * start.run[0] + v * start.run[1]) * facing < 0
    )
  ) {
    return null;
  }

  return [(u / size) * sign, (v / size) * sign];
};

/**
 * The half of a route from where the square's routes meet (`from`, on the ground) towards its neighbour `offset` away,
 *  beside the river that links them (`bankOf`): from where they meet onto the river's bank where it's nearest them
 *  (`bankStart`), so it never doubles back, eased onto it over its first `EASE`, then along it, `BANK_ROOM` off the
 *  river, to the edge; `pieces` long. It leaves where they meet going `leaving` (a unit), where that's given, as the
 *  way through the square it's half of does (`routeLeaving`, kept off the rivers, `offTheRivers`), so the two halves
 *  are one smooth curve; otherwise along the bank. None where no river links them, or where they meet is `JOIN` or more
 *  from it.
 */
export const bankHalf = (
  place: BankPlace,
  offset: readonly [number, number],
  from: readonly [number, number],
  pieces: number,
  leaving: readonly [number, number] | null = null
): { points: [number, number][]; ways: [number, number][] } | null => {
  const joined = bankStart(place, offset, from);

  if (joined === null) {
    return null;
  }

  const { bank, start, first } = joined,
    // The bank from where it's joined to the edge, at `BANK_SAMPLES` places, and how far along it each is: it's walked
    //  by length, as round the inside of a bend it creeps for a while along the course, then runs.
    walked = Array.from({ length: BANK_SAMPLES + 1 }, (_, at) =>
      at === 0
        ? first
        : onBank(
            bank.course,
            bank.side,
            start + ((bank.t - start) * at) / BANK_SAMPLES
          ).point
    ),
    lengths = walked.reduce<number[]>(
      (sums, [u, v], at) => [
        ...sums,
        at === 0
          ? 0
          : sums[at - 1]! +
            Math.hypot(u - walked[at - 1]![0], v - walked[at - 1]![1]),
      ],
      []
    ),
    total = lengths[BANK_SAMPLES]!,
    along = (share: number): [number, number] => {
      if (total === 0) {
        return walked[Math.round(share * BANK_SAMPLES)]!;
      }

      const length = share * total,
        next = Math.max(
          1,
          Math.min(
            BANK_SAMPLES,
            lengths.findIndex((each) => each >= length)
          )
        ),
        [au, av] = walked[next - 1]!,
        [bu, bv] = walked[next]!,
        piece = lengths[next]! - lengths[next - 1]!,
        f = piece === 0 ? 0 : (length - lengths[next - 1]!) / piece;

      return [au + (bu - au) * f, av + (bv - av) * f];
    },
    gapU = from[0] - first[0],
    gapV = from[1] - first[1],
    // How fast the bank runs at its start, by share, and the way it'd need to run to leave going `leaving` as fast:
    //  the difference, eased in and out over `EASE` (a cubic Hermite's first tangent), turns it that way.
    [nu, nv] = along(1 / pieces),
    runU = (nu - first[0]) * pieces,
    runV = (nv - first[1]) * pieces,
    run = Math.hypot(runU, runV),
    turnU = leaving === null ? 0 : (leaving[0] * run - runU) * EASE,
    turnV = leaving === null ? 0 : (leaving[1] * run - runV) * EASE,
    points = Array.from({ length: pieces + 1 }, (_, index) => {
      const share = index / pieces,
        [u, v] = along(share),
        x = share / EASE,
        // From where the routes meet onto the bank, smoothly: all of the gap at the start, none from `EASE` on.
        ease = x >= 1 ? 0 : (1 - x) ** 2 * (1 + 2 * x),
        // Leaving where they meet the way given, turning to run along the bank by `EASE`.
        turn = x >= 1 ? 0 : x * (1 - x) ** 2;

      return [
        u + gapU * ease + turnU * turn,
        v + gapV * ease + turnV * turn,
      ] as [number, number];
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

      // As the way through leaves where the routes meet, exactly, where it's given.
      if (index === 0 && leaving !== null) {
        return [leaving[0], leaving[1]];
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
 *  it (`ways`): of the places round the middle (`JUNCTION_TRIED`) a bank's width or more from every river through the
 *  square, the one nearest the furthest of the banks its routes beside a river keep to (`bankOf`), where it'd join
 *  it; of as near, the nearest the middle, then the nearest where the rest leave the square, halfway to their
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
    // A pool's or a pond's points are all at the middle.
    through.some(({ points }) =>
      points.every((point) => same(point, place.centre))
    )
  ) {
    return null;
  }

  const banks = ways.map((way) => bankOf(place, way)),
    // Each route beside a river's bank, from the middle to the edge.
    beside = banks.flatMap((bank) => (bank === null ? [] : [bankPoints(bank)])),
    rest = ways
      .filter((_, at) => banks[at] === null)
      .map((way) => {
        const [tu, tv] = place.toward(way);

        return [(cu + tu) / 2, (cv + tv) / 2] as const;
      }),
    nearest = (u: number, v: number) =>
      Math.min(...rivers.map((river) => riverNear(river, u, v)[0])),
    places = JUNCTION_TRIED.flatMap(([du, dv]) => {
      const point: [number, number] = [cu + du, cv + dv];

      return nearest(...point) < BANK_ROOM - 1e-9
        ? []
        : [
            {
              point,
              // How far it is from the furthest of the banks, where it'd join it (`bankHalf`): across a river from
              //  one, it's further than its width.
              gap: Math.round(
                beside.reduce(
                  (furthest, bank) =>
                    Math.max(
                      furthest,
                      Math.min(
                        ...bank.map(([u, v]) =>
                          Math.hypot(u - point[0], v - point[1])
                        )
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
    }).sort((a, b) => a.gap - b.gap || a.out - b.out || a.far - b.far),
    // How many of its routes beside a river don't ease from a place onto their banks keeping off the water as they do
    //  (#1554): from one past a bend in another river through the middle, they can cut across that.
    //  Counted only as far as `enough`: past that, it's no better than one already tried.
    wetFrom = (point: [number, number], enough: number): number => {
      let wet = 0;

      for (let at = 0; at < ways.length && wet < enough; at++) {
        if (banks[at] === null) {
          continue;
        }

        const half = bankHalf(place, ways[at]!, point, CLEAR_PIECES);

        if (half === null || !keepsOff(place, half)) {
          wet++;
        }
      }

      return wet;
    };
  // The first, in that order, from which they all do; or, where none does, the first from which the fewest don't.
  let chosen: [number, number] | undefined,
    fewest = Infinity;

  for (const { point } of places) {
    const wet = wetFrom(point, fewest);

    if (wet < fewest) {
      chosen = point;
      fewest = wet;
    }

    if (wet === 0) {
      break;
    }
  }

  return chosen === undefined ? null : [chosen[0] - cu, chosen[1] - cv];
};
