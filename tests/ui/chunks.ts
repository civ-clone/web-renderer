// The land's mesh (docs/3d-renderer.md §4.2, plan 1.1), on every grid:
//  - the chunks divide the world's period exactly;
//  - a point two chunks share has the same place, height and normal in both, across the world's wrap too;
//  - every normal is a unit, and faces up;
//  - a change to a square reaches the chunks round it, and only those, taken round the world's period;
//  - a chunk that's flat and the same all over is drawn as a fan that covers it, and no other is.

import topologyFor, { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import createRelief, {
  GroundSample,
  ReliefSource,
} from '@civ-clone/ui-map-3d/terrain/relief';
import {
  COARSE_PIXELS,
  COARSE_STRIDE,
  ChunkMesh,
  buildChunk,
  chunkGrid,
  chunksNear,
  coarseIndices,
  SPLIT_NEAR_WATER,
  cellHeight,
  coarseSeen,
  flatIndices,
  splitsDown,
} from '@civ-clone/ui-map-3d/terrain/chunks';
import { Stage } from '@civ-clone/ui-map-3d/stage';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import { REACH } from '@civ-clone/ui-map-3d/terrain/kernel';
import Land from '@civ-clone/ui-map-3d/Land';
import World from '@civ-clone/ui-client/lib/World';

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

const width = 16,
  height = 12,
  ids: TopologyId[] = ['square', 'staggered-iso', 'hex-odd-r'],
  terrains = ['Grassland', 'Hills', 'Mountains', 'Ocean', 'Plains', 'Forest'];

const sourceFor = (topology: Topology): ReliefSource => ({
  width,
  height,
  wrapsY: topology.wrapsY(),
  terrainAt: (x, y) =>
    terrains[(x * 3 + y * 5 + ((x * y) % 4)) % terrains.length],
  waterAt: (x, y) =>
    terrains[(x * 3 + y * 5 + ((x * y) % 4)) % terrains.length] === 'Ocean',
  neighbours: (x, y) =>
    topology
      .directions()
      .map((direction) => topology.neighbour(x, y, direction))
      .filter((square): square is [number, number] => square !== null),
});

// A point of a chunk, on the whole ground: its place, height and normal, rounded past any float noise.
const point = (chunk: ChunkMesh, index: number): number[] =>
  [
    chunk.positions[index * 3]! + chunk.u,
    chunk.positions[index * 3 + 1]!,
    chunk.positions[index * 3 + 2]! + chunk.v,
    chunk.normals[index * 3]!,
    chunk.normals[index * 3 + 1]!,
    chunk.normals[index * 3 + 2]!,
  ].map((value) => Number(value.toFixed(5)));

ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    relief = createRelief({ layout, source: sourceFor(topology) }),
    // Small chunks, coarsely sampled, so the test is quick: several chunks each way.
    grid = chunkGrid(layout, height, { size: 5, perUnit: 3 }),
    { u: acrossPeriod, v: downPeriod } = layout.period(),
    chunk = (i: number, j: number) => buildChunk(grid, relief, i, j),
    columns = grid.stepsU + 1;

  expect(
    `${topologyId}: the chunks divide the world's period exactly`,
    [
      Math.abs(grid.chunksU * grid.stepsU * grid.spacingU - acrossPeriod!) <
        1e-9,
      Math.abs(grid.chunksV * grid.stepsV * grid.spacingV - downPeriod!) < 1e-9,
      grid.chunksU > 1 && grid.chunksV > 1,
    ],
    [true, true, true]
  );

  // Neighbouring chunks: the right column of one is the left column of the next, and the bottom row of one the top row
  //  of the one below. And the last chunk across meets the first a period along.
  const first = chunk(0, 0),
    right = chunk(1, 0),
    below = chunk(0, 1),
    last = chunk(grid.chunksU - 1, 0),
    rightColumn = (mesh: ChunkMesh) =>
      Array.from({ length: grid.stepsV + 1 }, (_, b) =>
        point(mesh, b * columns + grid.stepsU)
      ),
    leftColumn = (mesh: ChunkMesh, shiftU = 0) =>
      Array.from({ length: grid.stepsV + 1 }, (_, b) => {
        const [u, ...rest] = point(mesh, b * columns);

        return [Number((u! + shiftU).toFixed(5)), ...rest];
      });

  expect(
    `${topologyId}: a chunk's right border is the next chunk's left, place, height and normal`,
    rightColumn(first),
    leftColumn(right)
  );
  expect(
    `${topologyId}: a chunk's bottom border is the top of the one below`,
    Array.from({ length: columns }, (_, a) =>
      point(first, grid.stepsV * columns + a)
    ),
    Array.from({ length: columns }, (_, a) => point(below, a))
  );
  expect(
    `${topologyId}: the last chunk across meets the first a period along`,
    rightColumn(last),
    leftColumn(first, acrossPeriod ?? undefined)
  );

  const normals = Array.from({ length: first.normals.length / 3 }, (_, n) => [
    first.normals[n * 3]!,
    first.normals[n * 3 + 1]!,
    first.normals[n * 3 + 2]!,
  ]);

  expect(
    `${topologyId}: every normal is a unit, facing up`,
    normals.every(
      ([x, y, z]) => Math.abs(Math.hypot(x!, y!, z!) - 1) < 1e-6 && y! > 0
    ),
    true
  );

  // A change at the world's corner reaches the chunks round it, taken round the period on both sides.
  const near = chunksNear(grid, layout, [[0, 0]], 2)
    .map(([i, j]) => `${i},${j}`)
    .sort();

  expect(
    `${topologyId}: a change at the world's corner reaches the chunks either side of it, round the period`,
    [
      near.includes('0,0'),
      near.includes(`${grid.chunksU - 1},0`),
      near.includes(`0,${grid.chunksV - 1}`),
      near.includes('2,2'),
    ],
    [true, true, true, false]
  );

  // A world with edges at its sides (#2451): its chunks reach the far side of its last column, and a change in its
  //  first column doesn't reach the chunks of its last.
  const edgedLayout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsX: false,
      wrapsY: topology.wrapsY(),
    }),
    edgedGrid = chunkGrid(edgedLayout, height, { size: 5, perUnit: 3 }),
    edgedNear = chunksNear(edgedGrid, edgedLayout, [[0, 0]], 2).map(
      ([i, j]) => `${i},${j}`
    );

  expect(
    `${topologyId}: on a world with edges at its sides the chunks reach its far side, and a change in its first column doesn't reach its last`,
    [
      edgedGrid.wrapsU,
      edgedGrid.chunksU * edgedGrid.stepsU * edgedGrid.spacingU >=
        edgedLayout.extent().u - 1e-9,
      edgedNear.includes('0,0'),
      edgedNear.some((key) => Number(key.split(',')[0]) > 1),
      edgedNear.every((key) => {
        const [i, j] = key.split(',').map(Number);

        return i! >= 0 && i! < edgedGrid.chunksU && j! >= 0;
      }),
    ],
    [false, true, true, false, true]
  );

  // Every chunk a square's surroundings overlap, worked out the long way: each chunk's own box against the square's.
  //  One that only touches the reach's edge needn't be rebuilt (the kernel is 0 there), and may be either way.
  const chunkU = grid.stepsU * grid.spacingU,
    chunkV = grid.stepsV * grid.spacingV,
    { u: periodU, v: periodV } = layout.period(),
    overlapping = (
      x: number,
      y: number,
      reach: number,
      touching: boolean
    ): string[] => {
      const [u, v] = layout.centre(x, y),
        found: string[] = [];

      for (let i = 0; i < grid.chunksU; i++) {
        for (let j = 0; j < grid.chunksV; j++) {
          const meets = (
            low: number,
            span: number,
            middle: number,
            period: number | null
          ): boolean =>
            (period === null ? [0] : [-period, 0, period]).some((offset) =>
              touching
                ? low + offset <= middle + reach &&
                  low + offset + span >= middle - reach
                : low + offset < middle + reach &&
                  low + offset + span > middle - reach
            );

          if (
            meets(i * chunkU, chunkU, u, periodU) &&
            meets(j * chunkV, chunkV, v, periodV)
          ) {
            found.push(`${i},${j}`);
          }
        }
      }

      return found.sort();
    };

  expect(
    `${topologyId}: a change reaches every chunk within its reach on every side, and no others`,
    [
      [0, 0],
      [3, 4],
      [width - 1, height - 1],
      [7, 2],
    ].flatMap(([x, y]) =>
      [0.5, 2, 3.7]
        .map((reach) => ({
          x,
          y,
          reach,
          near: chunksNear(grid, layout, [[x!, y!]], reach)
            .map(([i, j]) => `${i},${j}`)
            .sort(),
          within: overlapping(x!, y!, reach, false),
          touching: overlapping(x!, y!, reach, true),
        }))
        .filter(
          ({ near, within, touching }) =>
            within.some((key) => !near.includes(key)) ||
            near.some((key) => !touching.includes(key))
        )
    ),
    []
  );
});

// Each chunk marks its points on squares never seen, for the cloud: on the square grid, a square of them.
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
      source: {
        ...sourceFor(topology),
        terrainAt: (x, y) => (x === 2 && y === 2 ? 'Unknown' : 'Grassland'),
        waterAt: () => false,
      },
    }),
    grid = chunkGrid(layout, height, { size: 4, perUnit: 4 }),
    chunk = buildChunk(grid, relief, 0, 0),
    across = grid.stepsU + 1,
    marked = Array.from(chunk.unseen).flatMap((value, point) =>
      value === 1
        ? [
            [
              (point % across) * grid.spacingU,
              Math.floor(point / across) * grid.spacingV,
            ],
          ]
        : []
    );

  expect(
    'a chunk marks the points on a square never seen, and only those',
    [
      marked.length > 0,
      marked.every(([u, v]) => u! >= 2 && u! < 3 && v! >= 2 && v! < 3),
      Array.from(chunk.unseen).every((value) => value === 0 || value === 1),
    ],
    [true, true, true]
  );
}

// The land's own reach for a change: a square that changes rebuilds every chunk whose mesh it changes, and a patch that
//  changes no terrain (a unit moving, a city growing) rebuilds none. On a world big enough for many chunks.
ids.forEach((topologyId) => {
  const landWidth = 64,
    landHeight = 40,
    terrainFor = (x: number, y: number): string =>
      terrains[(x * 7 + y * 3 + ((x * y) % 5)) % terrains.length]!,
    tiles = Array.from({ length: landWidth * landHeight }, (_, at) => {
      const x = at % landWidth,
        y = Math.floor(at / landWidth),
        name = terrainFor(x, y);

      return {
        x,
        y,
        isWater: name === 'Ocean',
        terrain: { _: name, __: [name], id: `${name}-${x}-${y}` },
      };
    }),
    world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'world',
      width: landWidth,
      height: landHeight,
      topologyId,
      tiles: tiles as never,
    }),
    meshes = (land: Land): Map<string, ChunkMesh> => {
      const built = new Map<string, ChunkMesh>();

      land.build(
        {
          setChunk: (i: number, j: number, mesh: ChunkMesh) =>
            void built.set(`${i},${j}`, mesh),
          setOverlay: () => undefined,
        } as unknown as Stage,
        null
      );

      return built;
    },
    same = (a: ChunkMesh, b: ChunkMesh): boolean =>
      a.positions.every((value, at) => value === b.positions[at]) &&
      a.normals.every((value, at) => value === b.normals[at]) &&
      a.colours.every((value, at) => value === b.colours[at]) &&
      a.surfacesA.every((value, at) => value === b.surfacesA[at]) &&
      a.surfacesB.every((value, at) => value === b.surfacesB[at]) &&
      a.shore.every((value, at) => value === b.shore[at]),
    land = new Land(world);

  land.queueAll(0, 0);

  const before = meshes(land);

  // A chunk's made over as many frames as it takes: with a clock that a frame's time runs out on after two rows of a
  //  chunk's points, the same meshes come, over many more calls than there are chunks.
  const slowly = (
    slow: Land,
    between: (calls: number) => void = () => undefined
  ): {
    built: Map<string, ChunkMesh>;
    calls: number;
    // Every chunk handed over, in order, with how many calls had been made before the one that handed it.
    handed: { key: string; mesh: ChunkMesh; after: number }[];
  } => {
    const built = new Map<string, ChunkMesh>(),
      handed: { key: string; mesh: ChunkMesh; after: number }[] = [],
      stage = {
        setChunk: (i: number, j: number, mesh: ChunkMesh) => {
          built.set(`${i},${j}`, mesh);
          handed.push({ key: `${i},${j}`, mesh, after: calls });
        },
        setOverlay: () => undefined,
      } as unknown as Stage,
      now = performance.now;
    let ticks = 0,
      calls = 0;

    performance.now = () => ticks++;

    try {
      while (
        (slow.pending() > 0 || slow.overlaysPending() > 0) &&
        calls < 100_000
      ) {
        slow.build(stage, 3);
        between(++calls);
      }
    } finally {
      performance.now = now;
    }

    return { built, calls, handed };
  };

  const slow = new Land(world);

  slow.queueAll(0, 0);

  const madeSlowly = slowly(slow);

  expect(
    `${topologyId}: built a little a frame, a chunk's made over several, and every one comes out as it does at once`,
    [
      // No chunk in the first calls, and every one some calls after the one before it.
      madeSlowly.handed[0]!.after > 10,
      madeSlowly.handed.every(
        ({ after }, at) =>
          at === 0 || after - madeSlowly.handed[at - 1]!.after > 10
      ),
      madeSlowly.handed.length,
      madeSlowly.built.size,
      [...before.keys()].filter(
        (key) => !same(madeSlowly.built.get(key)!, before.get(key)!)
      ),
      slow.pending(),
    ],
    [true, true, before.size, before.size, [], 0]
  );

  // The land changed under a chunk part-made: it's begun again, so it's of the land as it is now.
  const under = tiles.find((each) => each.x === 1 && each.y === 1)!,
    was = { terrain: under.terrain, isWater: under.isWater },
    interrupted = new Land(world);
  let handedBefore = false;

  interrupted.queueAll(0, 0);

  const partMade = slowly(interrupted, (calls) => {
      // Some way into the first chunk, the rows beside the square read already.
      if (calls === 15) {
        handedBefore = interrupted.pending() === before.size;
        under.terrain = {
          _: 'Mountains',
          __: ['Mountains'],
          id: 'changed-under',
        };
        under.isWater = false;
        interrupted.changed([[1, 1]], 0, 0);
      }
    }),
    afresh = new Land(world);

  afresh.queueAll(0, 0);

  const asItIs = meshes(afresh);

  under.terrain = was.terrain;
  under.isWater = was.isWater;

  expect(
    `${topologyId}: the land changed under a chunk part-made, it's made again of the land as it is`,
    [
      was.terrain._ === 'Mountains',
      same(asItIs.get('0,0')!, before.get('0,0')!),
      // None made yet when the land changed, and the first then comes later than it does left alone: begun again.
      handedBefore,
      partMade.handed[0]!.after > madeSlowly.handed[0]!.after,
      // Each handed once, and as the land is now: never one made partly of the land as it was.
      partMade.handed.length,
      partMade.handed.filter(({ key, mesh }) => !same(mesh, asItIs.get(key)!))
        .length,
      [...asItIs.keys()].filter(
        (key) => !same(partMade.built.get(key)!, asItIs.get(key)!)
      ),
    ],
    [false, false, true, true, asItIs.size, 0, []]
  );

  land.changed([[20, 20]], 0, 0);

  expect(
    `${topologyId}: a patch that changes no terrain rebuilds nothing`,
    land.pending(),
    0
  );

  // The square at (`x`, `y`) made `name`: every chunk whose mesh that changes is built again, and not the whole world.
  const change = (x: number, y: number, name: string): void => {
    const tile = tiles.find((each) => each.x === x && each.y === y)!;

    tile.terrain = { _: name, __: [name], id: 'changed' };
    tile.isWater = name === 'Ocean';

    land.changed([[x, y]], 0, 0);

    const rebuilt = meshes(land),
      fresh = new Land(world);

    fresh.queueAll(0, 0);

    const after = meshes(fresh),
      differ = [...after.keys()].filter(
        (key) => !same(after.get(key)!, before.get(key)!)
      );

    expect(
      `${topologyId}: ${name} at ${x},${y} rebuilds every chunk it changes, and not the whole world, each as it is made afresh`,
      [
        differ.length > 0,
        differ.filter((key) => !rebuilt.has(key)),
        rebuilt.size < after.size,
        // None with a ridge, say, kept from the land as it was.
        [...rebuilt.keys()].filter(
          (key) => !same(rebuilt.get(key)!, after.get(key)!)
        ),
      ],
      [true, [], true, []]
    );

    after.forEach((mesh, key) => before.set(key, mesh));
  };

  (
    [
      [20, 20, 'Mountains'],
      [33, 11, 'Ocean'],
      [12, 30, 'Grassland'],
    ] as const
  ).forEach(([x, y, wanted]) => {
    const tile = tiles.find((each) => each.x === x && each.y === y)!;

    // Something other than it is.
    change(x, y, tile.terrain._ === wanted ? 'Plains' : wanted);
  });

  // A range made across the first chunk's border, a mountain at a time: one either side of it on a row, joined, then
  //  one beside the second on the next row, then the first taken away. Plains first, where they're not already.
  const grid = chunkGrid(land.layout, landHeight),
    border = grid.stepsU * grid.spacingU,
    row = 20,
    west = Array.from({ length: landWidth - 1 }, (_, x) => x).find(
      (x) =>
        land.layout.centre(x, row)[0] < border &&
        land.layout.centre(x + 1, row)[0] >= border
    )!,
    topology = world.topology(),
    below = topology
      .directions()
      .map((direction) => topology.neighbour(west + 1, row, direction))
      .find((square) => square !== null && square[1] > row)!,
    range: [number, number][] = [[west, row], [west + 1, row], below];

  range.forEach(([x, y]) => {
    if (
      tiles.find((each) => each.x === x && each.y === y)!.terrain._ !== 'Plains'
    ) {
      change(x, y, 'Plains');
    }
  });
  range.forEach(([x, y]) => change(x, y, 'Mountains'));
  change(west, row, 'Plains');
});

// Land rising from an empty sea, where the floor it moves is what reaches the next chunk: two squares out, the floor
//  rises, and that square's kernel reaches over a chunk's border that the new land's own doesn't.
ids.forEach((topologyId) => {
  const seaWidth = 64,
    seaHeight = 40,
    tiles = Array.from({ length: seaWidth * seaHeight }, (_, at) => ({
      x: at % seaWidth,
      y: Math.floor(at / seaWidth),
      isWater: true,
      terrain: { _: 'Ocean', __: ['Ocean'], id: `Ocean-${at}` },
    })),
    world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'sea',
      width: seaWidth,
      height: seaHeight,
      topologyId,
      tiles: tiles as never,
    }),
    topology = world.topology(),
    layout = groundLayoutFor({
      width: seaWidth,
      height: seaHeight,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    grid = chunkGrid(layout, seaHeight),
    chunkU = grid.stepsU * grid.spacingU,
    [cu, cv] = layout.centre(0, 0),
    kernel =
      REACH +
      Math.max(
        ...layout.outline(0, 0).map(([u, v]) => Math.hypot(u - cu, v - cv))
      ),
    neighbours = (x: number, y: number): [number, number][] =>
      topology
        .directions()
        .map((direction) => topology.neighbour(x, y, direction))
        .filter((square): square is [number, number] => square !== null),
    // The furthest a neighbour's middle is: a step of the sea floor's walk.
    step = Math.max(
      ...neighbours(10, 20).map(([nx, ny]) => {
        const [nu, nv] = layout.centre(nx, ny),
          [u, v] = layout.centre(10, 20);

        return Math.hypot(nu - u, nv - v);
      })
    ),
    // A square whose own reach stops short of the next chunk's border by more than `short`, but whose sea two steps
    //  out, its floor raised, reaches over it: on an even row or an odd one, whose middles lie half a step apart. Away
    //  from the world's seam, so no neighbour is a world away.
    choose = (short: number): [number, number] | undefined =>
      [20, 21]
        .flatMap((y) =>
          Array.from({ length: seaWidth - 16 }, (_, x): [number, number] => [
            x + 8,
            y,
          ])
        )
        .find(([x, y]) => {
          const [u] = layout.centre(x, y),
            border = Math.ceil(u / chunkU) * chunkU;

          return (
            border - u > short + 0.05 &&
            neighbours(x, y)
              .flatMap(([nx, ny]) => neighbours(nx, ny))
              .some(
                ([fx, fy]) => layout.centre(fx, fy)[0] + REACH > border + 0.05
              )
          );
        }),
    // Past a walk of one step too, where the grid has such a square, so the reach is two steps and not one. On the
    //  square grid one step reaches as far: a diagonal step is longer than two steps along.
    twoSteps = choose(kernel + step),
    [chosen, row] = twoSteps ?? choose(kernel) ?? [undefined, 20],
    short = twoSteps === undefined ? kernel : kernel + step,
    meshes = (land: Land): Map<string, ChunkMesh> => {
      const built = new Map<string, ChunkMesh>();

      land.build(
        {
          setChunk: (i: number, j: number, mesh: ChunkMesh) =>
            void built.set(`${i},${j}`, mesh),
          setOverlay: () => undefined,
        } as unknown as Stage,
        null
      );

      return built;
    },
    land = new Land(world);

  land.queueAll(0, 0);

  const before = meshes(land),
    tile = tiles.find((each) => each.x === chosen && each.y === row)!;

  tile.terrain = { _: 'Grassland', __: ['Grassland'], id: 'land' };
  tile.isWater = false;
  land.changed([[chosen!, row]], 0, 0);

  const rebuilt = meshes(land),
    fresh = new Land(world);

  fresh.queueAll(0, 0);

  const after = meshes(fresh),
    differ = [...after.keys()].filter(
      (key) =>
        !after
          .get(key)!
          .positions.every(
            (value, at) => value === before.get(key)!.positions[at]
          )
    ),
    within = chunksNear(grid, layout, [[chosen!, row]], short).map(
      ([i, j]) => `${i},${j}`
    );

  expect(
    `${topologyId}: land rising from the sea rebuilds the chunk past where its own kernel reaches${
      topologyId === 'square' ? '' : ', and a step of the sea further'
    }, whose floor it raised`,
    [
      twoSteps !== undefined || topologyId === 'square',
      chosen !== undefined,
      differ.some((key) => !within.includes(key)),
      differ.filter((key) => !rebuilt.has(key)),
    ],
    [true, true, true, []]
  );
});

// A flat chunk's fan: every triangle faces up, they cover the chunk once, and every step along its border is a
//  triangle's edge, so it meets the next chunk's points one for one.
[
  [4, 3],
  [5, 5],
  [2, 2],
].forEach(([stepsU, stepsV]) => {
  const fan = flatIndices(stepsU!, stepsV!),
    columns = stepsU! + 1,
    place = (index: number): [number, number] => [
      index % columns,
      Math.floor(index / columns),
    ],
    triangles = Array.from({ length: fan.length / 3 }, (_, at) =>
      [fan[at * 3]!, fan[at * 3 + 1]!, fan[at * 3 + 2]!].map(place)
    ),
    // Twice each triangle's area, over 0 where it's wound as a cell's are: (0, 0), (0, 1), (1, 0).
    doubled = triangles.map(
      ([a, b, c]) =>
        (c![0] - a![0]) * (b![1] - a![1]) - (b![0] - a![0]) * (c![1] - a![1])
    ),
    edges = new Set(
      triangles.map(([, from, to]) => `${from!.join(',')}>${to!.join(',')}`)
    ),
    border = [
      ...Array.from({ length: stepsV! }, (_, b) => `0,${b}>0,${b + 1}`),
      ...Array.from(
        { length: stepsU! },
        (_, a) => `${a},${stepsV}>${a + 1},${stepsV}`
      ),
      ...Array.from(
        { length: stepsV! },
        (_, b) => `${stepsU},${stepsV! - b}>${stepsU},${stepsV! - b - 1}`
      ),
      ...Array.from(
        { length: stepsU! },
        (_, a) => `${stepsU! - a},0>${stepsU! - a - 1},0`
      ),
    ];

  expect(
    `a flat chunk ${stepsU} by ${stepsV}: its fan's triangles face up, cover it once, and take in every step of its border`,
    [
      doubled.every((each) => each > 0),
      doubled.reduce((sum, each) => sum + each, 0),
      border.filter((edge) => !edges.has(edge)),
      triangles.length,
    ],
    [true, 2 * stepsU! * stepsV!, [], 2 * (stepsU! + stepsV!)]
  );
});

// A chunk's coarse triangles: every one faces up, they cover the chunk once, and its border's points are the same from
//  each corner whichever chunk's they are, so chunks drawn so still meet. With steps that don't divide, the last are
//  narrower.
[
  [4, 4, 2],
  [5, 3, 2],
  [8, 6, 4],
  [7, 7, 4],
].forEach(([stepsU, stepsV, stride]) => {
  const coarse = coarseIndices(stepsU!, stepsV!, stride!)!,
    columns = stepsU! + 1,
    place = (index: number): [number, number] => [
      index % columns,
      Math.floor(index / columns),
    ],
    triangles = Array.from({ length: coarse.length / 3 }, (_, at) =>
      [coarse[at * 3]!, coarse[at * 3 + 1]!, coarse[at * 3 + 2]!].map(place)
    ),
    doubled = triangles.map(
      ([a, b, c]) =>
        (c![0] - a![0]) * (b![1] - a![1]) - (b![0] - a![0]) * (c![1] - a![1])
    ),
    // The points used along each edge, as steps from its start.
    along = (pick: (point: [number, number]) => number | null): number[] =>
      [
        ...new Set(
          triangles
            .flat()
            .map((point) => pick(point as [number, number]))
            .filter((step): step is number => step !== null)
        ),
      ].sort((a, b) => a - b),
    every = (steps: number): number[] => [
      ...Array.from(
        { length: Math.ceil(steps / stride!) },
        (_, at) => at * stride!
      ),
      steps,
    ];

  expect(
    `a chunk ${stepsU} by ${stepsV} drawn coarse, every ${stride}: its triangles face up, cover it once, and its edges' points match the next chunk's`,
    [
      doubled.every((each) => each > 0),
      doubled.reduce((sum, each) => sum + each, 0),
      triangles.length,
      along(([a, b]) => (b === 0 ? a : null)),
      along(([a, b]) => (b === stepsV ? a : null)),
      along(([a, b]) => (a === 0 ? b : null)),
      along(([a, b]) => (a === stepsU ? b : null)),
    ],
    [
      true,
      2 * stepsU! * stepsV!,
      2 * Math.ceil(stepsU! / stride!) * Math.ceil(stepsV! / stride!),
      every(stepsU!),
      every(stepsU!),
      every(stepsV!),
      every(stepsV!),
    ]
  );
});

expect(
  'coarse triangles are for strides over one, and drawn only while their cells are small on the screen',
  [
    coarseIndices(4, 4, 1),
    coarseSeen(0.25, COARSE_PIXELS / 0.25),
    coarseSeen(0.25, (COARSE_PIXELS / 0.25) * 1.01),
    COARSE_STRIDE,
  ],
  [null, true, false, 2]
);

// What makes a chunk flat: every point the same, those a step past its border too, which its normals are worked out
//  from. Level ground that differs in anything at one point is drawn a cell at a time, as its fan would smear it.
{
  const layout = groundLayoutFor({
      width,
      height,
      topologyId: 'square',
      wrapsY: false,
    }),
    grid = chunkGrid(layout, height, { size: 5, perUnit: 3 }),
    level: GroundSample = {
      height: 0,
      colour: [0.4, 0.5, 0.6],
      surfaces: [0, 0, 0, 0, 0, 0, 0, 0],
      shore: 0,
      lake: 0,
      unseen: true,
    },
    // The chunk's second point across and down, and one a step past its right border, which the normals along that
    //  border are worked out from.
    inside: [number, number] = [grid.spacingU, grid.spacingV],
    past: [number, number] = [(grid.stepsU + 1) * grid.spacingU, grid.spacingV],
    flatWith = (
      [du, dv]: [number, number],
      differing: Partial<GroundSample>
    ): boolean =>
      buildChunk(
        grid,
        {
          sample: (u: number, v: number): GroundSample =>
            Math.abs(u - du) < 1e-9 && Math.abs(v - dv) < 1e-9
              ? { ...level, ...differing }
              : level,
          courses: () => [],
        } as unknown as Parameters<typeof buildChunk>[1],
        0,
        0
      ).flat;

  expect(
    'a chunk is flat with every point the same, and not with one that differs in its height, colour, surfaces, shore, lake or whether it has been seen, or a point a step past its border that is higher',
    [
      flatWith(inside, {}),
      flatWith(inside, { height: 0.2 }),
      flatWith(inside, { colour: [0.4, 0.5, 0.7] }),
      flatWith(inside, { surfaces: [0, 0, 1, 0, 0, 0, 0, 0] }),
      flatWith(inside, { surfaces: [0, 0, 0, 0, 0, 0, 1, 0] }),
      flatWith(inside, { shore: 1 }),
      flatWith(inside, { lake: 1 }),
      flatWith(inside, { unseen: false }),
      flatWith(past, { height: 0.2 }),
      // Its colour's not the chunk's, a step past its border: only its height is read there.
      flatWith(past, { colour: [0.4, 0.5, 0.7] }),
    ],
    [true, false, false, false, false, false, false, false, false, true]
  );
}

ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    grid = chunkGrid(layout, height, { size: 5, perUnit: 3 }),
    all = (relief: ReturnType<typeof createRelief>): ChunkMesh[] =>
      Array.from({ length: grid.chunksU * grid.chunksV }, (_, at) =>
        buildChunk(
          grid,
          relief,
          at % grid.chunksU,
          Math.floor(at / grid.chunksU)
        )
      ),
    fan = flatIndices(grid.stepsU, grid.stepsV),
    cells = grid.stepsU * grid.stepsV * 6,
    unseen = all(
      createRelief({
        layout,
        source: {
          ...sourceFor(topology),
          terrainAt: () => 'Unknown',
          waterAt: () => false,
        },
      })
    ),
    // One square seen, in the world's first corner.
    oneSeen = all(
      createRelief({
        layout,
        source: {
          ...sourceFor(topology),
          terrainAt: (x, y) => (x === 1 && y === 1 ? 'Hills' : 'Unknown'),
          waterAt: () => false,
        },
      })
    ),
    seen = all(createRelief({ layout, source: sourceFor(topology) }));

  expect(
    `${topologyId}: every chunk of a world never seen is flat, and drawn as a fan`,
    [
      unseen.every(({ flat }) => flat),
      unseen.every(
        ({ indices }) =>
          JSON.stringify([...indices]) === JSON.stringify([...fan])
      ),
    ],
    [true, true]
  );
  expect(
    `${topologyId}: a flat chunk has no coarse triangles, and any other has them, a stride's cells across`,
    [
      unseen.every(({ coarse }) => coarse === null),
      oneSeen.every(({ flat, coarse }) => flat === (coarse === null)),
      JSON.stringify([...oneSeen[0]!.coarse!.indices]) ===
        JSON.stringify([
          ...coarseIndices(grid.stepsU, grid.stepsV, COARSE_STRIDE)!,
        ]),
      oneSeen[0]!.coarse!.cell ===
        COARSE_STRIDE * Math.max(grid.spacingU, grid.spacingV),
    ],
    [true, true, true, true]
  );
  expect(
    `${topologyId}: with one square seen, the chunk it's in is drawn a cell at a time, and some far from it are still flat`,
    [
      oneSeen[0]!.flat,
      oneSeen[0]!.indices.length,
      oneSeen.some(({ flat }) => flat),
      oneSeen.every(
        ({ flat, indices }) => indices.length === (flat ? fan.length : cells)
      ),
    ],
    [false, cells, true, true]
  );
  expect(
    `${topologyId}: no chunk of a world all seen is flat`,
    seen.filter(({ flat }) => flat).length,
    0
  );
  // Each cell cut along the diagonal `splitsDown` says, by its corners' heights.
  expect(
    `${topologyId}: each cell of a chunk is cut along the diagonal its corners' heights say`,
    seen.every(({ positions, indices }) =>
      Array.from({ length: grid.stepsU * grid.stepsV }, (_, cell) => {
        const a = cell % grid.stepsU,
          b = Math.floor(cell / grid.stepsU),
          topLeft = b * (grid.stepsU + 1) + a,
          [tl, tr, bl, br] = [
            topLeft,
            topLeft + 1,
            topLeft + grid.stepsU + 1,
            topLeft + grid.stepsU + 2,
          ].map((point) => positions[point * 3 + 1]!) as [
            number,
            number,
            number,
            number
          ];

        // Cut between the top-left and bottom-right corners where their second triangle has the top-left corner.
        return (
          (indices[cell * 6 + 3] === topLeft) === splitsDown(tl, tr, bl, br)
        );
      }).every((cut) => cut)
    ),
    true
  );
});

// A cell near the sea's level, its land drawn nowhere over the surface blended between its corners, where the water
//  reads it, so the land never stands up through the water across it; and further up, cut as it always was.
{
  const corners: [number, number, number, number][] = [
      [0.02, -0.05, -0.05, 0.02],
      [-0.05, 0.02, 0.02, -0.05],
      [0.03, -0.01, 0.01, -0.04],
      [0.2, 0.1, 0.1, 0.2],
    ],
    bilinear = (
      [tl, tr, bl, br]: [number, number, number, number],
      fu: number,
      fv: number
    ) => (tl * (1 - fu) + tr * fu) * (1 - fv) + (bl * (1 - fu) + br * fu) * fv,
    steps = Array.from({ length: 11 }, (_, at) => at / 10),
    under = corners
      .slice(0, 3)
      .every((heights) =>
        steps.every((fu) =>
          steps.every(
            (fv) =>
              cellHeight(...heights, fu, fv) <=
              bilinear(heights, fu, fv) + 1e-12
          )
        )
      ),
    atCorners = corners.every(([tl, tr, bl, br]) =>
      [
        [0, 0, tl],
        [1, 0, tr],
        [0, 1, bl],
        [1, 1, br],
      ].every(
        ([fu, fv, height]) =>
          Math.abs(cellHeight(tl, tr, bl, br, fu!, fv!) - height!) < 1e-12
      )
    );

  expect(
    'a cell near the sea’s level is drawn nowhere over its corners blended, and every cell meets its corners',
    [
      under,
      atCorners,
      // Along its lower diagonal: the usual one in the first, the other in the second.
      splitsDown(...corners[0]!),
      splitsDown(...corners[1]!),
      // Further up, the way it always was.
      splitsDown(...corners[3]!),
      Math.min(...corners[3]!) >= SPLIT_NEAR_WATER,
    ],
    [true, true, false, true, false, true]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL chunks: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS chunks (${checks} checks)\n`);
