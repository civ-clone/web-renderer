// A city's docks on the 3D map (docs/3d-renderer.md §7.3, plan 4.2): a Harbour's pier, out from its shore into the sea
//  its quay's street runs down to (`quayOf`), built in its owner's era. Beside the street's end, to the side away from
//  where a ship in port stands, in front of the city's buildings, so a ship sailing out to that sea, or in, passes it,
//  or the other where there's no room; from where the land meets the sea past the town, as far out as leaves a ship at
//  that sea square's middle clear. A rival's buildings aren't sent, so only your own cities have docks. Pure:
//  `overlayMesh.ts` lays it.

import type { Era } from '@civ-clone/ui-protocol/types';
import { IN_FRONT_OF_CITY, UNIT_SCALE } from '../markers/drawMarker';
import { SHIP } from '../markers/figures';
import { GAP, UNIT_ROOM, WALLS, share } from './sprawl';

/**
 * A pier's size, in squares: how far to one side of its quay's street it runs, clear of a ship's hull (half its
 *  beam, at the most, 0.09) and its head's reach (`PIER_HEAD`, 0.05) either side of a ship's way
 *  out along the street; how wide it is, and its deck's height over the water; how far out it reaches at the most,
 *  and the shortest it's built (where there's less room, none); how far back from the shore it starts, so it meets
 *  the land (or further, to where the land's dry, but no nearer than `nearestOf` lets it); how far apart it looks for
 *  the shore and the land; and how far short of the sea square's middle it stops, so a ship there, turned any way it
 *  can face, is clear of it (`pierOn` stops it shorter still where a large ship there, as it's turned until it's
 *  moved, `+v`, would reach it).
 */
export const DOCKS = {
  aside: 0.16,
  width: 0.06,
  deck: 0.018,
  length: 0.26,
  shortest: 0.08,
  inland: 0.02,
  step: 0.005,
  stand: 0.32,
} as const;

/**
 * How far across a deep-water pier's head is, no further either side of its line than what's at sea keeps clear of it
 *  (`overlayMesh.ts`'s `LINE_CLEAR`), and how deep, along it. A pier's kept clear of a ship as if it had one, whatever
 *  its era, so it's as long in every era.
 */
export const PIER_HEAD = { across: 0.1, along: 0.03 } as const;

/** How far apart a pier's piles are, along it, and how thick: those at its ends reach half that past them. */
export const PIER_PILES = { apart: 0.05, thick: 0.008 } as const;

// A large ship's hull as it's drawn (`figures.ts`'s `ship`), a sailing ship's or a steamship's, whichever reaches
//  further: half its length along its middle (a steamship's band, 0.86 of it), half its band's width, a little wider
//  than its beam, where its bow's cone starts and ends ahead of its middle, and half the cone's width at its base. Not
//  a Carrier's flight deck, which reaches further still.
const HULL = (() => {
  const length = SHIP.length * SHIP.large * UNIT_SCALE,
    beam = SHIP.beam * SHIP.large * UNIT_SCALE,
    bow = length * SHIP.bow,
    reach = (SHIP.bowLength / 2) * UNIT_SCALE;

  return {
    half: length * 0.43,
    beam: beam / 2 + 0.002 * UNIT_SCALE,
    bow: [bow - reach, bow + reach] as const,
    bowBeam: beam / 2,
  };
})();

// Whether (`u`, `v`) is under a ship's hull (`HULL`) at `at`, facing `way`, a unit long.
const underShip = (
  u: number,
  v: number,
  at: readonly [number, number],
  way: readonly [number, number]
): boolean => {
  const du = u - at[0],
    dv = v - at[1],
    along = du * way[0] + dv * way[1],
    across = Math.abs(-du * way[1] + dv * way[0]),
    [base, tip] = HULL.bow;

  return (
    (Math.abs(along) <= HULL.half && across <= HULL.beam) ||
    (along >= base &&
      along <= tip &&
      across <= (HULL.bowBeam * (tip - along)) / (tip - base))
  );
};

/** What a pier's laid on: a city's square, its neighbours, and the land's height, under 0 at sea. */
export type PierPlace = {
  centre: readonly [number, number];
  // The middle of the neighbour `offset` away, at the copy of the world nearest this square.
  toward(offset: readonly [number, number]): readonly [number, number];
  // Whether a point is on this square.
  owns(u: number, v: number): boolean;
  heightAt(u: number, v: number): number;
  // Its neighbours, by offset, where they're known: the pier finds its shore only on its own square or the sea's.
  around?: readonly (readonly [number, number])[];
};

/** A river's channel through a square: a line of its course, and how far either side of it its bed reaches. */
export type Channel = readonly [
  readonly [number, number],
  readonly [number, number],
  number
];

/** Which side of its quay's street a pier runs, along `across`: to its right, facing out, or its left. */
export type PierSide = 1 | -1;

/**
 * A pier: from where it starts on the land (`from`) to its end out over the water (`to`), the way out (`along`, a unit
 *  long), the way across it to its right (`across`, a unit long), and which side of the street it's on.
 */
export type Pier = {
  from: [number, number];
  to: [number, number];
  along: [number, number];
  across: [number, number];
  side: PierSide;
};

/**
 * The pier of a city beside another, which that one's keeps clear of (#1468): the neighbour it's on, by offset, and
 *  where it starts and ends, from that neighbour's middle.
 */
export type PierBeside = {
  city: readonly [number, number];
  from: readonly [number, number];
  to: readonly [number, number];
};

/** How far apart the lines of two cities' piers are kept: both their heads' reach, and a little more between them. */
export const PIERS_APART = PIER_HEAD.across + 0.02;

// How near the segments `a`–`b` and `c`–`d` come: none apart where they cross.
const segmentsApart = (
  a: readonly [number, number],
  b: readonly [number, number],
  c: readonly [number, number],
  d: readonly [number, number]
): number => {
  const turn = (
      [ou, ov]: readonly [number, number],
      [pu, pv]: readonly [number, number],
      [qu, qv]: readonly [number, number]
    ) => (pu - ou) * (qv - ov) - (pv - ov) * (qu - ou),
    [abc, abd, cda, cdb] = [
      turn(a, b, c),
      turn(a, b, d),
      turn(c, d, a),
      turn(c, d, b),
    ];

  if (abc * abd < 0 && cda * cdb < 0) {
    return 0;
  }

  return Math.min(
    distanceTo(...a, c, d),
    distanceTo(...b, c, d),
    distanceTo(...c, a, b),
    distanceTo(...d, a, b)
  );
};

// The line a pier runs out along, for a city on `centre` docking toward its neighbour's middle `sea`, to `side` of the
//  street: where it starts from, beside the city's middle, the way out, the way across, and how far out it may reach,
//  from there, before a ship at that neighbour's middle; or none, for a neighbour on the same spot.
const lineOf = (
  centre: readonly [number, number],
  sea: readonly [number, number],
  side: PierSide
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
    across: [number, number] = [-along[1], along[0]];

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

/**
 * How far out along `line` (`lineOf`'s), for a city on `centre`, its pier may start at the nearest: so its deck, and
 *  the piles at its end, a step more, stand outside the city's walls (their outer face, `WALLS.radius` and
 *  `WALLS.thickness` from its middle) and the room its buildings keep round a unit in front of them (`UNIT_ROOM` and
 *  `GAP` round the spot `IN_FRONT_OF_CITY`).
 */
export const nearestOf = (
  centre: readonly [number, number],
  {
    origin,
    along,
    across,
  }: {
    origin: readonly [number, number];
    along: readonly [number, number];
    across: readonly [number, number];
  }
): number => {
  const inner = DOCKS.aside - DOCKS.width / 2,
    walls = WALLS.radius + WALLS.thickness,
    // Along its line to where its deck's inner edge clears the walls.
    pastWalls = Math.sqrt(Math.max(0, walls * walls - inner * inner)),
    // The spot in front of the buildings, from where the line starts, along it and across it; and how far across its
    //  deck is from it.
    du = centre[0] - origin[0],
    dv = centre[1] + IN_FRONT_OF_CITY - origin[1],
    spotAlong = du * along[0] + dv * along[1],
    spotAcross = Math.max(
      0,
      Math.abs(du * across[0] + dv * across[1]) - DOCKS.width / 2
    ),
    room = UNIT_ROOM + GAP,
    pastSpot =
      spotAcross >= room
        ? 0
        : spotAlong + Math.sqrt(room * room - spotAcross * spotAcross);

  return Math.max(pastWalls, pastSpot) + DOCKS.step;
};

/**
 * Which side of the street down to its quay's middle `sea` a city on `centre`, seeded `seed`, would have its pier,
 *  first, then the other: away from where a ship in port stands, in front of its buildings (`+v`), so a ship sailing
 *  out to its quay passes it. Where the way out runs straight up or down, the side with fewer of its `others`, the
 *  middles of the other sea squares beside it, ahead of it, so fewer ships sailing out to them pass over it; then as
 *  its seed has it.
 */
export const pierSides = (
  centre: readonly [number, number],
  sea: readonly [number, number],
  seed: number,
  others: readonly (readonly [number, number])[] = []
): [PierSide, PierSide] => {
  const du = sea[0] - centre[0],
    dv = sea[1] - centre[1],
    // `across`, as `lineOf` has it, unscaled.
    [au, av] = [-dv, du],
    // How many of the others ahead of the city lie to the right of the street, less how many to its left: one beside
    //  the city or behind it, a ship sails out to without passing the pier (#1469).
    leaning = others.reduce((sum, [ou, ov]) => {
      const ahead = (ou - centre[0]) * du + (ov - centre[1]) * dv,
        aside = (ou - centre[0]) * au + (ov - centre[1]) * av;

      return ahead <= 1e-9
        ? sum
        : sum + (aside > 1e-9 ? 1 : aside < -1e-9 ? -1 : 0);
    }, 0),
    first: PierSide =
      Math.abs(av) > 1e-9 * Math.hypot(au, av)
        ? av > 0
          ? -1
          : 1
        : leaning !== 0
        ? leaning > 0
          ? -1
          : 1
        : share(seed, 0xd0c5) < 0.5
        ? -1
        : 1;

  return [first, first === 1 ? -1 : 1];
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
 * The pier of a city on `place`, seeded `seed`, whose quay's street runs down to its neighbour `quay` (`quayOf`), with
 *  the other sea squares beside it at `sea`, by offset, and its rivers' `channels`: on the side `pierSides` has it
 *  first, or, where there's none there, the other. From the first point beside the street, out past the town
 *  (`nearestOf`), where the land's under the water and that's the sea, not a river through the city's square, nor on
 *  another square beside it that isn't the sea: from `DOCKS.inland` back on the land, or, where that's under the water
 *  too, as far back as it's dry, but no nearer than `nearestOf`. Out `DOCKS.length`, or as far as leaves the
 *  neighbour's middle clear for a ship, and clear of a large ship there that hasn't moved. None on a side where the
 *  land doesn't meet the sea before then, or there's less room than `DOCKS.shortest`, or where it comes within
 *  `PIERS_APART` of the pier of a city beside it that's laid first (`beside`, #1468).
 */
export const pierOf = (
  place: PierPlace,
  quay: readonly [number, number],
  seed: number,
  {
    channels = [],
    sea = [],
    beside = [],
  }: {
    channels?: readonly Channel[];
    sea?: readonly (readonly [number, number])[];
    beside?: readonly PierBeside[];
  } = {}
): Pier | null => {
  const middle = place.toward(quay),
    others = sea
      .filter(([dx, dy]) => dx !== quay[0] || dy !== quay[1])
      .map((offset) => place.toward(offset)),
    // The piers beside it, where they are from its own neighbours' middles.
    theirs = beside.map(({ city, from, to }) => {
      const [mu, mv] = place.toward(city);

      return [
        [mu + from[0], mv + from[1]],
        [mu + to[0], mv + to[1]],
      ] as const;
    });

  for (const side of pierSides(place.centre, middle, seed, others)) {
    const pier = pierOn(place, middle, side, channels, sea);

    if (
      pier !== null &&
      theirs.every(
        ([from, to]) =>
          segmentsApart(pier.from, pier.to, from, to) >= PIERS_APART
      )
    ) {
      return pier;
    }
  }

  return null;
};

// The pier of a city on `place` out toward its neighbour's middle `quay`, to `side` of the street, with the sea beside
//  it at `sea`, by offset, as `pierOf` has it, or none.
const pierOn = (
  place: PierPlace,
  quay: readonly [number, number],
  side: PierSide,
  channels: readonly Channel[],
  sea: readonly (readonly [number, number])[]
): Pier | null => {
  const line = lineOf(place.centre, quay, side);

  if (line === null) {
    return null;
  }

  const { origin, along, across, limit } = line,
    nearest = nearestOf(place.centre, line),
    at = (t: number): [number, number] => [
      origin[0] + along[0] * t,
      origin[1] + along[1] * t,
    ],
    // A river's water on the city's square, not the sea: past it, its mouth is the sea's.
    river = ([u, v]: [number, number]) =>
      place.owns(u, v) &&
      channels.some(([a, b, reach]) => distanceTo(u, v, a, b) <= reach),
    // The squares beside it, by offset, with their middles; and whether a point's on the city's own square or the
    //  sea's beside it, rather than another's, as it's nearest their middles.
    around = (place.around ?? []).map(
      (offset) => [offset, place.toward(offset)] as const
    ),
    ours = ([u, v]: [number, number]) => {
      let nearestTo = Math.hypot(u - place.centre[0], v - place.centre[1]),
        offset: readonly [number, number] | null = null;

      around.forEach(([at, [mu, mv]]) => {
        const away = Math.hypot(u - mu, v - mv);

        if (away < nearestTo) {
          nearestTo = away;
          offset = at;
        }
      });

      return (
        offset === null ||
        sea.some(([dx, dy]) => dx === offset![0] && dy === offset![1])
      );
    },
    wet = (point: [number, number]) =>
      place.heightAt(...point) < 0 && ours(point);
  let shore: number | null = null;

  for (let t = nearest + DOCKS.inland; t <= limit; t += DOCKS.step) {
    const point = at(t);

    if (wet(point) && !river(point)) {
      shore = t;

      break;
    }
  }

  if (shore === null) {
    return null;
  }

  // Back on the land, so it meets it: where the land by the shore's low enough to be under the water, back to where
  //  it's dry, but no nearer than it may start. Over the water, that may be a square beside it, not the sea's, as a
  //  pier on a corner crosses one; but never its dry land, as the shore's on the city's square or the sea's.
  let start = shore - DOCKS.inland;

  while (start > nearest && place.heightAt(...at(start)) < 0) {
    start = Math.max(nearest, start - DOCKS.step);
  }

  // Short of a ship at the quay's middle as it's turned until it's moved, facing +v, which reaches further toward the
  //  pier than `DOCKS.stand` leaves room for where the pier's on the side it faces, its bow over the pier's head
  //  (#1469): its deck's edges and its head's, a step apart, all clear of its hull.
  const clearAt = (out: number): boolean => {
    // Its piles at its end reach past it.
    const past = out + PIER_PILES.thick / 2;

    for (let t = start; t <= past + 1e-9; t += DOCKS.step) {
      const [u, v] = at(Math.min(t, past)),
        // The deck, or, at its end, the head across it.
        reach =
          t >= out - PIER_HEAD.along ? PIER_HEAD.across / 2 : DOCKS.width / 2;

      for (let a = -reach; a <= reach + 1e-9; a += DOCKS.step) {
        if (underShip(u + across[0] * a, v + across[1] * a, quay, [0, 1])) {
          return false;
        }
      }
    }

    return true;
  };
  let end = Math.min(shore + DOCKS.length, limit);

  if (!clearAt(end)) {
    while (end - shore >= DOCKS.shortest && !clearAt(end)) {
      end -= DOCKS.step;
    }

    // And as far out again, within that step, as it's clear.
    let out = end + DOCKS.step;

    for (let halve = 0; halve < 6; halve++) {
      const half = (end + out) / 2;

      if (clearAt(half)) {
        end = half;
      } else {
        out = half;
      }
    }
  }

  return end - shore < DOCKS.shortest
    ? null
    : {
        from: at(start),
        to: at(end),
        along,
        across,
        side,
      };
};

/**
 * Where a square, at sea or the land beside a corner quay, keeps what stands on it clear of the pier of a city beside
 *  it, on `city`, whose quay's street runs down to the sea square at `quay`, it or another, on `side` of the street
 *  (`pierOf`'s): the pier's line, from as near the city as it can start (`nearestOf`) out as far as it could reach.
 *  The land and a river through the city's square move only where along this line the pier starts and ends.
 */
export const pierClearOf = (
  quay: readonly [number, number],
  city: readonly [number, number],
  side: PierSide
): [[number, number], [number, number]] | null => {
  const line = lineOf(city, quay, side);

  if (line === null) {
    return null;
  }

  const { origin, along, limit } = line,
    nearest = nearestOf(city, line);

  return [
    [origin[0] + along[0] * nearest, origin[1] + along[1] * nearest],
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
