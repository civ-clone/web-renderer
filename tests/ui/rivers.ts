// Rivers on the 3D map's land (docs/3d-renderer.md §5.3, plan 3.3), on every grid:
//  - a course's shape: from one square's middle to the next's, bent a little, a mouth widening, a pool;
//  - how it cuts the land: down to its bed across its water and past, back up over its bank, never raising it;
//  - which squares a river joins: those across an edge with a river or water, seen, and nothing else;
//  - its level: under the land round it, and its bed over the sea's but where its level's at the sea's;
//  - the same across the world's seam;
//  - a square changed reshapes only the squares refresh says, and refreshed, the land's as if made afresh;
//  - their water: facing up, each drawn once, by one chunk even on a chunk's border, and its lift over the land as its
//    mesh draws it, exactly, everywhere, over hills and mountains too;
//  - white water: by how steeply the water falls where it is, alone, so the same wherever courses meet; none in Civ1's
//    valleys, some where Civ2's rivers fall from mountains;
//  - a mouth's share of the land, for the sea's foam: all of it across its water at the coast, falling smoothly up its
//    own square, none for a pond, and all but at its banks wherever its water gives way to the sea's surface.

import topologyFor, { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor, { GroundLayout } from '@civ-clone/ui-map-3d/layouts';
import createRelief, {
  ReliefMap,
  ReliefSource,
} from '@civ-clone/ui-map-3d/terrain/relief';
import {
  BANK,
  DEPTH,
  FLARE,
  FLOOR,
  MARGIN,
  MEANDER,
  MOST_WIDENED,
  MOUTH,
  POND,
  POOL_WIDTH,
  RIVER_SHARPEST,
  RIVER_SWAY,
  RIVER_TURN,
  RIVER_WIDTH,
  RIVER_WIDTHS,
  RIVER_RADIUS,
  SAND,
  STEPS,
  WIDEN,
  alongOf,
  bedOf,
  bedWidthOf,
  bendOf,
  leaveAt,
  chordAlong,
  courseFrom,
  cutBy,
  mouthWidthAt,
  nearestOn,
  pointAlong,
  pondAt,
  pondShore,
  riverWidthOf,
  sharpnessOf,
  underLand,
} from '@civ-clone/ui-map-3d/terrain/rivers';
import { leavingWay } from '@civ-clone/ui-map-3d/ways';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import generateWorld from '@civ-clone/ui-map-3d/debug/generateWorld';
import { latticeOf } from '@civ-clone/ui-map-3d/riverMaterial';
import {
  Ground,
  RAPIDS,
  RIVER_LIFT,
  RibbonMesh,
  WATER_REACH,
  deepAt,
  foamAt,
  meetsSea,
  leavesForSea,
  ribbonOf,
  toSeaAt,
  waterOf,
  MOUTH_REACH,
} from '@civ-clone/ui-map-3d/terrain/ribbons';
import {
  buildChunk,
  COAST_MOUTH,
  carriedBy,
  chunkGrid,
  coursesNear,
} from '@civ-clone/ui-map-3d/terrain/chunks';
import { cellHeight, splitsDown } from '@civ-clone/ui-map-3d/terrain/cells';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

const near = (a: number, b: number, within = 1e-9): boolean =>
  Math.abs(a - b) <= within;

// A course's shape: its ends at the two squares' middles, its middle bent off the line by no more than `MEANDER`, the
//  same every time, and each its own way.
{
  const course = courseFrom(3, 4, 1, 0, { seed: 7 }),
    again = courseFrom(3, 4, 1, 0, { seed: 7 }),
    others = [1, 2, 3, 4, 5, 6].map(
      (x) => courseFrom(x, 4, 1, 0, { seed: 7 }).points[(STEPS / 2) * 2 + 1]
    ),
    [middleU, middleV] = [
      course.points[(STEPS / 2) * 2]!,
      course.points[(STEPS / 2) * 2 + 1]!,
    ];

  expect(
    'a course runs from its square’s middle to its neighbour’s, its middle bent off the line by no more than the meander, the same every time, and each its own way',
    [
      course.points.slice(0, 2),
      course.points.slice(-2),
      course.points.length,
      near(middleU, 0.5),
      Math.abs(middleV) <= MEANDER + 1e-9,
      JSON.stringify(again) === JSON.stringify(course),
      new Set(others.map((v) => v!.toFixed(6))).size > 3,
      // As wide as a river at its ends, and between, wider or narrower as it bends and as its own (`WIDEN`).
      [course.widths[0], course.widths[STEPS]],
      course.widths.every(
        (width) =>
          width >= RIVER_WIDTH * (1 - WIDEN.wobble) - 1e-12 &&
          width <= RIVER_WIDTH * MOST_WIDENED + 1e-12
      ),
      course.mouth,
    ],
    [
      [0, 0],
      [1, 0],
      (STEPS + 1) * 2,
      true,
      true,
      true,
      true,
      [RIVER_WIDTH, RIVER_WIDTH],
      true,
      false,
    ]
  );

  const mouth = courseFrom(3, 4, 0, 1, { mouth: true }),
    pool = courseFrom(3, 4, 0, 0);

  // How much wider each point of the mouth is than the one before, to the coast, halfway.
  const widening = mouth.widths
    .slice(1, STEPS / 2 + 1)
    .map((width, at) => width - mouth.widths[at]!);

  expect(
    'a mouth is as wide as a river where it starts, opens out like a trumpet, wider and wider, to `FLARE.coast` times as wide at the coast, halfway, its widest (`MOUTH`), and past it, under the sea, narrows back to a river’s width by `FLARE.back` of the way; a pool is round its square’s middle',
    [
      mouth.mouth,
      mouth.widths[0],
      widening.every((step, at) => step > (widening[at - 1] ?? 0)),
      near(mouth.widths[STEPS / 2]!, RIVER_WIDTH * FLARE.coast),
      mouth.widths
        .slice(STEPS / 2 + 1, FLARE.back * STEPS + 1)
        .every((width, at) => width < mouth.widths[STEPS / 2 + at]!),
      mouth.widths
        .slice(FLARE.back * STEPS)
        .every((width) => width === RIVER_WIDTH),
      Math.max(...mouth.widths) <= RIVER_WIDTH * MOUTH + 1e-12,
      pool.points.every((n) => n === 0),
      pool.widths.every((w) => w === POOL_WIDTH),
    ],
    [true, RIVER_WIDTH, true, true, true, true, true, true, true]
  );

  expect(
    'how far along and how far from a course a point is',
    [
      nearestOn(courseFrom(0, 0, 1, 0, { seed: 3 }), -0.3, 0)[1],
      Number(nearestOn(pool, 0.3, 0.4)[0].toFixed(9)),
      alongOf([0, 1, 2, 3, 4, 5, 6, 7, 8], 2.5),
      alongOf([0, 1, 2, 3, 4, 5, 6, 7, 8], STEPS),
    ],
    [0, 0.5, 2.5, 8]
  );
}

// A pond (#1509): its shore round its square's middle, lobed its own way, between the least and as far as its wobble
//  takes it; read between its points and all the way round; a course of it as wide as its shore's furthest, and a pool
//  without it, or a river; and the land cut to its bed as far out as its shore is that way round, rising back past it.
{
  const shore = pondShore(3, 4, 1),
    pond = courseFrom(3, 4, 0, 0, { pond: true }),
    turn = (Math.PI * 2) / POND.sides,
    halfway = pondAt(shore, turn / 2),
    widest = shore.indexOf(Math.max(...shore)),
    narrowest = shore.indexOf(Math.min(...shore)),
    // Past the narrowest way's bed, short of the widest's.
    between = (Math.max(...shore) + Math.min(...shore)) / 2 + FLOOR,
    cutAt = (side: number, out: number) =>
      cutBy(
        pond,
        Math.cos(side * turn) * out,
        Math.sin(side * turn) * out,
        0.1
      )[0];

  pond.levels = pond.widths.map(() => 0.05);

  expect(
    'a pond’s shore is lobed round its square’s middle, its own way, between the least and its wobble; read between its points and all the way round; its course as wide as its shore’s furthest; a pool without it, and no pond on a river',
    [
      shore.length === POND.sides,
      shore.every(
        (out) =>
          out >= POND.least - 1e-12 &&
          out <= POND.radius * (1 + POND.wobble) + 1e-12
      ),
      Math.max(...shore) - Math.min(...shore) > POND.radius * POND.wobble * 0.5,
      JSON.stringify(shore) === JSON.stringify(pondShore(3, 4, 1)),
      JSON.stringify(shore) !== JSON.stringify(pondShore(4, 3, 1)),
      near(pondAt(shore, 0), shore[0]!),
      near(pondAt(shore, turn), shore[1]!),
      near(halfway, (shore[0]! + shore[1]!) / 2),
      near(pondAt(shore, Math.PI * 2 + 0.3), pondAt(shore, 0.3)),
      near(pondAt(shore, -0.3), pondAt(shore, Math.PI * 2 - 0.3)),
      JSON.stringify(pond.pond) === JSON.stringify(shore),
      pond.widths.every((width) => width === Math.max(...shore)),
      courseFrom(3, 4, 0, 0).pond,
      courseFrom(3, 4, 0, 1, { pond: true }).pond,
    ],
    [
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      null,
      null,
    ]
  );

  expect(
    'a pond’s land is cut to its bed out to its shore and past it as far as its bed, as far as its shore is that way round, and rises back over its bank',
    [
      near(cutAt(widest, between), bedOf(0.05)),
      cutAt(narrowest, between) > bedOf(0.05) + 1e-6,
      cutAt(narrowest, between) < 0.1,
      near(cutAt(narrowest, Math.min(...shore) + FLOOR + BANK + 0.01), 0.1),
    ],
    [true, true, true, true]
  );
}

// A course given the ways it leaves and comes to its ends (#1497): along the line between them evenly, so `chordAlong`
//  is how far along it each point is; off it to the side each way leans, at its first end and before its last; no
//  further either way than `RIVER_TURN` lets it, however far a way leans; and never further off the line than `bendOf`
//  says, however its ends lean and it bows.
{
  const way = (angle: number): [number, number] => [
      Math.cos(angle),
      Math.sin(angle),
    ],
    course = courseFrom(0, 0, 1, 0, {
      seed: 3,
      start: way(0.5),
      end: way(-0.4),
    }),
    at = (step: number) => course.points.slice(step * 2, step * 2 + 2),
    // How much further off the line the point after an end is for leaning `angle` there than for leaning none, on a
    //  course `length` long, as a share of that length: the term for that end alone, the angle's tangent times
    //  `leaveAt` at t = 1 / STEPS from the end, and the other way round at the last end, as it comes to it. Two long,
    //  so its seeded bow's cut no differently for leaning (`RIVER_RADIUS`).
    lean = (angle: number, last = false, length = 2) => {
      const off = (leaning: number) =>
        courseFrom(0, 0, length, 0, {
          seed: 3,
          [last ? 'end' : 'start']: way(leaning),
        }).points[last ? (STEPS - 1) * 2 + 1 : 3]!;

      return (
        (off(angle) - off(0)) / length / leaveAt(1 / STEPS) / (last ? -1 : 1)
      );
    },
    leaning = (angle: number) =>
      courseFrom(0, 0, 1, 0, { seed: 3, start: way(angle) }).points,
    same = (one: number[], other: number[]) =>
      one.every((n, at) => near(n, other[at]!)),
    furthest = Math.max(
      ...Array.from({ length: 200 }, (_, n) => {
        const { points } = courseFrom(n, 2, 1, 0, {
          seed: 5,
          start: way((((n * 37) % 100) / 50 - 1) * 1.3),
          end: way((((n * 61) % 100) / 50 - 1) * 1.3),
        });

        return Math.max(
          ...points.filter((_, at) => at % 2 === 1).map(Math.abs)
        );
      })
    );

  expect(
    'a course leaves and comes to its ends the ways it’s given, evenly along the line between them, no more than its turn off it, and no further off it than its bend',
    [
      course.points.every(
        (n, at) =>
          at % 2 === 1 ||
          (near(n, at / 2 / STEPS) && near(chordAlong(course, n, 0.3), at / 2))
      ),
      at(1)[1]! > 0,
      at(STEPS - 1)[1]! > 0,
      [
        lean(0.5),
        lean(-0.3),
        lean(0.4, true),
        lean(-0.2, true),
        lean(0.3, false, 3),
        lean(0.3, true, 3),
      ].every((n, at) =>
        near(n, Math.tan([0.5, -0.3, 0.4, -0.2, 0.3, 0.3][at]!))
      ),
      same(leaning(1.4), leaning(RIVER_TURN)),
      !same(leaning(RIVER_TURN), leaning(RIVER_TURN - 0.1)),
      furthest <= bendOf(1) + 1e-9,
      furthest > bendOf(1) * 0.6,
    ],
    [true, true, true, true, true, true, true, true]
  );
}

// A course beside the sea keeps its bow off it (#2275): to the side it's told, as far as it would have bowed by its seed,
//  whichever way that was; not at all with the sea either side; by its seed where it's not told.
{
  const sides = (away: number | null) =>
      Array.from({ length: 40 }, (_, n) =>
        courseFrom(n, 3, 1, 0, { seed: 7, away }).points.filter(
          (_, at) => at % 2 === 1
        )
      ),
    seeded = sides(null),
    most = (each: number[][]) =>
      each.map((side) =>
        side.reduce((far, n) => (Math.abs(n) > Math.abs(far) ? n : far), 0)
      );

  expect(
    'a course beside the sea bows away from it, as far as by its seed, and not at all with the sea either side',
    [
      sides(1).every((side) => side.every((n) => n >= -1e-12)),
      sides(-1).every((side) => side.every((n) => n <= 1e-12)),
      sides(0).every((side) => side.every((n) => Math.abs(n) < 1e-12)),
      most(sides(1)).every((n, at) => near(n, Math.abs(most(seeded)[at]!))),
      seeded.some((side) => side.some((n) => n < 0)) &&
        seeded.some((side) => side.some((n) => n > 0)),
    ],
    [true, true, true, true, true]
  );
}

// A river's way through a square, given how far it may turn off each way (`RIVER_TURN`): round a hex's sharpest corner,
//  its two edges side by side (`RIVER_SHARPEST`, #2275), each of its two ways leaves the middle within it of its own
//  way, back to back, however it's swayed, where without it, some sway further; and straight on, it sways as far as
//  `RIVER_SWAY`. A road doesn't go round that corner (a right angle's its sharpest), and a river round a square's
//  sharpest, 45°, doesn't either.
{
  const placeOf = (seed: number) => ({
      centre: [0, 0] as const,
      toward: ([du, dv]: readonly [number, number]) => [du, dv] as const,
      seed,
    }),
    corner: [number, number][] = [
      [1, 0],
      [Math.cos(Math.PI / 3), Math.sin(Math.PI / 3)],
    ],
    straight: [number, number][] = [
      [1, 0],
      [-1, 0],
    ],
    off = (ways: [number, number][], turn: number | undefined, seed: number) =>
      ways.map((own) => {
        const [lu, lv] = leavingWay(placeOf(seed), own, ways, {
          sway: RIVER_SWAY,
          turn,
          sharpest: RIVER_SHARPEST,
        })!;

        return [Math.acos(Math.min(1, lu * own[0] + lv * own[1])), lu, lv];
      }),
    seeds = Array.from({ length: 60 }, (_, seed) => seed * 7919 + 1),
    turned = seeds.map((seed) => off(corner, RIVER_TURN, seed)),
    free = seeds.map((seed) => off(corner, undefined, seed)),
    swayed = Math.max(
      ...seeds.map((seed) => off(straight, RIVER_TURN, seed)[0]![0]!)
    );

  expect(
    'a river round a corner leaves each way no more than its turn off it, back to back; with no turn, further; straight on, swayed as far as its sway',
    [
      turned.every(
        ([a, b]) =>
          a![0]! <= RIVER_TURN + 1e-9 &&
          b![0]! <= RIVER_TURN + 1e-9 &&
          near(a![1]! + b![1]!, 0) &&
          near(a![2]! + b![2]!, 0)
      ),
      free.some(([a, b]) => Math.max(a![0]!, b![0]!) > RIVER_TURN + 0.05),
      swayed <= RIVER_SWAY + 1e-9 && swayed > RIVER_SWAY * 0.8,
      leavingWay(placeOf(1), corner[0]!, corner, { sway: RIVER_SWAY }),
      leavingWay(
        placeOf(1),
        [1, 0],
        [
          [1, 0],
          [Math.SQRT1_2, Math.SQRT1_2],
        ],
        {
          sway: RIVER_SWAY,
          sharpest: RIVER_SHARPEST,
        }
      ),
    ],
    [true, true, true, null, null]
  );
}

// How a course cuts the land: down to its bed across its water and `FLOOR` past, rising back over `BANK`; never above
//  what it was; wet at the water, dry past the bank. Its bed under its level, but over the sea's where its level is.
{
  const course = courseFrom(0, 0, 1, 0, { seed: 1 });

  course.levels = course.widths.map(() => 0.02);

  const bed = bedOf(0.02),
    [pu, pv] = [course.points[8]!, course.points[9]!],
    // Straight across the course where it's a point: it runs along `u` there, near enough.
    across = (by: number) => cutBy(course, pu, pv + by, 0.05),
    floorEdge = across(RIVER_WIDTH + FLOOR - 0.001),
    bankMiddle = across(RIVER_WIDTH + FLOOR + BANK / 2),
    pastBank = across(RIVER_WIDTH + FLOOR + BANK + 0.01);

  expect(
    'a river cuts the land down to its bed across its water and past it, rising back over its bank, wet at the water and dry past the bank',
    [
      across(0)[0] === bed,
      across(0)[1],
      floorEdge[0] === bed,
      bankMiddle[0] > bed && bankMiddle[0] < 0.05,
      pastBank,
      cutBy(course, pu, pv, 0.001),
    ],
    [true, 1, true, true, [0.05, 0, 0], [0.001, 1, 0]]
  );

  expect(
    'its bed is under its level, but over the sea where its level is; at the sea’s level, at it; under the sea’s, under its level by as far again, to the depth, smoothly',
    [
      bedOf(0.02) < 0.02 && bedOf(0.02) > 0,
      bedOf(0.001) > 0 && bedOf(0.001) < 0.001,
      near(bedOf(0.02), 0.02 - DEPTH),
      bedOf(0),
      bedOf(-0.001),
      near(bedOf(-0.01), -0.01 - DEPTH),
      // No step either side of the sea's level, nor where the bed's as deep as it goes.
      [
        1e-9,
        -1e-9,
        DEPTH * 1.25 + 1e-9,
        DEPTH * 1.25 - 1e-9,
        -DEPTH + 1e-9,
        -DEPTH - 1e-9,
      ].every(
        (level, at, all) =>
          at % 2 === 1 || Math.abs(bedOf(level) - bedOf(all[at + 1]!)) < 1e-8
      ),
    ],
    [true, true, true, 0, -0.002, true, true]
  );

  expect(
    'a river’s level is the margin under the land round it, but nearer the sea’s level than twice that, under it by half as far as it is from the sea’s level: over the sea where the land is, under it where it isn’t, smoothly',
    [
      near(underLand(0.02), 0.02 - MARGIN),
      near(underLand(0.002), 0.001),
      underLand(0.0001) > 0,
      near(underLand(-0.002), -0.003),
      near(underLand(-0.02), -0.02 - MARGIN),
      underLand(0),
      [
        1e-9,
        -1e-9,
        MARGIN * 2 + 1e-9,
        MARGIN * 2 - 1e-9,
        -MARGIN * 2 + 1e-9,
        -MARGIN * 2 - 1e-9,
      ].every(
        (low, at, all) =>
          at % 2 === 1 ||
          Math.abs(underLand(low) - underLand(all[at + 1]!)) < 1e-8
      ),
    ],
    [true, true, true, true, true, 0, true]
  );
}

// Each triangle of `mesh`, by its points' (`u`, `v`): whether it faces up, anticlockwise seen from above with `v` south,
//  as the land's do.
const facingUp = (mesh: {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}): boolean => {
  const { positions, indices } = mesh;

  for (let at = 0; at < indices.length; at += 3) {
    const [a, b, c] = [indices[at]!, indices[at + 1]!, indices[at + 2]!],
      cross =
        (positions[b * 3]! - positions[a * 3]!) *
          (positions[c * 3 + 2]! - positions[a * 3 + 2]!) -
        (positions[b * 3 + 2]! - positions[a * 3 + 2]!) *
          (positions[c * 3]! - positions[a * 3]!);

    if (!(cross < 0)) {
      return false;
    }
  }

  return true;
};

// The area of `mesh`'s triangles, seen from above.
const flatArea = (mesh: {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}) => {
  let sum = 0;

  for (let at = 0; at < mesh.indices.length; at += 3) {
    const [a, b, c] = [
      mesh.indices[at]!,
      mesh.indices[at + 1]!,
      mesh.indices[at + 2]!,
    ];

    sum +=
      Math.abs(
        (mesh.positions[b * 3]! - mesh.positions[a * 3]!) *
          (mesh.positions[c * 3 + 2]! - mesh.positions[a * 3 + 2]!) -
          (mesh.positions[b * 3 + 2]! - mesh.positions[a * 3 + 2]!) *
            (mesh.positions[c * 3]! - mesh.positions[a * 3]!)
      ) / 2;
  }

  return sum;
};

// The water (`ribbons.ts`): a strip along a course as wide as its water, with a disc at each end where it joins others,
//  laid on the land as it's drawn, `RIVER_LIFT` over it, but never under the sea's level; a mouth's as far as the sea,
//  with none at its end in the sea; none where it's all under the sea's level; a pool a disc. On land whose mesh is
//  creased, cut along its cells and their diagonals, so it's exactly its lift over it everywhere.
{
  const course = courseFrom(0, 0, 1, 0, { seed: 5 }),
    mouth = courseFrom(0, 0, 0, 1, { mouth: true }),
    pool = courseFrom(0, 0, 0, 0),
    sunk = courseFrom(0, 0, 1, 0, { seed: 5 }),
    // Land too coarse to cut the water at all, unless asked: its lines a million apart, the water well clear of them.
    flat: Ground = { at: () => 0.01, spacingU: 1e6, spacingV: 1e6 },
    drawn = (each: typeof course, u = 3, v = 4, ground = flat): RibbonMesh => {
      const into: RibbonMesh = {
        positions: [],
        indices: [],
        foam: [],
        deep: [],
        toSea: [],
        land: [],
        flow: [],
      };

      ribbonOf(each, u, v, into, ground);

      return into;
    },
    heights = (mesh: RibbonMesh) =>
      [
        ...new Set(
          mesh.positions
            .filter((_, at) => at % 3 === 1)
            .map((n) => Number(n.toFixed(9)))
        ),
      ].sort();

  course.levels = course.widths.map(() => 0.02);
  // Down from over the sea's level to it at the coast, halfway, and under it on into the sea.
  mouth.levels = mouth.widths.map((_, step) => 0.02 - step * 0.005);
  pool.levels = pool.widths.map(() => 0.01);
  sunk.levels = sunk.widths.map(() => -0.001);

  // Up from under the sea's level, as a course from a square by the coast does: from the point before it's over it,
  //  with no disc at the end under it.
  const rising = courseFrom(0, 0, 1, 0, { seed: 5 }),
    // A mouth all over the sea's level, as none is: still no disc at its end in the sea.
    high = courseFrom(0, 0, 0, 1, { mouth: true });

  rising.levels = rising.widths.map((_, step) => -0.0125 + step * 0.005);
  high.levels = high.widths.map(() => 0.01);

  // A row at each of its points: its left edge, its middle and its right, across the way it runs there (from half a
  //  point before to half a point after); and each disc's 12 points round its middle, which is its end's row's.
  const rows = STEPS + 1,
    strip = drawn(course, 3, 4),
    pointOf = (mesh: RibbonMesh, u: number, v: number): number =>
      Array.from({ length: mesh.positions.length / 3 }, (_, at) => at).find(
        (at) =>
          near(mesh.positions[at * 3]!, u) &&
          near(mesh.positions[at * 3 + 2]!, v)
      ) ?? -1,
    across = Array.from({ length: rows }, (_, row) => {
      const [pu, pv] = pointAlong(course, row),
        [bu, bv] = pointAlong(course, Math.max(0, row - 0.5)),
        [au, av] = pointAlong(course, Math.min(STEPS, row + 0.5)),
        length = Math.hypot(au - bu, av - bv),
        lu = ((av - bv) / length) * course.widths[row]!,
        lv = (-(au - bu) / length) * course.widths[row]!;

      return [
        pointOf(strip, 3 + pu + lu, 4 + pv + lv),
        pointOf(strip, 3 + pu, 4 + pv),
        pointOf(strip, 3 + pu - lu, 4 + pv - lv),
      ];
    });

  expect(
    'the water along a course: a strip as wide as its water, its middle on the course, a disc at each end, facing up, its lift over the land, but never under the sea’s level; and each point with the land’s height under it, as it’s drawn, even where its water’s held at the sea’s level (`land`, for the sea’s surface over it)',
    [
      strip.positions.length / 3,
      strip.indices.length / 3,
      heights(strip),
      across.every((row) => row.every((at) => at >= 0)),
      facingUp(strip),
      heights(drawn(course, 3, 4, { ...flat, at: () => -0.01 })),
      [...new Set(strip.land)],
      [...new Set(drawn(course, 3, 4, { ...flat, at: () => -0.01 }).land)],
    ],
    [
      // Each disc's points round it, and each row's three.
      12 * 2 + rows * 3,
      // Each disc a fan of 12, and each section two sides of two triangles.
      12 * 2 + (rows - 1) * 4,
      [0.01 + RIVER_LIFT],
      true,
      true,
      [0],
      [0.01],
      [-0.01],
    ]
  );

  expect(
    'a mouth’s water runs to the coast, a point past its last over the sea’s level, with no disc in the sea; none where it’s all under the sea’s level; a pool’s a disc; one coming up from under the sea’s level runs from the point before it does, with no disc at its end under it; a mouth all over the sea’s level has no disc in the sea',
    [
      drawn(mouth).positions.length / 3,
      facingUp(drawn(mouth)),
      drawn(sunk).positions.length,
      drawn(pool).positions.length / 3,
      facingUp(drawn(pool)),
      drawn(rising).positions.length / 3,
      drawn(high).positions.length / 3,
    ],
    [
      // Its start's disc, and its points to the coast, halfway, a point past its last over the sea's level.
      12 + 5 * 3,
      true,
      0,
      // A pool's disc, round its middle.
      12 + 1,
      true,
      // Its points over the sea's level, from 3 along, and the one before; its end's disc.
      12 + 7 * 3,
      12 + rows * 3,
    ]
  );

  // Where a mouth's level comes down to the sea's (`meetsSea`), between its points; and its water, past the coast,
  //  runs on down its channel under the sea's surface, where it's not drawn, rather than lying on the sea as a river's
  //  does.
  {
    // The land falling away under the sea from halfway, as at a coast.
    const coast: Ground = { ...flat, at: (_, v) => 0.01 - (v - 4) * 0.05 },
      under = drawn(mouth, 3, 4, coast),
      // A mouth from a square at the sea's level or under: the sea's its water all the way.
      sunkMouth = courseFrom(0, 0, 0, 1, { mouth: true }),
      lowest = (mesh: RibbonMesh) =>
        Math.min(...mesh.positions.filter((_, at) => at % 3 === 1));

    sunkMouth.levels = sunkMouth.widths.map(() => -0.001);

    // On land that stays over the sea past the coast, as hills' do, a mouth whose level comes down slowly past it, as
    //  relief's do (`DEPTH` a quarter a point): its water past where its level meets the sea's goes under the sea's
    //  surface with it, not its lift over the land, so none of it's left lying a little over the sea.
    const slow = courseFrom(0, 0, 0, 1, { mouth: true });

    slow.levels = [
      0.009, 0.007, 0.005, 0.003, 0.001, -0.001, -0.002, -0.003, -0.004,
    ];

    // One whose level dips under the sea's and comes back over it, as it can where the land round it does (none does on
    //  the debug page's worlds): drawn on to a point past its last over it, at its lift over the land where it's over
    //  it again.
    const dipping = courseFrom(0, 0, 0, 1, { mouth: true });

    dipping.levels = [
      0.009, -0.001, 0.003, 0.003, 0.003, -0.002, -0.003, -0.004, -0.005,
    ];

    const dipped = drawn(dipping),
      // Its points where its level's over the sea's again, at its third and fourth, by where they fall along it.
      again = Array.from({ length: dipped.positions.length / 3 }, (_, at) => at)
        .filter((at) => {
          const along = nearestOn(
            dipping,
            dipped.positions[at * 3]! - 3,
            dipped.positions[at * 3 + 2]! - 4
          )[1];

          return along >= 2.5 && along <= 4;
        })
        .map((at) => dipped.positions[at * 3 + 1]!);

    // And its points in the dip, round its second, lifted over the land as the rest of the river is, not held under
    //  the sea's surface, which would show through mid-river (#1528).
    const dip = Array.from(
      { length: dipped.positions.length / 3 },
      (_, at) => at
    )
      .filter((at) => {
        const along = nearestOn(
          dipping,
          dipped.positions[at * 3]! - 3,
          dipped.positions[at * 3 + 2]! - 4
        )[1];

        return along >= 0.95 && along <= 1.5;
      })
      .map((at) => dipped.positions[at * 3 + 1]!);

    const slowly = drawn(slow),
      slowMeets = meetsSea(slow.levels),
      pastMeets = Array.from(
        { length: slowly.positions.length / 3 },
        (_, at) => at
      ).map((at) => [
        nearestOn(
          slow,
          slowly.positions[at * 3]! - 3,
          slowly.positions[at * 3 + 2]! - 4
        )[1] > slowMeets,
        slowly.positions[at * 3 + 1]!,
      ]) as [boolean, number][];

    expect(
      'a mouth meets the sea between its points, where its level comes down to the sea’s; at its start, where it starts at the sea’s level or under, and has no water of its own; never, where it never does; its water under the sea’s surface past the coast, its lift over the land; a river’s never under it',
      [
        drawn(sunkMouth).positions.length,
        meetsSea([0.009, 0.006, 0.002, -0.006, -0.01]),
        meetsSea([0.02, 0.01, 0]),
        meetsSea([0, -0.01]),
        meetsSea([-0.01, 0.01]),
        meetsSea([0.03, 0.02, 0.01]),
        lowest(under) < 0,
        under.positions.every(
          (y, at) =>
            at % 3 !== 1 ||
            near(
              y,
              coast.at(under.positions[at - 1]!, under.positions[at + 1]!) +
                RIVER_LIFT
            )
        ),
        lowest(drawn(course, 3, 4, coast)) >= 0,
        pastMeets.some(([past]) => past),
        pastMeets.every(([past, y]) =>
          past ? y <= 0 : near(y, 0.01 + RIVER_LIFT)
        ),
        again.length > 0 && again.every((y) => near(y, 0.01 + RIVER_LIFT)),
        dip.length > 0 && dip.every((y) => near(y, 0.01 + RIVER_LIFT)),
        leavesForSea(dipping.levels),
        // Its bed in the dip at the sea's level, not under it, where the sea's surface would be drawn, and past where it
        //  last comes down to it, under it, as a mouth's is.
        cutBy(dipping, dipping.points[2]!, dipping.points[3]!, 0.01)[0],
        cutBy(dipping, dipping.points[12]!, dipping.points[13]!, 0.01)[0] < 0,
        leavesForSea([-0.01, -0.02]),
        leavesForSea([0.03, 0.02, 0.01]),
      ],
      [
        0,
        2.25,
        2,
        0,
        0,
        2,
        true,
        true,
        true,
        true,
        true,
        true,
        true,
        4 + 0.003 / 0.005,
        0,
        true,
        0,
        2,
      ]
    );
  }

  // How far into the water each point is (`deepAt`): all the way down a course's middle, none at its banks, between
  //  by how far it is from its middle; a pool's and a pond's from their middle to their edge.
  {
    const deepOf = (mesh: RibbonMesh, at: number) => mesh.deep[at]!,
      pond = courseFrom(0, 0, 0, 0, { pond: true }),
      pool2 = courseFrom(0, 0, 0, 0);

    pond.levels = pond.widths.map(() => 0.01);
    pool2.levels = pool2.widths.map(() => 0.01);

    const ponded = drawn(pond),
      pooled = drawn(pool2),
      // Each point's share of the way from its middle to its shore or edge, against how deep it is.
      outOf = (mesh: RibbonMesh, edge: (angle: number) => number) =>
        Array.from({ length: mesh.positions.length / 3 }, (_, at) => {
          const pu = mesh.positions[at * 3]! - 3,
            pv = mesh.positions[at * 3 + 2]! - 4;

          return near(
            mesh.deep[at]!,
            1 - Math.hypot(pu, pv) / edge(Math.atan2(pv, pu))
          );
        });

    expect(
      'how far into the water each point is: all the way down a course’s middle, none at its banks, from 0 to 1; a pond’s and a pool’s from their middle out',
      [
        strip.deep.length === strip.positions.length / 3,
        across.every(([, middle]) => near(deepOf(strip, middle!), 1)),
        across.every(
          ([left, , right]) =>
            deepOf(strip, left!) < 0.15 && deepOf(strip, right!) < 0.15
        ),
        strip.deep.every((deep) => deep >= 0 && deep <= 1),
        outOf(ponded, (angle) => pondAt(pond.pond!, angle)).every(Boolean),
        outOf(pooled, () => pool2.widths[0]!).every(Boolean),
      ],
      [true, true, true, true, true, true]
    );
  }

  // How much a mouth's water is the sea's (`toSeaAt`): none up a river; on a mouth, none at its start, where the river
  //  it carries on from meets it, however low it starts (Civ1's start a hundredth over the sea's), more as its level
  //  comes down to the sea's, and all of it from there. In its mesh, too: rising along its middle.
  {
    const along = (each: typeof course, at: number) => {
        const [pu, pv] = pointAlong(each, at);

        return toSeaAt(each, 3, 4, 3 + pu, 4 + pv);
      },
      sharesOf = (start: number, dips = false) => {
        const falling = courseFrom(0, 0, 0, 1, { mouth: true });

        // Down from `start` to the sea's level 4 along, and under it after; or, dipping, down near the sea's and up
        //  again on the way, as high as the straight fall a point before it, so both meet the sea's level at once.
        falling.levels = falling.widths.map((_, step) =>
          step >= 4
            ? -0.001 * (step - 3)
            : dips && step > 0
            ? [0.02, 0.001, 0.0325][step - 1]!
            : start * (1 - step / 4)
        );

        return Array.from({ length: STEPS + 1 }, (_, at) => along(falling, at));
      },
      rising = (shares: number[]) =>
        shares.every((share, at) => at === 0 || share >= shares[at - 1]!),
      [high, low, dipping] = [
        sharesOf(0.13),
        sharesOf(0.009),
        sharesOf(0.13, true),
      ],
      // The mouth fixture's water as it's laid, along its middle, falling to the sea's level halfway.
      laid = drawn(mouth),
      middles = Array.from({ length: 5 }, (_, at) => {
        const [pu, pv] = pointAlong(mouth, at);

        return laid.toSea[pointOf(laid, 3 + pu, 4 + pv)] ?? -1;
      });

    expect(
      'a mouth’s water none the sea’s at its start, however low it starts, more as its level comes down to the sea’s, all of it there and after, however its level dips on the way; none up a river; in its mesh too',
      [
        [high[0], low[0]],
        dipping.every((share, at) => Math.abs(share - high[at]!) < 1e-9),
        [rising(high), rising(low)],
        [high, low].every((shares) =>
          shares.slice(4).every((share) => share === 1)
        ),
        [high, low].every((shares) =>
          shares.some((share) => share > 0 && share < 1)
        ),
        Array.from({ length: STEPS + 1 }, (_, at) => along(course, at)).every(
          (share) => share === 0
        ),
        middles[0],
        rising(middles) && middles[4]! > 0.9,
      ],
      [[0, 0], true, [true, true], true, true, true, 0, true]
    );
  }

  // A mouth's water as deep as its width there, as it widens: all the way down its middle, none at its banks.
  {
    const laid = drawn(mouth),
      rowsOf = Array.from({ length: 5 }, (_, row) => {
        const [pu, pv] = pointAlong(mouth, row),
          [bu, bv] = pointAlong(mouth, Math.max(0, row - 0.5)),
          [au, av] = pointAlong(mouth, Math.min(STEPS, row + 0.5)),
          length = Math.hypot(au - bu, av - bv),
          width = mouth.widths[row]!,
          lu = ((av - bv) / length) * width,
          lv = (-(au - bu) / length) * width;

        return [
          pointOf(laid, 3 + pu + lu, 4 + pv + lv),
          pointOf(laid, 3 + pu, 4 + pv),
          pointOf(laid, 3 + pu - lu, 4 + pv - lv),
        ].map((at) => (at < 0 ? -1 : laid.deep[at]!));
      }),
      // Halfway between two of its points, where it's widening, halfway out to its bank: half deep, by its width there,
      //  not at its points.
      half = (() => {
        const [pu, pv] = pointAlong(mouth, 2.5),
          [bu, bv] = pointAlong(mouth, 2.4),
          [au, av] = pointAlong(mouth, 2.6),
          length = Math.hypot(au - bu, av - bv),
          out = (mouth.widths[2]! + mouth.widths[3]!) / 4;

        return deepAt(
          mouth,
          3,
          4,
          3 + pu + ((av - bv) / length) * out,
          4 + pv - ((au - bu) / length) * out
        );
      })();

    expect(
      'a mouth’s water, widening, all the way deep down its middle and none at its banks, by its width there',
      [
        mouth.widths[4]! > mouth.widths[0]! * 1.5,
        rowsOf.every(
          ([left, middle, right]) =>
            near(middle!, 1) &&
            left! >= 0 &&
            left! < 0.15 &&
            right! >= 0 &&
            right! < 0.15
        ),
        near(half, 0.5, 0.05),
      ],
      [true, true, true]
    );
  }

  // Where two courses meet, each laid with both (`waterOf`): the same depth at each point either lays, the deepest of
  //  them there, so one's end disc isn't paler than the other's strip over the same water.
  {
    const ahead = courseFrom(3, 4, 1, 0, { seed: 5 }),
      [eu, ev] = pointAlong(ahead, STEPS),
      // The next square's, on from its middle, where the first ends.
      after = courseFrom(4, 4, 1, 0, { seed: 7 });

    ahead.levels = ahead.widths.map(() => 0.02);
    after.levels = after.widths.map(() => 0.02);

    const both = waterOf([
        { course: ahead, u: 3, v: 4 },
        { course: after, u: 4, v: 4 },
      ]),
      laidWith = (each: typeof ahead, u: number) => {
        const into: RibbonMesh = {
          positions: [],
          indices: [],
          foam: [],
          deep: [],
          toSea: [],
          land: [],
          flow: [],
        };

        ribbonOf(each, u, 4, into, flat, both);

        return into;
      },
      first = laidWith(ahead, 3),
      [su, sv] = pointAlong(after, 0),
      // A little way along the second's middle, inside the first's end disc.
      [nu, nv] = pointAlong(after, 0.6);

    expect(
      'where two courses meet, each laid with both: every point as deep as the deepest course there, the second’s middle all the way deep inside the first’s end disc, though the first alone would make it paler',
      [
        near(3 + eu, 4 + su) && near(4 + ev, 4 + sv),
        // Laid by what it's given, not by itself alone (as `ribbonOf` lays it with no water given).
        Array.from({ length: first.positions.length / 3 }, (_, at) =>
          near(
            first.deep[at]!,
            both.deep(first.positions[at * 3]!, first.positions[at * 3 + 2]!)
          )
        ).every(Boolean),
        near(both.deep(4 + nu, 4 + nv), 1),
        deepAt(ahead, 3, 4, 4 + nu, 4 + nv) < 0.9,
        // None from a course out of reach.
        waterOf([{ course: after, u: 4 + WATER_REACH + 0.5, v: 4 }]).deep(
          4 + nu,
          4 + nv
        ),
      ],
      [true, true, true, true, 0]
    );
  }

  // A mouth's water the sea's only out to its banks: a river beside it, laid with both, none the sea's, where the mouth's
  //  own water still is; and one starting at the sea's level or under all the sea's, but only in its water.
  {
    const falling = courseFrom(3, 4, 0, 1, { mouth: true }),
      beside = courseFrom(4, 4, 0, 1, { seed: 5 }),
      under = courseFrom(3, 4, 0, 1, { mouth: true });

    falling.levels = falling.widths.map((_, step) =>
      step >= 4 ? 0 : 0.13 * (1 - step / 4)
    );
    beside.levels = beside.widths.map(() => 0.05);
    under.levels = under.widths.map(() => -0.01);

    const both = waterOf([
        { course: falling, u: 3, v: 4 },
        { course: beside, u: 4, v: 4 },
      ]),
      into: RibbonMesh = {
        positions: [],
        indices: [],
        foam: [],
        deep: [],
        toSea: [],
        land: [],
        flow: [],
      };

    ribbonOf(beside, 4, 4, into, flat, both);

    const [mu, mv] = pointAlong(falling, 3),
      [uu, uv] = pointAlong(under, 2);

    expect(
      'a mouth’s water the sea’s only out to its banks: none on a river beside it, laid with both; its own still; one starting at the sea’s level all of it, in its water only',
      [
        into.toSea.length > 0 && into.toSea.every((share) => share === 0),
        both.toSea(3 + mu, 4 + mv) > 0,
        toSeaAt(under, 3, 4, 3 + uu, 4 + uv),
        toSeaAt(under, 3, 4, 3 + uu + under.widths[2]! + 0.05, 4 + uv),
      ],
      [true, true, 1, 0]
    );
  }

  // A pond's water (#1509): from its middle out to its shore, all round, and no further, facing up, its lift over the
  //  land.
  {
    const pond = courseFrom(0, 0, 0, 0, { pond: true }),
      shore = pond.pond!;

    pond.levels = pond.widths.map(() => 0.01);

    const water = drawn(pond),
      points = Array.from({ length: water.positions.length / 3 }, (_, at) => [
        water.positions[at * 3]! - 3,
        water.positions[at * 3 + 2]! - 4,
      ]);

    expect(
      'a pond’s water reaches from its middle to its shore all round, and no further, facing up, its lift over the land',
      [
        points.some(([pu, pv]) => near(pu!, 0) && near(pv!, 0)),
        shore.every((out, side) => {
          const angle = (side / shore.length) * Math.PI * 2;

          return points.some(
            ([pu, pv]) =>
              near(pu!, Math.cos(angle) * out) &&
              near(pv!, Math.sin(angle) * out)
          );
        }),
        points.every(
          ([pu, pv]) =>
            Math.hypot(pu!, pv!) <= pondAt(shore, Math.atan2(pv!, pu!)) + 1e-9
        ),
        facingUp(water),
        heights(water),
      ],
      [true, true, true, true, [0.01 + RIVER_LIFT]]
    );
  }

  // Land whose mesh is creased: each point of it, an eighth apart, its own height, near the sea's level, some under it,
  //  so those cells are split along their lower diagonal (`cellHeight`) and the rest the usual way; never so far under
  //  that the water's held up at the sea's level. The water's cut along its cells and diagonals, so at any point in it,
  //  it's exactly its lift over the land there.
  const spacing = 0.125,
    heightOf = (a: number, b: number) =>
      0.0115 +
      0.015 * Math.sin(a * 2.1 + b * 1.3) * Math.cos(a * 0.7 - b * 1.9),
    creased = {
      at: (u: number, v: number) => {
        const a = Math.floor(u / spacing),
          b = Math.floor(v / spacing),
          fu = u / spacing - a,
          fv = v / spacing - b;

        return cellHeight(
          heightOf(a, b),
          heightOf(a + 1, b),
          heightOf(a, b + 1),
          heightOf(a + 1, b + 1),
          fu,
          fv
        );
      },
      spacingU: spacing,
      spacingV: spacing,
    },
    cut = drawn(course, 3.03, 4.07, creased),
    uncut = drawn(course, 3.03, 4.07, {
      ...creased,
      spacingU: 1e6,
      spacingV: 1e6,
    }),
    // How far each mesh's water is from its lift over the land, at the worst of a few points inside each triangle.
    worstOf = (mesh: RibbonMesh) => {
      let worst = 0;

      for (let at = 0; at < mesh.indices.length; at += 3) {
        const corners = [0, 1, 2].map((corner) => {
          const n = mesh.indices[at + corner]!;

          return [
            mesh.positions[n * 3]!,
            mesh.positions[n * 3 + 1]!,
            mesh.positions[n * 3 + 2]!,
          ];
        });

        [
          [1 / 3, 1 / 3, 1 / 3],
          [0.7, 0.15, 0.15],
          [0.15, 0.7, 0.15],
          [0.15, 0.15, 0.7],
        ].forEach((weights) => {
          const [u, level, v] = [0, 1, 2].map((axis) =>
            weights.reduce(
              (sum, weight, corner) => sum + weight * corners[corner]![axis]!,
              0
            )
          );

          worst = Math.max(
            worst,
            Math.abs(level! - creased.at(u!, v!) - RIVER_LIFT)
          );
        });
      }

      return worst;
    };

  expect(
    'on land whose mesh is creased, the water’s cut along its cells and diagonals, so it’s exactly its lift over it everywhere, as it isn’t uncut; as much of it, facing up',
    [
      worstOf(cut) < 1e-9,
      worstOf(uncut) > 1e-4 &&
        // Some of the water's over cells split along their lower diagonal.
        Array.from({ length: cut.positions.length / 3 }, (_, n) => {
          const a = Math.floor(cut.positions[n * 3]! / spacing),
            b = Math.floor(cut.positions[n * 3 + 2]! / spacing);

          return splitsDown(
            heightOf(a, b),
            heightOf(a + 1, b),
            heightOf(a, b + 1),
            heightOf(a + 1, b + 1)
          );
        }).some(Boolean),
      cut.indices.length > uncut.indices.length,
      facingUp(cut),
      near(flatArea(cut), flatArea(uncut), 1e-9),
    ],
    [true, true, true, true, true]
  );
}

// Each course's water is carried by one chunk, even where its first end's on a chunk's border: on New Game's Large
//  worlds, 97 across, the border's where some squares' middles are, and where a chunk ends and the next begins, each
//  worked out its own way, can differ by a hair, so a course on it was carried by neither, or by both.
{
  const counts = (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).map(
    (topologyId) => {
      const topology = topologyFor({ width: 97, height: 70, topologyId }),
        layout = groundLayoutFor({
          width: 97,
          height: 70,
          topologyId,
          wrapsY: topology.wrapsY(),
        }),
        period = layout.period(),
        grid = chunkGrid(layout, 70),
        chunkU = grid.stepsU * grid.spacingU,
        chunkV = grid.stepsV * grid.spacingV;
      let wrong = 0,
        before = 0;

      for (let y = 0; y < 70; y++) {
        for (let x = 0; x < 97; x++) {
          const [cu, cv] = layout.centre(x, y),
            u = ((cu % period.u!) + period.u!) % period.u!,
            v =
              period.v === null ? cv : ((cv % period.v) + period.v) % period.v,
            [i, j] = carriedBy(grid, u, v),
            // As it was: by each chunk whose origin's at or before it, and whose origin and width are past it.
            carriers = Array.from(
              { length: grid.chunksU },
              (_, ci) => ci
            ).filter((ci) => {
              const origin = ci * grid.stepsU * grid.spacingU;

              return u >= origin && u < origin + chunkU;
            }).length;

          // Within the chunk that carries it, to a hair.
          if (
            u < i * chunkU - 1e-9 ||
            u > (i + 1) * chunkU + 1e-9 ||
            v < j * chunkV - 1e-9 ||
            v > (j + 1) * chunkV + 1e-9
          ) {
            wrong++;
          }

          if (carriers !== 1) {
            before++;
          }
        }
      }

      return [wrong, before] as const;
    }
  );

  // Small worlds whose squares' middles fall on chunks' borders the same way, a river on every square: every course's
  //  water is drawn, once.
  const once = (
    [
      ['square', 23, 2],
      ['staggered-iso', 16, 3],
      ['hex-odd-r', 23, 2],
    ] as [TopologyId, number, number][]
  ).map(([topologyId, across, size]) => {
    const topology = topologyFor({ width: across, height: 8, topologyId }),
      layout = groundLayoutFor({
        width: across,
        height: 8,
        topologyId,
        wrapsY: topology.wrapsY(),
      }),
      list = (directions: readonly string[], x: number, y: number) =>
        directions
          .map((direction) => topology.neighbour(x, y, direction as never))
          .filter((square): square is [number, number] => square !== null),
      everywhere = createRelief({
        layout,
        source: {
          width: across,
          height: 8,
          wrapsY: topology.wrapsY(),
          terrainAt: () => 'Grassland',
          waterAt: () => false,
          neighbours: (x, y) => list(topology.directions(), x, y),
          riverAt: () => true,
          edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
        },
      }),
      grid = chunkGrid(layout, 8, { size }),
      drawnArea = Array.from({ length: grid.chunksU * grid.chunksV }, (_, at) =>
        buildChunk(
          grid,
          everywhere,
          at % grid.chunksU,
          Math.floor(at / grid.chunksU)
        )
      ).reduce(
        (sum, { river }) => sum + (river === null ? 0 : flatArea(river)),
        0
      ),
      expectedArea = everywhere.courses().reduce((sum, { course }) => {
        const into: RibbonMesh = {
          positions: [],
          indices: [],
          foam: [],
          deep: [],
          toSea: [],
          land: [],
          flow: [],
        };

        ribbonOf(course, 3, 4, into, {
          at: () => 0.01,
          spacingU: 1e6,
          spacingV: 1e6,
        });

        return sum + flatArea(into);
      }, 0);

    return Math.abs(drawnArea - expectedArea) < 1e-4;
  });

  expect(
    'on small worlds whose squares’ middles fall on chunks’ borders, a river on every square, every course’s water is drawn once',
    once,
    [true, true, true]
  );

  expect(
    'on worlds 97 across, every square’s middle is carried by the chunk it’s in, to a hair, where it was carried by none or by two before',
    [
      counts.every(([wrong]) => wrong === 0),
      counts.some(([, before]) => before > 0),
    ],
    [true, true]
  );
}

// The courses a chunk lays its water by (`coursesNear`): those near it, relative to its corner, from across the world's
//  edge as it wraps across, and down over its poles only where it wraps down.
{
  const course = courseFrom(0, 0, 1, 0, { seed: 5 }),
    grid = {
      chunksU: 4,
      chunksV: 3,
      stepsU: 10,
      stepsV: 10,
      spacingU: 1,
      spacingV: 1,
    },
    placed = (wrapsV: boolean, u: number, v: number) =>
      coursesNear({ ...grid, wrapsV }, [{ course, u, v }], 0, 0).map((near) => [
        Math.round(near.u * 1e6) / 1e6,
        Math.round(near.v * 1e6) / 1e6,
      ]);

  expect(
    'a chunk’s courses: one at the far edge from across it, as the world wraps across; one at the bottom from over the top only where it wraps down; one whose water reaches a point the chunk lays past its edge, but none further; none far off; relative to the chunk’s corner',
    [
      placed(false, 39.5, 5),
      placed(false, 40 - WATER_REACH * 2 + 0.1, 5),
      placed(false, 40 - WATER_REACH * 2 - 0.1, 5),
      placed(true, 5, 29.5),
      placed(false, 5, 29.5),
      placed(true, 20, 15),
      coursesNear(
        { ...grid, wrapsV: false },
        [{ course, u: 15, v: 15 }],
        10,
        10
      ).map((near) => [near.u, near.v]),
    ],
    [
      [[-0.5, 5]],
      [[Math.round((0.1 - WATER_REACH * 2) * 1e6) / 1e6, 5]],
      [],
      [[5, -0.5]],
      [],
      [],
      [[5, 5]],
    ]
  );
}

// On each grid: a world of grassland and hills, with a river from inland to the sea, bending; a river on its own; a
//  river beside a square never seen.
const width = 12,
  height = 10,
  ids: TopologyId[] = ['square', 'staggered-iso', 'hex-odd-r'];

const sourceFor = (
  topology: Topology,
  terrainAt: (x: number, y: number) => string,
  rivers: (x: number, y: number) => boolean,
  built: (x: number, y: number) => boolean = () => false
): ReliefSource => {
  const list = (directions: readonly string[], x: number, y: number) =>
    directions
      .map((direction) => topology.neighbour(x, y, direction as never))
      .filter((square): square is [number, number] => square !== null);

  return {
    width,
    height,
    wrapsY: topology.wrapsY(),
    terrainAt,
    waterAt: (x, y) => terrainAt(x, y) === 'Ocean',
    neighbours: (x, y) => list(topology.directions(), x, y),
    riverAt: rivers,
    edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
    builtAt: built,
  };
};

ids.forEach((topologyId) =>
  // Each grid at the relief's first seed and others, so what holds of rivers holds however their courses bend: at 6 and
  //  9, a river's level comes to within `MARGIN` of the land between its points unless each looks along both pieces
  //  beside it; at 8, a mouth's water's held under the land unless a mouth's looks no further (#1572).
  [1, 6, 8, 9].forEach((seed) => {
    const label =
      seed === 1 ? topologyId : `${topologyId}, relief seed ${seed}`;

    const topology = topologyFor({ width, height, topologyId }),
      layout: GroundLayout = groundLayoutFor({
        width,
        height,
        topologyId,
        wrapsY: topology.wrapsY(),
      }),
      period = layout.period(),
      edges = topology.edgeDirections(),
      [a, b] = [edges[1]!, edges[2]!],
      // A river from inland, bending, to the sea one step on.
      chain: [number, number][] = [[3, 3]];

    [a, a, b, a].forEach((direction) => {
      const [x, y] = chain[chain.length - 1]!;

      chain.push(topology.neighbour(x, y, direction)!);
    });

    const end = chain[chain.length - 1]!,
      sea = topology.neighbour(end[0], end[1], a)!,
      key = ([x, y]: [number, number]) => `${x},${y}`,
      river = new Set(chain.map(key)),
      lone: [number, number] = [9, 7],
      // Another on its own, with mountains on one side of it, so its pond's drawn in.
      slope: [number, number] = [1, 8],
      // A river square seen beside one never seen, which has a river.
      frontier: [number, number] = [9, 2],
      hidden = topology.neighbour(9, 2, a)!,
      // Civ1's River terrain, but at the chain's end, which is hills with a river, as Civ2 has it, high over the sea; and
      //  its third square, mountains with a river, as Civ2 has it, the river through them.
      named = new Set([
        ...river,
        key(lone),
        key(slope),
        key(frontier),
        key(hidden),
      ]),
      terrains = new Map<string, string>([
        [key(end), 'Hills'],
        [key(chain[2]!), 'Mountains'],
        [key(topology.neighbour(...slope, a)!), 'Mountains'],
        [key(topology.neighbour(...slope, b)!), 'Mountains'],
      ]),
      rivers = new Set(named),
      terrainAt = (x: number, y: number): string =>
        terrains.get(`${x},${y}`) ??
        (key([x, y]) === key(sea)
          ? 'Ocean'
          : key([x, y]) === key(hidden)
          ? 'Unknown'
          : named.has(`${x},${y}`)
          ? 'River'
          : (x * 7 + y * 3) % 5 === 0
          ? 'Hills'
          : 'Grassland'),
      riverAt = (x: number, y: number) =>
        rivers.has(`${x},${y}`) && terrainAt(x, y) !== 'Unknown',
      relief = createRelief({
        seed,
        layout,
        source: sourceFor(topology, terrainAt, riverAt),
      }),
      // The same land with no rivers: what they cut.
      dry = createRelief({
        seed,
        layout,
        source: sourceFor(topology, terrainAt, () => false),
      }),
      courses = relief.courses(),
      mouths = courses.filter(({ course }) => course.mouth),
      pools = courses.filter(({ course }) =>
        course.points.every((n) => n === 0)
      ),
      // The one at `at`, of the pools.
      poolAt = (at: [number, number]) =>
        pools.find(({ u, v }) => {
          const [cu, cv] = layout.centre(...at);

          return near(u, cu) && near(v, cv);
        })?.course,
      // Each course's point at `along`, on the world.
      pointOf = (
        { course, u, v }: (typeof courses)[number],
        along: number
      ): [number, number] => {
        const step = Math.min(STEPS - 1, Math.floor(along)),
          t = along - step;

        return [
          u +
            (course.points[step * 2] ?? 0) * (1 - t) +
            (course.points[step * 2 + 2] ?? 0) * t,
          v +
            (course.points[step * 2 + 1] ?? 0) * (1 - t) +
            (course.points[step * 2 + 3] ?? 0) * t,
        ];
      };

    const full = (at: [number, number]) => Math.max(...pondShore(...at, seed));

    expect(
      `${label}: a river joins each neighbour across an edge with a river, once, and the sea; one on its own, every square beside it seen, is a pond, as wide as its shore, but drawn in where the land round it slopes; one beside a square never seen a pool; none joins a square never seen`,
      [
        courses.length,
        mouths.length,
        pools.length,
        poolAt(frontier)?.pond,
        Math.max(...(poolAt(lone)?.pond ?? [])) === full(lone),
        POND.shrinks
          .slice(1)
          .some((shrink) =>
            near(Math.max(...(poolAt(slope)?.pond ?? [])), full(slope) * shrink)
          ),
      ],
      // The chain's four joins and its mouth; the two lone rivers' ponds and the frontier's pool.
      [8, 1, 3, null, true, true]
    );

    // Built on (a city, its fields, a fort, a goody hut), a lone river's a pool, not a pond, so nothing built stands in
    //  the water; and becomes one, and a pond again, as it's built on and cleared, the square read again as changed.
    {
      const built = new Set<string>(),
        laid = createRelief({
          seed,
          layout,
          source: sourceFor(topology, terrainAt, riverAt, (x, y) =>
            built.has(key([x, y]))
          ),
        }),
        pondOf = () => {
          const [cu, cv] = layout.centre(...lone);

          return laid.courses().find(({ u, v }) => near(u, cu) && near(v, cv))
            ?.course.pond;
        },
        before = pondOf() !== null;

      built.add(key(lone));

      const building = laid.refresh([lone]),
        under = pondOf();

      built.delete(key(lone));

      const clearing = laid.refresh([lone]);

      // What's read again as `square` is built on, and as it's cleared, on `relief`.
      const readOn = (
          relief: typeof laid,
          square: [number, number]
        ): [string[], string[]] => {
          built.add(key(square));

          const on = relief.refresh([square]).map((each) => key(each));

          built.delete(key(square));

          return [on, relief.refresh([square]).map((each) => key(each))];
        },
        // Where the river isn't on its own: nothing, as no land changes, but where it rises, whose damp goes with its
        //  spring.
        joined = readOn(laid, chain[1]!),
        rising = readOn(laid, chain[0]!),
        // The same river with no sea to run to, so with no spring at its end (#1721).
        inland = createRelief({
          seed,
          layout,
          source: sourceFor(
            topology,
            (x, y) =>
              terrainAt(x, y) === 'Ocean' ? 'Grassland' : terrainAt(x, y),
            riverAt,
            (x, y) => built.has(key([x, y]))
          ),
        });

      inland.refresh();

      expect(
        `${label}: a lone river built on is a pool, read again as changed, and a pond again once cleared; built on in a river that isn't on its own, nothing's read again but where it has a spring`,
        [
          before,
          building.some(([x, y]) => x === lone[0] && y === lone[1]),
          under,
          clearing.some(([x, y]) => x === lone[0] && y === lone[1]),
          pondOf() !== null,
          joined,
          rising.map((read) => read.includes(key(chain[0]!))),
          readOn(inland, chain[0]!),
        ],
        [true, true, null, true, true, [[], []], [true, true], [[], []]]
      );
    }

    // Along every course, a little apart: where its level's over the sea's, its level under the land round
    //  it without the river, seen and dry, at it and at its bed's edge and its bank's top; the land cut down under it
    //  across its water and its bed; and never raised anywhere. `over` is as `relief.ts` takes its lows, so it holds by
    //  how they're taken; `crossing` is the same land looked at across the river the other way, between the points
    //  either side (the way `ribbons.ts` lays the water across), at its middle, its bed's edge and its bank's top, so a
    //  level taken wrongly still shows. That's to half `underLand`'s margin under it, as it is now by about 0.0026.
    let over = 0,
      crossing = -Infinity,
      unburied = true,
      inlandOverSea = true,
      raised = false;

    courses.forEach((placed) => {
      const { course } = placed;

      for (let along = 0; along <= STEPS; along += 0.25) {
        const [pu, pv] = pointOf(placed, along),
          level = alongOf(course.levels, along),
          wide = alongOf(course.widths, along),
          // Across it as its level's taken (`relief.ts`'s lows): square to the line it's on, from the point at or before.
          [, , du, dv] = pointAlong(course, along),
          length = Math.hypot(du, dv) || 1,
          // And across it between the points either side, a quarter of a step each way.
          [bu, bv] = [
            pointOf(placed, Math.min(STEPS, along + 0.25))[0] -
              pointOf(placed, Math.max(0, along - 0.25))[0],
            pointOf(placed, Math.min(STEPS, along + 0.25))[1] -
              pointOf(placed, Math.max(0, along - 0.25))[1],
          ],
          bisected = Math.hypot(bu, bv) || 1,
          onLand = (u: number, v: number) => {
            const [x, y] = layout.tileAt(u, v),
              name = terrainAt(
                ((x % width) + width) % width,
                ((y % height) + height) % height
              );

            return name !== 'Ocean' && name !== 'Unknown';
          };

        if (course.mouth && along > STEPS / 2) {
          continue;
        }

        [0, wide, bedWidthOf(wide), bedWidthOf(wide) + BANK].forEach((out) =>
          [-1, 1].forEach((side) => {
            const u = pu - (dv / length) * out * side,
              v = pv + (du / length) * out * side;

            // Where its level's over the sea's: at the sea's level or under, the sea's its water. Every quarter along it,
            //  under it as `underLand` puts it, as each point's level is under the land along both pieces beside it
            //  (#1572); a mouth's, at each point and halfway between, and at every quarter up to three points before the
            //  coast, as it looks only halfway from there on (#1593).
            if (
              onLand(u, v) &&
              level > 0 &&
              out !== wide &&
              (!course.mouth ||
                along <= STEPS / 2 - 3 ||
                Number.isInteger(along * 2))
            ) {
              over = Math.max(over, level - underLand(dry.height(u, v)));
            }

            const cu = pu - (bv / bisected) * out * side,
              cv = pv + (bu / bisected) * out * side;

            if (onLand(cu, cv) && level > 0 && out !== wide) {
              crossing = Math.max(crossing, level - dry.height(cu, cv));
            }

            if (onLand(u, v) && level > 0 && out < bedWidthOf(wide)) {
              // By where it falls along the course's line, as the channel's cut.
              unburied &&=
                relief.height(u, v) <
                alongOf(
                  course.levels,
                  chordAlong(course, u - placed.u, v - placed.v)
                );
            }
          })
        );

        // Of a river wholly over the sea's level: one that comes down to it has the sea in its channel there.
        if (course.levels.every((each) => each > 0) && onLand(pu, pv)) {
          inlandOverSea &&= relief.height(pu, pv) > 0;
        }
      }
    });

    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        [0.1, 0.4, 0.7].forEach((du) =>
          [0.2, 0.5, 0.8].forEach((dv) => {
            const [u, v] = layout.centre(x, y),
              [pu, pv] = [u - 0.5 + du, v - 0.5 + dv];

            raised ||= relief.height(pu, pv) > dry.height(pu, pv);
          })
        );
      }
    }

    // Where courses meet, at a square's middle, their levels are the same.
    const atMiddles = new Map<string, number[]>();

    courses.forEach((placed) =>
      (placed.course.mouth ? [0] : [0, STEPS]).forEach((step) => {
        const [u, v] = pointOf(placed, step),
          [x, y] = layout.tileAt(u, v),
          at = key([
            ((x % width) + width) % width,
            ((y % height) + height) % height,
          ]);

        atMiddles.set(at, [
          ...(atMiddles.get(at) ?? []),
          placed.course.levels[step]!,
        ]);
      })
    );

    expect(
      `${label}: a river’s level is under the land round it, seen and dry, across its water and bed, where its level’s over the sea’s; the land’s cut down under it there, never raised anywhere; its bed’s over the sea where it’s all over the sea’s level; and where courses meet, they’re at one level`,
      [
        over <= 1e-12,
        crossing < -MARGIN / 2,
        unburied,
        raised,
        inlandOverSea,
        [...atMiddles.values()].every((levels) =>
          levels.every((level) => level === levels[0])
        ),
        [...atMiddles.values()].some((levels) => levels.length > 1),
      ],
      [true, true, true, false, true, true, true]
    );

    const [mouth] = mouths,
      coast = mouth === undefined ? [0, 0] : pointOf(mouth, STEPS / 2),
      pastCoast = mouth === undefined ? [0, 0] : pointOf(mouth, STEPS * 0.6),
      seaFloor = mouth === undefined ? [0, 0] : pointOf(mouth, STEPS);

    expect(
      `${label}: a river’s mouth from hills is down from over the sea’s level to it at the coast, and its bed under the sea past it, so the sea’s in its channel there; the sea’s floor under it isn’t wet`,
      [
        mouth !== undefined && (mouth.course.levels[0] ?? 0) > 0.01,
        mouth !== undefined && (mouth.course.levels[STEPS / 2] ?? 1) <= 0,
        relief.height(coast[0]!, coast[1]!) <= 1e-12,
        relief.height(pastCoast[0]!, pastCoast[1]!) < 0,
        // The sea's floor under it not wet: banks are land.
        JSON.stringify(relief.sample(seaFloor[0]!, seaFloor[1]!).colour) ===
          JSON.stringify(dry.sample(seaFloor[0]!, seaFloor[1]!).colour),
      ],
      [true, true, true, true, true]
    );

    // Its banks wet: darker than the land without it, by the water, and as it was past its bank.
    //  Where it bends too gently for sand (`SAND`).
    const [middle] = courses.filter(
        ({ course }) =>
          !course.mouth &&
          course.points.some((n) => n !== 0) &&
          sharpnessOf(course.bends[STEPS / 2]!) === 0
      ),
      [mu, mv] = middle === undefined ? [0, 0] : pointOf(middle, STEPS / 2),
      shade = (sample: { colour: number[] }) =>
        sample.colour.reduce((sum, channel) => sum + channel, 0),
      wetShade = shade(relief.sample(mu, mv)),
      dryShade = shade(dry.sample(mu, mv));

    // Sand on its bends (#1906) no more of the ground in all than without the river, which fades under the cloud
    //  beside a square never seen: all round every course's middle, a little past its water.
    const totals = courses.flatMap((placed) => {
      const [cu, cv] = pointOf(placed, STEPS / 2);

      return [0, 1, 2, 3, 4, 5, 6, 7].map((side) => {
        const angle = (side * Math.PI) / 4,
          [pu, pv] = [cu + Math.cos(angle) * 0.12, cv + Math.sin(angle) * 0.12],
          sum = (each: number[]) => each.reduce((all, n) => all + n, 0);

        return Math.abs(
          sum(relief.sample(pu, pv).surfaces) - sum(dry.sample(pu, pv).surfaces)
        );
      });
    });

    expect(
      `${label}: a river’s banks are wet, darker than the land without it; and where they're sandy, no more of the ground in all`,
      [
        middle !== undefined,
        wetShade < dryShade * 0.9,
        Math.max(...totals) < 1e-9,
      ],
      [true, true, true]
    );

    // A Civ1 mouth, from low River terrain, whose channel comes down to the sea's level short of the coast: wherever the
    //  sea's drawn round it (the land under the sea's level), in its channel or on the sea's floor, the land's colour's
    //  as it was, not wet; inland, its banks are wet still.
    const lowland = (x: number, y: number) =>
        key([x, y]) === key(end) ? 'River' : terrainAt(x, y),
      low = createRelief({
        seed,
        layout,
        source: sourceFor(topology, lowland, riverAt),
      }),
      lowDry = createRelief({
        seed,
        layout,
        source: sourceFor(topology, lowland, () => false),
      }),
      lowMouth = low.courses().find(({ course }) => course.mouth),
      lowMiddle = low
        .courses()
        .find(
          ({ course }) =>
            !course.mouth &&
            course.points.some((n) => n !== 0) &&
            sharpnessOf(course.bends[STEPS / 2]!) === 0
        );
    let underSea = 0,
      stained = 0;

    if (lowMouth !== undefined) {
      for (let along = 0; along <= STEPS; along += 0.25) {
        const [pu, pv] = pointOf(lowMouth, along);

        for (let du = -0.5; du <= 0.5; du += 0.1) {
          for (let dv = -0.5; dv <= 0.5; dv += 0.1) {
            if (low.height(pu + du, pv + dv) < 0) {
              underSea++;

              if (
                JSON.stringify(low.sample(pu + du, pv + dv).colour) !==
                JSON.stringify(lowDry.sample(pu + du, pv + dv).colour)
              ) {
                stained++;
              }
            }
          }
        }
      }
    }

    const [lmu, lmv] =
      lowMiddle === undefined ? [0, 0] : pointOf(lowMiddle, STEPS / 2);

    expect(
      `${label}: a Civ1 river’s mouth isn’t wet wherever the sea’s drawn round it; inland, its banks are`,
      [
        lowMouth !== undefined && (lowMouth.course.levels[0] ?? 0) > 0,
        underSea > 100,
        stained,
        shade(low.sample(lmu, lmv)) < shade(lowDry.sample(lmu, lmv)) * 0.9,
      ],
      [true, true, 0, true]
    );

    // No step anywhere near a river: a hair either side of every edge of every square near one, the land's the same.
    const steps: string[] = [];

    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const [cu, cv] = layout.centre(x, y),
          outline = layout.outline(x, y);

        if (
          terrainAt(x, y) === 'Unknown' ||
          !courses.some(({ u, v }) => Math.hypot(u - cu, v - cv) < 2.5)
        ) {
          continue;
        }

        outline.forEach(([au, av], corner) => {
          const [bu, bv] = outline[(corner + 1) % outline.length]!,
            length = Math.hypot(bu - au, bv - av),
            [nu, nv] = [(bv - av) / length, -(bu - au) / length];

          [0.2, 0.4, 0.5, 0.6, 0.8].forEach((share) => {
            const pu = au + (bu - au) * share,
              pv = av + (bv - av) * share,
              here = relief.height(pu - nu * 1e-7, pv - nv * 1e-7),
              there = relief.height(pu + nu * 1e-7, pv + nv * 1e-7),
              [ox, oy] = layout.tileAt(pu + nu * 1e-3, pv + nv * 1e-3);

            // Not into a square never seen, which a river beside it doesn't cut.
            if (
              terrainAt(
                ((ox % width) + width) % width,
                ((oy % height) + height) % height
              ) !== 'Unknown' &&
              Math.abs(here - there) > 1e-4
            ) {
              steps.push(`${x},${y} edge ${corner} at ${share}`);
            }
          });
        });
      }
    }

    expect(
      `${label}: no step anywhere near a river, across any square’s edge`,
      steps.slice(0, 5),
      []
    );

    // Far from any river, the land's as it was; the square never seen isn't cut by the river in it.
    const [lu, lv] = layout.centre(...lone),
      [hu, hv] = layout.centre(...hidden),
      farFrom = [
        [lu + 1.6, lv],
        [lu, lv - 1.6],
      ];

    expect(
      `${label}: far from any river the land is as it was; a square never seen with a river makes no course of its own, so its middle isn't cut`,
      [
        farFrom.every(([u, v]) => relief.height(u!, v!) === dry.height(u!, v!)),
        relief.height(hu, hv) === dry.height(hu, hv),
        relief.height(lu, lv) < dry.height(lu, lv),
      ],
      [true, true, true]
    );

    // The same across the world's seam: a river from its last column to its first.
    const across = [6, 7]
        .flatMap((row) =>
          edges.map(
            (direction) =>
              [row, topology.neighbour(width - 1, row, direction)] as const
          )
        )
        .find(([, square]) => square !== null && square[0] === 0),
      seamRow = across?.[0] ?? 6,
      seamRivers = new Set<string>([`${width - 1},${seamRow}`]);

    if (across !== undefined) {
      seamRivers.add(key(across[1]!));
    }

    const seam = createRelief({
        seed,
        layout,
        source: sourceFor(
          topology,
          (x, y) => ((x * 7 + y * 3) % 5 === 0 ? 'Hills' : 'Grassland'),
          (x, y) => seamRivers.has(`${x},${y}`)
        ),
      }),
      [placed] = seam.courses(),
      [su, sv] =
        placed === undefined
          ? layout.centre(width - 1, seamRow)
          : pointOf(placed, STEPS / 2),
      mismatched = [-0.3, -0.15, 0, 0.15, 0.3].flatMap((du) =>
        [-0.3, 0, 0.3].filter((dv) => {
          const u = su + du,
            v = sv + dv;

          return (
            !near(seam.height(u, v), seam.height(u - period.u!, v), 1e-12) ||
            !near(seam.height(u, v), seam.height(u + period.u!, v), 1e-12)
          );
        })
      );

    expect(
      `${label}: a river across the world’s seam is the same at every copy of the world, and cuts the land there`,
      [
        across !== undefined,
        seam.courses().length,
        mismatched.length,
        seam.height(su, sv) <
          createRelief({
            seed,
            layout,
            source: sourceFor(
              topology,
              (x, y) => ((x * 7 + y * 3) % 5 === 0 ? 'Hills' : 'Grassland'),
              () => false
            ),
          }).height(su, sv),
      ],
      [true, 1, 0, true]
    );

    // Each square's courses, as what's laid on it takes them (`coursesAt`), placed at its copy of the world: the river
    //  across the seam, from its last column's square's middle, and at its first column's square, by its own middle,
    //  not a world away; and a square it doesn't reach, none.
    const [lastU, lastV] = layout.centre(width - 1, seamRow),
      [firstU, firstV] =
        across === undefined ? [0, 0] : layout.centre(...across[1]!),
      fromLast = seam.coursesAt(width - 1, seamRow),
      atFirst = across === undefined ? [] : seam.coursesAt(...across[1]!),
      nearestTo = (
        paths: readonly { points: readonly (readonly [number, number])[] }[],
        u: number,
        v: number
      ) =>
        Math.min(
          ...paths.flatMap(({ points }) =>
            points.map(([pu, pv]) => Math.hypot(pu - u, pv - v))
          )
        );

    expect(
      `${label}: each square’s courses are placed at its copy of the world: from a square’s middle, and at the square across the seam by its own; none at a square it doesn’t reach`,
      [
        fromLast.length,
        near(nearestTo(fromLast, lastU, lastV), 0, 1e-9),
        atFirst.length,
        near(nearestTo(atFirst, firstU, firstV), 0, 1e-9),
        seam.coursesAt(3, 1).length,
      ],
      [1, true, 1, true, 0]
    );

    // Each with its levels, its course's, which its channel's cut under: for bridges over it.
    expect(
      `${label}: each square’s courses come with their levels`,
      [...fromLast, ...atFirst].map(({ widths, levels }) => {
        const course = seam
          .courses()
          .find(({ course: { widths: each } }) => each === widths)?.course;

        return (
          course !== undefined &&
          levels.length === course.levels.length &&
          levels.every((level, at) => level === course.levels[at]) &&
          levels.some((level) => level !== 0)
        );
      }),
      [...fromLast, ...atFirst].map(() => true)
    );

    // The water, as the chunks carry it, chunks four across, so the world's several: each course's drawn once, by the
    //  chunk that carries its start (as much of it as there is, by its area); facing up; and wherever it's over the sea's
    //  level, exactly its lift over the land as its mesh draws it, at its points, along its triangles' sides and inside
    //  them, wherever the mesh's points fall; never under it.
    const waterOn = (label: string, land: ReliefMap) => {
        const grid = chunkGrid(layout, height, { size: 4 }),
          built = Array.from({ length: grid.chunksU * grid.chunksV }, (_, at) =>
            buildChunk(
              grid,
              land,
              at % grid.chunksU,
              Math.floor(at / grid.chunksU)
            )
          ),
          // Each course's water, flat and uncut.
          expectedArea = land.courses().reduce((sum, { course }) => {
            const into: RibbonMesh = {
              positions: [],
              indices: [],
              foam: [],
              deep: [],
              toSea: [],
              land: [],
              flow: [],
            };

            ribbonOf(course, 0, 0, into, {
              at: () => 0.01,
              spacingU: 1e6,
              spacingV: 1e6,
            });

            return sum + flatArea(into);
          }, 0),
          // The land as its mesh draws it at (`u`, `v`), read from the built chunks' own triangles: the chunk it's in,
          //  the world's copies taken round, and of the two triangles of the cell it's in, as the chunk lists them, the
          //  one it's inside. Not worked out again here, so the water's checked against the land as it's drawn, however
          //  its cells are split.
          period = layout.period(),
          chunkU = grid.stepsU * grid.spacingU,
          chunkV = grid.stepsV * grid.spacingV,
          drawnAt = (u: number, v: number): number => {
            const wu = ((u % period.u!) + period.u!) % period.u!,
              wv =
                period.v === null ? v : ((v % period.v) + period.v) % period.v,
              i = Math.min(grid.chunksU - 1, Math.floor(wu / chunkU)),
              j = Math.min(
                grid.chunksV - 1,
                Math.max(0, Math.floor(wv / chunkV))
              ),
              chunk = built[j * grid.chunksU + i]!,
              lu = wu - chunk.u,
              lv = wv - chunk.v,
              a = Math.max(
                0,
                Math.min(grid.stepsU - 1, Math.floor(lu / grid.spacingU))
              ),
              b = Math.max(
                0,
                Math.min(grid.stepsV - 1, Math.floor(lv / grid.spacingV))
              ),
              cell = (b * grid.stepsU + a) * 6,
              point = (n: number) => [
                chunk.positions[n * 3]!,
                chunk.positions[n * 3 + 1]!,
                chunk.positions[n * 3 + 2]!,
              ];

            for (const first of [cell, cell + 3]) {
              const [p, q, r] = [0, 1, 2].map((k) =>
                  point(chunk.indices[first + k]!)
                ),
                area =
                  (q![0]! - p![0]!) * (r![2]! - p![2]!) -
                  (q![2]! - p![2]!) * (r![0]! - p![0]!),
                wq =
                  ((lu - p![0]!) * (r![2]! - p![2]!) -
                    (lv - p![2]!) * (r![0]! - p![0]!)) /
                  area,
                wr =
                  ((q![0]! - p![0]!) * (lv - p![2]!) -
                    (q![2]! - p![2]!) * (lu - p![0]!)) /
                  area,
                wp = 1 - wq - wr;

              // On an edge, to the rounding of the chunk's points, 32 bits each.
              if (wp >= -1e-5 && wq >= -1e-5 && wr >= -1e-5) {
                return wp * p![1]! + wq * q![1]! + wr * r![1]!;
              }
            }

            throw new Error(`no triangle of the land at ${u},${v}`);
          },
          // Where in each triangle to look: its corners, along its sides and inside it.
          inside = [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
            [0.5, 0.5, 0],
            [0, 0.5, 0.5],
            [0.5, 0, 0.5],
            [1 / 3, 1 / 3, 1 / 3],
            [0.6, 0.2, 0.2],
            [0.2, 0.6, 0.2],
            [0.2, 0.2, 0.6],
          ];
        let off = 0,
          under = 0,
          looked = 0,
          upward = true,
          area = 0;

        built.forEach(({ u: cu, v: cv, river }) => {
          if (river === null) {
            return;
          }

          const { positions, indices } = river,
            point = (n: number): [number, number, number] => [
              cu + positions[n * 3]!,
              positions[n * 3 + 1]!,
              cv + positions[n * 3 + 2]!,
            ];

          upward &&= facingUp(river);
          area += flatArea(river);

          for (let at = 0; at < indices.length; at += 3) {
            const corners = [
                point(indices[at]!),
                point(indices[at + 1]!),
                point(indices[at + 2]!),
              ],
              // Over the sea's level at every corner: none's been kept at or under it (`top`, or a river's held at the
              //  sea's), so it's all at its lift over the land, a mouth's dip included (#1528).
              over = corners.every(([, level]) => level > 0);

            inside.forEach((weights) => {
              const [u, level, v] = [0, 1, 2].map((axis) =>
                  weights.reduce(
                    (sum, weight, corner) =>
                      sum + weight * corners[corner]![axis]!,
                    0
                  )
                ) as [number, number, number],
                ground = drawnAt(u, v);

              looked++;

              if (over) {
                off = Math.max(off, Math.abs(level - ground - RIVER_LIFT));
              } else if (level > 0 && level < ground - 1e-9) {
                // Under the land where it's drawn: under the sea's surface, a mouth's isn't (`riverMaterial.ts`).
                under++;
              }
            });
          }
        });

        expect(
          `${topologyId}${
            seed === 1 ? '' : `, relief seed ${seed}`
          }, ${label}: each course’s water is drawn once, facing up, and wherever it’s over the sea’s level, exactly its lift over the land as its mesh draws it, everywhere; never under it`,
          [
            Math.abs(area - expectedArea) < 1e-6,
            upward,
            looked > 1000,
            // To the rounding of the chunk's points, 32 bits each, as the land's are.
            off < 1e-6,
            under,
          ],
          [true, true, true, true, 0]
        );

        return built;
      },
      built = waterOn('grassland and a river from hills', relief),
      // Civ2's River on hills and mountains, branching where they meet: where courses cut each other's banks, and the
      //  land's mesh is creased under the water.
      rugged = (x: number, y: number): string =>
        key([x, y]) === key(sea)
          ? 'Ocean'
          : ['Mountains', 'Hills', 'Grassland', 'Hills'][(x * 5 + y * 3) % 4]!,
      branch = topology.neighbour(chain[2]![0], chain[2]![1], edges[0]!)!,
      ruggedRivers = new Set(
        [
          ...chain,
          branch,
          topology.neighbour(branch[0], branch[1], edges[0]!)!,
        ].map(key)
      );

    waterOn(
      'Civ2’s rivers on hills and mountains, branching',
      createRelief({
        seed,
        layout,
        source: sourceFor(topology, rugged, (x, y) =>
          ruggedRivers.has(`${x},${y}`)
        ),
      })
    );

    expect(
      `${label}: the world’s chunks are several, and more than one has water`,
      [
        built.length > 4,
        built.filter(({ river }) => river !== null).length > 1,
      ],
      [true, true]
    );

    // A square changed: the land changes only on the squares refresh says and their neighbours, and refreshed, it's as
    //  if made afresh. Hills beside the river, which lower its level; a square of the river gone; the square never seen
    //  seen, with its river; the sea gone, and the mouth with it; and a river beside the lone one, its terrain as it was,
    //  as Civ2's River is a feature on any land.
    const changing = createRelief({
        seed,
        layout,
        source: sourceFor(topology, terrainAt, riverAt),
      }),
      beside = topology.neighbour(chain[2]![0], chain[2]![1], b)!,
      // The sea at a corner of the river's middle, where there is one, or else beside it: its level falls, and its
      //  courses' with it, all the way to the squares beyond, two from the sea.
      cornered = [
        ...topology
          .directions()
          .filter((direction) => !edges.includes(direction)),
        ...edges,
      ]
        .map((direction) =>
          topology.neighbour(chain[2]![0], chain[2]![1], direction)
        )
        .find(
          (square): square is [number, number] =>
            square !== null &&
            !named.has(key(square)) &&
            key(square) !== key(sea)
        )!,
      // And the sea at a corner of its first square, away from it, across no edge from any of it: no course reaches into
      //  it, but the land each looks at round its first square is blended from it. None on the hex grid, whose
      //  neighbours are all across an edge.
      edgeOf = (square: [number, number]) =>
        edges
          .map((direction) =>
            topology.neighbour(square[0], square[1], direction)
          )
          .filter((n): n is [number, number] => n !== null)
          .map(key),
      offCorner = topology
        .directions()
        .map((direction) =>
          topology.neighbour(chain[0]![0], chain[0]![1], direction)
        )
        .find(
          (square): square is [number, number] =>
            square !== null &&
            !named.has(key(square)) &&
            !chain.some((link) => edgeOf(link).includes(key(square)))
        ),
      changes: [[number, number], string][] = [
        ...(offCorner === undefined
          ? []
          : [[offCorner, 'Ocean'] as [[number, number], string]]),
        [cornered, 'Ocean'],
        [beside, 'Hills'],
        [chain[1]!, 'Grassland'],
        [hidden, 'Grassland'],
        [sea, 'Grassland'],
        [topology.neighbour(lone[0], lone[1], a)!, '+river'],
      ],
      points: [number, number][] = [];

    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const [u, v] = layout.centre(x, y);

        [-0.35, 0, 0.35].forEach((du) =>
          [-0.35, 0, 0.35].forEach((dv) => points.push([u + du, v + dv]))
        );
      }
    }

    const wrong: string[] = [];

    changes.forEach(([square, name]) => {
      const before = points.map(([u, v]) => changing.height(u, v));

      if (name === '+river') {
        rivers.add(key(square));
      } else {
        terrains.set(key(square), name);
      }

      if (name !== 'River' && name !== '+river' && river.has(key(square))) {
        rivers.delete(key(square));
      }

      // The squares refresh says, and the changed square's neighbours, which its terrain's blended into.
      const reshaped = changing.refresh([square]),
        covered = new Set([
          ...reshaped.map(key),
          ...topology
            .directions()
            .map((direction) =>
              topology.neighbour(square[0], square[1], direction)
            )
            .filter((n): n is [number, number] => n !== null)
            .map(key),
        ]),
        fresh = createRelief({
          seed,
          layout,
          source: sourceFor(topology, terrainAt, riverAt),
        });

      points.forEach(([u, v], at) => {
        const [x, y] = layout.tileAt(u, v),
          wrapped: [number, number] = [
            ((x % width) + width) % width,
            ((y % height) + height) % height,
          ];

        if (
          changing.height(u, v) !== before[at] &&
          !covered.has(key(wrapped))
        ) {
          wrong.push(`${key(square)} → ${key(wrapped)}`);
        }

        if (
          JSON.stringify(changing.sample(u, v)) !==
          JSON.stringify(fresh.sample(u, v))
        ) {
          wrong.push(`${key(square)}: not as made afresh at ${u},${v}`);
        }
      });
    });

    expect(
      `${label}: a square changed by a river changes the land only on the squares refresh says and the square’s neighbours, and refreshed, it's as if made afresh`,
      wrong.slice(0, 5),
      []
    );
  })
);

// On each grid, a river winding from square to square (#1497), straight on and round corners: through each square, its
//  two courses meet at the square's middle going the same way, so it turns there no more than it does from point to
//  point along either, rather than kinking.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    key = ([x, y]: readonly [number, number]) => `${x},${y}`,
    directions = topology.edgeDirections(),
    path: [number, number][] = [[2, 1]];

  // Two steps one way, then turning by turns to the next way round and back, and on.
  [0, 0, 1, 1, 0, 1, 1, 1, 0, 0, 1].forEach((turn) => {
    const [x, y] = path[path.length - 1]!,
      next = topology.neighbour(
        x,
        y,
        directions[(1 + turn) % directions.length]!
      );

    if (next !== null && !path.some((there) => key(there) === key(next))) {
      path.push(next);
    }
  });

  const rivers = new Set(path.map(key)),
    relief = createRelief({
      layout,
      source: sourceFor(
        topology,
        () => 'Grassland',
        (x, y) => rivers.has(`${x},${y}`)
      ),
    }),
    // Each course's ends, by where they are, each with the way out of that end along the course, and the most it
    //  turns from point to point.
    ends = new Map<string, { way: [number, number]; turns: number }[]>(),
    unit = (u: number, v: number): [number, number] => {
      const size = Math.hypot(u, v);

      return [u / size, v / size];
    };

  relief.courses().forEach(({ course: { points }, u, v }) => {
    const at = (step: number): [number, number] => [
        points[step * 2]!,
        points[step * 2 + 1]!,
      ],
      ways = Array.from({ length: STEPS }, (_, step) => {
        const [au, av] = at(step),
          [bu, bv] = at(step + 1);

        return unit(bu - au, bv - av);
      }),
      turns = Math.max(
        ...ways
          .slice(1)
          .map((way, step) =>
            Math.acos(
              Math.min(1, way[0] * ways[step]![0] + way[1] * ways[step]![1])
            )
          )
      ),
      add = (pu: number, pv: number, way: [number, number]) => {
        const where = `${(u + pu).toFixed(4)},${(v + pv).toFixed(4)}`;

        ends.set(where, [...(ends.get(where) ?? []), { way, turns }]);
      },
      [lu, lv] = at(STEPS);

    if (lu === 0 && lv === 0) {
      return;
    }

    add(0, 0, ways[0]!);
    add(lu, lv, [-ways[STEPS - 1]![0], -ways[STEPS - 1]![1]]);
  });

  const through = [...ends.values()].filter((meeting) => meeting.length === 2),
    kinked = through.filter(([a, b]) => {
      const kink =
        Math.PI -
        Math.acos(
          Math.max(
            -1,
            Math.min(1, a!.way[0] * b!.way[0] + a!.way[1] * b!.way[1])
          )
        );

      return kink > Math.max(a!.turns, b!.turns) + 1e-6;
    });

  expect(
    `${topologyId}: a river winding through squares turns at each square's middle no more than along its courses`,
    [path.length >= 8, through.length >= 6, kinked.length],
    [true, true, 0]
  );
});

// On each grid, a river two squares long (#1497), and another square of river beyond its far end, from the end that
//  makes it: the course between the first two leaves its far end as the river goes through it, so it turns, though
//  neither of its squares changed; refreshed with the new square, the land's as if made afresh, its levels too.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    key = ([x, y]: readonly [number, number]) => `${x},${y}`,
    edges = (square: readonly [number, number]) =>
      topology
        .edgeDirections()
        .map((direction) => topology.neighbour(square[0], square[1], direction))
        .filter((there): there is [number, number] => there !== null),
    first: [number, number] = [5, 3],
    // Down the world from the first, so the first makes their course.
    far = edges(first).find(([x, y]) => y > first[1])!,
    beyond = edges(far).find(
      (there) =>
        there[1] > far[1] &&
        !edges(first).some((near) => key(near) === key(there))
    )!,
    rivers = new Set([key(first), key(far)]),
    terrainAt = (x: number, y: number): string =>
      (x + y) % 3 === 0 ? 'Hills' : 'Grassland',
    riverAt = (x: number, y: number) => rivers.has(`${x},${y}`),
    changing = createRelief({
      layout,
      source: sourceFor(topology, terrainAt, riverAt),
    }),
    [fu, fv] = layout.centre(...first),
    // The course the first square makes, as it's drawn.
    shape = () =>
      JSON.stringify(
        changing.courses().find(({ u, v }) => Math.hypot(u - fu, v - fv) < 1e-9)
          ?.course.points
      ),
    before = shape();

  rivers.add(key(beyond));
  changing.refresh([beyond]);

  const fresh = createRelief({
      layout,
      source: sourceFor(topology, terrainAt, riverAt),
    }),
    wrong: string[] = [],
    [bu, bv] = layout.centre(...beyond);

  for (let u = Math.min(fu, bu) - 1.5; u <= Math.max(fu, bu) + 1.5; u += 0.1) {
    for (
      let v = Math.min(fv, bv) - 1.5;
      v <= Math.max(fv, bv) + 1.5;
      v += 0.1
    ) {
      if (
        JSON.stringify(changing.sample(u, v)) !==
        JSON.stringify(fresh.sample(u, v))
      ) {
        wrong.push(`${u.toFixed(1)},${v.toFixed(1)}`);
      }
    }
  }

  expect(
    `${topologyId}: a river beyond a course's far end turns it, and refreshed with it, the land's as if made afresh`,
    [
      changing.courses().length,
      JSON.stringify(changing.courses().map(({ course }) => course.points)) ===
        JSON.stringify(fresh.courses().map(({ course }) => course.points)),
      before !== undefined && shape() !== before,
      wrong.slice(0, 3),
    ],
    [2, true, true, []]
  );
});

// White water (`foamAt`): none where the water falls less steeply than `RAPIDS.from`, all white from `RAPIDS.full`, and
//  between, more the steeper, east or south; none where it's at the sea's level, flat, however the land under it falls;
//  by the slope just either side of a point, not a bank a little off. Each point of a river's water as white as
//  `foamAt` says there.
{
  const sloping = (east: number, south = 0, at = 0.05): Ground => ({
      at: (u, v) => at + east * u + south * v,
      spacingU: 0.125,
      spacingV: 0.125,
    }),
    middle = (RAPIDS.from + RAPIDS.full) / 2,
    course = courseFrom(0, 0, 1, 0, { seed: 5 }),
    into: RibbonMesh = {
      positions: [],
      indices: [],
      foam: [],
      deep: [],
      toSea: [],
      land: [],
      flow: [],
    },
    steep = sloping(middle, 0.05),
    // Flat, then a bank rising 1 in 1 from 0.03 east of (2, 3), its cells far taller than they're wide: the slope at
    //  (2, 3) is taken just either side of it, across, not half a cell off, on the bank, nor half a cell down.
    creased: Ground = {
      at: (u) => 0.05 + Math.max(0, u - 2.03),
      spacingU: 0.125,
      spacingV: 2,
    };

  course.levels = course.widths.map(() => 0.02);
  ribbonOf(course, 3, 4, into, steep);

  expect(
    'white water: none under its least slope, all white from its most, between more the steeper, either way; none at the sea’s level; none beside a bank, all on it; each point as white as where it is says',
    [
      foamAt(sloping(0), 2, 3),
      foamAt(sloping(0.06), 2, 3),
      Number(foamAt(sloping(RAPIDS.from), 2, 3).toFixed(9)),
      foamAt(sloping(RAPIDS.full), 2, 3),
      foamAt(sloping(0.4), 2, 3),
      Number(foamAt(sloping(middle), 2, 3).toFixed(9)),
      Math.abs(
        foamAt(sloping(0, -middle, 1), 2, 3) - foamAt(sloping(middle), 2, 3)
      ) < 1e-9,
      foamAt(sloping(RAPIDS.from * 0.8, RAPIDS.from * 0.8), 2, 3) > 0,
      foamAt(sloping(0.4, 0, -2), 2, 3),
      foamAt(creased, 2, 3),
      foamAt(creased, 2.06, 3),
      into.foam.length === into.positions.length / 3 && into.foam.length > 0,
      into.foam.every(
        (white, at) =>
          white ===
          foamAt(steep, into.positions[at * 3]!, into.positions[at * 3 + 2]!)
      ),
    ],
    [0, 0, 0, 1, 1, 0.5, true, true, 0, 0, 1, true, true]
  );
}

// Through the land, on each grid, chunks four across: a river east from (1, 5) to the sea, along the grid's edges,
//  through mountains, hills and grassland. Civ1's, on River squares in their valleys, never breaks white. Civ2's, a
//  feature on the mountains and hills themselves, breaks white where it falls from them. Wherever two chunks' water has
//  a point at the same place on the world, it's as white in both, white water too, on some grid. And the same world
//  turned round 5 squares east and 4 down, so its river runs across the world's edge and over its poles (the grids
//  here all wrap north to south): the chunks either side of each lay its water as deep and as much the sea's (#1525).
{
  const shared: number[][] = [],
    // Whether, on the world turned round, some place's water is drawn by chunks either side of its edge, and of its
    //  poles.
    wraps: [topologyId: TopologyId, edge: boolean, poles: boolean][] = [],
    overlaps: number[][][] = [],
    // Whether each chunk's water carries the land's height under each of its points (`RibbonMesh#land`).
    landed: boolean[] = [],
    toSeas: number[] = [],
    deeps: number[] = [],
    worlds = ids.map((topologyId) => {
      const topology = topologyFor({ width, height, topologyId }),
        layout: GroundLayout = groundLayoutFor({
          width,
          height,
          topologyId,
          wrapsY: topology.wrapsY(),
        }),
        period = layout.period(),
        eastOf = (x: number) => layout.centre(x, 5)[0],
        land = (x: number, y: number) => {
          const [u] = layout.centre(x, y);

          return u >= 11
            ? 'Ocean'
            : u < 4
            ? 'Mountains'
            : u < 7
            ? 'Hills'
            : 'Grassland';
        },
        // Each step on to the neighbour across an edge furthest east, short of the sea.
        chain = new Set<string>();
      let at: [number, number] | null = [1, 5];

      while (at !== null) {
        chain.add(`${at[0]},${at[1]}`);

        const here = layout.centre(at[0], at[1])[0],
          [next]: [number, number][] = topology
            .edgeDirections()
            .map((direction) => topology.neighbour(at![0], at![1], direction))
            .filter(
              (square): square is [number, number] =>
                square !== null &&
                layout.centre(square[0], square[1])[0] > here + 0.1 &&
                land(square[0], square[1]) !== 'Ocean'
            )
            .sort(
              ([ax, ay], [bx, by]) =>
                layout.centre(bx, by)[0] - layout.centre(ax, ay)[0]
            );

        at = next ?? null;
      }

      const river = (x: number, y: number) => chain.has(`${x},${y}`),
        foamOf = (
          terrainAt: (x: number, y: number) => string,
          riverAt: (x: number, y: number) => boolean = river,
          seed = 1
        ) => {
          const relief = createRelief({
              seed,
              layout,
              source: sourceFor(topology, terrainAt, riverAt),
            }),
            grid = chunkGrid(layout, height, { size: 4 }),
            // Each point's whiteness, and the chunk that drew it, by where it is on the world, to a hundred-thousandth;
            //  and how deep it is and how much the sea's.
            byPlace = new Map<
              string,
              [
                chunk: number,
                white: number,
                deep: number,
                toSea: number,
                u: number,
                v: number
              ][]
            >();

          for (let at = 0; at < grid.chunksU * grid.chunksV; at++) {
            const chunk = buildChunk(
              grid,
              relief,
              at % grid.chunksU,
              Math.floor(at / grid.chunksU)
            );

            if (chunk.river !== null) {
              landed.push(
                chunk.river.land.length === chunk.river.positions.length / 3 &&
                  chunk.river.land.some((height) => height !== 0)
              );
            }

            chunk.river?.foam.forEach((white, point) => {
              // On the world's first copy, to a hundred-thousandth, a point a hair under the period at 0 with those a
              //  hair over it.
              const onWorld = (at: number, period: number | null): number => {
                  const on =
                    period === null ? at : ((at % period) + period) % period;

                  return period !== null && on.toFixed(5) === period.toFixed(5)
                    ? 0
                    : Number(on.toFixed(5));
                },
                u = onWorld(
                  chunk.river!.positions[point * 3]! + chunk.u,
                  period.u
                ),
                v = onWorld(
                  chunk.river!.positions[point * 3 + 2]! + chunk.v,
                  period.v
                ),
                key = `${u.toFixed(5)},${v.toFixed(5)}`;

              byPlace.set(key, [
                ...(byPlace.get(key) ?? []),
                [
                  at,
                  white,
                  chunk.river!.deep[point]!,
                  chunk.river!.toSea[point]!,
                  u,
                  v,
                ],
              ]);
            });
          }

          return [...byPlace.values()];
        },
        civ1Terrain = (x: number, y: number) =>
          river(x, y) ? 'River' : land(x, y),
        civ1 = foamOf(civ1Terrain),
        // And at other relief seeds, its courses bent other ways: a mouth's water, where it comes down to the sea,
        //  falls as steeply as about 0.12 on some, under `RAPIDS.from` (#1572).
        civ1Bent = [6, 8, 9].map((seed) => foamOf(civ1Terrain, river, seed)),
        civ2 = foamOf(land),
        // Turned round: what's at (`x`, `y`) is what was 5 squares east and 4 down, an even number of rows, so each row
        //  is laid as it was.
        turned =
          <T>(at: (x: number, y: number) => T) =>
          (x: number, y: number): T =>
            at((x + 5) % width, (y + 4) % height),
        // And a short river south from (2, 7), on to the neighbour across an edge furthest south each step, over the
        //  poles.
        overPoles = new Set<string>();
      let south: [number, number] | null = [2, 7];

      for (let step = 0; step < 5 && south !== null; step++) {
        overPoles.add(`${south[0]},${south[1]}`);

        const [, here] = layout.centre(south[0], south[1]),
          [next]: [number, number][] = topology
            .edgeDirections()
            .map((direction) =>
              topology.neighbour(south![0], south![1], direction)
            )
            .filter((square): square is [number, number] => square !== null)
            // Down the world, taking the poles round.
            .map((square): [[number, number], number] => {
              const [, there] = layout.centre(square[0], square[1]);

              return [
                square,
                ((((there - here) % period.v!) + period.v! * 1.5) % period.v!) -
                  period.v! / 2,
              ];
            })
            .filter(([, down]) => down > 0.1)
            .sort(([, a], [, b]) => b - a)
            .map(([square]) => square);

        south = next ?? null;
      }

      const wrappedRiver = (x: number, y: number) =>
          turned(river)(x, y) || overPoles.has(`${x},${y}`),
        wrapped = foamOf(
          (x, y) => (wrappedRiver(x, y) ? 'River' : turned(land)(x, y)),
          wrappedRiver
        ),
        { chunksU } = chunkGrid(layout, height, { size: 4 }),
        whites = (places: (readonly number[])[][]) =>
          places.flatMap((drawn) => drawn.map(([, white]) => white));

      // A place drawn by chunks either side of a seam, at the world's edge (`u` at 0) or its poles (`v` at 0): by two
      //  chunks in different columns, or rows, there. Within a square of it: each course's water is drawn by the chunk
      //  that has its start, so two chunks share a point where courses meet, at a square's middle, half a square from
      //  the seam; a seam between chunks inside the world is 3 squares or more further off on every grid here.
      const acrossSeam = (axis: 4 | 5, of: (chunk: number) => number) =>
        wrapped.some(
          (drawn) =>
            drawn.some(
              (place) =>
                Math.min(
                  place[axis],
                  (axis === 4 ? period.u! : period.v!) - place[axis]
                ) < 1
            ) && new Set(drawn.map(([chunk]) => of(chunk))).size > 1
        );

      wraps.push([
        topologyId,
        acrossSeam(4, (chunk) => chunk % chunksU),
        acrossSeam(5, (chunk) => Math.floor(chunk / chunksU)),
      ]);

      // Where two courses or chunks drew water at one place: as deep, and as much the sea's, in each.
      overlaps.push(
        ...[...civ1, ...civ2, ...wrapped]
          .filter((drawn) => drawn.length > 1)
          .map((drawn) => drawn.map(([, , deep, toSea]) => [deep, toSea]))
      );
      // Civ1's, with no white water: its depth, and how much it's the sea's, at its mouth all of it.
      deeps.push(...civ1.flatMap((drawn) => drawn.map(([, , deep]) => deep)));
      toSeas.push(
        ...civ1.flatMap((drawn) => drawn.map(([, , , toSea]) => toSea))
      );

      // Where two chunks, not one, drew water at one place.
      shared.push(
        ...[...civ1, ...civ2]
          .filter((drawn) => new Set(drawn.map(([chunk]) => chunk)).size > 1)
          .map((drawn) => drawn.map(([, white]) => white))
      );

      return [
        topologyId,
        chain.size >= 6 && eastOf(1) < 4,
        [civ1, ...civ1Bent].every(
          (each) =>
            whites(each).length > 0 &&
            whites(each).every((white) => white === 0)
        ),
        whites(civ2).some((white) => white > 0.25),
        whites(civ2).some((white) => white === 0),
      ];
    });

  expect(
    'white water through the land, on each grid: none on Civ1’s River squares in their valleys; some on Civ2’s, where it falls from mountains and hills; at a place two chunks’ water shares, as white in both, white water at some',
    [
      worlds,
      shared.some((whites) => whites.some((white) => white > 0)),
      shared.every((whites) =>
        whites.every((white) => Math.abs(white - whites[0]!) < 1e-6)
      ),
    ],
    [ids.map((topologyId) => [topologyId, true, true, true, true]), true, true]
  );

  expect(
    'how deep the water is through the land, on each grid: all the way down its middles, none at its banks; up a river none the sea’s, at its mouth all of it; where two courses or chunks draw water at one place, across the world’s edge and its poles too, as deep and as much the sea’s in each; and each chunk’s water carries the land’s height under each point',
    [
      deeps.some((deep) => deep === 1),
      deeps.some((deep) => deep < 0.05),
      deeps.every((deep) => deep >= 0 && deep <= 1),
      overlaps.length > 0,
      Math.max(...toSeas) === 1 && Math.min(...toSeas) === 0,
      // To a thousandth: points at one place to a hundred-thousandth, as chunks' meshes keep them, can be that far
      //  apart, and at a bank depth changes by up to 1 over the water's half-width (`RIVER_WIDTH`) across.
      overlaps.every((drawn) =>
        drawn.every(
          ([deep, toSea]) =>
            Math.abs(deep! - drawn[0]![0]!) < 1e-3 &&
            Math.abs(toSea! - drawn[0]![1]!) < 1e-3
        )
      ),
      landed.length > 0 && landed.every(Boolean),
    ],
    [true, true, true, true, true, true, true]
  );
  expect(
    'through the land, turned round so its river runs across the world’s edge and over its poles: on each grid, some of its water is drawn by chunks either side of each',
    wraps,
    ids.map((topologyId) => [topologyId, true, true])
  );
}

// The white water's noise (`latticeOf`): a whole number of its cells in each period of the world, about as many to a
//  unit as asked, so it's the same at every copy of the world; down a world that doesn't repeat, as many as asked.
{
  const fits = (period: { u: number; v: number | null }, perUnit: number) => {
    const [scaleU, scaleV, cellsU, cellsV] = latticeOf(period, perUnit);

    return [
      Number.isInteger(cellsU) && near(scaleU * period.u, cellsU),
      Math.abs(scaleU / perUnit - 1) < 0.05,
      period.v === null
        ? cellsV === 0 && scaleV === perUnit
        : Number.isInteger(cellsV) &&
          cellsV > 0 &&
          near(scaleV * period.v, cellsV) &&
          Math.abs(scaleV / perUnit - 1) < 0.05,
    ];
  };

  expect(
    'white water’s noise: a whole number of its cells to each period of the world, about as many to a unit as asked; down a world that doesn’t repeat, as many as asked',
    [
      fits({ u: 12, v: null }, 22),
      fits({ u: 97.3, v: 64.6 }, 66),
      fits({ u: 8, v: 6.93 }, 22),
    ],
    [
      [true, true, true],
      [true, true, true],
      [true, true, true],
    ]
  );
}

// On each grid, a square never seen among mountains (#1393), with a river round it through every square beside it, and
//  with one along the row above it: where the river cuts the land seen at its edges (its banks reach them on the hex
//  grid, from the row above where it bends near, and hardly or not at all on the square and the iso), it cuts the land
//  carried on into the square never seen as it cuts the land seen, so there's no wall there; but not under sea level.
//  Each cut's measured against the same land with no river, made with the same seed, as the seed shapes the land too.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    unseen: [number, number] = [5, 5],
    ring = new Set(
      topology
        .directions()
        .map((direction) => topology.neighbour(...unseen, direction))
        .filter((square): square is [number, number] => square !== null)
        .map(([x, y]) => `${x},${y}`)
    ),
    terrainAt = (x: number, y: number): string =>
      x === unseen[0] && y === unseen[1] ? 'Unknown' : 'Mountains',
    dryOf = (seed: number) =>
      createRelief({
        layout,
        seed,
        source: sourceFor(topology, terrainAt, () => false),
      }),
    // Each with the land with no river, the same seed's.
    reliefs = [
      [
        createRelief({
          layout,
          seed: 1,
          source: sourceFor(topology, terrainAt, (x, y) =>
            ring.has(`${x},${y}`)
          ),
        }),
        dryOf(1),
      ] as const,
      // As each bends its own way, a few: some bend near enough to cut it, and none so near its bed's beside it.
      ...[1, 2, 3, 4, 5, 6, 7, 8].map(
        (seed) =>
          [
            createRelief({
              layout,
              seed,
              source: sourceFor(
                topology,
                terrainAt,
                (x, y) => y === unseen[1] - 1 && x >= 2 && x <= 9
              ),
            }),
            dryOf(seed),
          ] as const
      ),
    ],
    [cu, cv] = layout.centre(...unseen),
    outline = layout.outline(...unseen),
    walls: string[] = [];
  let cutAtEdge = 0,
    under = 0;

  reliefs.forEach(([relief, dry]) =>
    outline.forEach(([au, av], corner) => {
      const [bu, bv] = outline[(corner + 1) % outline.length]!;

      for (let step = 1; step < 40; step++) {
        const along = step / 40,
          pu = au + (bu - au) * along,
          pv = av + (bv - av) * along,
          du = (pu - cu) * 1e-7,
          dv = (pv - cv) * 1e-7,
          inside = relief.height(pu - du, pv - dv),
          outside = relief.height(pu + du, pv + dv);

        cutAtEdge += outside < dry.height(pu + du, pv + dv) - 0.02 ? 1 : 0;
        under += inside < 0 ? 1 : 0;

        if (Math.abs(inside - outside) > 1e-6) {
          walls.push(`${corner}@${along}: ${inside} ${outside}`);
        }
      }
    })
  );

  expect(
    `${topologyId}: a river round a square never seen, or beside it, cuts the land carried on into it as it cuts the land seen, with no step at their edge, and not under sea level`,
    [topologyId !== 'hex-odd-r' || cutAtEdge > 0, walls.slice(0, 3), under],
    [true, [], 0]
  );
});

// On each grid, a square never seen beside a river's mouth (#1393): a river square of low grassland beside it, and the
//  sea beside both. The mouth's bed runs on under the sea, and into the square never seen as it
//  does beside it, so its water and the sea's run on under the cloud's soft edge with no wall of land between.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    unseen: [number, number] = [5, 5],
    key = ([x, y]: [number, number]) => `${x},${y}`,
    beside = (square: [number, number], edgesOnly: boolean) =>
      (edgesOnly ? topology.edgeDirections() : topology.directions())
        .map((direction) => topology.neighbour(...square, direction))
        .filter((there): there is [number, number] => there !== null),
    around = new Set(beside(unseen, false).map(key)),
    // A river square across an edge from it, and the sea across an edge from that and beside the square never seen.
    mouths = beside(unseen, true).flatMap((river) =>
      beside(river, true)
        .filter((sea) => around.has(key(sea)))
        .map((sea): [[number, number], [number, number]] => [river, sea])
    ),
    steps: string[] = [];
  let low = 0;

  mouths.forEach(([river, sea]) => {
    const terrainAt = (x: number, y: number): string =>
        x === unseen[0] && y === unseen[1]
          ? 'Unknown'
          : key([x, y]) === key(sea)
          ? 'Ocean'
          : 'Grassland',
      relief = createRelief({
        layout,
        source: sourceFor(
          topology,
          terrainAt,
          (x, y) => key([x, y]) === key(river)
        ),
      }),
      [cu, cv] = layout.centre(...unseen),
      outline = layout.outline(...unseen);

    outline.forEach(([au, av], corner) => {
      const [bu, bv] = outline[(corner + 1) % outline.length]!;

      for (let step = 0; step < 20; step++) {
        const pu = au + ((bu - au) * (step + 0.5)) / 20,
          pv = av + ((bv - av) * (step + 0.5)) / 20,
          du = (pu - cu) * 1e-7,
          dv = (pv - cv) * 1e-7,
          here = relief.height(pu - du, pv - dv),
          there = relief.height(pu + du, pv + dv);

        low = Math.min(low, here);

        if (Math.abs(here - there) > 1e-6) {
          steps.push(
            `${key(river)} to ${key(sea)} ${corner}: ${here} ${there}`
          );
        }
      }
    });
  });

  expect(
    `${topologyId}: beside a river's mouth, its bed and the sea's floor carry on into a tile never seen, under sea level, with no step at their edge`,
    // On staggered-iso, no edge of it is beside the sea here, only a corner.
    [
      mouths.length > 0,
      steps.slice(0, 3),
      topologyId === 'staggered-iso' || low < 0,
    ],
    [true, [], true]
  );
});

// A mouth into a sea one square across, on each grid: its channel cuts no lower the land of the squares past that sea
//  (its far shore), however wide it opens at the coast, even through hills.
{
  const cut = ids.map((topologyId) => {
    const topology = topologyFor({ width, height, topologyId }),
      layout = groundLayoutFor({
        width,
        height,
        topologyId,
        wrapsY: topology.wrapsY(),
      }),
      key = ([x, y]: [number, number]) => `${x},${y}`,
      sea: [number, number] = [7, 5],
      river = [
        [5, 5],
        [6, 5],
      ].map((at) => key(at as [number, number])),
      terrainAt = (x: number, y: number): string =>
        key([x, y]) === key(sea)
          ? 'Ocean'
          : river.includes(key([x, y]))
          ? 'River'
          : 'Hills',
      [wet, dry] = [true, false].map((rivers) =>
        createRelief({
          layout,
          source: sourceFor(topology, terrainAt, (x, y) =>
            rivers ? river.includes(key([x, y])) : false
          ),
        })
      ),
      beside = (at: [number, number]) =>
        topology
          .directions()
          .map((direction) => topology.neighbour(...at, direction as never))
          .filter((square): square is [number, number] => square !== null),
      near = new Set([[6, 5] as [number, number], ...beside([6, 5])].map(key)),
      // The sea's neighbours the river's square isn't beside: across the sea from it.
      far = beside(sea).filter((square) => !near.has(key(square))),
      // And those it is beside, on the coast either side of its mouth: on the iso and hex grids, its channel's wider at
      //  the coast than the edge the two squares share, so it cuts into them too (#1528), but only within its
      //  widest, its bed and its bank of its course.
      flanks = beside(sea).filter(
        (square) => near.has(key(square)) && key(square) !== key([6, 5])
      ),
      reach = RIVER_WIDTH * MOUTH + FLOOR + BANK,
      // How far (`u`, `v`) is from the nearest of the courses reaching into the square at (`x`, `y`), along the
      //  straight lines between their points.
      fromCourses = (x: number, y: number, u: number, v: number): number =>
        Math.min(
          ...wet.coursesAt(x, y).flatMap(({ points }) =>
            points.slice(1).map(([bu, bv], at) => {
              const [au, av] = points[at]!,
                t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((u - au) * (bu - au) + (v - av) * (bv - av)) /
                      Math.max(1e-12, (bu - au) ** 2 + (bv - av) ** 2)
                  )
                );

              return Math.hypot(u - au - (bu - au) * t, v - av - (bv - av) * t);
            })
          )
        );
    let lowest = 0,
      flankCut = 0,
      flankFar = 0;

    flanks.forEach(([x, y]) => {
      const [cu, cv] = layout.centre(x, y);

      for (let i = 0; i < 20; i++) {
        for (let j = 0; j < 20; j++) {
          const u = cu - 0.45 + (i * 0.9) / 19,
            v = cv - 0.45 + (j * 0.9) / 19;

          if (
            key(layout.tileAt(u, v)) !== `${x},${y}` ||
            wet.height(u, v) - dry.height(u, v) > -1e-9
          ) {
            continue;
          }

          flankCut++;
          flankFar = Math.max(flankFar, fromCourses(x, y, u, v));
        }
      }
    });

    far.forEach(([x, y]) => {
      const [cu, cv] = layout.centre(x, y);

      for (let i = 0; i < 20; i++) {
        for (let j = 0; j < 20; j++) {
          const u = cu - 0.45 + (i * 0.9) / 19,
            v = cv - 0.45 + (j * 0.9) / 19;

          lowest = Math.min(lowest, wet.height(u, v) - dry.height(u, v));
        }
      }
    });

    return [
      topologyId,
      far.length > 0,
      lowest > -1e-9,
      flanks.length > 0,
      (topologyId === 'square' || flankCut > 0) && flankFar < reach,
    ];
  });

  expect(
    'a mouth into a sea a square across, on each grid: the land across the sea from it isn’t cut lower; the coast either side of it, cut on iso and hex, only within its widest, bed and bank of its course',
    cut,
    ids.map((topologyId) => [topologyId, true, true, true, true])
  );
}

// How much of a river's mouth each point of the land is, for the sea's foam (`ChunkMesh#mouth`): on a square world 16
//  by 8, the sea at its west edge, a river along row 4 from (2, 4) runs into it at the coast. Across its water at the
//  coast, and down its middle out past it where the sea's over its bed, all of each point is, so the sea has no foam
//  across its mouth; it falls smoothly past its banks, so the foam comes back rather than stopping at them; and along
//  the coast away from it, away from the river, and up the river from its mouth, none is.
{
  const topology = topologyFor({ width: 16, height: 8, topologyId: 'square' }),
    layout = groundLayoutFor({
      width: 16,
      height: 8,
      topologyId: 'square',
      wrapsY: topology.wrapsY(),
    }),
    list = (directions: readonly string[], x: number, y: number) =>
      directions
        .map((direction) => topology.neighbour(x, y, direction as never))
        .filter((square): square is [number, number] => square !== null),
    mouthed = createRelief({
      layout,
      source: {
        width: 16,
        height: 8,
        wrapsY: topology.wrapsY(),
        terrainAt: (x) => (x <= 1 ? 'Ocean' : 'Grassland'),
        waterAt: (x) => x <= 1,
        neighbours: (x, y) => list(topology.directions(), x, y),
        riverAt: (x, y) => y === 4 && x >= 2 && x <= 9,
        edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
      },
    }),
    grid = chunkGrid(layout, 8, { size: 4 }),
    // Each point of the land: where it is, how high, and how much of a river's mouth.
    points = Array.from({ length: grid.chunksU * grid.chunksV }, (_, at) =>
      buildChunk(
        grid,
        mouthed,
        at % grid.chunksU,
        Math.floor(at / grid.chunksU)
      )
    ).flatMap(({ u, v, positions, mouth }) =>
      Array.from(mouth, (share, point) => ({
        u: u + positions[point * 3]!,
        y: positions[point * 3 + 1]!,
        v: v + positions[point * 3 + 2]!,
        share: share / 255,
      }))
    ),
    // The square (2, 4)'s middle is at (2.5, 4.5); the coast's at its west edge, u 2, where the mouth's water is at
    //  its widest, `MOUTH` times a river's, each side of its middle, where its course crosses the coast, halfway along
    //  it, as its seeded bend has it (#1572).
    banks = RIVER_WIDTH * MOUTH,
    mouthCourse = mouthed
      .courses()
      .find(({ course, u }) => course.mouth && Math.abs(u - 2.5) < 1e-9)!,
    middle = mouthCourse.v + mouthCourse.course.points[(STEPS / 2) * 2 + 1]!,
    // The land's points along the coast, u 2.
    coastal = points.filter(({ u }) => Math.abs(u - 2) < 0.01),
    across = coastal.filter(({ v }) => Math.abs(v - middle) < banks * 0.8),
    under = points.filter(
      ({ u, v, y }) =>
        y < 0 &&
        u > 1.6 &&
        u < 2.1 &&
        nearestOn(mouthCourse.course, u - mouthCourse.u, v - mouthCourse.v)[0] <
          0.03
    ),
    past = coastal.filter(
      ({ v }) =>
        Math.abs(v - middle) > banks + 0.02 &&
        Math.abs(v - middle) < banks + MOUTH_REACH - 0.02
    ),
    clear = coastal.filter(
      ({ v }) => Math.abs(v - middle) > banks + MOUTH_REACH + 0.02
    ),
    away = points.filter(({ v }) => Math.abs(v - 4.5) > 0.7),
    upriver = points.filter(({ u }) => u > 4);

  expect(
    'all of the land across a river’s mouth at the coast, and under it past the coast, is its mouth’s, so the sea has no foam across it; past its banks, some, falling smoothly; the coast further from it, the land away from the river, and up the river, none',
    [
      across.length > 0 && across.every(({ share }) => share > 0.99),
      under.length > 0 && under.every(({ share }) => share > 0.9),
      past.length > 0 && past.every(({ share }) => share > 0 && share < 1),
      clear.length > 0 && clear.every(({ share }) => share === 0),
      away.every(({ share }) => share === 0),
      upriver.length > 0 && upriver.every(({ share }) => share === 0),
    ],
    [true, true, true, true, true, true]
  );

  // And across its water wherever the land's under `COAST_MOUTH`, all of each point, however much its water's the
  //  sea's by its level, as the sea's drawn there, from a point read between that and its neighbours (#1542).
  const low = points.filter(
    ({ u, v, y }) =>
      y >= 0 && y < COAST_MOUTH && u > 2 && u < 4 && Math.abs(v - 4.5) < 0.03
  );

  expect(
    'across a river’s water where the land’s under `COAST_MOUTH` over the sea’s level, all of each point’s its mouth’s',
    [low.length > 0, low.every(({ share }) => share > 0.99)],
    [true, true]
  );

  // Up its middle from the coast (#1538): all of it's the mouth's there, less and less of it up the mouth's own square,
  //  smoothly, and none from the square's middle on, where the course from it inland starts. And a pond (a river square
  //  on its own, inland) is no mouth anywhere round it.
  const water = waterOf(mouthed.courses()),
    upstream = Array.from({ length: 21 }, (_, step) =>
      water.mouth(2 + step * 0.05, 4.5)
    ),
    ponded = createRelief({
      layout,
      source: {
        width: 16,
        height: 8,
        wrapsY: topology.wrapsY(),
        terrainAt: (x) => (x <= 1 ? 'Ocean' : 'Grassland'),
        waterAt: (x) => x <= 1,
        neighbours: (x, y) => list(topology.directions(), x, y),
        riverAt: (x, y) => x === 9 && y === 2,
        edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
      },
    }),
    pondWater = waterOf(ponded.courses());

  expect(
    'up a river’s middle from the coast, all its mouth’s, less and less up the mouth’s own square, smoothly, none from its middle on; a pond no mouth',
    [
      upstream[0]! > 0.99,
      upstream.every((share, at) => at === 0 || share <= upstream[at - 1]!),
      upstream.slice(10).every((share) => share === 0),
      upstream.filter((share) => share > 0.01 && share < 0.99).length >= 3,
      upstream.every(
        (share, at) => at === 0 || upstream[at - 1]! - share < 0.25
      ),
      ponded.courses().length,
      (ponded.courses()[0]!.course.pond ?? null) !== null,
      Array.from({ length: 21 * 21 }, (_, at) =>
        pondWater.mouth(8.5 + (at % 21) * 0.1, 1.5 + Math.floor(at / 21) * 0.1)
      ).every((share) => share === 0),
    ],
    [true, true, true, true, true, 1, true, true]
  );
}

// Wherever a river's water gives way to the sea's surface (#1538, `riverHidden`: the land under it, and the sea's
//  texture there, both under the sea's level), the sea reads it as a river's mouth, as it reads each point's share
//  between the land's points round it, so it draws no foam and isn't clear there: over 0.9 but where a point's at its
//  bank and the land's points round it reach past its water, and over 0.6 there (as low as 0.67 on other debug worlds;
//  reading the texture half a texel off gives 0.28 to 0.57). Mouths or not, as one coming up
//  from under the sea's level that isn't a mouth gives way to it too. On debug worlds, every chunk.
(
  [
    ['square', 10],
    ['hex-odd-r', 5],
  ] as const
).forEach(([topologyId, seed]) => {
  const { topology, layout, terrain } = generateWorld({
      topologyId,
      width: 80,
      height: 50,
      seed,
      seen: 1,
    }),
    list = (directions: readonly string[], x: number, y: number) =>
      directions
        .map((direction) => topology.neighbour(x, y, direction as never))
        .filter((square): square is [number, number] => square !== null),
    relief = createRelief({
      layout,
      seed,
      source: {
        width: 80,
        height: 50,
        wrapsY: topology.wrapsY(),
        terrainAt: (x, y) => terrain[y]![x]!,
        waterAt: (x, y) => terrain[y]![x] === 'Ocean',
        neighbours: (x, y) => list(topology.directions(), x, y),
        edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
        riverAt: (x, y) => terrain[y]![x] === 'River',
      },
    }),
    grid = chunkGrid(layout, 50),
    { spacingU, spacingV } = grid,
    columns = Math.round(layout.period().u! / spacingU),
    // Down too where the world wraps over its poles, as the texture does.
    period = layout.period().v,
    rows = period === null ? null : Math.round(period / spacingV),
    // The land's points by where they are on the world's grid: how high, and how much of a mouth.
    land = new Map<string, [number, number]>(),
    keyOf = (column: number, row: number) =>
      `${((column % columns) + columns) % columns},${
        rows === null ? row : ((row % rows) + rows) % rows
      }`,
    rivers: [number, number, number][] = [];

  for (let j = 0; j < grid.chunksV; j++) {
    for (let i = 0; i < grid.chunksU; i++) {
      const { u, v, positions, mouth, river } = buildChunk(grid, relief, i, j);

      mouth.forEach((share, point) => {
        land.set(
          keyOf(
            Math.round((u + positions[point * 3]!) / spacingU),
            Math.round((v + positions[point * 3 + 2]!) / spacingV)
          ),
          [positions[point * 3 + 1]!, share / 255]
        );
      });

      if (river !== null) {
        river.land.forEach((under, point) =>
          rivers.push([
            u + river.positions[point * 3]!,
            v + river.positions[point * 3 + 2]!,
            under,
          ])
        );
      }
    }
  }

  // Each of the land's height and its mouth's share, read between its points round (`u`, `v`), as the texture's read.
  const read = (u: number, v: number): [number, number] => {
      const fu = u / spacingU,
        fv = v / spacingV,
        a = Math.floor(fu),
        b = Math.floor(fv),
        tu = fu - a,
        tv = fv - b,
        corners = [
          [a, b, (1 - tu) * (1 - tv)],
          [a + 1, b, tu * (1 - tv)],
          [a, b + 1, (1 - tu) * tv],
          [a + 1, b + 1, tu * tv],
        ] as const;

      return corners.reduce<[number, number]>(
        ([height, share], [column, row, weight]) => {
          const [h, s] = land.get(keyOf(column, row))!;

          return [height + h * weight, share + s * weight];
        },
        [0, 0]
      );
    },
    hidden = rivers
      .map(([u, v, under]) => [under, ...read(u, v)])
      .filter(([under, height]) => under! < 0 && height! < 0)
      .map(([, , share]) => share!);

  expect(
    `${topologyId} (seed ${seed}): wherever a river’s water gives way to the sea’s surface, the sea reads it as a mouth: over 0.9 but at its banks, and over 0.6 there`,
    [
      hidden.length > 100,
      Math.min(...hidden) > 0.6,
      hidden.filter((share) => share < 0.9).length < hidden.length * 0.2,
    ],
    [true, true, true]
  );
});

// How far across a river's water a point is (`across`), whatever its level: all of it in its water and none
//  `MOUTH_REACH` past its banks, though none of it's the sea's, so none of it's a mouth's.
{
  const inland = courseFrom(3, 4, 1, 0, { seed: 5 });

  inland.levels = inland.widths.map(() => 0.05);

  const water = waterOf([{ course: inland, u: 3, v: 4 }]),
    [mu, mv] = pointAlong(inland, STEPS / 2),
    banks = inland.widths[STEPS / 2]!,
    at = (off: number) => water.across(3 + mu, 4 + mv + off);

  expect(
    'how far across a river’s water a point is, whatever its level: all of it in its water, some just past its banks, none `MOUTH_REACH` past them; none of it a mouth’s',
    [
      at(0),
      at(banks * 0.8),
      at(banks + MOUTH_REACH / 2) > 0 && at(banks + MOUTH_REACH / 2) < 1,
      at(banks + MOUTH_REACH + 0.05),
      water.mouth(3 + mu, 4 + mv),
    ],
    [1, 1, true, 0, 0]
  );
}

// A river's width and banks round its bends (#1906): wider round a sharp bend than along a straight run, but as wide at
//  its ends, a square's middle, either way; a mouth's and a pool's as they were. Sand on the inside of a sharp bend,
//  just past the water, none on the outside nor beside a straight run.
{
  const way = (angle: number): [number, number] => [
      Math.cos(angle),
      Math.sin(angle),
    ],
    // Leaving to one side and coming back from it: a sharp bend between, which way it bends at its middle.
    bent = courseFrom(0, 0, 1, 0, {
      seed: 3,
      start: way(RIVER_TURN),
      end: way(-RIVER_TURN),
    }),
    straight = courseFrom(0, 0, 1, 0, { seed: 3, start: [1, 0], end: [1, 0] }),
    // Either side of its middle, a little past its water: on the inside of the bend, and on the outside.
    besideMiddle = (course: typeof bent, side: number): [number, number] => {
      const [mu, mv, du, dv] = pointAlong(course, STEPS / 2),
        length = Math.hypot(du, dv),
        out = course.widths[STEPS / 2]! + 0.03;

      return [mu - (dv / length) * out * side, mv + (du / length) * out * side];
    },
    inward = Math.sign(bent.bends[STEPS / 2]!),
    sandAt = (course: typeof bent, side: number) =>
      cutBy(course, ...besideMiddle(course, side), 0.1)[2];

  [bent, straight].forEach((course) => {
    course.levels = course.widths.map(() => 0.05);
  });

  // No step in its sand anywhere round it, across its water, by its ends or behind them: from point to point a little
  //  apart, on courses bent as sharply as they come, one leaving the way it's going (a spring's), one wide.
  const spacing = 0.0025,
    stepIn = (course: typeof bent): number => {
      let most = 0;

      for (let pu = -0.35; pu <= 1.35; pu += spacing) {
        let last: number | null = null;

        for (let pv = -0.45; pv <= 0.45; pv += spacing) {
          const sand = cutBy(course, pu, pv, 0.1)[2],
            left = cutBy(course, pu - spacing, pv, 0.1)[2];

          most = Math.max(
            most,
            Math.abs(sand - left),
            last === null ? 0 : Math.abs(sand - last)
          );
          last = sand;
        }
      }

      return most;
    },
    seams = [
      bent,
      courseFrom(1, 1, 1, 0, {
        seed: 1,
        start: way(RIVER_TURN),
        end: way(RIVER_TURN),
        widths: [0.11, 0.11],
      }),
      courseFrom(2, 1, 1, 0, { seed: 4, end: way(RIVER_TURN) }),
    ].map((course) => {
      course.levels = course.widths.map(() => 0.05);

      return stepIn(course);
    });

  expect(
    'a river’s wider round a sharp bend than along a straight run, as wide at its ends either way; a mouth’s and a pool’s as they were; sand on the inside of a sharp bend by the water, not the outside, nor by a straight run, with no step in it anywhere',
    [
      Math.abs(bent.bends[STEPS / 2]!) * RIVER_RADIUS > SAND.full,
      bent.widths[STEPS / 2]! > straight.widths[STEPS / 2]! + RIVER_WIDTH * 0.1,
      [bent.widths[0], bent.widths[STEPS], straight.widths[0]],
      courseFrom(0, 0, 1, 0, { mouth: true, start: way(RIVER_TURN) }).widths,
      courseFrom(0, 0, 0, 0).widths.every((width) => width === POOL_WIDTH),
      sandAt(bent, inward) > SAND.share * 0.5,
      sandAt(bent, -inward),
      sandAt(straight, 1) + sandAt(straight, -1),
      // A ramp at its steepest changes by about 0.045 this far apart, and a step by 0.14 to 0.7.
      seams.every((most) => most < 0.07),
    ],
    [
      true,
      true,
      [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
      courseFrom(0, 0, 1, 0, { mouth: true }).widths,
      true,
      true,
      0,
      0,
      true,
    ]
  );
}

// How wide a river is (`RIVER_WIDTHS`, #1572): by how many squares drain through its square, in steps; a course from
//  one width at its first end to another at its last; and a mouth opening to the same width at the coast, however wide
//  the river coming to it.
{
  const course = courseFrom(0, 0, 1, 0, { widths: [0.05, 0.08] }),
    narrow = courseFrom(0, 0, 1, 0, { mouth: true, widths: [0.05, 0.05] }),
    wide = courseFrom(0, 0, 1, 0, { mouth: true });

  expect(
    'a river’s as wide as the squares draining through it say, in steps; a course runs from the one width to the other; a mouth opens to the same width at the coast from any river',
    [
      [1, 2, 3, 4, 6, 7, 12, 40].map(riverWidthOf),
      [course.widths[0], course.widths[STEPS]],
      // Halfway, between the two, but for how it's widened (`WIDEN`).
      course.widths[STEPS / 2]! / 0.065 >= 1 - WIDEN.wobble - 1e-12 &&
        course.widths[STEPS / 2]! / 0.065 <= MOST_WIDENED + 1e-12,
      Math.abs(narrow.widths[STEPS / 2]! - wide.widths[STEPS / 2]!) < 1e-9,
      Math.abs(wide.widths[STEPS / 2]! - RIVER_WIDTH * MOUTH) < 1e-9,
      narrow.widths[0],
      mouthWidthAt(0, 0.1),
      // A course reaches as far as one as wide as a river always was, so what keeps off it is told of it as ever.
      course.reach === courseFrom(0, 0, 1, 0).reach,
    ],
    [
      [0.055, 0.068, 0.068, 0.08, 0.08, 0.095, 0.11, 0.11],
      [0.05, 0.08],
      true,
      true,
      true,
      0.05,
      0.1,
      true,
    ]
  );
}

// On debug worlds, on every grid: a river's never narrower downstream than up, every course meeting at a square's middle
//  is as wide there, and some rivers are narrow and some wide. Seeds 3, 4 and 7 have squares draining into two nearer
//  ones.
(['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) =>
    [3, 4, 7, 10].forEach((seed) => {
      const { topology, layout, terrain } = generateWorld({
          topologyId,
          width: 80,
          height: 50,
          seed,
          seen: 1,
        }),
        list = (directions: readonly string[], x: number, y: number) =>
          directions
            .map((direction) => topology.neighbour(x, y, direction as never))
            .filter((square): square is [number, number] => square !== null),
        relief = createRelief({
          layout,
          source: {
            width: 80,
            height: 50,
            wrapsY: topology.wrapsY(),
            terrainAt: (x, y) => terrain[y]![x]!,
            waterAt: (x, y) => terrain[y]![x] === 'Ocean',
            neighbours: (x, y) => list(topology.directions(), x, y),
            edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
            riverAt: (x, y) => terrain[y]![x] === 'River',
          },
        }),
        period = layout.period(),
        keyOf = (u: number, v: number) =>
          `${Math.round(
            (((u % period.u!) + period.u!) % period.u!) * 1e4
          )},${Math.round(
            (period.v === null ? v : ((v % period.v) + period.v) % period.v) *
              1e4
          )}`,
        narrower: string[] = [],
        atMiddles = new Map<string, Set<number>>(),
        widths = new Set<number>(),
        meet = (u: number, v: number, width: number) =>
          atMiddles.set(
            keyOf(u, v),
            (atMiddles.get(keyOf(u, v)) ?? new Set()).add(
              Math.round(width * 1e9)
            )
          );

      relief.courses().forEach(({ course, u, v, flow = 0 }) => {
        const last = course.widths.length - 1,
          first = course.widths[0]!,
          end = course.widths[last]!;

        if (course.pond !== null || course.points.every((n) => n === 0)) {
          return;
        }

        meet(u, v, first);
        widths.add(first);

        if (course.mouth) {
          return;
        }

        meet(
          u + course.points[last * 2]!,
          v + course.points[last * 2 + 1]!,
          end
        );

        if ((flow > 0 && end < first) || (flow < 0 && first < end)) {
          narrower.push(`${u},${v}`);
        }
      });

      expect(
        `${topologyId}, seed ${seed}: on a debug world, no river’s narrower downstream than up; every course meeting at a square’s middle is as wide there; some are narrow, and on seed 10 some wide`,
        [
          narrower.slice(0, 3),
          [...atMiddles.entries()]
            .filter(([, each]) => each.size > 1)
            .map(([key]) => key)
            .slice(0, 3),
          widths.has(RIVER_WIDTHS.widths[0]),
          // More than one width on seed 10: the debug worlds' rivers are short, up to about 8 squares draining, and on
          //  some seeds all the narrowest.
          seed !== 10 || widths.size >= 2,
        ],
        [[], [], true, true]
      );
    })
);

// Three river squares each beside the other two, as only the hex grid has, across a neck of land two rows wide with the
//  sea either side, as Civ1's River terrain often lies on a hex map: they're land, so the sea runs into none of their
//  channels but at their mouths, as it once did up every course between them, inland, a ring of sea round a sliver of
//  land and a strait across the neck. The land at each one's middle, and halfway to each of the others, is over the
//  sea's level, as their rivers' levels are never under `OVER_SEA`, however their courses bend.
[1, 6, 8, 9].forEach((seed) => {
  const topologyId = 'hex-odd-r',
    topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    // Each beside the other two: (5, 5) and (4, 5) are (5, 4)'s neighbours down the world, and each other's across it.
    rivers: [number, number][] = [
      [5, 4],
      [4, 5],
      [5, 5],
    ],
    relief = createRelief({
      seed,
      layout,
      source: sourceFor(
        topology,
        (x, y) =>
          y < 4 || y > 5
            ? 'Ocean'
            : rivers.some(([rx, ry]) => rx === x && ry === y)
            ? 'River'
            : 'Grassland',
        (x, y) => rivers.some(([rx, ry]) => rx === x && ry === y)
      ),
    }),
    middles = rivers.map(([x, y]) => layout.centre(x, y)),
    between = middles.flatMap(([au, av], at) =>
      middles
        .slice(at + 1)
        .map(([bu, bv]): [number, number] => [(au + bu) / 2, (av + bv) / 2])
    );

  expect(
    `hex-odd-r, relief seed ${seed}: three river squares each beside the other two and the sea are land, over the sea’s level at their middles and halfway between them, where the sea once ran up their channels`,
    [...middles, ...between].map(([u, v]) => relief.height(u, v) > 0),
    [true, true, true, true, true, true]
  );
});

// Rivers join as a river does (#1903): each network of river squares as a tree, with one mouth, into the sea where it
//  meets it, and joined once to a lake it meets, rather than every square to every one beside it and into every square
//  of water beside it. Each case on a world of grassland, by how many courses run between two river squares, and how
//  many run into the sea, or into a lake, by the square each ends in.
(
  [
    // Three squares each beside the other two across a neck of land, the sea either side: a ring, and five mouths.
    {
      topologyId: 'hex-odd-r',
      rivers: [
        [5, 4],
        [4, 5],
        [5, 5],
      ],
      sea: (x: number, y: number) => y < 4 || y > 5,
      lake: () => false,
      joined: [2, 1, 0],
    },
    // A block of four by the coast: a ring, and two mouths.
    {
      topologyId: 'square',
      rivers: [
        [4, 3],
        [5, 3],
        [4, 4],
        [5, 4],
      ],
      sea: (x: number, y: number) => y < 3,
      lake: () => false,
      joined: [3, 1, 0],
    },
    // A river from the coast inland, past a lake of two squares that two of it are beside.
    {
      topologyId: 'square',
      rivers: [
        [4, 2],
        [4, 3],
        [4, 4],
        [4, 5],
        [4, 6],
      ],
      sea: (x: number, y: number) => y < 2,
      lake: (x: number, y: number) => x === 5 && (y === 5 || y === 6),
      joined: [4, 1, 1],
    },
  ] as const
).forEach(({ topologyId, rivers, sea, lake, joined }) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    river = (x: number, y: number) =>
      rivers.some(([rx, ry]) => rx === x && ry === y),
    relief = createRelief({
      layout,
      source: sourceFor(
        topology,
        (x, y) =>
          sea(x, y) || lake(x, y)
            ? 'Ocean'
            : river(x, y)
            ? 'River'
            : 'Grassland',
        river
      ),
    }),
    // The square each course ends in.
    endOf = ({
      course,
      u,
      v,
    }: {
      course: { points: number[] };
      u: number;
      v: number;
    }) =>
      layout.tileAt(
        u + course.points[STEPS * 2]!,
        v + course.points[STEPS * 2 + 1]!
      ),
    courses = relief
      .courses()
      .filter(({ course }) => course.points.some((n) => n !== 0)),
    between = courses.filter((course) => river(...endOf(course))).length,
    intoSea = courses.filter((course) => sea(...endOf(course))).length,
    intoLake = courses.filter((course) => lake(...endOf(course))).length;

  expect(
    `${topologyId}: ${rivers.length} river squares join as a tree, with one mouth into the sea, and one into a lake they meet: ${joined[0]} courses between them, ${joined[1]} into the sea, ${joined[2]} into a lake`,
    [between, intoSea, intoLake],
    joined
  );
});

// A mouth from a swamp, one of whose pools dips the land beside it three quarters of the way back from its second point
//  to its first (#1593): its level under the land there too, as each of its first points looks that far.
(
  [
    [
      'square',
      102,
      [8, 6],
      {
        '7,5': 'Grassland',
        '7,6': 'Ocean',
        '8,6': 'Swamp',
        '9,6': 'Mountains',
        '7,7': 'Ocean',
        '8,7': 'Hills',
        '9,7': 'Ocean',
      },
      ['7,5', '8,6', '8,7'],
    ],
    [
      'staggered-iso',
      23,
      [6, 2],
      {
        '5,0': 'Mountains',
        '6,0': 'Mountains',
        '5,1': 'Hills',
        '6,1': 'Ocean',
        '7,1': 'Hills',
        '5,2': 'Ocean',
        '6,2': 'Swamp',
        '7,2': 'Swamp',
        '5,3': 'Swamp',
        '7,3': 'Ocean',
        '5,4': 'Ocean',
        '6,4': 'Swamp',
        '7,4': 'Swamp',
      },
      ['5,0', '7,0', '5,1', '7,1', '6,2', '7,4'],
    ],
  ] as [
    TopologyId,
    number,
    [number, number],
    { [key: string]: string },
    string[]
  ][]
).forEach(([topologyId, seed, [x, y], land, rivers]) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    terrainAt = (tx: number, ty: number) => land[`${tx},${ty}`] ?? 'Grassland',
    [relief, dry] = [rivers, []].map((wet: string[]) =>
      createRelief({
        seed,
        layout,
        source: sourceFor(topology, terrainAt, (tx, ty) =>
          wet.includes(`${tx},${ty}`)
        ),
      })
    ) as [ReturnType<typeof createRelief>, ReturnType<typeof createRelief>],
    [cu, cv] = layout.centre(x, y),
    mouths = relief
      .courses()
      .filter(
        ({ course, u, v }) => course.mouth && Math.hypot(u - cu, v - cv) < 1e-9
      );
  let over = -Infinity,
    dip = Infinity;

  mouths.forEach(({ course, u, v }) => {
    // Past its tile's middle, where the level every course there has in common is held over the sea's (`OVER_SEA`).
    for (let along = 0.25; along <= STEPS / 2 - 3; along += 0.25) {
      const [pu, pv, du, dv] = pointAlong(course, along),
        level = alongOf(course.levels, along),
        bed = bedWidthOf(alongOf(course.widths, along)),
        length = Math.hypot(du, dv) || 1;

      [0, bed, bed + BANK].forEach((out) =>
        [-1, 1].forEach((side) => {
          const lu = u + pu - (dv / length) * out * side,
            lv = v + pv + (du / length) * out * side,
            [tx, ty] = layout.tileAt(lu, lv);

          if (terrainAt(tx, ty) === 'Ocean') {
            return;
          }

          dip = Math.min(dip, dry.height(lu, lv));

          // Where its level's over the sea's, as above: nowhere here, as each point's is down with the pool.
          if (level > 0) {
            over = Math.max(over, level - underLand(dry.height(lu, lv)));
          }
        })
      );
    }
  });

  expect(
    `${topologyId}: a mouth’s level under the land at every quarter between its first points, where a swamp’s pool dips it there`,
    [mouths.length > 0, dip < 0, over <= 1e-12],
    [true, true, true]
  );
});

if (failures.length > 0) {
  process.stderr.write(
    `FAIL rivers: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS rivers (${checks} checks)\n`);
