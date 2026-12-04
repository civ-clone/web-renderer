// Roads and railroads beside a river (docs/3d-renderer.md §5.3, #1541), without a GPU:
//  - where a river links two squares, a route between them leaves each at the same point on their edge, no more than
//    `BANK_CORNER` past its ends, going the same way, along the river and `BANK_ROOM` across it, on every grid;
//  - on its left bank as it flows, or its other where the left's past the edge's end;
//  - its half follows the river's bank from where the square's routes meet, which is on that bank where a river runs
//    through the square's middle, and keeps off the river's water all the way;
//  - on the land, a road along a river through a run of squares keeps to one bank and never needs a bridge, across the
//    world's seam too, while one across it crosses on a bridge;
//  - where no river links two squares or runs through a square's middle, its routes are laid as they were.

import createRelief, { RiverPath } from '@civ-clone/ui-map-3d/terrain/relief';
import generateWorld from '@civ-clone/ui-map-3d/debug/generateWorld';
import { ChunkMesh } from '@civ-clone/ui-map-3d/terrain/chunks';
import { Color } from 'three';
import Land from '@civ-clone/ui-map-3d/Land';
import {
  BRIDGE,
  BRIDGE_COLOURS,
  OverlayMesh,
  riverNear,
  roadHalf,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { Stage } from '@civ-clone/ui-map-3d/stage';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import World from '@civ-clone/ui-map/components/World';
import {
  BANK_CORNER,
  BANK_ROOM,
  BankPlace,
  bankEnd,
  bankJunction,
  bankOf,
  linkOf,
  onBank,
} from '@civ-clone/ui-map-3d/overlay/banks';
import { RIVER_WIDTH } from '@civ-clone/ui-map-3d/terrain/rivers';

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

const round = (values: readonly number[]): number[] =>
  values.map((value) => Math.round(value * 1e9) / 1e9);

// The least a route's middle keeps from a river's water where it's beside it rather than crossing it: past where a
//  bridge's deck reaches over the land beside it with its ballast's edge.
const OFF_THE_DECK = RIVER_WIDTH + BRIDGE.past + 0.05;

// On the debug page's worlds: every river linking two squares, from both.
(['square', 'hex-odd-r', 'staggered-iso'] as TopologyId[]).forEach(
  (topologyId) => {
    const unmet: string[] = [],
      outside: string[] = [],
      wide: string[] = [],
      wet: string[] = [];
    let linked = 0,
      beside = 0,
      pinched = 0;

    [3, 7, 11].forEach((seed) => {
      const width = 64,
        height = 40,
        { terrain, topology, layout } = generateWorld({
          topologyId,
          width,
          height,
          seed,
          seen: 1,
        }),
        neighboursOf = (x: number, y: number, edges = false) =>
          (edges ? topology.edgeDirections() : topology.directions())
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((square): square is [number, number] => square !== null),
        relief = createRelief({
          layout,
          source: {
            width,
            height,
            wrapsY: topology.wrapsY(),
            terrainAt: (x, y) => terrain[y]![x]!,
            waterAt: (x, y) => terrain[y]![x] === 'Ocean',
            neighbours: (x, y) => neighboursOf(x, y),
            riverAt: (x, y) => terrain[y]![x] === 'River',
            edgeNeighbours: (x, y) => neighboursOf(x, y, true),
            builtAt: () => false,
          },
        }),
        placeOf = (x: number, y: number): BankPlace & { seed: number } => ({
          centre: layout.centre(x, y),
          toward: ([du, dv]) => layout.centre(x + du, y + dv),
          outline: layout.outline(x, y),
          rivers: relief.coursesAt(x, y),
          seed: x * 131 + y,
        });

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          topology.directions().forEach((direction) => {
            const to = topology.neighbour(x, y, direction),
              here = placeOf(x, y),
              offset = topology.offset(direction, x, y),
              course = linkOf(here, offset);

            if (to === null || course === null) {
              return;
            }

            linked++;

            const [nx, ny] = to,
              backWay = topology.directions().find((way) => {
                const at = topology.neighbour(nx, ny, way);

                return at !== null && at[0] === x && at[1] === y;
              })!,
              back = topology.offset(backWay, nx, ny),
              there = placeOf(nx, ny),
              end = bankEnd(here, offset),
              theirs = bankEnd(there, back),
              name = `${seed}:${x},${y} ${offset}`;

            if (end === null || theirs === null) {
              if ((end === null) !== (theirs === null)) {
                unmet.push(name);
              }

              return;
            }

            beside++;

            // Their frame to ours: halfway from each, on their copies.
            const [cu, cv] = here.centre,
              [hu, hv] = here.toward(offset),
              [tu, tv] = there.centre,
              [bu, bv] = there.toward(back),
              shiftU = (cu + hu) / 2 - (tu + bu) / 2,
              shiftV = (cv + hv) / 2 - (tv + bv) / 2;

            if (
              Math.hypot(
                theirs.point[0] + shiftU - end.point[0],
                theirs.point[1] + shiftV - end.point[1]
              ) > 1e-6 ||
              Math.abs(
                theirs.way[0] * end.way[0] + theirs.way[1] * end.way[1] + 1
              ) > 1e-6
            ) {
              unmet.push(name);
            }

            // On the edge, no further past its ends, the corners it shares with the neighbour, than `BANK_CORNER`.
            const [mu, mv] = [(cu + hu) / 2, (cv + hv) / 2],
              apart = Math.hypot(hu - cu, hv - cv),
              [lu, lv] = [(hu - cu) / apart, (hv - cv) / apart],
              acrossOf = ([u, v]: readonly [number, number]) =>
                (u - mu) * -lv + (v - mv) * lu,
              corners = here.outline
                .filter(
                  ([u, v]) => Math.abs((u - mu) * lu + (v - mv) * lv) < 1e-6
                )
                .map(acrossOf),
              across = acrossOf(end.point);

            if (
              Math.abs((end.point[0] - mu) * lu + (end.point[1] - mv) * lv) >
                1e-6 ||
              across < Math.min(...corners) - BANK_CORNER - 1e-6 ||
              across > Math.max(...corners) + BANK_CORNER + 1e-6
            ) {
              outside.push(name);
            }

            // `BANK_ROOM` off the river, give or take how its curve's drawn between its points.
            const [distance] = riverNear(course, ...end.point);

            if (Math.abs(distance - BANK_ROOM) > 0.02) {
              wide.push(`${name} ${distance.toFixed(3)}`);
            }

            // Its half, from where its routes meet, keeps off the water all the way, where they meet on its bank's
            //  side of the rivers: they mayn't, where its bank's pinched between two rivers meeting at the middle,
            //  with no room for them there, and it crosses one to it.
            const junction = bankJunction(here, [offset]),
              half = roadHalf(here, offset, [offset], junction ?? [0, 0]),
              bank = bankOf(here, offset)!,
              start = onBank(bank.course, bank.side, (bank.from + bank.t) / 2)
                .point,
              sameSide =
                junction !== null &&
                Array.from({ length: 11 }, (_, step) => step / 10).every(
                  (t) =>
                    Math.min(
                      ...here.rivers!.map(
                        (river) =>
                          riverNear(
                            river,
                            cu + junction[0] + (start[0] - cu - junction[0]) * t,
                            cv + junction[1] + (start[1] - cv - junction[1]) * t
                          )[0]
                      )
                    ) >=
                    BANK_ROOM / 2
                );

            if (junction !== null && !sameSide) {
              pinched++;
            }

            if (
              sameSide &&
              half.points.some(([u, v]) =>
                here.rivers!.some(
                  (river) => riverNear(river, u, v)[0] < OFF_THE_DECK
                )
              )
            ) {
              wet.push(name);
            }
          });
        }
      }
    });

    expect(
      `${topologyId}: where a river links two squares, a route between them leaves each at the same point, on their edge, going the same way, its bank's width off the river, and its half beside it stays off its water, but where its bank's pinched between two rivers`,
      [
        linked > 20,
        beside > linked / 2,
        // About 1 in 80 on the square grid's, 3 in 100 on the staggered grid's and 15 in 100 on the hexagons', whose
        //  rivers turn as sharply as 60° at a middle.
        pinched < beside / 5,
        unmet.slice(0, 5),
        outside.slice(0, 5),
        wide.slice(0, 5),
        wet.slice(0, 5),
      ],
      [true, true, true, [], [], [], []]
    );
  }
);

// A straight river through the middle of a square from the west to the east.
{
  const river = (flow: number, v = 0.5): RiverPath => ({
      points: Array.from({ length: 9 }, (_, step): [number, number] => [
        0.5 + step / 8,
        v,
      ]),
      widths: Array(9).fill(RIVER_WIDTH),
      levels: Array(9).fill(0.1),
      flow,
    }),
    placeOf = (rivers: RiverPath[]) => ({
      centre: [0.5, 0.5] as const,
      toward: ([du, dv]: readonly [number, number]) =>
        [0.5 + du, 0.5 + dv] as const,
      outline: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const,
      rivers,
      seed: 5,
    }),
    east = (flow: number) => {
      const end = bankEnd(placeOf([river(flow)]), [1, 0]);

      return end === null ? null : [round(end.point), round(end.way)];
    },
    bankless = {
      centre: [0.5, 0.5] as const,
      toward: ([du, dv]: readonly [number, number]) =>
        [0.5 + du, 0.5 + dv] as const,
      seed: 5,
    };

  expect(
    'a route beside a river leaves on its left bank as it flows (its points’ way, where it’s still), its width off it, along it',
    [east(1), east(-1), east(0)],
    [
      [
        [1, 0.5 - BANK_ROOM],
        [1, 0],
      ],
      [
        [1, 0.5 + BANK_ROOM],
        [1, 0],
      ],
      [
        [1, 0.5 - BANK_ROOM],
        [1, 0],
      ],
    ]
  );

  // Where its left bank would cross the edge more than `BANK_CORNER` past its end, its right bank.
  const nearCorner = (v: number) => {
    const course: RiverPath = {
        ...river(1),
        points: Array.from({ length: 9 }, (_, step): [number, number] => [
          0.5 + step / 8,
          0.5 + (v - 0.5) * Math.sin((Math.PI * step) / 8),
        ]),
      },
      end = bankEnd(placeOf([course]), [1, 0]);

    return end === null ? null : end.point[1] > v;
  };

  expect(
    'where its left bank crosses the edge too far past its end, a route beside it keeps to its right',
    [nearCorner(0.5), nearCorner(0.1), nearCorner(0.9)],
    [false, true, false]
  );

  // No river linking the squares that way: as it was, from the middle or where the routes meet.
  expect(
    'where no river links the squares, a route’s half is laid as it was',
    [
      bankEnd(placeOf([river(1)]), [0, 1]),
      JSON.stringify(roadHalf(placeOf([river(1)]), [0, 1], [[0, 1]])) ===
        JSON.stringify(roadHalf(bankless, [0, 1], [[0, 1]])),
      JSON.stringify(
        roadHalf(
          placeOf([river(1, 0.9)]),
          [1, 0],
          [
            [1, 0],
            [0, 1],
          ]
        )
      ) ===
        JSON.stringify(
          roadHalf(bankless, [1, 0], [
            [1, 0],
            [0, 1],
          ])
        ),
    ],
    [null, true, true]
  );

  // A road east along the river and north across it: its routes meet on the bank the way east keeps to, and its half
  //  east keeps to that bank, off the water, to the edge.
  const place = placeOf([river(1)]),
    ways: [number, number][] = [
      [1, 0],
      [0, 1],
    ],
    junction = bankJunction(place, ways),
    half = roadHalf(place, [1, 0], ways, junction ?? [0, 0]);

  expect(
    'routes through a square a river runs through the middle of meet on the bank one along it keeps to, and it keeps to it',
    [
      junction === null ? null : round(junction),
      round(half.points.at(-1)!),
      round(half.ways.at(-1)!),
      half.points.every(([, v]) => Math.abs(v - (0.5 - BANK_ROOM)) < 1e-9),
    ],
    [[0, -BANK_ROOM], [1, 0.5 - BANK_ROOM], [1, 0], true]
  );

  // A pool at the middle: its road crosses to it on a bridge, as it did.
  expect(
    'routes meet at the middle where the river pools there',
    bankJunction(
      placeOf([{ points: [[0.5, 0.5]], widths: [0.12], levels: [0.1] }]),
      [[1, 0]]
    ),
    null
  );
}

// On the land: a river from west to east along a row into the sea, with a road along it, across the world's seam, and
//  one across it.
const landOf = (
  topologyId: TopologyId,
  width: number,
  height: number,
  tileOf: (x: number, y: number) => { terrain: string; improvements: string[] }
) => {
  const land = new Land(
      new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: Array.from({ length: width * height }, (_, at) => {
          const x = at % width,
            y = Math.floor(at / width),
            { terrain, improvements } = tileOf(x, y),
            water = terrain === 'Ocean';

          return {
            x,
            y,
            isWater: water,
            isLand: !water,
            goodyHut: null,
            city: null,
            units: [],
            improvements: improvements.map((_) => ({ _ })),
            terrain: { _: terrain, __: [terrain], features: [] },
          };
        }) as never,
      })
    ),
    laid = new Map<string, OverlayMesh | null>(),
    stage = {
      setChunk: (i: number, j: number, mesh: ChunkMesh) => void [i, j, mesh],
      setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
        void laid.set(`${i},${j}`, mesh),
    } as unknown as Stage;

  land.queueAll(0, 0);
  land.build(stage, null);

  return { land, laid };
};

// How many points of the overlays are a bridge's walls.
const bridged = (laid: Map<string, OverlayMesh | null>): number => {
  const colours = Object.values(BRIDGE_COLOURS).map((css) => new Color(css));

  return [...laid.values()].reduce((count, mesh) => {
    if (mesh === null) {
      return count;
    }

    const c = mesh.colours;

    return (
      count +
      Array.from({ length: c.length / 3 }, (_, at) => at).filter((at) =>
        colours.some(
          ({ r, g, b }) =>
            Math.abs(c[at * 3]! - r) < 1e-4 &&
            Math.abs(c[at * 3 + 1]! - g) < 1e-4 &&
            Math.abs(c[at * 3 + 2]! - b) < 1e-4
        )
      ).length
    );
  }, 0);
};

(['square', 'hex-odd-r'] as TopologyId[]).forEach((topologyId) => {
  // The row wraps round the world's seam, from x 20 east to x 5, where it meets the sea.
  const width = 24,
    inRow = (x: number) => x >= 20 || x <= 5,
    terrainOf = (x: number, y: number) =>
      y === 8 && x === 6
        ? 'Ocean'
        : y === 8 && inRow(x)
        ? 'River'
        : 'Grassland',
    along = landOf(topologyId, width, 16, (x, y) => ({
      terrain: terrainOf(x, y),
      improvements: y === 8 && inRow(x) && x !== 5 ? ['Road'] : [],
    })),
    across = landOf(topologyId, width, 16, (x, y) => ({
      terrain: terrainOf(x, y),
      improvements:
        (y === 8 && inRow(x) && x !== 5) || (x === 1 && y >= 6 && y <= 10)
          ? ['Road']
          : [],
    }));

  expect(
    `${topologyId}: a road along a river keeps to one bank, across the world's seam too, meeting off each square's middle, and needs no bridge; a road across it crosses on one`,
    [
      bridged(along.laid),
      [21, 22, 23, 0, 1, 2, 3].map(
        (x) => along.land.junctionAt(x, 8) !== null
      ),
      bridged(across.laid) > 0,
    ],
    [0, [true, true, true, true, true, true, true], true]
  );
});

if (failures.length > 0) {
  console.log(
    `FAIL banks: ${failures.length} of ${checks} checks failed\n  ${failures.join(
      '\n  '
    )}`
  );
  process.exitCode = 1;
} else {
  console.log(`PASS banks (${checks} checks)`);
}
