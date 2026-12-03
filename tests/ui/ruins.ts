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

/**
 * A square of `terrain` with a hut, at seed `seed`, with roads out to the neighbours at `roads` (none by default): the
 *  ruin's claim, the points laid in each of its colours, and the lines and plants laid there.
 */
const ruinOn = (terrain: string, seed: number, roads: number[][] = []) => {
  const laid = soup(),
    place: OverlayPlace = {
      centre,
      toward: ([dx, dy]) => [centre[0] + dx, centre[1] + dy],
      radius: 0.5,
      inner: 0.5,
      heightAt: () => 0.1,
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
    };

  return {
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
    ['Plains', someRoads],
    ['Desert', []],
    ['Hills', everyRoad],
    ['Forest', someRoads],
    ['Tundra', []],
  ] as [string, number[][]][]
).forEach(([terrain, roads]) => {
  [1, 2, 3, 4, 5, 6].forEach((seed) => {
    const { claim, stone, worn, moss, ivy, lines } = ruinOn(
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
        furthest > room * 0.85,
        room === RUIN_ROOMS[0] ? furthest * 2 > 1 / 3 : true,
      ],
      [true, true, true, true, true]
    );

    expect(
      `${label}: the room it claims is clear of the square's roads`,
      lines.every(([a, b]) => toLine([cu, cv], a, b) >= room),
      true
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
    'two squares’ ruins are not alike, broken by their seeds, and six face at least four ways',
    [
      JSON.stringify(first) === JSON.stringify(second),
      new Set(facing).size >= 4,
    ],
    [false, true]
  );
}

{
  const kinds = (terrain: string) =>
    ruinOn(terrain, 1).grown.map(([, , kind]) => kind);

  expect(
    'a tree grows through a ruin on grassland, and a jungle’s, but none in a desert or on tundra',
    [
      kinds('Grassland').includes('oak'),
      kinds('Jungle').includes('tropical'),
      kinds('Desert').some((kind) => kind === 'oak' || kind === 'tropical'),
      kinds('Tundra').some((kind) => kind === 'oak' || kind === 'tropical'),
    ],
    [true, true, false, false]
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
