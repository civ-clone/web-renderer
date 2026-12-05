// Goody huts on the 3D map, drawn as ruins (#1513, docs/3d-renderer.md §5.2):
//  - a ruin is laid where a square has a hut, about a third of the square across, and all of it inside the room it
//    claims, so roads, rivers and what grows there keep clear of it;
//  - the room it claims is clear of the square's roads, with roads every way too, a smaller ruin where there's less;
//  - no two squares' ruins are alike;
//  - moss, ivy and a tree grow over it where things grow, none in a desert.

import overlayFor, {
  OverlayNeighbour,
} from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  LINE_CLEAR,
  OverlayPlace,
  RUIN_COLOURS,
  RUIN_GROWTH,
  RUIN_ROOMS,
  layOverlay,
  soup,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { Color } from 'three';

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

type Point = readonly [number, number];

const ways: [number, number][] = [
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
  ],
  named = (...names: string[]) => names.map((_) => ({ _ })),
  centre: Point = [5.5, 5.5],
  // How far a point is from the line from `a` to `b`.
  toLine = ([u, v]: Point, [au, av]: Point, [bu, bv]: Point): number => {
    const du = bu - au,
      dv = bv - av,
      t = Math.max(
        0,
        Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv || 1))
      );

    return Math.hypot(u - au - t * du, v - av - t * dv);
  },
  colourOf = (css: string): [number, number, number] => {
    const { r, g, b } = new Color(css);

    return [r, g, b];
  };

// The kinds of plant that are trees.
const TREES: readonly string[] = [
  'conifer',
  'broadleaf',
  'palm',
  'deadTree',
  'fir',
  'oak',
  'birch',
  'tropical',
  'banana',
];

/**
 * A square of `terrain` with a hut, at seed `seed`, with roads out to the neighbours at `roads` (none by default), its
 *  ground rising `slope` a unit east and half that south: the ruin's claim, the points laid in each of its colours,
 *  the lines and plants laid there, and how far over the ground the highest point of any of its stone's faces that
 *  face down is (none where it hangs over nothing).
 */
const ruinOn = (
  terrain: string,
  seed: number,
  roads: number[][] = [],
  slope = 0,
  ground?: (u: number, v: number) => number
) => {
  const heightAt =
      ground ??
      ((u: number, v: number) =>
        0.6 + slope * (u - centre[0]) + slope * 0.5 * (v - centre[1])),
    laid = soup(),
    place: OverlayPlace = {
      centre,
      toward: ([dx, dy]) => [centre[0] + dx, centre[1] + dy],
      radius: 0.5,
      inner: 0.5,
      heightAt,
      seed,
      latitude: 0.5,
      outline: [
        [5, 5],
        [6, 5],
        [6, 6],
        [5, 6],
      ],
      owns: (u, v) => Math.floor(u) === 5 && Math.floor(v) === 5,
      around: ways,
      period: { u: 32, v: null },
    },
    { taken, lines, grown } = layOverlay(
      overlayFor(
        {
          improvements: roads.length > 0 ? named('Road') : [],
          terrain: { _: terrain, features: [] },
          goodyHut: { _: 'GoodyHut' },
          city: null,
        } as never,
        roads.map(
          (offset): OverlayNeighbour => ({
            offset: offset as [number, number],
            tile: { improvements: named('Road'), city: null } as never,
          })
        )
      )!,
      place,
      laid
    ),
    // The ruin's claim: the first taken with one of its rooms.
    claim = taken.find(([, , room]) =>
      (RUIN_ROOMS as readonly number[]).includes(room)
    ),
    // The points laid in `css`.
    pointsIn = (css: string): Point[] => {
      const [r, g, b] = colourOf(css),
        found: Point[] = [];

      for (let at = 0; at < laid.positions.length; at += 3) {
        if (
          Math.abs(laid.colours[at]! - r) < 1e-4 &&
          Math.abs(laid.colours[at + 1]! - g) < 1e-4 &&
          Math.abs(laid.colours[at + 2]! - b) < 1e-4
        ) {
          found.push([laid.positions[at]!, laid.positions[at + 2]!]);
        }
      }

      return found;
    },
    // How far over the ground the highest of the stone's downward faces' points is, of those standing on the ground:
    //  not on other stone, as a capital on its column is, or a tower's broken top on its stub, a few hundredths up.
    hanging = (() => {
      const stones = [RUIN_COLOURS.stone, RUIN_COLOURS.worn].map(colourOf);
      let most = -Infinity;

      for (let at = 0; at < laid.positions.length; at += 3) {
        const [r, g, b] = [
          laid.colours[at]!,
          laid.colours[at + 1]!,
          laid.colours[at + 2]!,
        ];

        if (
          laid.normals[at + 1]! < -0.9 &&
          stones.some(
            ([sr, sg, sb]) =>
              Math.abs(r - sr) < 1e-4 &&
              Math.abs(g - sg) < 1e-4 &&
              Math.abs(b - sb) < 1e-4
          )
        ) {
          const [u, y, v] = [
            laid.positions[at]!,
            laid.positions[at + 1]!,
            laid.positions[at + 2]!,
          ];

          if (y - heightAt(u, v) < 0.03) {
            most = Math.max(most, y - heightAt(u, v));
          }
        }
      }

      return most;
    })();

  return {
    hanging,
    claim,
    stone: pointsIn(RUIN_COLOURS.stone),
    worn: pointsIn(RUIN_COLOURS.worn),
    moss: pointsIn(RUIN_COLOURS.moss),
    ivy: pointsIn(RUIN_COLOURS.ivy),
    lines,
    grown,
  };
};

const everyRoad = ways,
  someRoads = [
    [1, 0],
    [-1, 0],
    [0, 1],
  ];

(
  [
    ['Grassland', []],
    ['Grassland', someRoads],
    ['Plains', someRoads],
    ['Desert', []],
    ['Desert', everyRoad],
    ['Hills', everyRoad],
    ['Forest', someRoads],
    ['Tundra', []],
    ['Tundra', someRoads],
  ] as [string, number[][]][]
).forEach(([terrain, roads]) => {
  [1, 2, 3, 4, 5, 6].forEach((seed) => {
    const { claim, stone, worn, moss, ivy, lines, grown } = ruinOn(
        terrain,
        seed,
        roads
      ),
      [cu, cv, room] = claim ?? [0, 0, 0],
      ruin = [...stone, ...worn, ...moss, ...ivy],
      out = ruin.map(([u, v]) => Math.hypot(u - cu, v - cv)),
      furthest = Math.max(...out),
      label = `${terrain}, seed ${seed}, ${roads.length} roads`;

    expect(
      `${label}: a ruin is laid, all of it inside the room it claims and filling most of it, a third of the square across at the most room`,
      [
        claim !== undefined,
        stone.length > 0 && worn.length > 0,
        furthest <= room + 1e-6,
        // A third of the square across at its most room (0.2, so 0.34).
        furthest > room * 0.85,
      ],
      [true, true, true, true]
    );

    if (roads.length > 0) {
      expect(
        `${label}: the room it claims is clear of the square's roads, by as far as what stands on it keeps from them`,
        [
          lines.length > 0,
          lines.every(([a, b]) => toLine([cu, cv], a, b) >= room + LINE_CLEAR),
        ],
        [true, true]
      );
    }

    // Its own plants: a tree where its terrain grows one, and four low ones.
    const inside = grown.filter(([u, v]) => Math.hypot(u - cu, v - cv) < room),
      tree = RUIN_GROWTH[terrain]?.tree ?? null;

    expect(
      `${label}: what grows inside its room is its own, a tree where one would grow and four low plants, and what else grows there keeps clear`,
      [
        inside.filter(([, , kind]) => TREES.includes(kind)).length,
        inside.filter(([, , kind]) => !TREES.includes(kind)).length,
      ],
      [tree === null ? 0 : 1, 4]
    );

    expect(
      `${label}: moss and ivy over it where things grow, none in a desert`,
      [moss.length > 0, ivy.length > 0],
      RUIN_GROWTH[terrain]?.green ? [true, true] : [false, false]
    );
  });
});

{
  const [first, second] = [1, 2].map((seed) => {
    const { claim, stone } = ruinOn('Grassland', seed),
      [cu, cv] = claim!;

    // Relative to its middle, so it's how it's laid out, not where.
    return stone.map(([u, v]) => [
      Math.round((u - cu) * 1e4),
      Math.round((v - cv) * 1e4),
    ]);
  });

  // How many points of stone each of six squares' ruins has: as many pieces broken off, gone or fallen.
  const counts = [1, 2, 3, 4, 5, 6].map(
    (seed) => ruinOn('Grassland', seed).stone.length
  );

  // Which way each of six squares' ruins faces: from its middle to the furthest of its stone, to 10°.
  const facing = [1, 2, 3, 4, 5, 6].map((seed) => {
    const { claim, stone } = ruinOn('Grassland', seed),
      [cu, cv] = claim!,
      [fu, fv] = stone.reduce((far, at) =>
        Math.hypot(at[0] - cu, at[1] - cv) >
        Math.hypot(far[0] - cu, far[1] - cv)
          ? at
          : far
      );

    return Math.round((Math.atan2(fv - cv, fu - cu) * 180) / Math.PI / 10);
  });

  expect(
    'two squares’ ruins are not alike, and six are broken in at least three ways and face at least four',
    [
      JSON.stringify(first) === JSON.stringify(second),
      new Set(counts).size >= 3,
      new Set(facing).size >= 4,
    ],
    [false, true, true]
  );
}

// On a slope, as steep as a hill's at its steepest and a mountain's often are: none of its stone hangs over the ground.
[0.4, 0.75, 1.1].forEach((slope) =>
  [1, 2, 3, 4].forEach((seed) => {
    const { hanging, stone } = ruinOn('Hills', seed, [], slope);

    expect(
      `on a slope of ${slope}, seed ${seed}: none of a ruin's stone hangs over the ground`,
      [stone.length > 0, hanging <= 1e-6],
      [true, true]
    );
  })
);

// Out of the water (#1536): at seed 4, a ruin on dry land is to the west of the square's middle. With the land west of
//  a line a little east of the middle under the sea's level, it's laid to the east instead, all of its room on dry
//  land, its edge as well as its middle (the first spot east would reach the water); with the whole square under it,
//  it's laid where it would be on dry land, rather than not at all.
{
  const dry = ruinOn('Grassland', 4).claim,
    halfWet = ruinOn('Grassland', 4, [], 0, (u) =>
      u < 5.65 ? -0.05 : 0.6
    ).claim,
    wet = ruinOn('Grassland', 4, [], 0, () => -0.05).claim;

  expect(
    'a ruin is laid out of the water where it can be, all of its room on dry land, and where it can’t, as on dry land',
    [
      dry !== undefined && dry[0] < 5.5,
      halfWet !== undefined && halfWet[0] - halfWet[2] >= 5.65,
      JSON.stringify(wet) === JSON.stringify(dry),
    ],
    [true, true, true]
  );
}

if (failures.length > 0) {
  console.error(
    `FAIL ruins: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}`
  );
  process.exit(1);
}

console.log(`PASS ruins (${checks} checks)`);
