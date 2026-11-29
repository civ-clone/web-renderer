// A city's docks (`docks.ts`, docs/3d-renderer.md §7.3): a Harbour's pier out from its quay's shore, beside the street
//  down to it, as far out as leaves the sea square's middle clear; none where the land doesn't meet the water near
//  enough; the sea square keeping clear of where it'd be; its look in each era; and the city's plan and its square's
//  shapes with it, and without.

import {
  DOCKS,
  DOCK_LOOKS,
  TIMBER,
  dockLookOf,
  pierClearOf,
  pierOf,
} from '@civ-clone/ui-map-3d/overlay/docks';
import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  OverlayPlace,
  layOverlay,
  soup,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { Era } from '@civ-clone/ui-protocol/types';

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

const near = (value: number) => Math.round(value * 1000) / 1000,
  // A square at (5, 5) on the square grid, its neighbours' middles a square off, the land meeting the water `shore` down
  //  from its middle, southwards (+`v`).
  placeAt = (shore: number, radius = 0.5) => ({
    centre: [5.5, 5.5] as const,
    toward: ([dx, dy]: readonly [number, number]) =>
      [5.5 + dx, 5.5 + dy] as const,
    radius,
    heightAt: (_u: number, v: number) => (v > 5.5 + shore ? -0.05 : 0.05),
  }),
  // Two seeds whose piers run either side of the street.
  [left, right] = [1, 2].map((seed) => pierOf(placeAt(0.3), [0, 1], seed)) as [
    NonNullable<ReturnType<typeof pierOf>>,
    NonNullable<ReturnType<typeof pierOf>>
  ];

// The pier: from a little back from where the land meets the water, 0.3 down, out its length southwards, beside the
//  street, either side as its seed has it.
{
  const shore = 0.3,
    pier = pierOf(placeAt(shore), [0, 1], 1)!,
    aside = Math.abs(pier.from[0] - 5.5);

  expect(
    'a pier: out along the way to its quay, beside the street, from a little back from the shore, its length out',
    [
      pier.along,
      near(aside),
      near(pier.from[1] - 5.5),
      near(pier.to[1] - 5.5),
      near(pier.to[0] - pier.from[0]),
      Math.sign(left.from[0] - 5.5) !== Math.sign(right.from[0] - 5.5),
    ],
    [
      [0, 1],
      DOCKS.aside,
      // The first point it looks at past the shore, back `inland`.
      near(shore + DOCKS.step - DOCKS.inland),
      near(shore + DOCKS.step + DOCKS.length),
      0,
      true,
    ]
  );
}

// Shorter where the sea square's smaller, so a ship's stand at its middle is clear; none where that leaves too little,
//  where the land doesn't meet the water before then, or for a quay on its own square.
{
  // A square 0.3 across to its nearest edge: a pier may reach 0.5 + 0.3 - 0.27 down.
  const capped = pierOf(placeAt(0.3, 0.3), [0, 1], 1)!,
    limit = 0.5 + 0.3 - DOCKS.stand;

  expect(
    'a pier capped short of a ship’s stand at the sea square’s middle; none with too little room, no shore near enough, or no way out',
    [
      near(capped.to[1] - 5.5),
      pierOf(placeAt(limit - DOCKS.shortest + 0.01, 0.3), [0, 1], 1),
      pierOf(placeAt(5), [0, 1], 1),
      pierOf(placeAt(0.3), [0, 0], 1),
    ],
    [near(limit), null, null, null]
  );
}

// The sea square keeps clear of the line a pier runs along: the city's pier lies along it, out as far as it reaches.
{
  const [from, to] = pierClearOf([5.5, 6.5], [5.5, 5.5], 1, 0.5)!,
    // How far a point is off the line from `from` to `to`, and how far along it.
    off = ([u, v]: readonly [number, number]) => {
      const du = to[0] - from[0],
        dv = to[1] - from[1],
        length = Math.hypot(du, dv),
        along = ((u - from[0]) * du + (v - from[1]) * dv) / length;

      return [
        near(Math.abs((u - from[0]) * dv - (v - from[1]) * du) / length),
        along >= -1e-9 && along <= length + 1e-9,
      ];
    };

  expect(
    'the sea square keeps clear along the pier’s line, as far as it reaches',
    [off(left.from), off(left.to)],
    [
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
//  knows of it; and its square's shapes have a deck over the water, at its height, with them, and nothing over the
//  water without.
{
  const city = (buildings: string[]) =>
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
          player: {},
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
    // A sea square south of it, with a whale to keep clear of its pier.
    atSea = (buildings: string[]) =>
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
          },
        ] as unknown as Parameters<typeof overlayFor>[1]
      ),
    place: OverlayPlace = {
      ...placeAt(0.3),
      inner: 0.5,
      seed: 5 * 7919 + 5,
      latitude: 0.5,
      outline: [
        [5, 5],
        [6, 5],
        [6, 6],
        [5, 6],
      ],
      owns: (u, v) => Math.floor(u) === 5 && Math.floor(v) === 5,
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
    // How many of the shapes' points lie over the water and above it.
    overWater = (overlay: ReturnType<typeof overlayFor>) => {
      const laid = soup();

      layOverlay(overlay!, place, laid);

      const { positions } = laid,
        heights: number[] = [];

      for (let at = 0; at < positions.length; at += 3) {
        if (
          positions[at + 2]! > 5.5 + 0.3 + DOCKS.step &&
          positions[at + 1]! > 0
        ) {
          heights.push(positions[at + 1]!);
        }
      }

      return heights;
    },
    decked = overWater(withDocks),
    plain = overWater(without),
    // The sea square south of it, at (5, 6): its whale's place kept clear of the pier's line, by its room and a road's.
    seaPlace: OverlayPlace = {
      ...place,
      centre: [5.5, 6.5],
      toward: ([dx, dy]) => [5.5 + dx, 6.5 + dy] as const,
      heightAt: () => -0.05,
      seed: 5 * 7919 + 6,
      outline: [
        [5, 6],
        [6, 6],
        [6, 7],
        [5, 7],
      ],
      owns: (u, v) => Math.floor(u) === 5 && Math.floor(v) === 6,
    },
    clear = pierClearOf([5.5, 6.5], [5.5, 5.5], withDocks.city!.seed, 0.5)!,
    { lines, taken } = layOverlay(atSea(['Harbour'])!, seaPlace, soup()),
    [wu, wv, room] = taken[0]!,
    offClear = (() => {
      const [[au, av], [bu, bv]] = clear,
        du = bu - au,
        dv = bv - av,
        t = Math.max(
          0,
          Math.min(1, ((wu - au) * du + (wv - av) * dv) / (du * du + dv * dv))
        );

      return Math.hypot(wu - au - du * t, wv - av - dv * t);
    })();

  expect(
    'the city’s plan has docks with a Harbour and the sea beside it; a sea square beside it knows of it, and keeps its whale clear of the pier’s line; a deck over the water with them, none without',
    [
      withDocks.city!.docks,
      without.city!.docks,
      inland.city!.docks,
      atSea(['Harbour'])!.harbours,
      atSea([])!.harbours,
      lines.some(([a, b]) => JSON.stringify([a, b]) === JSON.stringify(clear)),
      offClear >= room + 0.05 - 1e-9,
      decked.length > 0,
      near(Math.max(...decked)) <= near(DOCKS.deck + 0.012),
      plain.length,
    ],
    [
      true,
      undefined,
      undefined,
      [{ city: [0, -1], seed: withDocks.city!.seed }],
      undefined,
      true,
      true,
      true,
      true,
      0,
    ]
  );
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
