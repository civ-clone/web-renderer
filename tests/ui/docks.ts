// A city's docks (`docks.ts`, docs/3d-renderer.md §7.3): a Harbour's pier out from its quay's shore past the town,
//  beside the street down to it, to the side away from a ship in port, as far out as leaves the sea square's middle
//  clear; none where the land doesn't meet the sea near enough; the sea squares it reaches keeping clear of it; its
//  look in each era; and, on every grid's land as it's laid, where it's laid, clear of the town and of ships.

import {
  DOCKS,
  DOCK_LOOKS,
  PIERS_APART,
  PIER_HEAD,
  TIMBER,
  dockLookOf,
  nearestOf,
  pierClearOf,
  pierOf,
  pierReach,
  pierSides,
} from '@civ-clone/ui-map-3d/overlay/docks';
import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  LIGHTHOUSE,
  OverlayPlace,
  layOverlay,
  soup,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import {
  GAP,
  UNIT_ROOM,
  WALLS,
  quayOf,
} from '@civ-clone/ui-map-3d/overlay/sprawl';
import {
  IN_FRONT_OF_CITY,
  UNIT_SCALE,
} from '@civ-clone/ui-map-3d/markers/drawMarker';
import Land from '@civ-clone/ui-map-3d/Land';
import { HARBOUR_CUT } from '@civ-clone/ui-map-3d/terrain/relief';
import World from '@civ-clone/ui-map/components/World';
import { Era } from '@civ-clone/ui-protocol/types';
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

type Point = readonly [number, number];

const near = (value: number) => Math.round(value * 1000) / 1000,
  // How far `p` is from the segment `a`–`b`.
  distanceTo = (p: Point, a: Point, b: Point): number => {
    const du = b[0] - a[0],
      dv = b[1] - a[1],
      t = Math.max(
        0,
        Math.min(
          1,
          ((p[0] - a[0]) * du + (p[1] - a[1]) * dv) / (du * du + dv * dv)
        )
      );

    return Math.hypot(p[0] - a[0] - du * t, p[1] - a[1] - dv * t);
  },
  // A square at (5, 5) on the square grid, its neighbours' middles `apart` off, the land under the sea from `shore`
  //  out from its middle every way across and down, or along the way to its corner, `diagonal`.
  placeAt = (shore: number, apart = 1, diagonal = false) => ({
    centre: [5.5, 5.5] as const,
    toward: ([dx, dy]: readonly [number, number]) =>
      [5.5 + dx * apart, 5.5 + dy * apart] as const,
    owns: (u: number, v: number) => Math.floor(u) === 5 && Math.floor(v) === 5,
    heightAt: (u: number, v: number) =>
      (
        diagonal
          ? (u + v - 11) / Math.SQRT2 > shore
          : Math.abs(v - 5.5) > shore || Math.abs(u - 5.5) > shore
      )
        ? -0.05
        : 0.05,
  }),
  // Its neighbours' middles 1.1 off, and, northwards (-`v`), a river across the street's line on its square, its water
  //  from 0.47 out to the square's edge, 0.5; then dry land; then the sea, from a little past 0.6.
  riverAt = () => ({
    ...placeAt(0.6, 1.1),
    heightAt: (_u: number, v: number) =>
      (5.5 - v > 0.47 && 5.5 - v < 0.5) || 5.5 - v > 0.6025 ? -0.05 : 0.05,
  }),
  // That river's course, and its channel.
  river = [[5, 5.015] as Point, [6, 5.015] as Point] as const,
  channels: [Point, Point, number][] = [[...river, 0.02]],
  // Two seeds whose piers run either side of the street down to the sea, south.
  [left, right] = [1, 2].map((seed) => pierOf(placeAt(0.5), [0, 1], seed)) as [
    NonNullable<ReturnType<typeof pierOf>>,
    NonNullable<ReturnType<typeof pierOf>>
  ];

// The pier: from a little back from where the land meets the sea, 0.6 down, out its length southwards, beside the
//  street; down to the south, either side as its seed has it; out to the east or the west, to the side away from where
//  a ship in port stands in front of the city's buildings (+v), whatever its seed.
{
  const shore = 0.6,
    pier = pierOf(placeAt(shore, 1.2), [0, 1], 1)!,
    aside = Math.abs(pier.from[0] - 5.5),
    sides = (quay: Point) => [
      ...new Set(
        Array.from({ length: 16 }, (_, seed) =>
          Math.sign(pierOf(placeAt(0.5), quay, seed)!.from[1] - 5.5)
        )
      ),
    ];

  expect(
    'a pier: out along the way to its quay, beside the street, from a little back from the shore, its length out; south either side by seed, east or west away from a ship in port',
    [
      pier.along,
      near(aside),
      // The first point it looks at past the shore, within a step of it, back `inland`.
      pier.from[1] - 5.5 > shore - DOCKS.inland &&
        pier.from[1] - 5.5 <= shore - DOCKS.inland + DOCKS.step,
      near(pier.to[1] - pier.from[1]),
      near(pier.to[0] - pier.from[0]),
      Math.sign(left.from[0] - 5.5) !== Math.sign(right.from[0] - 5.5),
      sides([1, 0]),
      sides([-1, 0]),
    ],
    [
      [0, 1],
      DOCKS.aside,
      true,
      near(DOCKS.inland + DOCKS.length),
      0,
      true,
      [-1],
      [-1],
    ]
  );
}

// Down to the south, the side with fewer of the city's other sea squares beside it, ahead of the city, so fewer ships
//  sailing out to them pass over it, then as its seed has it; the sea beside the city and behind it, which no ship
//  sails out to past it, not counted (#1469); and where there's no room on the side it'd have, the other.
{
  const sides = (others: Point[]) => [
      ...new Set(
        Array.from({ length: 16 }, (_, seed) =>
          pierSides([5.5, 5.5], [5.5, 6.5], seed, others).join()
        )
      ),
    ],
    // The side seed 1 has a pier first, -u for +1 (`across`, facing south, is -u), and the sea only on the other side
    //  of the street, so there's no room on its own.
    first = pierSides([5.5, 5.5], [5.5, 6.5], 1)[0],
    steep = {
      ...placeAt(0.6),
      heightAt: (u: number, v: number) =>
        v - 5.5 > 0.5 && Math.sign(u - 5.5) === first ? -0.05 : 0.05,
    },
    fallen = pierOf(steep, [0, 1], 1),
    // Neither side meets the sea.
    walled = {
      ...placeAt(0.6),
      heightAt: () => 0.05,
    };

  expect(
    'a pier down to the south on the side with fewer sea squares beside it ahead of the city, then by seed; on the other where there’s no room on its own',
    [
      sides([[6.5, 6.5]]),
      sides([[4.5, 6.5]]),
      sides([
        [4.5, 6.5],
        [6.5, 6.5],
      ]),
      // The sea to the south-east, ahead, and to the west and north-west, beside and behind: away from the south-east.
      sides([
        [6.5, 6.5],
        [4.5, 5.5],
        [4.5, 4.5],
      ]),
      fallen && [fallen.side, Math.sign(fallen.from[0] - 5.5)],
      pierOf(walled, [0, 1], 1),
    ],
    [
      // Facing out, south, its right is west (-u).
      ['1,-1'],
      ['-1,1'],
      ['-1,1', '1,-1'],
      ['1,-1'],
      [-first, first === 1 ? 1 : -1],
      null,
    ]
  );
}

// Past the town: it starts no nearer than its deck clears the walls' outer face, and the room its buildings keep round
//  a unit in front of them (`nearestOf`), as on a quay down to the south, where that's in its way; it looks for the
//  shore past there, and starts back on the land from it, or, where the land by the shore's under the water, as far
//  back as it's dry, but no nearer; and a river through the city's square isn't its shore, so it starts where the sea
//  is, past it.
{
  // How far out it starts, and how far its deck's nearest corner is from the middle and from the spot in front.
  const fromOf = (pier: ReturnType<typeof pierOf>) =>
      pier && near(Math.abs(pier.from[1] - 5.5)),
    corners = (pier: ReturnType<typeof pierOf>) => {
      if (pier === null) {
        return null;
      }

      // Its deck's landward corners, and its piles' a little further back.
      const ends = [-1, 1].map(
        (edge): Point => [
          pier.from[0] -
            pier.along[0] * 0.004 +
            pier.across[0] * edge * (DOCKS.width / 2),
          pier.from[1] -
            pier.along[1] * 0.004 +
            pier.across[1] * edge * (DOCKS.width / 2),
        ]
      );

      return [
        Math.min(...ends.map(([u, v]) => Math.hypot(u - 5.5, v - 5.5))) >=
          WALLS.radius + WALLS.thickness,
        Math.min(
          ...ends.map(([u, v]) =>
            Math.hypot(u - 5.5, v - 5.5 - IN_FRONT_OF_CITY)
          )
        ) >=
          UNIT_ROOM + GAP,
      ];
    },
    inner = DOCKS.aside - DOCKS.width / 2,
    // Water inside the town, south and north.
    south = pierOf(placeAt(0.1), [0, 1], 1),
    north = pierOf(placeAt(0.1), [0, -1], 1),
    // Past the river, and without its channel.
    past = pierOf(riverAt(), [0, -1], 1, { channels }),
    atRiver = pierOf(riverAt(), [0, -1], 1),
    // The river's water running on into the sea.
    riverSea = pierOf(
      {
        ...riverAt(),
        heightAt: (_u: number, v: number) => (5.5 - v > 0.47 ? -0.05 : 0.05),
      },
      [0, -1],
      1,
      { channels }
    );

  expect(
    'a pier starts clear of the walls and the room in front of the buildings; looks for the shore past there; starts back on dry land, no nearer; and past a river through its square, at the sea',
    [
      fromOf(south),
      corners(south),
      fromOf(north),
      corners(north),
      // A river's water from 0.47 out to the sea, north: back across it to where it's dry.
      (fromOf(riverSea) ?? 0) >= 0.465 && (fromOf(riverSea) ?? 1) < 0.47,
      // Past the river, a little back from the sea, from a little past 0.6.
      past !== null &&
        5.5 - past.from[1] > 0.6025 - DOCKS.inland &&
        5.5 - past.from[1] <= 0.6025 - DOCKS.inland + DOCKS.step,
      // It'd start at the river, on the city's square.
      atRiver !== null && near(Math.abs(atRiver.from[1] - 5.5)) < 0.5,
    ],
    [
      // Past the room in front, a step more.
      near(
        IN_FRONT_OF_CITY +
          Math.sqrt((UNIT_ROOM + GAP) ** 2 - inner ** 2) +
          DOCKS.step
      ),
      [true, true],
      // Past the walls, a step more.
      near(
        Math.sqrt((WALLS.radius + WALLS.thickness) ** 2 - inner ** 2) +
          DOCKS.step
      ),
      [true, true],
      true,
      true,
      true,
    ]
  );
}

// Shorter where the sea square's middle is nearer, so a ship there is clear; its full length out to a corner; none
//  where that leaves too little, where the land doesn't meet the sea before then, or for a quay on its own square.
{
  // Neighbours 0.95 off: a pier may reach 0.95 - 0.32 down.
  const capped = pierOf(placeAt(0.4, 0.95), [0, 1], 1)!,
    limit = 0.95 - DOCKS.stand,
    corner = pierOf(placeAt(0.8, 1, true), [1, 1], 1);

  expect(
    'a pier capped short of a ship at the sea square’s middle, out its length to a corner; none with too little room, no shore near enough, or no way out',
    [
      near(capped.to[1] - 5.5),
      corner &&
        near(
          Math.hypot(
            corner.to[0] - corner.from[0],
            corner.to[1] - corner.from[1]
          )
        ),
      pierOf(placeAt(limit - DOCKS.shortest + 0.01, 0.95), [0, 1], 1),
      pierOf(placeAt(5), [0, 1], 1),
      pierOf(placeAt(0.6), [0, 0], 1),
      // How far it reads the land, at the most, out toward a corner.
      near(pierReach(Math.SQRT2)),
    ],
    [
      near(limit),
      near(DOCKS.length + DOCKS.inland),
      null,
      null,
      null,
      near(Math.hypot(Math.SQRT2 - DOCKS.stand, DOCKS.aside)),
    ]
  );
}

// Clear of the pier of a city beside it that's laid first (#1468): on the other side of its street where that one
//  would cross it, or none where it would cross both; as it was where that one's further off.
{
  const place = placeAt(0.5),
    // A pier as laid from the city beside it, to the east, from that city's middle.
    beside = ({ from, to }: { from: Point; to: Point }, shift = 0) => ({
      city: [1, 0] as const,
      from: [from[0] - 6.5 + shift, from[1] - 5.5] as const,
      to: [to[0] - 6.5 + shift, to[1] - 5.5] as const,
    }),
    sideOf = (pier: ReturnType<typeof pierOf>) =>
      pier === null ? null : pier.side;

  expect(
    'a pier on the other side of its street from the pier of a city beside it laid first, none where both sides are in the way, as it was where that one’s off',
    [
      sideOf(pierOf(place, [0, 1], 1, { beside: [beside(left)] })),
      sideOf(pierOf(place, [0, 1], 2, { beside: [beside(right)] })),
      pierOf(place, [0, 1], 1, { beside: [beside(left), beside(right)] }),
      sideOf(
        pierOf(place, [0, 1], 1, {
          beside: [beside(left, -(PIERS_APART + DOCKS.aside * 2 + 0.01))],
        })
      ),
    ],
    [right.side, left.side, null, left.side]
  );
}

// The sea square keeps clear of the line a pier runs along, whichever of them it reaches: the city's pier lies along
//  it, out as far as it reaches, to its quay's square or one beside it.
{
  const off = ([from, to]: [Point, Point], point: Point) => {
      const du = to[0] - from[0],
        dv = to[1] - from[1],
        length = Math.hypot(du, dv),
        along =
          ((point[0] - from[0]) * du + (point[1] - from[1]) * dv) / length;

      return [
        near(
          Math.abs((point[0] - from[0]) * dv - (point[1] - from[1]) * du) /
            length
        ),
        along >= -1e-9 && along <= length + 1e-9,
      ];
    },
    straight = pierClearOf([5.5, 6.5], [5.5, 5.5], left.side)!,
    corner = pierOf(placeAt(0.8, 1, true), [1, 1], 1),
    toCorner = pierClearOf([6.5, 6.5], [5.5, 5.5], corner?.side ?? 1)!;

  expect(
    'the sea square keeps clear along the pier’s line, as far as it reaches, out to its quay or a corner',
    [
      off(straight, left.from),
      off(straight, left.to),
      corner && off(toCorner, corner.from),
      corner && off(toCorner, corner.to),
    ],
    [
      [0, true],
      [0, true],
      [0, true],
      [0, true],
    ]
  );
}

// Its look: timber on piles up to the renaissance's stone mole, then concrete on piles with a head; timber with no era.
{
  const eras = Object.keys(DOCK_LOOKS) as Era[];

  expect(
    'a pier’s look in each era: timber on piles, a stone mole, then concrete on piles with a head across its end',
    [
      eras.map((era) => [dockLookOf(era).under, dockLookOf(era).head]),
      dockLookOf(null) === TIMBER,
    ],
    [
      [
        ['piles', false],
        ['piles', false],
        ['piles', false],
        ['mole', false],
        ['piles', true],
        ['piles', true],
      ],
      true,
    ]
  );
}

// The city's plan has docks with a Harbour and the sea beside it, and none with either missing; a sea square beside it
//  knows of its pier, where its quay is and which side it's on, unless it has none that reaches it; its whale keeps
//  clear of the pier's line, moved for it where it'd stand on it; and the city's square's shapes have a deck over the
//  water, at its height, and a lighthouse on it, with them, and nothing over the water without; past a river through
//  it, at the sea.
{
  const city = (buildings: string[], era?: Era) =>
      ({
        terrain: { _: 'Grassland', features: [] },
        improvements: [],
        goodyHut: null,
        x: 5,
        y: 5,
        city: {
          id: 'City-Port',
          name: 'Port',
          growth: { size: 6 },
          player: era === undefined ? {} : { era },
          improvements: buildings.map((_) => ({ _ })),
        },
      } as unknown as Parameters<typeof overlayFor>[0]),
    sea = {
      offset: [0, 1] as const,
      tile: { terrain: { _: 'Ocean' }, improvements: [], city: null },
    } as unknown as Parameters<typeof overlayFor>[1][number],
    port = city(['Harbour']),
    withDocks = overlayFor(port, [sea])!,
    without = overlayFor(city([]), [sea])!,
    inland = overlayFor(port, [])!,
    // A sea square south of it, with a whale to keep clear of its pier, where it's said.
    atSea = (
      buildings: string[],
      pier?: { quay: readonly [number, number]; side: 1 | -1 } | null
    ) =>
      overlayFor(
        {
          terrain: { _: 'Ocean', features: [{ _: 'Whales' }] },
          improvements: [],
          goodyHut: null,
          isWater: true,
          x: 5,
          y: 6,
        } as unknown as Parameters<typeof overlayFor>[0],
        [
          {
            offset: [0, -1],
            tile: city(buildings) as unknown as { city: object } as never,
            ...(pier === undefined ? {} : { pier }),
          },
        ] as unknown as Parameters<typeof overlayFor>[1]
      ),
    place: OverlayPlace = {
      ...placeAt(0.3),
      radius: 0.5,
      inner: 0.5,
      seed: 5 * 7919 + 5,
      latitude: 0.5,
      outline: [
        [5, 5],
        [6, 5],
        [6, 6],
        [5, 6],
      ],
      around: [
        [0, -1],
        [1, -1],
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [-1, -1],
      ],
      period: { u: 32, v: null },
    },
    // The shapes' points that lie over the water and above it, past where the town ends, as [u, height, v].
    overWater = (overlay: ReturnType<typeof overlayFor>) => {
      const laid = soup();

      layOverlay(overlay!, place, laid);

      const { positions } = laid,
        over: [number, number, number][] = [];

      for (let at = 0; at < positions.length; at += 3) {
        if (positions[at + 2]! > 5.5 + 0.45 && positions[at + 1]! > 0) {
          over.push([positions[at]!, positions[at + 1]!, positions[at + 2]!]);
        }
      }

      return over;
    },
    decked = overWater(withDocks).map(([, y]) => y),
    plain = overWater(without),
    // Over its deck, and its bollards: its lighthouse alone, each era's, rising from one spot, inside the pier's
    //  width (its gallery a little wider), to a beacon's height or a tower's, on the pier's line and as far from a
    //  ship at the quay, the sea square's middle, as it keeps.
    lit = ([undefined, 'medieval', 'modern'] as const).map((era) => {
      const tall = overWater(overlayFor(city(['Harbour'], era), [sea])!).filter(
          ([, y]) => y > DOCKS.deck + 0.012
        ),
        spread = tall.reduce(
          (most, [u, , v]) =>
            tall.reduce(
              (far, [ou, , ov]) => Math.max(far, Math.hypot(u - ou, v - ov)),
              most
            ),
          0
        );

      const [mu, mv] = [0, 2].map(
          (axis) =>
            tall.reduce((sum, point) => sum + point[axis]!, 0) / tall.length
        ) as [number, number],
        aside = Math.abs(mu - 5.5);

      return (
        tall.length > 0 &&
        spread <= DOCKS.width * LIGHTHOUSE.foot * LIGHTHOUSE.reach + 1e-6 &&
        Math.abs(aside - DOCKS.aside) <=
          (DOCKS.width * (1 - LIGHTHOUSE.foot)) / 2 + 1e-3 &&
        Math.hypot(mu - 5.5, mv - 6.5) >= LIGHTHOUSE.clear - 2e-3 &&
        Math.max(...tall.map(([, y]) => y)) >=
          DOCKS.deck +
            (era === 'modern' ? LIGHTHOUSE.tower : LIGHTHOUSE.beacon) -
            1e-6
      );
    }),
    // On a square with a river across the street's line north (`riverAt`), as `Land` gives it its rivers, the sea to
    //  the north: how near the middle, up the street, the points laid with docks and not without come.
    riverDeck = (() => {
      const riverPlace: OverlayPlace = {
          ...place,
          ...riverAt(),
          rivers: [{ points: river, widths: [0.02, 0.02], levels: [0, 0] }],
        },
        northward = { ...sea, offset: [0, -1] as const },
        laid = soup(),
        bare = soup(),
        points = (positions: number[]) =>
          Array.from({ length: positions.length / 3 }, (_, at) =>
            positions.slice(at * 3, at * 3 + 3).join()
          );

      layOverlay(overlayFor(port, [northward])!, riverPlace, laid);
      layOverlay(overlayFor(city([]), [northward])!, riverPlace, bare);

      const plainly = new Set(points(bare.positions));

      return Math.min(
        ...points(laid.positions)
          .filter((point) => !plainly.has(point))
          .map((point) => 5.5 - Number(point.split(',')[2]))
      );
    })(),
    // The sea square south of it, at (5, 6), seeded `seed`: where its whale stands, and the room it takes.
    seaPlace = (seed: number): OverlayPlace => ({
      ...place,
      centre: [5.5, 6.5],
      toward: ([dx, dy]) => [5.5 + dx, 6.5 + dy] as const,
      heightAt: () => -0.05,
      seed,
      outline: [
        [5, 6],
        [6, 6],
        [6, 7],
        [5, 7],
      ],
      owns: (u, v) => Math.floor(u) === 5 && Math.floor(v) === 6,
    }),
    // Its pier, on the side its seed has it.
    pier = {
      quay: [0, 0] as const,
      side: pierSides([5.5, 5.5], [5.5, 6.5], withDocks.city!.seed)[0],
    },
    clear = pierClearOf([5.5, 6.5], [5.5, 5.5], pier.side)!,
    whales = Array.from({ length: 64 }, (_, seed) => {
      const kept = layOverlay(
          atSea(['Harbour'], pier)!,
          seaPlace(seed),
          soup()
        ),
        free = layOverlay(atSea([], pier)!, seaPlace(seed), soup()),
        [wu, wv, room] = kept.taken[0]!;

      return {
        lined: kept.lines.some(
          ([a, b]) => JSON.stringify([a, b]) === JSON.stringify(clear)
        ),
        // What's at sea keeps 0.05 clear of a line (`overlayMesh.ts`'s `LINE_CLEAR`), and its room.
        clear: distanceTo([wu, wv], ...clear) >= room + 0.05 - 1e-9,
        moved: JSON.stringify(kept.taken[0]) !== JSON.stringify(free.taken[0]),
      };
    });

  expect(
    'the city’s plan has docks with a Harbour and the sea beside it; a sea square beside it knows of its pier, and keeps its whale clear of the pier’s line, moved for it; a deck over the water with them, none without; past a river, at the sea',
    [
      withDocks.city!.docks,
      without.city!.docks,
      inland.city!.docks,
      atSea(['Harbour'], pier)!.harbours,
      atSea(['Harbour'], { quay: [1, 0], side: 1 })!.harbours,
      atSea(['Harbour'], null)!.harbours,
      atSea(['Harbour'])!.harbours,
      atSea([], pier)!.harbours,
      whales.every(({ lined, clear }) => lined && clear),
      whales.some(({ moved }) => moved),
      decked.length > 0,
      decked.some((y) => near(y) === near(DOCKS.deck)),
      lit,
      plain.length,
      // Past the river's water, which ends at the square's edge, 0.5.
      riverDeck > 0.5,
    ],
    [
      true,
      undefined,
      undefined,
      [{ city: [0, -1], quay: [0, 0], side: pier.side }],
      [{ city: [0, -1], quay: [1, 0], side: 1 }],
      undefined,
      undefined,
      undefined,
      true,
      true,
      true,
      true,
      [true, true, true],
      0,
      true,
    ]
  );
}

// On every grid's land as it's laid (`Land`), a city with a Harbour on a coast running each way, with the sea round one
//  side of its quay too, on a corner, on a diagonal coast, with a river through it into the sea or along the coast, or
//  with steep land beside its quay on the side its pier would be, built in the modern era, with a head across its end:
//  - its pier's laid, past the town's walls and the stand of a unit in front of its buildings, meeting the land or the
//    walls;
//  - along its line, beside the street, on the side `pierSides` has it first, or, with steep land there, the other;
//  - its head across its end;
//  - clear of a ship's hull sailing out from in front of its buildings to the quay's middle, facing the way out or the
//    way it goes, where it's on its first side; and of one at the quay's middle, turned any way it can face, or as a
//    ship's turned until it's moved;
//  - and the fish on every sea square beside it are clear of it.
//  Not checked (§7.3): ships sailing out to the other sea squares beside it, as on a straight coast one of those passes
//  over its landward end whichever side it's on; or turning at the quay's middle on their way in.
{
  const size = 16,
    // A large ship's hull at `UNIT_SCALE` (`figures.ts`'s `ship`, 0.3 long and 0.07 across, times 1.25), a sailing
    //  ship's or a steamship's, whichever reaches further: its middle 0.86 of its length (a steamship's band), the band
    //  round it a little wider than it, and a sailing ship's bow's cone, from 0.45 of its length less half the cone's
    //  own length to that more, along it from its middle.
    hull = {
      half: 0.3 * 1.25 * 0.43 * UNIT_SCALE,
      beam: ((0.07 * 1.25 + 0.004) / 2) * UNIT_SCALE,
      bow: [
        (0.45 * 0.3 * 1.25 - 0.05) * UNIT_SCALE,
        (0.45 * 0.3 * 1.25 + 0.05) * UNIT_SCALE,
      ],
      bowBeam: ((0.07 * 1.25) / 2) * UNIT_SCALE,
    },
    // Whether a point is under a ship's hull at `at`, facing `way`.
    underHull = (point: Point, at: Point, way: Point): boolean => {
      const du = point[0] - at[0],
        dv = point[1] - at[1],
        along = du * way[0] + dv * way[1],
        across = Math.abs(-du * way[1] + dv * way[0]),
        [base, tip] = hull.bow as [number, number];

      return (
        (Math.abs(along) <= hull.half && across <= hull.beam) ||
        (along >= base &&
          along <= tip &&
          across <= (hull.bowBeam * (tip - along)) / (tip - base))
      );
    },
    unit = (a: Point, b: Point): Point => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

      return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    },
    // A world `size` square on `topologyId`, its sea where `sea` says, with fish on it if it's to; the land Grassland,
    //  or as `terrainAt` has it; and a city at `at`, with a Harbour or without.
    landOf = (
      topologyId: TopologyId,
      sea: (x: number, y: number) => boolean,
      at: Point,
      // Whether its cities have Harbours, or, by index, which do.
      harbour: boolean | readonly number[],
      fish: boolean,
      terrainAt: (x: number, y: number) => string,
      // Other cities, as `at`'s, on these squares.
      others: Point[] = []
    ) => {
      const tiles = Array.from({ length: size * size }, (_, index) => {
          const x = index % size,
            y = Math.floor(index / size),
            water = sea(x, y),
            // A terrain, and a river through it where it's 'and a river', as Civ2 has them.
            [terrain, river] = (water ? 'Ocean' : terrainAt(x, y)).split(
              ' and a '
            ) as [string, string?];

          return {
            x,
            y,
            terrain: {
              _: terrain,
              __: [terrain],
              features: [
                ...(water && fish ? [{ _: 'Fish' }] : []),
                ...(river === 'river' ? [{ _: 'River' }] : []),
              ],
            },
            improvements: [],
            units: [],
            city: null as unknown,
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
        });

      [at, ...others].forEach(([cx, cy], index) => {
        tiles[cy * size + cx]!.city = {
          id: `City-Port${index || ''}`,
          name: 'Port',
          // Big enough to spread its houses onto the squares beside it.
          growth: { size: 8 },
          // Modern, so its pier has a head across its end, the widest it's built.
          player: { era: 'modern' },
          improvements: (
            typeof harbour === 'boolean' ? harbour : harbour.includes(index)
          )
            ? [{ _: 'Harbour' }]
            : [],
        };
      });

      return { world, land: new Land(world) };
    },
    // The points laid on the chunks of the squares `at` and round it, by where they are.
    pointsOf = (land: Land, world: World, [x, y]: Point) => {
      const topology = world.topology(),
        keys = new Set(
          [
            [x, y] as Point,
            ...topology.directions().flatMap((direction): Point[] => {
              const neighbour = topology.neighbour(x, y, direction);

              return neighbour === null ? [] : [neighbour];
            }),
          ].map(([sx, sy]) => land.overlayKeyOf(sx, sy))
        ),
        points = new Map<string, Point>();

      keys.forEach((key) => {
        const mesh = land.overlayOf(
          ...(key.split(',').map(Number) as [number, number])
        );

        for (let at = 0; mesh !== null && at < mesh.positions.length; at += 3) {
          const point: Point = [
            mesh.positions[at]! + mesh.u,
            mesh.positions[at + 2]! + mesh.v,
          ];

          points.set(
            `${point[0].toFixed(5)},${mesh.positions[at + 1]!.toFixed(
              5
            )},${point[1].toFixed(5)}`,
            point
          );
        }
      });

      return points;
    },
    added = (to: Map<string, Point>, from: Map<string, Point>): Point[] =>
      [...to].filter(([key]) => !from.has(key)).map(([, point]) => point),
    grass = () => 'Grassland',
    coasts: [
      TopologyId,
      string,
      (x: number, y: number) => boolean,
      Point,
      (x: number, y: number) => string,
      // Steep land on the side its pier would be first, so it's on the other; or there, or none, where there's too
      //  little room on the other once it's clear of a ship at the quay.
      (boolean | 'or none')?
    ][] = (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).flatMap(
      (topologyId): typeof coasts => [
        [topologyId, 'south', (_x, y) => y >= 9, [2, 8], grass],
        [topologyId, 'south', (_x, y) => y >= 9, [8, 8], grass],
        [topologyId, 'north', (_x, y) => y <= 3, [5, 4], grass],
        [topologyId, 'east', (x) => x >= 9, [8, 2], grass],
        [topologyId, 'east', (x) => x >= 9, [8, 5], grass],
        [topologyId, 'west', (x) => x <= 3, [4, 5], grass],
        [topologyId, 'diagonal', (x, y) => x - y >= 4, [7, 4], grass],
        // On Hills, or Mountains, which run further out into the sea than flatter land: its harbour cut into them, so
        //  there's room (#1467).
        ...['Hills', 'Mountains'].map(
          (steepLand) =>
            [
              topologyId,
              `south, the city on ${steepLand}`,
              (_x: number, y: number) => y >= 9,
              [5, 8] as Point,
              (x: number, y: number) =>
                x === 5 && y === 8 ? steepLand : 'Grassland',
            ] as (typeof coasts)[number]
        ),
        // And with a river through it down to its quay, whose bed's cut with it.
        [
          topologyId,
          'south, the city on Hills, a river through it',
          (_x, y) => y >= 9,
          [5, 8],
          (x, y) =>
            x === 5 && y >= 6
              ? `${y === 8 ? 'Hills' : 'Grassland'} and a river`
              : 'Grassland',
        ],
        [
          topologyId,
          'a river into it',
          (_x, y) => y >= 9,
          [5, 8],
          (x, y) => (x === 5 && y >= 6 ? 'River' : 'Grassland'),
        ],
        [
          topologyId,
          'a river along it',
          (_x, y) => y >= 9,
          [5, 8],
          (_x, y) => (y === 8 ? 'River' : 'Grassland'),
        ],
        ...(topologyId === 'square'
          ? [
              // Straight down to its quay, with the sea round to the west of it too, so the side it's on is decided by
              //  the other sea squares beside it, not by its seed.
              ...[3, 6, 9].map(
                (x) =>
                  [
                    topologyId,
                    'south, the sea round to the west',
                    (sx: number, sy: number) =>
                      sy >= 9 || (sy === 8 && sx <= x),
                    [x, 7] as Point,
                    grass,
                  ] as (typeof coasts)[number]
              ),
              [
                topologyId,
                'a corner',
                (x: number, y: number) => x >= 9 && y >= 9,
                [8, 8] as Point,
                grass,
              ] as (typeof coasts)[number],
              [
                topologyId,
                'a corner, a river beside it',
                (x: number, y: number) => x >= 9 && y >= 9,
                [8, 8] as Point,
                (x: number, y: number) =>
                  x === 9 && y === 8 ? 'River' : 'Grassland',
              ] as (typeof coasts)[number],
              [
                topologyId,
                'a corner, a river through the land beside it',
                (x: number, y: number) => x >= 9 && y >= 9,
                [8, 8] as Point,
                (x: number, y: number) =>
                  x === 9 && y === 8 ? 'Grassland and a river' : 'Grassland',
              ] as (typeof coasts)[number],
              [
                topologyId,
                'a corner, hills beside it',
                (x: number, y: number) => x >= 9 && y >= 9,
                [8, 8] as Point,
                (x: number, y: number) =>
                  x === 9 && y === 8 ? 'Hills' : 'Grassland',
                true,
              ] as (typeof coasts)[number],
            ]
          : [
              ...(topologyId === 'hex-odd-r'
                ? // Its quay to the north-east, then to the north-west, with steep land on the side its pier would be first.
                  //  To the north-west, the Hills beside it run out into its quay's square, where its harbour's cut
                  //  (#1467): on that side. To the north-east, on the land beside it, which isn't cut: on the other side of the street,
                  //  facing +v, short of a ship at the quay turned as it's turned until it's moved (#1469), which leaves
                  //  too little room for one: none.
                  (
                    [
                      ['north-east', [5, 3], 'or none'],
                      ['north-west', [6, 3], false],
                    ] as [string, Point, false | 'or none'][]
                  ).map(
                    ([way, steepAt, steep]) =>
                      [
                        topologyId,
                        `north, its quay to the ${way}, hills beside it`,
                        (x: number, y: number) =>
                          y <= 3 && (x !== steepAt[0] || y !== steepAt[1]),
                        [6, 4] as Point,
                        (x: number, y: number) =>
                          x === steepAt[0] && y === steepAt[1]
                            ? 'Hills'
                            : 'Grassland',
                        steep,
                      ] as (typeof coasts)[number]
                  )
                : []),
              ...(topologyId === 'staggered-iso'
                ? [
                    // On a River square, straight down to its quay, a corner off, with River beside it.
                    [
                      topologyId,
                      'south, rivers beside it',
                      (_x: number, y: number) => y >= 10,
                      [7, 8] as Point,
                      (x: number, y: number) =>
                        (x === 7 && (y === 8 || y === 9)) ||
                        (x === 8 && y === 9)
                          ? 'River'
                          : 'Grassland',
                    ] as (typeof coasts)[number],
                    // Straight down to its quay, a corner off, with the pier crossing the land beside it: its suburbs
                    //  there kept clear of it (#1469). Not Jungle, whose trees, laid again across the square as its
                    //  room changes, would be taken for the pier's here.
                    ...(
                      [
                        [7, 8],
                        [6, 7],
                      ] as Point[]
                    ).flatMap(([x, y]) =>
                      ['Swamp', 'Forest'].map(
                        (beside) =>
                          [
                            topologyId,
                            `south, ${beside} beside it`,
                            (_sx: number, sy: number) => sy >= y + 2,
                            [x, y] as Point,
                            (tx: number, ty: number) =>
                              tx === x && ty === y ? 'Grassland' : beside,
                          ] as (typeof coasts)[number]
                      )
                    ),
                  ]
                : []),
              [
                topologyId,
                'east, mountains to the north',
                (x: number) => x >= 9,
                [8, 6] as Point,
                (x: number, y: number) =>
                  y < 6 && y >= 4 && x >= 7 ? 'Mountains' : 'Grassland',
                topologyId !== 'hex-odd-r',
              ] as (typeof coasts)[number],
            ]),
      ]
    ),
    faults: string[] = [];

  coasts.forEach(([topologyId, coast, sea, at, terrainAt, steep = false]) => {
    const fishless = (harbour: boolean) =>
        landOf(topologyId, sea, at, harbour, false, terrainAt),
      withDocks = fishless(true),
      { land, world } = withDocks,
      { layout } = land,
      topology = world.topology(),
      bare = pointsOf(fishless(false).land, world, at),
      laid = pointsOf(land, world, at),
      // What's laid with docks that isn't without: the pier, and what's moved for it on the land beside a corner quay.
      changed = added(laid, bare),
      // What stands taller than its deck's bollards where there are no docks, and stands there still with them:
      //  houses, trees and the rest.
      standing = [...bare]
        .filter(
          ([key]) =>
            Number(key.split(',')[1]) > DOCKS.deck + 0.012 && laid.has(key)
        )
        .map(([, point]) => point),
      centre = layout.centre(...at),
      toward = ([dx, dy]: readonly [number, number]) =>
        layout.centre(at[0] + dx, at[1] + dy),
      // Whether a point's on the city's own square or the sea's.
      ours = ([u, v]: Point) => {
        const [x, y] = layout.tileAt(u, v);

        return (x === at[0] && y === at[1]) || sea(x, y);
      },
      seas = topology.directions().flatMap((direction) => {
        const [nx, ny] = topology.neighbour(...at, direction)!;

        return sea(nx, ny) ? [topology.offset(direction, ...at)] : [];
      }),
      [quay] = quayOf({ centre, toward, owns: () => true }, seas),
      middle = toward(quay!),
      // The city's seed (`townSeedOf`), from its square, and the side its pier would be first.
      seed = overlayFor(
        { ...world.get(...at), x: at[0], y: at[1] } as Parameters<
          typeof overlayFor
        >[0],
        []
      )!.city!.seed,
      [first] = pierSides(
        centre,
        middle,
        seed,
        seas
          .filter(([dx, dy]) => dx !== quay![0] || dy !== quay![1])
          .map(toward)
      ),
      along = unit(centre, middle),
      front: Point = [centre[0], centre[1] + IN_FRONT_OF_CITY],
      // How far to one side of the street through the city's middle a point is, to the right facing out.
      asideOf = ([u, v]: Point) =>
        -(u - centre[0]) * along[1] + (v - centre[1]) * along[0],
      // The pier: what's changed on the city's square or the sea's, and elsewhere, as it crosses the land beside a
      //  corner quay, within its head's reach of its line (the side it's on, from the rest); not what's moved for it
      //  there, kept clear of its line by more than that.
      dock = changed.filter(
        (point, _, all) =>
          ours(point) ||
          Math.abs(
            asideOf(point) * Math.sign(asideOf(all.find(ours) ?? point)) -
              DOCKS.aside
          ) <=
            PIER_HEAD.across / 2 + 1e-6
      ),
      asides = dock.map(asideOf),
      side = Math.sign(asides[0] ?? 0),
      // How far out along the street each of its points is, the furthest, and where its line starts, the nearest.
      outs = dock.map(
        ([u, v]) => (u - centre[0]) * along[0] + (v - centre[1]) * along[1]
      ),
      furthest = Math.max(...outs),
      // Its piles at its landward end reach half theirs back past it.
      nearest = Math.min(...outs) + 0.004,
      landward: Point = [
        centre[0] + along[0] * nearest - along[1] * side * DOCKS.aside,
        centre[1] + along[1] * nearest + along[0] * side * DOCKS.aside,
      ],
      // As near as it may start, on its side.
      across: Point = [-along[1], along[0]],
      floor = nearestOf(centre, {
        origin: [
          centre[0] + across[0] * side * DOCKS.aside,
          centre[1] + across[1] * side * DOCKS.aside,
        ],
        along,
        across,
      }),
      // Where a ship sails from in front of the city's buildings to the quay's middle: facing the way out, as it
      //  faces the way it moves from square to square, and the way it goes.
      lane = Array.from(
        { length: 41 },
        (_, step): Point => [
          front[0] + ((middle[0] - front[0]) * step) / 40,
          front[1] + ((middle[1] - front[1]) * step) / 40,
        ]
      ),
      // Each way a ship at the quay's middle can face: toward each of its neighbours, or away.
      [qx, qy] = topology.neighbour(
        ...at,
        topology.directions().find((direction) => {
          const [dx, dy] = topology.offset(direction, ...at);

          return dx === quay![0] && dy === quay![1];
        })!
      )!,
      facings = topology.directions().flatMap((direction) => {
        if (topology.neighbour(qx, qy, direction) === null) {
          return [];
        }

        const way = unit(
          middle,
          layout.centre(
            ...(topology
              .offset(direction, qx, qy)
              .map((d, index) => d + [qx, qy][index]!) as [number, number])
          )
        );

        return [way, [-way[0], -way[1]] as Point];
      }),
      // And as a ship's turned until it's moved (`MapView3D`'s facings): toward +v.
      turned = [...facings, [0, 1] as Point],
      problems = [
        dock.length === 0 && steep !== 'or none' && 'no pier',
        dock.some(
          ([u, v]) =>
            Math.hypot(u - centre[0], v - centre[1]) <
            WALLS.radius + WALLS.thickness - 1e-6
        ) && 'inside its walls',
        dock.some(
          ([u, v]) =>
            Math.hypot(u - front[0], v - front[1]) < UNIT_ROOM + GAP - 1e-6
        ) && 'in the room in front of its buildings',
        dock.some(
          (point, index) =>
            outs[index]! > nearest + DOCKS.inland + 0.006 &&
            !ours(point) &&
            land.surfaceAt(...point) >= 0
        ) && 'over the land beside it',
        // Anywhere along it, on the city's own square, the sea's, or the land beside a corner quay it crosses (#1469).
        standing.some(([u, v]) => {
          const out = (u - centre[0]) * along[0] + (v - centre[1]) * along[1],
            aside =
              (-(u - centre[0]) * along[1] + (v - centre[1]) * along[0]) *
                side -
              DOCKS.aside;

          return (
            out >= nearest &&
            out <= furthest &&
            Math.abs(aside) <= DOCKS.width / 2
          );
        }) && 'over what stands there',
        asides.some(
          (aside) =>
            Math.sign(aside) !== side ||
            Math.abs(Math.abs(aside) - DOCKS.aside) > 0.05 + 1e-6
        ) && 'off its line',
        dock.length > 0 &&
          side !== (steep ? -first : first) &&
          `on side ${side}, not ${steep ? -first : first}`,
        dock.some(
          (p, index) =>
            Math.abs(Math.abs(asides[index]!) - DOCKS.aside) >
              DOCKS.width / 2 + 1e-6 && outs[index]! < furthest - 0.04
        ) && 'wider than its deck short of its end',
        dock.length > 0 &&
          land.surfaceAt(...landward) < 0 &&
          nearest > floor + 1e-6 &&
          `starting in the water, ${near(nearest)} out`,
        !steep &&
          lane.some((point) =>
            [along, unit(front, middle)].some((way) =>
              dock.some((p) => underHull(p, point, way))
            )
          ) &&
          'under a ship sailing out',
        turned.some((way) => dock.some((p) => underHull(p, middle, way))) &&
          'under a ship at the quay',
      ].filter(Boolean);

    if (problems.length > 0) {
      faults.push(
        `${topologyId} ${coast} at ${at}: ${problems.join(', ')} (quay ${quay})`
      );
    }

    // And with fish on every sea square: what's laid then that isn't laid without them, the fish, is clear of the
    //  pier's line, as it's laid, by as much as its head reaches either side of it.
    if (dock.length > 0) {
      const fished = landOf(topologyId, sea, at, true, true, terrainAt),
        fish = added(
          pointsOf(fished.land, world, at),
          pointsOf(land, world, at)
        ),
        // Its line, from its landward end to its far one.
        lineAt = (out: number): Point => [
          centre[0] + along[0] * out + across[0] * side * DOCKS.aside,
          centre[1] + along[1] * out + across[1] * side * DOCKS.aside,
        ],
        [from, to] = [lineAt(nearest), lineAt(furthest)];

      if (
        fish.length === 0 ||
        fish.some((point) => distanceTo(point, from, to) < 0.05 - 1e-6)
      ) {
        faults.push(`${topologyId} ${coast} at ${at}: fish on its pier`);
      }
    }
  });

  expect(
    'on every grid’s land, a city’s pier past its town, along its line, on its side or the other where it’s steep, its head at its end, clear of ships sailing out and at its quay, and of the fish beside it',
    faults,
    []
  );

  {
    // A city on Hills across a narrow inlet from more Hills (#1467): its harbour's cut no further than a little past
    //  its quay's middle, so the far shore, which runs out into the inlet, stands as it does with no city there.
    const faults: string[] = [];

    (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
      (topologyId) => {
        const sea = (_x: number, y: number) => y === 9,
          hills = (_x: number, y: number) => (y >= 10 ? 'Hills' : 'Grassland'),
          [cut, uncut] = (
            [
              [5, 8],
              [1, 1],
            ] as Point[]
          ).map(
            (at) =>
              landOf(topologyId, sea, at, true, false, (x, y) =>
                x === 5 && y === 8 ? 'Hills' : hills(x, y)
              ).land
          ) as [Land, Land],
          [cu, cv] = cut.layout.centre(5, 8);

        // And the cove runs out through the shallows to the sea's bed with no step: on the line to one of the sea
        //  squares beside the city, its quay's, the floor's at the cut's own depth all the way from where it's dug
        //  out to the quay's middle, not left at the shallows' as they were.
        const coves = [4, 5, 6].filter((x) => {
          const [mu, mv] = cut.layout.centre(x, 9),
            length = Math.hypot(mu - cu, mv - cv),
            [au, av] = [(mu - cu) / length, (mv - cv) / length];

          for (let out = 0.7; out <= length - 0.05; out += 0.01) {
            if (
              cut.surfaceAt(cu + au * out, cv + av * out) >
              HARBOUR_CUT.floor + 0.002
            ) {
              return false;
            }
          }

          return true;
        });

        if (coves.length === 0) {
          faults.push(`${topologyId}: no cove dug out to the quay's middle`);
        }

        for (let x = 3; x <= 7; x++) {
          const [mu, mv] = cut.layout.centre(x, 9);

          for (let du = -0.6; du <= 0.6; du += 0.05) {
            for (let dv = -0.6; dv <= 0.6; dv += 0.05) {
              const u = mu + du,
                v = mv + dv;

              if (Math.hypot(u - cu, v - cv) < 1.35) {
                continue;
              }

              const there = cut.surfaceAt(u, v),
                alone = uncut.surfaceAt(u, v);

              if (Math.abs(there - alone) > 1e-6) {
                faults.push(
                  `${topologyId} (${u.toFixed(2)}, ${v.toFixed(
                    2
                  )}): ${alone.toFixed(3)} → ${there.toFixed(3)}`
                );
              }
            }
          }
        }
      }
    );

    expect(
      'a city on Hills across a narrow inlet: its harbour’s cut runs on through the shallows with no step, and stops short of the far shore',
      faults.slice(0, 5),
      []
    );
  }

  {
    // Two cities side by side, each with a Harbour, each the other's neighbour: each is laid, as is the land and sea
    //  round them, without a city's square asking for the other's pier, which would ask for its own in turn.
    const faults: string[] = [];

    (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
      (topologyId) => {
        const { land, world } = landOf(
          topologyId,
          (_x, y) => y >= 9,
          [5, 8],
          true,
          false,
          () => 'Grassland',
          [[6, 8]]
        );

        try {
          pointsOf(land, world, [5, 8]);
          pointsOf(land, world, [6, 8]);
        } catch (error) {
          faults.push(`${topologyId}: ${(error as Error).message}`);
        }
      }
    );

    expect(
      'two cities side by side with Harbours are each laid, neither asking for the other’s pier while laying its own',
      faults,
      []
    );

    // Side by side, on the square grid, the sea in the corner between them and below (#1468): the one to the west's
    //  pier, to that corner, laid first, as it is without the other's; the other's, straight down, which would cross
    //  it, on the other side of its street, clear of it.
    const sea = (x: number, y: number) => y >= 10 || (x === 9 && y === 9),
      [none, first, second, both] = [[], [0], [1], [0, 1]].map((harbours) => {
        const { land, world } = landOf(
          'square',
          sea,
          [8, 8],
          harbours,
          false,
          () => 'Grassland',
          [[9, 8]]
        );

        return pointsOf(land, world, [9, 9]);
      }) as [
        Map<string, Point>,
        Map<string, Point>,
        Map<string, Point>,
        Map<string, Point>
      ],
      // The top of a deck added to `to`, from `from`.
      deck = (from: Map<string, Point>, to: Map<string, Point>) =>
        [...to]
          .filter(
            ([key]) =>
              !from.has(key) && Number(key.split(',')[1]) === DOCKS.deck
          )
          .map(([, point]) => point),
      apart = (a: Point[], b: Point[]) =>
        Math.min(
          ...a.flatMap((p) =>
            b.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))
          )
        ),
      firsts = deck(none, first),
      alone = deck(none, second),
      moved = deck(first, both);

    expect(
      'two cities side by side with Harbours, the sea in the corner between them: the one laid first keeps its pier, the other’s goes on the other side of its street, clear of it',
      [
        firsts.length > 0 && alone.length > 0 && moved.length > 0,
        apart(firsts, alone) < PIERS_APART - PIER_HEAD.across,
        // All that's laid with the first's alone is there with both, but what makes way for the other's pier.
        [...first].every(([key]) => none.has(key) || both.has(key)),
        apart(firsts, moved) >= PIERS_APART - PIER_HEAD.across - 1e-6,
      ],
      [true, true, true, true]
    );
  }

  // A city on Hills beside the sea, its harbour cut into them, lost in a battle: kept as it was till the blow
  //  (`Land#keepCities`), the land under it stays cut, though the world's dropped it; let go, the land's as the world
  //  has it, uncut, and says it's been reshaped (#1522).
  {
    const { world, land } = landOf(
        'square',
        (_x, y) => y >= 9,
        [5, 8],
        false,
        false,
        (x, y) => (x === 5 && y === 8 ? 'Hills' : 'Grassland')
      ),
      tile = world.get(5, 8),
      city = tile.city,
      [u, v] = land.layout.centre(5, 8),
      // Where it's cut, toward its quay: the land's heights from the town's edge to the square's, added up.
      cutAt = (): number =>
        [0.3, 0.34, 0.38, 0.42, 0.46, 0.5].reduce(
          (sum, out) => sum + land.heightAt(u, v + out),
          0
        ),
      cut = cutAt();

    Object.assign(tile, { city: null });
    land.keepCities((x, y) => (x === 5 && y === 8 ? city : undefined));

    const kept = [land.changed([[5, 8]], u, v).length, cutAt() === cut];

    land.keepCities(() => undefined);

    const gone = [
      land.changed([[5, 8]], u, v).length > 0,
      cutAt() > cut + 0.01,
    ];

    // And one on a river on its own, far from the sea, where a pond's dug once nothing's built on it (#1521): none
    //  under it while it's kept, and one once it's let go.
    const inland = landOf(
        'square',
        (_x, y) => y >= 9,
        [5, 4],
        false,
        false,
        (x, y) => (x === 5 && y === 4 ? 'Grassland and a river' : 'Grassland')
      ),
      lone = inland.world.get(5, 4),
      town = lone.city,
      [pu, pv] = inland.land.layout.centre(5, 4),
      // The land's heights on it, round its middle.
      round = (): number[] =>
        [-0.2, -0.1, 0, 0.1, 0.2].flatMap((du) =>
          [-0.2, -0.1, 0, 0.1, 0.2].map((dv) =>
            inland.land.heightAt(pu + du, pv + dv)
          )
        ),
      dry = round();

    Object.assign(lone, { city: null });
    inland.land.keepCities((x, y) => (x === 5 && y === 4 ? town : undefined));

    const keptDry = [
      inland.land.changed([[5, 4]], pu, pv).length,
      round().every((height, at) => height === dry[at]),
    ];

    inland.land.keepCities(() => undefined);

    const ponded = [
      inland.land.changed([[5, 4]], pu, pv).length > 0,
      // Dug, if only a little there: its bed's shallow.
      Math.max(...round().map((height, at) => dry[at]! - height)) > 1e-4,
    ];

    expect(
      'a city on Hills by the sea, kept from before a battle: its harbour stays cut into them till it’s let go, then the land’s as the world has it; and one on a lone river has no pond dug under it till then',
      [kept, gone, keptDry, ponded],
      [
        [0, true],
        [true, true],
        [0, true],
        [true, true],
      ]
    );
  }
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL docks: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS docks (${checks} checks)\n`);
