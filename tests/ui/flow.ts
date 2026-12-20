// Rivers flowing on the 3D map (#1509, #1365), without a GPU to draw them:
//  - which way each course flows (`flowsOf`): down its network to the sea, or, meeting none, to a lake, or, meeting
//    neither, to its lowest square; still at a divide, and as a pool; a lake drains out through a river to the sea;
//  - how many squares drain through each (`drainageOf`, #1572): itself and all upstream, each once, through a
//    block too, and 1 through each of a network meeting no water;
//  - on each grid, relief gives each course its way, and a mouth seen far off turns a river round, listing every square
//    its water reaches as changed, so it's laid again;
//  - each point of its water says which way it flows, a unit long down its middle, and still in a pool;
//  - its material moves its ripples and white water by the clock, and stills them with less motion asked for.

import { Color, ShaderLib } from 'three';
import topologyFor, { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import createRelief, {
  ReliefSource,
} from '@civ-clone/ui-map-3d/terrain/relief';
import {
  DRAINAGE_CAP,
  Link,
  drainageOf,
  flowsOf,
} from '@civ-clone/ui-map-3d/terrain/flow';
import {
  BANK,
  FLOOR,
  SPRING,
  STEPS,
  TAPER,
  alongOf,
  cutBy,
  nearestOn,
  pointAlong,
  widthAlong,
} from '@civ-clone/ui-map-3d/terrain/rivers';
import {
  RibbonMesh,
  ribbonOf,
  waterOf,
} from '@civ-clone/ui-map-3d/terrain/ribbons';
import Water from '@civ-clone/ui-map-3d/water';
import {
  FLOW,
  flowRivers,
  riverMaterial,
} from '@civ-clone/ui-map-3d/riverMaterial';
import { TopologyId } from '@civ-clone/ui-protocol/topology';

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

// `flowsOf` on a line of squares, each a river joined to the next, its ends as given: `~` the sea, `L` a lake, `#`
//  land. Each link's flow, in order along the line, then any mouth's, west's first.
{
  const line = (
    ends: string,
    length: number,
    levels: number[] = []
  ): (-1 | 0 | 1)[] => {
    const [west, east] = [...ends],
      // The river's squares 1 to `length`; the water at 0 and `length + 1`.
      links: Link[] = [];

    for (let at = 1; at < length; at++) {
      links.push({
        key: `${at}>`,
        from: at,
        to: at + 1,
        water: null,
        level: levels[at - 1] ?? 1,
        toLevel: levels[at] ?? 1,
      });
    }

    if (west !== '#') {
      links.push({
        key: 'west',
        from: 1,
        to: null,
        water: 0,
        level: 1,
        toLevel: 1,
      });
    }

    if (east !== '#') {
      links.push({
        key: 'east',
        from: length,
        to: null,
        water: length + 1,
        level: 1,
        toLevel: 1,
      });
    }

    const flows = flowsOf(
      links,
      (at) => (at === 0 && west === 'L') || (at === length + 1 && east === 'L')
    );

    return links.map(({ key }) => flows.get(key)!);
  };

  expect(
    'a river flows to the sea; from the middle to the sea either end, still between two squares as far from it; to a lake with no sea; out of a lake to the sea; meeting neither, to its lowest square, even one only at a course’s far end',
    [
      line('#~', 4),
      line('~~', 5),
      line('~~', 4),
      line('#L', 3),
      line('L~', 3),
      line('##', 3, [1, 0.5, 2]),
      line('##', 2, [2, 0.5]),
    ],
    [
      // East, then into the sea.
      [1, 1, 1, 1],
      // Away from the middle square, either way, and out at both ends.
      [-1, -1, 1, 1, 1, 1],
      // As far from the sea either side of the middle link: still there.
      [-1, 0, 1, 1, 1],
      [1, 1, 1],
      // Out of the lake (its mouth, -1), on to the sea.
      [1, 1, -1, 1],
      // To the second square, the lowest.
      [1, -1],
      // To the second, the lowest, though it's only ever a course's far end.
      [1],
    ]
  );

  expect(
    'a pool or a pond, alone, is still',
    flowsOf(
      [
        {
          key: 'pool',
          from: 4,
          to: null,
          water: null,
          level: 1,
          toLevel: 1,
        },
      ],
      () => false
    ).get('pool'),
    0
  );
}

// On each grid: a river along a row, from beside a square of the sea's, never seen at first, to a one-square lake
//  further east.
const width = 16,
  height = 10;

const sourceFor = (
  topology: Topology,
  terrainAt: (x: number, y: number) => string,
  rivers: (x: number, y: number) => boolean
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
  };
};

// How much of the water laid in `laid`, and how much of it in all, folds what's carried `carry` along its flow at some
//  point through a cycle: each triangle where carrying a point as far as `f` of the way turns the ground over (`det(I -
//  f·J)` at or under 0, `J` how what's carried changes across it) for some `f` in 0 to 1.
const foldArea = (laid: RibbonMesh, carry: number): [number, number] => {
  let folded = 0,
    all = 0;

  for (let at = 0; at < laid.indices.length; at += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => laid.indices[at + corner]!) as [
        number,
        number,
        number
      ],
      point = (i: number) => [
        laid.positions[i * 3]!,
        laid.positions[i * 3 + 2]!,
      ],
      carried = (i: number) => [
        laid.flow[i * 2]! * carry,
        laid.flow[i * 2 + 1]! * carry,
      ],
      [pa, pb, pc] = [point(a), point(b), point(c)] as number[][],
      [ca, cb, cc] = [carried(a), carried(b), carried(c)] as number[][],
      e1 = [pb![0]! - pa![0]!, pb![1]! - pa![1]!],
      e2 = [pc![0]! - pa![0]!, pc![1]! - pa![1]!],
      det = e1[0]! * e2[1]! - e1[1]! * e2[0]!;

    if (Math.abs(det) < 1e-12) {
      continue;
    }

    all += Math.abs(det) / 2;

    const d1 = [cb![0]! - ca![0]!, cb![1]! - ca![1]!],
      d2 = [cc![0]! - ca![0]!, cc![1]! - ca![1]!],
      // How what's carried changes across the ground: its changes along the edges, over the edges.
      j = [0, 1].map((row) => [
        (d1[row]! * e2[1]! - d2[row]! * e1[1]!) / det,
        (-d1[row]! * e2[0]! + d2[row]! * e1[0]!) / det,
      ]);

    for (let f = 0; f <= 1; f += 0.01) {
      if (
        (1 - f * j[0]![0]!) * (1 - f * j[1]![1]!) -
          f * j[0]![1]! * f * j[1]![0]! <=
        0
      ) {
        folded += Math.abs(det) / 2;

        break;
      }
    }
  }

  return [folded, all];
};

(['square', 'hex-odd-r'] as TopologyId[]).forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    seen = new Map<string, string>([['1,4', 'Unknown']]),
    relief = createRelief({
      layout,
      source: sourceFor(
        topology,
        (x, y) =>
          seen.get(`${x},${y}`) ??
          (x < 1 || (x === 1 && y === 4) || (x === 10 && y === 4)
            ? 'Ocean'
            : 'Grassland'),
        (x, y) => y === 4 && x >= 2 && x <= 9
      ),
    }),
    // Each course, by its square's middle and the way it runs as it flows (its points' last off its first, by its
    //  flow): whether that's east, west, or still.
    ways = (): string[] =>
      relief
        .courses()
        .map(({ course, flow = 0 }) => {
          const du = (course.points[STEPS * 2] ?? 0) - (course.points[0] ?? 0);

          return flow === 0 ? 'still' : du * flow > 0 ? 'east' : 'west';
        })
        .sort();

  relief.refresh();

  const before = ways();

  // Seen: the sea, so the river has a mouth into it, far from the lake.
  seen.set('1,4', 'Ocean');

  const changed = relief.refresh([[1, 4]]).map(([x, y]) => `${x},${y}`),
    after = ways();

  expect(
    `${topologyId}: a river with no mouth into the sea flows into its lake; seen, a mouth far off turns it round, out of the lake and to the sea, and its water's laid again all along it`,
    [before, after, [8, 9].every((x) => changed.includes(`${x},4`))],
    [Array(8).fill('east'), Array(9).fill('west'), true]
  );

  // Its water: down its middle, a unit long, the way it flows, halfway from (5, 4) to (6, 4), west, and the same either
  //  way its course runs.
  const courses = relief.courses(),
    water = waterOf(courses),
    [mu, mv] = layout.centre(5, 4),
    across = courses.find(
      ({ u, v, course }) =>
        Math.abs(u - mu) < 1e-6 &&
        Math.abs(v - mv) < 1e-6 &&
        (course.points[STEPS * 2] ?? 0) > 0.5
    )!,
    [pu, pv] = pointAlong(across.course, STEPS / 2),
    [fu, fv] = water.flow(across.u + pu, across.v + pv),
    [du, dv] = pointAlong(across.course, STEPS / 2).slice(2) as [
      number,
      number
    ],
    along = (fu * du + fv * dv) / Math.hypot(du, dv);

  expect(
    `${topologyId}: its water flows down its middle a unit long, the way it flows`,
    [Math.abs(Math.hypot(fu, fv) - 1) < 1e-6, along < -0.999],
    [true, true]
  );

  // Laid: two numbers a point, all a unit long or shorter.
  const laid: RibbonMesh = {
    positions: [],
    indices: [],
    foam: [],
    deep: [],
    toSea: [],
    land: [],
    flow: [],
  };

  courses.forEach(({ course, u, v }) =>
    ribbonOf(
      course,
      u,
      v,
      laid,
      { at: () => 0.1, spacingU: 1 / 8, spacingV: 1 / 8 },
      water
    )
  );

  const lengths = Array.from({ length: laid.flow.length / 2 }, (_, at) =>
    Math.hypot(laid.flow[at * 2]!, laid.flow[at * 2 + 1]!)
  );

  expect(
    `${topologyId}: laid, each point of its water has its flow, two numbers, none longer than a unit, and as strong at its banks as down its middle, with no divide on it`,
    [
      laid.flow.length === (laid.positions.length / 3) * 2,
      lengths.every((length) => length <= 1 + 1e-6),
      Math.min(...lengths) > 0.9,
    ],
    [true, true, true]
  );

  // A divide: the sea at both ends of a river along a row, so it flows out either way from its middle. How much of its
  //  water folds what's carried along it at some point through a cycle (`riverMaterial.ts`): where carrying it the
  //  flow's way, as far as a cycle takes it, turns the ground over (`det(I - f·J)` at or under 0 for some `f` in 0 to
  //  1, `J` how what's carried changes across the ground, on each triangle). Next to none: a few slivers.
  const divided = createRelief({
      layout,
      source: sourceFor(
        topology,
        (x, y) => ((x === 1 || x === 9) && y === 4 ? 'Ocean' : 'Grassland'),
        (x, y) => y === 4 && x >= 2 && x <= 8
      ),
    }),
    split: RibbonMesh = {
      positions: [],
      indices: [],
      foam: [],
      deep: [],
      toSea: [],
      land: [],
      flow: [],
    };

  divided.refresh();

  const dividedWater = waterOf(divided.courses());

  divided
    .courses()
    .forEach(({ course, u, v }) =>
      ribbonOf(
        course,
        u,
        v,
        split,
        { at: () => 0.1, spacingU: 1 / 8, spacingV: 1 / 8 },
        dividedWater
      )
    );

  const [folded, all] = foldArea(split, FLOW.speed * FLOW.cycle);

  expect(
    `${topologyId}: from a divide, what's carried along its water folds next to none of it`,
    // About 1 to 1.15 of water, the river narrower towards its divide (`RIVER_WIDTHS`).
    [all > 0.8, folded / all < 0.002],
    [true, true]
  );
});

// How many squares drain through each (`drainageOf`, #1572), by each square's place: links between squares, `w` the
//  sea's or a lake's square a mouth runs into.
{
  const linked = (
    pairs: [number, number][],
    mouths: [number, number][],
    lakes: number[] = []
  ) =>
    Object.fromEntries(
      [
        ...drainageOf(
          [
            ...pairs.map(([from, to]) => ({
              key: `${from}>${to}`,
              from,
              to,
              water: null,
              level: 1,
              toLevel: 1,
            })),
            ...mouths.map(([from, water]) => ({
              key: `${from}~${water}`,
              from,
              to: null,
              water,
              level: 1,
              toLevel: 1,
            })),
          ],
          (at) => lakes.includes(at)
        ).through.entries(),
      ].sort(([a], [b]) => a - b)
    );

  expect(
    'as many squares drain through each as are upstream of it and itself: along a line to the sea; more below where another joins; through a block of rivers, each square once, into every nearer square; to a lake as to the sea; and 1 through each of a network meeting no water',
    [
      // A line, 1 to 5, to the sea past 5.
      linked(
        [
          [1, 2],
          [2, 3],
          [3, 4],
          [4, 5],
        ],
        [[5, 0]]
      ),
      // 1 to 4 to the sea past 4, and 5 to 6 joining it at 2.
      linked(
        [
          [1, 2],
          [2, 3],
          [3, 4],
          [5, 6],
          [6, 2],
        ],
        [[4, 0]]
      ),
      // A block: 1 beside 2 and 3, both beside 4, to the sea past 4.
      linked(
        [
          [1, 2],
          [1, 3],
          [2, 4],
          [3, 4],
        ],
        [[4, 0]]
      ),
      // 1 to 3, to a lake past 1.
      linked(
        [
          [1, 2],
          [2, 3],
        ],
        [[1, 0]],
        [0]
      ),
      // 1 to 3, meeting no water.
      linked(
        [
          [1, 2],
          [2, 3],
        ],
        []
      ),
      // The block fed by 10 to 13 at 1: 2 and 3 each take on 1's 5, as 1 flows into both, and 4 counts each square once.
      linked(
        [
          [10, 11],
          [11, 12],
          [12, 13],
          [13, 1],
          [1, 2],
          [1, 3],
          [2, 4],
          [3, 4],
        ],
        [[4, 0]]
      ),
      // 6 to 8 to 5, which is beside 1 and 4, each to the sea: both take on 5's 4, as 5 flows into both.
      linked(
        [
          [6, 7],
          [7, 8],
          [8, 5],
          [5, 1],
          [5, 4],
        ],
        [
          [1, 0],
          [4, 0],
        ]
      ),
    ],
    [
      { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5 },
      { 1: 1, 2: 4, 3: 5, 4: 6, 5: 1, 6: 2 },
      { 1: 1, 2: 2, 3: 2, 4: 4 },
      { 1: 3, 2: 2, 3: 1 },
      { 1: 1, 2: 1, 3: 1 },
      { 1: 5, 2: 6, 3: 6, 4: 8, 10: 1, 11: 2, 12: 3, 13: 4 },
      { 1: 5, 4: 5, 5: 4, 6: 1, 7: 2, 8: 3 },
    ]
  );
}

// Past `DRAINAGE_CAP` squares, a square's count stops there (#1589): along a line, and through a great block of river
//  squares, as only a made map has, which counted every square's whole upstream before.
{
  const link = (from: number, to: number) => ({
      key: `${from}>${to}`,
      from,
      to,
      water: null,
      level: 1,
      toLevel: 1,
    }),
    mouth = (from: number) => ({
      key: `${from}~0`,
      from,
      to: null,
      water: 0,
      level: 1,
      toLevel: 1,
    }),
    // A line of 100, 1 the furthest up, to the sea past 100.
    line = drainageOf(
      [
        ...Array.from({ length: 99 }, (_, at) => link(at + 1, at + 2)),
        mouth(100),
      ],
      () => false
    ).through,
    // A block 60 by 60, each beside the next across and down, to the sea past its first.
    side = 60,
    square = (x: number, y: number) => 1 + y * side + x,
    block = drainageOf(
      [
        ...Array.from({ length: side * side }, (_, at) => {
          const x = at % side,
            y = Math.floor(at / side);

          return [
            ...(x + 1 < side ? [link(square(x, y), square(x + 1, y))] : []),
            ...(y + 1 < side ? [link(square(x, y), square(x, y + 1))] : []),
          ];
        }).flat(),
        mouth(square(0, 0)),
      ],
      () => false
    ).through;

  expect(
    'past the most it counts, a square drained through by more counts no more: along a line, and through a great block of river squares',
    [
      [1, 12, 63, 64, 65, 100].map((at) => line.get(at)),
      // The far corner, a square two steps from it, and every square from where its upstream passes the cap.
      block.get(square(side - 1, side - 1)),
      block.get(square(side - 2, side - 1)),
      block.get(square(0, 0)),
      Math.max(...block.values()),
    ],
    [
      [1, 12, 63, DRAINAGE_CAP, DRAINAGE_CAP, DRAINAGE_CAP],
      1,
      2,
      DRAINAGE_CAP,
      DRAINAGE_CAP,
    ]
  );
}

// A pool's water is still.
{
  const topology = topologyFor({ width, height, topologyId: 'square' }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId: 'square',
      wrapsY: topology.wrapsY(),
    }),
    relief = createRelief({
      layout,
      source: sourceFor(
        topology,
        () => 'Grassland',
        (x, y) => x === 5 && y === 4
      ),
    });

  relief.refresh();

  const [u, v] = layout.centre(5, 4);

  expect(
    'a pool’s water is still',
    [
      relief.courses().map(({ flow }) => flow),
      waterOf(relief.courses()).flow(u, v),
    ],
    [[0], [0, 0]]
  );
}

// A river rises as a spring (#1590): a pool at the end of it nothing runs into.
(['square', 'hex-odd-r'] as TopologyId[]).forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    seen = new Map<string, string>([['7,4', 'Unknown']]),
    built = new Set<string>(),
    // A river from (6, 4) west to the sea at (1, 4); and one inland, from (3, 7) to (6, 7), that meets no water.
    relief = createRelief({
      layout,
      source: {
        ...sourceFor(
          topology,
          (x, y) =>
            seen.get(`${x},${y}`) ??
            (x < 1 || (x === 1 && y === 4) ? 'Ocean' : 'Grassland'),
          (x, y) =>
            (y === 4 && x >= 2 && x <= 6) || (y === 7 && x >= 3 && x <= 6)
        ),
        builtAt: (x, y) => built.has(`${x},${y}`),
      },
    }),
    // Where each spring is, by its square: the square whose middle the end its course rises at is at.
    springs = (): string[] =>
      relief
        .courses()
        .filter(({ course }) => course.spring !== null)
        .map(({ course, u, v }) => {
          const [pu, pv] = pointAlong(course, course.spring!),
            at = [...Array(width * height).keys()].find((square) => {
              const [cu, cv] = layout.centre(
                square % width,
                Math.floor(square / width)
              );

              return Math.hypot(cu - u - pu, cv - v - pv) < 1e-6;
            })!;

          return `${at % width},${Math.floor(at / width)}`;
        })
        .sort();

  relief.refresh();

  const unseen = springs();

  seen.delete('7,4');

  const found = relief.refresh([[7, 4]]).map(([x, y]) => `${x},${y}`),
    risen = springs(),
    inland = risen.filter((square) => square.endsWith(',7'));

  built.add('6,4');

  // Built on, only its spring's changed: its water's laid again all along the course that had it, which the square
  //  it's made from carries.
  const covered = relief.refresh([[6, 4]]).map(([x, y]) => `${x},${y}`),
    builtOn = springs();

  expect(
    `${topologyId}: a river rises as a spring at the end of it that nothing runs into, once every square beside it is seen, and its water's laid again there; none at its mouth, nor on a river that meets no water, nor under what's built`,
    [
      unseen.includes('6,4'),
      risen.includes('6,4'),
      found.includes('6,4'),
      risen.some((square) => square === '2,4' || square === '1,4'),
      inland,
      builtOn.includes('6,4'),
      ['5,4', '6,4'].every((square) => covered.includes(square)),
    ],
    [false, true, true, false, [], false, true]
  );

  // Built on, it's no spring, but its river still narrows to its end there (`Course#lone`, #2275), as the inland
  //  river does to both of its, which meet no water and nothing else.
  const lone = (row: string) =>
    relief
      .courses()
      .flatMap(({ course, u, v }) =>
        course.lone.map((end) => {
          const [pu, pv] = pointAlong(course, end),
            at = [...Array(width * height).keys()].find((square) => {
              const [cu, cv] = layout.centre(
                square % width,
                Math.floor(square / width)
              );

              return Math.hypot(cu - u - pu, cv - v - pv) < 1e-6;
            })!;

          return `${at % width},${Math.floor(at / width)}`;
        })
      )
      .filter((square) => square.endsWith(row))
      .sort();

  expect(
    `${topologyId}: a river narrows to an end that nothing else meets, where it rises or not, built on or not`,
    [lone(',4'), lone(',7')],
    [['6,4'], ['3,7', '6,7']]
  );

  // A river two squares long on its own is one course, both its ends lone: it narrows to each, with no disc at either.
  const pair = createRelief({
      layout,
      source: sourceFor(
        topology,
        () => 'Grassland',
        (x, y) => y === 4 && (x === 5 || x === 6)
      ),
    }),
    paired = (pair.refresh(), pair.courses()),
    [only] = paired,
    pairLaid: RibbonMesh = {
      positions: [],
      indices: [],
      foam: [],
      deep: [],
      toSea: [],
      land: [],
      flow: [],
    };

  if (only !== undefined) {
    ribbonOf(
      only.course,
      only.u,
      only.v,
      pairLaid,
      { at: (u, v) => pair.height(u, v), spacingU: 0.125, spacingV: 0.125 },
      waterOf(paired)
    );
  }

  // How far past each end, back along its line, any of its water's laid.
  const past = (end: number): number => {
    if (only === undefined) {
      return Infinity;
    }

    const [eu, ev] = pointAlong(only.course, end),
      [ou, ov] = pointAlong(only.course, STEPS - end);
    let furthest = 0;

    for (let point = 0; point < pairLaid.positions.length; point += 3) {
      const pu = pairLaid.positions[point]! - only.u - eu,
        pv = pairLaid.positions[point + 2]! - only.v - ev;

      // Beyond the end, away from the other.
      if (pu * (eu - ou) + pv * (ev - ov) > 0) {
        furthest = Math.max(furthest, Math.hypot(pu, pv));
      }
    }

    return furthest;
  };

  // How wide its water's laid within half a point of each end, at most, across its line; and whether any's laid there.
  const nearEnd = (end: number): [widest: number, laid: boolean] => {
    if (only === undefined) {
      return [Infinity, false];
    }

    let widest = 0,
      laid = false;

    for (let point = 0; point < pairLaid.positions.length; point += 3) {
      const [distance, along] = nearestOn(
        only.course,
        pairLaid.positions[point]! - only.u,
        pairLaid.positions[point + 2]! - only.v
      );

      if (Math.abs(along - end) <= 0.5) {
        widest = Math.max(widest, distance);
        laid = true;
      }
    }

    return [widest, laid];
  };

  expect(
    `${topologyId}: a river two squares long on its own narrows to both its ends, with no disc at either`,
    [
      paired.length,
      only?.course.lone.slice().sort((a, b) => a - b),
      [0, STEPS].every(
        (end) =>
          past(end) <= (only?.course.widths[end] ?? 0) * TAPER.least + 1e-6
      ),
      // Its water laid at both ends, and no wider within half a point of them than it narrows to a point in, well short of
      //  its full width.
      [0, STEPS].every((end) => {
        const [widest, laid] = nearEnd(end),
          inward = widthAlong(only!.course, end === 0 ? 1 : STEPS - 1);

        return (
          laid &&
          widest <= inward + 1e-6 &&
          inward < (only!.course.widths[end] ?? 0) / 2
        );
      }),
    ],
    [1, [0, STEPS], true, true]
  );

  // A river along the coast keeps off the sea (#2275): along row 4 with the sea along row 3 above it, every course
  //  between its squares bows down, away from the sea, if at all; and with the sea below instead, up. But for the
  //  courses meeting its mouth's square, which lean to turn into the sea there.
  const alongCoast = (sea: number) => {
    const coast = createRelief({
      layout,
      source: sourceFor(
        topology,
        (x, y) => (y === sea && x >= 2 && x <= 8 ? 'Ocean' : 'Grassland'),
        (x, y) => y === 4 && x >= 3 && x <= 7
      ),
    });

    coast.refresh();

    // Not those that meet its mouth's square, which lean to turn into the sea there.
    const mouths = coast
      .courses()
      .filter(({ course }) => course.mouth)
      .map(({ u, v }) => [u, v]);

    return coast
      .courses()
      .filter(
        ({ course, u, v }) =>
          !course.mouth &&
          course.points.some((n) => n !== 0) &&
          [0, STEPS].every((end) =>
            mouths.every(
              ([mu, mv]) =>
                Math.hypot(
                  u + course.points[end * 2]! - mu!,
                  v + course.points[end * 2 + 1]! - mv!
                ) > 1e-6
            )
          )
      )
      .map(({ course }) => {
        const tu = course.points[STEPS * 2]!,
          tv = course.points[STEPS * 2 + 1]!,
          length = Math.hypot(tu, tv);

        // How far to its left of the line between its ends each point is, as courses measure it, the most either way.
        return course.points
          .filter((_, at) => at % 2 === 0)
          .map(
            (pu, at) => (-tv * pu + tu * course.points[at * 2 + 1]!) / length
          );
      });
  };

  // Which way the sea is from the river, by the courses' own left: whether row 3 is to their left as they run.
  const leftOfCoast = (() => {
    const [au, av] = layout.centre(3, 4),
      [bu, bv] = layout.centre(4, 4),
      [su, sv] = layout.centre(3, 3);

    return Math.sign((bu - au) * (sv - av) - (bv - av) * (su - au));
  })();

  expect(
    `${topologyId}: a river along the coast bows away from the sea, on whichever side it is`,
    [3, 5].map((sea) => {
      const away = sea === 3 ? -leftOfCoast : leftOfCoast,
        sides = alongCoast(sea);

      return (
        sides.length >= 2 &&
        sides.every((side) => side.every((n) => n * away >= -1e-9)) &&
        sides.some((side) => side.some((n) => Math.abs(n) > 0.01))
      );
    }),
    [true, true]
  );

  built.delete('6,4');

  const cleared = relief.refresh([[6, 4]]).map(([x, y]) => `${x},${y}`);

  // And the other way round: a river that rises in the west and runs east to the sea rises at its course's first
  //  point, not its last.
  const eastward = createRelief({
    layout,
    source: sourceFor(
      topology,
      (x, y) => (x > 10 || (x === 10 && y === 4) ? 'Ocean' : 'Grassland'),
      (x, y) => y === 4 && x >= 5 && x <= 9
    ),
  });

  eastward.refresh();

  const [eu, ev] = layout.centre(5, 4),
    east = eastward.courses().filter(({ course }) => course.spring !== null);

  expect(
    `${topologyId}: cleared, its spring's back and its water's laid again; and a river running the other way rises at its course's other end, where its head is`,
    [
      ['5,4', '6,4'].every((square) => cleared.includes(square)),
      springs().includes('6,4'),
      east.map(({ course }) => course.spring),
      east.map(({ course, u, v }) => {
        const [pu, pv] = pointAlong(course, course.spring!);

        return Math.hypot(u + pu - eu, v + pv - ev) < 1e-6;
      }),
    ],
    [true, true, [0], [true]]
  );

  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9,
    // Smoothly from 0 to 1 as `t` goes from 0 to 1, as `cutBy` wets a bank.
    smooth = (t: number): number => {
      const clamped = Math.max(0, Math.min(1, t));

      return clamped * clamped * (3 - 2 * clamped);
    };

  // Its water (#2275): no pool where it rises, but the river narrowing to it (`TAPER`), as deep down its middle there
  //  as anywhere, laid no further out than its narrow end; and the ground round it damp, a little past the wet of its
  //  banks.
  const courses = relief.courses(),
    rising = courses.find(({ course }) => course.spring !== null)!,
    end = rising.course.spring!,
    [su, sv, du, dv] = pointAlong(rising.course, end),
    water = waterOf(courses),
    full = rising.course.widths[end]!,
    // Back from its end, away from the way it runs on.
    back = (by: number): [number, number] => {
      const length = Math.hypot(du, dv),
        sign = end === 0 ? -1 : 1;

      return [su + (du / length) * by * sign, sv + (dv / length) * by * sign];
    },
    laid: RibbonMesh = {
      positions: [],
      indices: [],
      foam: [],
      deep: [],
      toSea: [],
      land: [],
      flow: [],
    };

  ribbonOf(
    rising.course,
    rising.u,
    rising.v,
    laid,
    { at: (u, v) => relief.height(u, v), spacingU: 0.125, spacingV: 0.125 },
    water
  );

  const reach = (): number => {
    let furthest = 0;

    for (let point = 0; point < laid.positions.length; point += 3) {
      const [pu, pv] = [
          laid.positions[point]! - rising.u,
          laid.positions[point + 2]! - rising.v,
        ],
        [, along] = nearestOn(rising.course, pu, pv);

      // Past the river's end, where it rises, so of its end alone, not the river's as it runs on.
      if (Math.abs(along - end) < 1e-9) {
        furthest = Math.max(furthest, Math.hypot(pu - su, pv - sv));
      }
    }

    return furthest;
  };

  expect(
    `${topologyId}: a river narrows to where it rises, with no pool there, as deep down its middle there, laid no further out than its narrow end; the ground round it damp past its banks' wet`,
    [
      rising.course.lone.includes(end),
      near(widthAlong(rising.course, end), full * TAPER.least),
      near(
        widthAlong(rising.course, Math.abs(end - TAPER.along)),
        alongOf(rising.course.widths, Math.abs(end - TAPER.along))
      ),
      water.deep(rising.u + su, rising.v + sv),
      reach() <= full * TAPER.least + 1e-6,
      cutBy(rising.course, ...back(SPRING.damp * 0.9), 1)[1] > 0,
      // Damper than a full river's banks are as far out from its water.
      [0.15, 0.25].every(
        (by) =>
          cutBy(rising.course, ...back(by), 1)[1] >
          1 - smooth((by - full) / (FLOOR + BANK / 2)) + 0.03
      ),
      cutBy(rising.course, ...back(SPRING.damp + 0.01), 1)[1] <
        1 - smooth((SPRING.damp + 0.01 - full) / (FLOOR + BANK / 2)) + 1e-9,
    ],
    [true, true, true, 1, true, true, true, true]
  );
});

// Its material: each point's flow read, the ripples and white water carried down it by the clock, and still where it's
//  not moving.
{
  const ground = {
      columns: 8,
      rows: 4,
      spacingU: 0.5,
      spacingV: 0.5,
      wrapsV: false,
    },
    water = new Water(ground, new Color('#9fb3c4')),
    river = riverMaterial(
      { u: 4, v: null },
      new Color('#9fb3c4'),
      water.texture(),
      ground
    ),
    compiled = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };

  river.onBeforeCompile(compiled as never, undefined as never);

  const uniform = (name: string) => compiled.uniforms[name]?.value;

  flowRivers(river, FLOW.cycle * 3.25, true);

  const moving = [uniform('riverPhase'), uniform('riverMoving')];

  flowRivers(river, FLOW.cycle * 3.25, false);

  expect(
    'a river’s material reads each point’s flow, and carries its ripples and white water down it by the clock, a cycle at a time; still with less motion asked for, as it was drawn before it flowed',
    [
      compiled.vertexShader.includes('attribute vec2 flow;'),
      compiled.fragmentShader.includes(
        'vec2 riverAtFirst = vRiverWorld.xz - riverCarried * riverFirst;'
      ),
      // Each point's cycle off its neighbours' by a coarse noise, so the pattern's carried, not folded.
      compiled.fragmentShader.includes(
        'float riverStart = riverNoise(vRiverWorld.xz, riverPhases);'
      ),
      JSON.stringify(uniform('riverPhases')),
      // How far a point's pattern's carried changes, through the phases' noise, at under three-quarters of how fast
      //  the point moves: a cycle's carrying, times the steepest that noise can be (1.5 a cell, smoothstepped, its
      //  cells `phases` a unit). It folds only where that and how the flow itself changes (the fold check above) add
      //  up to one, which this doesn't check: where the flow changes fastest, at a divide, it can, on under 1% of it.
      FLOW.speed * FLOW.cycle * FLOW.phases * 1.5 < 0.75,
      // Its two layers the same where it's still, so still water doesn't move as they fade.
      compiled.fragmentShader.includes(
        'vec2 riverAtSecond = vRiverWorld.xz - riverCarried * riverSecond;'
      ),
      compiled.fragmentShader.includes('if (riverMoving > 0.5) {'),
      compiled.fragmentShader.includes('riverSlope *= 1.0 - white;'),
      moving,
      [uniform('riverPhase'), uniform('riverMoving')],
    ],
    [
      true,
      true,
      true,
      '{"x":3,"y":3,"z":12,"w":0}',
      true,
      true,
      true,
      true,
      [0.25, 1],
      [0, 0],
    ]
  );

  water.dispose();
  river.dispose();
}

// Built on where a river rises, though rivers are either side of it (#1903): three squares each beside the other two,
//  joined as a tree, so one of them is a river's end, with a spring. Built on, there's none there, as on a relief made
//  with it built on to begin with.
{
  const topologyId: TopologyId = 'hex-odd-r',
    topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    built = new Set<string>(),
    sourceOf = () => ({
      ...sourceFor(
        topology,
        (x, y) => (x < 1 || (x === 1 && y === 5) ? 'Ocean' : 'Grassland'),
        (x, y) => (y === 5 && x >= 2 && x <= 5) || (x === 5 && y === 4)
      ),
      builtAt: (x: number, y: number) => built.has(`${x},${y}`),
    }),
    springsOf = (relief: ReturnType<typeof createRelief>): string[] =>
      relief
        .courses()
        .filter(({ course }) => course.spring !== null)
        .map(({ course, u, v }) => {
          const [pu, pv] = pointAlong(course, course.spring!);

          return layout.tileAt(u + pu, v + pv).join(',');
        })
        .sort(),
    relief = createRelief({ layout, source: sourceOf() });

  relief.refresh();

  const before = springsOf(relief),
    rising = before.find((square) => square === '5,4' || square === '5,5');

  if (rising !== undefined) {
    built.add(rising);
    relief.refresh([rising.split(',').map(Number) as [number, number]]);
  }

  const fresh = createRelief({ layout, source: sourceOf() });

  fresh.refresh();

  expect(
    `${topologyId}: built on where a river rises beside two others, there's no spring there, as on a relief made with it built on`,
    [
      rising !== undefined,
      springsOf(relief).includes(rising ?? ''),
      springsOf(relief),
    ],
    [true, false, springsOf(fresh)]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL flow: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS flow (${checks} checks)\n`);
