// The land's relief (docs/3d-renderer.md §4.1, plan 1.1), on every grid:
//  - the same squares always give the same land;
//  - it has no step across any square's edge or corner, or where the world wraps;
//  - a square never seen carries on the land seen beside it with no step at their edge, brought under the cloud
//    and to sea level further from it, and is flat at sea level with nothing seen beside it;
//  - a mountain's peak stays in its own square;
//  - the sea is shallow at the shore and deep further out;
//  - a square changed changes the land near it, and nowhere else;
//  - land levelled for a natural wonder (`levelledAt`) has no peak, knoll or range through it, and no step at its edge.

import topologyFor, { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor, { GroundLayout } from '@civ-clone/ui-map-3d/layouts';
import createRelief, {
  BEND,
  ReliefMap,
  ReliefSource,
  UNDER_CLOUD,
  WANDER,
  peakOf,
  KNOLLS,
  knollHeight,
  knollsOf,
  HILL_RIDGES,
  hillRidgeHeight,
  hillRidgeOf,
  HillRidge,
  DUNES,
  dunesOf,
  POOLS,
  ICE,
  LEVELLED,
} from '@civ-clone/ui-map-3d/terrain/relief';
import { WIND } from '@civ-clone/ui-map-3d/wind';
import { CLOUD_HEIGHT } from '@civ-clone/ui-map-3d/water';
import { LAKE_FLOOR } from '@civ-clone/ui-map-3d/terrain/lakes';
import { CEILING } from '@civ-clone/ui-map-3d/camera/pick';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import { SURFACES, terrainEntry } from '@civ-clone/ui-models-builtin/terrain';

// How high hills' land is, under their knolls and ridges.
const hillsBase = terrainEntry('Hills').relief.base;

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

const width = 12,
  height = 10,
  ids: TopologyId[] = ['square', 'staggered-iso', 'hex-odd-r'],
  // A mix of every terrain the land has, laid out by a fixed pattern, and a few squares never seen.
  terrains = [
    'Grassland',
    'Plains',
    'Hills',
    'Mountains',
    'Forest',
    'Desert',
    'Ocean',
    'Ocean',
    'Swamp',
    'Tundra',
    'Jungle',
    'Arctic',
    'River',
    'Glacier',
  ];

const sourceFor = (
  topology: Topology,
  terrainAt: (x: number, y: number) => string
): ReliefSource => ({
  width,
  height,
  wrapsY: topology.wrapsY(),
  terrainAt,
  waterAt: (x, y) => ['Ocean', 'Lake'].includes(terrainAt(x, y)),
  neighbours: (x, y) =>
    topology
      .directions()
      .map((direction) => topology.neighbour(x, y, direction))
      .filter((square): square is [number, number] => square !== null),
});

// Where the land steps, in height or colour, across an edge or a corner of `squares`: a hair either side of each, between
//  two squares that have both been seen.
const stepsIn = (
  relief: ReliefMap,
  layout: GroundLayout,
  squares: [number, number][],
  unknown: (x: number, y: number) => boolean
): string[] => {
  const EPSILON = 1e-7,
    steps: string[] = [];

  squares.forEach(([x, y]) => {
    const outline = layout.outline(x, y),
      [cu, cv] = layout.centre(x, y);

    outline.forEach((corner, index) => {
      const next = outline[(index + 1) % outline.length];

      [0, 0.25, 0.5, 0.75].forEach((along) => {
        const pu = corner[0] + (next[0] - corner[0]) * along,
          pv = corner[1] + (next[1] - corner[1]) * along,
          // Towards the middle, and away from it.
          du = (pu - cu) * EPSILON,
          dv = (pv - cv) * EPSILON,
          inside: [number, number] = [pu - du, pv - dv],
          outside: [number, number] = [pu + du, pv + dv],
          other = layout.tileAt(...outside);

        if (unknown(x, y) || unknown(...other)) {
          return;
        }

        const step = Math.abs(
            relief.height(...inside) - relief.height(...outside)
          ),
          // The colours too, and the surfaces: blended sharper, but with no edge of their own.
          inSample = relief.sample(...inside),
          outSample = relief.sample(...outside),
          shade = Math.max(
            ...inSample.colour.map((value, channel) =>
              Math.abs(value - (outSample.colour[channel] ?? 0))
            )
          ),
          surface = Math.max(
            ...inSample.surfaces.map((share, at) =>
              Math.abs(share - (outSample.surfaces[at] ?? 0))
            ),
            Math.abs(inSample.shore - outSample.shore)
          );

        if (step > 1e-6 || shade > 1e-5 || surface > 1e-5) {
          steps.push(
            `${x},${y} ${index}@${along}: ${step} ${shade} ${surface}`
          );
        }
      });
    });
  });

  return steps;
};

// How far (`u`, `v`) is from the nearest square seen of those round (`x`, `y`), as far as two squares off either way:
//  from its outline's nearest edge, as the point's outside it.
const fromSeen = (
  layout: GroundLayout,
  unknown: (x: number, y: number) => boolean,
  x: number,
  y: number,
  u: number,
  v: number
): number => {
  let least = Infinity;

  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (unknown(x + dx, y + dy)) {
        continue;
      }

      const outline = layout.outline(x + dx, y + dy);

      outline.forEach(([au, av], corner) => {
        const [bu, bv] = outline[(corner + 1) % outline.length]!,
          du = bu - au,
          dv = bv - av,
          t = Math.max(
            0,
            Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv))
          );

        least = Math.min(least, Math.hypot(u - au - du * t, v - av - dv * t));
      });
    }
  }

  return least;
};

// On each grid: how near a square comes to one not beside it, across an edge or a corner, from their outlines. A
//  square never seen is blended only where one seen is beside it (`frontier`), so this must be over
//  `UNDER_CLOUD.flat`, where land carried on from land seen comes down to sea level.
const nearestApart = (topology: Topology, layout: GroundLayout): number => {
  const toSegment = (
      pu: number,
      pv: number,
      [au, av]: readonly [number, number],
      [bu, bv]: readonly [number, number]
    ): number => {
      const du = bu - au,
        dv = bv - av,
        t = Math.max(
          0,
          Math.min(1, ((pu - au) * du + (pv - av) * dv) / (du * du + dv * dv))
        );

      return Math.hypot(pu - au - du * t, pv - av - dv * t);
    },
    apart = (
      a: readonly (readonly [number, number])[],
      b: readonly (readonly [number, number])[]
    ): number =>
      Math.min(
        ...[
          [a, b],
          [b, a],
        ].flatMap(([from, to]) =>
          from!.flatMap(([pu, pv]) =>
            to!.map((corner, at) =>
              toSegment(pu, pv, corner, to![(at + 1) % to!.length]!)
            )
          )
        )
      );
  let least = Infinity;

  // A square on an even row and one on an odd, as rows alternate on the staggered and hex grids.
  [
    [5, 4],
    [5, 5],
  ].forEach(([x, y]) => {
    const beside = new Set(
      topology
        .directions()
        .map((direction) => topology.neighbour(x!, y!, direction))
        .filter((square): square is [number, number] => square !== null)
        .map(([nx, ny]) => `${nx},${ny}`)
    );

    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if ((dx !== 0 || dy !== 0) && !beside.has(`${x! + dx},${y! + dy}`)) {
          least = Math.min(
            least,
            apart(layout.outline(x!, y!), layout.outline(x! + dx, y! + dy))
          );
        }
      }
    }
  });

  return least;
};

// Where the land isn't the same as its copy a period along, across the world or down it where it wraps over the poles.
const seamsIn = (relief: ReliefMap, layout: GroundLayout): string[] => {
  const { u: acrossPeriod, v: downPeriod } = layout.period(),
    seams: string[] = [];

  for (let index = 0; index < 400; index++) {
    const u = (index * 0.731) % (acrossPeriod! * 1.5),
      v = (index * 0.377) % ((downPeriod ?? 5) * 1.5),
      here = relief.height(u, v),
      across = relief.height(u + acrossPeriod!, v),
      down = downPeriod === null ? here : relief.height(u, v + downPeriod);

    if (Math.abs(here - across) > 1e-9 || Math.abs(here - down) > 1e-9) {
      seams.push(`${u},${v}: ${here} ${across} ${down}`);
    }
  }

  return seams;
};

const pattern = (x: number, y: number): string =>
  (x * 7 + y * 3) % 23 === 0
    ? 'Unknown'
    : terrains[(x * 5 + y * 11 + ((x * y) % 7)) % terrains.length];

ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout: GroundLayout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    relief = createRelief({ layout, source: sourceFor(topology, pattern) }),
    again = createRelief({ layout, source: sourceFor(topology, pattern) }),
    unknown = (x: number, y: number): boolean =>
      pattern(
        ((x % width) + width) % width,
        ((y % height) + height) % height
      ) === 'Unknown',
    squares: [number, number][] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      squares.push([x, y]);
    }
  }

  // The same land, made twice.
  expect(
    `${topologyId}: the same squares give the same land`,
    squares.every(([x, y]) => {
      const [u, v] = layout.centre(x, y),
        points: [number, number][] = [
          [u, v],
          [u + 0.31, v - 0.17],
        ];

      return points.every(
        ([pu, pv]) =>
          JSON.stringify(relief.sample(pu, pv)) ===
          JSON.stringify(again.sample(pu, pv))
      );
    }),
    true
  );

  expect(
    `${topologyId}: no step in height, colour or surface across any edge or corner between squares seen`,
    stepsIn(relief, layout, squares, unknown).slice(0, 3),
    []
  );

  // Surfaces: how much of each the ground is sums to 1 everywhere seen, and to 0 at the middle of a square never seen
  //  (the land carried on into its edge has the land seen's, checked below); and deep in a
  //  square, its own terrain's surface is most of it, the sea's floor sand.
  const wrongSurface: string[] = [];

  squares.forEach(([x, y]) => {
    const [u, v] = layout.centre(x, y),
      name = pattern(x, y),
      { surfaces, unseen } = relief.sample(u, v),
      total = surfaces.reduce((sum, share) => sum + share, 0),
      most = surfaces.indexOf(Math.max(...surfaces)),
      expected = ['Ocean', 'Lake'].includes(name)
        ? 'sand'
        : terrainEntry(name).surface;

    if (
      unseen
        ? total !== 0
        : Math.abs(total - 1) > 1e-9 || SURFACES[most] !== expected
    ) {
      wrongSurface.push(`${x},${y} ${name}: ${surfaces.join(',')}`);
    }
  });

  expect(
    `${topologyId}: each square's middle's surfaces sum to 1, or to 0 on a square never seen; there, its own terrain's surface is most of it, the sea's floor sand`,
    wrongSurface.slice(0, 3),
    []
  );

  // Never seen: points on such squares are marked, for the cloud, and no others.
  expect(
    `${topologyId}: a point on a square never seen is marked unseen, and one on a square seen isn't`,
    squares.every(([x, y]) => {
      const [u, v] = layout.centre(x, y);

      return relief.sample(u, v).unseen === unknown(x, y);
    }),
    true
  );

  expect(
    `${topologyId}: no seam where the world wraps`,
    seamsIn(relief, layout).slice(0, 3),
    []
  );

  // A square never seen: the land seen beside it carries on into it with no step at their edge, in height or colour,
  //  the sea's floor too, so the sea runs on under the cloud's soft edge; under the cloud from `UNDER_CLOUD.within` of
  //  land seen, and at sea level from `UNDER_CLOUD.flat`.
  const unseen = squares.filter(([x, y]) => unknown(x, y)),
    walls: string[] = [],
    overCloud: string[] = [],
    // Its surfaces: the land seen's at their edge, with no step, so its detail carries on; none where the cloud's
    //  whole, from `UNDER_CLOUD.within`; never more than all of it.
    surfaceSteps: string[] = [],
    surfacedUnder: string[] = [];
  let carried = 0,
    surfacedAtEdge = 0,
    wetAtEdge = 0;

  unseen.forEach(([x, y]) => {
    const [cu, cv] = layout.centre(x, y),
      outline = layout.outline(x, y);

    outline.forEach(([au, av], corner) => {
      const [bu, bv] = outline[(corner + 1) % outline.length]!;

      // Its corner too, where the squares round it meet.
      [0, 0.25, 0.5, 0.75].forEach((along) => {
        const pu = au + (bu - au) * along,
          pv = av + (bv - av) * along,
          du = (pu - cu) * 1e-7,
          dv = (pv - cv) * 1e-7,
          inside = relief.sample(pu - du, pv - dv),
          outside = relief.sample(pu + du, pv + dv);

        if (outside.unseen) {
          return;
        }

        const step = Math.abs(inside.height - outside.height),
          shade = Math.max(
            ...inside.colour.map((value, channel) =>
              Math.abs(value - (outside.colour[channel] ?? 0))
            )
          );

        carried += inside.height > 0.01 ? 1 : 0;

        // And as wet (`shore`), where the land seen is over the sea's level (by `UNDER_CLOUD.dry`): carried on from
        //  the sea's floor it's dry, with no water over it.
        const ashore = outside.height >= UNDER_CLOUD.dry;

        wetAtEdge += ashore && inside.shore > 0.05 ? 1 : 0;

        // Checked on a square in the sea below, as this world may have none beside it.
        if (outside.height < -1e-6 && inside.shore > 1e-6) {
          surfaceSteps.push(`${x},${y} ${corner}@${along}: wet at the sea`);
        }

        const surfaceStep = Math.max(
          ashore ? Math.abs(inside.shore - outside.shore) : 0,
          ...inside.surfaces.map((share, at) =>
            Math.abs(share - (outside.surfaces[at] ?? 0))
          )
        );

        surfacedAtEdge +=
          inside.surfaces.reduce((sum, share) => sum + share, 0) > 0.99 ? 1 : 0;

        if (surfaceStep > 1e-5) {
          surfaceSteps.push(`${x},${y} ${corner}@${along}: ${surfaceStep}`);
        }

        if (step > 1e-6 || shade > 1e-5) {
          walls.push(`${x},${y} ${corner}@${along}: ${step} ${shade}`);
        }
      });

      // Further in: towards the middle from each corner and from halfway along each edge.
      [
        [au, av],
        [(au + bu) / 2, (av + bv) / 2],
      ].forEach(([ou, ov]) =>
        [0.1, 0.3, 0.5, 0.7, 0.9, 1].forEach((share) => {
          const pu = ou! + (cu - ou!) * share,
            pv = ov! + (cv - ov!) * share,
            here = relief.height(pu, pv),
            from = fromSeen(layout, unknown, x, y, pu, pv);

          if (
            (from >= UNDER_CLOUD.within && here > UNDER_CLOUD.ceiling) ||
            (from >= UNDER_CLOUD.flat && here !== 0)
          ) {
            overCloud.push(`${x},${y} ${pu},${pv}: ${here} at ${from}`);
          }

          const total = relief
            .sample(pu, pv)
            .surfaces.reduce((sum, share) => sum + share, 0);

          // All of them at the edge, less as smoothly as the land comes under the cloud, none from `within`.
          const t = Math.min(1, from / UNDER_CLOUD.within),
            kept = 1 - t * t * (3 - 2 * t);

          if (Math.abs(total - kept) > 1e-6) {
            surfacedUnder.push(`${x},${y} ${pu},${pv}: ${total} at ${from}`);
          }
        })
      );
    });
  });

  expect(
    `${topologyId}: a square never seen carries on the land seen beside it with no step at their edge, in height or colour, but under the cloud from ${UNDER_CLOUD.within} of it, and at sea level from ${UNDER_CLOUD.flat}`,
    [
      unseen.length > 0,
      carried > 0,
      walls.slice(0, 3),
      overCloud.slice(0, 3),
      UNDER_CLOUD.ceiling < CLOUD_HEIGHT,
    ],
    [true, true, [], [], true]
  );

  expect(
    `${topologyId}: the land carried on into a square never seen has the surfaces of the land seen at their edge and, over the sea's level, is as wet, with no step, but dry beside the sea; less as it goes under the cloud, and none from ${UNDER_CLOUD.within} of it, where the cloud's whole`,
    [
      surfacedAtEdge > 0,
      wetAtEdge > 0,
      surfaceSteps.slice(0, 3),
      surfacedUnder.slice(0, 3),
    ],
    [true, true, [], []]
  );

  // A blob of squares never seen, a square and all beside it, among the pattern's: no step at any edge of one, whether
  //  with land seen or between two never seen, one beside land seen or not; and no square comes nearer one not beside
  //  it than the land carried on reaches.
  const blobbed = new Set(
      [
        [6, 5] as [number, number],
        ...topology
          .directions()
          .map((direction) => topology.neighbour(6, 5, direction))
          .filter((square): square is [number, number] => square !== null),
      ].map(([x, y]) => `${x},${y}`)
    ),
    blob = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        blobbed.has(`${x},${y}`) ? 'Unknown' : pattern(x, y)
      ),
    }),
    blobSteps: string[] = [];

  [...blobbed].forEach((at) => {
    const [x, y] = at.split(',').map(Number) as [number, number],
      [cu, cv] = layout.centre(x, y),
      outline = layout.outline(x, y);

    outline.forEach(([au, av], corner) => {
      const [bu, bv] = outline[(corner + 1) % outline.length]!;

      [0, 0.25, 0.5, 0.75].forEach((along) => {
        const pu = au + (bu - au) * along,
          pv = av + (bv - av) * along,
          du = (pu - cu) * 1e-7,
          dv = (pv - cv) * 1e-7,
          inside = blob.sample(pu - du, pv - dv),
          outside = blob.sample(pu + du, pv + dv),
          step = Math.abs(
            inside.height -
              (outside.unseen ? outside.height : Math.max(0, outside.height))
          ),
          shade = Math.max(
            ...inside.colour.map((value, channel) =>
              Math.abs(value - (outside.colour[channel] ?? 0))
            )
          );

        if (step > 1e-6 || shade > 1e-5) {
          blobSteps.push(`${at} ${corner}@${along}: ${step} ${shade}`);
        }
      });
    });
  });

  // A square seen alone among squares never seen: those round it that touch it only at a corner, on the grids that
  //  have them, carry its land on too, with no step at any edge or corner of theirs.
  const alone = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        x === 6 && y === 5 ? 'Mountains' : 'Unknown'
      ),
    }),
    aloneSteps: string[] = [];

  for (let y = 3; y <= 7; y++) {
    for (let x = 4; x <= 8; x++) {
      if (x === 6 && y === 5) {
        continue;
      }

      const [cu, cv] = layout.centre(x, y),
        outline = layout.outline(x, y);

      outline.forEach(([au, av], corner) => {
        const [bu, bv] = outline[(corner + 1) % outline.length]!;

        [0, 0.25, 0.5, 0.75].forEach((along) => {
          const pu = au + (bu - au) * along,
            pv = av + (bv - av) * along,
            du = (pu - cu) * 1e-7,
            dv = (pv - cv) * 1e-7,
            inside = alone.sample(pu - du, pv - dv),
            outside = alone.sample(pu + du, pv + dv),
            step = Math.abs(inside.height - outside.height),
            shade = Math.max(
              ...inside.colour.map((value, channel) =>
                Math.abs(value - (outside.colour[channel] ?? 0))
              )
            );

          if (step > 1e-6 || shade > 1e-5) {
            aloneSteps.push(`${x},${y} ${corner}@${along}: ${step} ${shade}`);
          }
        });
      });
    }
  }

  expect(
    `${topologyId}: round a square seen alone among squares never seen, those touching it only at a corner carry its land on too, with no step at any edge or corner`,
    aloneSteps.slice(0, 3),
    []
  );

  expect(
    `${topologyId}: a blob of squares never seen has no step at any edge of one, with land seen or between two never seen; and a square comes no nearer one not beside it than ${UNDER_CLOUD.flat}, so only those beside land seen are blended`,
    [blobSteps.slice(0, 3), nearestApart(topology, layout) > UNDER_CLOUD.flat],
    [[], true]
  );
});

// A lone mountain in a plain, a lone square never seen among mountains, and land meeting the sea, on the square grid.
{
  const topology = topologyFor({ width, height }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId: 'square',
      wrapsY: true,
    }),
    // A seed whose peak at (5, 5) stands at its square's middle, at its terrain's height, near enough: the peak's fall
    //  measured from the middle, as if it didn't wander.
    still =
      Array.from({ length: 2000 }, (_, n) => n + 1).find((seed) => {
        const { u, v, scale } = peakOf(5, 5, seed);

        return Math.hypot(u, v) < 0.02 && Math.abs(scale - 1) < 0.05;
      }) ?? 1,
    lone = createRelief({
      layout,
      seed: still,
      source: sourceFor(topology, (x, y) =>
        x === 5 && y === 5 ? 'Mountains' : 'Grassland'
      ),
    }),
    plain = createRelief({
      layout,
      seed: still,
      source: sourceFor(topology, () => 'Grassland'),
    }),
    middle = (x: number, y: number) => lone.height(...layout.centre(x, y));

  // Elsewhere, peaks wander off their squares' middles, by as much as `WANDER`, and some are taller than others.
  const wandering = Array.from({ length: 25 }, (_, n) =>
      peakOf(n % 5, Math.floor(n / 5), 1)
    ),
    [peakX, peakY] = layout.centre(5, 5),
    { u: offU, v: offV } = peakOf(5, 5, 1),
    wanders = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        x === 5 && y === 5 ? 'Mountains' : 'Grassland'
      ),
    }),
    // The highest point of the square, sampled a twentieth apart.
    highest = Array.from({ length: 21 * 21 }, (_, n) => [
      peakX - 0.5 + (n % 21) / 20,
      peakY - 0.5 + Math.floor(n / 21) / 20,
    ]).reduce((best, point) =>
      wanders.height(point[0]!, point[1]!) > wanders.height(best[0]!, best[1]!)
        ? point
        : best
    );

  expect(
    'peaks wander off their squares’ middles, as far as WANDER, each its own, and a mountain is highest near its peak',
    [
      still !== 1,
      wandering.every(
        ({ u, v }) => Math.abs(u) <= WANDER && Math.abs(v) <= WANDER
      ),
      new Set(wandering.map(({ u, v }) => `${u},${v}`)).size,
      new Set(wandering.map(({ scale }) => scale.toFixed(3))).size > 20,
      Math.hypot(highest[0]! - (peakX + offU), highest[1]! - (peakY + offV)) <
        0.12,
    ],
    [true, true, 25, true, true]
  );

  expect(
    'a mountain stands well above its plain at its middle',
    middle(5, 5) > 0.25,
    true
  );
  expect(
    'and its peak stays in its own square: its neighbours’ middles are barely lifted',
    [4, 6].every(
      (x) =>
        middle(x, 5) - plain.height(...layout.centre(x, 5)) <
        (middle(5, 5) - plain.height(...layout.centre(5, 5))) * 0.25
    ),
    true
  );

  // Just across each edge it shares, a tenth into the neighbour: its peak, weighted by the square of its weight, has
  //  fallen to under a sixth of its height there. Weighted by its weight alone, or blended whole, it's twice that.
  const [peakU, peakV] = layout.centre(5, 5),
    peakLift = middle(5, 5) - plain.height(peakU, peakV),
    acrossEdges = topology
      .directions()
      .map((direction) => topology.neighbour(5, 5, direction))
      .filter((square): square is [number, number] => square !== null)
      .map(([x, y]) => layout.centre(x, y))
      .filter(([u, v]) => Math.abs(Math.hypot(u - peakU, v - peakV) - 1) < 1e-6)
      .map(([u, v]): [number, number] => [
        peakU + (u - peakU) * 0.6,
        peakV + (v - peakV) * 0.6,
      ]);

  expect(
    'just across the edges it shares, the peak has fallen away',
    [
      acrossEdges.length > 0,
      acrossEdges.every(
        ([u, v]) => lone.height(u, v) - plain.height(u, v) < peakLift / 6
      ),
    ],
    [true, true]
  );

  const hidden = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        x === 5 && y === 5 ? 'Unknown' : 'Mountains'
      ),
    }),
    // A block of three by three never seen among mountains: its middle square has nothing seen beside it.
    block = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        Math.abs(x - 5) <= 1 && Math.abs(y - 5) <= 1 ? 'Unknown' : 'Mountains'
      ),
    }),
    edgeOf = (relief: ReliefMap, u: number, v: number): [number, number] => [
      relief.height(u - 1e-7, v),
      relief.height(u + 1e-7, v),
    ],
    // Points a twentieth apart over (`fromU`, `fromV`) to (`toU`, `toV`).
    over = (
      fromU: number,
      fromV: number,
      toU: number,
      toV: number
    ): [number, number][] =>
      Array.from({ length: Math.round((toU - fromU) * 20) + 1 }, (_, i) =>
        Array.from(
          { length: Math.round((toV - fromV) * 20) + 1 },
          (_, j): [number, number] => [fromU + i / 20, fromV + j / 20]
        )
      ).flat();

  expect(
    'a square never seen among mountains carries on their land from its edges, as high there as the mountains, with no step (no wall), under the cloud from 0.3 in (where, carried on, it would stand over it); a square never seen with nothing seen beside it is flat at sea level, and so is one beside land seen, from 0.55 from it',
    [
      Math.abs(edgeOf(hidden, 5, 5.5)[0] - edgeOf(hidden, 5, 5.5)[1]) < 1e-6,
      edgeOf(hidden, 5, 5.5)[1] > CLOUD_HEIGHT,
      Math.max(
        ...over(5.3, 5.3, 5.7, 5.7).map(([u, v]) => hidden.height(u, v))
      ) <= UNDER_CLOUD.ceiling,
      hidden.height(5.5, 5.5) > 0,
      [0.05, 0.3, 0.5, 0.7, 0.95].every(
        (along) => block.height(5 + along, 5 + along) === 0
      ),
      block.height(4 + 1e-7, 4.5) > 0,
      over(4.6, 4.6, 4.95, 6.4).every(([u, v]) => block.height(u, v) === 0),
    ],
    [true, true, true, true, true, true, true]
  );

  // Read again for squares released: only those, unless one of them has changed, when every square is.
  let reads = 0,
    changedTo = 'Plains';

  const counted = createRelief({
      layout,
      source: sourceFor(topology, (x, y) => {
        reads++;

        return x === 2 && y === 3 ? changedTo : 'Grassland';
      }),
    }),
    readAtFirst = reads;

  reads = 0;

  const unchanged = counted.refresh([[2, 3]]),
    readForOne = reads;

  changedTo = 'Hills';
  reads = 0;

  const readAfterChange = counted.refresh([[2, 3]]);

  expect(
    'squares released with their terrain unchanged are read alone; one changed, the whole world is read again',
    [unchanged, readForOne < 5, readAfterChange, reads >= readAtFirst],
    [[], true, [[2, 3]], true]
  );

  // Water is what the engine says is water (`tile.isWater`), whatever the terrain's called: here, among plains, a lake
  //  of one square (`terrain/lakes.ts`), its floor as deep as a lake's at its middle.
  const lake = createRelief({
    layout,
    source: sourceFor(topology, (x, y) =>
      x === 5 && y === 5 ? 'Lake' : 'Plains'
    ),
  });

  expect(
    'a square the engine says is water, of a terrain the table doesn’t know, is a floor under the water, no deeper than a lake’s, of sand',
    [
      // Give or take the roughness its terrain's noise puts on it.
      lake.height(5.5, 5.5) < 0 && lake.height(5.5, 5.5) > LAKE_FLOOR - 0.005,
      SURFACES[
        lake
          .sample(5.5, 5.5)
          .surfaces.indexOf(Math.max(...lake.sample(5.5, 5.5).surfaces))
      ],
    ],
    [true, 'sand']
  );

  // And of a body too big to be a lake (#1533): of the same unknown terrain, 3 by 3 squares among plains is a lake, its
  //  corner as deep as a lake's; 4 by 3 is the sea's, its corner shelving from the sea's shallower shore.
  const body = (across: number) =>
      createRelief({
        layout,
        source: sourceFor(topology, (x, y) =>
          x >= 3 && x < 3 + across && y >= 3 && y < 6 ? 'Lake' : 'Plains'
        ),
      }),
    small = body(3),
    big = body(4);

  expect(
    'a body of that terrain too big to be a lake is the sea’s, its shore shallower than a lake’s',
    [
      small.sample(3.5, 3.5).lake,
      big.sample(3.5, 3.5).lake,
      big.height(3.5, 3.5) > small.height(3.5, 3.5) + 0.01,
      big.height(3.5, 3.5) < 0,
    ],
    [1, 0, true, true]
  );

  // Surfaces blended as the colour is: in a world of grassland and desert, all seen, how much of the point's ground
  //  is grass is how much of its colour is grassland's, everywhere, by the channel the two differ in most.
  const twoLands = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        (x * 3 + y * 7 + ((x * y) % 3)) % 5 < 2 ? 'Desert' : 'Grassland'
      ),
    }),
    unlike: string[] = [];

  // The two colours as the table has them, linear: grassland's and desert's.
  const linear = (hex: string): number[] =>
      [1, 3, 5].map((offset) => {
        const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;

        return value <= 0.04045
          ? value / 12.92
          : ((value + 0.055) / 1.055) ** 2.4;
      }),
    grass = linear(terrainEntry('Grassland').colour),
    desert = linear(terrainEntry('Desert').colour),
    // The channel they differ in most.
    most = [0, 1, 2].reduce((best, at) =>
      Math.abs((grass[at] ?? 0) - (desert[at] ?? 0)) >
      Math.abs((grass[best] ?? 0) - (desert[best] ?? 0))
        ? at
        : best
    );

  for (let at = 0; at < 2000; at++) {
    const u = (at * 0.6180339) % 12,
      v = (at * 0.381966 * 7) % 10,
      { colour, surfaces } = twoLands.sample(u, v),
      grassy =
        ((colour[most] ?? 0) - (desert[most] ?? 0)) /
        ((grass[most] ?? 0) - (desert[most] ?? 0));

    if (Math.abs((surfaces[SURFACES.indexOf('grass')] ?? 0) - grassy) > 1e-9) {
      unlike.push(
        `${u},${v}: ${surfaces[SURFACES.indexOf('grass')]} ${grassy}`
      );
    }
  }

  expect(
    'in grassland and desert, all seen, how much of a point’s ground is grass is how much of its colour is grassland’s',
    unlike.slice(0, 3),
    []
  );

  // Beside a square never seen: none of its surface. A square of arctic beside one, every way the grid has: snow, all
  //  through it, to its edge.
  const edging = topology
    .directions()
    .map((direction) => {
      const [dx, dy] = topology.offset(direction, 5, 5),
        beside = createRelief({
          layout,
          source: sourceFor(topology, (x, y) =>
            x === 5 + dx && y === 5 + dy ? 'Unknown' : 'Arctic'
          ),
        }),
        [cu, cv] = layout.centre(5, 5),
        [nu, nv] = layout.centre(5 + dx, 5 + dy);

      // Along the way to it, to just short of the edge.
      return [0, 0.2, 0.35, 0.45, 0.49].every((along) => {
        const { surfaces } = beside.sample(
          cu + (nu - cu) * along,
          cv + (nv - cv) * along
        );

        return surfaces[SURFACES.indexOf('snow')] === 1;
      });
    })
    .every(Boolean);

  expect(
    'a square of arctic beside one never seen is snow all through, to its edge: the square never seen lends it no surface',
    edging,
    true
  );

  // Land in the first three columns, sea beyond.
  const coast = createRelief({
      layout,
      source: sourceFor(topology, (x) => (x < 3 ? 'Plains' : 'Ocean')),
    }),
    seaAt = (x: number) => coast.height(...layout.centre(x, 5));

  expect(
    'how much of the ground is blended from water: all at sea, none inland, some at the shore, falling away inland',
    [
      coast.sample(...layout.centre(6, 5)).shore,
      // Two squares from the sea either way, as the world wraps round.
      coast.sample(...layout.centre(1, 5)).shore,
      coast.sample(3, 5.5).shore > 0.2 && coast.sample(3, 5.5).shore < 0.8,
      coast.sample(2.9, 5.5).shore > coast.sample(2.6, 5.5).shore,
    ],
    [1, 0, true, true]
  );
  expect(
    'the sea is shallow at the shore, deeper further out, and deepest three squares out',
    [
      seaAt(3) > seaAt(4),
      seaAt(4) > seaAt(5),
      seaAt(3) > -0.06,
      seaAt(7) < -0.14,
    ],
    [true, true, true, true]
  );

  // A square changed: the land changes near it, and nowhere else.
  let changed = false;

  const changing = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        changed && x === 5 && y === 5 ? 'Hills' : 'Grassland'
      ),
    }),
    before = [layout.centre(5, 5), layout.centre(9, 9)].map((point) =>
      changing.height(...point)
    );

  changed = true;
  changing.refresh();

  const after = [layout.centre(5, 5), layout.centre(9, 9)].map((point) =>
    changing.height(...point)
  );

  expect(
    'refreshed, a square changed to hills rises, and a square far from it does not',
    [after[0] > before[0] + 0.05, after[1] === before[1]],
    [true, true]
  );
}

// Ranges: neighbouring mountains are joined by a ridge, on every grid.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    neighboursOf = (x: number, y: number): [number, number][] =>
      topology
        .directions()
        .map((direction) => topology.neighbour(x, y, direction))
        .filter((square): square is [number, number] => square !== null),
    plain = createRelief({
      layout,
      source: sourceFor(topology, () => 'Grassland'),
    }),
    // Where a square's peak stands, on the copy of it at (`x`, `y`).
    peakAt = (x: number, y: number): [number, number] => {
      const [u, v] = layout.centre(x, y),
        { u: offU, v: offV } = peakOf(
          ((x % width) + width) % width,
          ((y % height) + height) % height,
          1
        );

      return [u + offU, v + offV];
    },
    // The saddle between two peaks: the lowest point of the crest from one to the other, the crest being the highest
    //  point across the line between them, as far either way as the saddle can bend. As high as it stands over the
    //  plain.
    saddle = (
      relief: ReliefMap,
      [au, av]: [number, number],
      [bu, bv]: [number, number]
    ): number => {
      const length = Math.hypot(bu - au, bv - av);
      let lowest = Infinity;

      for (let along = 0.1; along <= 0.9001; along += 0.05) {
        const mu = au + (bu - au) * along,
          mv = av + (bv - av) * along;
        let top = -Infinity;

        for (let off = -BEND - 0.05; off <= BEND + 0.0501; off += 0.02) {
          const u = mu - ((bv - av) / length) * off,
            v = mv + ((bu - au) / length) * off;

          top = Math.max(top, relief.height(u, v) - plain.height(u, v));
        }

        lowest = Math.min(lowest, top);
      }

      return lowest;
    },
    lift = (relief: ReliefMap, [u, v]: readonly [number, number]): number =>
      relief.height(u, v) - plain.height(u, v);

  // Two mountains side by side, every way the grid has, at six places: the lowest saddle of them all, as a share of the
  //  lower peak, with ranges and without. Without, two peaks close enough already meet (on the hex grid, a third of
  //  the way up at the least, as its neighbours are nearest), and two further apart dip almost to the plain between
  //  them; with ranges, the ridge holds the lowest of them up. Each way, from rows of each parity, at one place or
  //  more, the ridge raises the saddle by a tenth of a peak at least: not at every one, as peaks that stand close
  //  already meet over it. And two mountains two steps apart aren't joined: the land between them is as it is without
  //  ranges.
  let withRanges = Infinity,
    withoutRanges = Infinity;
  const apart: string[] = [],
    // How much the ridge raises the saddle, at most, at the six places, each way, from rows of each parity (on the
    //  staggered and hex grids, a row's neighbours lie otherwise): a ridge each way the grid has, from every row.
    risen = new Map<string, number>();

  [
    [2, 2],
    [5, 3],
    [8, 4],
    [3, 6],
    [6, 7],
    [9, 5],
  ].forEach(([x0, y0]) =>
    topology.directions().forEach((direction) => {
      const [dx, dy] = topology.offset(direction, x0!, y0!),
        [farX, farY] = topology.offset(direction, x0! + dx, y0! + dy),
        // The second mountain at `to`, as the world has it: round the period, as the source is read.
        pair = (to: [number, number], ranges: boolean) => {
          const toX = ((to[0] % width) + width) % width,
            toY = ((to[1] % height) + height) % height;

          return createRelief({
            layout,
            ranges,
            source: sourceFor(topology, (x, y) =>
              (x === x0 && y === y0) || (x === toX && y === toY)
                ? 'Mountains'
                : 'Grassland'
            ),
          });
        },
        a = peakAt(x0!, y0!),
        b = peakAt(x0! + dx, y0! + dy),
        joined = pair([x0! + dx, y0! + dy], true),
        lower = Math.min(lift(joined, a), lift(joined, b));

      const raised = saddle(joined, a, b) / lower,
        bare = saddle(pair([x0! + dx, y0! + dy], false), a, b) / lower;

      withRanges = Math.min(withRanges, raised);
      withoutRanges = Math.min(withoutRanges, bare);
      risen.set(
        `${direction} from ${y0! & 1 ? 'odd' : 'even'} rows`,
        Math.max(
          risen.get(`${direction} from ${y0! & 1 ? 'odd' : 'even'} rows`) ??
            -Infinity,
          raised - bare
        )
      );

      // Two steps apart: along the line between them, the land as it is without ranges. Off a world that doesn't wrap
      //  over the poles, there's no square there.
      const far: [number, number] = [x0! + dx + farX, y0! + dy + farY];

      if (!topology.wrapsY() && (far[1] < 0 || far[1] >= height)) {
        return;
      }

      const c = peakAt(...far),
        farJoined = pair(far, true),
        farApart = pair(far, false);

      for (let along = 0; along <= 1; along += 0.1) {
        const u = a[0] + (c[0] - a[0]) * along,
          v = a[1] + (c[1] - a[1]) * along;

        if (farJoined.height(u, v) !== farApart.height(u, v)) {
          apart.push(`${x0},${y0} ${direction}`);

          break;
        }
      }
    })
  );

  expect(
    `${topologyId}: two mountains side by side, every way the grid has, are a range: with ranges, no saddle between them is under a quarter of the lower peak, the lowest is a tenth of a peak higher than without, and each way the ridge raises a saddle; two steps apart, they're not joined`,
    [
      withRanges >= 0.25,
      withRanges - withoutRanges >= 0.1,
      [...risen.entries()]
        .filter(([, rise]) => rise < 0.1)
        .map(([direction, rise]) => `${direction} ${rise.toFixed(3)}`),
      risen.size === topology.directions().length * 2,
      apart.slice(0, 3),
    ],
    [true, true, [], true, []]
  );

  // A range along a row, across the world's seam, and down across its poles, a block of them, and a square never seen
  //  in the block: the land as smooth as anywhere, the same at every copy of the world, made the same twice.
  const block = new Set<string>(),
    add = (x: number, y: number) =>
      block.add(
        `${((x % width) + width) % width},${((y % height) + height) % height}`
      );

  for (let x = -2; x <= 3; x++) {
    add(x, 2);
  }

  for (let y = -2; y <= 2; y++) {
    add(7, y);
  }

  for (let y = 5; y <= 7; y++) {
    for (let x = 4; x <= 6; x++) {
      add(x, y);
    }
  }

  const ranged = (x: number, y: number): string =>
      x === 5 && y === 6
        ? 'Unknown'
        : block.has(`${x},${y}`)
        ? 'Mountains'
        : 'Grassland',
    range = createRelief({ layout, source: sourceFor(topology, ranged) }),
    again = createRelief({ layout, source: sourceFor(topology, ranged) }),
    squares: [number, number][] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      squares.push([x, y]);
    }
  }

  expect(
    `${topologyId}: ranges, across the world's seams and round a square never seen, have no step, no seam, and are the same made twice`,
    [
      stepsIn(
        range,
        layout,
        squares,
        (x, y) =>
          ranged(
            ((x % width) + width) % width,
            ((y % height) + height) % height
          ) === 'Unknown'
      ).slice(0, 3),
      seamsIn(range, layout).slice(0, 3),
      squares.every(([x, y]) => {
        const [u, v] = layout.centre(x, y);

        return [
          [u, v],
          [u + 0.31, v - 0.17],
          [u - 0.27, v + 0.36],
        ].every(
          ([pu, pv]) =>
            JSON.stringify(range.sample(pu!, pv!)) ===
            JSON.stringify(again.sample(pu!, pv!))
        );
      }),
    ],
    [[], [], true]
  );

  // Mountains scattered over half the world, every way joined, and a few squares never seen among them: the land as
  //  smooth as anywhere, where many ridges cross and every square's list of them is needed whole.
  const scatteredAt = (x: number, y: number): string => {
      const h =
        (Math.imul((x * 73856093) ^ (y * 19349663), 2654435761) >>> 0) /
        4294967296;

      return h < 0.5 ? 'Mountains' : h < 0.55 ? 'Unknown' : 'Hills';
    },
    scattered = createRelief({
      layout,
      source: sourceFor(topology, scatteredAt),
    });

  expect(
    `${topologyId}: mountains scattered over half the world have no step and no seam`,
    [
      stepsIn(
        scattered,
        layout,
        squares,
        (x, y) =>
          scatteredAt(
            ((x % width) + width) % width,
            ((y % height) + height) % height
          ) === 'Unknown'
      ).slice(0, 3),
      seamsIn(scattered, layout).slice(0, 3),
    ],
    [[], []]
  );

  // The plain beside a range is barely lifted: each square next to the row, not in it, at its middle.
  const beside = [
    ...new Set(
      [-1, 0, 1, 2].flatMap((x) =>
        neighboursOf(((x % width) + width) % width, 2).map((square) =>
          square.join()
        )
      )
    ),
  ]
    .map((key) => key.split(',').map(Number) as [number, number])
    .filter(([x, y]) => ranged(x, y) === 'Grassland');

  expect(
    `${topologyId}: the plain beside a range is barely lifted`,
    [
      beside.length > 0,
      beside.filter(
        ([x, y]) =>
          lift(range, layout.centre(x, y)) > 0.1 * lift(range, peakAt(1, 2))
      ),
    ],
    [true, []]
  );

  // The squares whose land changes when a square does: those `refresh` says, and their neighbours, at every square's
  //  middle (what the map's yields stand on). And refreshed, the land is as it would be made afresh.
  const changes: [number, number, string][] = [
      [4, 2, 'Mountains'],
      [3, 3, 'Mountains'],
      [2, 2, 'Hills'],
      [5, 6, 'Mountains'],
      [6, 7, 'Grassland'],
      [9, 8, 'Plains'],
    ],
    now = new Map<string, string>();
  let wrong: string[] = [];

  const read = (x: number, y: number): string =>
      now.get(`${x},${y}`) ?? ranged(x, y),
    changing = createRelief({ layout, source: sourceFor(topology, read) }),
    returned: string[] = [],
    expected: string[] = [];

  changes.forEach(([cx, cy, name]) => {
    const before = squares.map(([x, y]) =>
        changing.height(...layout.centre(x, y))
      ),
      wasMountain = read(cx, cy) === 'Mountains';

    now.set(`${cx},${cy}`, name);

    // What it should give back: the square changed, and if it is or was a mountain, the mountains beside it now.
    expected.push(
      `${cx},${cy}: ${[
        `${cx},${cy}`,
        ...(wasMountain || name === 'Mountains'
          ? neighboursOf(cx, cy)
              .filter(([x, y]) => read(x, y) === 'Mountains')
              .map((square) => square.join())
          : []),
      ]
        .filter((square, at, all) => all.indexOf(square) === at)
        .sort()
        .join(' ')}`
    );

    const reshaped = changing.refresh([[cx, cy]]),
      covered = new Set(
        reshaped.flatMap(([x, y]) =>
          [[x, y] as [number, number], ...neighboursOf(x, y)].map((square) =>
            square.join()
          )
        )
      ),
      fresh = createRelief({ layout, source: sourceFor(topology, read) });

    returned.push(
      `${cx},${cy}: ${reshaped
        .map((square) => square.join())
        .sort()
        .join(' ')}`
    );

    squares.forEach(([x, y], at) => {
      const [u, v] = layout.centre(x, y);

      if (changing.height(u, v) !== before[at] && !covered.has(`${x},${y}`)) {
        wrong.push(`${cx},${cy} → ${x},${y}`);
      }

      [
        [u, v],
        [u + 0.29, v + 0.13],
      ].forEach(([pu, pv]) => {
        if (
          JSON.stringify(changing.sample(pu!, pv!)) !==
          JSON.stringify(fresh.sample(pu!, pv!))
        ) {
          wrong.push(`${cx},${cy}: not as made afresh at ${pu},${pv}`);
        }
      });
    });
  });

  expect(
    `${topologyId}: a square changed changes the land only on the squares refresh says and their neighbours, and refreshed, it's as if made afresh`,
    wrong.slice(0, 5),
    []
  );

  expect(
    `${topologyId}: refresh says which squares’ land changed: the square changed, and if it is or was a mountain, the mountains beside it`,
    returned,
    expected
  );

  if (topologyId === 'square') {
    expect(
      'refresh says which squares’ land changed: a mountain added beside a range, and the mountains it joins; one that’s gone, and those it joined (7,8 is the far end of the range down across the poles); a square of plains, itself alone',
      returned,
      [
        '4,2: 3,2 4,2',
        '3,3: 2,2 3,2 3,3 4,2',
        '2,2: 1,2 2,2 3,2 3,3',
        '5,6: 4,5 4,6 4,7 5,5 5,6 5,7 6,5 6,6 6,7',
        '6,7: 5,6 5,7 6,6 6,7 7,8',
        '9,8: 9,8',
      ]
    );
  }

  // Squares revealed (#1393): a block never seen among the ranges, seen three squares at a time, refreshed with those
  //  alone released. At every step, all round the block, the land's as if made afresh: the land carried on into what's
  //  still never seen follows what's now seen beside it.
  const stillHidden = new Set<string>();

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      stillHidden.add(`${6 + dx},${5 + dy}`);
    }
  }

  const readHidden = (x: number, y: number): string =>
      stillHidden.has(`${x},${y}`) ? 'Unknown' : ranged(x, y),
    revealing = createRelief({
      layout,
      source: sourceFor(topology, readHidden),
    }),
    order = [...stillHidden],
    [fromU, fromV] = layout.centre(3, 3),
    [toU, toV] = layout.centre(9, 7),
    unlikeFresh: string[] = [];

  for (let at = 0; at < order.length; at += 3) {
    const batch = order.slice(at, at + 3);

    batch.forEach((square) => stillHidden.delete(square));
    revealing.refresh(
      batch.map((square) => square.split(',').map(Number) as [number, number])
    );

    const fresh = createRelief({
      layout,
      source: sourceFor(topology, readHidden),
    });

    for (let u = fromU; u <= toU; u += 0.2) {
      for (let v = fromV; v <= toV; v += 0.2) {
        if (
          JSON.stringify(revealing.sample(u, v)) !==
          JSON.stringify(fresh.sample(u, v))
        ) {
          unlikeFresh.push(`after ${batch.join(' ')} at ${u},${v}`);
        }
      }
    }
  }

  expect(
    `${topologyId}: squares never seen revealed a few at a time, each refreshed with those alone, leave the land as if made afresh, the land carried on into what's still never seen too`,
    unlikeFresh.slice(0, 3),
    []
  );

  wrong = [];
});

// The land stays under the height picking steps down from (`CEILING`), with room to spare: a world of nothing but
//  mountains, a massif as high as the relief makes it, every square looked at finely, on every grid and a few seeds.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    });
  let highest = -Infinity;

  [1, 2, 3, 4].forEach((seed) => {
    const massif = createRelief({
      layout,
      seed,
      source: sourceFor(topology, () => 'Mountains'),
    });

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [u, v] = layout.centre(x, y);

        for (let i = -0.5; i <= 0.5; i += 0.05) {
          for (let j = -0.5; j <= 0.5; j += 0.05) {
            highest = Math.max(highest, massif.height(u + i, v + j));
          }
        }
      }
    }
  });

  expect(
    `${topologyId}: a massif of mountains rises over 1, but stays well under the ceiling picking steps down from`,
    [highest > 1, highest < CEILING - 0.2],
    [true, true]
  );
});

// Hills as a set of hills (#1511): each square of a `knolls` terrain has 3 or 4 of its own, each wholly inside the circle
//  inside the square's outline, so nothing at its edge; the first the biggest; each its own size and place, the same
//  every time; and the land lifted by the highest of them, smoothly from nothing at its reach to its height at its top.
{
  const inner = 0.5,
    sets = Array.from({ length: 200 }, (_, n) =>
      knollsOf(n % 17, Math.floor(n / 17), 3, inner)
    ),
    within = (range: readonly [number, number], value: number) =>
      value >= range[0] - 1e-9 && value <= range[1] + 1e-9,
    [first] = sets,
    one = { u: 0.1, v: 0, reach: 0.2, height: 0.1 };

  expect(
    'a set of hills: 3 or 4 to a square, each inside it and round its middle, leaving it low, the first the biggest, each its own, the same every time',
    [
      sets.every(
        (knolls) =>
          knolls.length >= KNOLLS.fewest && knolls.length <= KNOLLS.most
      ),
      new Set(sets.map((knolls) => knolls.length)).size,
      sets.every((knolls) =>
        knolls.every(
          ({ u, v, reach }) => Math.hypot(u, v) + reach <= inner + 1e-9
        )
      ),
      sets.every(
        ([big, ...rest]) =>
          within(KNOLLS.bigHeight, big!.height) &&
          within(KNOLLS.bigReach, big!.reach / inner) &&
          rest.every(
            ({ height, reach }) =>
              within(KNOLLS.height, height) &&
              within(KNOLLS.reach, reach / inner)
          )
      ),
      new Set(sets.map(([big]) => big!.height.toFixed(4))).size > 100,
      JSON.stringify(knollsOf(0, 0, 3, inner)) === JSON.stringify(first),
      knollHeight([one], 0.1, 0),
      knollHeight([one], 0.3, 0),
      knollHeight([one], 0.4, 0),
      Math.abs(knollHeight([one], 0.2, 0) - 0.05) < 1e-12,
      knollHeight([one, { ...one, height: 0.2 }], 0.1, 0),
      // The middle left low between them: each at least `clear` of its reach off it.
      sets.every(
        (knolls) =>
          knollHeight(knolls, 0, 0) <=
          Math.max(...knolls.map(({ height }) => height)) *
            ((1 + Math.cos(Math.PI * KNOLLS.clear)) / 2) +
            1e-12
      ),
    ],
    [true, 2, true, true, true, true, 0.1, 0, 0, true, 0.2, true]
  );

  // On a world: a square of Hills among grassland is lifted at its biggest knoll's top by about its height over the
  //  land at its edge, where none of its knolls reach.
  const topology = topologyFor({ width, height, topologyId: 'square' }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId: 'square',
      wrapsY: topology.wrapsY(),
    }),
    relief = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        x === 5 && y === 5 ? 'Hills' : 'Grassland'
      ),
    }),
    [big] = knollsOf(5, 5, 1, 0.5),
    [cu, cv] = layout.centre(5, 5),
    top = relief.sample(cu + big!.u, cv + big!.v).height,
    edge = relief.sample(cu + 0.5, cv).height;

  expect(
    'a square of hills is lifted at its biggest knoll’s top by about its height',
    top - edge > big!.height * 0.75,
    true
  );
}

// Hills across squares (#1517): where two Hills squares share an edge, a ridge lies across it on a slant, so a block
//  of hills runs in ridges, as Civ1's do.
{
  // The ridge's own shape: a raised cosine over an ellipse, level along its crest; drawn in to clear both middles, and
  //  none where the way between them runs along it.
  const flat = hillRidgeOf(3, 4, 40, 1, 1, 0, Math.PI / 4)!,
    along = hillRidgeOf(3, 4, 40, 1, 1, 0, 0.05),
    ellipse = (ridge: NonNullable<typeof flat>, pu: number, pv: number) => {
      const ou = pu - ridge.mu,
        ov = pv - ridge.mv,
        a = Math.max(
          0,
          (Math.abs(ou * ridge.du + ov * ridge.dv) / ridge.length -
            HILL_RIDGES.crest) /
            (1 - HILL_RIDGES.crest)
        ),
        c = (ov * ridge.du - ou * ridge.dv) / ridge.width;

      return Math.hypot(a, c);
    };

  expect(
    'a hills’ ridge across an edge: as high as it is along its crest’s middle, none past its ellipse; clear of both middles; none where the way between the middles runs along it',
    [
      Math.abs(hillRidgeHeight(flat, flat.mu, flat.mv) - flat.height) < 1e-12,
      Math.abs(
        hillRidgeHeight(
          flat,
          flat.mu + flat.du * flat.length * HILL_RIDGES.crest * 0.9,
          flat.mv + flat.dv * flat.length * HILL_RIDGES.crest * 0.9
        ) - flat.height
      ) < 1e-12,
      hillRidgeHeight(
        flat,
        flat.mu - flat.dv * flat.width * 1.01,
        flat.mv + flat.du * flat.width * 1.01
      ),
      ellipse(flat, 0, 0) >= HILL_RIDGES.clear - 1e-9 &&
        ellipse(flat, 1, 0) >= HILL_RIDGES.clear - 1e-9,
      along,
    ],
    [true, true, 0, true, null]
  );

  (['square', 'staggered-iso', 'hex-odd-r'] as const).forEach((topologyId) => {
    const topology = topologyFor({ width, height, topologyId }),
      layout = groundLayoutFor({
        width,
        height,
        topologyId,
        wrapsY: topology.wrapsY(),
      }),
      list = (directions: readonly string[], x: number, y: number) =>
        directions
          .map((direction) => topology.neighbour(x, y, direction as never))
          .filter((square): square is [number, number] => square !== null),
      block = (x: number, y: number): boolean =>
        x >= 3 && x <= 8 && y >= 3 && y <= 8,
      // A block of hills, a lone square of hills and a pair down the world's seam, among grassland.
      terrain = (x: number, y: number): string =>
        block(x, y) ||
        (x === 10 && y === 1) ||
        (x === 0 && (y === 8 || y === 9))
          ? 'Hills'
          : 'Grassland',
      reliefOf = (hillRidges: boolean, seed?: number) =>
        createRelief({
          layout,
          hillRidges,
          ...(seed === undefined ? {} : { seed }),
          source: {
            ...sourceFor(topology, terrain),
            edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
          },
        }),
      ridged = reliefOf(true),
      knolled = reliefOf(false),
      squares: [number, number][] = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        squares.push([x, y]);
      }
    }

    // Points across each square: its middle, and out towards each corner and each edge's middle.
    const pointsIn = (x: number, y: number): [number, number][] => {
        const [cu, cv] = layout.centre(x, y),
          outline = layout.outline(x, y);

        return [
          [cu, cv],
          ...outline.flatMap(([ou, ov], at): [number, number][] => {
            const [nu, nv] = outline[(at + 1) % outline.length]!;

            return [0.3, 0.6, 0.95].flatMap((out): [number, number][] => [
              [cu + (ou - cu) * out, cv + (ov - cv) * out],
              [
                cu + ((ou + nu) / 2 - cu) * out,
                cv + ((ov + nv) / 2 - cv) * out,
              ],
            ]);
          }),
        ];
      },
      differs = (x: number, y: number): boolean =>
        pointsIn(x, y).some(
          ([u, v]) =>
            Math.abs(ridged.height(u, v) - knolled.height(u, v)) > 1e-12
        ),
      grass = squares.filter(([x, y]) => terrain(x, y) === 'Grassland'),
      inside = squares.filter(([x, y]) => x >= 4 && x <= 7 && y >= 4 && y <= 7),
      middles = inside.map(([x, y]) => ridged.height(...layout.centre(x, y))),
      highest = Math.max(
        ...inside.flatMap(([x, y]) =>
          pointsIn(x, y).map(([u, v]) => ridged.height(u, v))
        )
      ),
      // How far over the land with no ridges each square inside the block rises somewhere: on a ridge's crest, where
      //  knolls lowered alone would leave it lower.
      raised = inside.map(([x, y]) =>
        Math.max(
          ...pointsIn(x, y).map(
            ([u, v]) => ridged.height(u, v) - knolled.height(u, v)
          )
        )
      );

    expect(
      `${topologyId}: a block of hills has ridges across its squares’ edges, as high as a big knoll, while their middles stay low; the land beside it, a lone square of hills, and no step anywhere, as they were`,
      [
        grass.filter(([x, y]) => differs(x, y)).length,
        differs(10, 1),
        // On squares, where the way between them is square to the world's, with some seeds (its ridge's sometimes left
        //  out, `HILL_RIDGES.gaps`), and on both sides of the seam alike with every one; on the other grids, it can run
        //  too near the slant (`HILL_RIDGES.askew`), as it does here.
        topologyId !== 'square' ||
          (() => {
            const seamed = Array.from({ length: 12 }, (_, at) => {
              const seeded = reliefOf(true, at + 1),
                plain = reliefOf(false, at + 1),
                changed = (x: number, y: number) =>
                  pointsIn(x, y).some(
                    ([u, v]) =>
                      Math.abs(seeded.height(u, v) - plain.height(u, v)) > 1e-12
                  );

              return [changed(0, 8), changed(0, 9)];
            });

            return (
              seamed.some(([a, b]) => a && b) &&
              seamed.every(([a, b]) => a === b)
            );
          })(),
        inside.every(([x, y]) => differs(x, y)),
        highest > HILL_RIDGES.height[0],
        raised.every((by) => by > 0.03),
        // Low: no more than a little over the hills' own swells.
        Math.max(...middles) < hillsBase + 0.05,
        stepsIn(ridged, layout, squares, () => false).slice(0, 3),
      ],
      [0, false, true, true, true, true, true, []]
    );
  });

  // On staggered iso, of three squares of hills, (4,4), (5,4) and (4,5), the one at (4,4) has no ridge of its own (each
  //  way it has is too near the slant, `HILL_RIDGES.askew`), though one runs through it: its knolls stay as they are, so
  //  its land's nowhere lower than with no ridges at all, where the squares with a ridge have lower knolls.
  {
    const topology = topologyFor({
        width,
        height,
        topologyId: 'staggered-iso',
      }),
      layout = groundLayoutFor({
        width,
        height,
        topologyId: 'staggered-iso',
        wrapsY: topology.wrapsY(),
      }),
      list = (directions: readonly string[], x: number, y: number) =>
        directions
          .map((direction) => topology.neighbour(x, y, direction as never))
          .filter((square): square is [number, number] => square !== null),
      hills = ['4,4', '5,4', '4,5'],
      reliefOf = (hillRidges: boolean, seed: number) =>
        createRelief({
          layout,
          hillRidges,
          seed,
          source: {
            ...sourceFor(topology, (x, y) =>
              hills.includes(`${x},${y}`) ? 'Hills' : 'Grassland'
            ),
            edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
          },
        }),
      lowest = (x: number, y: number, seed: number): number => {
        const ridged = reliefOf(true, seed),
          knolled = reliefOf(false, seed),
          [cu, cv] = layout.centre(x, y),
          outline = layout.outline(x, y);

        return Math.min(
          ...[0.1, 0.3, 0.5, 0.7, 0.9].flatMap((out) =>
            outline.flatMap(([ou, ov], at) => {
              const [nu, nv] = outline[(at + 1) % outline.length]!;

              return [0, 0.25, 0.5, 0.75].map((along) => {
                const u = cu + (ou + (nu - ou) * along - cu) * out,
                  v = cv + (ov + (nv - ov) * along - cv) * out;

                return ridged.height(u, v) - knolled.height(u, v);
              });
            })
          )
        );
      };

    expect(
      'on staggered iso, a square of hills with no ridge of its own keeps its knolls, while one with a ridge has them lower',
      // With a few seeds, as a ridge is now and then left out (`HILL_RIDGES.gaps`).
      [
        [1, 2, 3, 4].every((seed) => lowest(4, 4, seed) >= -1e-12),
        [1, 2, 3, 4].some((seed) => lowest(5, 4, seed) < -1e-3),
      ],
      [true, true]
    );
  }

  // Hills changed (#1517): where a square of hills comes or goes, refresh gives back the squares whose land changed, and
  //  the land's as if made afresh, its hills' ridges included.
  (['square', 'staggered-iso', 'hex-odd-r'] as const).forEach((topologyId) => {
    const topology = topologyFor({ width, height, topologyId }),
      layout = groundLayoutFor({
        width,
        height,
        topologyId,
        wrapsY: topology.wrapsY(),
      }),
      list = (directions: readonly string[], x: number, y: number) =>
        directions
          .map((direction) => topology.neighbour(x, y, direction as never))
          .filter((square): square is [number, number] => square !== null),
      now = new Map<string, string>(),
      read = (x: number, y: number): string =>
        now.get(`${x},${y}`) ??
        (x >= 3 && x <= 6 && y >= 3 && y <= 6 ? 'Hills' : 'Grassland'),
      sourceNow = (): ReliefSource => ({
        ...sourceFor(topology, read),
        edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
      }),
      changing = createRelief({ layout, source: sourceNow() }),
      squares: [number, number][] = [],
      wrong: string[] = [],
      returned: string[] = [],
      expected: string[] = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        squares.push([x, y]);
      }
    }

    // A square of hills added beside the block, one taken from inside it and one from its edge, and a pair started
    //  apart from it.
    (
      [
        [7, 4, 'Hills'],
        [4, 4, 'Grassland'],
        [3, 6, 'Plains'],
        [9, 7, 'Hills'],
        [9, 8, 'Hills'],
      ] as const
    ).forEach(([cx, cy, name]) => {
      const points = squares.flatMap(([x, y]): [number, number, number][] => {
          const [cu, cv] = layout.centre(x, y);

          return layout
            .outline(x, y)
            .flatMap(([ou, ov]): [number, number, number][] =>
              [0, 0.4, 0.8].map((out) => [
                squares.indexOf(
                  squares.find(([sx, sy]) => sx === x && sy === y)!
                ),
                cu + (ou - cu) * out,
                cv + (ov - cv) * out,
              ])
            );
        }),
        before = points.map(([, u, v]) => changing.height(u, v));

      const wasHills = read(cx, cy) === 'Hills';

      now.set(`${cx},${cy}`, name);

      // What it should give back: the square changed, and if it is or was Hills, the Hills across its edges.
      expected.push(
        [
          `${cx},${cy}`,
          ...(wasHills || name === 'Hills'
            ? list(topology.edgeDirections(), cx, cy)
                .filter(([x, y]) => read(x, y) === 'Hills')
                .map((square) => square.join())
            : []),
        ]
          .filter((square, at, all) => all.indexOf(square) === at)
          .sort()
          .join(' ')
      );

      const reshaped = changing.refresh([[cx, cy]]),
        covered = new Set(
          reshaped.flatMap(([x, y]) =>
            [
              [x, y] as [number, number],
              ...list(topology.directions(), x, y),
            ].map((square) => square.join())
          )
        ),
        fresh = createRelief({ layout, source: sourceNow() });

      returned.push(
        reshaped
          .map((square) => square.join())
          .sort()
          .join(' ')
      );

      points.forEach(([at, u, v], which) => {
        const [x, y] = squares[at]!;

        if (
          changing.height(u, v) !== before[which] &&
          !covered.has(`${x},${y}`)
        ) {
          wrong.push(`${cx},${cy} → ${x},${y}: changed, not said`);
        }

        if (changing.height(u, v) !== fresh.height(u, v)) {
          wrong.push(`${cx},${cy} → ${x},${y}: not as made afresh`);
        }
      });
    });

    expect(
      `${topologyId}: hills added and taken away change the land only on the squares refresh says and their neighbours, and refreshed, it’s as if made afresh, ridges and all`,
      [...new Set(wrong)].slice(0, 5),
      []
    );

    expect(
      `${topologyId}: refresh says which squares’ land changed where hills come or go: the square changed, and the Hills across its edges`,
      returned,
      expected
    );
  });

  // On squares, the ridges join across a block into long ones: along a line on the slant between the middles, the
  //  land stays high from one side of the block to the other, where between them it's low.
  const topology = topologyFor({ width, height, topologyId: 'square' }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId: 'square',
      wrapsY: topology.wrapsY(),
    }),
    list = (directions: readonly string[], x: number, y: number) =>
      directions
        .map((direction) => topology.neighbour(x, y, direction as never))
        .filter((square): square is [number, number] => square !== null),
    relief = createRelief({
      layout,
      source: {
        ...sourceFor(topology, () => 'Hills'),
        edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
      },
    }),
    [cu, cv] = layout.centre(5, 5),
    line = (ou: number, ov: number): number[] =>
      Array.from({ length: 21 }, (_, at) => {
        const t = (at - 10) * 0.1;

        return relief.height(cu + ou + t * 0.707, cv + ov + t * 0.707);
      });

  // Each piece is turned, moved along its edge, now and then left out or crossed by a spur (`HILL_RIDGES`), so the
  //  long ones bend, step and break rather than run dead straight; but most of the way along, the land's high.
  const ridgeLine = line(0.25, -0.25);

  expect(
    'on squares, a block of hills’ ridges join into long ones on the slant, high most of the way along, with low land between them through the middles',
    [
      ridgeLine.filter((height) => height > hillsBase + 0.04).length >=
        ridgeLine.length * 0.6,
      Math.max(...line(0, 0)) < hillsBase + 0.05,
    ],
    [true, true]
  );

  // The pieces differ: some longer and some shorter; moved along the edge as asked; turned as asked, though never so
  //  far they run nearer the way between the middles than they may (`HILL_RIDGES.askew`); and as spurs, across the
  //  slant rather than along it.
  {
    const piece = (at: number, moved = 0, wiggle = 0, spur = false) =>
        hillRidgeOf(
          at % 20,
          Math.floor(at / 20),
          spur ? 240 : 40,
          1,
          1,
          0,
          Math.PI / 4,
          spur,
          moved,
          wiggle
        ),
      slantOf = (ridge: HillRidge | null): number =>
        ridge === null ? NaN : Math.atan2(ridge.dv, ridge.du),
      lengths = Array.from({ length: 200 }, (_, at) => piece(at))
        .filter((ridge): ridge is HillRidge => ridge !== null)
        .map((ridge) => ridge.length),
      spurs = Array.from({ length: 200 }, (_, at) =>
        piece(at, 0, 0, true)
      ).filter((ridge): ridge is HillRidge => ridge !== null);

    expect(
      'hills’ ridge pieces differ: of different lengths, moved and turned as asked but never too near the way between the middles, and spurs cross the slant',
      [
        Math.max(...lengths) - Math.min(...lengths) > 0.1,
        piece(1, 1)!.mv > 0.15 && piece(1, -1)!.mv < -0.15,
        Math.abs(slantOf(piece(1, 0, 0.2)) - (Math.PI / 4 + 0.2)) < 1e-9,
        Math.abs(slantOf(piece(1, 0, -0.4)) - HILL_RIDGES.askew) < 1e-9,
        // Wiggled on past square to the way between the middles: on round, not snapped back (a half turn round).
        (() => {
          const slant = (75 * Math.PI) / 180 + 0.44,
            ridge = hillRidgeOf(
              1,
              1,
              40,
              1,
              1,
              0,
              (75 * Math.PI) / 180,
              false,
              0,
              0.44
            );

          return (
            ridge !== null &&
            Math.abs(
              Math.abs(
                ridge.du * Math.cos(slant) + ridge.dv * Math.sin(slant)
              ) - 1
            ) < 1e-9
          );
        })(),
        spurs.length > 50 &&
          spurs.every(
            (spur) => Math.abs(slantOf(spur) - Math.PI / 4) > Math.PI / 4
          ),
      ],
      [true, true, true, true, true, true]
    );
  }
}

// A desert's dunes (#1366): across the wind, from nothing to all of them and never under, the same at every copy of
//  the world; a block of desert stands at its level at each square's middle and rises in dunes between, never below
//  it, and its land runs on smoothly across its squares' edges.
{
  const topology = topologyFor({ width, height, topologyId: 'square' }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId: 'square',
      wrapsY: topology.wrapsY(),
    }),
    period = layout.period(),
    dunes = dunesOf(period, 1),
    { base } = terrainEntry('Desert').relief,
    desert = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        x >= 3 && x <= 8 && y >= 3 && y <= 8 ? 'Desert' : 'Grassland'
      ),
    }),
    points: [number, number][] = Array.from({ length: 400 }, (_, at) => [
      (at * 0.173) % period.u!,
      (at * 0.119) % (period.v ?? 10),
    ]),
    [lu, lv] = layout.centre(3, 3),
    [hu, hv] = layout.centre(8, 8),
    // Between the block's middles, its dunes there.
    inside = Array.from({ length: 300 }, (_, at): [number, number] => [
      lu + ((at * 0.137) % (hu - lu)),
      lv + ((at * 0.211) % (hv - lv)),
    ]),
    heights = inside.map(([u, v]) => desert.sample(u, v).height);

  expect(
    'the dunes run across the way the wind blows, and are from nothing to all of them',
    [
      DUNES.towards === WIND.towards,
      points.every(([u, v]) => dunes(u, v) >= 0 && dunes(u, v) <= 1),
      Math.min(...points.map(([u, v]) => dunes(u, v))) < 0.05,
      Math.max(...points.map(([u, v]) => dunes(u, v))) > 0.8,
    ],
    [true, true, true, true]
  );
  expect(
    'the dunes are the same at every copy of the world',
    points.every(
      ([u, v]) =>
        Math.abs(dunes(u, v) - dunes(u + period.u!, v - (period.v ?? 0) * 2)) <
        1e-9
    ),
    true
  );

  const middles: number[] = [];

  for (let y = 4; y <= 7; y++) {
    for (let x = 4; x <= 7; x++) {
      middles.push(desert.sample(...layout.centre(x, y)).height);
    }
  }

  expect(
    'a desert stands at its level at each square’s middle, rises in dunes between, and never dips under it',
    [
      middles.every((at) => Math.abs(at - base) < 0.002),
      Math.max(...heights) > base + 0.06,
      heights.every((at) => at > base - 0.002),
    ],
    [true, true, true]
  );
  // A unit's stand, 0.2 round (`STAND_REACH`), rests on the level middle, not up on the dunes round it.
  const rims: number[] = [];

  for (let y = 4; y <= 7; y++) {
    for (let x = 4; x <= 7; x++) {
      const [u, v] = layout.centre(x, y),
        middle = desert.sample(u, v).height;

      for (let at = 0; at < 48; at++) {
        const turn = (at / 48) * Math.PI * 2;

        rims.push(
          desert.sample(u + Math.cos(turn) * 0.2, v + Math.sin(turn) * 0.2)
            .height - middle
        );
      }
    }
  }

  // Either side of each edge between its squares, and of the world's wrap, a hair apart: the same, as one land.
  const edges: number[] = [];

  for (let y = 3; y <= 8; y++) {
    for (let x = 3; x <= 8; x++) {
      const outline = layout.outline(x, y);

      outline.forEach(([au, av], corner) => {
        const [bu, bv] = outline[(corner + 1) % outline.length]!;

        for (let along = 0.1; along < 1; along += 0.2) {
          const pu = au + (bu - au) * along,
            pv = av + (bv - av) * along,
            [nu, nv] = [bv - av, au - bu],
            size = Math.hypot(nu, nv),
            [du, dv] = [(nu / size) * 1e-4, (nv / size) * 1e-4];

          edges.push(
            Math.abs(
              desert.sample(pu - du, pv - dv).height -
                desert.sample(pu + du, pv + dv).height
            )
          );
        }
      });
    }
  }

  const wrapping = createRelief({
      layout,
      source: sourceFor(topology, () => 'Desert'),
    }),
    wraps = Array.from({ length: 50 }, (_, at) => {
      const v = (at * 0.37) % (period.v ?? 10);

      return Math.abs(
        wrapping.sample(1e-5, v).height -
          wrapping.sample(period.u! - 1e-5, v).height
      );
    });

  expect(
    'a unit’s stand rests on the level middle; and the land’s the same either side of its squares’ edges and the world’s wrap',
    [
      // None of its own or its neighbours' dunes reach in (the land as it's drawn: `tests/ui/hillStands.ts`).
      Math.max(...rims) < 0.001,
      Math.max(...edges) < 0.002,
      Math.max(...wraps) < 0.002,
    ],
    [true, true, true]
  );
}

// A square never seen in the sea (#1416): the sea's floor carried on into it runs on from the sea round it and comes up
//  towards sea level, never over it, and is dry (`UNDER_CLOUD.dry`), not wet as the shore is, though all that's seen round it is water; while the
//  floor seen beside it is as wet as can be.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout: GroundLayout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    atSea = createRelief({
      layout,
      source: sourceFor(topology, (x, y) =>
        x === 4 && y === 4 ? 'Unknown' : 'Ocean'
      ),
    }),
    [cu, cv] = layout.centre(4, 4),
    inside: ReturnType<typeof atSea.sample>[] = [];

  for (let du = -0.5; du <= 0.5; du += 0.05) {
    for (let dv = -0.5; dv <= 0.5; dv += 0.05) {
      const [tx, ty] = layout.tileAt(cu + du, cv + dv);

      if (tx === 4 && ty === 4) {
        inside.push(atSea.sample(cu + du, cv + dv));
      }
    }
  }

  expect(
    `${topologyId}: a square never seen in the sea carries the sea's floor on, up towards sea level at its middle, dry all over, though its edge has the sea floor's surface; the floor seen beside it is wet`,
    [
      inside.length > 50,
      inside.every(({ unseen }) => unseen),
      inside.every(({ height: high }) => high <= 0) &&
        inside.some(({ height: high }) => high < -0.01) &&
        atSea.height(cu, cv) > -0.01,
      inside.some(
        ({ surfaces }) => surfaces.reduce((sum, share) => sum + share, 0) > 0.5
      ),
      Math.max(...inside.map(({ shore }) => shore)),
      atSea.sample(...layout.centre(5, 4)).shore > 0.9,
    ],
    [true, true, true, true, 0, true]
  );
});

// A swamp's pools (`POOLS`, #1366), on every grid: among grassland, a lone square of swamp, a 3 by 3 block, and a block
//  built on at its middle. Some of the block lies under the water, its water a lake's, each pool whole; its middle's dry, where a unit
//  stands; the grassland round it never dips; a square built on has none; and the land doesn't step across any edge.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout: GroundLayout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    swampAt = (x: number, y: number) =>
      (x === 2 && y === 2) || (x >= 6 && x <= 8 && y >= 5 && y <= 7),
    pooled = createRelief({
      layout,
      source: {
        ...sourceFor(topology, (x, y) =>
          swampAt(x, y) ? 'Swamp' : 'Grassland'
        ),
        builtAt: (x, y) => x === 7 && y === 6,
      },
    }),
    // Points over each square, on a lattice.
    over = (x: number, y: number) => {
      const [cu, cv] = layout.centre(x, y),
        points: [number, number][] = [];

      for (let du = -0.5; du <= 0.5; du += 0.025) {
        for (let dv = -0.5; dv <= 0.5; dv += 0.025) {
          const [tx, ty] = layout.tileAt(cu + du, cv + dv);

          if (tx === x && ty === y) {
            points.push([cu + du, cv + dv]);
          }
        }
      }

      return points;
    },
    under = (points: [number, number][]) =>
      points.filter(([u, v]) => pooled.height(u, v) < 0),
    lone = under(over(2, 2)),
    // Whether a square's every point can have pools, or none can (`ReliefMap#poolsAt`); neither, where they differ.
    canPool = (x: number, y: number): boolean | null => {
      const can = over(x, y).map(([u, v]) => pooled.poolsAt(u, v));

      return can.every(Boolean) ? true : can.some(Boolean) ? null : false;
    },
    block = [5, 6, 7]
      .flatMap((y) => [6, 8].map((x) => [x, y] as const))
      .flatMap(([x, y]) => under(over(x, y))),
    built = under(over(7, 6)),
    // Points just inside the edges of swamp beside grassland that are under water: a pool cut off at its tile's edge.
    clipped = [
      [2, 2],
      ...[5, 6, 7].flatMap((y) => [6, 7, 8].map((x) => [x, y])),
    ]
      .flatMap(([x, y]) => {
        const [cu, cv] = layout.centre(x!, y!),
          outline = layout.outline(x!, y!);

        return outline.flatMap(([au, av], at) => {
          const [bu, bv] = outline[(at + 1) % outline.length]!;

          return Array.from({ length: 40 }, (_, step): [number, number] => {
            const pu = au + ((bu - au) * (step + 0.5)) / 40,
              pv = av + ((bv - av) * (step + 0.5)) / 40;

            return [pu + (pu - cu) * 1e-6, pv + (pv - cv) * 1e-6];
          }).filter(([pu, pv]) => !swampAt(...layout.tileAt(pu, pv)!));
        });
      })
      .filter(([u, v]) => pooled.height(u, v) < 0),
    // The same land with no pools, to compare the grassland with.
    dry = (() => {
      const depth = POOLS.depth;

      (POOLS as { depth: number }).depth = 0;

      const made = createRelief({
          layout,
          source: {
            ...sourceFor(topology, (x, y) =>
              swampAt(x, y) ? 'Swamp' : 'Grassland'
            ),
            builtAt: (x, y) => x === 7 && y === 6,
          },
        }),
        heights = new Map<string, number>();

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!swampAt(x, y)) {
            over(x, y).forEach(([u, v]) =>
              heights.set(`${u},${v}`, made.height(u, v))
            );
          }
        }
      }

      (POOLS as { depth: number }).depth = depth;

      return heights;
    })(),
    grass: number[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!swampAt(x, y)) {
        over(x, y).forEach(([u, v]) =>
          grass.push(
            Math.abs(pooled.height(u, v) - (dry.get(`${u},${v}`) ?? NaN))
          )
        );
      }
    }
  }

  // Where swamp meets grassland, or a square built on, the land's the same a hair either side of the edge, at 40
  //  points along each.
  const seams: string[] = [];

  [
    [2, 2],
    [6, 5],
    [7, 6],
    [10, 2],
  ].forEach(([x, y]) => {
    const outline = layout.outline(x!, y!),
      [cu, cv] = layout.centre(x!, y!);

    outline.forEach((corner, at) => {
      const next = outline[(at + 1) % outline.length]!;

      for (let step = 0; step < 40; step++) {
        const along = (step + 0.5) / 40,
          pu = corner[0] + (next[0] - corner[0]) * along,
          pv = corner[1] + (next[1] - corner[1]) * along,
          du = (pu - cu) * 1e-7,
          dv = (pv - cv) * 1e-7,
          gap = Math.abs(
            pooled.height(pu - du, pv - dv) - pooled.height(pu + du, pv + dv)
          );

        if (gap > 1e-5) {
          seams.push(`${x},${y} ${at}@${along}: ${gap}`);
        }
      }
    });
  });

  const middles = [
      [2, 2],
      [6, 5],
      [8, 7],
    ].map(([x, y]) => {
      const [cu, cv] = layout.centre(x!, y!);

      return Math.min(
        ...Array.from({ length: 24 }, (_, at) => {
          const turn = (at / 24) * Math.PI * 2;

          return pooled.height(
            cu + Math.cos(turn) * 0.25,
            cv + Math.sin(turn) * 0.25
          );
        }),
        pooled.height(cu, cv)
      );
    }),
    steps = stepsIn(
      pooled,
      layout,
      [
        [2, 2],
        [6, 5],
        [7, 5],
        [8, 6],
        [7, 7],
      ],
      () => false
    );

  expect(
    `${topologyId}: a square can have pools where it's swamp not built on: the lone one and the block's can, the one built on and the grassland can't`,
    [canPool(2, 2), canPool(6, 5), canPool(8, 7), canPool(7, 6), canPool(3, 2)],
    [true, true, true, false, false]
  );

  // By the sea: swamp at (2, 2) and (3, 3), the sea at (3, 2) and (2, 3), so they meet at a corner the sea laps over.
  //  There can be no pool where the land's under the sea there, though there can at the swamp's middle; and wherever
  //  a swamp inland is under its pools' water, there can.
  {
    const coastal = createRelief({
        layout,
        source: sourceFor(topology, (x, y) =>
          (x === 2 && y === 2) || (x === 3 && y === 3)
            ? 'Swamp'
            : (x === 3 && y === 2) || (x === 2 && y === 3)
            ? 'Ocean'
            : 'Grassland'
        ),
      }),
      shore = over(2, 2).filter(([u, v]) => {
        const [cu, cv] = layout.centre(3, 2),
          [du, dv] = layout.centre(2, 3);

        return (
          coastal.height(u, v) < 0 &&
          Math.min(Math.hypot(u - cu, v - cv), Math.hypot(u - du, v - dv)) < 0.8
        );
      });

    expect(
      `${topologyId}: by the sea, a swamp's land under the sea's water can have no pool, its middle can; inland, wherever it's under water there can be one`,
      [
        shore.length > 0,
        shore.some(([u, v]) => coastal.poolsAt(u, v)),
        coastal.poolsAt(...layout.centre(2, 2)),
        block.length > 0,
        [...lone, ...block].every(([u, v]) => pooled.poolsAt(u, v)),
      ],
      [true, false, true, true, true]
    );
  }

  expect(
    `${topologyId}: a block of swamp has pools under the water, a lake's, whole, none cut off at its edge, dry round its middles; the grassland round it never dips; a square built on has none; and no step across an edge`,
    [
      // A lone one may have room for none, as they're whole, not cut off at the swamp's edge.
      block.length > lone.length,
      clipped.length,
      [...lone, ...block].every(([u, v]) => pooled.sample(u, v).lake > 0.5),
      Math.min(...[...lone, ...block].map(([u, v]) => pooled.height(u, v))) <
        -0.02,
      middles.every((at) => at > 0),
      // The grassland as it is with no pools.
      grass.length > 0 && grass.every((at) => at < 1e-12),
      built.length,
      steps,
      seams.slice(0, 3),
    ],
    [true, 0, true, true, true, true, 0, [], []]
  );
});

// An ice sheet (`ICE`, #1366), on every grid: a block of Arctic among tundra, with the sea to its east. It stands raised
//  over the land as it would be without it, by about all of `ICE.lift` inside it; the tundra away from it is as it
//  was; it rises in a slope over the tundra beside it, gentler than its cliff where it meets the sea; and the land
//  doesn't step across any edge.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout: GroundLayout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    terrainAt =
      (sheet: string) =>
      (x: number, y: number): string =>
        x >= 9 ? 'Ocean' : x >= 3 && y >= 3 && y <= 6 ? sheet : 'Tundra',
    iced = createRelief({
      layout,
      source: sourceFor(topology, terrainAt('Arctic')),
    }),
    bare = createRelief({
      layout,
      source: sourceFor(topology, terrainAt('Tundra')),
    }),
    raised = (x: number, y: number) => {
      const [u, v] = layout.centre(x, y);

      return iced.height(u, v) - bare.height(u, v);
    },
    // The steepest the land rises, from one square's middle to another's, a step at a time.
    steepest = (from: [number, number], to: [number, number]) => {
      const [au, av] = layout.centre(...from),
        [bu, bv] = layout.centre(...to),
        length = Math.hypot(bu - au, bv - av),
        steps = 100;

      return Math.max(
        ...Array.from({ length: steps }, (_, at) => {
          const t = at / steps,
            n = (at + 1) / steps;

          return (
            Math.abs(
              iced.height(au + (bu - au) * n, av + (bv - av) * n) -
                iced.height(au + (bu - au) * t, av + (bv - av) * t)
            ) /
            (length / steps)
          );
        })
      );
    };

  expect(
    `${topologyId}: an ice sheet stands raised inside it, the tundra away from it as it was and beside it as good as, rising over it in a slope, in a cliff at the sea, with no step across an edge`,
    [
      raised(5, 4) > ICE.lift * 0.9,
      raised(6, 5) > ICE.lift * 0.9,
      Math.abs(raised(1, 0)) < 1e-9,
      Math.abs(raised(2, 4)) < 0.001,
      // About 0.5 to 0.6 (about 30°) up from the tundra, against 1.2 to 1.5 (about 50° and more) down to the sea.
      steepest([0, 4], [5, 4]) < 0.7,
      steepest([6, 4], [10, 4]) > 1,
      stepsIn(
        iced,
        layout,
        [
          [2, 4],
          [3, 3],
          [5, 2],
          [8, 4],
          [9, 4],
          [5, 7],
        ],
        () => false
      ),
    ],
    [true, true, true, true, true, true, []]
  );
});

// Land levelled for a game's plugin's natural wonder (`ReliefSource#levelledAt`, `levelled`): in a block of mountains,
//  its middle levelled is no peak, and no range's ridge reaches into it; a hill's levelled has no knolls; and it's
//  blended into the peaks round it with no step at its edges, on every grid. Levelled at sea, it's as it was. Levelled
//  later, the square's read again, and the land's as one levelled from the first.
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout: GroundLayout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    // Mountains round (5, 5), Hills round (9, 5), sea at the left.
    terrainAt = (x: number, y: number): string =>
      x <= 1
        ? 'Ocean'
        : Math.abs(x - 5) <= 1 && Math.abs(y - 5) <= 1
        ? 'Mountains'
        : Math.abs(x - 9) <= 1 && Math.abs(y - 5) <= 1
        ? 'Hills'
        : 'Grassland',
    flattened = new Set(['5,5', '9,5', '0,5']),
    // With the edges hills' ridges cross (`HILL_RIDGES`), as a game's has them.
    withEdges = (
      levelledAt: (x: number, y: number) => boolean
    ): ReliefSource => ({
      ...sourceFor(topology, terrainAt),
      edgeNeighbours: (x, y) =>
        topology
          .edgeDirections()
          .map((direction) => topology.neighbour(x, y, direction))
          .filter((square): square is [number, number] => square !== null),
      levelledAt,
    }),
    made = (levelled: boolean) =>
      createRelief({
        layout,
        source: withEdges((x, y) => levelled && flattened.has(`${x},${y}`)),
      }),
    plain = made(false),
    flat = made(true),
    // The same land with grassland where it's levelled, whose relief is a levelled one's (`LEVELLED`): no range nor
    //  hills' ridge joins it.
    grassed = createRelief({
      layout,
      source: {
        ...withEdges(() => false),
        terrainAt: (x, y) =>
          flattened.has(`${x},${y}`) && x > 1 ? 'Grassland' : terrainAt(x, y),
      },
    }),
    // Points within `reach` of the square's middle, on a lattice.
    near = ([x, y]: [number, number], reach: number) => {
      const [cu, cv] = layout.centre(x, y),
        points: [number, number][] = [];

      for (let du = -reach; du <= reach + 1e-9; du += reach / 6) {
        for (let dv = -reach; dv <= reach + 1e-9; dv += reach / 6) {
          points.push([cu + du, cv + dv]);
        }
      }

      return points;
    },
    highest = (relief: ReliefMap, square: [number, number], reach = 0.3) =>
      Math.max(...near(square, reach).map(([u, v]) => relief.height(u, v))),
    squares: [number, number][] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      squares.push([x, y]);
    }
  }

  // Levelled only once it's said to be: the same land, read again, as one levelled from the first.
  let now = false;

  const later = createRelief({
      layout,
      source: withEdges((x, y) => now && flattened.has(`${x},${y}`)),
    }),
    unchanged = later.refresh([[5, 5]]);

  now = true;

  const reread = later.refresh([
      [5, 5],
      [9, 5],
    ]),
    levelledLand = squares.every(([x, y]) =>
      near([x, y], 0.45).every(
        ([u, v]) => later.height(u, v) === flat.height(u, v)
      )
    ),
    // The mountains beside the levelled mountain, whose ranges join it, or did, and the hills across the levelled
    //  hill's edges, whose ridges cross them, or did: read again with them.
    besides = (reported: [number, number][]) =>
      [
        ...source
          .neighbours(5, 5)
          .filter(([nx, ny]) => terrainAt(nx, ny) === 'Mountains'),
        ...source.edgeNeighbours!(9, 5).filter(
          ([nx, ny]) => terrainAt(nx, ny) === 'Hills'
        ),
      ].every(([nx, ny]) =>
        reported.some(([rx, ry]) => rx === nx && ry === ny)
      ),
    source = withEdges(() => false);

  // And unlevelled again: as it was, and its neighbours read again too.
  now = false;

  const unlevelled = later.refresh([
    [5, 5],
    [9, 5],
  ]);

  expect(
    `${topologyId}: land levelled for a natural wonder: no peak nor range in a mountain's, no knolls in a hill's, no step at its edges, as it was at sea, and read again, with the mountains and hills beside it, once it's levelled and once it's not`,
    [
      highest(plain, [5, 5]) > 0.4,
      // Low at its middle, rising only towards its edges into the peaks round it.
      flat.height(...layout.centre(5, 5)) < LEVELLED.base + 0.06 &&
        highest(flat, [5, 5], 0.15) < 0.2,
      highest(flat, [9, 5], 0.4) < terrainEntry('Hills').relief.base,
      // Its land, and all round it, as if it were grassland: no range's ridge nor hills' ridge reaches into it.
      squares.every(([x, y]) =>
        near([x, y], 0.45).every(
          ([u, v]) => flat.height(u, v) === grassed.height(u, v)
        )
      ),
      // The mountains beside it keep their peaks.
      highest(flat, [4, 4]) > 0.4,
      stepsIn(flat, layout, squares, () => false).slice(0, 3),
      seamsIn(flat, layout).slice(0, 3),
      near([0, 5], 0.4).every(
        ([u, v]) => flat.height(u, v) === plain.height(u, v)
      ),
      unchanged,
      reread.some(([x, y]) => x === 5 && y === 5),
      levelledLand,
      besides(reread),
      besides(unlevelled),
      squares.every(([x, y]) =>
        near([x, y], 0.45).every(
          ([u, v]) => later.height(u, v) === plain.height(u, v)
        )
      ),
    ],
    [
      true,
      true,
      true,
      true,
      true,
      [],
      [],
      true,
      [],
      true,
      true,
      true,
      true,
      true,
    ]
  );
});

// Narrow worlds (#1226), too few tiles across or down for a neighbour's nearest copy to be told by its index: every
//  mountain's joined to each copy of a neighbour that's as near as the nearest, over the seam or not, and to its own,
//  where it's its own neighbour. Each way the grid has from it is a copy, by its offset; those further than the nearest
//  copy of the same tile, a corner's on a world one across, say, aren't joined.
(
  [
    [
      'square',
      2,
      8,
      [
        [0, 2],
        [1, 2],
      ],
    ],
    ['square', 1, 8, [[0, 2]]],
    [
      'square',
      1,
      8,
      [
        [0, 2],
        [0, 3],
      ],
    ],
    [
      'staggered-iso',
      8,
      4,
      [
        [2, 0],
        [2, 2],
      ],
    ],
    [
      'staggered-iso',
      8,
      4,
      [
        [2, 1],
        [2, 3],
      ],
    ],
    ['staggered-iso', 8, 2, [[2, 1]]],
    [
      'staggered-iso',
      1,
      8,
      [
        [0, 2],
        [0, 3],
      ],
    ],
    ['staggered-iso', 1, 8, [[0, 2]]],
    [
      'hex-odd-r',
      2,
      8,
      [
        [0, 3],
        [1, 3],
      ],
    ],
    [
      'hex-odd-r',
      1,
      8,
      [
        [0, 2],
        [0, 3],
      ],
    ],
    [
      'hex-odd-r',
      1,
      8,
      [
        [0, 3],
        [0, 4],
      ],
    ],
    ['hex-odd-r', 1, 8, [[0, 2]]],
  ] as [TopologyId, number, number, [number, number][]][]
).forEach(([topologyId, across, down, mountains]) => {
  const topology = topologyFor({ width: across, height: down, topologyId }),
    layout = groundLayoutFor({
      width: across,
      height: down,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    at = (n: number, period: number) => ((n % period) + period) % period,
    // Each way from a mountain to another's copy, or its own, that's as near as any copy of that one is.
    ways = mountains.flatMap(([x, y]) => {
      const [cu, cv] = layout.centre(x, y),
        found = topology.directions().flatMap((direction) => {
          const [dx, dy] = topology.offset(direction, x, y),
            [u, v] = layout.centre(x + dx, y + dy),
            tx = at(x + dx, across),
            ty = topology.wrapsY() ? at(y + dy, down) : y + dy;

          return mountains.some(([mx, my]) => mx === tx && my === ty)
            ? [{ to: `${tx},${ty}`, u, v, away: Math.hypot(u - cu, v - cv) }]
            : [];
        });

      return found
        .filter(({ to, away }) =>
          found.every((other) => other.to !== to || away <= other.away + 1e-9)
        )
        .map(({ u, v }) => ({ cu, cv, u, v }));
    }),
    // How much a ridge raises the land halfway along each, at the most, over eight worlds.
    risen = ways.map(() => 0),
    steps: string[] = [],
    seams: string[] = [],
    { u: periodU, v: periodV } = layout.period();

  for (let seed = 1; seed <= 8; seed++) {
    const [ranged, apart] = [true, false].map((ranges) =>
      createRelief({
        layout,
        seed,
        ranges,
        source: {
          ...sourceFor(topology, (x, y) =>
            mountains.some(([mx, my]) => mx === x && my === y)
              ? 'Mountains'
              : 'Grassland'
          ),
          width: across,
          height: down,
        },
      })
    ) as [ReliefMap, ReliefMap];

    ways.forEach(({ cu, cv, u, v }, index) => {
      const mu = (cu + u) / 2,
        mv = (cv + v) / 2;

      for (let off = -0.2; off <= 0.2; off += 0.05) {
        // Square to the way.
        const length = Math.hypot(u - cu, v - cv),
          pu = mu - ((v - cv) / length) * off,
          pv = mv + ((u - cu) / length) * off;

        risen[index] = Math.max(
          risen[index]!,
          ranged.height(pu, pv) - apart.height(pu, pv)
        );
      }
    });
    steps.push(
      ...stepsIn(
        ranged,
        layout,
        Array.from({ length: across * down }, (_, index) => [
          index % across,
          Math.floor(index / across),
        ]),
        (_x, y) => !topology.wrapsY() && (y < 0 || y >= down)
      )
    );
    ways.forEach(({ cu, cv, u, v }) => {
      const [mu, mv] = [(cu + u) / 2, (cv + v) / 2];

      if (
        [
          [periodU, 0],
          [0, periodV ?? 0],
        ].some(
          ([du, dv]) =>
            Math.abs(
              ranged.height(mu, mv) - ranged.height(mu + du!, mv + dv!)
            ) > 1e-9
        )
      ) {
        seams.push(`${mu},${mv}`);
      }
    });
  }

  expect(
    `${topologyId}, ${across} by ${down}, mountains at ${mountains.join(
      ' and '
    )}: joined to every copy of a neighbour as near as the nearest, and its own, with no step or seam`,
    [
      ways.length > 0,
      ways.flatMap(({ cu, cv, u, v }, index) =>
        risen[index]! < 0.02
          ? [`${cu},${cv} to ${u},${v}: ${risen[index]!.toFixed(4)}`]
          : []
      ),
      steps.slice(0, 3),
      seams.slice(0, 3),
    ],
    [true, [], [], []]
  );
});

// A world with edges at its sides (#2451): the land at one side isn't shaped by what's at the other, as it is where
//  the world goes round, and there's no tile past a side.
ids.forEach((topologyId) => {
  const reliefOf = (wrapsX: boolean, east: string): ReliefMap => {
      const topology = topologyFor({
          width,
          height,
          topologyId,
          wrapsX,
          wrapsY: false,
        }),
        terrainAt = (x: number): string =>
          x === width - 1 ? east : x < 2 ? 'Grassland' : 'Plains';

      return createRelief({
        layout: groundLayoutFor({
          width,
          height,
          topologyId,
          wrapsX,
          wrapsY: false,
        }),
        source: {
          ...sourceFor(topology, terrainAt),
          wrapsX,
          wrapsY: false,
        },
      });
    },
    layout = groundLayoutFor({ width, height, topologyId, wrapsY: false }),
    // Along the first column's western side, a little in from it, down the middle rows.
    west = [3, 4, 5, 6].map((y): [number, number] => {
      const [u, v] = layout.centre(0, y);

      return [u - 0.4, v];
    }),
    heights = (relief: ReliefMap): number[] =>
      west.map(([u, v]) => Math.round(relief.height(u, v) * 1e6) / 1e6),
    [edgedHills, edgedPlains, roundHills, roundPlains] = [
      reliefOf(false, 'Mountains'),
      reliefOf(false, 'Plains'),
      reliefOf(true, 'Mountains'),
      reliefOf(true, 'Plains'),
    ].map(heights);

  expect(
    `${topologyId}: on a world with edges at its sides, mountains in the last column don’t shape the first column’s land, as they do where the world goes round`,
    [
      JSON.stringify(edgedHills) === JSON.stringify(edgedPlains),
      JSON.stringify(roundHills) === JSON.stringify(roundPlains),
    ],
    [true, false]
  );
});

if (failures.length > 0) {
  process.stderr.write(
    `FAIL relief: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS relief (${checks} checks)\n`);
