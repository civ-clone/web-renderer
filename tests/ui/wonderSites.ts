// Where your cities' Wonders stand on the 3D map (`overlay/wonders.ts`, docs/3d-renderer.md §7.6, plan 5.1): the
//  built-in set's table of their sites against the engine's Wonders; each on a square of its own among its city's, the
//  nearest that suits it, never on water but a `harbour`'s, never where the ground's taken, in an order that doesn't
//  hang on how a save lists them; the ground cleared where one stands; and, on every grid's land as it's laid, where
//  it's laid, the same however the map got there, and kept as the city grows.

import * as Civ1Wonders from '@civ-clone/civ1-wonder/Wonders';
import * as Civ2Wonders from '@civ-clone/civ2-wonder/Wonders';
import {
  WONDER_ORDER,
  WONDER_SITES,
  byWonderOrder,
  wonderSiteOf,
} from '@civ-clone/ui-models-builtin/wonders';
import {
  WONDER_FALLBACK,
  WONDER_LOOKS,
  WONDER_LOOK_FOOTING,
  wonderLookOf,
} from '@civ-clone/ui-models-builtin/wonderLooks';
import wonderSites, {
  WALL_REACH,
  WONDER_FOOTINGS,
  WonderCity,
  WonderClear,
  WonderGround,
  WonderPlace,
  siteGrid,
  suits,
  wallRuns,
  wonderSiteOn,
} from '@civ-clone/ui-map-3d/overlay/wonders';
import {
  GAP,
  UNIT_ROOM,
  WALKWAY,
  apart,
  channelStrip,
  fromFootprint,
  fromSite,
  siteFootprint,
  strip,
} from '@civ-clone/ui-map-3d/overlay/sprawl';
import overlayFor, {
  lookUpMarkedSpecials,
} from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  ModelManifest,
  readModelManifest,
  wondersOf,
} from '@civ-clone/ui-map-3d/models/modelSet';
import { DOCKS } from '@civ-clone/ui-map-3d/overlay/docks';
import {
  AQUEDUCT_SAMPLES,
  aqueductCourse,
  aqueductRuns,
  aqueductTops,
} from '@civ-clone/ui-map-3d/overlay/aqueducts';
import {
  WALL_STONE as GREAT_WALL_STONE,
  courseLength,
  wallCourse,
  wallEnd,
  wallGaps,
  wallJoint,
  wallLengths,
} from '@civ-clone/ui-map-3d/overlay/walls';
import {
  AQUEDUCT_STONE,
  AQUEDUCT_WATER,
  PLANT_NUMBERS,
  WONDER_TALL,
  WonderModel,
  FARMSTEAD_COLOURS,
  FIELD_COLOURS,
  GREAT_WALL_CLEAR,
  OverlayPlace,
  WALK_ROOM,
  layOverlay,
  soup,
  walksIn,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { IN_FRONT_OF_CITY } from '@civ-clone/ui-map-3d/markers/drawMarker';
import Land from '@civ-clone/ui-map-3d/Land';
import { lookUpPluginNaturalWonders } from '@civ-clone/ui-models-builtin/naturalWonders';
import { Stage } from '@civ-clone/ui-map-3d/stage';
import World from '@civ-clone/ui-client/lib/World';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';
import { Color, Euler, Vector3 } from 'three';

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

// A square of a city's, `ring` steps out: open land, unless `as` says otherwise.
const ground = (
    at: string,
    ring: number,
    as: Partial<WonderGround> = {}
  ): WonderGround => ({
    at,
    ring,
    land: true,
    sea: false,
    steep: false,
    taken: false,
    shore: false,
    quay: false,
    hill: false,
    river: false,
    special: false,
    ...as,
  }),
  sea = (at: string, ring: number, as: Partial<WonderGround> = {}) =>
    ground(at, ring, { land: false, sea: true, ...as }),
  cityOf = (
    wonders: string[],
    squares: WonderGround[],
    at = '0,0',
    seed = 1
  ): WonderCity => ({ at, seed, wonders, ground: squares }),
  // Where each Wonder stands, by its name: its square.
  byWonder = (placed: Map<string, WonderPlace>) =>
    Object.fromEntries(
      [...placed]
        .map(([at, { wonder }]) => [wonder, at] as const)
        .sort(([a], [b]) => (a < b ? -1 : 1))
    );

type Point = readonly [number, number];

// The convex hull of `points`, anticlockwise as `u` runs right and `v` down.
const hullOf = (points: readonly Point[]): Point[] => {
    const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
      cross = (o: Point, a: Point, b: Point) =>
        (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]),
      half = (list: Point[]) =>
        list.reduce<Point[]>((hull, point) => {
          while (
            hull.length >= 2 &&
            cross(hull[hull.length - 2]!, hull[hull.length - 1]!, point) <= 0
          ) {
            hull.pop();
          }

          hull.push(point);

          return hull;
        }, []),
      lower = half(sorted),
      upper = half([...sorted].reverse());

    return [...lower.slice(0, -1), ...upper.slice(0, -1)];
  },
  // How far inside each side of `hull` `point` is, the least of them: below 0 outside it.
  insideOf = (hull: readonly Point[], [u, v]: Point): number =>
    hull.length < 3
      ? -Infinity
      : Math.min(
          ...hull.map((a, index) => {
            const b = hull[(index + 1) % hull.length]!;

            return (
              ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) /
              Math.hypot(b[0] - a[0], b[1] - a[1])
            );
          })
        ),
  // Whether `point` is inside `hull` by `margin` from every side.
  insideBy = (hull: readonly Point[], point: Point, margin: number): boolean =>
    insideOf(hull, point) >= margin,
  // How far `p` is from the segment `a`–`b`.
  fromSegment = ([pu, pv]: Point, a: Point, b: Point): number => {
    const du = b[0] - a[0],
      dv = b[1] - a[1],
      length = du * du + dv * dv,
      t =
        length === 0
          ? 0
          : Math.max(
              0,
              Math.min(1, ((pu - a[0]) * du + (pv - a[1]) * dv) / length)
            );

    return Math.hypot(pu - a[0] - du * t, pv - a[1] - dv * t);
  },
  // How far `hull` is from the segment `a`–`b` (a point, where they're the same): none where they meet.
  hullFrom = (hull: readonly Point[], a: Point, b: Point): number => {
    const edges = hull.map((p, index): [Point, Point] => [
        p,
        hull[(index + 1) % hull.length]!,
      ]),
      crosses = (p: Point, q: Point, r: Point, s: Point): boolean => {
        const side = (o: Point, x: Point, y: Point) =>
          Math.sign(
            (x[0] - o[0]) * (y[1] - o[1]) - (x[1] - o[1]) * (y[0] - o[0])
          );

        return (
          side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)
        );
      };

    if (
      insideOf(hull, a) >= 0 ||
      insideOf(hull, b) >= 0 ||
      edges.some(([p, q]) => crosses(p, q, a, b))
    ) {
      return 0;
    }

    return Math.min(
      ...edges.flatMap(([p, q]) => [
        fromSegment(p, a, b),
        fromSegment(q, a, b),
        fromSegment(a, p, q),
        fromSegment(b, p, q),
      ])
    );
  };

// The built-in set's table: every Wonder Civ1 and Civ2 name, in Civ2's order, and none they don't.
{
  const names = new Set([
    ...Object.keys(Civ1Wonders),
    ...Object.keys(Civ2Wonders),
  ]);

  expect(
    'every Wonder Civ1 and Civ2 name has a site in the built-in set',
    [...names].filter((name) => WONDER_SITES[name] === undefined),
    []
  );
  expect(
    'the built-in set names no Wonder Civ1 and Civ2 don’t',
    WONDER_ORDER.filter((name) => !names.has(name)),
    []
  );
  expect(
    'Civ2’s 28, in its RULES.TXT order',
    [WONDER_ORDER.length, WONDER_ORDER[0], WONDER_ORDER[6], WONDER_ORDER[27]],
    [28, 'Pyramids', 'GreatWall', 'CureForCancer']
  );
  expect(
    'the coastal Wonders and the Great Wall',
    [
      'Colossus',
      'MagellansExpedition',
      'Lighthouse',
      'GreatWall',
      'Pyramids',
    ].map((name) => wonderSiteOf(name).kind),
    ['harbour', 'harbour', 'coast', 'line', 'land']
  );
  expect(
    'one the table doesn’t know stands on land, choosing after those it does, by name',
    [
      wonderSiteOf('TajMahal'),
      ['TajMahal', 'CureForCancer', 'Pyramids', 'AngkorWat'].sort(
        byWonderOrder
      ),
    ],
    [{ kind: 'land' }, ['Pyramids', 'CureForCancer', 'AngkorWat', 'TajMahal']]
  );
}

// What suits each site.
{
  const open = ground('a', 1),
    coast = ground('b', 1, { shore: true }),
    shore = sea('c', 1, { shore: true }),
    quay = sea('d', 1, { shore: true, quay: true }),
    open_sea = sea('e', 2),
    steep = ground('f', 1, { steep: true }),
    taken = ground('g', 1, { taken: true }),
    unseen = ground('h', 1, { land: false });

  expect(
    'land and the line on open land; the coast on land beside the sea; a harbour on the sea beside the land, not the quay’s',
    (['land', 'line', 'coast', 'harbour'] as const).map((kind) =>
      [open, coast, shore, quay, open_sea, steep, taken, unseen]
        .filter((square) => suits(kind, square))
        .map(({ at }) => at)
        .join('')
    ),
    ['ab', 'ab', 'b', 'c']
  );
}

// Choosing.
{
  const ring1 = [ground('1,0', 1), ground('0,1', 1)],
    ring2 = [ground('2,0', 2), ground('0,2', 2)];

  expect(
    'deterministic, and the same whichever order the cities, their Wonders and their squares come in',
    [
      byWonder(
        wonderSites([
          cityOf(['Pyramids', 'Oracle'], [...ring1, ...ring2]),
          cityOf(['GreatLibrary'], [ground('9,9', 1)], '8,8', 2),
        ])
      ),
      byWonder(
        wonderSites([
          cityOf(['GreatLibrary'], [ground('9,9', 1)], '8,8', 2),
          cityOf(['Oracle', 'Pyramids'], [...ring2, ...ring1].reverse()),
        ])
      ),
    ].map((placed) => JSON.stringify(placed)),
    Array(2).fill(
      JSON.stringify(
        byWonder(
          wonderSites([
            cityOf(['Pyramids', 'Oracle'], [...ring1, ...ring2]),
            cityOf(['GreatLibrary'], [ground('9,9', 1)], '8,8', 2),
          ])
        )
      )
    )
  );

  expect(
    'the nearest ring first, each Wonder a square of its own',
    Object.values(
      byWonder(
        wonderSites([cityOf(['Pyramids', 'Oracle'], [...ring2, ...ring1])])
      )
    ).sort(),
    ['0,1', '1,0']
  );

  expect(
    'the ground it prefers in its ring first, but not before a nearer ring',
    [
      byWonder(
        wonderSites([
          cityOf(
            ['Oracle'],
            [ground('1,0', 1), ground('0,1', 1, { hill: true })]
          ),
        ])
      ),
      byWonder(
        wonderSites([
          cityOf(
            ['Oracle'],
            [ground('1,0', 1), ground('2,0', 2, { hill: true })]
          ),
        ])
      ),
      byWonder(
        wonderSites([
          cityOf(
            ['HangingGardens'],
            [ground('1,0', 1), ground('0,1', 1, { river: true })]
          ),
        ])
      ),
    ],
    [{ Oracle: '0,1' }, { Oracle: '1,0' }, { HangingGardens: '0,1' }]
  );

  expect(
    'a special covered only where nothing else in its ring suits it',
    [
      byWonder(
        wonderSites([
          cityOf(
            ['Pyramids'],
            [ground('1,0', 1, { special: true }), ground('0,1', 1)]
          ),
        ])
      ),
      byWonder(
        wonderSites([
          cityOf(
            ['Pyramids'],
            [ground('1,0', 1, { special: true }), ground('2,0', 2)]
          ),
        ])
      ),
    ],
    [{ Pyramids: '0,1' }, { Pyramids: '1,0' }]
  );

  expect(
    'the Great Wall on the outer edge, on a hill there where it can',
    [
      byWonder(wonderSites([cityOf(['GreatWall'], [...ring1, ...ring2])])),
      byWonder(
        wonderSites([
          cityOf(
            ['GreatWall'],
            [...ring1, ground('2,0', 2), ground('0,2', 2, { hill: true })]
          ),
        ])
      ).GreatWall,
    ].map((placed) =>
      typeof placed === 'string'
        ? placed
        : ['2,0', '0,2'].includes(placed.GreatWall!)
    ),
    [true, '0,2']
  );

  expect(
    'a harbour on the sea beside the land, not its quay’s; else the coast; else any land; a coast else any land',
    [
      byWonder(
        wonderSites([
          cityOf(
            ['Colossus'],
            [
              ground('1,0', 1, { shore: true }),
              sea('0,1', 1, { shore: true, quay: true }),
              sea('2,1', 2, { shore: true }),
            ]
          ),
        ])
      ),
      [
        ...wonderSites([
          cityOf(
            ['Colossus'],
            [ground('1,0', 1), ground('0,1', 1, { shore: true })]
          ),
        ]),
      ].map(([at, { kind }]) => `${at} ${kind}`),
      [...wonderSites([cityOf(['Colossus'], [ground('1,0', 1)])])].map(
        ([at, { kind }]) => `${at} ${kind}`
      ),
      [...wonderSites([cityOf(['Lighthouse'], [ground('1,0', 1)])])].map(
        ([at, { kind }]) => `${at} ${kind}`
      ),
    ],
    [{ Colossus: '2,1' }, ['0,1 coast'], ['1,0 land'], ['1,0 land']]
  );

  expect(
    'more Wonders than squares: those that choose first have them, in the table’s order, whatever order the city lists them in',
    Object.keys(
      byWonder(
        wonderSites([
          cityOf(
            [
              'CureForCancer',
              'EiffelTower',
              'Pyramids',
              'GreatLibrary',
              'Oracle',
            ],
            [ground('1,0', 1), ground('0,1', 1), ground('2,0', 2)]
          ),
        ])
      )
    ),
    ['GreatLibrary', 'Oracle', 'Pyramids']
  );

  {
    const squares = [...ring1, ...ring2, ground('2,2', 2)],
      before = byWonder(
        wonderSites([cityOf(['Pyramids', 'GreatLibrary'], squares)])
      ),
      after = byWonder(
        wonderSites([
          cityOf(['Pyramids', 'GreatLibrary', 'CureForCancer'], squares),
        ])
      );

    expect(
      'a Wonder built later moves none of those built before it that choose first',
      [after.Pyramids, after.GreatLibrary],
      [before.Pyramids, before.GreatLibrary]
    );
  }

  expect(
    'cities sharing squares: each square one Wonder’s, the city with the lower seed choosing first',
    [
      ...wonderSites([
        cityOf(['Pyramids'], [ground('5,5', 1)], '4,4', 9),
        cityOf(['Oracle'], [ground('5,5', 1)], '6,6', 3),
      ]),
    ].map(([at, { city, wonder }]) => `${at} ${city} ${wonder}`),
    ['5,5 6,6 Oracle']
  );

  // A sweep: never on water but a harbour, never steep or taken, never two on a square, none on a square not its
  //  city's.
  {
    const faults: string[] = [],
      names = [...WONDER_ORDER, 'TajMahal'];
    let random = 7;
    const next = () => {
      random = (Math.imul(random, 1103515245) + 12345) >>> 0;

      return random / 4294967296;
    };

    for (let trial = 0; trial < 300; trial++) {
      const cities = Array.from(
        { length: 1 + Math.floor(next() * 3) },
        (_, c) =>
          cityOf(
            names.filter(() => next() < 0.3),
            Array.from({ length: 4 + Math.floor(next() * 16) }, (_, s) => {
              const wet = next() < 0.3;

              return ground(
                // Its own within its city; the same as another city's square of the same number, which it shares.
                `${s},0`,
                1 + Math.floor(next() * 2),
                {
                  land: !wet && next() < 0.95,
                  sea: wet,
                  steep: next() < 0.15,
                  taken: next() < 0.2,
                  shore: next() < 0.4,
                  quay: wet && next() < 0.3,
                  hill: next() < 0.2,
                  river: next() < 0.2,
                  special: next() < 0.2,
                }
              );
            }),
            `c${c}`,
            Math.floor(next() * 100)
          )
      );

      wonderSites(cities).forEach(({ city, wonder, kind }, at) => {
        const square = cities
          .find(({ at: key }) => key === city)!
          .ground.find((each) => each.at === at);

        if (square === undefined) {
          faults.push(`${trial}: ${wonder} on ${at}, not its city’s`);
        } else if (!suits(kind, square)) {
          faults.push(
            `${trial}: ${wonder} on ${at}, which doesn’t suit ${kind}`
          );
        } else if (square.sea && wonderSiteOf(wonder).kind !== 'harbour') {
          faults.push(`${trial}: ${wonder} at sea`);
        }
      });
    }

    expect(
      'in 300 made-up cities, each Wonder on a square of its city’s that suits it, at sea only a harbour’s',
      faults.slice(0, 5),
      []
    );
  }
}

// Where one stands, its ground's cleared: no houses spread onto it; but the woods it stands in grow on round
//  it, with a glade where it is, and nothing grows with it on open ground.
{
  const grass = { _: 'Grassland', __: ['Grassland'] },
    forest = { _: 'Forest', __: ['Forest'] },
    city = {
      id: 'City-1',
      name: 'Town',
      growth: { size: 9 },
      improvements: [],
    },
    neighbours = [
      {
        offset: [0, -1] as const,
        tile: { city, improvements: [], terrain: grass } as never,
      },
      {
        offset: [1, 0] as const,
        tile: { city: null, improvements: [], terrain: forest } as never,
      },
    ],
    tile = (terrain: typeof grass, improvements: { _: string }[] = []) =>
      ({ terrain, improvements, goodyHut: null, isWater: false } as never),
    without = overlayFor(tile(forest), neighbours),
    withOne = overlayFor(tile(forest), neighbours, {
      name: 'Pyramids',
      kind: 'land',
    }),
    fields = overlayFor(tile(grass, [{ _: 'Irrigation' }]), neighbours, {
      name: 'Pyramids',
      kind: 'land',
    }),
    beside = overlayFor(tile(forest), [{ ...neighbours[1]!, wonder: true }]);

  expect(
    'without one: the city’s houses and the woods',
    [without?.suburbs.length, without?.vegetation, without?.woods],
    [1, true, [[1, 0]]]
  );
  expect(
    'with one: no houses, the Wonder, the woods round it; the roads past its corners kept clear',
    [
      withOne?.suburbs.length,
      withOne?.vegetation,
      withOne?.woods,
      withOne?.wonder,
      withOne?.paths,
    ],
    [0, true, [[1, 0]], { name: 'Pyramids', kind: 'land' }, [[0, -1]]]
  );
  expect(
    'fields stay, giving way to it, with nothing else growing',
    [fields?.irrigation, fields?.vegetation],
    ['irrigation', false]
  );
  expect('woods beside one run across to those round it', beside?.woods, [
    [1, 0],
  ]);
}

// Where on its square a Wonder's placeholder stands (`wonderSiteOn`): a square at (5, 5) on the square grid.
{
  const place = {
      centre: [5.5, 5.5] as const,
      toward: ([dx, dy]: readonly [number, number]) =>
        [5.5 + dx, 5.5 + dy] as const,
      owns: (u: number, v: number) =>
        Math.floor(u) === 5 && Math.floor(v) === 5,
    },
    open: WonderClear = {
      lines: [],
      line: 0.05,
      lanes: [],
      lane: WALKWAY,
      channels: [],
      taken: [],
      stand: UNIT_ROOM,
      ground: () => 1,
    },
    on = (clear: Partial<WonderClear>) =>
      wonderSiteOn(place, { ...open, ...clear }),
    corners = (clear: Partial<WonderClear>) => {
      const site = on(clear);

      return site === null ? [] : siteFootprint(site);
    },
    site = on({}),
    road: [readonly [number, number], readonly [number, number]] = [
      [5.5, 5.5],
      [5.5, 5],
    ],
    river: [readonly [number, number], readonly [number, number], number] = [
      [5, 5.2],
      [6, 5.2],
      0.06,
    ];

  expect(
    'on open ground: the largest, north of the middle, facing it, clear of the unit’s stand, on its square',
    site === null
      ? null
      : [
          [site.width, site.depth],
          site.at[1] < 5.5,
          Math.abs(site.facing) < 1e-9,
          fromSite([5.5, 5.5], site) >= open.stand + GAP - 1e-9,
          siteFootprint(site).every(([u, v]) => place.owns(u, v)),
        ],
    [WONDER_FOOTINGS[0], true, true, true, true]
  );
  expect(
    'clear of the water, a road, the way into a city, a special, a river; none where it’s all wet',
    [
      corners({ ground: (_u, v) => (v < 5.5 ? -1 : 1) }).every(
        ([, v]) => v >= 5.5
      ),
      apart(corners({ lines: [road] }), strip(road, 0.05), GAP - 1e-9),
      apart(corners({ lanes: [road] }), strip(road, WALKWAY), GAP - 1e-9),
      fromFootprint([5.5, 5.15], corners({ taken: [[5.5, 5.15, 0.1]] })) >=
        0.1 + GAP - 1e-9,
      apart(corners({ channels: [river] }), channelStrip(river), GAP - 1e-9),
      on({ ground: () => -1 }),
    ],
    [true, true, true, true, true, null]
  );
  {
    // At sea: in the water, its every corner, looked for from the way given (east, towards the shore), facing the
    //  middle; none where there's no water.
    const sea = (u: number) => (u > 5.8 ? 1 : -1),
      afloat = on({ ground: (u) => sea(u), afloat: true, from: 0 }),
      dry = on({ ground: () => 1, afloat: true });

    expect(
      'at sea: in the water, towards its shore, facing the middle; none where it’s dry',
      [
        afloat !== null &&
          [afloat.at, ...siteFootprint(afloat)].every(([u]) => sea(u) < 0),
        afloat !== null && afloat.at[0] > 5.5,
        afloat !== null &&
          Math.abs(
            afloat.facing - Math.atan2(5.5 - afloat.at[0], 5.5 - afloat.at[1])
          ) < 1e-9,
        dry,
      ],
      [true, true, true, null]
    );
  }
  {
    // Land in thin strips with water between them, 0.03 of every 0.1 dry, which a site's middle, corners and edges'
    //  middles alone could all stand on: its ground's looked at across it (`siteGrid`, #1483), so it has none there,
    //  or one whose every point looked at is dry.
    const striped = (_u: number, v: number) =>
        ((v % 0.1) + 0.1) % 0.1 < 0.03 ? 1 : -1,
      found = on({ ground: striped });

    // One inlet, 0.07 wide, across where the site on open ground stands: one's still found, clear of it, every point
    //  of a finer grid across it dry. And at sea, a spit as wide: one found in the water, none of it over the spit.
    const inlet = (_u: number, v: number) =>
        Math.abs(v - site!.at[1]) < 0.035 ? -1 : 1,
      beside = on({ ground: inlet }),
      spit = (u: number, v: number) => -inlet(u, v),
      floating = on({ ground: spit, afloat: true }),
      // Nine points each way across a site, its edges among them.
      fine = (each: NonNullable<typeof site>): [number, number][] => {
        const [a, b, c, d] = siteFootprint(each) as [number, number][],
          points: [number, number][] = [];

        for (let row = 0; row <= 8; row++) {
          for (let column = 0; column <= 8; column++) {
            const s = column / 8,
              t = row / 8;

            points.push([
              (a![0] * (1 - s) + b![0] * s) * (1 - t) +
                (d![0] * (1 - s) + c![0] * s) * t,
              (a![1] * (1 - s) + b![1] * s) * (1 - t) +
                (d![1] * (1 - s) + c![1] * s) * t,
            ]);
          }
        }

        return points;
      },
      // A site turned, as most are: its grid has its middle, corners and edges' middles among its 25 points.
      turned = {
        at: [5.7, 5.3] as [number, number],
        facing: 0.7,
        width: 0.26,
        depth: 0.2,
      },
      turnedCorners = siteFootprint(turned),
      turnedGrid = siteGrid(turnedCorners);

    expect(
      'on land in thin strips between water, no site with water between the points at its edges; beside one inlet, or at sea beside a spit, one clear of it; its grid’s 25 points across it, turned or not',
      [
        found === null ||
          siteGrid(siteFootprint(found)).every(([u, v]) => striped(u, v) >= 0),
        beside !== null && fine(beside).every(([u, v]) => inlet(u, v) >= 0),
        floating !== null && fine(floating).every(([u, v]) => spit(u, v) < 0),
        turnedGrid.length,
        [
          turned.at,
          ...turnedCorners,
          ...turnedCorners.map(([u, v], index) => {
            const [nu, nv] = turnedCorners[(index + 1) % 4]!;

            return [(u + nu) / 2, (v + nv) / 2];
          }),
        ].every(([u, v]) =>
          turnedGrid.some(([gu, gv]) => Math.hypot(gu - u!, gv - v!) < 1e-9)
        ),
      ],
      [true, true, true, 25, true]
    );
  }
  {
    // Pushed out by something big at its middle, as far as its edge: on the square, or none.
    const pushed = on({ taken: [[5.5, 5.5, 0.4]] });

    expect(
      'pushed out to its square’s edge: on the square, or none',
      pushed === null ||
        siteFootprint(pushed).every(([u, v]) => place.owns(u, v)),
      true
    );
  }
}

// Laid on a square of forest, on every grid, a city beside it each way in turn: nothing grows where a Wonder stands;
//  its placeholder clear of the unit's stand at its middle, its ring and a fortified unit's bank, and of the way units
//  walk from its middle into the city, to where they stand in front of its buildings.
{
  const forest = { _: 'Forest', __: ['Forest'], features: [] },
    // A Wonder's look's colours, each as red, green and blue: where they're laid is where it stands.
    lookOf = (name: string) =>
      [...new Set(wonderLookOf(name).map(({ colour }) => colour))].map(
        (css) => {
          const { r, g, b } = new Color(css);

          return [r, g, b];
        }
      ),
    faults: string[] = [];

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      const world = new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width: 12,
          height: 12,
          topologyId,
          tiles: Array.from({ length: 144 }, (_, index) => ({
            x: index % 12,
            y: Math.floor(index / 12),
            terrain: forest,
            improvements: [],
            units: [],
            city: null,
            goodyHut: null,
            isWater: false,
          })) as never,
        }),
        { layout } = new Land(world),
        topology = world.topology(),
        [x, y] = [5, 5],
        place: OverlayPlace = {
          centre: layout.centre(x, y),
          toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
          radius: 0.5,
          inner: 0.35,
          heightAt: () => 0,
          seed: Math.imul(x, 73856093) ^ Math.imul(y, 19349663),
          latitude: 0.5,
          outline: layout.outline(x, y),
          owns: (u, v) => {
            const [tx, ty] = layout.tileAt(u, v);

            return tx === x && ty === y;
          },
          around: topology
            .directions()
            .map((direction) => topology.offset(direction, x, y)),
          period: layout.period(),
        },
        offsets = topology
          .directions()
          .map((direction) => topology.offset(direction, x, y)),
        // Laid with a city at `cityAt`, by offset, and a Wonder, or none.
        laid = (
          cityAt: readonly [number, number],
          wonder: boolean,
          name = 'Pyramids'
        ): {
          // How many trees are grown, and how many of them on the ground the Wonder keeps.
          grown: number;
          within: number;
          stone: [number, number][];
          footing: [number, number][];
          top: number;
        } => {
          const into = soup(),
            { grown, wonder: site } = layOverlay(
              overlayFor(
                { terrain: forest, improvements: [], goodyHut: null } as never,
                offsets.map((offset) => ({
                  offset,
                  tile: {
                    terrain: forest,
                    improvements: [],
                    city:
                      offset[0] === cityAt[0] && offset[1] === cityAt[1]
                        ? { id: 'City-1', name: 'Town', growth: { size: 3 } }
                        : null,
                  } as never,
                })),
                wonder ? { name, kind: 'land' } : null
              )!,
              place,
              into
            ),
            stone: [number, number][] = [],
            heights: number[] = [],
            footing =
              site === undefined
                ? []
                : siteFootprint(site).map(([u, v]): [number, number] => [u, v]),
            look = lookOf(name);

          for (let index = 0; index < into.colours.length; index += 3) {
            if (
              look.some((colour) =>
                colour.every(
                  (part, n) => Math.abs(into.colours[index + n]! - part) < 1e-4
                )
              )
            ) {
              stone.push([into.positions[index]!, into.positions[index + 2]!]);
              heights.push(into.positions[index + 1]!);
            }
          }

          return {
            grown: grown.length,
            within:
              footing.length === 0
                ? 0
                : grown.filter(([u, v]) => insideBy(hullOf(footing), [u, v], 0))
                    .length,
            stone,
            // Its site's corners, as it keeps clear.
            footing,
            // As tall as its look is, not the trees round it.
            top: Math.max(...heights),
          };
        };
      {
        // On open ground, off every way a unit walks off it to its neighbours, where there's room on any grid; and
        //  across them, the largest, where there's none.
        const paths = offsets.map(
            (offset): [[number, number], [number, number]] => [
              [place.centre[0], place.centre[1]],
              [place.toward(offset)[0], place.toward(offset)[1]],
            ]
          ),
          clear: WonderClear = {
            lines: [],
            line: 0.05,
            lanes: [],
            lane: WALKWAY,
            channels: [],
            taken: [],
            stand: UNIT_ROOM,
            ground: () => 1,
          },
          site = wonderSiteOn(place, { ...clear, paths, path: WALK_ROOM }),
          corners = site === null ? [] : siteFootprint(site),
          crowded = wonderSiteOn(place, { ...clear, paths, path: 1 });

        // The middle size a sixteenth of a turn off north where walks are an eighth of a turn apart; on hex-odd-r,
        //  with no neighbour due north, the largest, due north.
        const [width, turn] =
          topologyId === 'hex-odd-r'
            ? [WONDER_FOOTINGS[0]![0], 0]
            : [WONDER_FOOTINGS[1]![0], Math.PI / 8];

        if (
          site === null ||
          site.width !== width ||
          Math.abs(Math.abs(site.facing) - turn) > 1e-6 ||
          !paths.every((path) =>
            apart(corners, strip(path, WALK_ROOM), GAP - 1e-9)
          )
        ) {
          faults.push(`${topologyId}: on open ground ${JSON.stringify(site)}`);
        }

        // Walks only to the neighbours seen and on the land.
        const walks = overlayFor(
          { terrain: forest, improvements: [], goodyHut: null } as never,
          offsets.map((offset, index) => ({
            offset,
            tile: {
              terrain:
                index === 0
                  ? { _: 'Ocean', __: ['Ocean'], features: [] }
                  : index === 1
                  ? { _: 'Unknown', __: ['Unknown'], features: [] }
                  : forest,
              improvements: [],
              city: null,
            } as never,
          })),
          { name: 'Pyramids', kind: 'land' }
        )?.walks;

        if (JSON.stringify(walks) !== JSON.stringify(offsets.slice(2))) {
          faults.push(`${topologyId}: walks ${JSON.stringify(walks)}`);
        }

        // At sea: its walks those of the sea, and its shore the land beside it, seen.
        const ocean = { _: 'Ocean', __: ['Ocean'], features: [] },
          atSea = overlayFor(
            { terrain: ocean, improvements: [], goodyHut: null } as never,
            offsets.map((offset, index) => ({
              offset,
              tile: {
                terrain:
                  index === 0
                    ? forest
                    : index === 1
                    ? { _: 'Unknown', __: ['Unknown'], features: [] }
                    : ocean,
                improvements: [],
                city: null,
              } as never,
            })),
            { name: 'Colossus', kind: 'harbour' }
          );

        if (
          JSON.stringify([atSea?.walks, atSea?.shore]) !==
          JSON.stringify([offsets.slice(2), offsets.slice(0, 1)])
        ) {
          faults.push(
            `${topologyId}: at sea ${JSON.stringify([
              atSea?.walks,
              atSea?.shore,
            ])}`
          );
        }

        if (crowded?.width !== WONDER_FOOTINGS[0]![0]) {
          faults.push(`${topologyId}: no room off the walks ${crowded?.width}`);
        }
      }
      {
        // A set's model of it, in place of its look: one copy, its box within its site, its middle on the site's,
        //  standing halfway between the lowest and highest ground under it, as big as fits its site and no taller
        //  than `WONDER_TALL` of its width; none of its look.
        const model: WonderModel = {
            id: 'pyramids',
            // Its origin off its box's middle and above its foot, as a model's may be.
            min: [-200, -10, -80],
            max: [244, 129, 104],
          },
          into = soup(),
          sandstone = new Color('#d6bd85');

        const { wonder: placed } = layOverlay(
          overlayFor(
            { terrain: forest, improvements: [], goodyHut: null } as never,
            offsets.map((offset) => ({
              offset,
              tile: { terrain: forest, improvements: [], city: null } as never,
            })),
            { name: 'Pyramids', kind: 'land' }
          )!,
          {
            ...place,
            wonderModel: (wonder) => (wonder === 'Pyramids' ? model : null),
          },
          into
        );

        const laid = into.plants.get('pyramids') ?? [],
          [u, y, v, grown, facing] = laid as number[],
          // Its site's outline, and how low its box's foot is: halfway between the lowest of the ground under it, a
          //  hair under the flat ground here (`siteGround`), and the highest.
          footing = placed === undefined ? [] : hullOf(siteFootprint(placed)),
          foot = y! + model.min[1] * grown!,
          // The box's corners, as the model's laid: turned its way, then scaled from its origin.
          corners = [model.min[0], model.max[0]].flatMap((x) =>
            [model.min[2], model.max[2]].map((z): [number, number] => [
              u! + (x * Math.cos(facing!) + z * Math.sin(facing!)) * grown!,
              v! + (z * Math.cos(facing!) - x * Math.sin(facing!)) * grown!,
            ])
          ),
          middle = [
            corners.reduce((sum, [cu]) => sum + cu, 0) / 4,
            corners.reduce((sum, [, cv]) => sum + cv, 0) / 4,
          ],
          site = placed?.at ?? [Infinity, Infinity],
          // How wide its site is, as wide as the box at the most.
          across = (model.max[0] - model.min[0]) * grown!,
          look = Array.from({ length: into.colours.length / 3 }, (_, n) =>
            into.colours.slice(n * 3, n * 3 + 3)
          ).some(
            (colour) =>
              Math.abs(colour[0]! - sandstone.r) < 1e-4 &&
              Math.abs(colour[1]! - sandstone.g) < 1e-4 &&
              Math.abs(colour[2]! - sandstone.b) < 1e-4
          );

        if (
          laid.length !== PLANT_NUMBERS ||
          !corners.every((corner) => insideBy(footing, corner, -1e-6)) ||
          Math.hypot(middle[0]! - site[0]!, middle[1]! - site[1]!) > 0.01 ||
          Math.abs(foot - -0.0025) > 1e-6 ||
          (model.max[1] - model.min[1]) * grown! >
            WONDER_TALL * across + 1e-9 ||
          look
        ) {
          faults.push(
            `${topologyId}: the Pyramids' model ${JSON.stringify(
              laid
            )}, its middle ${middle} on ${site}, look ${look}`
          );
        }
      }

      {
        // On a slope across its site: none of its look sunk out of sight, every triangle of it but those lying level
        //  reaching the ground under it or over it, and none with a gap under it, each part on the ground carried down
        //  to the lowest of the ground there.
        const sloped: OverlayPlace = {
          ...place,
          heightAt: (u) => (u - place.centre[0]) * 0.3,
        };

        [
          'Oracle',
          'Pyramids',
          'GreatLibrary',
          'ShakespearesTheatre',
          'ApolloProgram',
        ].forEach((name) => {
          const into = soup(),
            look = lookOf(name),
            { wonder: placed } = layOverlay(
              overlayFor(
                { terrain: forest, improvements: [], goodyHut: null } as never,
                offsets.map((offset) => ({
                  offset,
                  tile: {
                    terrain: forest,
                    improvements: [],
                    city: null,
                  } as never,
                })),
                { name, kind: 'land' }
              )!,
              sloped,
              into
            ),
            corners = placed === undefined ? [] : siteFootprint(placed),
            hull = hullOf(corners);
          let buried = 0,
            lowest = Infinity;

          for (let at = 0; at < into.positions.length; at += 9) {
            const points = [0, 1, 2].map((corner) => [
              into.positions[at + corner * 3]!,
              into.positions[at + corner * 3 + 1]!,
              into.positions[at + corner * 3 + 2]!,
            ]) as [number, number, number][];

            if (
              look.some((colour) =>
                colour.every(
                  (part, n) => Math.abs(into.colours[at + n]! - part) < 1e-4
                )
              ) &&
              points.every(([u, , v]) => insideBy(hull, [u, v], -1e-6))
            ) {
              // Not a level face, as a skirt's foot is, under the ground where it's carried down to the lowest of it.
              if (
                points.some(([, y]) => Math.abs(y - points[0]![1]) > 1e-9) &&
                points.every(([u, y, v]) => y < sloped.heightAt(u, v) - 1e-6)
              ) {
                buried++;
              }

              lowest = Math.min(lowest, ...points.map(([, y]) => y));
            }
          }

          const groundLow = Math.min(
              ...corners.map(([u, v]) => sloped.heightAt(u, v))
            ),
            // Each part standing on the ground, but a ball or a part tipped over, carried down to the lowest of it:
            //  some point of its colour, within its reach of its middle, as low as the lowest ground under the site.
            floating =
              placed === undefined
                ? []
                : wonderLookOf(name).filter(
                    ({ shape, at: [x, y, z], size, colour, tip = 0 }) => {
                      if (y > 0 || shape === 'sphere' || tip !== 0) {
                        return false;
                      }

                      const scale = placed.width / WONDER_LOOK_FOOTING[0],
                        cos = Math.cos(placed.facing),
                        sin = Math.sin(placed.facing),
                        u = placed.at[0] + (x * cos + z * sin) * scale,
                        v = placed.at[1] + (z * cos - x * sin) * scale,
                        reach =
                          (Math.hypot(size[0], size[2]) / 2) *
                            scale *
                            Math.SQRT2 +
                          1e-6,
                        { r, g, b } = new Color(colour);

                      for (let at = 0; at < into.positions.length; at += 3) {
                        if (
                          Math.abs(into.colours[at]! - r) < 1e-4 &&
                          Math.abs(into.colours[at + 1]! - g) < 1e-4 &&
                          Math.abs(into.colours[at + 2]! - b) < 1e-4 &&
                          Math.hypot(
                            into.positions[at]! - u,
                            into.positions[at + 2]! - v
                          ) <= reach &&
                          into.positions[at + 1]! <= groundLow + 1e-6
                        ) {
                          return false;
                        }
                      }

                      return true;
                    }
                  );

          if (
            corners.length === 0 ||
            buried > 0 ||
            lowest > groundLow + 1e-6 ||
            floating.length > 0
          ) {
            faults.push(
              `${topologyId}: ${name} on a slope, ${buried} of its triangles sunk, its lowest ${lowest}, ${
                floating.length
              } of its parts over the ground (${floating
                .map(({ at }) => at.join(','))
                .join('; ')})`
            );
          }
        });
      }

      {
        // Each its own look on its square: the Eiffel Tower over the Pyramids, as tall as its look over the ground,
        //  scaled with its site.
        const away: [number, number] = [99, 99],
          pyramids = laid(away, true, 'Pyramids').top,
          eiffel = laid(away, true, 'EiffelTower').top,
          tallest = (name: string) =>
            Math.max(
              ...wonderLookOf(name).map(({ at, size }) => at[1] + size[1])
            );

        if (
          !(eiffel > pyramids + 0.05) ||
          Math.abs(
            eiffel / pyramids - tallest('EiffelTower') / tallest('Pyramids')
          ) > 0.2
        ) {
          faults.push(`${topologyId}: Eiffel ${eiffel}, Pyramids ${pyramids}`);
        }
      }

      offsets.forEach((cityAt) => {
        const without = laid(cityAt, false),
          { grown, within, stone, footing } = laid(cityAt, true),
          [su, sv] = place.toward(cityAt),
          stand: [number, number] = [su, sv + IN_FRONT_OF_CITY],
          way = `${topologyId} city at ${cityAt}`;

        // The forest it stands in carries on round it, with none of it on its ground.
        if (grown === 0 || grown >= without.grown || within > 0) {
          faults.push(
            `${way}: ${without.grown} grown without a Wonder, ${grown} with one, ${within} on its ground`
          );
        }

        if (stone.length === 0 || footing.length === 0) {
          faults.push(`${way}: no placeholder`);
        }

        // Its look within its site.
        if (!stone.every((point) => insideBy(hullOf(footing), point, -1e-6))) {
          faults.push(`${way}: its look past its site`);
        }

        {
          // Its site's outline, all it keeps clear, not only as far as its look reaches.
          const hull = hullOf(footing),
            fromMiddle = hullFrom(hull, place.centre, place.centre),
            fromWay = hullFrom(hull, place.centre, stand),
            fromStand = hullFrom(hull, stand, stand);

          // And off the ways units walk to its other neighbours (#1471).
          const fromWalks = Math.min(
            ...offsets
              .filter(
                (offset) => offset[0] !== cityAt[0] || offset[1] !== cityAt[1]
              )
              .map((offset) =>
                hullFrom(hull, place.centre, place.toward(offset))
              )
          );

          if (fromWalks < WALK_ROOM - 1e-6) {
            faults.push(`${way}: its stone ${fromWalks} from a walk`);
          }

          if (
            fromMiddle < UNIT_ROOM + GAP - 1e-6 ||
            fromWay < WALKWAY - 1e-6 ||
            fromStand < UNIT_ROOM + GAP - 1e-6
          ) {
            faults.push(
              `${way}: its stone ${fromMiddle.toFixed(
                3
              )} from the middle, ${fromWay.toFixed(
                3
              )} from the way in, ${fromStand.toFixed(3)} from the city's stand`
            );
          }
        }
      });
    }
  );

  expect(
    'in a forest on every grid, a city beside it each way: trees round a Wonder, none where it stands, its placeholder clear of the unit’s stand, ring and bank, of the way into the city, and of the ways to its other neighbours; on open ground off every walk, at least the middle size; across them, the largest, where there’s no room off them',
    [...new Set(faults)].slice(0, 6),
    []
  );
}

// The ways off a tile a Wonder keeps clear of (`walksIn`'s `paths`, #1480): the land beside it, but where its road or
//  railroad goes that way, or a city waits there, which has its own way in.
{
  const walks = walksIn(
    {
      place: {
        centre: [0, 0],
        toward: (offset: readonly [number, number]) => offset,
      } as unknown as OverlayPlace,
    },
    {
      beside: [[1, 0]],
      road: { joins: [[-1, 0]] },
      railroad: { joins: [[0, -1]] },
      walks: [
        [1, 0],
        [-1, 0],
        [0, -1],
        [0, 1],
      ],
    } as unknown as Parameters<typeof walksIn>[1]
  );

  expect(
    'a Wonder’s walks leave out the ways a road or railroad takes, and into a city, which has its own',
    [walks.paths.map(([, end]) => end), walks.lanes.length],
    [[[0, 1]], 1]
  );
}

// On every grid's land, as it's laid.
{
  // Two chunks across and down (`chunkGrid`'s, about 16 across), so what's laid on one can be laid apart from
  //  another's.
  const size = 34,
    rgb = (css: string): [number, number, number] => {
      const { r, g, b } = new Color(css);

      return [r, g, b];
    },
    // Every Wonder's look's colours, as they're laid: where they are is where one stands.
    looks = [
      ...new Set(
        [...Object.values(WONDER_LOOKS), WONDER_FALLBACK].flatMap((parts) =>
          parts.map(({ colour }) => colour)
        )
      ),
    ],
    stone = looks.map(rgb),
    wonder = (name: string) => ({
      _: name,
      __: [name, 'Wonder', 'CityImprovement'],
    }),
    // A world `size` square on `topologyId`: grassland, fields round the city, a hill beside it, the sea along its
    //  foot, and a city at `at` with `wonders`, size `citySize`, its area those within two steps of it. The hill
    //  `hillOut` steps out, the first way round.
    worldOf = (
      topologyId: TopologyId,
      at: readonly [number, number],
      wonders: string[],
      citySize: number,
      hillOut = 1
    ) => {
      const tiles = Array.from({ length: size * size }, (_, index) => {
          const x = index % size,
            y = Math.floor(index / size),
            water = y >= size - 4,
            terrain = water ? 'Ocean' : 'Grassland';

          return {
            x,
            y,
            terrain: { _: terrain, __: [terrain], features: [] },
            improvements:
              !water && Math.abs(x - at[0]) <= 1 && Math.abs(y - at[1]) <= 1
                ? [{ _: 'Irrigation' }]
                : [],
            units: [],
            city: null as unknown,
            goodyHut: null,
            isWater: water,
          };
        }),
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
        // The first way round from it, on every grid a neighbour.
        hill = Array.from({ length: hillOut }).reduce<[number, number]>(
          ([x, y]) => topology.neighbour(x, y, topology.directions()[0]!)!,
          [at[0], at[1]]
        ),
        area = new Set([`${at[0]},${at[1]}`]);
      let edge = [at];

      tiles[hill[1] * size + hill[0]]!.terrain = {
        _: 'Hills',
        __: ['Hills'],
        features: [],
      };

      for (let ring = 0; ring < 2; ring++) {
        edge = edge.flatMap(([x, y]) =>
          topology
            .directions()
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((next): next is [number, number] => next !== null)
            .filter(([nx, ny]) => !area.has(`${nx},${ny}`))
            .map((next) => {
              area.add(`${next[0]},${next[1]}`);

              return next;
            })
        );
      }

      const city = {
        id: 'City-Wonders',
        name: 'Wonders',
        growth: { size: citySize },
        player: { era: 'classical' },
        improvements: wonders.map(wonder),
        tiles: [...area].map((key) => {
          const [x, y] = key.split(',').map(Number);

          return { x, y };
        }),
        tilesWorked: [],
      };

      tiles[at[1] * size + at[0]]!.city = city;

      return { world, tiles, city, hill: `${hill[0]},${hill[1]}` };
    },
    // A stage that keeps each chunk's overlay as it's handed it, by `i,j`: its points where they are on the ground, and
    //  their colours.
    recording = () => {
      const overlays = new Map<
        string,
        { positions: Float32Array; colours: Float32Array } | null
      >();

      return {
        overlays,
        stage: {
          setChunk: () => undefined,
          setOverlay: (
            i: number,
            j: number,
            mesh: {
              positions: Float32Array;
              colours: Float32Array;
              u: number;
              v: number;
            } | null
          ) =>
            overlays.set(
              `${i},${j}`,
              mesh === null
                ? null
                : {
                    positions: Float32Array.from(
                      mesh.positions,
                      (value, index) =>
                        index % 3 === 0
                          ? value + mesh.u
                          : index % 3 === 2
                          ? value + mesh.v
                          : value
                    ),
                    colours: mesh.colours,
                  }
            ),
        } as unknown as Stage,
      };
    },
    // How many of the points handed the stage are a placeholder's stone.
    stoneIn = (overlays: ReturnType<typeof recording>['overlays']): number =>
      [...overlays.values()].reduce((count, mesh) => {
        let found = count;

        for (
          let index = 0;
          mesh !== null && index < mesh.colours.length;
          index += 3
        ) {
          if (
            stone.some((colour) =>
              colour.every(
                (part, n) => Math.abs(mesh.colours[index + n]! - part) < 1e-4
              )
            )
          ) {
            found++;
          }
        }

        return found;
      }, 0),
    // Each chunk's overlay, as it was handed the stage, written out to compare.
    written = (overlays: ReturnType<typeof recording>['overlays']) =>
      new Map(
        [...overlays].map(([key, mesh]) => [
          key,
          mesh === null
            ? 'null'
            : JSON.stringify([
                Array.from(mesh.positions),
                Array.from(mesh.colours),
              ]),
        ])
      ),
    faults: string[] = [];

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      // A city with an aqueduct, the hill beside it: its run from the city to the hill, ending there at a spring, its
      //  stone laid on the squares of its run and the city's edge alone, with water along it, clear of a unit at each
      //  square's middle; laid on a page played on, as it's built, as on one loaded afresh. With no hill, a square out.
      {
        const at: [number, number] = [12, 12],
          { world, city, hill } = worldOf(topologyId, at, [], 6),
          land = new Land(world),
          { overlays, stage } = recording(),
          // The points laid in `css`, by the square they're on.
          laidIn = (from: typeof overlays, css: string) => {
            const colour = rgb(css),
              found = new Map<string, [number, number, number][]>();

            from.forEach((mesh) => {
              for (
                let index = 0;
                mesh !== null && index < mesh.positions.length;
                index += 3
              ) {
                if (
                  colour.every(
                    (part, n) =>
                      Math.abs(mesh.colours[index + n]! - part) < 1e-4
                  )
                ) {
                  const u = mesh.positions[index]!,
                    v = mesh.positions[index + 2]!,
                    [x, y] = land.layout.tileAt(u, v),
                    key = `${x},${y}`;

                  found.set(key, [
                    ...(found.get(key) ?? []),
                    [u, mesh.positions[index + 1]!, v],
                  ]);
                }
              }
            });

            return found;
          };

        land.queueAll(0, 0);
        land.build(stage, null);
        (city.improvements as { _: string }[]).push({ _: 'Aqueduct' });
        land.changed([at], 0, 0);
        land.build(stage, null);

        const pieces = [...land.aqueductPieces()],
          keys = pieces.map(([key]) => key),
          stone = laidIn(overlays, AQUEDUCT_STONE),
          water = laidIn(overlays, AQUEDUCT_WATER),
          fresh = new Land(world),
          { overlays: freshOverlays, stage: freshStage } = recording(),
          plain = worldOf(topologyId, at, [], 6);

        fresh.queueAll(0, 0);
        fresh.build(freshStage, null);
        plain.tiles[
          Number(hill.split(',')[1]) * size + Number(hill.split(',')[0])
        ]!.terrain = {
          _: 'Grassland',
          __: ['Grassland'],
          features: [],
        };
        (plain.city.improvements as { _: string }[]).push({ _: 'Aqueduct' });

        const mine = written(overlays),
          out = [...new Land(plain.world).aqueductPieces()];

        // Hidden with the towns (`t`), and shown again as it was, its run two squares out to its hill, so its spring
        //  isn't beside its city, and in a chunk none of the squares beside its city are in.
        const farAt = Array.from(
            { length: size - 12 },
            (_, index): [number, number] => [12, index + 4]
          ).find((place) => {
            const { world: placed, hill: spring } = worldOf(
                topologyId,
                place,
                [],
                6,
                2
              ),
              keyed = new Land(placed),
              [sx, sy] = spring.split(',').map(Number) as [number, number],
              topology = placed.topology();

            return ![
              place,
              ...topology
                .directions()
                .map((direction) =>
                  topology.neighbour(place[0], place[1], direction)
                )
                .filter((next): next is [number, number] => next !== null),
            ].some(
              ([x, y]) =>
                keyed.overlayKeyOf(x, y) === keyed.overlayKeyOf(sx, sy)
            );
          })!,
          far = worldOf(topologyId, farAt, [], 6, 2),
          farLand = new Land(far.world),
          { overlays: farOverlays, stage: farStage } = recording();

        (far.city.improvements as { _: string }[]).push({ _: 'Aqueduct' });
        farLand.queueAll(0, 0);
        farLand.build(farStage, null);

        const farShown = written(farOverlays),
          farRun = farLand.aqueductPieces().size >= 2;

        farLand.showTowns(false, 0, 0);
        farLand.build(farStage, null);

        const hidden = laidIn(farOverlays, AQUEDUCT_STONE).size;

        farLand.showTowns(true, 0, 0);
        farLand.build(farStage, null);

        const shownAgain = [...written(farOverlays)]
          .filter(([key, laid]) => laid !== farShown.get(key))
          .map(([key]) => key);

        expect(
          `${topologyId}: an aqueduct’s run from its city to the hill beside it, a spring, its stone on its squares and the city’s edge, with water along it, clear of the middles; as a fresh map lays it; hidden with the towns, and shown again; with no hill, a square out`,
          [
            pieces.find(([, { source }]) => source !== undefined)?.[0],
            pieces.find(([, { source }]) => source !== undefined)?.[1].source,
            pieces.some(([, { joins }]) => joins.includes(`${at[0]},${at[1]}`)),
            [...stone.keys()].every(
              (key) => keys.includes(key) || key === `${at[0]},${at[1]}`
            ),
            keys.every((key) => stone.has(key) && water.has(key)),
            keys.every((key) => {
              const [x, y] = key.split(',').map(Number) as [number, number],
                [cu, cv] = land.layout.centre(x, y);

              return stone
                .get(key)!
                .every(
                  ([u, , v]) =>
                    Math.hypot(u - cu, v - cv) >= UNIT_ROOM + GAP - 1e-6
                );
            }),
            [...written(freshOverlays)]
              .filter(([key, laid]) => laid !== mine.get(key))
              .map(([key]) => key),
            farRun,
            hidden,
            shownAgain,
            out.map(([, { joins, source }]) => [joins, source]),
          ],
          [
            hill,
            'spring',
            true,
            true,
            true,
            true,
            [],
            true,
            0,
            [],
            [[[`${at[0]},${at[1]}`], 'none']],
          ]
        );
      }

      // A Wonder that prefers a river (the Hanging Gardens), beside a river on its own: on it where it's a pool, its
      //  fields under it, but not where it's a pond (#1509), whose water leaves it no room, so it isn't lost. And on a
      //  page played on as one loaded afresh, as the pond comes or goes: fields pillaged from its pool, or built on
      //  its pond; a fort gone from it; a square beside it never seen, seen.
      {
        const besideRiver = (improvements: string[], unseen = false) => {
            const built = worldOf(
                topologyId,
                [7, size - 6],
                ['HangingGardens'],
                8
              ),
              topology = built.world.topology(),
              // The northernmost square beside the city but the hill, away from the sea along the world's foot.
              [rx, ry] = topology
                .directions()
                .map((direction) => topology.neighbour(7, size - 6, direction))
                .filter(
                  (next): next is [number, number] =>
                    next !== null && `${next[0]},${next[1]}` !== built.hill
                )
                .sort(([, a], [, b]) => a - b)[0]!,
              tile = built.tiles[ry * size + rx]!,
              // A square beside it across an edge, not the city's.
              [nx, ny] = topology
                .edgeDirections()
                .map((direction) => topology.neighbour(rx, ry, direction))
                .filter(
                  (next): next is [number, number] =>
                    next !== null && !(next[0] === 7 && next[1] === size - 6)
                )[0]!,
              beside = built.tiles[ny * size + nx]!;

            tile.terrain = { _: 'River', __: ['River'], features: [] };
            tile.improvements = improvements.map((_) => ({ _ }));

            if (unseen) {
              beside.terrain = { _: 'Unknown', __: [], features: [] };
            }

            return {
              at: `${rx},${ry}`,
              land: new Land(built.world),
              world: built.world,
              tile,
              beside,
              rx,
              ry,
              nx,
              ny,
            };
          },
          // On it, on the page played on and on one loaded afresh, after `change`.
          played = (
            river: ReturnType<typeof besideRiver>,
            change: () => [number, number]
          ) => {
            river.land.wonderSites();
            river.land.changed([change()], 0, 0);

            return [
              river.land.wonderSites().has(river.at),
              new Land(river.world).wonderSites().has(river.at),
            ];
          },
          pool = besideRiver(['Irrigation']),
          pond = besideRiver([]);

        expect(
          `${topologyId}: a Wonder that prefers a river stands on a lone river’s pool, under its fields, but beside its pond, not in it`,
          [
            pool.land.wonderSites().has(pool.at),
            pond.land.wonderSites().has(pond.at),
            pond.land.wonderSites().size,
          ],
          [true, false, 1]
        );

        const pillaged = besideRiver(['Irrigation']),
          irrigated = besideRiver([]),
          unfortified = besideRiver(['Fortress']),
          unseen = besideRiver([], true);

        expect(
          `${topologyId}: a Wonder by a lone river, on a page played on, where one loaded afresh puts it, as the pond comes or goes`,
          [
            played(pillaged, () => {
              pillaged.tile.improvements = [];

              return [pillaged.rx, pillaged.ry];
            }),
            played(irrigated, () => {
              irrigated.tile.improvements = [{ _: 'Irrigation' }];

              return [irrigated.rx, irrigated.ry];
            }),
            played(unfortified, () => {
              unfortified.tile.improvements = [];

              return [unfortified.rx, unfortified.ry];
            }),
            played(unseen, () => {
              unseen.beside.terrain = {
                _: 'Grassland',
                __: ['Grassland'],
                features: [],
              };

              return [unseen.nx, unseen.ny];
            }),
          ],
          [
            [false, false],
            [true, true],
            [false, false],
            [false, false],
          ]
        );
      }

      const at = [7, size - 6] as const,
        wonders = ['Pyramids', 'Oracle', 'Lighthouse', 'Colossus', 'GreatWall'],
        { world, tiles, city, hill } = worldOf(topologyId, at, wonders, 8),
        land = new Land(world),
        sites = land.wonderSites(),
        areaKeys = new Set(city.tiles.map(({ x, y }) => `${x},${y}`)),
        onSea = (key: string) => {
          const [x, y] = key.split(',').map(Number) as [number, number];

          return world.get(x, y).isWater;
        };

      // Each of them, on a square of its city's area but its own; at sea only the Colossus.
      expect(
        `${topologyId}: each Wonder on a square of its city’s area, but its own, at sea only the Colossus`,
        [
          [...sites.values()].map(({ wonder }) => wonder).sort(),
          [...sites.keys()].every(
            (key) => areaKeys.has(key) && key !== `${at[0]},${at[1]}`
          ),
          [...sites]
            .filter(([key]) => onSea(key))
            .map(([, { wonder }]) => wonder),
        ],
        [[...wonders].sort(), true, ['Colossus']]
      );
      expect(
        `${topologyId}: the Oracle on the hill beside it`,
        [...sites].find(([, { wonder }]) => wonder === 'Oracle')?.[0],
        hill
      );

      // As the city grows and works other squares: no Wonder moves.
      {
        const before = JSON.stringify([...sites]);
        const moved: number[] = [];

        [1, 4, 12, 20].forEach((grown) => {
          city.growth.size = grown;
          city.tilesWorked = city.tiles.slice(0, grown) as never;
          land.changed([[at[0], at[1]]], 0, 0);

          if (JSON.stringify([...land.wonderSites()]) !== before) {
            moved.push(grown);
          }
        });
        expect(`${topologyId}: none moves as the city grows`, moved, []);
        city.growth.size = 8;
        land.changed([[at[0], at[1]]], 0, 0);
      }

      // Laid as it's laid on a page played on, the same as on a page loaded afresh: a Wonder built, then the ground
      //  under others taken (a mine), which moves them, two squares out too; and every chunk's overlay as a fresh Land
      //  lays it.
      {
        const { overlays, stage } = recording();

        land.queueAll(0, 0);
        land.build(stage, null);

        city.improvements.push(wonder('CureForCancer'));
        land.changed([[at[0], at[1]]], 0, 0);
        land.build(stage, null);

        const taken = [...land.wonderSites()]
          .filter(([, { wonder: name }]) =>
            ['Pyramids', 'GreatWall'].includes(name)
          )
          .map(([key]) => key.split(',').map(Number) as [number, number]);

        taken.forEach(([x, y]) =>
          tiles[y * size + x]!.improvements.push({ _: 'Mine' })
        );
        land.changed(taken, 0, 0);
        land.build(stage, null);

        const fresh = new Land(world),
          { overlays: freshOverlays, stage: freshStage } = recording();

        fresh.queueAll(0, 0);
        fresh.build(freshStage, null);

        expect(
          `${topologyId}: after a Wonder’s built and mines dug under two, its Wonders where a fresh map has them, moved off the mines`,
          [
            JSON.stringify([...land.wonderSites()].sort()) ===
              JSON.stringify([...fresh.wonderSites()].sort()),
            taken.every(([x, y]) => !land.wonderSites().has(`${x},${y}`)),
          ],
          [true, true]
        );
        {
          const mine = written(overlays);

          expect(
            `${topologyId}: every chunk laid as a fresh map lays it`,
            [...written(freshOverlays)]
              .filter(([key, laid]) => laid !== mine.get(key))
              .map(([key]) => key),
            []
          );
        }
      }

      // A game's plugin's natural wonder (`naturalWonderLooks`) on a Wonder's square, which it fills: the Wonder moves
      //  off it, where a fresh map has it; and back once it's gone.
      {
        lookUpPluginNaturalWonders((type) =>
          type === 'FixturePeak' ? { shape: 'peak' } : undefined
        );

        const [oracle] = [...land.wonderSites()].find(
            ([, { wonder: name }]) => name === 'Oracle'
          )!,
          [x, y] = oracle.split(',').map(Number) as [number, number],
          terrain = tiles[y * size + x]!.terrain as {
            features: { _: string }[];
          },
          features = terrain.features;

        terrain.features = [...features, { _: 'FixturePeak' }];
        land.changed([[x, y]], 0, 0);

        const moved = [
          land.wonderSites().get(oracle)?.wonder,
          [...land.wonderSites()].some(
            ([, { wonder: name }]) => name === 'Oracle'
          ),
          JSON.stringify([...land.wonderSites()].sort()) ===
            JSON.stringify([...new Land(world).wonderSites()].sort()),
        ];

        terrain.features = features;
        land.changed([[x, y]], 0, 0);
        lookUpPluginNaturalWonders(() => undefined);

        expect(
          `${topologyId}: a Wonder moves off a plugin's natural wonder, where a fresh map has it, and back once it's gone`,
          [...moved, land.wonderSites().get(oracle)?.wonder],
          [undefined, true, true, 'Oracle']
        );
      }

      // What's laid on each Wonder's square on land: its placeholder, on its square, clear of the unit's stand at its
      //  middle, out of the water; and, hidden with the towns (`t`), none.
      {
        // The points `from` lays in any of `csses`, by the square they're on.
        const laidIn = (
          from: Land,
          csses: readonly string[]
        ): Map<string, [number, number, number][]> => {
          const wanted = csses.map(rgb);
          const found = new Map<string, [number, number, number][]>(),
            chunks = new Set(
              Array.from({ length: size * size }, (_, index) =>
                from.overlayKeyOf(index % size, Math.floor(index / size))
              )
            );

          chunks.forEach((chunk) => {
            {
              const [i, j] = chunk.split(',').map(Number) as [number, number],
                mesh = from.overlayOf(i, j);

              for (
                let index = 0;
                mesh !== null && index < mesh.positions.length;
                index += 3
              ) {
                if (
                  wanted.some((colour) =>
                    colour.every(
                      (part, n) =>
                        Math.abs(mesh.colours[index + n]! - part) < 1e-4
                    )
                  )
                ) {
                  const u = mesh.positions[index]! + mesh.u,
                    v = mesh.positions[index + 2]! + mesh.v,
                    [x, y] = from.layout.tileAt(u, v),
                    key = `${x},${y}`;

                  found.set(key, [
                    ...(found.get(key) ?? []),
                    [u, mesh.positions[index + 1]!, v],
                  ]);
                }
              }
            }
          });

          return found;
        };
        // The boxes `from` lays in `css`, each its twelve triangles' corners, across the ground, in the order laid.
        const solidsIn = (from: Land, css: string): Point[][] => {
          const colour = rgb(css),
            points: Point[] = [];

          new Set(
            Array.from({ length: size * size }, (_, index) =>
              from.overlayKeyOf(index % size, Math.floor(index / size))
            )
          ).forEach((chunk) => {
            const [i, j] = chunk.split(',').map(Number) as [number, number],
              mesh = from.overlayOf(i, j);

            for (
              let index = 0;
              mesh !== null && index < mesh.positions.length;
              index += 3
            ) {
              if (
                colour.every(
                  (part, n) => Math.abs(mesh.colours[index + n]! - part) < 1e-4
                )
              ) {
                points.push([
                  mesh.positions[index]! + mesh.u,
                  mesh.positions[index + 2]! + mesh.v,
                ]);
              }
            }
          });

          return Array.from(
            { length: Math.ceil(points.length / 36) },
            (_, at) => points.slice(at * 36, at * 36 + 36)
          );
        };
        // Points down the middle of the box whose corners across the ground are `points`, from one end to the other.
        const alongBox = (points: Point[]): Point[] => {
          const far = (from: Point): Point =>
              points.reduce((best, point) =>
                Math.hypot(point[0] - from[0], point[1] - from[1]) >
                Math.hypot(best[0] - from[0], best[1] - from[1])
                  ? point
                  : best
              ),
            // Two corners across it from each other, and the other two; its ends are halfway between the two nearest.
            a = points[0]!,
            c = far(a),
            b = points.reduce((best, point) =>
              Math.min(
                Math.hypot(point[0] - a[0], point[1] - a[1]),
                Math.hypot(point[0] - c[0], point[1] - c[1])
              ) >
              Math.min(
                Math.hypot(best[0] - a[0], best[1] - a[1]),
                Math.hypot(best[0] - c[0], best[1] - c[1])
              )
                ? point
                : best
            ),
            d: Point = [a[0] + c[0] - b[0], a[1] + c[1] - b[1]],
            mid = (p: Point, q: Point): Point => [
              (p[0] + q[0]) / 2,
              (p[1] + q[1]) / 2,
            ],
            short =
              Math.hypot(a[0] - b[0], a[1] - b[1]) <
              Math.hypot(a[0] - d[0], a[1] - d[1]),
            [from, to] = short
              ? [mid(a, b), mid(c, d)]
              : [mid(a, d), mid(b, c)];

          return Array.from({ length: 21 }, (_, n) => [
            from[0] + ((to[0] - from[0]) * n) / 20,
            from[1] + ((to[1] - from[1]) * n) / 20,
          ]);
        };
        const laidStone = (from: Land) => laidIn(from, looks);

        const stoneAt = laidStone(land),
          fieldsAt = laidIn(land, FIELD_COLOURS),
          farmsAt = laidIn(land, FARMSTEAD_COLOURS),
          // The Great Wall's own square, where its run's more than it, has its wall (below), not a placeholder.
          onLand = [...land.wonderSites()].filter(
            ([key, { kind }]) =>
              kind !== 'harbour' && !land.wallPieces().has(key)
          );

        // Its look on each Wonder's square, on land and at sea, and nowhere else.
        expect(
          `${topologyId}: a placeholder on each Wonder’s square, and nowhere else`,
          [...stoneAt.keys()].sort(),
          [...land.wonderSites()]
            .filter(([key]) => !land.wallPieces().has(key))
            .map(([key]) => key)
            .sort()
        );

        // The Great Wall's run: more than its own square, each piece's wall on its square, clear of a unit at its
        //  middle, meeting the next piece where they're laid apart.
        {
          const pieces = [...land.wallPieces()],
            walled = laidIn(land, [GREAT_WALL_STONE]),
            // Its lengths and towers, each a box, by the square its middle's on, so whose piece it is, though a
            //  length reaches a little past the edge it meets the next at.
            boxes = new Map<string, Point[][]>(),
            fault: string[] = [];

          solidsIn(land, GREAT_WALL_STONE).forEach((points) => {
            const [x, y] = land.layout.tileAt(
                points.reduce((sum, [u]) => sum + u, 0) / points.length,
                points.reduce((sum, [, v]) => sum + v, 0) / points.length
              ),
              key = `${x},${y}`;

            boxes.set(key, [...(boxes.get(key) ?? []), points]);
          });

          pieces.forEach(([key, { city, joins }]) => {
            const [x, y] = key.split(',').map(Number) as [number, number],
              [cu, cv] = land.layout.centre(x, y),
              points = walled.get(key) ?? [],
              [tx, ty] = city.split(',').map(Number) as [number, number],
              [wu, wv] = land.layout.centre(tx, ty);

            if (
              points.length === 0 ||
              points.some(
                ([u, , v]) =>
                  Math.hypot(u - cu, v - cv) < UNIT_ROOM + GAP - 1e-6
              )
            ) {
              fault.push(`${key}: ${points.length} points`);
            }

            // Open where each way off it to the land beside it crosses it: no wall within a unit's shoulders of it.
            world
              .topology()
              .directions()
              .map((direction) => world.topology().neighbour(x, y, direction))
              .filter(
                (at): at is [number, number] =>
                  at !== null && world.get(...at).isWater !== true
              )
              .forEach(([nx, ny]) => {
                const [tu, tv] = land.layout.centre(nx, ny),
                  [du, dv] = [tu - cu, tv - cv],
                  span = Math.hypot(du, dv),
                  // Along each length, from end to end, not only its corners, as one may lie straight across the way.
                  near = [
                    ...points.map(([u, , v]): Point => [u, v]),
                    ...(boxes.get(key) ?? []).flatMap(alongBox),
                  ].filter(([u, v]) => {
                    const along = ((u - cu) * du + (v - cv) * dv) / span;

                    return (
                      along > 0 &&
                      along < span &&
                      Math.abs((u - cu) * dv - (v - cv) * du) / span < WALK_ROOM
                    );
                  });

                if (near.length > 0) {
                  fault.push(`${key}: its wall across the way to ${nx},${ny}`);
                }
              });

            joins.forEach((next) => {
              const [nx, ny] = next.split(',').map(Number) as [number, number],
                joint = wallJoint([cu, cv], land.layout.centre(nx, ny), [
                  wu,
                  wv,
                ]),
                // How near the joint each side's own wall comes.
                nearest = (at: string) =>
                  Math.min(
                    ...(boxes.get(at) ?? [])
                      .flat()
                      .map(([u, v]) => Math.hypot(u - joint[0], v - joint[1]))
                  ),
                mine = nearest(key),
                theirs = nearest(next);

              if (!(mine < 0.03 && theirs < 0.03)) {
                fault.push(
                  `${key} to ${next}: ${mine}, ${theirs} from the joint`
                );
              }
            });
          });

          expect(
            `${topologyId}: the Great Wall’s run, each piece’s wall on its square clear of its middle, open where each way off it crosses, meeting the next`,
            [pieces.length > 1, fault],
            [true, []]
          );
        }

        // The Colossus at sea, in its bronze: in the water, clear of a ship's foam at its middle.
        {
          const bronze = laidIn(
              land,
              WONDER_LOOKS.Colossus!.filter(
                ({ shape }) => shape === 'obelisk'
              ).map(({ colour }) => colour)
            ),
            atSea = [...land.wonderSites()].filter(
              ([, { kind }]) => kind === 'harbour'
            ),
            fault = atSea.flatMap(([key]) => {
              const [x, y] = key.split(',').map(Number) as [number, number],
                [cu, cv] = land.layout.centre(x, y),
                points = bronze.get(key) ?? [],
                nearest = hullFrom(
                  hullOf(points.map(([u, , v]) => [u, v] as const)),
                  [cu, cv],
                  [cu, cv]
                );

              return points.length === 0 ||
                nearest < DOCKS.stand + GAP - 1e-6 ||
                points.some(([u, , v]) => land.heightAt(u, v) >= 0)
                ? [`${key}: ${points.length} points, ${nearest} out`]
                : [];
            });

          expect(
            `${topologyId}: the Colossus at sea, in the water, clear of a ship’s foam at its middle`,
            [atSea.length, [...bronze.keys()].sort(), fault],
            [1, atSea.map(([key]) => key), []]
          );
        }

        onLand.forEach(([key, { wonder: name }]) => {
          const [x, y] = key.split(',').map(Number) as [number, number],
            [cu, cv] = land.layout.centre(x, y),
            points = stoneAt.get(key) ?? [],
            // Its site's outline, all it keeps clear, as it was laid.
            footing = land.wonderFootings().get(key),
            corners = footing === undefined ? [] : siteFootprint(footing),
            hull = hullOf(corners),
            nearest = hullFrom(hull, [cu, cv], [cu, cv]);

          if (
            corners.length === 0 ||
            !points.every(([u, , v]) => insideBy(hull, [u, v], -1e-6))
          ) {
            faults.push(
              `${topologyId} ${name} at ${key}: no site, or its look past it`
            );
          }

          if (nearest < UNIT_ROOM + GAP - 1e-6) {
            faults.push(
              `${topologyId} ${name} at ${key}: ${nearest.toFixed(
                3
              )} from its middle`
            );
          }

          if (
            [...points.map(([u, , v]) => [u, v] as const), ...corners].some(
              ([u, v]) => land.heightAt(u, v) < 0
            )
          ) {
            faults.push(`${topologyId} ${name} at ${key}: in the water`);
          }

          // Its site, drawn in a little: no field under it, and no farm on its square.
          const under = (fieldsAt.get(key) ?? []).filter(([u, , v]) =>
            insideBy(hull, [u, v], 0.005)
          );

          if (under.length > 0) {
            faults.push(
              `${topologyId} ${name} at ${key}: ${under.length} of its fields’ points under it`
            );
          }

          if (farmsAt.has(key)) {
            faults.push(
              `${topologyId} ${name} at ${key}: a farm on its square`
            );
          }
        });

        expect(
          `${topologyId}: fields beside a Wonder on its square, round it`,
          onLand.some(([key]) => (fieldsAt.get(key) ?? []).length > 0),
          true
        );

        land.showTowns(false, 0, 0);
        expect(
          `${topologyId}: none with the towns hidden, nor the Great Wall’s run`,
          [laidStone(land).size, laidIn(land, [GREAT_WALL_STONE]).size],
          [0, 0]
        );
        land.showTowns(true, 0, 0);
        expect(
          `${topologyId}: the Great Wall’s run again with the towns shown`,
          [...laidIn(land, [GREAT_WALL_STONE]).keys()].sort(),
          [...land.wallPieces().keys()].sort()
        );
      }

      // A Wonder built two squares out, its city's neighbours all mined: laid where it stands as a fresh map lays it,
      //  though nothing beside it changed; then hidden with the towns (`t`), and shown again, as the map's kept chunks
      //  are taken again.
      {
        // Where the city stands: somewhere a square two out from it is in a chunk none of the squares beside it are.
        //  Every other square of its area is mined, so its Wonders stand there, laid only as their own squares are.
        const besideOf = (
            world: World,
            [x, y]: readonly [number, number]
          ): [number, number][] =>
            world
              .topology()
              .directions()
              .map((direction) => world.topology().neighbour(x, y, direction))
              .filter((next): next is [number, number] => next !== null),
          probe = worldOf(topologyId, [2, 2], [], 8),
          keys = new Land(probe.world),
          // Its area's squares two out, in a chunk none of the squares beside it are, on land.
          farOf = (centre: readonly [number, number]) => {
            const ring1 = besideOf(probe.world, centre),
              near = new Set(
                [centre, ...ring1].map(([x, y]) => keys.overlayKeyOf(x, y))
              ),
              ring2 = new Set(
                ring1.flatMap((square) =>
                  besideOf(probe.world, square).map(([x, y]) => `${x},${y}`)
                )
              );

            ring1.forEach(([x, y]) => ring2.delete(`${x},${y}`));
            ring2.delete(`${centre[0]},${centre[1]}`);

            return [...ring2]
              .map((key) => key.split(',').map(Number) as [number, number])
              .filter(
                ([x, y]) =>
                  !near.has(keys.overlayKeyOf(x, y)) &&
                  !probe.world.get(x, y).isWater
              );
          },
          // The first, along the rows, of the land's squares two from its edges.
          centre = Array.from(
            { length: (size - 4) * (size - 8) },
            (_, index): [number, number] => [
              2 + (index % (size - 4)),
              2 + Math.floor(index / (size - 4)),
            ]
          ).find((each) => farOf(each).length >= 2)!,
          far = new Set(farOf(centre).map(([x, y]) => `${x},${y}`)),
          out = worldOf(topologyId, centre, ['Pyramids'], 8),
          beside = besideOf(out.world, centre);

        out.city.tiles
          .filter(({ x, y }) => !far.has(`${x},${y}`))
          .forEach(({ x, y }) =>
            out.tiles[y * size + x]!.improvements.push({ _: 'Mine' })
          );

        const played = new Land(out.world),
          { overlays, stage } = recording();

        played.queueAll(0, 0);
        played.build(stage, null);
        out.city.improvements.push(wonder('GreatLibrary'));
        played.changed([[centre[0], centre[1]]], 0, 0);
        played.build(stage, null);

        const fresh = new Land(out.world),
          { overlays: freshOverlays, stage: freshStage } = recording(),
          library = [...played.wonderSites()].find(
            ([, { wonder: name }]) => name === 'GreatLibrary'
          )?.[0],
          mine = written(overlays);

        fresh.queueAll(0, 0);
        fresh.build(freshStage, null);
        expect(
          `${topologyId}: a Wonder built two squares out, its city’s neighbours mined, laid there as a fresh map lays it`,
          [
            library !== undefined &&
              far.has(library) &&
              !beside.some(([x, y]) => `${x},${y}` === library),
            [...written(freshOverlays)]
              .filter(([key, laid]) => laid !== mine.get(key))
              .map(([key]) => key),
          ],
          [true, []]
        );

        const shown = stoneIn(overlays);

        played.showTowns(false, 0, 0);
        played.build(stage, null);

        const hidden = stoneIn(overlays);

        played.showTowns(true, 0, 0);
        played.build(stage, null);
        expect(
          `${topologyId}: its Wonders hidden with the towns, and shown again`,
          [shown > 0, hidden, stoneIn(overlays) === shown],
          [true, 0, true]
        );
      }

      // The Great Wall's run reaching into a chunk its gate isn't in, where none of the tiles beside its city or its
      //  gate are (#1485): hidden with the towns (`t`), and laid again when a mine under its gate moves it.
      {
        const gateOf = (from: Land) =>
            [...from.wallPieces()].find(([, { gate }]) => gate)?.[0],
          tileOf = (key: string) =>
            key.split(',').map(Number) as [number, number],
          // Whether any of `keys` is in a chunk none of the tiles on or beside `near` are.
          apartFrom = (
            from: Land,
            world: World,
            keys: string[],
            near: string[]
          ): boolean => {
            const topology = world.topology(),
              chunks = new Set(
                near.map(tileOf).flatMap(([x, y]) =>
                  [
                    [x, y] as [number, number],
                    ...topology
                      .directions()
                      .map((direction) => topology.neighbour(x, y, direction))
                      .filter(
                        (next): next is [number, number] => next !== null
                      ),
                  ].map(([nx, ny]) => from.overlayKeyOf(nx, ny))
                )
              );

            return keys.some(
              (key) => !chunks.has(from.overlayKeyOf(...tileOf(key)))
            );
          },
          // Every place the city might stand, along the rows, of the land's tiles two from its edges.
          centres = Array.from(
            { length: (size - 4) * (size - 8) },
            (_, index): [number, number] => [
              2 + (index % (size - 4)),
              2 + Math.floor(index / (size - 4)),
            ]
          ),
          // A city there with the Wall, a mine under `mined`.
          walledAt = (centre: [number, number], mined?: string) => {
            const made = worldOf(topologyId, centre, ['GreatWall'], 8);

            if (mined !== undefined) {
              const [x, y] = tileOf(mined);

              made.tiles[y * size + x]!.improvements.push({ _: 'Mine' });
            }

            const land = new Land(made.world);

            return { ...made, land, gate: gateOf(land) };
          },
          // Where the run has a tile to hide apart from the city and the gate: as it's first laid, or as it is with a
          //  mine under that gate, which not every grid has of the first.
          hiding = (() => {
            for (const centre of centres) {
              const first = walledAt(centre).gate;

              for (const mined of [undefined, first]) {
                const made = walledAt(centre, mined);

                if (
                  made.gate !== undefined &&
                  apartFrom(
                    made.land,
                    made.world,
                    [...made.land.wallPieces().keys()],
                    [`${centre[0]},${centre[1]}`, made.gate]
                  )
                ) {
                  return made;
                }
              }
            }
          })()!,
          { overlays, stage } = recording(),
          // The chunks with any of the Wall's stone on them.
          walled = () => {
            const colour = rgb(GREAT_WALL_STONE);

            return [...overlays]
              .filter(([, mesh]) =>
                mesh?.colours.some(
                  (_, index) =>
                    index % 3 === 0 &&
                    colour.every(
                      (part, n) =>
                        Math.abs(mesh.colours[index + n]! - part) < 1e-4
                    )
                )
              )
              .map(([key]) => key)
              .sort();
          };

        hiding.land.queueAll(0, 0);
        hiding.land.build(stage, null);

        const shown = walled();

        hiding.land.showTowns(false, 0, 0);
        hiding.land.build(stage, null);

        const hidden = walled();

        hiding.land.showTowns(true, 0, 0);
        hiding.land.build(stage, null);
        expect(
          `${topologyId}: the Great Wall’s run in a chunk away from its city and gate, hidden with the towns, and shown again`,
          [shown.length > 1, hidden, walled()],
          [true, [], shown]
        );

        // Where the run a mine under its gate moves changes apart from the gate, old and new.
        const moving = (() => {
            for (const centre of centres) {
              const made = walledAt(centre);

              if (made.gate === undefined) {
                continue;
              }

              const after = walledAt(centre, made.gate),
                was = [...made.land.wallPieces().keys()],
                is = [...after.land.wallPieces().keys()];

              if (
                after.gate !== undefined &&
                apartFrom(
                  made.land,
                  made.world,
                  [
                    ...was.filter((key) => !is.includes(key)),
                    ...is.filter((key) => !was.includes(key)),
                  ],
                  [made.gate, after.gate]
                )
              ) {
                return made;
              }
            }
          })()!,
          [x, y] = tileOf(moving.gate!),
          played = recording();

        moving.land.queueAll(0, 0);
        moving.land.build(played.stage, null);
        moving.tiles[y * size + x]!.improvements.push({ _: 'Mine' });
        moving.land.changed([[x, y]], 0, 0);
        moving.land.build(played.stage, null);

        const fresh = new Land(moving.world),
          loaded = recording(),
          mine = written(played.overlays);

        fresh.queueAll(0, 0);
        fresh.build(loaded.stage, null);
        expect(
          `${topologyId}: a mine under the Great Wall’s gate moves its run, laid in every chunk as a fresh map lays it`,
          [
            gateOf(moving.land) !== moving.gate,
            [...written(loaded.overlays)]
              .filter(([key, laid]) => laid !== mine.get(key))
              .map(([key]) => key),
          ],
          [true, []]
        );
      }

      // A city on the coast: one neighbour of sea, the square its quay's street runs down to, and the sea all round
      //  two out; a hill beside it with a hut on it. The Colossus at sea two out, not on its quay; the Lighthouse on
      //  the coast; the Oracle not on the hill the hut takes. And what's worked out again: only for a change near a
      //  Wonder, or to a city's Wonders.
      {
        const centre = [10, 10] as const,
          coast = worldOf(
            topologyId,
            centre,
            ['Colossus', 'Lighthouse', 'Oracle'],
            8
          ),
          topology = coast.world.topology(),
          beside = topology
            .directions()
            .map((direction) =>
              topology.neighbour(centre[0], centre[1], direction)
            )
            .filter((next): next is [number, number] => next !== null),
          ring1 = new Set(beside.map(([x, y]) => `${x},${y}`)),
          quay = beside[0]!,
          hill = beside[Math.floor(beside.length / 2)]!,
          tileAt = ([x, y]: readonly [number, number]) =>
            coast.tiles[y * size + x]!,
          sea = (at: readonly [number, number]) => {
            Object.assign(tileAt(at), {
              terrain: { _: 'Ocean', __: ['Ocean'], features: [] },
              improvements: [],
              isWater: true,
            });
          };

        coast.city.tiles
          .filter(
            ({ x, y }) =>
              !ring1.has(`${x},${y}`) && (x !== centre[0] || y !== centre[1])
          )
          .forEach(({ x, y }) => sea([x, y]));
        sea(quay);
        Object.assign(tileAt(hill), {
          terrain: { _: 'Hills', __: ['Hills'], features: [] },
          goodyHut: { _: 'GoodyHut' },
        });

        const coastal = new Land(coast.world),
          placed = Object.fromEntries(
            [...coastal.wonderSites()].map(([key, { wonder, kind }]) => [
              wonder,
              { key, kind },
            ])
          );

        expect(
          `${topologyId}: on the coast, the Colossus at sea two out, not on its quay; the Lighthouse on the coast; the Oracle not on the hut’s hill`,
          [
            placed.Colossus?.kind,
            placed.Colossus !== undefined &&
              !ring1.has(placed.Colossus.key) &&
              placed.Colossus.key !== `${quay[0]},${quay[1]}`,
            placed.Lighthouse?.kind,
            placed.Oracle !== undefined &&
              placed.Oracle.key !== `${hill[0]},${hill[1]}`,
          ],
          ['harbour', true, 'coast', true]
        );

        // Squares far from it, a city founded far off with no Wonders, and a road built and a unit stepping in its
        //  area: worked out as they were, as none moves a Wonder. A mine dug in its area, and the city's Wonders:
        //  worked out again.
        const kept = coastal.wonderSites(),
          far = tileAt([25, 3]);

        far.improvements.push({ _: 'Road' });
        coastal.changed([[25, 3]], 0, 0);

        const afterFar = coastal.wonderSites();

        (tileAt([28, 3]) as { city: unknown }).city = {
          id: 'City-Far',
          name: 'Far',
          growth: { size: 1 },
          improvements: [],
        };
        coastal.changed([[28, 3]], 0, 0);

        const afterFounded = coastal.wonderSites();

        tileAt(beside[1]!).improvements.push({ _: 'Road' });
        (tileAt(beside[1]!) as { units: unknown[] }).units.push({
          id: 'Warrior-1',
        });
        coastal.changed([beside[1]!], 0, 0);

        const afterNear = coastal.wonderSites();

        tileAt(beside[1]!).improvements.push({ _: 'Mine' });
        coastal.changed([beside[1]!], 0, 0);

        const afterMine = coastal.wonderSites();

        coast.city.improvements.push(wonder('Pyramids'));
        coastal.changed([[centre[0], centre[1]]], 0, 0);

        expect(
          `${topologyId}: worked out again only for what moves a Wonder: a mine in its area, a city’s Wonders`,
          [
            afterFar === kept,
            afterFounded === kept,
            afterNear === kept,
            afterMine === kept,
            [...coastal.wonderSites().values()].some(
              ({ wonder: name }) => name === 'Pyramids'
            ),
          ],
          [true, true, true, false, true]
        );
      }
    }
  );

  expect(
    'on every grid, each placeholder clear of the unit’s stand at its square’s middle, and out of the water',
    faults,
    []
  );

  // By hand, on the square grid: what a Wonder's site reads of the land, through `Land`.
  {
    const centre = [10, 10] as const,
      // The squares a fat cross round (`cx`, `cy`), as Civ1's rules send a city's area, but its corners.
      crossOf = ([cx, cy]: readonly [number, number], reach = 2) =>
        Array.from({ length: (reach * 2 + 1) ** 2 }, (_, index) => [
          cx - reach + (index % (reach * 2 + 1)),
          cy - reach + Math.floor(index / (reach * 2 + 1)),
        ])
          .filter(
            ([x, y]) =>
              Math.abs(x! - cx) !== reach || Math.abs(y! - cy) !== reach
          )
          .map(([x, y]) => ({ x: x!, y: y! })),
      // A world of grassland but where `terrainAt` says, with a city at `centre` with `wonders`, its area `tiles`.
      handBuilt = (
        wonders: string[],
        terrainAt: (x: number, y: number) => string = () => 'Grassland',
        tiles: { x: number; y: number }[] | undefined = crossOf(centre)
      ) => {
        const made = worldOf('square', centre, wonders, 8);

        made.tiles.forEach((tile) => {
          const terrain = terrainAt(tile.x, tile.y);

          Object.assign(tile, {
            terrain: { _: terrain, __: [terrain], features: [] },
            improvements: [],
            isWater: terrain === 'Ocean',
          });
        });
        Object.assign(made.city, { tiles });

        return made;
      },
      // Where each Wonder stands, by its name, in order: its square and the ground it found.
      placedIn = (land: Land) =>
        Object.fromEntries(
          [...land.wonderSites()]
            .map(([key, { wonder: name, kind }]) => [name, `${key} ${kind}`])
            .sort(([a], [b]) => (a! < b! ? -1 : 1))
        );

    // Mountains, a square never seen and a city in its area: none taken. A river square for the Hanging Gardens, the
    //  next for the Great Library, and the Oracle three steps out, where the area's sent that far. The river runs on
    //  south, as one on its own is a pond, which no Wonder stands in (#1509).
    {
      const areaOf = new Set(crossOf(centre).map(({ x, y }) => `${x},${y}`)),
        free: { [key: string]: string } = {
          '11,10': 'Mountains',
          '9,10': 'Unknown',
          '10,12': 'River',
          '10,13': 'River',
          '8,10': 'Grassland',
          '13,10': 'Grassland',
        },
        made = handBuilt(
          ['HangingGardens', 'GreatLibrary', 'Oracle'],
          (x, y) => free[`${x},${y}`] ?? 'Grassland',
          [...crossOf(centre), { x: 13, y: 10 }]
        );

      // Every other square of its area mined, and a city beside it.
      made.tiles.forEach((tile) => {
        const key = `${tile.x},${tile.y}`;

        if (areaOf.has(key) && free[key] === undefined && key !== '10,10') {
          tile.improvements.push({ _: 'Mine' });
        }
      });
      (made.tiles[10 * size + 10 + 1 - size] as { city: unknown }).city = {
        id: 'City-Other',
        name: 'Other',
        growth: { size: 1 },
        improvements: [],
      };
      (made.tiles[9 * size + 11]!.improvements as { _: string }[]).length = 0;

      expect(
        'by hand: never on mountains, a square never seen or a city; the river preferred; out three steps where the area reaches',
        placedIn(new Land(made.world)),
        {
          GreatLibrary: '8,10 land',
          HangingGardens: '10,12 land',
          Oracle: '13,10 land',
        }
      );
    }

    // A city with no area sent, or an empty one: two steps round it.
    expect(
      'by hand: a city with an empty area sent: the squares two steps round it',
      Object.keys(
        placedIn(new Land(handBuilt(['Pyramids'], undefined, []).world))
      ),
      ['Pyramids']
    );

    // A city's first Wonder, far from any other Wonder city; and a world replaced with nothing released.
    {
      const made = handBuilt([]),
        land = new Land(made.world),
        { overlays, stage } = recording();

      land.queueAll(0, 0);
      land.build(stage, null);
      made.city.improvements.push(wonder('Pyramids'));
      land.changed([[centre[0], centre[1]]], 0, 0);
      land.build(stage, null);

      const first = stoneIn(overlays);

      made.city.improvements.push(wonder('GreatLibrary'));
      land.changed([], 0, 0, true);
      land.build(stage, null);

      expect(
        'by hand: a city’s first Wonder laid; one more laid with the world replaced',
        [
          first > 0,
          Object.keys(placedIn(land)).sort(),
          stoneIn(overlays) > first,
        ],
        [true, ['GreatLibrary', 'Pyramids'], true]
      );
    }

    // Another city's quay: the Colossus not on it; and when that city's sea changes, two steps past the area, where
    //  the map played on has it is where a fresh map does.
    {
      const sea = new Set(['12,10']),
        made = handBuilt(['Colossus', 'Pyramids'], (x, y) =>
          sea.has(`${x},${y}`) ? 'Ocean' : 'Grassland'
        );

      (made.tiles[10 * size + 13] as { city: unknown }).city = {
        id: 'City-Quay',
        name: 'Quay',
        growth: { size: 1 },
        improvements: [],
      };

      const land = new Land(made.world),
        before = placedIn(land).Colossus;

      ['14,9', '14,10', '14,11'].forEach((key) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        Object.assign(made.tiles[y * size + x]!, {
          terrain: { _: 'Ocean', __: ['Ocean'], features: [] },
          isWater: true,
        });
      });
      land.changed(
        [
          [14, 9],
          [14, 10],
          [14, 11],
        ],
        0,
        0
      );

      expect(
        'by hand: another city’s quay kept free, and when its sea changes, the Colossus where a fresh map has it',
        [before !== '12,10 harbour', placedIn(land).Colossus],
        [true, placedIn(new Land(made.world)).Colossus]
      );
    }

    // What the map watches: a special or a hut on a Wonder's square, a city's area widened, and the sea beside its
    //  area. Each moves a Wonder, so the map played on has it where a fresh map does.
    {
      const areaOf = new Set(crossOf(centre).map(({ x, y }) => `${x},${y}`)),
        // A city with `wonders` whose area's all mined but `free`, by key.
        mined = (wonders: string[], free: string[]) => {
          const made = handBuilt(wonders);

          made.tiles.forEach((tile) => {
            const key = `${tile.x},${tile.y}`;

            if (areaOf.has(key) && !free.includes(key) && key !== '10,10') {
              tile.improvements.push({ _: 'Mine' });
            }
          });

          return made;
        },
        // Changes the square at `key` by `change`, tells the map, and says where it has its Wonders, and a fresh one.
        after = (
          made: ReturnType<typeof handBuilt>,
          land: Land,
          key: string,
          change: (tile: (typeof made.tiles)[number]) => void
        ) => {
          const [x, y] = key.split(',').map(Number) as [number, number];

          change(made.tiles[y * size + x]!);
          land.changed([[x, y]], 0, 0);

          return [placedIn(land), placedIn(new Land(made.world))];
        },
        // Where the Pyramids stand, of the two squares left free.
        pyramidsOn = (land: Land) => placedIn(land).Pyramids!.split(' ')[0]!;

      {
        const made = mined(['Pyramids'], ['11,10', '9,10']),
          land = new Land(made.world),
          [played, fresh] = after(made, land, pyramidsOn(land), (tile) => {
            tile.terrain.features = [{ _: 'Wheat' }] as never;
          });

        expect('by hand: a special on its square moves it', played, fresh);
      }

      {
        // One a mark stands for, a deposit once its advance is known, say, moves nothing, on the map played on or on a
        //  fresh one (#2141).
        const made = mined(['Pyramids'], ['11,10', '9,10']),
          land = new Land(made.world),
          before = placedIn(land),
          marked = pyramidsOn(land),
          stop = lookUpMarkedSpecials(({ x, y }) =>
            `${x},${y}` === marked ? [{ special: 'Iron' }] : []
          );

        try {
          const [played, fresh] = after(made, land, marked, () => {});

          expect(
            'by hand: a special a mark brings to its square doesn’t move it',
            [played, fresh],
            [before, before]
          );
        } finally {
          stop();
        }
      }

      {
        const made = mined(['Pyramids'], ['11,10', '9,10']),
          land = new Land(made.world),
          [played, fresh] = after(made, land, pyramidsOn(land), (tile) => {
            tile.goodyHut = { _: 'GoodyHut' } as never;
          });

        expect('by hand: a hut on its square moves it', played, fresh);
      }

      {
        // Nowhere for the Oracle, till its city's area reaches the hill three out.
        const made = mined(['Oracle'], []);

        made.tiles[10 * size + 13]!.terrain = {
          _: 'Hills',
          __: ['Hills'],
          features: [],
        } as never;

        const land = new Land(made.world),
          before = placedIn(land),
          [played, fresh] = after(made, land, '10,10', () => {
            made.city.tiles = [...crossOf(centre), { x: 13, y: 10 }];
          });

        expect(
          'by hand: its city’s area widened to a hill three out: the Oracle there',
          [before, played, fresh],
          [{}, { Oracle: '13,10 land' }, { Oracle: '13,10 land' }]
        );
      }

      {
        // The sea one step past its area: the Lighthouse moves to the coast.
        const made = handBuilt(['Lighthouse']),
          land = new Land(made.world),
          // Worked out first, with no sea near it: on any land.
          before = placedIn(land).Lighthouse?.split(' ')[1],
          [played, fresh] = after(made, land, '13,10', (tile) => {
            Object.assign(tile, {
              terrain: { _: 'Ocean', __: ['Ocean'], features: [] },
              isWater: true,
            });
          });

        expect(
          'by hand: the sea one step past its area: the Lighthouse on the coast, as a fresh map has it',
          [before, played.Lighthouse?.split(' ')[1], played],
          ['land', 'coast', fresh]
        );
      }
    }
  }

  // A Wonder listed twice: one site.
  expect(
    'a Wonder listed twice stands once',
    wonderSites([
      cityOf(['Pyramids', 'Pyramids'], [ground('1,0', 1), ground('0,1', 1)]),
    ]).size,
    1
  );

  // A Wonder named as something every object has: not a crash.
  expect(
    'a Wonder named `constructor` stands on land',
    [
      wonderSiteOf('constructor'),
      [
        ...wonderSites([cityOf(['constructor'], [ground('1,0', 1)])]).values(),
      ].map(({ kind }) => kind),
    ],
    [{ kind: 'land' }, ['land']]
  );
}

// Each Wonder's own look (`wonderLooks.ts`): every one of Civ1's and Civ2's; each its own, on its footing, standing on
//  the ground, or those at sea from a little under the water's surface, no taller than the plain one; and laid on its
//  square as its look, as big as its site.
{
  const atSea = Object.keys(WONDER_SITES).filter(
      (wonder) => WONDER_SITES[wonder]!.kind === 'harbour'
    ),
    names = [
      ...new Set([...Object.keys(Civ1Wonders), ...Object.keys(Civ2Wonders)]),
    ],
    [across, deep] = WONDER_LOOK_FOOTING,
    // The corners of each part's box, turned and tipped as it's drawn, across, up and deep.
    cornersOf = (look: (typeof WONDER_FALLBACK)[number]) => {
      const [x, y, z] = look.at,
        [w, h, d] = look.size,
        turn = new Euler(look.tip ?? 0, look.turn ?? 0, 0, 'YXZ');

      return [-1, 1].flatMap((a) =>
        [0, 1].flatMap((b) =>
          [-1, 1].map((c) => {
            const corner = new Vector3((a * w) / 2, b * h - h / 2, (c * d) / 2)
              .applyEuler(turn)
              .add(new Vector3(x, y + h / 2, z));

            return [corner.x, corner.y, corner.z] as const;
          })
        )
      );
    },
    faults: string[] = [];

  names.forEach((name) => {
    const look = wonderLookOf(name);

    if (look === WONDER_FALLBACK) {
      faults.push(`${name}: no look`);
    }
  });

  [
    ...Object.entries(WONDER_LOOKS),
    ['fallback', WONDER_FALLBACK] as const,
  ].forEach(([name, look]) => {
    // A pyramid's, an obelisk's foot square, and neither tipped, nor a gable: drawn as the table says only so.
    look
      .filter(({ shape }) => ['pyramid', 'obelisk', 'gable'].includes(shape))
      .forEach(({ shape, size, tip }) => {
        if ((tip ?? 0) !== 0 || (shape !== 'gable' && size[0] !== size[2])) {
          faults.push(`${name}: a ${shape} ${size} tipped ${tip}`);
        }
      });

    const corners = look.flatMap(cornersOf),
      tallest = Math.max(...corners.map(([, y]) => y));

    if (
      corners.some(
        ([x, y, z]) =>
          Math.abs(x) > across / 2 + 1e-9 ||
          Math.abs(z) > deep / 2 + 1e-9 ||
          y < (atSea.includes(name) ? -0.05 : 0) - 1e-9
      ) ||
      !(tallest > 0.05 && tallest <= 0.3)
    ) {
      faults.push(`${name}: off its footing or ${tallest} tall`);
    }
  });

  if (
    new Set(Object.values(WONDER_LOOKS).map((look) => JSON.stringify(look)))
      .size !== Object.keys(WONDER_LOOKS).length
  ) {
    faults.push('two Wonders look alike');
  }

  expect(
    'each Wonder its own look, on its footing, on the ground (those at sea from a little under the surface), taller than a house and no taller than the plain one; none alike',
    faults,
    []
  );
}

// The Great Wall's run (`wallRuns`): along its city's edge from its own square, through the squares beside each across
//  an edge, as far out as its own, as far as `WALL_REACH` each way; hills first; none through a Wonder's square, a
//  special, or ground that's taken; none where only its own square suits; chosen after every Wonder, so none moves.
{
  // A city at 0,0 on a square grid, its outer edge to the east, x = 2, from y = -2 to 2, edges up and down it.
  const edges = (key: string) => {
      const [x, y] = key.split(',').map(Number) as [number, number];

      return [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ].map(([ex, ey]) => `${ex},${ey}`);
    },
    edge = (as: (y: number) => Partial<WonderGround> = () => ({})) =>
      [-2, -1, 0, 1, 2].map((y) => ground(`2,${y}`, 2, as(y))),
    runOf = (city: WonderCity) => {
      const placed = wonderSites([city]),
        before = JSON.stringify([...placed]),
        runs = wallRuns([city], placed, edges);

      return {
        sites: byWonder(placed),
        moved: JSON.stringify([...placed]) !== before,
        run: [...runs.keys()].sort(),
        gate: [...runs].filter(([, { gate }]) => gate).map(([key]) => key),
        joins: Object.fromEntries(
          [...runs].map(([key, { joins }]) => [key, [...joins].sort()])
        ),
      };
    },
    open = runOf(cityOf(['GreatWall'], edge())),
    // Hills at the north end: its own square there, as its site prefers them, and its run down from it.
    hills = runOf(
      cityOf(
        ['GreatWall'],
        edge((y) => ({ hill: y < 0 }))
      )
    ),
    // The Pyramids, then the Wall, which takes the next square: the run stops at the Pyramids'.
    beside = runOf(
      cityOf(
        ['GreatWall', 'Pyramids'],
        [ground('1,0', 1), ...edge((y) => ({ special: y === 2 }))]
      )
    ),
    alone = runOf(
      cityOf(
        ['GreatWall'],
        edge((y) => ({ taken: y !== 0, steep: y !== 0 }))
      )
    );

  expect(
    'the Great Wall’s run along its city’s edge, its gate its own square, two each way at most; hills first; stopping at a special or another Wonder’s square; none where only its own suits; no Wonder moved',
    [
      open.run.length,
      open.gate,
      open.joins[open.gate[0]!]!.length,
      open.moved,
      hills.sites.GreatWall,
      hills.run.includes('2,-2') && hills.run.includes('2,-1'),
      beside.run.includes('2,2'),
      beside.sites.Pyramids,
      alone.run,
    ],
    [
      // As far each way as the edge goes, from its own square, at most `WALL_REACH`.
      (() => {
        const y = Number(open.sites.GreatWall!.split(',')[1]);

        return 1 + Math.min(WALL_REACH, y + 2) + Math.min(WALL_REACH, 2 - y);
      })(),
      [open.sites.GreatWall],
      open.sites.GreatWall === '2,-2' || open.sites.GreatWall === '2,2' ? 1 : 2,
      false,
      hills.sites.GreatWall,
      true,
      false,
      '1,0',
      [],
    ]
  );
}

// Hills first, and stopping at another Wonder's square, where a run has a choice: from its gate, three squares beside it
//  across an edge, one of them hills, whichever the city's seed would have next; and one of them another Wonder's.
{
  const ringed = (hill: string | null) =>
      ['2,0', '2,1', '2,-1', '3,0'].map((at) =>
        ground(at, 2, { hill: at === hill })
      ),
    edges = (key: string) => (key === '2,0' ? ['2,1', '2,-1', '3,0'] : ['2,0']),
    runOf = (seed: number, hill: string | null, other: string | null) =>
      [
        ...wallRuns(
          [cityOf(['GreatWall', 'Pyramids'], ringed(hill), '0,0', seed)],
          new Map<string, WonderPlace>([
            ['2,0', { city: '0,0', wonder: 'GreatWall', kind: 'line' }],
            ...(other === null
              ? []
              : [
                  [
                    other,
                    { city: '0,0', wonder: 'Pyramids', kind: 'land' },
                  ] as [string, WonderPlace],
                ]),
          ]),
          edges
        ).keys(),
      ].filter((key) => key !== '2,0'),
    seeds = Array.from({ length: 24 }, (_, seed) => seed + 1),
    beside = ['2,1', '2,-1', '3,0'];

  expect(
    'the Great Wall’s run takes the hills beside it before flat land, whatever its city’s seed; and never another Wonder’s square, on its own ring',
    [
      // Two of the three each time, one each way: with no hills, not the same two for every seed.
      new Set(seeds.map((seed) => runOf(seed, null, null).sort().join())).size >
        1,
      beside.flatMap((hill) =>
        seeds.filter((seed) => runOf(seed, hill, null)[0] !== hill)
      ),
      beside.flatMap((other) =>
        seeds.filter((seed) => {
          const run = runOf(seed, null, other);

          return run.length !== 2 || run.includes(other);
        })
      ),
    ],
    [true, [], []]
  );
}

// An aqueduct's run (`aqueductRuns`): from its city out, square by square across their edges, to the nearest spring
//  in the hills or mountains, else the nearest river, else a square out; never through a Wonder's square, the Great
//  Wall's run, or ground that's taken; on a mountain only at its end; none for a city with no aqueduct.
{
  // A city at 0,0 on a square grid, its squares those within two steps each way, edges up, down and across.
  const edges = (key: string) => {
      const [x, y] = key.split(',').map(Number) as [number, number];

      return [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ].map(([ex, ey]) => `${ex},${ey}`);
    },
    squares = (
      as: (x: number, y: number) => Partial<WonderGround> = () => ({})
    ) =>
      [-2, -1, 0, 1, 2].flatMap((y) =>
        [-2, -1, 0, 1, 2]
          .filter((x) => x !== 0 || y !== 0)
          .map((x) =>
            ground(`${x},${y}`, Math.max(Math.abs(x), Math.abs(y)), as(x, y))
          )
      ),
    runOf = (
      as: (x: number, y: number) => Partial<WonderGround>,
      wonders: string[] = [],
      aqueduct = true
    ) => {
      const city = {
          ...cityOf(wonders, squares(as)),
          ...(aqueduct ? { aqueduct: true as const } : {}),
        },
        placed = wonderSites([city]),
        runs = aqueductRuns([city], placed, new Map(), edges);

      return {
        placed: [...placed.keys()],
        run: Object.fromEntries(
          [...runs].map(([key, { joins, source }]) => [
            key,
            [[...joins].sort(), source ?? null],
          ])
        ),
      };
    },
    // Hills two out to the east, a river beside it to the south: the hills.
    spring = runOf((x, y) => ({
      hill: x === 2 && y === 0,
      river: x === 0 && y === 1,
    })),
    // A river beside it to the west, and no hills.
    river = runOf((x, y) => ({ river: x === -1 && y === 0 })),
    // A mountain two out to the north, mountains beside it either side of the way there: on the mountain, past them.
    mountain = runOf((x, y) => ({
      steep: (x === 0 && y === -2) || (y === -1 && x !== 0),
    })),
    // Neither: a square out.
    none = runOf(() => ({})),
    // The hills two out to the east, but the square between taken: round it.
    round = runOf((x, y) => ({
      hill: x === 2 && y === 0,
      taken: x === 1 && y === 0,
    })),
    // A Wonder on the hills beside it (the Oracle prefers them), and no others: a square out.
    oracle = runOf((x, y) => ({ hill: x === 1 && y === 0 }), ['Oracle']),
    without = runOf((x, y) => ({ hill: x === 2 && y === 0 }), [], false);

  expect(
    'an aqueduct’s run from its city, square by square, to the nearest hills, else the nearest river, else a square out; on a mountain only at its end; round ground that’s taken; never on a Wonder’s square; none for a city with no aqueduct',
    [
      spring.run,
      river.run,
      mountain.run,
      Object.values(none.run).map(([joins, source]) => [joins, source]),
      Object.keys(round.run).includes('1,0'),
      Object.values(round.run).filter(([, source]) => source === 'spring')
        .length,
      Object.keys(oracle.run).some((key) => oracle.placed.includes(key)),
      Object.values(oracle.run).map(([, source]) => source),
      without.run,
    ],
    [
      { '1,0': [['0,0', '2,0'], null], '2,0': [['1,0'], 'spring'] },
      { '-1,0': [['0,0'], 'river'] },
      { '0,-1': [['0,-2', '0,0'], null], '0,-2': [['0,-1'], 'spring'] },
      [[['0,0'], 'none']],
      false,
      1,
      false,
      ['none'],
      {},
    ]
  );
}

// An aqueduct's course across a square (`aqueductCourse`): straight where that's clear of the middle; else bowed out,
//  away from the middle, no more than it has to be, not round the far side of it.
{
  const straight = aqueductCourse([0, 0], [-0.5, -0.4], [0.5, -0.4], 0.3),
    bowed = aqueductCourse([0, 0], [-0.5, -0.1], [0.5, -0.1], 0.3);

  expect(
    'an aqueduct’s course straight where it’s clear of the middle, else bowed out away from it, clear of it',
    [
      straight.every(([, v]) => Math.abs(v + 0.4) < 1e-9),
      bowed.every(([, v]) => v <= -0.1 + 1e-9),
      Math.min(...bowed.map(([u, v]) => Math.hypot(u, v))) >= 0.3 - 1e-9,
    ],
    [true, true, true]
  );
}

// An aqueduct's run over a bend and a rise is smooth, so its water is one unbroken channel: its course sets off and
//  arrives the ways the tiles either side give, turning a little at a time, bowed out round the middle or not; and its
//  channel climbs as they give, over a rise in its way, with no step or sudden change of slope.
{
  const turnIn = (points: readonly Point[]) =>
      points.slice(2).map(([u, v], at) => {
        const [a, b] = [points[at]!, points[at + 1]!],
          turn =
            Math.atan2(v - b[1], u - b[0]) -
            Math.atan2(b[1] - a[1], b[0] - a[0]);

        return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      }),
    way = Math.SQRT1_2,
    curves = [
      aqueductCourse([0, 0], [-0.5, 0], [0, -0.5], 0.1, [1, 0], [0, -1]),
      aqueductCourse(
        [0, 0],
        [-0.5, -0.1],
        [0.5, -0.1],
        0.3,
        [way, -way],
        [1, 0]
      ),
    ],
    rise = Array.from({ length: AQUEDUCT_SAMPLES + 1 }, (_, at) =>
      Math.abs(at - 16) < 5 ? 0.3 : 0.1
    ),
    tops = aqueductTops(rise, 1, 0.2, 0.25, 0.1, -0.1),
    slopes = tops
      .slice(1)
      .map((top, at) => (top - tops[at]!) * AQUEDUCT_SAMPLES);

  expect(
    'an aqueduct’s course and its channel smooth, carrying on from the tiles either side, over a rise in its way',
    [
      curves.every((points) => Math.max(...turnIn(points)) < 0.3),
      curves.every((points, at) => {
        const [first, second] = points as unknown as [Point, Point],
          leaving = [
            [1, 0],
            [way, -way],
          ][at]!,
          step = Math.hypot(second[0] - first[0], second[1] - first[1]);

        return (
          ((second[0] - first[0]) * leaving[0]! +
            (second[1] - first[1]) * leaving[1]!) /
            step >
          0.99
        );
      }),
      [tops[0], tops[AQUEDUCT_SAMPLES]],
      tops.every((top, at) => top >= rise[at]! - 0.005),
      Math.max(
        ...slopes.slice(1).map((slope, at) => Math.abs(slope - slopes[at]!))
      ) < 0.25,
      // Leaving and arriving as steeply as it's given, with the rise in the way, so it carries straight on.
      Math.abs(slopes[0]! - 0.1) < 0.05 &&
        Math.abs(slopes[AQUEDUCT_SAMPLES - 1]! + 0.1) < 0.05,
    ],
    [true, true, [0.2, 0.25], true, true, true]
  );
}

// Where a run meets the next square in line with its city (`wallJoint`): the same point from either side, at the
//  same end of the edge, on every grid's way across.
{
  const city: [number, number] = [0, 0];

  expect(
    'a joint in line with its city the same from either side',
    (
      [
        [
          [0, 1],
          [0, 2],
        ],
        [
          [1, 0],
          [2, 0],
        ],
        [
          [0.5, Math.sqrt(3) / 2],
          [1, Math.sqrt(3)],
        ],
        [
          [-0.5, Math.sqrt(3) / 2],
          [-1, Math.sqrt(3)],
        ],
      ] as [number, number][][]
    ).map(([a, b]) => {
      const [one, other] = [
        wallJoint(a!, b!, city, 0.3),
        wallJoint(b!, a!, city, 0.3),
      ];

      return Math.hypot(one[0] - other[0], one[1] - other[1]) < 1e-9;
    }),
    [true, true, true, true]
  );
}

// The wall's course across a square (`walls.ts`): its joints the same from either side; clear of the middle; open
//  where a way crosses it.
{
  const city: [number, number] = [-2, 0],
    a: [number, number] = [0, 0],
    up: [number, number] = [0, -1],
    down: [number, number] = [0, 1],
    joints = [wallJoint(a, up, city), wallJoint(a, down, city)],
    course = wallCourse(a, joints, city, 0.3),
    end = wallCourse(a, [joints[0]!], city, 0.3),
    // A way east, straight out across it.
    gaps = wallGaps(course, [[a, [1, 0], 0.03]]),
    // A river along its course near its middle, crossing no length of it.
    alongside = wallGaps(course, [
      [
        [course[6]![0] + 0.01, course[6]![1] - 0.001],
        [course[6]![0] + 0.01, course[6]![1] + 0.001],
        0.03,
      ],
    ]),
    total = courseLength(course),
    lengths = wallLengths(course, gaps);

  expect(
    'the wall’s joints the same from either side, away from its city; its course from joint to joint, or to its end, clear of the middle; open where a way crosses it, at its middle; a run’s end between the ways off its square, turned from its joint; open where a river runs alongside it',
    [
      wallJoint(up, a, city).map((n) => n.toFixed(9)),
      joints[0]![0] > 0,
      [course[0], course[course.length - 1]],
      Math.min(...course.map(([u, v]) => Math.hypot(u, v))) >= 0.3 - 1e-9,
      Math.min(...end.map(([u, v]) => Math.hypot(u, v))) >= 0.3 - 1e-9,
      gaps.length,
      gaps[0]![0] < total / 2 && gaps[0]![1] > total / 2,
      lengths.every(
        ({ from, to }) =>
          Math.abs(from[1] - 0) > 0.03 || Math.abs(to[1] - 0) > 0.03
      ),
      // A run's end, its joint to the north, its city south-east, with ways off every eighth of a turn: away from the
      //  city, turned from the joint, halfway between the two ways either side, not along the way north-west.
      +wallEnd(
        [0, 0],
        [0, -0.5],
        [2, 2],
        Array.from({ length: 8 }, (_, index): [number, number] => [
          Math.cos((index * Math.PI) / 4),
          Math.sin((index * Math.PI) / 4),
        ])
      ).toFixed(6),
      +wallEnd([0, 0], [0, -0.5], [2, 2], []).toFixed(6),
      alongside.length === 1 &&
        alongside[0]![0] < total / 2 &&
        alongside[0]![1] > total / 2,
    ],
    [
      joints[0]!.map((n) => n.toFixed(9)),
      true,
      [joints[0], joints[1]],
      true,
      true,
      1,
      true,
      true,
      +(-Math.PI + Math.PI / 8).toFixed(6),
      +((-3 * Math.PI) / 4).toFixed(6),
      true,
    ]
  );
}

// On every grid, across a square of an even row and an odd, between each two edges it may join across, and from each
//  to a run's end, for a city anywhere it may be: some bow keeps all its straight lengths clear of the middle, so none's
//  laid through a unit there.
(['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const topology = topologyFor({ width: 20, height: 20, topologyId }),
      layout = groundLayoutFor({
        width: 20,
        height: 20,
        topologyId,
        wrapsY: topology.wrapsY(),
      }),
      through: string[] = [];
    let tried = 0;

    [10, 11].forEach((y) => {
      const centre = layout.centre(10, y),
        toward = (direction: Parameters<typeof topology.offset>[0]): Point => {
          const [dx, dy] = topology.offset(direction, 10, y);

          return layout.centre(10 + dx, y + dy);
        },
        beside = topology.edgeDirections().map(toward),
        ways = topology.directions().map((direction): Point => {
          const [u, v] = toward(direction);

          return [u - centre[0], v - centre[1]];
        });

      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const city = layout.centre(10 + dx, y + dy),
            toCity: Point = [city[0] - centre[0], city[1] - centre[1]],
            away = Math.hypot(...toCity);

          // Not on the square, nor beside it: a wall's on its city's edge, two squares out.
          if (away < 1.5 || away > 3) {
            continue;
          }

          const out = (at: Point): number =>
            Math.hypot(at[0] - city[0], at[1] - city[1]);

          beside.forEach((a, first) =>
            [null, ...beside.slice(first + 1)].forEach((b) => {
              // As many steps out as the square itself, as each square of a run is: within 0.65 of as far, by its middle.
              if (
                [a, b].some(
                  (each) => each !== null && Math.abs(out(each) - away) > 0.65
                )
              ) {
                return;
              }

              const joints = [a, b]
                  .filter((each): each is Point => each !== null)
                  .map((each) => wallJoint(centre, each, city)),
                course = wallCourse(
                  centre,
                  joints,
                  toCity,
                  GREAT_WALL_CLEAR,
                  b === null
                    ? wallEnd(centre, joints[0]!, toCity, ways)
                    : undefined
                );
              let nearest = Infinity;

              course.slice(1).forEach((to, index) => {
                const from = course[index]!;

                for (let along = 0; along <= 1; along += 0.05) {
                  nearest = Math.min(
                    nearest,
                    Math.hypot(
                      from[0] + (to[0] - from[0]) * along - centre[0],
                      from[1] + (to[1] - from[1]) * along - centre[1]
                    )
                  );
                }
              });
              tried++;

              if (nearest < GREAT_WALL_CLEAR - 1e-9) {
                through.push(
                  `${y} ${dx},${dy} ${first} ${b}: ${nearest.toFixed(4)}`
                );
              }
            })
          );
        }
      }
    });

    expect(
      `${topologyId}: the wall’s course clear of the middle all along, wherever it joins and its city is`,
      [tried > 50, through.slice(0, 6)],
      [true, []]
    );
  }
);

// `names.wonder` as a set of models' manifest names it (`modelSet.ts`): by the engine's name for each Wonder, drawn by a
//  model the set has, and by none that draws a plant or a special.
{
  const manifestOf = (
      wonder: unknown,
      extra: Record<string, unknown> = {}
    ) => ({
      schema: 1,
      kind: 'models',
      id: 'example',
      name: 'Example',
      source: 'hosted',
      licence: { name: 'CC0', url: 'https://example.com' },
      credits: [
        {
          work: 'A work',
          author: 'Someone',
          url: 'https://example.com',
          licence: { name: 'CC0', url: 'https://example.com' },
        },
      ],
      scale: 0.1,
      models: {
        a: { file: 'a.glb' },
        b: { file: 'b.glb' },
        c: { file: 'c.glb' },
      },
      names: { unit: { Warrior: 'a' }, wonder, ...extra },
    }),
    read = (wonder: unknown, extra?: Record<string, unknown>) => {
      const manifest = readModelManifest(manifestOf(wonder, extra));

      return typeof manifest === 'string' ? manifest : 'ok';
    };

  expect(
    'a set’s Wonders read by the engine’s names, each model with those it draws; a name not letters, a model it hasn’t, one drawing a unit, a plant or a special, or not a list: refused',
    [
      read({ Pyramids: 'b', EiffelTower: 'c' }),
      read(undefined),
      [
        ...wondersOf(
          readModelManifest(
            manifestOf({ Pyramids: 'b', Oracle: 'b' })
          ) as ModelManifest
        ),
      ],
      [
        read({ 'Great Wall': 'b' }),
        read({ Pyramids: 'z' }),
        read({ Pyramids: 'b' }, { plant: { conifer: 'b' } }),
        read({ Pyramids: 'b' }, { special: { Horse: ['c', 'b'] } }),
        read({ Pyramids: 'a' }),
        read(['b']),
      ].map((said) => said !== 'ok'),
    ],
    ['ok', 'ok', [['b', ['Pyramids', 'Oracle']]], Array(6).fill(true)]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL wonderSites: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS wonderSites (${checks} checks)\n`);
