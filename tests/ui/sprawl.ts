// A city's sprawl on its own square on the 3D map (docs/3d-renderer.md §7.2, plan 4.1, `overlay/sprawl.ts`):
//  - its lots one seeded sequence, a size taking them from the front: grown, it keeps its buildings; shrunk, it loses
//    the outermost; more lots as it grows, up to as many as fit, and plenty fit with a street out every way;
//  - each building's footprint, its roof's eaves turned as it faces, on its own square, inside the walls as they're
//    drawn, clear of every other, the streets, the plaza, and the stand of a unit in front and the ring at its feet as
//    they're drawn, on every grid;
//  - the houses beside a street facing it, square to it, lining it;
//  - streets out to exactly the ways it's given, from the plaza to the edge, where a road's half comes in;
//  - the same every time for the same city, and a road built clearing a street rather than laying it out afresh;
//  - from size 4, its houses on its neighbours' squares, more as it grows, kept as it grows; each, as it's drawn, on its
//    own square, outside the walls, clear of a unit's feet in front of the city and on that square, of the roads,
//    railroads and fields drawn there and of every other house, the cities beside it included, on every grid; none on
//    the sea, mountains or a mine; and those beside a road lining it;
//  - in civil disorder (`disorder.ts`), fires on roofs behind its middle, as many columns as its size has, or one on
//    the ground behind its plaza with none there, every flame and puff keeping its units' room, its smoke rising,
//    growing and leaning away from them and clear of every roof under it; the same for the same city, and a house
//    left standing as a road's built keeping its fire, and its smoke the same, almost always;
//  - celebrating (`celebration.ts`), flags on its roofs, each pole rising from a roof's peak, its pennant from the top
//    along the city's one wind, clear of every other roof and of its units' room, as many as its size has or as there
//    are roofs for; the same for the same city;
//  - both of those in every era (`eras.ts`), its roofs as that era builds them, over fewer seeds.

import { Color, Euler, Mesh, Vector3 } from 'three';
import {
  LOOKS,
  STYLES,
  buildingOf,
  lookOf,
} from '@civ-clone/ui-map-3d/overlay/eras';
import type { Era } from '@civ-clone/ui-protocol/types';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import Land from '@civ-clone/ui-map-3d/Land';
import World from '@civ-clone/ui-map/components/World';
import sprawl, {
  CityLayout,
  FRONTAGE,
  GAP,
  LANE,
  Lot,
  PLAZA,
  ROADSIDE,
  SPRAWL_REACH,
  Site,
  SprawlPlace,
  STREET,
  UNIT_ROOM,
  WALKWAY,
  apart,
  citySeed,
  footprintOf,
  siteFootprint,
  stripOf,
  lotsFor,
  planFor,
  FAR_SUBURBS_FROM,
  farSuburbReach,
  farSuburbStepsFor,
  suburb,
  suburbReach,
  suburbStepsFor,
  tierFor,
  segmentsOf,
} from '@civ-clone/ui-map-3d/overlay/sprawl';
import {
  FOOTINGS,
  LANDMARKS,
  Landmark,
  landmarksOf,
  pluginLandmarksOf,
} from '@civ-clone/ui-map-3d/overlay/landmarks';
import { lookUpPluginLandmarks } from '@civ-clone/ui-models-builtin/landmarks';
import {
  CHIMNEY_BACK,
  CHIMNEY_OUT,
  FORTRESS_COLOURS,
  OverlayMesh,
  ROOFS,
  facadeOn,
  hutRoof,
  layOverlay,
  roadHalf,
  soup,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import overlayFor, {
  OverlayNeighbour,
} from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  IN_FRONT_OF_CITY,
  MarkerKit,
  drawMarker,
} from '@civ-clone/ui-map-3d/markers/drawMarker';
import disorderPieces, {
  DISORDER,
  DISORDER_ROOM,
  DisorderPiece,
  FLAMES,
  Roof,
  TONGUES,
  disorderColumns,
  nearestTo,
} from '@civ-clone/ui-map-3d/overlay/disorder';
import celebrationPieces, {
  CELEBRATION,
  CelebrationPiece,
  flagsFor,
} from '@civ-clone/ui-map-3d/overlay/celebration';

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

// The pointer over the unit awaiting orders is drawn on a canvas: one that draws nothing.
Object.assign(globalThis, {
  document: {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () =>
        new Proxy({}, { get: () => () => ({ width: 0 }) }) as never,
    }),
  },
});

type Point = readonly [number, number];

// Every era a city's buildings are built in (`eras.ts`).
const ERAS = Object.keys(LOOKS) as Era[];

// A roof as the overlay lays it on flat land `ground` high, its building in `era` (none: as with no era): its eaves
//  over its storeys, each its era's height, and its peak over them, as high as its era's roofs rise.
const roofIn = (lot: Lot, era: Era | undefined, ground: number) => {
  const look = lookOf(era),
    { storeys, storey } = buildingOf(lot, look),
    eaves = ground + storeys * storey;

  return {
    at: lot.at,
    width: lot.width,
    eaves,
    peak: eaves + lot.width * look.rise,
  };
};

// A square on a square grid, at (`x`, `y`).
const squareAt = (x: number, y: number): SprawlPlace => ({
    centre: [x + 0.5, y + 0.5] as const,
    toward: ([dx, dy]: readonly [number, number]) =>
      [x + dx + 0.5, y + dy + 0.5] as const,
    owns: (u: number, v: number) => Math.floor(u) === x && Math.floor(v) === y,
  }),
  east = [1, 0] as const,
  north = [0, -1] as const,
  west = [-1, 0] as const,
  south = [0, 1] as const,
  inFrontOf = ([u, v]: Point): Point => [u, v + IN_FRONT_OF_CITY],
  // What a square beside a city at `cityAt` has on it, for its houses: a road `run` or none, and the way in from its
  //  middle to where units stand in the city where no road takes them.
  besideCity = (
    place: SprawlPlace,
    cityAt: Point,
    runs: { key: number; points: readonly Point[] }[] = [],
    lane = true
  ) => ({
    runs,
    lines: [],
    lanes: lane ? [[place.centre, inFrontOf(cityAt)] as [Point, Point]] : [],
    stands: [inFrontOf(cityAt)],
    others: [],
    taken: [],
  }),
  positions = (lots: Lot[]) => lots.map(({ at }) => at.join(',')),
  // A walled city's walls and towers as they're laid, on flat land, with streets out every way and with none: their
  //  stone and slate's triangles, each its three points across the ground, from its middle.
  wallsLaid = [true, false].flatMap((streets) => {
    const centre: Point = [5.5, 5.5],
      ways: [number, number][] = [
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
      laid = soup(),
      wanted = [FORTRESS_COLOURS.stone, FORTRESS_COLOURS.slate].map(
        (css) => new Color(css)
      ),
      found: Point[][] = [];

    layOverlay(
      overlayFor(
        {
          improvements: named('Road'),
          terrain: { _: 'Plains', features: [] },
          goodyHut: null,
          city: { id: 'City-W', name: 'W', growth: { size: 8 }, walled: true },
        } as never,
        streets
          ? ways.map(
              (offset): OverlayNeighbour => ({
                offset,
                tile: { improvements: named('Road'), city: null } as never,
              })
            )
          : []
      )!,
      {
        centre,
        toward: ([dx, dy]) => [centre[0] + dx, centre[1] + dy],
        radius: 0.5,
        inner: 0.5,
        heightAt: () => 0.1,
        seed: 1,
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
      laid
    );

    for (let at = 0; at < laid.positions.length; at += 9) {
      if (
        wanted.some(
          ({ r, g, b }) =>
            Math.abs(laid.colours[at]! - r) < 1e-4 &&
            Math.abs(laid.colours[at + 1]! - g) < 1e-4 &&
            Math.abs(laid.colours[at + 2]! - b) < 1e-4
        )
      ) {
        found.push(
          [at, at + 3, at + 6].map(
            (point): Point => [
              laid.positions[point]! - centre[0],
              laid.positions[point + 2]! - centre[1],
            ]
          )
        );
      }
    }

    return found;
  }),
  // How far out the inside of the walls is, as they're laid: the nearest any of their faces comes to the middle, across
  //  the ground, along each side of each, not only at their corners.
  wallsInside = Math.min(
    ...wallsLaid.flatMap((face) =>
      face.map((a, index) => {
        const b = face[(index + 1) % 3]!,
          du = b[0] - a[0],
          dv = b[1] - a[1],
          t =
            du === 0 && dv === 0
              ? 0
              : Math.max(
                  0,
                  Math.min(1, -(a[0] * du + a[1] * dv) / (du * du + dv * dv))
                );

        return Math.hypot(a[0] + du * t, a[1] + dv * t);
      })
    )
  ),
  // And how far out their outside is: the furthest any point of them is.
  wallsOutside = Math.max(
    ...wallsLaid.flatMap((face) => face.map(([u, v]) => Math.hypot(u, v)))
  ),
  // How far out from where it stands a unit's stand, and the ring at its feet awaiting orders, and its bank fortified,
  //  reach, as they're drawn: what's at its feet, low on the ground.
  unitsFeet = (() => {
    const group = drawMarker(new MarkerKit(), {
      city: null,
      unit: {
        id: 'Unit-Spearman',
        type: 'Spearman',
        kinds: [],
        colours: ['#aa0000', '#ffffff'],
        count: 1,
        active: true,
        busy: false,
        fortified: true,
        veteran: false,
        health: null,
        status: null,
        facing: 0,
        size: 1,
      },
    });
    let furthest = 0;

    group.updateMatrixWorld(true);
    group.traverse((part) => {
      if (!(part instanceof Mesh)) {
        return;
      }

      const at = part.geometry.getAttribute('position'),
        point = new Vector3();

      for (let index = 0; index < at.count; index++) {
        point.fromBufferAttribute(at, index).applyMatrix4(part.matrixWorld);

        if (point.y < 0.06) {
          furthest = Math.max(furthest, Math.hypot(point.x, point.z));
        }
      }
    });

    return furthest;
  })(),
  // How far a walking unit's figures, above its stand, reach across the way it faces, as they're drawn, for every kind
  //  of unit on foot, horse or wheels: what passes either side of the line it walks.
  unitsAcross = Math.max(
    ...[
      'Warrior',
      'Spearman',
      'Settlers',
      'Horseman',
      'Chariot',
      'Catapult',
      'Caravan',
      'Musketman',
      'Rifleman',
      'Cannon',
      'Tank',
      'Engineer',
    ].map((type) => {
      const group = drawMarker(new MarkerKit(), {
        city: null,
        unit: {
          id: `Unit-${type}`,
          type,
          kinds: [],
          colours: ['#aa0000', '#ffffff'],
          count: 1,
          active: false,
          busy: false,
          fortified: false,
          veteran: false,
          health: null,
          status: null,
          facing: 0,
          size: 1,
        },
      });
      let widest = 0;

      group.updateMatrixWorld(true);
      group.traverse((part) => {
        if (!(part instanceof Mesh)) {
          return;
        }

        const at = part.geometry.getAttribute('position'),
          point = new Vector3();

        for (let index = 0; index < at.count; index++) {
          point.fromBufferAttribute(at, index).applyMatrix4(part.matrixWorld);

          if (point.y > 0.031 && point.y < 0.3) {
            widest = Math.max(widest, Math.abs(point.x));
          }
        }
      });

      return widest;
    })
  ),
  // A building's footprint as it's drawn: a square its width across, turned to face its way, as the overlay turns it.
  footprint = ({ at: [u, v], width, facing }: Lot): Point[] =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([du, dv]) => {
      const corner = new Vector3(
        (du! * width) / 2,
        0,
        (dv! * width) / 2
      ).applyEuler(new Euler(0, facing, 0));

      return [u + corner.x, v + corner.z] as const;
    }),
  // A street as it's drawn: a strip its width across from end to end.
  strip = ([a, b]: readonly [Point, Point], wide = STREET): Point[] => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
      across = [
        (-(b[1] - a[1]) / length) * (wide / 2),
        ((b[0] - a[0]) / length) * (wide / 2),
      ] as const;

    return [
      [a[0] + across[0], a[1] + across[1]],
      [b[0] + across[0], b[1] + across[1]],
      [b[0] - across[0], b[1] - across[1]],
      [a[0] - across[0], a[1] - across[1]],
    ];
  },
  // Whether two convex shapes overlap: no line between them, along any of their sides.
  overlap = (p: Point[], q: Point[]): boolean =>
    ![p, q].some((shape) =>
      shape.some(([au, av], index) => {
        const [bu, bv] = shape[(index + 1) % shape.length]!,
          normal = [av - bv, bu - au] as const,
          onto = (points: Point[]) =>
            points.map(([u, v]) => u * normal[0] + v * normal[1]),
          ps = onto(p),
          qs = onto(q);

        return (
          Math.max(...ps) <= Math.min(...qs) + 1e-12 ||
          Math.max(...qs) <= Math.min(...ps) + 1e-12
        );
      })
    ),
  // How far `point` is from the segment `a`–`b`.
  fromSegment = ([u, v]: Point, [au, av]: Point, [bu, bv]: Point): number => {
    const du = bu - au,
      dv = bv - av,
      t = Math.max(
        0,
        Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv))
      );

    return Math.hypot(u - au - du * t, v - av - dv * t);
  },
  // How far `point` is from the convex shape `corners`, or none inside it.
  fromShape = (point: Point, corners: Point[]): number => {
    const sides = corners.map(
        (corner, index) =>
          [corner, corners[(index + 1) % corners.length]!] as const
      ),
      inside =
        sides.every(
          ([[au, av], [bu, bv]]) =>
            (bu - au) * (point[1] - av) - (bv - av) * (point[0] - au) >= 0
        ) ||
        sides.every(
          ([[au, av], [bu, bv]]) =>
            (bu - au) * (point[1] - av) - (bv - av) * (point[0] - au) <= 0
        );

    return inside
      ? 0
      : Math.min(...sides.map(([a, b]) => fromSegment(point, a, b)));
  },
  // The faults in a city's layout on `place`, with its unit's spot at `spot`: each lot that isn't on its square,
  //  inside the walls, clear of the plaza, the unit's feet, the streets, the lanes and the lots before it, as they're
  //  drawn; and each lane that leaves its square or reaches the walls.
  faultsIn = (
    place: SprawlPlace,
    { plaza, streets, lanes, lots }: CityLayout,
    spot: Point
  ): string[] => {
    const [u, v] = place.centre,
      strips = streets.map((street) => strip(street)),
      laneStrips = lanes
        .flatMap(segmentsOf)
        .map((segment) => strip(segment, LANE)),
      footprints = lots.map(footprint);

    return [
      ...lanes.flatMap((run, index) =>
        run.every(
          ([lu, lv]) =>
            place.owns(lu, lv) &&
            Math.hypot(lu - u, lv - v) + LANE / 2 <= wallsInside
        )
          ? []
          : [`lane ${index}: off its square or through the walls`]
      ),
      ...lots.flatMap((lot, index) => {
        const corners = footprints[index]!,
          faults = [
            !place.owns(...lot.at) && 'off its square',
            corners.some(
              ([cu, cv]) => Math.hypot(cu - u, cv - v) > wallsInside
            ) && 'through the walls',
            fromShape(plaza.at, corners) < plaza.radius && 'on the plaza',
            fromShape(spot, corners) < unitsFeet && 'at the unit’s feet',
            strips.some((street) => overlap(corners, street)) && 'on a street',
            laneStrips.some((lane) => overlap(corners, lane)) && 'on a lane',
            footprints
              .slice(0, index)
              .some((other) => overlap(corners, other)) && 'on another',
          ].filter(Boolean);

        return faults.length === 0
          ? []
          : [`lot ${index}: ${faults.join(', ')}`];
      }),
    ];
  };

// What's drawn round a city that its lots keep clear of: a unit's feet reach no further than the room kept, and the
//  walls stand out beyond where the lots reach. A walking unit's figures reach no further across its way than the room
//  kept either side of a way in with no road.
expect(
  'a unit’s stand, ring and bank are within the room kept for them, and the walls, laid, stand well out from the middle, inside the square; a walking unit’s figures within the room kept beside a way in',
  [
    unitsFeet > 0.2,
    unitsFeet <= UNIT_ROOM,
    wallsLaid.length > 0,
    wallsInside > 0.3,
    wallsOutside < 0.5,
    unitsAcross > 0.1,
    unitsAcross <= WALKWAY,
  ],
  [true, true, true, true, true, true, true]
);

// From the front: size by size, each one's lots are the next's first, for many cities and ways out.
{
  const notPrefix: string[] = [];

  for (let city = 0; city < 40; city++) {
    const place = squareAt(city, 3),
      seed = citySeed(`City-${city}`),
      ways = [[east], [east, west], [north, south, east], []][city % 4]!;
    let before: string[] = [];

    for (let size = 1; size <= 20; size++) {
      const lots = positions(
        sprawl(place, planFor(seed, size, ways), inFrontOf(place.centre)).lots
      );

      if (before.some((at, index) => lots[index] !== at)) {
        notPrefix.push(`City-${city} size ${size}`);
      }

      before = lots;
    }
  }

  expect(
    'a city’s lots from the front: grown, it keeps its buildings; shrunk, it loses the outermost',
    notPrefix.slice(0, 5),
    []
  );
}

// A roof's detail for each of its colours, in every era and with none: as many of each, so each colour keeps its own.
expect(
  'each era’s roofs have a detail (`roofStyles`) for each of their colours',
  [
    ...[undefined, ...ERAS].map((era) => lookOf(era)),
    ...Object.values(STYLES).flatMap((eras) => Object.values(eras)),
  ].filter((look) => look.roofStyles.length !== look.roofs.length).length,
  0
);

// Each tradition's houses (`STYLES`) no taller than its era's own at any size, and their roofs no steeper than the
//  steepest era's: the landmarks, in the era's look, stand a storey and more over its tallest houses' walls, so over
//  theirs and their roofs too.
const steepest = Math.max(...ERAS.map((era) => LOOKS[era].rise));

expect(
  'no tradition’s houses are taller than their era’s own, nor their roofs steeper than any era’s, so landmarks still stand over them',
  Object.entries(STYLES).flatMap(([style, eras]) =>
    Object.entries(eras).flatMap(([era, look]) =>
      Array.from({ length: 12 }, (_, index) => index + 1)
        .filter((lotStoreys) => {
          const own = LOOKS[era as Era];

          return (
            look.storey * look.storeys(lotStoreys) >
              own.storey * own.storeys(lotStoreys) + 1e-9 ||
            look.rise > steepest
          );
        })
        .map((lotStoreys) => `${style} ${era} ${lotStoreys}`)
    )
  ),
  []
);

// A hut's roof's detail meets itself where its triangles meet, at its peak too: each point, however many triangles it's
//  a corner of, is as far along and up for each, so no seam runs down its slope. And its joints run straight down it:
//  its peak's as far round as the eaves under it.
{
  const shape = hutRoof.toNonIndexed().attributes['position']!.array,
    size = [0.6, 0.4, 0.6] as const,
    laid = soup(),
    seams: string[] = [],
    skewed: string[] = [],
    // A number to nine places, -0 as 0.
    fine = (n: number): string => (Math.round(n * 1e9) / 1e9 + 0).toFixed(9);

  for (let at = 0; at < shape.length; at += 3) {
    laid.positions.push(
      shape[at]! * size[0],
      shape[at + 1]! * size[1],
      shape[at + 2]! * size[2]
    );
  }

  facadeOn(laid, 0, shape, size, {
    style: 9,
    storey: 0.05,
    base: 0,
    round: true,
    roof: true,
  });

  const at = new Map<string, string>(),
    round = new Map<string, string>();

  for (let entry = 0; entry < laid.facades.length; entry += 5) {
    const point = laid.facades[entry]!,
      x = shape[point * 3]!,
      z = shape[point * 3 + 2]!,
      key = [0, 1, 2].map((axis) => fine(shape[point * 3 + axis]!)).join(','),
      along = fine(laid.facades[entry + 1]!),
      value = `${along},${fine(laid.facades[entry + 2]!)}`,
      seen = at.get(key);

    if (seen === undefined) {
      at.set(key, value);
    } else if (seen !== value) {
      seams.push(`${key}: ${seen} and ${value}`);
    }

    // Each way round from its middle, as far along from its peak to its eaves.
    if (Math.hypot(x, z) > 1e-7) {
      const way = fine(Math.abs(Math.atan2(z, x))),
        before = round.get(way);

      if (before === undefined) {
        round.set(way, along);
      } else if (before !== along) {
        skewed.push(`${way}: ${before} and ${along}`);
      }
    }
  }

  expect(
    'a hut’s roof’s detail has no seam, at its peak or down its slope',
    seams.slice(0, 3),
    []
  );
  expect(
    'a hut’s roof’s detail runs straight down its slope, its peak as far round as its eaves',
    skewed.slice(0, 3),
    []
  );
}

// Dense at the middle, thinning outward: for many cities, the first lots are nearer the middle than the last.
{
  const outward = Array.from({ length: 40 }, (_, city) => {
    const place = squareAt(city, 3),
      [u, v] = place.centre,
      lots = sprawl(
        place,
        planFor(
          citySeed(`City-${city}`),
          30,
          [[east], [east, west], []][city % 3]!
        ),
        inFrontOf(place.centre)
      ).lots,
      third = Math.floor(lots.length / 3),
      mean = (some: Lot[]) =>
        some.reduce(
          (sum, { at }) => sum + Math.hypot(at[0] - u, at[1] - v),
          0
        ) / some.length;

    return mean(lots.slice(0, third)) < mean(lots.slice(-third));
  });

  expect(
    'dense at the middle, thinning outward: the first lots nearer the middle than the last',
    outward.every(Boolean),
    true
  );
}

expect(
  'more lots as a city grows, up to as many as fit; taller near the middle each six sizes',
  [
    lotsFor(1),
    lotsFor(2) > lotsFor(1),
    lotsFor(10) > lotsFor(5),
    lotsFor(40) === lotsFor(80),
    [1, 6, 7, 12, 13].map(tierFor),
  ],
  [5, true, true, true, [0, 0, 1, 1, 2]]
);

// Taller as it grows: each six sizes, the buildings near the middle a storey taller, and those well out the same. Sizes
//  12 and 13 have the same first lots, and only how tall they stand between them differs.
{
  const place = squareAt(5, 5),
    [u, v] = place.centre,
    storeys = (size: number) =>
      sprawl(
        place,
        planFor(citySeed('Tall'), size, []),
        inFrontOf(place.centre)
      ).lots.map(({ at, storeys }) => ({
        out: Math.hypot(at[0] - u, at[1] - v),
        storeys,
      })),
    before = storeys(12),
    after = storeys(13).slice(0, before.length),
    near = before.filter(({ out }) => out < 0.15),
    out = before.filter(({ out }) => out > 0.2);

  expect(
    'taller as it grows: near the middle a storey taller at size 13 than 12, well out the same',
    [
      before.every(
        ({ out, storeys }, index) =>
          (out > 0.15 || after[index]!.storeys === storeys + 1) &&
          (out < 0.2 || after[index]!.storeys === storeys)
      ),
      near.length > 0,
      out.length > 5,
    ],
    [true, true, true]
  );
}

// Room: on every grid, every building's footprint on its own square, inside the walls, clear of the others, the
//  streets, the plaza and the unit's feet, as they're drawn; and with a street out every way, a city still has plenty,
//  more than a city just founded.
(['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const size = 12,
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width: size,
        height: size,
        topologyId,
        tiles: Array.from({ length: size * size }, (_, index) => ({
          x: index % size,
          y: Math.floor(index / size),
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
          improvements: [],
          units: [],
          city: null,
        })) as never,
      }),
      { layout } = new Land(world),
      topology = world.topology(),
      faults: string[] = [];
    let most = 0,
      fewestAllWays = Infinity;

    for (let y = 2; y < size - 2; y++) {
      for (let x = 2; x < size - 2; x++) {
        const centre = layout.centre(x, y),
          place: SprawlPlace = {
            centre,
            toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
            owns: (u, v) => {
              const [tx, ty] = layout.tileAt(u, v);

              return tx === x && ty === y;
            },
          },
          offsets = topology
            .directions()
            .map((direction) => topology.offset(direction, x, y)),
          spot = inFrontOf(centre);

        // A different handful of ways out for each square, and every way out.
        [
          offsets.filter((_, index) => (x * 7 + y * 3 + index) % 3 === 0),
          offsets,
        ].forEach((ways, all) => {
          for (let city = 0; city < 3; city++) {
            const laid = sprawl(
              place,
              planFor(citySeed(`City-${x}-${y}-${city}`), 30, ways),
              spot
            );

            most = Math.max(most, laid.lots.length);

            if (all === 1) {
              fewestAllWays = Math.min(fewestAllWays, laid.lots.length);
            }

            faults.push(
              ...faultsIn(place, laid, spot).map(
                (fault) => `${x},${y} city ${city}: ${fault}`
              )
            );
          }
        });
      }
    }

    expect(
      `${topologyId}: every building on its own square, inside the walls, clear of the others, the streets, the lanes, the plaza and the unit’s feet, and every lane on its square inside the walls; plenty with a street out every way`,
      [faults.slice(0, 5), most >= 20, fewestAllWays >= 12],
      [[], true, true]
    );
  }
);

// One quay, whatever sea's beside it, on every grid: for every run of neighbours of sea round every square, its street
//  goes the way the run lies on the ground, within half the way between two neighbours of its middle.
(['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const size = 8,
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width: size,
        height: size,
        topologyId,
        tiles: Array.from({ length: size * size }, (_, index) => ({
          x: index % size,
          y: Math.floor(index / size),
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
          improvements: [],
          units: [],
          city: null,
        })) as never,
      }),
      { layout } = new Land(world),
      topology = world.topology(),
      astray: string[] = [];

    [
      [3, 3],
      [4, 3],
      [3, 4],
      [4, 4],
    ].forEach(([x, y]) => {
      const centre = layout.centre(x!, y!),
        place: SprawlPlace = {
          centre,
          toward: ([dx, dy]) => layout.centre(x! + dx, y! + dy),
          owns: () => true,
        },
        angleOf = ([du, dv]: Point) => Math.atan2(dv, du),
        // Its neighbours round it on the ground, in order, each with the way to it.
        round = topology
          .directions()
          .map((direction) => {
            const offset = topology.offset(direction, x!, y!),
              [nu, nv] = layout.centre(x! + offset[0], y! + offset[1]);

            return {
              offset,
              angle: angleOf([nu - centre[0], nv - centre[1]]),
            };
          })
          .sort((a, b) => a.angle - b.angle),
        step = (Math.PI * 2) / round.length;

      for (let length = 1; length < round.length; length++) {
        for (let start = 0; start < round.length; start++) {
          const run = Array.from(
              { length },
              (_, index) => round[(start + index) % round.length]!
            ),
            // The way the run lies: the way round to its middle.
            middle = Math.atan2(
              run.reduce((sum, { angle }) => sum + Math.sin(angle), 0),
              run.reduce((sum, { angle }) => sum + Math.cos(angle), 0)
            ),
            { streets } = sprawl(
              place,
              planFor(
                citySeed('Quay'),
                1,
                [],
                run.map(({ offset }) => offset)
              ),
              inFrontOf(centre)
            ),
            [from, to] = streets[0]!,
            quay = angleOf([to[0] - from[0], to[1] - from[1]]),
            off = Math.abs(
              Math.atan2(Math.sin(quay - middle), Math.cos(quay - middle))
            );

          if (streets.length !== 1 || off > step / 2 + 0.02) {
            astray.push(
              `${x},${y} sea ${run
                .map(({ offset }) => offset.join(','))
                .join(' ')}: ${streets.length} streets, ${Math.round(
                (off * 180) / Math.PI
              )}° off`
            );
          }
        }
      }
    });

    expect(
      `${topologyId}: one quay, the way the sea beside it lies on the ground`,
      astray.slice(0, 5),
      []
    );
  }
);

// Houses line the streets and the lanes: in many cities, each beside one is set along one of those it's beside, its
//  front `FRONTAGE` back from its edge, facing it, square to it (where a lane bends or crosses a street, the one its
//  row was laid along may not be the nearest); the rest face the plaza.
{
  const place = squareAt(5, 5),
    [u, v] = place.centre,
    wayed: (readonly [number, number])[][] = [
      [east, north, west, south, [1, 1]],
      [east],
      [north, west],
    ],
    // The way a lot faces.
    facingOf = ({ facing }: Lot) => [Math.sin(facing), Math.cos(facing)],
    faults: string[] = [];
  let beside = 0,
    laned = 0;

  for (let city = 0; city < 60; city++) {
    const { streets, lanes, lots } = sprawl(
        place,
        planFor(citySeed(`Lined-${city}`), 30, wayed[city % wayed.length]!),
        inFrontOf(place.centre)
      ),
      ways = [
        ...streets.map((segment) => ({ segment, wide: STREET })),
        ...lanes
          .flatMap(segmentsOf)
          .map((segment) => ({ segment, wide: LANE })),
      ],
      // The streets and lanes a lot's beside: across from it, within its own width of the edge and the room left round
      //  it.
      besideOf = (lot: Lot) =>
        ways.flatMap(({ segment: [a, b], wide }) => {
          const du = b[0] - a[0],
            dv = b[1] - a[1],
            t =
              ((lot.at[0] - a[0]) * du + (lot.at[1] - a[1]) * dv) /
              (du * du + dv * dv),
            off = fromSegment(lot.at, a, b);

          return t >= 0 && t <= 1 && off <= wide / 2 + lot.width + GAP
            ? [{ a, b, wide, off }]
            : [];
        });

    laned += lanes.length > 0 ? 1 : 0;

    lots.forEach((lot, index) => {
      const near = besideOf(lot),
        [fu, fv] = facingOf(lot);

      if (near.length === 0) {
        const out = Math.hypot(u - lot.at[0], v - lot.at[1]);

        if (
          Math.abs(fu - (u - lot.at[0]) / out) > 1e-9 ||
          Math.abs(fv - (v - lot.at[1]) / out) > 1e-9
        ) {
          faults.push(`city ${city} lot ${index}: not facing the plaza`);
        }

        return;
      }

      beside++;

      const lined = near.some(({ a, b, wide, off }) => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
          // How far along its way it faces: none, facing square to it; and towards it, not away.
          along = Math.abs((fu * (b[0] - a[0]) + fv * (b[1] - a[1])) / length),
          ahead = fromSegment(
            [lot.at[0] + fu * off, lot.at[1] + fv * off],
            a,
            b
          );

        return (
          along < 1e-9 &&
          ahead < off &&
          Math.abs(off - (wide / 2 + FRONTAGE + lot.width / 2)) < 1e-9
        );
      });

      if (!lined) {
        faults.push(`city ${city} lot ${index}: beside a way, not lined up`);
      }
    });
  }

  expect(
    'houses line the streets and lanes: in many cities, each beside one set along it, its front a little back from its edge, facing it, square to it, and the rest face the plaza',
    [faults.slice(0, 5), beside > 60 * 12, laned],
    [[], true, 60]
  );
}

// Streets: out to exactly the ways it's given, from the plaza's edge to the edge of the square, where a road's half
//  comes in.
{
  const place = squareAt(5, 5),
    { streets } = sprawl(
      place,
      planFor(citySeed('Streets'), 8, [east, north]),
      inFrontOf(place.centre)
    );

  expect(
    'streets out to exactly its ways, from the plaza’s edge to the edge of the square',
    streets.map(([from, to]) => [
      from.map((n) => Math.round(n * 1000) / 1000),
      to,
    ]),
    [
      [
        [5.5 + PLAZA, 5.5],
        [6, 5.5],
      ],
      [
        [5.5, 5.5 - PLAZA],
        [5.5, 5],
      ],
    ]
  );
}

// The same city, the same every time; another, another. A road built to it runs a street through the lots in its way,
//  and the rest stay where they were, near enough all of them, with the roofs they had.
{
  const place = squareAt(5, 5),
    spot = inFrontOf(place.centre),
    once = sprawl(place, planFor(citySeed('Roma'), 5, [east]), spot),
    again = sprawl(place, planFor(citySeed('Roma'), 5, [east]), spot),
    other = sprawl(place, planFor(citySeed('Antium'), 5, [east]), spot),
    roaded = sprawl(place, planFor(citySeed('Roma'), 5, [east, north]), spot),
    before = positions(once.lots),
    after = positions(roaded.lots),
    kept = before.filter((at) => after.includes(at)).length,
    // The lots kept, each with its roof the same.
    reroofed = once.lots.filter(({ at, roof }) =>
      roaded.lots.some(
        (lot) => lot.at.join(',') === at.join(',') && lot.roof !== roof
      )
    ).length;

  expect(
    'the same city the same every time, another another; a road built runs a street in, the rest of the city staying, roofs and all',
    [
      JSON.stringify(once) === JSON.stringify(again),
      JSON.stringify(once.lots) === JSON.stringify(other.lots),
      roaded.streets.length,
      kept >= before.length * 0.6,
      after.length,
      reroofed,
    ],
    [true, false, 2, true, before.length, 0]
  );
}

// Side streets: a lane round the middle and lanes out from it, the same at every size, gently bent rather than ruled
//  straight; a road built to the city leaves its ring as it was and takes away no more than a lane out too near it.
//  Where a landmark stands on a lane, it takes its place.
{
  const place = squareAt(5, 5),
    spot = inFrontOf(place.centre),
    lanesAt = (size: number, ways: (readonly [number, number])[]) =>
      JSON.stringify(
        sprawl(place, planFor(citySeed('Lanes'), size, ways), spot).lanes
      ),
    bends = (run: readonly Point[]) =>
      segmentsOf(run).some(([a, b], index, all) => {
        const next = all[index + 1];

        return (
          next !== undefined &&
          Math.abs(
            (b[0] - a[0]) * (next[1][1] - next[0][1]) -
              (b[1] - a[1]) * (next[1][0] - next[0][0])
          ) > 1e-9
        );
      }),
    { lanes } = sprawl(place, planFor(citySeed('Lanes'), 12, [east]), spot),
    roaded = sprawl(
      place,
      planFor(citySeed('Lanes'), 12, [east, north]),
      spot
    ).lanes,
    // With a palace, a temple, a marketplace and a factory, whatever's left of its lanes clear of each.
    built = sprawl(
      place,
      planFor(citySeed('Lanes'), 12, [east], [], 0, 0, null, false, [
        'Palace',
        'Temple',
        'Marketplace',
        'Factory',
      ]),
      spot
    ),
    // Over many cities, each with a road in from one way, the most lanes out a second road takes away.
    mostTaken = Math.max(
      ...['Lanes', '23,3', ...Array.from({ length: 30 }, (_, n) => `City-${n}`)]
        .map(citySeed)
        .flatMap((seed) =>
          [north, west, south].map((way) => {
            const without = sprawl(place, planFor(seed, 12, [east]), spot).lanes
                .length,
              withIt = sprawl(place, planFor(seed, 12, [east, way]), spot).lanes
                .length;

            return without - withIt;
          })
        )
    ),
    onLandmark = built.lanes
      .flatMap(segmentsOf)
      .some((segment) =>
        Object.values(built.sites ?? {}).some((site) =>
          overlap(strip(segment, LANE), siteFootprint(site!))
        )
      );

  expect(
    'side streets: a lane round the middle and lanes out, the same at every size, bent not straight; a road built keeps the rest; none under a landmark',
    [
      lanes.length >= 2,
      [1, 5, 20, 40].every(
        (size) => lanesAt(size, [east]) === lanesAt(12, [east])
      ),
      lanes.every(bends),
      roaded.every((run) =>
        lanes.some((other) => JSON.stringify(other) === JSON.stringify(run))
      ),
      roaded.length <= lanes.length,
      lanes.length - roaded.length <= 1,
      mostTaken <= 1,
      onLandmark,
    ],
    [true, true, true, true, true, true, true, false]
  );
}

// Onto its neighbours' squares: none below size 4, then further out each size, up to a point.
expect(
  'a city spills onto its neighbours’ squares from size 4, a step further each size, up to a point',
  [
    [1, 3, 4, 5, 15, 16, 40].map(suburbStepsFor),
    suburbReach(0),
    suburbReach(1) > 0.5,
    suburbReach(2) > suburbReach(1),
    suburbReach(12) === suburbReach(40),
  ],
  [[0, 0, 1, 2, 12, 12, 12], 0, true, true, true]
);

// From the front on its neighbours' squares too: size by size, each one's houses there are the next's first, with a road
//  across the square or none; none at size 3.
{
  const notPrefix: string[] = [],
    around = [
      east,
      north,
      west,
      south,
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const;
  let atThree = 0,
    most = 0;

  for (let city = 0; city < 20; city++) {
    around.forEach((way, index) => {
      // The square beside the city, `way` from it: the city's `-way` from there.
      const place = squareAt(10 + way[0], 10 + way[1]),
        toCity = [-way[0], -way[1]] as const,
        cityAt = place.toward(toCity),
        withRoad = (city + index) % 2 === 0,
        runs = withRoad
          ? [
              {
                key: 7,
                points: roadHalf({ ...place, seed: city * 31 + index }, [
                  way[1],
                  -way[0],
                ]).points,
              },
            ]
          : [];
      let before: string[] = [];

      for (let size = 3; size <= 20; size++) {
        const lots = positions(
          suburb(
            place,
            {
              seed: citySeed(`City-${city}`),
              steps: suburbStepsFor(size),
              city: toCity,
            },
            besideCity(place, cityAt, runs)
          )
        );

        if (size === 3) {
          atThree += lots.length;
        }

        if (before.some((at, at2) => lots[at2] !== at)) {
          notPrefix.push(`City-${city} ${way} size ${size}`);
        }

        most = Math.max(most, lots.length);
        before = lots;
      }
    });
  }

  expect(
    'a city’s houses on its neighbours’ squares from the front: grown, it keeps them; shrunk, it loses the outermost; none at size 3',
    [notPrefix.slice(0, 5), atThree, most > 10],
    [[], 0, true]
  );
}

// As drawn, on every grid: a walled city of each size beside squares of every kind (a road, a railroad, fields, open
//  ground, woods, mountains, the sea, a mine; on hex, with six neighbours, twice, the kinds turned two places round the
//  second time), and another two squares off sharing some of them. Each house's eaves, read from its roof as drawn:
//  - on its own square, a city's or a neighbour of one, and not the mountains, the sea or the mine;
//  - outside the walls as they're laid, but on the city's own square, and clear of the walls and towers drawn;
//  - clear of a unit's feet in front of each city, and at the middle of each square a neighbour's;
//  - clear of every road, railroad and field drawn, of every other house, and of the way a unit walks from its square
//    into a city: along the road, or where there's none, as wide as its figures;
//  and more of them on the neighbours as the city grows, plenty in the end, beginning at size 4, on every kind of square
//  they're built on, fields and woods included.
{
  const builtOn = new Set<string>();

  const colours = (css: readonly string[]) => css.map((one) => new Color(one)),
    roofColours = colours(ROOFS),
    wallColours = colours([FORTRESS_COLOURS.stone, FORTRESS_COLOURS.slate]),
    // A road, a railroad's ballast and rails and sleepers, and fields' crops and ditches, as they're drawn.
    groundColours = colours([
      '#8c7a58',
      '#5f5953',
      '#a9abae',
      '#5e432b',
      '#7da33f',
      '#c2b448',
      '#8fae3e',
      '#4f87b0',
    ]),
    isOf = (mesh: OverlayMesh, at: number, among: Color[]): boolean =>
      among.some(
        ({ r, g, b }) =>
          Math.abs(mesh.colours[at]! - r) < 1e-4 &&
          Math.abs(mesh.colours[at + 1]! - g) < 1e-4 &&
          Math.abs(mesh.colours[at + 2]! - b) < 1e-4
      ),
    // The smallest convex shape round `points`, its corners in order.
    hull = (points: Point[]): Point[] => {
      const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
        cross = (o: Point, a: Point, b: Point) =>
          (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
        half = (from: Point[]) =>
          from.reduce<Point[]>((kept, point) => {
            while (
              kept.length >= 2 &&
              cross(kept[kept.length - 2]!, kept[kept.length - 1]!, point) <=
                1e-12
            ) {
              kept.pop();
            }

            kept.push(point);

            return kept;
          }, []),
        lower = half(sorted),
        upper = half([...sorted].reverse());

      return [...lower.slice(0, -1), ...upper.slice(0, -1)];
    },
    // Each house's eaves, as drawn: the base of each roof, a run of triangles in a roof's colour. And the triangles of
    //  the roads, railroads and fields drawn, and of the cities' walls and towers, across the ground.
    drawnIn = (mesh: OverlayMesh) => {
      const eaves: Point[][] = [],
        ground: Point[][] = [],
        walls: Point[][] = [];
      let roof: number[] = [];
      const done = () => {
        if (roof.length > 0) {
          const low = Math.min(...roof.map((at) => mesh.positions[at + 1]!));

          eaves.push(
            hull(
              roof
                .filter((at) => mesh.positions[at + 1]! < low + 1e-6)
                .map(
                  (at) =>
                    [
                      mesh.positions[at]! + mesh.u,
                      mesh.positions[at + 2]! + mesh.v,
                    ] as const
                )
            )
          );
          roof = [];
        }
      };

      for (let at = 0; at < mesh.positions.length; at += 9) {
        if (isOf(mesh, at, roofColours)) {
          roof.push(at, at + 3, at + 6);

          continue;
        }

        done();

        if (isOf(mesh, at, groundColours) || isOf(mesh, at, wallColours)) {
          (isOf(mesh, at, wallColours) ? walls : ground).push(
            [at, at + 3, at + 6].map(
              (point) =>
                [
                  mesh.positions[point]! + mesh.u,
                  mesh.positions[point + 2]! + mesh.v,
                ] as const
            )
          );
        }
      }

      done();

      return { eaves, ground, walls };
    };

  (
    [
      ['square', 0],
      ['staggered-iso', 0],
      ['hex-odd-r', 0],
      ['hex-odd-r', 2],
    ] as [TopologyId, number][]
  ).forEach(([topologyId, turn]) => {
    const size = 14,
      tiles = Array.from({ length: size * size }, (_, index) => ({
        x: index % size,
        y: Math.floor(index / size),
        terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
        improvements: [] as { _: string }[],
        units: [],
        city: null as unknown,
        isWater: false,
      })),
      at = (x: number, y: number) => tiles[y * size + x]!,
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width: size,
        height: size,
        topologyId,
        tiles: tiles as never,
      }),
      topology = world.topology(),
      home = [5, 6] as const,
      other = [7, 6] as const,
      cityOf = (name: string, size: number) => ({
        id: name,
        name,
        growth: { size },
        walled: true,
      }),
      // The kind of each of the first city's neighbours, by its place round it, turned `turn` places.
      kinds = [
        'road',
        'fields',
        'open',
        'railroad',
        'woods',
        'mountains',
        'sea',
        'mine',
      ],
      neighbours = topology
        .directions()
        .map((direction) => topology.neighbour(...home, direction)!),
      kindAt = new Map(
        neighbours.map(([x, y], index) => [
          `${x},${y}`,
          kinds[(index + turn) % kinds.length]!,
        ])
      ),
      // The squares beside the second city, which has spread onto some of the first's.
      besideOther = new Set(
        topology
          .directions()
          .map((direction) =>
            topology.neighbour(...other, direction)!.join(',')
          )
      ),
      faults: string[] = [],
      // How many houses each size has on the first city's neighbours that aren't the second's too, and how much of the
      //  roads, railroads and fields drawn there are.
      beside: number[] = [];
    let groundDrawn = 0;

    at(...home).improvements = [{ _: 'Road' }];
    neighbours.forEach(([x, y], index) => {
      const tile = at(x, y);

      (
        ({
          road: () => (tile.improvements = [{ _: 'Road' }]),
          fields: () => (tile.improvements = [{ _: 'Irrigation' }]),
          open: () => undefined,
          railroad: () =>
            (tile.improvements = [{ _: 'Road' }, { _: 'Railroad' }]),
          woods: () =>
            (tile.terrain = { _: 'Forest', __: ['Forest'], features: [] }),
          mountains: () =>
            (tile.terrain = {
              _: 'Mountains',
              __: ['Mountains'],
              features: [],
            }),
          sea: () => {
            tile.terrain = { _: 'Ocean', __: ['Ocean'], features: [] };
            tile.isWater = true;
          },
          mine: () => (tile.improvements = [{ _: 'Mine' }]),
        }) as { [kind: string]: () => unknown }
      )[kindAt.get(`${x},${y}`)!]!();
    });

    // The other city two squares off, then beside the first, where the mountains were.
    (
      [
        other,
        neighbours.find(([x, y]) => kindAt.get(`${x},${y}`) === 'mountains')!,
      ] as (readonly [number, number])[]
    ).forEach((otherAt, arrangement) => {
      // What each square beside the first city is, but the second city's own.
      const kindsNow = new Map(kindAt);

      kindsNow.delete(otherAt.join(','));

      [3, 4, 8, 20].forEach((citySize) => {
        at(...home).city = cityOf('Home', citySize);
        at(...otherAt).city = cityOf('Other', 20);

        const land = new Land(world),
          { layout } = land,
          squareOf = ([u, v]: Point) => layout.tileAt(u, v).join(','),
          besideOtherNow = new Set(
            topology
              .directions()
              .map((direction) =>
                topology.neighbour(...otherAt, direction)!.join(',')
              )
          ),
          chunks = new Set(
            [home, otherAt, ...neighbours, ...besideOtherNow].map((at) => {
              const [x, y] =
                typeof at === 'string'
                  ? (at.split(',').map(Number) as [number, number])
                  : at;

              return land.overlayKeyOf(x, y);
            })
          ),
          drawn = [...chunks].map((key) =>
            drawnIn(
              land.overlayOf(
                ...(key.split(',').map(Number) as [number, number])
              )!
            )
          ),
          eaves = drawn.flatMap(({ eaves }) => eaves),
          ground = drawn.flatMap(({ ground }) => ground),
          walls = drawn.flatMap(({ walls }) => walls),
          cities = [home, otherAt].map(([x, y]) => layout.centre(x, y)),
          // `wide` either side of the segment `a`–`b`.
          thin = ([a, b]: [Point, Point], wide: number): Point[] => {
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
              across: Point = [
                (-(b[1] - a[1]) / length) * wide,
                ((b[0] - a[0]) / length) * wide,
              ];

            return [
              [a[0] + across[0], a[1] + across[1]],
              [b[0] + across[0], b[1] + across[1]],
              [b[0] - across[0], b[1] - across[1]],
              [a[0] - across[0], a[1] - across[1]],
            ];
          },
          // The way a unit walks from each square beside a city into it, as the view walks it: along the road
          //  between them as it's drawn (`roadPath`), or straight, from the square's middle to where units stand in
          //  front of the city's buildings.
          walks = [home, otherAt].flatMap(([cx, cy]) =>
            topology.directions().flatMap((direction) => {
              const [x, y] = topology.neighbour(cx, cy, direction)!;

              if (at(x, y).city) {
                return [];
              }

              const [cu, cv] = layout.centre(cx, cy),
                road = land.roadPath(x, y, cx, cy),
                points: Point[] = [
                  layout.centre(x, y),
                  ...(road ?? [])
                    .slice(1, -1)
                    .map(([pu, pv]): Point => [pu + cu, pv + cv]),
                  inFrontOf([cu, cv]),
                ],
                // Along a road, its houses line it at the roadside, and a unit walking it passes through them
                //  (#1282): a hair's breadth either side. Where there's none to show the way, as wide as a walking
                //  unit's figures.
                wide = road === null ? unitsAcross : 0.001;

              return [
                {
                  from: `${x},${y}`,
                  strips: points
                    .slice(1)
                    .map((to, index): [Point, Point] => [points[index]!, to])
                    .filter(
                      ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0
                    )
                    .map((line) => thin(line, wide)),
                },
              ];
            })
          ),
          middles = [
            ...neighbours,
            ...topology
              .directions()
              .map((direction) => topology.neighbour(...otherAt, direction)!),
          ].map(([x, y]) => layout.centre(x, y));

        eaves.forEach((corners, index) => {
          const middle: Point = [
              corners.reduce((sum, [u]) => sum + u, 0) / corners.length,
              corners.reduce((sum, [, v]) => sum + v, 0) / corners.length,
            ],
            square = squareOf(middle),
            onCity = cities.some((city) => squareOf(city) === square),
            fault = [
              corners.some((corner) => squareOf(corner) !== square) &&
                'off its square',
              ['mountains', 'sea', 'mine'].includes(
                kindsNow.get(square) ?? ''
              ) && `on the ${kindsNow.get(square)}`,
              !onCity &&
                cities.some(
                  (city) => fromShape(city, corners) < wallsOutside
                ) &&
                'inside the walls',
              cities.some(
                (city) => fromShape(inFrontOf(city), corners) < unitsFeet
              ) && 'at the feet of the unit in front of a city',
              !onCity &&
                middles.some((at) => fromShape(at, corners) < unitsFeet) &&
                'at the feet of the unit on its square',
              ground.some((triangle) => overlap(corners, triangle)) &&
                'on a road, railroad or field',
              walls.some((triangle) => overlap(corners, triangle)) &&
                'in the walls',
              eaves
                .slice(0, index)
                .some((others) => overlap(corners, others)) && 'on another',
              walks.some(
                ({ from, strips }) =>
                  from === square &&
                  strips.some((strip) => overlap(corners, strip))
              ) && 'in the way of a unit walking from its square into a city',
            ].filter(Boolean);

          if (fault.length > 0) {
            faults.push(
              `${
                arrangement === 0 ? 'apart' : 'beside'
              }, size ${citySize}, house at ${middle.map((n) =>
                n.toFixed(2)
              )}: ${fault.join(', ')}`
            );
          }
        });

        if (arrangement === 0) {
          beside.push(
            eaves.filter((corners) => {
              const square = squareOf(corners[0]!);

              return kindAt.has(square) && !besideOther.has(square);
            }).length
          );
          groundDrawn = ground.length;

          if (citySize === 20) {
            eaves.forEach((corners) =>
              builtOn.add(kindAt.get(squareOf(corners[0]!)) ?? 'city')
            );
          }
        }
      });

      at(...otherAt).city = null;
    });

    expect(
      `${topologyId}${
        turn === 0 ? '' : `, turned ${turn}`
      }: a city’s houses on its neighbours’ squares, as drawn, on their own squares and not the mountains, the sea or a mine, outside the walls, clear of units’ feet, the roads, railroads and fields and each other; more as it grows, from size 4`,
      [
        faults.slice(0, 5),
        beside[0],
        beside[1]! > 0,
        beside[2]! > beside[1]!,
        beside[3]! > beside[2]!,
        // Plenty at size 20: how many is the city's seed's (36 to 87 for these, laid from their squares, #1430).
        beside[3]! >= 30,
        groundDrawn > 100,
      ],
      [[], 0, true, true, true, true, true]
    );
  });

  expect(
    'a city’s houses on every kind of square it builds on, fields and woods included',
    [...builtOn].sort(),
    ['city', 'fields', 'open', 'railroad', 'road', 'woods']
  );
}

// Nearest the city first, thinning outward: on a square beside it, for many cities, the first of its houses there are
//  nearer the city than the last, and further out there are fewer for the room there is.
{
  const place = squareAt(11, 10),
    cityAt = place.toward(west),
    reach = suburbReach(suburbStepsFor(20)),
    // How much of the square, sampled finely, is `from` to `to` from the city's middle, clear of the unit at the square's
    //  middle and the way in.
    roomIn = (from: number, to: number): number => {
      let room = 0;

      for (let i = 0; i < 100; i++) {
        for (let j = 0; j < 100; j++) {
          const point: Point = [11 + (i + 0.5) / 100, 10 + (j + 0.5) / 100],
            out = Math.hypot(point[0] - cityAt[0], point[1] - cityAt[1]);

          if (
            out >= from &&
            out < to &&
            Math.hypot(
              point[0] - place.centre[0],
              point[1] - place.centre[1]
            ) >= UNIT_ROOM &&
            // Not on the way in, kept clear for a unit walking it.
            fromSegment(point, place.centre, inFrontOf(cityAt)) >= WALKWAY
          ) {
            room++;
          }
        }
      }

      return room;
    };
  let outward = 0,
    laid = 0,
    near = 0,
    far = 0;

  for (let city = 0; city < 40; city++) {
    const outs = suburb(
        place,
        {
          seed: citySeed(`Thin-${city}`),
          steps: suburbStepsFor(20),
          city: west,
        },
        besideCity(place, cityAt)
      ).map(({ at }) => Math.hypot(at[0] - cityAt[0], at[1] - cityAt[1])),
      third = Math.floor(outs.length / 3),
      mean = (some: number[]) =>
        some.reduce((sum, out) => sum + out, 0) / some.length;

    if (third > 0) {
      laid++;
      outward += mean(outs.slice(0, third)) < mean(outs.slice(-third)) ? 1 : 0;
    }

    near += outs.filter((out) => out < 0.8).length;
    far += outs.filter((out) => out >= 0.9).length;
  }

  expect(
    'on a square beside a city, its houses nearest the city first, and fewer for the room further out',
    [laid, outward, near / roomIn(0.5, 0.8) > (far / roomIn(0.9, reach)) * 1.3],
    [40, 40, true]
  );
}

// Each square round a city its own: for many cities, no house on the square east of it stands where one on the square
//  north of it does, against each one's middle, as they would if each square's lots were the same jostled grid.
{
  let alike = 0,
    laid = 0;

  for (let city = 0; city < 20; city++) {
    const relative = (way: readonly [number, number]) => {
        const place = squareAt(10 + way[0], 10 + way[1]),
          cityAt = place.toward([-way[0], -way[1]]);

        return suburb(
          place,
          {
            seed: citySeed(`Own-${city}`),
            steps: suburbStepsFor(15),
            city: [-way[0], -way[1]],
          },
          besideCity(place, cityAt)
        ).map(({ at }) =>
          [at[0] - place.centre[0], at[1] - place.centre[1]]
            .map((n) => n.toFixed(6))
            .join(',')
        );
      },
      east = relative([1, 0]),
      north = relative([0, -1]);

    laid += east.length + north.length;
    alike += east.filter((at) => north.includes(at)).length;
  }

  expect(
    'each square round a city its own: no house on one stands where one on another does, against its middle',
    [laid > 200, alike],
    [true, 0]
  );
}

// Two out from a city (`SuburbPlan#far`), from size 10, its houses line the square's road in to it, a step further each
//  size, and stand nowhere else: none off the road, and none without one. Size by size, each one's houses are the
//  next's first.
{
  const place = { ...squareAt(12, 10), seed: 91 },
    toCity = [-2, 0] as const,
    cityAt = place.toward(toCity),
    // Its road in to the city, and on out the other way.
    road = [...roadHalf(place, west).points].reverse(),
    out = roadHalf(place, east).points,
    pieces = [road, out].flatMap((points) =>
      points.slice(1).map((point, at) => [points[at]!, point] as const)
    ),
    laid = (
      size: number,
      runs = [
        { key: 7, points: road },
        { key: 3, points: out },
      ]
    ) =>
      suburb(
        place,
        {
          seed: citySeed('City-Far'),
          steps: farSuburbStepsFor(size),
          city: toCity,
          far: true,
        },
        { ...besideCity(place, cityAt, runs, false), stands: [] }
      ),
    sizes = [9, 10, 12, 16, 21, 30].map((size) => laid(size)),
    // Whether each prefix holds, size to size.
    grows = sizes.every(
      (lots, at) =>
        at === 0 ||
        positions(sizes[at - 1]!).every(
          (position, index) => positions(lots)[index] === position
        )
    ),
    // How far each lot of the biggest is from the road, and from the city's middle.
    biggest = sizes[sizes.length - 1]!,
    offRoad = biggest.filter(
      (lot) =>
        !pieces.some(
          ([a, b]) => fromSegment(lot.at, a, b) <= ROADSIDE + lot.width + GAP
        )
    ).length,
    furthest = Math.max(
      ...biggest.map(({ at }) =>
        Math.hypot(at[0] - cityAt[0], at[1] - cityAt[1])
      )
    );

  expect(
    'two out, from size 10, houses line the road in, more each size to a point, each size’s the next’s first; none off the road, none past its reach, none with no road',
    [
      [9, 10, 20, 21, 40].map(farSuburbStepsFor),
      FAR_SUBURBS_FROM,
      farSuburbReach(0),
      farSuburbReach(1) > 1.5,
      farSuburbReach(12) === farSuburbReach(40),
      sizes.map((lots) => lots.length > 0),
      sizes.every(
        (lots, at) => at === 0 || lots.length >= sizes[at - 1]!.length
      ),
      sizes[sizes.length - 1]!.length > sizes[1]!.length,
      grows,
      offRoad,
      furthest <= farSuburbReach(farSuburbStepsFor(30)) + 0.04,
      laid(30, []).length,
    ],
    [
      [0, 1, 11, 12, 12],
      10,
      0,
      true,
      true,
      [false, true, true, true, true, true],
      true,
      true,
      true,
      0,
      true,
      0,
    ]
  );
}

// On a neighbour's square, houses line its road in to the city, in a row along it: each beside it faces it, square to
//  it, its front as far from it as the others', and the rest face the city. The same city's the same every time there, and another another.
{
  const place = { ...squareAt(11, 10), seed: 77 },
    toCity = west,
    cityAt = place.toward(toCity),
    // Its road in to the city.
    road = roadHalf(place, toCity).points,
    lines = road.slice(1).map((point, at) => [road[at]!, point] as const),
    // Its road takes a unit in, so there's no way in apart from it.
    laid = (seed: string) =>
      suburb(
        place,
        { seed: citySeed(seed), steps: suburbStepsFor(20), city: toCity },
        besideCity(place, cityAt, [{ key: 7, points: road }], false)
      ),
    lots = laid('Lined'),
    streets = lines,
    facingOf = ({ facing }: Lot) => [Math.sin(facing), Math.cos(facing)],
    beside = lots.filter((lot) =>
      streets.some(([a, b]) => {
        const du = b[0] - a[0],
          dv = b[1] - a[1],
          t =
            ((lot.at[0] - a[0]) * du + (lot.at[1] - a[1]) * dv) /
            (du * du + dv * dv);

        return (
          t >= 0 &&
          t <= 1 &&
          fromSegment(lot.at, a, b) <= ROADSIDE + lot.width + GAP
        );
      })
    ),
    square = beside.filter((lot) => {
      const [fu, fv] = facingOf(lot);

      return streets.some(([a, b]) => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
          along = Math.abs((fu * (b[0] - a[0]) + fv * (b[1] - a[1])) / length),
          off = fromSegment(lot.at, a, b),
          ahead = fromSegment(
            [lot.at[0] + fu * off, lot.at[1] + fv * off],
            a,
            b
          );

        return along < 1e-9 && ahead < off;
      });
    }),
    others = lots.filter((lot) => !beside.includes(lot)),
    toCityFacing = others.filter((lot) => {
      const [fu, fv] = facingOf(lot),
        out = Math.hypot(cityAt[0] - lot.at[0], cityAt[1] - lot.at[1]);

      return (
        Math.abs(fu - (cityAt[0] - lot.at[0]) / out) < 1e-9 &&
        Math.abs(fv - (cityAt[1] - lot.at[1]) / out) < 1e-9
      );
    });

  expect(
    'on a neighbour’s square, houses line its road in, in a row along it: each beside one faces it, square to it, the rest the city; the same city the same every time, another another',
    [
      beside.length >= 4,
      // For many cities, those beside the road stand in a row along it, each its front as far from it as the others'.
      (() => {
        const setbacks: number[] = [];

        for (let city = 0; city < 30; city++) {
          laid(`Row-${city}`).forEach((lot) => {
            const off = Math.min(
              ...lines.map(([a, b]) => fromSegment(lot.at, a, b))
            );

            if (off <= ROADSIDE + lot.width + GAP) {
              setbacks.push(off - lot.width / 2);
            }
          });
        }

        return [
          setbacks.length > 60,
          Math.max(...setbacks) - Math.min(...setbacks) < 0.003,
        ];
      })(),
      others.length > 0,
      square.length === beside.length,
      toCityFacing.length === others.length,
      JSON.stringify(laid('Lined')) === JSON.stringify(lots),
      JSON.stringify(positions(laid('Other'))) ===
        JSON.stringify(positions(lots)),
    ],
    [true, [true, true], true, true, true, true, false]
  );
}

// On a neighbour's square with no road in, the houses beside the way a unit walks in face it, square to it, as they do
//  a road, for many cities.
{
  const place = { ...squareAt(11, 10), seed: 77 },
    toCity = west,
    cityAt = place.toward(toCity),
    [a, b]: [Point, Point] = [place.centre, inFrontOf(cityAt)],
    du = b[0] - a[0],
    dv = b[1] - a[1],
    length = Math.hypot(du, dv),
    beside: Lot[] = [];

  for (let city = 0; city < 30; city++) {
    suburb(
      place,
      {
        seed: citySeed(`Lane-${city}`),
        steps: suburbStepsFor(20),
        city: toCity,
      },
      besideCity(place, cityAt)
    ).forEach((lot) => {
      const t =
        ((lot.at[0] - a[0]) * du + (lot.at[1] - a[1]) * dv) /
        (du * du + dv * dv);

      if (
        t >= 0 &&
        t <= 1 &&
        fromSegment(lot.at, a, b) <= WALKWAY + lot.width + GAP
      ) {
        beside.push(lot);
      }
    });
  }

  const facingIt = beside.filter(({ at, facing }) => {
    const fu = Math.sin(facing),
      fv = Math.cos(facing),
      off = fromSegment(at, a, b);

    return (
      Math.abs((fu * du + fv * dv) / length) < 1e-9 &&
      fromSegment([at[0] + fu * off, at[1] + fv * off], a, b) < off
    );
  });

  expect(
    'on a neighbour’s square with no road in, the houses beside the way in face it, square to it',
    [beside.length >= 20, facingIt.length === beside.length],
    [true, true]
  );
}

// A fire's middle tongue of flame, which says where the fire is: the only one whose foot is the hottest colour.
const middle = (piece: DisorderPiece): boolean =>
  piece.kind === 'fire' && piece.colour === FLAMES[0];

// A city in civil disorder, 30 seeds of it at 10 sizes, with streets out 4 sets of ways, and the sea north or west, or
//  none: its fires on its own roofs behind its middle, each column's flames rising from one's eaves, within it, or on
//  the ground behind its plaza where there's none (never, here); every piece keeping the room its buildings leave its
//  units, and its smoke clear of every roof it reaches, as the roof's square, or over its peak; each column's smoke
//  rising, growing and further from them than the puff under it.
{
  const place = squareAt(5, 5),
    centre = place.centre,
    units = inFrontOf(centre),
    sizes = [1, 2, 3, 4, 6, 8, 12, 20, 32, 40],
    wayss: (readonly (readonly [number, number])[])[] = [
      [],
      [east],
      [north, south],
      [east, north, west, south],
    ],
    seas: (readonly (readonly [number, number])[])[] = [[], [north], [west]],
    perColumn = TONGUES.length + DISORDER.puffs,
    ground = 0.02,
    // A roof as the overlay lays it, on flat land 0.02 up, in the era being swept (`eras.ts`): its eaves over its
    //  storeys, and its peak over them.
    roofOf = (lot: Lot) => roofIn(lot, era, ground),
    // How far a point is from a lot's square, along the ground, its roof's eaves out to the square's edges, turned as
    //  it faces: 0 within.
    fromSquare = (
      { at: [lu, lv], width, facing }: Lot,
      u: number,
      v: number
    ) => {
      const across = (u - lu) * Math.cos(facing) - (v - lv) * Math.sin(facing),
        ahead = (u - lu) * Math.sin(facing) + (v - lv) * Math.cos(facing);

      return Math.hypot(
        Math.max(0, Math.abs(across) - width / 2),
        Math.max(0, Math.abs(ahead) - width / 2)
      );
    },
    wrong: string[] = [];
  // How many cities had no roof to burn, and how many fewer columns than their size has; and the era being swept.
  let behindPlaza = 0,
    short = 0,
    era: Era | undefined;

  // With no era, 30 seeds; in each era, its own buildings' heights, 8.
  for (const sweep of [undefined, ...ERAS])
    for (let seed = 1; seed <= (sweep ? 8 : 30); seed++) {
      era = sweep;
      sizes.forEach((size) =>
        wayss.forEach((ways) =>
          seas.forEach((sea) => {
            const columns = disorderColumns(size),
              { lots } = sprawl(place, planFor(seed, size, ways, sea), units),
              pieces = disorderPieces({
                centre,
                units,
                roofs: lots.map(roofOf),
                seed,
                columns,
                ground: () => ground,
              }),
              count = pieces.length / perColumn,
              fires = pieces.filter((piece) => piece.kind === 'fire'),
              // Where each fire is: its middle tongue, the only one with the hottest foot.
              onGround = fires
                .filter(middle)
                .every(
                  ({ at: [u, , v] }) =>
                    Math.abs(u - centre[0]) <= DISORDER.fireWidth &&
                    Math.abs(v - (centre[1] - DISORDER.behindPlaza)) <= 1e-9
                ),
              name = `${era ?? 'none'} ${seed} ${size} ${ways.join(
                '|'
              )} ${sea.join('|')}`;

            behindPlaza += onGround ? 1 : 0;
            short += count < columns ? 1 : 0;

            if (!Number.isInteger(count) || count < 1 || count > columns) {
              wrong.push(`${name}: ${pieces.length} pieces`);
            }

            // Each tongue of flame on a roof behind the middle, rising from its eaves, within it, and no wider than a
            //  little over half of it.
            fires.forEach(({ at: [u, y, v], size: [width, height] }) => {
              const base = y - height / 2;

              if (
                !onGround &&
                !lots.some(
                  (lot) =>
                    lot.at[1] < centre[1] &&
                    Math.hypot(u - lot.at[0], v - lot.at[1]) + width / 2 <=
                      lot.width / 2 + 1e-9 &&
                    width <= lot.width * 0.55 + 1e-9 &&
                    Math.abs(base - roofOf(lot).eaves) < 1e-9
                )
              ) {
                wrong.push(`${name}: a fire off a roof at ${u},${v}`);
              }
            });

            // Clear of its units, and its smoke over every roof it reaches.
            pieces.forEach((piece) => {
              if (nearestTo(piece, units) < DISORDER_ROOM - 1e-9) {
                wrong.push(`${name}: a ${piece.kind} in its units' room`);
              }

              if (
                piece.kind === 'smoke' &&
                lots.some(
                  (lot) =>
                    fromSquare(lot, piece.at[0], piece.at[2]) <
                      piece.size[0] / 2 &&
                    piece.at[1] - piece.size[1] / 2 < roofOf(lot).peak
                )
              ) {
                wrong.push(`${name}: smoke in a roof`);
              }
            });

            for (let column = 0; column < count; column++) {
              const smoke = pieces
                  .slice(column * perColumn, (column + 1) * perColumn)
                  .filter((piece) => piece.kind === 'smoke'),
                fromUnits = (piece: DisorderPiece) =>
                  Math.hypot(piece.at[0] - units[0], piece.at[2] - units[1]);

              smoke.slice(1).forEach((piece, at) => {
                const under = smoke[at]!;

                if (
                  piece.at[1] <= under.at[1] ||
                  piece.size[0] <= under.size[0] ||
                  fromUnits(piece) <= fromUnits(under) ||
                  piece.alpha >= under.alpha
                ) {
                  wrong.push(`${name}: column ${column} puff ${at + 1}`);
                }
              });
            }
          })
        )
      );
    }

  era = undefined;

  const same = (seed: number) =>
    JSON.stringify(
      disorderPieces({
        centre,
        units,
        roofs: sprawl(place, planFor(seed, 9, [east]), units).lots.map(roofOf),
        seed,
        columns: 3,
        ground: () => ground,
      })
    );

  expect(
    'a city in civil disorder: its fires on its own roofs behind its middle, or on the ground behind its plaza with none there, as many columns as its size has at most; every piece keeping its units’ room; each column’s smoke rising, growing and leaning away from them; none out of disorder; the same for the same city, and another another',
    [
      [1, 3, 4, 7, 8, 20].map(disorderColumns),
      // As far from its units as its buildings keep.
      DISORDER_ROOM === UNIT_ROOM + GAP,
      wrong.slice(0, 3),
      disorderPieces({
        centre,
        units,
        roofs: [],
        seed: 1,
        columns: 0,
        ground: () => ground,
      }),
      same(5) === same(5),
      same(5) !== same(6),
      // Over all of them, none with no roof to burn, and none with fewer columns than its size has.
      behindPlaza,
      short,
      // With only a roof in front of its middle: one column, on the ground behind its plaza.
      disorderPieces({
        centre,
        units,
        roofs: [
          {
            at: [centre[0] + 0.15, centre[1] + 0.05],
            width: 0.05,
            eaves: 0.18,
            peak: 0.2,
          },
        ],
        seed: 1,
        columns: 2,
        ground: () => ground,
      })
        .filter(middle)
        .map(({ at: [u, y, v], size: [, height] }) => [
          Math.abs(u - centre[0]) <= DISORDER.fireWidth,
          Math.round((y - height / 2) * 1e6) / 1e6,
          Math.round((centre[1] - v) * 1e6) / 1e6,
        ]),
    ],
    [
      [1, 1, 2, 2, 3, 3],
      true,
      [],
      [],
      true,
      true,
      0,
      0,
      [[true, ground, DISORDER.behindPlaza]],
    ]
  );

  // A fire's flames (#1546): tongues of them, the middle one first and the tallest, each red at its tip, hotter at
  //  its foot, and leaning no further than its own foot's edge, so a piece's place and size say where all of it is.
  {
    const tongues = disorderPieces({
      centre,
      units,
      roofs: [],
      seed: 7,
      columns: 1,
      ground: () => ground,
    }).filter((piece) => piece.kind === 'fire');

    expect(
      'a fire’s flames: a tongue for each of its shapes, the middle one first, the tallest and the only one hottest at its foot; each red at its tip and another colour at its foot; none leaning past its own foot; and no two leaning alike',
      [
        tongues.length,
        tongues.findIndex(middle),
        tongues.filter(middle).length,
        tongues.every(({ size }) => size[1] <= tongues[0]!.size[1]),
        tongues.every(
          ({ colour, tip }) =>
            tip === FLAMES[FLAMES.length - 1] &&
            colour !== tip &&
            (FLAMES as readonly string[]).includes(colour)
        ),
        tongues.every(
          ({ lean, size }) =>
            lean !== undefined && Math.hypot(...lean) <= size[0] / 2
        ),
        new Set(tongues.map(({ lean }) => lean!.join())).size,
      ],
      [TONGUES.length, 0, 1, true, true, true, TONGUES.length]
    );
  }

  // A roof right behind its middle, so near its units that its column would come into their room (its smoke, here):
  //  passed over, for the ground behind its plaza.
  expect(
    'a city in civil disorder: a roof whose column would come into its units’ room is passed over',
    disorderPieces({
      centre,
      units,
      roofs: [
        {
          at: [centre[0], centre[1] - 0.01],
          width: 0.05,
          eaves: 0.18,
          peak: 0.2,
        },
      ],
      seed: 1,
      columns: 1,
      ground: () => ground,
    })
      .filter(middle)
      .map(({ at: [, , v] }) => Math.round((centre[1] - v) * 1e6) / 1e6),
    [DISORDER.behindPlaza]
  );

  // A road built into a city in disorder, clearing a street through some of its lots and taking others in their place,
  //  the row lining the new street among them, near the middle: of the houses burning that are left standing, most
  //  keep their fire (nine in ten, near enough), unless a lot taken ranks ahead, and each that does keeps its column
  //  just as it was.
  const burningIn = (
      seed: number,
      size: number,
      ways: readonly (readonly [number, number])[]
    ) => {
      const { lots } = sprawl(place, planFor(seed, size, ways), units),
        pieces = disorderPieces({
          centre,
          units,
          roofs: lots.map(roofOf),
          seed,
          columns: disorderColumns(size),
          ground: () => ground,
        }),
        spot = ([u, v]: readonly [number, number]) =>
          `${u.toFixed(9)},${v.toFixed(9)}`,
        // Each burning house's column, by where it stands: its first piece, its fire's middle tongue.
        burning = new Map<string, string>();

      for (let column = 0; column * perColumn < pieces.length; column++) {
        const first = pieces[column * perColumn]!,
          at = [first.at[0], first.at[2]] as const;

        burning.set(
          spot(at),
          JSON.stringify(
            pieces.slice(column * perColumn, (column + 1) * perColumn)
          )
        );
      }

      return { standing: new Set(lots.map((lot) => spot(lot.at))), burning };
    },
    roadsBuilt: (readonly (readonly [number, number])[])[][] = [
      [[], [east]],
      [[east], [east, north]],
      [[north], [north, west]],
    ];
  let left = 0,
    kept = 0,
    changed = 0;

  for (let seed = 1; seed <= 40; seed++) {
    [3, 4, 6, 8, 12, 20].forEach((size) =>
      roadsBuilt.forEach(([before, after]) => {
        const was = burningIn(seed, size, before!),
          is = burningIn(seed, size, after!);

        was.burning.forEach((column, at) => {
          if (is.standing.has(at)) {
            left++;

            if (is.burning.has(at)) {
              kept++;
              changed += is.burning.get(at) === column ? 0 : 1;
            }
          }
        });
      })
    );
  }

  expect(
    'a city in civil disorder: of the houses burning left standing as a road’s built, more than four in five keep their fire, each its column just as it was',
    [left > 500, kept >= left * 0.85, changed],
    [true, true, 0]
  );
}

// A city celebrating, 30 seeds of it at 8 sizes, with streets out 4 sets of ways and the sea north or west, or none:
//  its flags on its own roofs, each pole rising from a roof's peak at its middle, its pennant out from the pole's top
//  along the city's one wind, within 50° of east or west, from either side, clear of every other roof (as the roof's
//  square, turned as it faces, or under the pennant), of its units' room and of every other flag; every colour flown;
//  as many as its size has at most, and here, every one of them; the same for the same city, and another another;
//  none when it isn't celebrating.
{
  const place = squareAt(5, 5),
    centre = place.centre,
    units = inFrontOf(centre),
    ground = 0.02,
    // A roof as the overlay lays it, in the era being swept (`eras.ts`).
    roofOf = (lot: Lot) => roofIn(lot, era, ground),
    // How far a point is from a lot's square, along the ground, turned as it faces: 0 within.
    fromSquare = ({ at: [lu, lv], width, facing }: Lot, u: number, v: number) =>
      Math.hypot(
        Math.max(
          0,
          Math.abs((u - lu) * Math.cos(facing) - (v - lv) * Math.sin(facing)) -
            width / 2
        ),
        Math.max(
          0,
          Math.abs((u - lu) * Math.sin(facing) + (v - lv) * Math.cos(facing)) -
            width / 2
        )
      ),
    piecesOf = (
      seed: number,
      size: number,
      ways: readonly (readonly [number, number])[],
      sea: readonly (readonly [number, number])[]
    ) => {
      const flags = flagsFor(size),
        plan = planFor(seed, size, ways, sea, 0, flags),
        { lots } = sprawl(place, plan, units);

      return {
        plan,
        flags,
        lots,
        pieces: celebrationPieces({
          centre,
          units,
          roofs: lots.map(roofOf),
          seed,
          flags,
        }),
      };
    },
    // How far a point is from the segment from `a` to `b`, along the ground.
    toSegment = (
      [pu, pv]: readonly [number, number],
      [au, av]: readonly [number, number],
      [bu, bv]: readonly [number, number]
    ) => {
      const du = bu - au,
        dv = bv - av,
        along = Math.max(
          0,
          Math.min(1, ((pu - au) * du + (pv - av) * dv) / (du * du + dv * dv))
        );

      return Math.hypot(pu - (au + du * along), pv - (av + dv * along));
    },
    // Which side each city's wind blows from, and every pennant's colour, over them all.
    sides = new Set<string>(),
    colours = new Set<string>(),
    wrong: string[] = [];
  let cities = 0,
    flown = 0,
    wanted = 0,
    none = 0,
    era: Era | undefined;

  // With no era, 30 seeds; in each era, its own buildings' heights, 8.
  for (const sweep of [undefined, ...ERAS])
    for (let seed = 1; seed <= (sweep ? 8 : 30); seed++) {
      era = sweep;
      [1, 2, 3, 4, 6, 8, 12, 20].forEach((size) =>
        [[], [east], [north, south], [east, north, west, south]].forEach(
          (ways) =>
            [[], [north], [west]].forEach((sea) => {
              const { plan, flags, lots, pieces } = piecesOf(
                  seed,
                  size,
                  ways,
                  sea
                ),
                poles = pieces.filter(({ kind }) => kind === 'pole'),
                pennants = pieces.filter(({ kind }) => kind === 'pennant'),
                name = `${era ?? 'none'} ${seed} ${size} ${ways.join(
                  '|'
                )} ${sea.join('|')}`,
                winds = new Set<string>();

              cities++;
              flown += poles.length;
              wanted += flags;
              none += poles.length === 0 ? 1 : 0;

              if (
                plan.celebration !== flags ||
                poles.length !== pennants.length ||
                poles.length > flags
              ) {
                wrong.push(`${name}: ${poles.length} of ${flags} flags`);
              }

              poles.forEach((pole: CelebrationPiece, index) => {
                const pennant = pennants[index]!,
                  lot = lots.find(
                    ({ at: [lu, lv] }) =>
                      Math.hypot(lu - pole.at[0], lv - pole.at[2]) < 1e-9
                  ),
                  top = pole.at[1] + pole.size[1] / 2,
                  du = pennant.at[0] - pole.at[0],
                  dv = pennant.at[2] - pole.at[2],
                  low = pennant.at[1] - pennant.size[1] / 2;

                winds.add(Math.atan2(dv, du).toFixed(9));

                if (
                  lot === undefined ||
                  Math.abs(pole.at[1] - pole.size[1] / 2 - roofOf(lot).peak) >
                    1e-9 ||
                  Math.abs(pole.size[1] - CELEBRATION.pole) > 1e-9 ||
                  Math.abs(pennant.at[1] + pennant.size[1] / 2 - top) > 1e-9 ||
                  Math.abs(Math.hypot(du, dv) * 2 - pennant.size[0]) > 1e-9 ||
                  Math.abs(Math.sin((pennant.turn + Math.atan2(dv, du)) / 2)) >
                    1e-9
                ) {
                  wrong.push(`${name}: flag ${index} off its roof or pole`);

                  return;
                }

                [0, 0.25, 0.5, 0.75, 1].forEach((along) => {
                  const pu = pole.at[0] + du * 2 * along,
                    pv = pole.at[2] + dv * 2 * along;

                  if (
                    Math.hypot(pu - units[0], pv - units[1]) <
                    DISORDER_ROOM - 1e-9
                  ) {
                    wrong.push(`${name}: flag ${index} in its units' room`);
                  }

                  if (
                    lots.some(
                      (other) =>
                        other !== lot &&
                        fromSquare(other, pu, pv) <= 0 &&
                        low < roofOf(other).peak
                    )
                  ) {
                    wrong.push(`${name}: flag ${index} in a roof`);
                  }
                });
              });

              if (winds.size > 1) {
                wrong.push(`${name}: ${winds.size} winds`);
              }

              // Its wind within 50° of east or west, and its flags apart: each pennant from every other pole and
              //  pennant.
              pennants.forEach((pennant, index) => {
                const pole = poles[index]!,
                  wind = Math.atan2(
                    pennant.at[2] - pole.at[2],
                    pennant.at[0] - pole.at[0]
                  ),
                  from: [number, number] = [pole.at[0], pole.at[2]],
                  tip: [number, number] = [
                    pole.at[0] + (pennant.at[0] - pole.at[0]) * 2,
                    pole.at[2] + (pennant.at[2] - pole.at[2]) * 2,
                  ];

                sides.add(Math.cos(wind) > 0 ? 'east' : 'west');
                colours.add(pennant.colour);

                if (
                  Math.abs(Math.cos(wind)) <
                  Math.cos(CELEBRATION.windFromEastWest) - 1e-9
                ) {
                  wrong.push(`${name}: its wind ${wind}`);
                }

                pennants.forEach((other, at) => {
                  const otherPole = poles[at]!,
                    otherFrom: [number, number] = [
                      otherPole.at[0],
                      otherPole.at[2],
                    ],
                    otherTip: [number, number] = [
                      otherPole.at[0] + (other.at[0] - otherPole.at[0]) * 2,
                      otherPole.at[2] + (other.at[2] - otherPole.at[2]) * 2,
                    ];

                  if (
                    at !== index &&
                    Math.min(
                      toSegment(otherFrom, from, tip),
                      toSegment(otherTip, from, tip),
                      toSegment(from, otherFrom, otherTip),
                      toSegment(tip, otherFrom, otherTip)
                    ) <
                      CELEBRATION.apart - 1e-9
                  ) {
                    wrong.push(`${name}: flags ${index} and ${at} together`);
                  }
                });
              });
            })
        )
      );
    }

  const same = (seed: number) =>
    JSON.stringify(piecesOf(seed, 9, [east], []).pieces);

  expect(
    'a city celebrating: its flags on its own roofs, each pole rising from a roof’s peak, its pennant from the pole’s top along one wind near east or west, clear of every other roof, of its units’ room and of every other flag; winds both ways and every colour; as many as its size has at most, and here every one; the same for the same city, and another another; none when it isn’t',
    [
      [1, 2, 3, 4, 8, 12, 20].map(flagsFor),
      wrong.slice(0, 3),
      // Over all of them, none with no flag, and every one with as many as its size has; winds from both sides, and
      //  every colour.
      none,
      flown === wanted,
      sides.size,
      colours.size,
      same(5) === same(5),
      same(5) !== same(6),
      celebrationPieces({
        centre,
        units,
        roofs: piecesOf(5, 9, [east], []).lots.map(roofOf),
        seed: 5,
        flags: 0,
      }),
      planFor(5, 9, [east], [], 0, 0).celebration,
    ],
    [[2, 2, 3, 3, 5, 7, 8], [], 0, true, 2, 5, true, true, [], undefined]
  );
}

// What stands among a city's roofs and flies no flag, as a capital's palace: a roof whose pennant would cross it, lower
//  than its top, flies none, whichever way the wind blows, where without it, it would.
{
  const roof = { at: [0.5, 0.3] as const, width: 0.05, eaves: 0.1, peak: 0.12 },
    // Tall, and as wide round the roof as a pennant reaches, every way.
    tower = { at: [0.5, 0.3] as const, width: 0.2, eaves: 0.5, peak: 0.6 },
    flown = (among: (typeof tower)[]) =>
      [1, 2, 3, 4, 5, 6, 7, 8].map(
        (seed) =>
          celebrationPieces({
            centre: [0.5, 0.5],
            units: [0.5, 0.76],
            roofs: [roof],
            among,
            seed,
            flags: 1,
          }).length > 0
      );

  expect(
    'a roof whose pennant would cross what stands among the roofs, lower than its top, flies no flag; without it, it does',
    [flown([tower]), flown([])],
    [
      [false, false, false, false, false, false, false, false],
      [true, true, true, true, true, true, true, true],
    ]
  );
}

// What stands on a roof, its chimneys' pots, reaches over its peak (`Roof#crown`, #1621): a pennant that would fly
//  lower than a chimney beside it, its neighbour's or its own, flies none, and smoke that would rise into one doesn't
//  burn there, its city's fire on the ground behind its plaza instead, where its smoke clears them, or nowhere; where
//  the chimneys reach no higher than the peak, both do as they did.
{
  const roof = { at: [0.5, 0.3] as const, width: 0.05, eaves: 0.1, peak: 0.12 },
    // Beside it, near enough for its pennant and its smoke to pass over, and lower than both.
    neighbour = {
      at: [0.56, 0.3] as const,
      width: 0.1,
      eaves: 0.1,
      peak: 0.12,
    },
    tall = 0.6,
    // Tall enough to stand in the way of smoke from a roof beside it, not of smoke from the ground behind the plaza.
    chimneyed = 0.35,
    flown = (roofs: Roof[]) =>
      [1, 2, 3, 4, 5, 6, 7, 8].map(
        (seed) =>
          celebrationPieces({
            centre: [0.5, 0.5],
            units: [0.5, 0.76],
            roofs,
            seed,
            flags: 1,
          }).length > 0
      ),
    // How far behind the city's middle its fire burns: on a roof, 0.5, or on the ground behind its plaza, 0.2; and
    //  whether any of its smoke reaches into a roof under its crown.
    burnt = (roofs: Roof[]) =>
      [1, 2, 3, 4].map((seed) => {
        const pieces = disorderPieces({
          centre: [0.5, 0.8],
          units: [0.5, 1.06],
          roofs,
          seed,
          columns: 1,
          ground: () => 0.1,
        });

        return [
          ...pieces
            .filter(middle)
            // Where its fire is, by its middle tongue: to the nearest hundredth.
            .map(({ at }) => Number((0.8 - at[2]).toFixed(2)))
            .filter((each, index, all) => all.indexOf(each) === index),
          pieces.some(
            ({ kind, at, size }) =>
              kind === 'smoke' &&
              roofs.some(
                (roof) =>
                  Math.hypot(at[0] - roof.at[0], at[2] - roof.at[1]) <
                    size[0] / 2 + roof.width * Math.SQRT1_2 &&
                  at[1] - size[1] / 2 < (roof.crown ?? roof.peak)
              )
          ),
        ];
      });

  expect(
    'a pennant lower than a chimney beside it, its neighbour’s or its own, flies no flag, and smoke that would rise into one burns on the ground behind the plaza instead; chimneys no higher than the peak change neither',
    [
      flown([roof, { ...neighbour, crown: tall }]),
      flown([{ ...roof, crown: tall }]),
      flown([roof, { ...neighbour, crown: neighbour.peak }]).every(Boolean),
      burnt([roof, { ...neighbour, crown: chimneyed }]),
      burnt([roof, { ...neighbour, crown: neighbour.peak }]),
      // So tall and wide no smoke anywhere behind the plaza clears it, nor to either side: no fire at all.
      burnt([roof, { ...neighbour, width: 0.4, crown: 5 }]),
    ],
    [
      [false, false, false, false, false, false, false, false],
      [false, false, false, false, false, false, false, false],
      true,
      [
        [0.2, false],
        [0.2, false],
        [0.2, false],
        [0.2, false],
      ],
      [
        [0.5, false],
        [0.5, false],
        [0.5, false],
        [0.5, false],
      ],
      [[false], [false], [false], [false]],
    ]
  );
}

// With no roof to burn on, a city in disorder burns on the ground behind its plaza, 0.2 behind its middle; or further
//  back, 0.28 or 0.36, where what stands among its roofs (a palace, which doesn't burn) is there; or to one side of
//  that line, east first, where they take all of it; or not at all where there's nowhere.
{
  const behind = (among: { at: [number, number]; width: number }[]) =>
    disorderPieces({
      centre: [0.5, 0.5],
      units: [0.5, 0.76],
      roofs: [],
      among: among.map(({ at, width }) => ({
        at,
        width,
        eaves: 0.3,
        peak: 0.4,
      })),
      seed: 3,
      columns: 1,
      ground: () => 0.1,
    })
      .filter(middle)
      // Where its fire is, by its middle tongue: how far behind the middle, and how far east of it where it's aside.
      .map(({ at }) => {
        const aside = Number((at[0] - 0.5).toFixed(6)),
          back = Number((0.5 - at[2]).toFixed(6));

        return aside === 0 ? back : `${back} back, ${aside} east`;
      })
      .filter((each, index, all) => all.indexOf(each) === index);

  expect(
    'with no roof to burn on, a fire on the ground behind the plaza, or further back where a palace is, or to one side where a palace and a factory take all of that, or none',
    [
      behind([]),
      behind([{ at: [0.5, 0.31], width: 0.06 }]),
      behind([{ at: [0.5, 0.2], width: 0.4 }]),
      // A palace and a factory behind it, taking all of the line due north between them: to the east of it (#1445);
      //  and with a temple there, to the west.
      behind([
        { at: [0.5, 0.31], width: 0.06 },
        { at: [0.5, 0.18], width: 0.12 },
      ]),
      behind([
        { at: [0.5, 0.31], width: 0.06 },
        { at: [0.5, 0.18], width: 0.12 },
        { at: [0.6, 0.3], width: 0.06 },
      ]),
    ],
    [
      [DISORDER.behindPlaza],
      [0.28],
      [],
      ['0.2 back, 0.16 east'],
      ['0.2 back, -0.16 east'],
    ]
  );
}

// Where a capital's palace stands, on the square grid: as near the middle as there's room, and then as near north,
//  trying east before west, facing the middle. With no streets, on the first ring due north; with one north, a ring out
//  and five thirty-seconds of a turn east; with them north-east and north-west, two rings out, due north, between
//  them; and with one every way, on the last ring, two thirty-seconds east.
{
  const place = squareAt(5, 5),
    [u, v] = place.centre,
    inFront: Point = [u, v + IN_FRONT_OF_CITY],
    siteOf = (ways: [number, number][]) => {
      const site = sprawl(
          place,
          planFor(7, 8, ways, [], 0, 0, null, false, ['Palace']),
          inFront
        ).sites!.Palace!,
        [su, sv] = site.at;

      return [
        Number(Math.hypot(su - u, sv - v).toFixed(6)),
        Number(
          ((Math.atan2(sv - v, su - u) + Math.PI / 2) / (Math.PI / 16)).toFixed(
            6
          )
        ),
        Math.abs(site.facing - Math.atan2(u - su, v - sv)) < 1e-9,
      ];
    };

  expect(
    'a capital’s palace as near the middle as there’s room, then as near north, east before west, facing the middle: with no streets, one north, two either side of north, and every way',
    [
      siteOf([]),
      siteOf([[0, -1]]),
      siteOf([
        [1, -1],
        [-1, -1],
      ]),
      siteOf([
        [0, -1],
        [1, -1],
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [-1, -1],
      ]),
    ],
    [
      [0.124, 0, true],
      [0.144, 5, true],
      [0.164, 0, true],
      [0.324, 2, true],
    ]
  );
}

// Where a city's landmarks stand, on the square grid, with every one the map draws (`landmarks.ts`): each as near the
//  middle as there's room, then as near its heading, trying clockwise first, facing the middle, clear of those
//  before it. Its palace where it stands alone (above); its temple from the north-west and its marketplace from the
//  east, each as far round as there's room; and its factory from the north, no further round than east or west; its
//  library from the south-west and its colosseum from the south-east, each as far round as there's room; and its
//  cathedral from the north, as its factory is; its granary from the south and its university from the east, each as
//  far round as there's room; its barracks from the west, its courthouse from the north-east and its bank from the
//  south-east, likewise.
//  With streets, each is kept where it stands with none while they and those before it are clear of it (#1442): one
//  north moves five, and one north-east and one north-west nine. A street every way moves them all.
{
  const place = squareAt(5, 5),
    [u, v] = place.centre,
    inFront: Point = [u, v + IN_FRONT_OF_CITY],
    sitesOf = (ways: [number, number][]) =>
      Object.entries(
        sprawl(
          place,
          planFor(7, 8, ways, [], 0, 0, null, false, [...LANDMARKS]),
          inFront
        ).sites!
      ).map(([landmark, site]) => {
        const [su, sv] = site!.at;

        return [
          landmark,
          Number(Math.hypot(su - u, sv - v).toFixed(6)),
          Number(
            (
              (Math.atan2(sv - v, su - u) + Math.PI / 2) /
              (Math.PI / 16)
            ).toFixed(6)
          ),
          Math.abs(site!.facing - Math.atan2(u - su, v - sv)) < 1e-9,
        ];
      });

  expect(
    'a city’s landmarks each as near the middle as there’s room, then as near its heading, clockwise first, facing the middle, clear of those before it: with no streets, one north, two either side of north, and every way',
    [
      sitesOf([]),
      sitesOf([[0, -1]]),
      sitesOf([
        [1, -1],
        [-1, -1],
      ]),
      sitesOf([
        [0, -1],
        [1, -1],
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [-1, -1],
      ]),
    ],
    [
      [
        ['Palace', 0.124, 0, true],
        ['Temple', 0.154, -6, true],
        ['Marketplace', 0.164, 7, true],
        ['Factory', 0.234, 0, true],
        ['Library', 0.179, 4, true],
        ['Colosseum', 0.234, -3, true],
        ['Cathedral', 0.259, 3, true],
        ['Granary', 0.0915, 7, true],
        ['University', 0.219, 23, true],
        ['Barracks', 0.2365, -7, true],
        ['Courthouse', 0.239, 5, true],
        ['Bank', 0.2365, 9, true],
      ],
      [
        ['Palace', 0.144, 5, true],
        ['Temple', 0.154, -6, true],
        ['Marketplace', 0.264, 7, true],
        ['Factory', 0.314, 5, true],
        ['Library', 0.239, -5, true],
        ['Colosseum', 0.234, -3, true],
        ['Cathedral', 0.259, 3, true],
        ['Granary', 0.0915, -6, true],
        ['University', 0.219, 23, true],
        ['Barracks', 0.2365, -7, true],
        ['Courthouse', 0.239, 5, true],
        ['Bank', 0.2365, 9, true],
      ],
      [
        ['Palace', 0.164, 0, true],
        ['Temple', 0.174, 7, true],
        ['Marketplace', 0.284, 7, true],
        ['Factory', 0.274, 0, true],
        ['Library', 0.119, -7, true],
        ['Colosseum', 0.294, 23, true],
        ['Cathedral', 0.279, 2, true],
        ['Granary', 0.0915, 0, true],
        ['University', 0.219, 23, true],
        ['Barracks', 0.2365, -7, true],
        ['Courthouse', 0.179, -6, true],
        ['Bank', 0.2365, 9, true],
      ],
      [
        ['Palace', 0.324, 2, true],
        ['Temple', 0.234, -2, true],
        ['Marketplace', 0.244, 6, true],
        ['Factory', 0.254, -6, true],
        ['Library', 0.179, -6, true],
        ['Colosseum', 0.314, 10, true],
        ['Cathedral', 0.199, 2, true],
        ['Granary', 0.1515, 6, true],
        ['University', 0.299, 22, true],
        ['Barracks', 0.3165, -2, true],
        ['Courthouse', 0.159, -2, true],
        ['Bank', 0.3365, 7, true],
      ],
    ]
  );
}

// A road built into a city moves only the landmarks in its way, and those one of them, moved, is then in the way of
//  (#1442): on the square grid, with a street north, the palace and the factory behind it, which it runs through,
//  and the marketplace, the library and the granary; the other seven stand where they did with no streets. With one
//  north-east and one north-west, nine, the university, the barracks and the bank staying. And the same whichever of
//  them the city has, and whatever order its ways are given in.
{
  const place = squareAt(5, 5),
    [, v] = place.centre,
    inFront: Point = [place.centre[0], v + IN_FRONT_OF_CITY],
    sitesOf = (ways: [number, number][], has: readonly string[]) =>
      (sprawl(
        place,
        planFor(7, 8, ways, [], 0, 0, null, false, [...has] as never),
        inFront
      ).sites ?? {}) as { [landmark: string]: unknown },
    none = sitesOf([], LANDMARKS),
    north = sitesOf([[0, -1]], LANDMARKS),
    two: [number, number][] = [
      [1, -1],
      [-1, -1],
    ],
    both = sitesOf(two, LANDMARKS);

  expect(
    'a street north moves only the palace and factory in its way and the three they push aside; streets north-east and north-west move nine; a city with one of its landmarks has it where one with all has; the order of its ways changes nothing',
    [
      LANDMARKS.filter(
        (landmark) =>
          JSON.stringify(north[landmark]) !== JSON.stringify(none[landmark])
      ),
      LANDMARKS.filter(
        (landmark) =>
          JSON.stringify(both[landmark]) === JSON.stringify(none[landmark])
      ),
      LANDMARKS.filter(
        (landmark) =>
          JSON.stringify(sitesOf([[0, -1]], [landmark])[landmark]) !==
          JSON.stringify(north[landmark])
      ),
      JSON.stringify(sitesOf([...two].reverse(), LANDMARKS)) ===
        JSON.stringify(both),
    ],
    [
      ['Palace', 'Marketplace', 'Factory', 'Library', 'Granary'],
      ['University', 'Barracks', 'Bank'],
      [],
      true,
    ]
  );
}

// A game's plugin's buildings drawn as landmarks (`pluginLandmarksOf`, `landmarkLooks` on the page): found room for
//  after every built-in one, so none of those moves for them, whichever the city has; each on the footing of the one
//  it's like, scaled, clear of every built-in one's site, whether the city has it or not, and of those of its plugin's
//  before it, in their names' order; the same where the city has only some of the built-in ones, or none; and asking
//  for them leaves what's found for the built-in ones, which every city on the square shares, as it was.
{
  const place = squareAt(5, 5),
    [, v] = place.centre,
    inFront: Point = [place.centre[0], v + IN_FRONT_OF_CITY],
    shrine = { name: 'Shrine', like: 'Temple', scale: 0.6 } as const,
    altar = { name: 'Altar', like: 'Library', scale: 0.5 } as const,
    plugins = [altar, shrine],
    layoutOf = (
      on: SprawlPlace,
      has: readonly Landmark[],
      theirs: readonly (typeof shrine | typeof altar)[]
    ) =>
      sprawl(
        on,
        planFor(
          7,
          8,
          [[0, -1]],
          [],
          0,
          0,
          null,
          false,
          has,
          false,
          null,
          null,
          theirs
        ),
        inFront
      ),
    fresh = layoutOf(squareAt(5, 5), LANDMARKS, []),
    // Asked first, on a square nothing's been found for yet, with only some of the built-in ones.
    first = layoutOf(squareAt(5, 5), ['Temple', 'Granary'], plugins),
    every = layoutOf(place, LANDMARKS, plugins),
    some = layoutOf(place, ['Temple', 'Granary'], plugins),
    none = layoutOf(place, [], plugins),
    sites = every.sites ?? {},
    theirs = every.pluginSites ?? {},
    clear = (a: { [name: string]: Site }, b: { [name: string]: Site }) =>
      Object.values(a).every((site) =>
        Object.values(b).every(
          (other) =>
            site === other ||
            apart(siteFootprint(site), siteFootprint(other), 0)
        )
      );

  lookUpPluginLandmarks((type) =>
    type === 'Shrine'
      ? { like: 'Temple', scale: 0.6 }
      : type === 'Altar'
      ? { like: 'Library', scale: 0.5 }
      : undefined
  );

  const named = pluginLandmarksOf([
    'Temple',
    'Shrine',
    'Granary',
    'Altar',
    'Shrine',
  ]).map(({ name }) => name);

  lookUpPluginLandmarks(() => undefined);

  expect(
    "a plugin's landmarks found room for after every built-in one, which stay where they were; on their footings scaled; clear of every built-in one and each other; the same with some built-in ones or none; in their names' order",
    [
      JSON.stringify(every.sites) === JSON.stringify(fresh.sites),
      JSON.stringify(some.sites) ===
        JSON.stringify({ Temple: sites.Temple, Granary: sites.Granary }),
      Object.keys(theirs),
      Object.values(theirs).map(({ width, depth }) => [
        Number(width.toFixed(4)),
        Number(depth.toFixed(4)),
      ]),
      clear(theirs, sites as { [name: string]: Site }) && clear(theirs, theirs),
      JSON.stringify(first) === JSON.stringify(some) &&
        JSON.stringify(some.pluginSites) === JSON.stringify(theirs) &&
        JSON.stringify(none.pluginSites) === JSON.stringify(theirs),
      JSON.stringify(layoutOf(place, LANDMARKS, []).sites) ===
        JSON.stringify(fresh.sites) &&
        layoutOf(place, LANDMARKS, []).pluginSites === undefined,
      named,
      landmarksOf(['Temple', 'Shrine', 'Granary']),
    ],
    [
      true,
      true,
      ['Altar', 'Shrine'],
      [
        [
          Number((FOOTINGS.Library.width * 0.5).toFixed(4)),
          Number((FOOTINGS.Library.depth * 0.5).toFixed(4)),
        ],
        [
          Number((FOOTINGS.Temple.width * 0.6).toFixed(4)),
          Number((FOOTINGS.Temple.depth * 0.6).toFixed(4)),
        ],
      ],
      true,
      true,
      true,
      ['Altar', 'Shrine'],
      ['Temple', 'Granary'],
    ]
  );
}

// A palace, a factory and a cathedral stand behind the middle or nowhere, a temple, a marketplace, a library and a
//  colosseum as far round as there's room (`FOOTINGS`): on a square whose half behind the middle isn't the city's, its
//  units' spot moved off behind it, so the half in front has room for more than two, the temple, the marketplace, the
//  library and the colosseum in front of it, and no palace, factory or cathedral.
{
  const place = squareAt(5, 5),
    [u, v] = place.centre,
    inFront: Point = [u, v - 0.3],
    southern: SprawlPlace = {
      ...place,
      owns: (pu, pv) => place.owns(pu, pv) && pv > v,
    },
    { sites = {} } = sprawl(
      southern,
      planFor(7, 8, [], [], 0, 0, null, false, [...LANDMARKS]),
      inFront
    );

  expect(
    'a palace, a factory and a cathedral behind the middle or nowhere, the others as far round as there’s room: with only the half of its square in front of the middle its own',
    [Object.keys(sites), Object.values(sites).every((site) => site!.at[1] > v)],
    [
      [
        'Temple',
        'Marketplace',
        'Library',
        'Colosseum',
        'Granary',
        'University',
        'Barracks',
        'Courthouse',
        'Bank',
      ],
      true,
    ]
  );
}

// A city's landmarks (`landmarks.ts`), every one the map draws, on the square, diamond and hex grids, on four rows:
//  with any streets, each has room, a palace and a factory behind its middle, and the factory's chimneys too. With no
//  streets, one, two, four and every way out, three cities each, at sizes 1, 8 and 20: each stands on the city's
//  square, inside its walls, as wide and deep as its footing says, facing its middle, clear of its plaza, its streets,
//  its units and every other landmark; no house stands on one; and the plain city's houses at its size, but those in
//  their way, all still stand, so a city that builds one, or loses it, keeps the rest where they were. At size 1, all
//  five. And at size 8, with each of the sixteen sets of them a city can have, each it has stands where it does with
//  all of them, so none moves as another's built or lost, and its houses are the plain city's, clear of those it has,
//  none moved but those in their way.
{
  const faults: string[] = [],
    // How far a point is from the shape round `corners`, in order round it: none inside it. Worked out here, not by the
    //  sprawl's own `fromSite`, so a fault in that can't hide itself.
    fromCorners = ([pu, pv]: Point, corners: Point[]): number => {
      const crosses = corners.map((a, index) => {
        const b = corners[(index + 1) % corners.length]!;

        return (b[0] - a[0]) * (pv - a[1]) - (b[1] - a[1]) * (pu - a[0]);
      });

      return crosses.every((cross) => cross >= 0) ||
        crosses.every((cross) => cross <= 0)
        ? 0
        : Math.min(
            ...corners.map((a, index) =>
              fromSegment([pu, pv], a, corners[(index + 1) % corners.length]!)
            )
          );
    };

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      const size = 12,
        world = new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width: size,
          height: size,
          topologyId,
          tiles: Array.from({ length: size * size }, (_, index) => ({
            x: index % size,
            y: Math.floor(index / size),
            terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
            improvements: [],
            units: [],
            city: null,
          })) as never,
        }),
        topology = world.topology(),
        { layout } = new Land(world);

      [4, 5, 6, 7].forEach((y) => {
        const x = 5,
          [u, v] = layout.centre(x, y),
          // The square, made afresh: what's found for one is kept with it (`sitesFor`), so one made anew is found
          //  room for from nothing.
          placed = (): SprawlPlace => ({
            centre: [u, v],
            toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
            owns: (pu, pv) => {
              const [tx, ty] = layout.tileAt(pu, pv);

              return tx === x && ty === y;
            },
          }),
          place = placed(),
          inFront: Point = [u, v + IN_FRONT_OF_CITY],
          all = topology
            .directions()
            .map((direction) => topology.offset(direction, x, y));

        // Whichever it has, and however it came by them, each stands where it does with all of them: with six of
        //  its sets of streets, a city asked about with each alone, on a square made afresh each time; one that builds
        //  them one after another, on a square kept; and one with every other of the first half of them, then all.
        //  None has anything kept from the city with all of them, on its own square.
        for (
          let mask = 0;
          mask < 1 << all.length;
          mask += Math.ceil((1 << all.length) / 6)
        ) {
          const sitesOn = (on: SprawlPlace, some: readonly Landmark[]) =>
              sprawl(
                on,
                planFor(
                  1,
                  1,
                  all.filter((_, bit) => mask & (1 << bit)),
                  [],
                  0,
                  0,
                  null,
                  false,
                  [...some]
                ),
                inFront
              ).sites ?? {},
            every = sitesOn(placed(), LANDMARKS),
            growing = placed(),
            mixed = placed(),
            alternate = LANDMARKS.filter(
              (_, index) => index % 2 === 1 && index < LANDMARKS.length / 2
            ),
            only = (some: readonly Landmark[]) =>
              JSON.stringify(
                Object.fromEntries(
                  some.flatMap((landmark) =>
                    every[landmark] === undefined
                      ? []
                      : [[landmark, every[landmark]]]
                  )
                )
              );

          LANDMARKS.forEach((landmark, index) => {
            const upTo = LANDMARKS.slice(0, index + 1);

            if (
              JSON.stringify(sitesOn(placed(), [landmark])) !==
                only([landmark]) ||
              JSON.stringify(sitesOn(growing, upTo)) !== only(upTo)
            ) {
              faults.push(
                `${topologyId} row ${y}, streets ${mask}: its ${landmark} not where it stands with all of them, alone or built in turn`
              );
            }
          });

          if (
            JSON.stringify(sitesOn(mixed, alternate)) !== only(alternate) ||
            JSON.stringify(sitesOn(mixed, LANDMARKS)) !== only(LANDMARKS)
          ) {
            faults.push(
              `${topologyId} row ${y}, streets ${mask}: its landmarks not where they stand with all of them, some built first`
            );
          }
        }

        // Room for every one with any streets, a quay's among them: a site depends only on them, not on the city's
        //  seed or size.
        for (let mask = 0; mask < 1 << all.length; mask++) {
          const { sites = {} } = sprawl(
            place,
            planFor(
              1,
              1,
              all.filter((_, bit) => mask & (1 << bit)),
              [],
              0,
              0,
              null,
              false,
              [...LANDMARKS]
            ),
            inFront
          );

          LANDMARKS.filter((landmark) => sites[landmark] === undefined).forEach(
            (landmark) =>
              faults.push(
                `${topologyId} row ${y}, streets ${mask}: no room for its ${landmark}`
              )
          );

          // Behind the middle, a palace, seen past its units, and a factory and a cathedral, whose chimneys and spire
          //  tower over it; and the factory's chimneys too, at its back corners, either side.
          (['Palace', 'Factory', 'Cathedral'] as const).forEach((landmark) => {
            const site = sites[landmark];

            if (site !== undefined && site.at[1] > v + 1e-9) {
              faults.push(
                `${topologyId} row ${y}, streets ${mask}: its ${landmark} in front of the middle`
              );
            }
          });

          const factory = sites.Factory;

          if (
            factory !== undefined &&
            [-1, 1].some(
              (side) =>
                factory.at[1] -
                  Math.sin(factory.facing) *
                    side *
                    factory.width *
                    CHIMNEY_OUT -
                  Math.cos(factory.facing) * factory.depth * CHIMNEY_BACK >
                v + 1e-9
            )
          ) {
            faults.push(
              `${topologyId} row ${y}, streets ${mask}: a chimney in front of the middle`
            );
          }
        }

        [0, 1, 2, 4, all.length].forEach((count) =>
          [1, 8, 20].forEach((citySize) =>
            [0, 1, 2].forEach((city) => {
              const seed = citySeed(`${topologyId} ${y} ${count} ${city}`),
                ways = all.slice(0, count),
                capital = sprawl(
                  place,
                  planFor(seed, citySize, ways, [], 0, 0, null, false, [
                    ...LANDMARKS,
                  ]),
                  inFront
                ),
                which = `${topologyId} row ${y}, ${count} ways, city ${city}, size ${citySize}`,
                plainAt = sprawl(place, planFor(seed, citySize, ways), inFront),
                kept = new Set(capital.lots.map(({ at }) => at.join(','))),
                everyCorners = LANDMARKS.flatMap((landmark) => {
                  const site = capital.sites?.[landmark];

                  return site === undefined ? [] : [siteFootprint(site)];
                });

              // The plain city's houses at its size, but those in its landmarks' way, all still stand.
              if (
                !plainAt.lots
                  .filter((lot) =>
                    everyCorners.every((corners) =>
                      apart(footprintOf(lot), corners, GAP)
                    )
                  )
                  .every((lot) => kept.has(lot.at.join(',')))
              ) {
                faults.push(`${which}: a house not in a landmark’s way moved`);
              }

              // At size 1, its five houses with the first seven, up to its cathedral; with the first nine, up to its
              //  university, as few as two where its streets leave every way and take most of the room, as before the
              //  rest came; with every one, no more, and as few as none, as no city so small has so many.
              if (citySize === 1) {
                const upTo = (last: Landmark) =>
                    sprawl(
                      place,
                      planFor(seed, citySize, ways, [], 0, 0, null, false, [
                        ...LANDMARKS.slice(0, LANDMARKS.indexOf(last) + 1),
                      ]),
                      inFront
                    ).lots.length,
                  seven = upTo('Cathedral'),
                  nine = upTo('University');

                if (
                  seven !== 5 ||
                  nine > 5 ||
                  nine < (count === all.length ? 2 : 5) ||
                  capital.lots.length > nine
                ) {
                  faults.push(
                    `${which}: ${seven} lots at size 1 with seven, ${nine} with nine, ${capital.lots.length} with every one`
                  );
                }
              }

              // Whichever it has, at size 8: each it has on the site it has with all of them, and no other; its houses
              //  clear of those it has, and every one of the plain city's at its size not in their way still standing.
              if (
                citySize === 8 &&
                LANDMARKS.every((landmark) => capital.sites?.[landmark])
              ) {
                // Every mix of the first seven, as before the rest came, and every mix of the rest with none or all
                //  of the first seven: every mix took too long.
                const first = (1 << (LANDMARKS.indexOf('Cathedral') + 1)) - 1,
                  rest = (1 << LANDMARKS.length) - 1 - first,
                  masks = new Set<number>();

                for (let mask = 0; mask < 1 << LANDMARKS.length; mask++) {
                  if (
                    (mask & rest) === 0 ||
                    (mask & first) === 0 ||
                    (mask & first) === first
                  ) {
                    masks.add(mask);
                  }
                }

                for (const mask of masks) {
                  const some = LANDMARKS.filter((_, bit) => mask & (1 << bit)),
                    laid = sprawl(
                      place,
                      planFor(
                        seed,
                        citySize,
                        ways,
                        [],
                        0,
                        0,
                        null,
                        false,
                        some
                      ),
                      inFront
                    ),
                    theirs = some.map((landmark) =>
                      siteFootprint(capital.sites![landmark]!)
                    ),
                    keptHere = new Set(laid.lots.map(({ at }) => at.join(',')));

                  [
                    JSON.stringify(laid.sites ?? {}) ===
                    JSON.stringify(
                      Object.fromEntries(
                        some.map((landmark) => [
                          landmark,
                          capital.sites![landmark],
                        ])
                      )
                    )
                      ? null
                      : 'not on the sites it has with all of them',
                    laid.lots.every((lot) =>
                      theirs.every((corners) =>
                        apart(footprintOf(lot), corners, GAP - 1e-9)
                      )
                    )
                      ? null
                      : 'a house on a landmark',
                    plainAt.lots
                      .filter((lot) =>
                        theirs.every((corners) =>
                          apart(footprintOf(lot), corners, GAP)
                        )
                      )
                      .every((lot) => keptHere.has(lot.at.join(',')))
                      ? null
                      : 'a house not in their way moved',
                  ]
                    .filter((fault) => fault !== null)
                    .forEach((fault) =>
                      faults.push(`${which}, with ${some.join('+')}: ${fault}`)
                    );
                }
              }

              LANDMARKS.forEach((landmark: Landmark) => {
                const site = capital.sites?.[landmark],
                  name = `${which}, its ${landmark}`;

                if (site === undefined) {
                  faults.push(`${name}: no room`);

                  return;
                }

                const corners = siteFootprint(site);

                [
                  site.width === FOOTINGS[landmark].width &&
                  site.depth === FOOTINGS[landmark].depth
                    ? null
                    : 'not its footing’s size',
                  // Its footprint's side nearest the middle, its front, as wide as it is, and those either side of it
                  //  as deep.
                  (() => {
                    const sides = corners.map((corner, index) => {
                        const next = corners[(index + 1) % 4]!;

                        return {
                          long: Math.hypot(
                            next[0] - corner[0],
                            next[1] - corner[1]
                          ),
                          off: Math.hypot(
                            (corner[0] + next[0]) / 2 - u,
                            (corner[1] + next[1]) / 2 - v
                          ),
                        };
                      }),
                      front = sides.indexOf(
                        sides.reduce((a, b) => (b.off < a.off ? b : a))
                      );

                    return Math.abs(sides[front]!.long - site.width) < 1e-9 &&
                      Math.abs(sides[(front + 1) % 4]!.long - site.depth) <
                        1e-9 &&
                      Math.abs(sides[(front + 3) % 4]!.long - site.depth) < 1e-9
                      ? null
                      : 'its footprint not as wide across its front and deep';
                  })(),
                  Math.abs(
                    site.facing - Math.atan2(u - site.at[0], v - site.at[1])
                  ) < 1e-9
                    ? null
                    : 'not facing the middle',
                  corners.every(
                    ([cu, cv]) =>
                      place.owns(cu, cv) &&
                      Math.hypot(cu - u, cv - v) <= SPRAWL_REACH - GAP + 1e-9
                  )
                    ? null
                    : 'off its square or through the walls',
                  fromCorners([u, v], corners) >= PLAZA + GAP - 1e-9
                    ? null
                    : 'on the plaza',
                  fromCorners(inFront, corners) >= UNIT_ROOM + GAP - 1e-9
                    ? null
                    : 'at the units’ feet',
                  capital.streets
                    .map(stripOf)
                    .every((strip) => apart(corners, strip, GAP - 1e-9))
                    ? null
                    : 'on a street',
                  capital.lots.every((lot) =>
                    apart(footprintOf(lot), corners, GAP - 1e-9)
                  )
                    ? null
                    : 'a house on it',
                  LANDMARKS.filter((other) => other !== landmark).every(
                    (other) => {
                      const otherSite = capital.sites?.[other];

                      return (
                        otherSite === undefined ||
                        apart(siteFootprint(otherSite), corners, GAP - 1e-9)
                      );
                    }
                  )
                    ? null
                    : 'on another landmark',
                ]
                  .filter((fault) => fault !== null)
                  .forEach((fault) => faults.push(`${name}: ${fault}`));
              });
            })
          )
        );
      });
    }
  );

  expect(
    'a city’s landmarks have room on every grid, however many streets: each on its square, inside its walls, as big as its footing, facing the middle, clear of the plaza, streets, units, houses and each other, a palace and a factory behind the middle, and the factory’s chimneys, the houses not in their way as they were',
    faults,
    []
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL sprawl: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS sprawl (${checks} checks)\n`);
