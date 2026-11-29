// A city's docks on the 3D map (docs/3d-renderer.md §7.3, plan 4.2): a Harbour's pier, out from its shore into the sea
//  its quay's street runs down to (`quayOf`), built in its owner's era. Beside the street's end, to the side away from
//  where a ship in port stands, in front of the city's buildings, so a ship sailing out to that sea, or in, passes it;
//  from where the land meets the sea past the town, as far out as leaves a ship at that sea square's middle clear. A
//  rival's buildings aren't sent, so only your own cities have docks. Pure: `overlayMesh.ts` lays it.

import type { Era } from '@civ-clone/ui-protocol/types';
import { share } from './sprawl';

/**
 * A pier's size, in squares: how far to one side of its quay's street it runs, clear of a ship's hull (half its
 *  beam, at the most, 0.09) and its head's reach (`overlayMesh.ts`'s `PIER_HEAD`, 0.05) either side of a ship's way
 *  out along the street; how wide it is, and its deck's height over the water; how far out it reaches at the most,
 *  and the shortest it's built (where there's less room, none); how far from the city's middle it starts at the
 *  nearest, past its walls (`WALLS`) and the stand of a unit in front of its buildings (`IN_FRONT_OF_CITY`, and
 *  `STAND_REACH` round it); how far it starts inland, so it meets the land; how far apart it looks for the shore; and
 *  how far short of the sea square's middle it stops, so a ship there, turned any way it can face, is clear of it.
 */
export const DOCKS = {
  aside: 0.16,
  width: 0.06,
  deck: 0.018,
  length: 0.26,
  shortest: 0.08,
  clear: 0.46,
  inland: 0.02,
  step: 0.005,
  stand: 0.28,
} as const;

/** What a pier's laid on: a city's square, its neighbours, and the land's height, under 0 at sea. */
export type PierPlace = {
  centre: readonly [number, number];
  // The middle of the neighbour `offset` away, at the copy of the world nearest this square.
  toward(offset: readonly [number, number]): readonly [number, number];
  // Whether a point is on this square.
  owns(u: number, v: number): boolean;
  heightAt(u: number, v: number): number;
};

/** A river's channel through a square: a line of its course, and how far either side of it its bed reaches. */
export type Channel = readonly [
  readonly [number, number],
  readonly [number, number],
  number
];

/**
 * A pier: from where it starts on the land (`from`) to its end out over the water (`to`), the way out (`along`, a unit
 *  long), and the way across it to its right (`across`, a unit long).
 */
export type Pier = {
  from: [number, number];
  to: [number, number];
  along: [number, number];
  across: [number, number];
};

// The line a pier runs out along, for a city on `centre` docking toward its neighbour's middle `sea`, seeded `seed`:
//  where it starts from (beside the city's middle, to the side away from where a ship in port stands, `+v`, or, where
//  the way out runs straight up or down, the side its seed says), the way out, the way across, and how far out it may
//  reach, from there, before a ship at that neighbour's middle; or none, for a neighbour on the same spot.
const lineOf = (
  centre: readonly [number, number],
  sea: readonly [number, number],
  seed: number
): {
  origin: [number, number];
  along: [number, number];
  across: [number, number];
  limit: number;
} | null => {
  const [u, v] = centre,
    du = sea[0] - u,
    dv = sea[1] - v,
    length = Math.hypot(du, dv);

  if (length === 0) {
    return null;
  }

  const along: [number, number] = [du / length, dv / length],
    // To its right, seen from above, facing out: `along` turned a quarter.
    across: [number, number] = [-along[1], along[0]],
    side =
      Math.abs(across[1]) > 1e-9
        ? -Math.sign(across[1])
        : share(seed, 0xd0c5) < 0.5
        ? -1
        : 1;

  return {
    origin: [
      u + across[0] * DOCKS.aside * side,
      v + across[1] * DOCKS.aside * side,
    ],
    along,
    across,
    limit: length - DOCKS.stand,
  };
};

// How far (`u`, `v`) is from the segment `a`–`b`.
const distanceTo = (
  u: number,
  v: number,
  [au, av]: readonly [number, number],
  [bu, bv]: readonly [number, number]
): number => {
  const du = bu - au,
    dv = bv - av,
    length = du * du + dv * dv,
    t =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((u - au) * du + (v - av) * dv) / length));

  return Math.hypot(u - au - du * t, v - av - dv * t);
};

/**
 * The pier of a city on `place`, seeded `seed`, whose quay's street runs down to its neighbour `quay` (`quayOf`): from
 *  the first point beside the street, out past the town (`DOCKS.clear`), where the land's under the water and that's
 *  the sea, not a river through the city's square, in its `channels`, `DOCKS.inland` back on the land; out
 *  `DOCKS.length`, or as far as leaves the neighbour's middle clear for a ship. None where the land doesn't meet the
 *  sea before then, or there's less room than `DOCKS.shortest`.
 */
export const pierOf = (
  place: PierPlace,
  quay: readonly [number, number],
  seed: number,
  channels: readonly Channel[] = []
): Pier | null => {
  const line = lineOf(place.centre, place.toward(quay), seed);

  if (line === null) {
    return null;
  }

  const { origin, along, across, limit } = line,
    at = (t: number): [number, number] => [
      origin[0] + along[0] * t,
      origin[1] + along[1] * t,
    ],
    // A river's water on the city's square, not the sea: past it, its mouth is the sea's.
    river = ([u, v]: [number, number]) =>
      place.owns(u, v) &&
      channels.some(([a, b, reach]) => distanceTo(u, v, a, b) <= reach);
  let shore: number | null = null;

  for (let t = DOCKS.clear + DOCKS.inland; t <= limit; t += DOCKS.step) {
    const point = at(t);

    if (place.heightAt(...point) < 0 && !river(point)) {
      shore = t;

      break;
    }
  }

  if (shore === null) {
    return null;
  }

  const end = Math.min(shore + DOCKS.length, limit);

  return end - shore < DOCKS.shortest
    ? null
    : {
        from: at(shore - DOCKS.inland),
        to: at(end),
        along,
        across,
      };
};

/**
 * Where a sea square keeps what stands on it clear of the pier of a city beside it, on `city`, seeded `seed`, whose
 *  quay's street runs down to the sea square at `quay`, it or another: the pier's line, from as near the city as it
 *  starts (`DOCKS.clear`) out as far as it could reach. A river through the city's square moves only where along this
 *  line the pier starts.
 */
export const pierClearOf = (
  quay: readonly [number, number],
  city: readonly [number, number],
  seed: number
): [[number, number], [number, number]] | null => {
  const line = lineOf(city, quay, seed);

  if (line === null) {
    return null;
  }

  const { origin, along, limit } = line;

  return [
    [origin[0] + along[0] * DOCKS.clear, origin[1] + along[1] * DOCKS.clear],
    [origin[0] + along[0] * limit, origin[1] + along[1] * limit],
  ];
};

/**
 * How far from a city's middle its pier reads the land at the most, docking toward a neighbour `furthest` from it:
 *  along its line, to as far out as it could reach.
 */
export const pierReach = (furthest: number): number =>
  Math.hypot(furthest - DOCKS.stand, DOCKS.aside);

/**
 * How a pier's built in an era: its deck's colour, and what holds it up, timber piles, a stone mole down into the
 *  water, or concrete piles; their colour; and whether it ends in a head across it, as a deep-water pier does.
 */
export type DockLook = {
  deck: string;
  under: 'piles' | 'mole';
  support: string;
  head: boolean;
};

/** A pier with no era: timber, on piles. */
export const TIMBER: DockLook = {
  deck: '#7d6045',
  under: 'piles',
  support: '#4f3d2b',
  head: false,
};

/** Each era's pier. */
export const DOCK_LOOKS: { readonly [era in Era]: DockLook } = {
  ancient: TIMBER,
  classical: TIMBER,
  medieval: TIMBER,
  // A stone mole, built up from the sea's floor.
  renaissance: {
    deck: '#9b958a',
    under: 'mole',
    support: '#87817a',
    head: false,
  },
  // Concrete on concrete piles, with a head across its end for ships to lie alongside.
  industrial: {
    deck: '#a8a59e',
    under: 'piles',
    support: '#6d6b66',
    head: true,
  },
  modern: {
    deck: '#b5b3ad',
    under: 'piles',
    support: '#74726d',
    head: true,
  },
};

/** The pier of a city in `era`, or with none. */
export const dockLookOf = (era?: Era | null): DockLook =>
  era ? DOCK_LOOKS[era] : TIMBER;

export default pierOf;
