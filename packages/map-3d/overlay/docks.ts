// A city's docks on the 3D map (docs/3d-renderer.md §7.3, plan 4.2): a Harbour's pier, out from its shore into the sea
//  its quay's street runs down to (`quayOf`), built in its owner's era. Beside the street's end, a little to one side
//  as its seed has it, so a ship sailing in along the street's line passes it; from where the land meets the water, as
//  far out as leaves the sea square's middle clear for a ship's stand there. A rival's buildings aren't sent, so only
//  your own cities have docks. Pure: `overlayMesh.ts` lays it.

import type { Era } from '@civ-clone/ui-protocol/types';
import { share } from './sprawl';

/**
 * A pier's size, in squares: how far to one side of its quay's street it runs, how wide it is, and its deck's height
 *  over the water; how far out it reaches at the most, and the shortest it's built (where there's less room, none);
 *  how far it starts inland, so it meets the land; how far apart it looks for the shore; and how far a ship's stand at
 *  the sea square's middle, and a little, is kept clear.
 */
export const DOCKS = {
  aside: 0.09,
  width: 0.06,
  deck: 0.018,
  length: 0.26,
  shortest: 0.08,
  inland: 0.02,
  step: 0.005,
  stand: 0.27,
} as const;

/** What a pier's laid on: a city's square, its neighbours, and the land's height, under 0 at sea. */
export type PierPlace = {
  centre: readonly [number, number];
  // The middle of the neighbour `offset` away, at the copy of the world nearest this square.
  toward(offset: readonly [number, number]): readonly [number, number];
  // How far from its middle the square reaches every way (its outline's nearest edge).
  radius: number;
  heightAt(u: number, v: number): number;
};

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
//  where it starts from (beside the city's middle, to the side its seed says), the way out, the way across, and how
//  far out it may reach, from there, before a ship's stand at that neighbour's middle; or none, for a neighbour on
//  the same spot.
const lineOf = (
  centre: readonly [number, number],
  sea: readonly [number, number],
  seed: number,
  radius: number
): {
  origin: [number, number];
  along: [number, number];
  across: [number, number];
  edge: number;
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
    side = share(seed, 0xd0c5) < 0.5 ? -1 : 1;

  return {
    origin: [
      u + across[0] * DOCKS.aside * side,
      v + across[1] * DOCKS.aside * side,
    ],
    along,
    across,
    edge: length / 2,
    limit: length / 2 + radius - DOCKS.stand,
  };
};

/**
 * The pier of a city on `place`, seeded `seed`, whose quay's street runs down to its neighbour `quay` (`quayOf`): from
 *  the first point beside the street, out from its plaza, where the land's under the water, `DOCKS.inland` back on the
 *  land, out `DOCKS.length`, or as far as leaves the neighbour's middle clear for a ship's stand. None where the land
 *  doesn't meet the water before then, or there's less room than `DOCKS.shortest`.
 */
export const pierOf = (
  place: PierPlace,
  quay: readonly [number, number],
  seed: number
): Pier | null => {
  const line = lineOf(place.centre, place.toward(quay), seed, place.radius);

  if (line === null) {
    return null;
  }

  const { origin, along, across, limit } = line,
    at = (t: number): [number, number] => [
      origin[0] + along[0] * t,
      origin[1] + along[1] * t,
    ];
  let shore: number | null = null;

  for (let t = 0; t <= limit; t += DOCKS.step) {
    if (place.heightAt(...at(t)) < 0) {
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
        from: at(Math.max(0, shore - DOCKS.inland)),
        to: at(end),
        along,
        across,
      };
};

/**
 * Where a sea square at `centre` keeps what stands on it clear of the pier of a city beside it, on `city`, seeded
 *  `seed`, were its quay's street to run down to it: the pier's line, from a little short of their shared edge out as
 *  far as a pier could reach. One that docks on another of its neighbours keeps this one's room no less clear.
 */
export const pierClearOf = (
  centre: readonly [number, number],
  city: readonly [number, number],
  seed: number,
  radius: number
): [[number, number], [number, number]] | null => {
  const line = lineOf(city, centre, seed, radius);

  if (line === null) {
    return null;
  }

  const { origin, along, edge, limit } = line,
    from = Math.max(0, edge - DOCKS.length);

  return [
    [origin[0] + along[0] * from, origin[1] + along[1] * from],
    [origin[0] + along[0] * limit, origin[1] + along[1] * limit],
  ];
};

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
