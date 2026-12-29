// Hills' land as it's drawn (docs/3d-renderer.md §4.1, #1517), on every grid, on a world of lone Hills squares and blocks
//  of them, with Civ2 rivers (a feature on the land) running down from hills and across lone Hills squares:
//  - a unit's stand rests on the land at a Hills square's middle, not up on its knolls or ridges (`HILL_SHELF`);
//  - a Hills square with a river through it stays high round the river;
//  - a river coming down off hills into the land round them runs fast enough there for rapids (#1391).
//  And a desert's, on a block of it reaching the sea among grassland: a unit's stand rests on the land at its middle,
//  not up on its dunes (`DUNES.level`, #1366).

import Land from '@civ-clone/ui-map-3d/Land';
import World from '@civ-clone/ui-client/lib/World';
import standHeight from '@civ-clone/ui-map-3d/markers/standHeight';
import createRelief from '@civ-clone/ui-map-3d/terrain/relief';
import { foamAt } from '@civ-clone/ui-map-3d/terrain/ribbons';
import { STEPS, pointAlong } from '@civ-clone/ui-map-3d/terrain/rivers';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';

type Id = 'square' | 'staggered-iso' | 'hex-odd-r';
type Square = { terrain: string; river: boolean };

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

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);

  return sorted[Math.floor((sorted.length - 1) / 2)] ?? NaN;
};

// A World and its Land from `squares` (by y then x), Civ2's River a feature on any land.
const build = (
  topologyId: Id,
  width: number,
  height: number,
  squares: Square[][]
) => {
  const world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'world',
      width,
      height,
      topologyId,
      tiles: squares.flatMap((row, y) =>
        row.map(({ terrain, river }, x) => ({
          x,
          y,
          isWater: terrain === 'Ocean',
          terrain: {
            _: terrain,
            __: [terrain],
            id: `${terrain}-${x}-${y}`,
            features: river
              ? [{ _: 'River', __: [], id: `River-${x}-${y}` }]
              : [],
          },
        }))
      ) as never,
    }),
    land = new Land(world),
    topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    list = (directions: readonly unknown[], x: number, y: number) =>
      directions
        .map((d) => topology.neighbour(x, y, d as never))
        .filter((s): s is [number, number] => s !== null),
    // The same relief Land makes (its source, as Land's constructor gives it), for its courses.
    relief = createRelief({
      layout,
      source: {
        width,
        height,
        wrapsY: topology.wrapsY(),
        terrainAt: (x, y) => squares[y]![x]!.terrain,
        waterAt: (x, y) => squares[y]![x]!.terrain === 'Ocean',
        neighbours: (x, y) => list(topology.directions(), x, y),
        riverAt: (x, y) =>
          squares[y]![x]!.terrain === 'River' || squares[y]![x]!.river,
        edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
        builtAt: () => false,
      },
    }),
    ground = land.surface();

  return { land, topology, layout, relief, ground, list };
};

const inside = (poly: readonly (readonly number[])[], u: number, v: number) => {
  let odd = false;

  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i]!,
      [uj, vj] = poly[j]!;

    if (
      vi! > v !== vj! > v &&
      u < ((uj! - ui!) * (v - vi!)) / (vj! - vi!) + ui!
    ) {
      odd = !odd;
    }
  }

  return odd;
};

// The synthetic world: grassland, sea in the east; north, lone Hills and 3x3 blocks; south, a band of mountains then
//  hills then grassland west to east, with Civ2 rivers east to the sea along rows, one starting in the hills, and lone
//  Hills on two of them.
const synthetic = (topologyId: Id, shift: number) => {
  const width = 32,
    height = 28,
    topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    squares: Square[][] = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x): Square => {
        const [u] = layout.centre(x, y);

        let terrain = u >= 29 ? 'Ocean' : 'Grassland';
        const bx = x - shift;

        if (y < 14 && terrain !== 'Ocean') {
          if (
            bx >= 0 &&
            bx < 16 &&
            bx % 4 === 2 &&
            (y === 2 || y === 6 || y === 10)
          ) {
            terrain = 'Hills';
          }

          if (bx >= 17 && bx <= 27 && bx % 4 !== 0 && y % 4 !== 0) {
            terrain = 'Hills';
          }
        }

        if (y >= 14 && terrain !== 'Ocean') {
          terrain = u < 3 ? 'Mountains' : u < 8 ? 'Hills' : 'Grassland';
        }

        return { terrain, river: false };
      })
    );

  [15, 18, 21, 24, 26].forEach((row) => {
    const fromHills = row === 21 || row === 26;
    let at: [number, number] | null = [fromHills ? 4 : 1, row];

    if (fromHills) {
      // In the hills, not from the mountains.
      while (layout.centre(at[0], row)[0] < 3.5) {
        at = [at[0] + 1, row];
      }
    }

    while (at !== null) {
      squares[at[1]]![at[0]]!.river = true;

      const here = layout.centre(at[0], at[1])[0],
        next = topology
          .edgeDirections()
          .map((d) => topology.neighbour(at![0], at![1], d))
          .filter(
            (s): s is [number, number] =>
              s !== null &&
              layout.centre(s[0], s[1])[0] > here + 0.1 &&
              squares[s[1]]![s[0]]!.terrain !== 'Ocean'
          )
          .sort(
            ([ax, ay], [bx, by]) =>
              Math.abs(ay - row) - Math.abs(by - row) ||
              layout.centre(bx, by)[0] - layout.centre(ax, ay)[0]
          )[0];

      at = next ?? null;
    }
  });

  // Lone Hills on the rivers of rows 18, 24 and 26, in the grassland.
  for (let y = 14; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u] = layout.centre(x, y);

      if (
        [18, 24, 26].includes(y) &&
        squares[y]![x]!.river &&
        u > 11 + shift &&
        u < 12.2 + shift
      ) {
        squares[y]![x]!.terrain = 'Hills';
      }
    }
  }

  return { width, height, squares };
};

(['square', 'staggered-iso', 'hex-odd-r'] as Id[]).forEach((topologyId) => {
  const { width, height, squares } = synthetic(topologyId, 0),
    { land, topology, layout, relief, ground, list } = build(
      topologyId,
      width,
      height,
      squares
    ),
    terrainOf = (x: number, y: number) => squares[y]![x]!.terrain,
    riverOn = (x: number, y: number) => squares[y]![x]!.river,
    // How far each dry Hills square's stand stands over the land at its middle, away from rivers and mountains; and
    //  the highest of the land as drawn over each lone Hills square a river runs through.
    gaps: number[] = [],
    riverTops: number[] = [];

  for (let y = 2; y < height - 2; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (terrainOf(x, y) !== 'Hills') {
        continue;
      }

      const around = list(topology.directions(), x, y),
        [u, v] = layout.centre(x, y);

      if (
        !riverOn(x, y) &&
        around.every(
          ([nx, ny]) => !riverOn(nx, ny) && terrainOf(nx, ny) !== 'Mountains'
        )
      ) {
        gaps.push(standHeight(ground, u, v) - ground.at(u, v));
      }

      if (
        riverOn(x, y) &&
        around.every(([nx, ny]) => terrainOf(nx, ny) !== 'Hills')
      ) {
        const outline = layout.outline(x, y),
          us = outline.map(([pu]) => pu),
          vs = outline.map(([, pv]) => pv);
        let top = -Infinity;

        for (
          let pu = Math.min(...us);
          pu <= Math.max(...us);
          pu += ground.spacingU / 4
        ) {
          for (
            let pv = Math.min(...vs);
            pv <= Math.max(...vs);
            pv += ground.spacingV / 4
          ) {
            if (inside(outline, pu, pv)) {
              top = Math.max(top, ground.at(pu, pv));
            }
          }
        }

        riverTops.push(top);
      }
    }
  }

  // Each river's piece from a Hills square into lower land, sampled every quarter step along it: how many fast enough
  //  for rapids.
  const at = new Map<string, [number, number]>();
  let samples = 0,
    white = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = layout.centre(x, y);

      at.set(`${u.toFixed(3)},${v.toFixed(3)}`, [x, y]);
    }
  }

  relief.courses().forEach(({ course, u, v }) => {
    const maker = at.get(`${u.toFixed(3)},${v.toFixed(3)}`)!,
      eu = u + course.points[STEPS * 2]!,
      ev = v + course.points[STEPS * 2 + 1]!,
      end = list(topology.directions(), maker[0], maker[1]).find(([nx, ny]) => {
        const [cu, cv] = layout.centre(nx, ny);

        return Math.hypot(eu - cu, ev - cv) < 0.01;
      }),
      ends = [maker, end].map((square) =>
        square === undefined ? 'Ocean' : terrainOf(square[0], square[1])
      );

    if (!ends.includes('Hills') || !ends.includes('Grassland')) {
      return;
    }

    for (let along = 0.125; along < STEPS; along += 0.25) {
      const [pu, pv] = pointAlong(course, along);

      samples++;
      white += foamAt(ground, u + pu, v + pv) > 0 ? 1 : 0;
    }
  });

  // The land read with few points kept (`Land#surface`'s `most`, #1662): the same heights as with all of them kept,
  //  read over far more points than it keeps, there and back; and its points are forgotten as it goes, many times
  //  over, as none are with all kept. Seen by how often a map's emptied while each reads, as the points kept are its
  //  own.
  const few = land.surface(8),
    all = land.surface(),
    spots = Array.from({ length: 400 }, (_, at): [number, number] => [
      0.3 + (at % 20) * 0.37,
      0.2 + Math.floor(at / 20) * 0.29,
    ]),
    thereAndBack = [...spots, ...[...spots].reverse()],
    emptied = (reader: typeof few): [number, number] => {
      const clear = Map.prototype.clear;
      let times = 0;

      Map.prototype.clear = function (this: Map<unknown, unknown>): void {
        times++;
        clear.call(this);
      };

      try {
        return [
          thereAndBack.filter(([u, v]) => reader.at(u, v) !== ground.at(u, v))
            .length,
          times,
        ];
      } finally {
        Map.prototype.clear = clear;
      }
    },
    [fewWrong, fewEmptied] = emptied(few),
    [allWrong, allEmptied] = emptied(all);

  expect(
    `${topologyId}: the land read with only a few of its points kept is as high everywhere as with all kept, read twice over, and forgets its points as it goes, as one that keeps them all never does`,
    [fewWrong, allWrong, fewEmptied - allEmptied > 50],
    [0, 0, true]
  );

  expect(
    `${topologyId}: a unit's stand on hills rests on the land at the square's middle, not up on its knolls or ridges; a lone square of hills a river runs through stays high round it; and a river coming down off hills has rapids over much of the way`,
    [
      gaps.length >= 20,
      median(gaps) < 0.025,
      // On main, as one ridged hill, a stand stood up to 0.07 to 0.09 over it; with the knolls up to it, about 0.17.
      Math.max(...gaps) < 0.07,
      riverTops.length >= 1,
      // 0.123 at the least, on the hex grid, until rivers widened round bends (#1906) and cut a little more of the hill
      //  away: 0.118.
      Math.min(...riverTops) > 0.115,
      samples >= 100,
      // Over 0.3, but on the staggered grid since rivers joined as trees (#1903): there, these rivers wander into each
      //  other, so they're one network, and the pieces that joined them off the hills, which had the most rapids,
      //  aren't made (0.317 to 0.290 of the way); on the others, it's as it was. And since rivers sweep round their
      //  bends (#2275), crossing the hills' slopes in other places there: 0.256.
      white / samples > (topologyId === 'staggered-iso' ? 0.24 : 0.3),
    ],
    [true, true, true, true, true, true, true]
  );
});

(['square', 'staggered-iso', 'hex-odd-r'] as Id[]).forEach((topologyId) => {
  const width = 24,
    height = 20,
    terrainOf = (x: number, y: number) =>
      x >= 20 ? 'Ocean' : y >= 5 && y < 15 && x >= 4 ? 'Desert' : 'Grassland',
    { ground, layout } = build(
      topologyId,
      width,
      height,
      Array.from({ length: height }, (_, y) =>
        Array.from({ length: width }, (_, x) => ({
          terrain: terrainOf(x, y),
          river: false,
        }))
      )
    ),
    gaps: number[] = [];

  for (let y = 5; y < 15; y++) {
    for (let x = 4; x < 20; x++) {
      const [u, v] = layout.centre(x, y);

      gaps.push(standHeight(ground, u, v) - ground.at(u, v));
    }
  }

  expect(
    `${topologyId}: a unit's stand on a desert rests on the land at the square's middle, not up on its dunes, at the sea too`,
    // About 0.005 at most; up to 0.023 with the dunes levelled by each desert square's own middle, from 0.24.
    [gaps.length, Math.max(...gaps) < 0.008],
    [160, true]
  );
});

// The land's height as the water reads it (`Land#waterHeightAt`, #1583), on a world of swamp with squares never seen
//  among it: under water in its pools, but never where any of the four points it's read from is on a square never
//  seen, as the water isn't drawn there.
(['square', 'staggered-iso', 'hex-odd-r'] as const).forEach((topologyId) => {
  const width = 10,
    height = 8,
    dark = (x: number, y: number) => (x * 3 + y * 5) % 7 === 0,
    { land, layout } = build(
      topologyId,
      width,
      height,
      Array.from({ length: height }, (_, y) =>
        Array.from(
          { length: width },
          (_, x): Square => ({
            terrain: dark(x, y) ? 'Unknown' : 'Swamp',
            river: false,
          })
        )
      )
    ),
    { spacingU, spacingV } = land.ground(),
    // Well inside a square never seen, not on its edge, where a point is one square's or the other's.
    unseenAt = (pa: number, pb: number): boolean =>
      [
        [-0.01, -0.01],
        [0.01, -0.01],
        [-0.01, 0.01],
        [0.01, 0.01],
      ].every(([du, dv]) => {
        const [x, y] = layout.tileAt(pa * spacingU + du!, pb * spacingV + dv!);

        return y >= 0 && y < height && dark(((x % width) + width) % width, y);
      });
  let wet = 0,
    besideDark = 0,
    wetBesideDark = 0;

  for (let v = 0.03; v < land.extentV() - spacingV; v += 0.043) {
    for (let u = 0.03; u < layout.period().u!; u += 0.043) {
      const a = Math.floor(u / spacingU),
        b = Math.floor(v / spacingV),
        beside =
          unseenAt(a, b) ||
          unseenAt(a + 1, b) ||
          unseenAt(a, b + 1) ||
          unseenAt(a + 1, b + 1),
        under = land.waterHeightAt(u, v) < 0;

      wet += under ? 1 : 0;
      besideDark += beside ? 1 : 0;
      wetBesideDark += beside && under ? 1 : 0;
    }
  }

  expect(
    `${topologyId}: the land as the water reads it is under water in a swamp's pools, but nowhere it's read from a point never seen`,
    [wet > 100, besideDark > 100, wetBesideDark],
    [true, true, 0]
  );
});

if (failures.length > 0) {
  process.stderr.write(
    `FAIL hillStands: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS hillStands (${checks} checks)\n`);
