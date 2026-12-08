// A city in civil disorder on the 3D map (docs/3d-renderer.md §7.4, plan 4.3): fires on the roofs of some of its
//  buildings behind its middle, and a column of smoke rising from each, leaning away from where its units stand. One
//  column for a small city, two from size 4 and three from size 8. Laid with the land, as its buildings are
//  (`overlay/overlayMesh.ts`), so a fire stays on its roof however the city's lots are laid out, its smoke see-through,
//  so a unit behind it shows. With no roof behind its middle it can burn on, a fire on the ground behind its plaza
//  instead. Still, as smog is: it doesn't drift.
//
// Pure: what's laid and where, on the ground (`u` east, `v` south), from a city's roofs and where its units stand.

import { GAP, UNIT_ROOM } from './sprawl';

/**
 * One piece of a city's disorder: a tongue of flame or a puff of smoke, its middle (`u`, height, `v`), its size each
 *  way, its colour, and how solid it is: a flame wholly, a puff of smoke less so the higher it is, as it thins. A
 *  flame is a cone, its foot `size` across about `at`, and has its tip's colour too, and how far its tip leans from
 *  over its foot's middle, along the ground (east, south): never past its foot's edge, so it's all within `size`.
 */
export type DisorderPiece = {
  kind: 'fire' | 'smoke';
  at: [number, number, number];
  size: [number, number, number];
  colour: string;
  alpha: number;
  tip?: string;
  lean?: [number, number];
};

/**
 * A roof a fire can burn on: where its building stands, how wide it is, and how high its eaves and its peak are; and
 *  how high what stands on it reaches, its chimneys' pots or a modern block's plant, where it's over its peak.
 */
export type Roof = {
  at: readonly [number, number];
  width: number;
  eaves: number;
  peak: number;
  crown?: number;
};

/** How high a roof reaches, what stands on it included: what smoke and flags keep over. */
export const crownOf = (roof: Roof): number => roof.crown ?? roof.peak;

/** The numbers a city's disorder is laid by. */
export const DISORDER = {
  // A fire's height, rising from its roof's eaves, and half how wide it is on the ground behind a city's plaza, where
  //  there's no roof to fit: on a roof, as wide as the roof, so its flames stay within it.
  fireHeight: 0.1,
  fireWidth: 0.05,
  // A column's puffs: how many, how far over its flames the first is and how far apart they are up, how big across the
  //  first is and how much bigger each is, and how far each leans away from where the city's units stand, further the
  //  higher it is. Big enough to tell close in.
  puffs: 6,
  firstPuff: 0.06,
  puffRise: 0.09,
  firstSize: 0.076,
  puffGrowth: 0.04,
  lean: 0.03,
  // How far each puff's thrown either side of the way it leans, at most, so it billows rather than stacks.
  billow: 0.018,
  // How solid the first puff is, and how much less each over it is, so the smoke thins as it rises and a unit behind
  //  it shows through.
  firstAlpha: 0.9,
  alphaFalls: 0.05,
  // With no roof behind the city's middle: a fire this far behind its middle, on the ground behind its plaza.
  behindPlaza: 0.2,
} as const;

/**
 * How far from where a city's units stand its disorder keeps, along the ground: the room its buildings already leave
 *  them (`UNIT_ROOM`, and the gap round each), so smoke and fire are no nearer a unit than a house is.
 */
export const DISORDER_ROOM = UNIT_ROOM + GAP;

/** Its colours: its smoke's, from dark to lighter as it rises and thins, and its flames'. */
export const SMOKE = [
    '#3a3733',
    '#4a4743',
    '#5c5954',
    '#6f6b65',
    '#827e77',
    '#94908a',
  ] as const,
  // Its flames': hot at the foot, each tongue's own, and red at every tip.
  FLAMES = ['#ffe066', '#ffb326', '#ff8a1c', '#f0421a'] as const;

/**
 * A fire's tongues of flame (#1546), so it reads as flames rather than a cone: where each one's foot is, across the
 *  fire (the way its smoke doesn't lean) and along it, how wide its foot is, each a share of half the fire's width,
 *  how tall it is, a share of the fire's height, which of its colours its foot is, and which way its tip leans, across
 *  the fire. The tallest first, in the fire's middle, hottest at its foot and the only one that colour, a shorter one
 *  either side leaning out, and a small one in front, on the side the smoke leans from, which is the side the city is
 *  seen from. Each one's foot within the fire's width, its tip over its own foot.
 */
export const TONGUES = [
  { across: 0, along: 0, width: 1.1, height: 1, foot: 0, out: 0 },
  { across: -0.5, along: 0.1, width: 0.95, height: 0.74, foot: 1, out: -1 },
  { across: 0.5, along: 0.15, width: 0.95, height: 0.62, foot: 1, out: 1 },
  { across: 0.08, along: -0.38, width: 0.6, height: 0.45, foot: 2, out: 0 },
] as const;

// A share, 0 to 1, from a city's seed and which of its numbers it is: the same each time.
const share = (seed: number, which: number): number => {
  let hash = Math.imul(seed ^ 0x9e3779b9, 2654435761) ^ which;

  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);

  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
};

/** How many columns of smoke a city `size` big has in disorder. */
export const disorderColumns = (size: number): number =>
  size >= 8 ? 3 : size >= 4 ? 2 : 1;

/** How near a piece comes to `spot` along the ground: from its edge. */
export const nearestTo = (
  piece: DisorderPiece,
  spot: readonly [number, number]
): number =>
  Math.hypot(piece.at[0] - spot[0], piece.at[2] - spot[1]) - piece.size[0] / 2;

// Where a fire burns, from the city's middle, as a number: the same for the same spot in the city wherever it stands.
const spotOf = (
  [u, v]: readonly [number, number],
  centre: readonly [number, number]
): number =>
  Math.round((u - centre[0]) * 4096) * 65537 +
  Math.round((v - centre[1]) * 4096);

// A column from a fire whose flames, `width` half the fire's width, rise from (`u`, `base`, `v`), leaning away from
//  `from`, its smoke billowing as the fire at `spot` in a city seeded `seed` does, so a fire that stays keeps its shape.
const column = (
  u: number,
  base: number,
  v: number,
  width: number,
  from: readonly [number, number],
  seed: number,
  spot: number
): DisorderPiece[] => {
  const away = Math.hypot(u - from[0], v - from[1]) || 1,
    leanU = (u - from[0]) / away,
    leanV = (v - from[1]) / away,
    pieces: DisorderPiece[] = [];

  // Its tongues of flame (`TONGUES`), across the way the smoke leans and along it: each a little taller or shorter
  //  and leaning its own way, by the fire's place in its city, the way the smoke goes and, at the sides, outward, but
  //  never past its own foot's edge.
  TONGUES.forEach((tongue, index) => {
    const across = tongue.across * width,
      along = tongue.along * width,
      wide = tongue.width * width,
      height =
        DISORDER.fireHeight *
        tongue.height *
        (0.9 + 0.3 * share(seed + 101 + index, spot)),
      reach = wide * 0.45,
      sideways =
        (tongue.out * 0.6 + (share(seed + 201 + index, spot) - 0.5) * 0.8) *
        reach,
      forward = (0.2 + 0.5 * share(seed + 301 + index, spot)) * reach,
      far = Math.hypot(sideways, forward),
      kept = far > reach ? reach / far : 1;

    pieces.push({
      kind: 'fire',
      at: [
        u - leanV * across + leanU * along,
        base + height / 2,
        v + leanU * across + leanV * along,
      ],
      size: [wide, height, wide],
      colour: FLAMES[tongue.foot]!,
      alpha: 1,
      tip: FLAMES[FLAMES.length - 1]!,
      lean: [
        (-leanV * sideways + leanU * forward) * kept,
        (leanU * sideways + leanV * forward) * kept,
      ],
    });
  });

  // Its smoke over them, rising and growing, leaning further away the higher it is, each puff thrown a little to one
  //  side of the way it leans or the other, and a little flatter than round, so it billows.
  for (let puff = 0; puff < DISORDER.puffs; puff++) {
    const width = DISORDER.firstSize + puff * DISORDER.puffGrowth,
      lean = DISORDER.lean * puff ** 1.4,
      thrown = (share(seed + 1 + puff, spot) - 0.5) * 2 * DISORDER.billow;

    pieces.push({
      kind: 'smoke',
      at: [
        u + leanU * lean - leanV * thrown,
        base +
          DISORDER.fireHeight +
          DISORDER.firstPuff +
          puff * DISORDER.puffRise,
        v + leanV * lean + leanU * thrown,
      ],
      size: [width, width * 0.85, width],
      colour: SMOKE[puff] ?? SMOKE[SMOKE.length - 1]!,
      alpha: DISORDER.firstAlpha - puff * DISORDER.alphaFalls,
    });
  }

  return pieces;
};

// Where a fire on the ground may burn, in the order they're tried: how far east of the line due north of the city's
//  middle, and how much further back than `DISORDER.behindPlaza`.
const GROUND_SPOTS: readonly (readonly [number, number])[] = [
  [0, 0],
  [0, 0.08],
  [0, 0.16],
  ...[0.08, 0.16].flatMap((aside) =>
    [0, 0.08].flatMap((further): [number, number][] => [
      [aside, further],
      [-aside, further],
    ])
  ),
];

/**
 * What a city in disorder is laid with, `columns` columns of it (`disorderColumns`): on the middle at `centre`, its
 *  units standing at `units`, its buildings' `roofs`, seeded `seed`, and `ground` the land's height at a point. Fires
 *  only on roofs behind its middle, chosen by its seed, whose whole column keeps `DISORDER_ROOM` from its units and
 *  whose smoke is over every roof it reaches, chimneys and all (`crownOf`), and what stands `among` them (landmarks',
 *  which burn not), as far as the roof's corners; their flames rising from the eaves, tongues of them as wide as the
 *  roof together, so they're within it. With none, one on the ground behind its plaza, or further back, or to either
 *  side, where a house or what stands among them is there or its smoke would reach one (`GROUND_SPOTS`), or none.
 */
export const disorderPieces = ({
  centre,
  units,
  roofs,
  among = [],
  seed,
  columns,
  ground,
}: {
  centre: readonly [number, number];
  units: readonly [number, number];
  roofs: readonly Roof[];
  among?: readonly Roof[];
  seed: number;
  columns: number;
  ground: (u: number, v: number) => number;
}): DisorderPiece[] => {
  if (columns === 0) {
    return [];
  }

  const clear = (pieces: DisorderPiece[]): boolean =>
      pieces.every(
        (piece) =>
          nearestTo(piece, units) >= DISORDER_ROOM &&
          (piece.kind === 'fire' ||
            [...roofs, ...among].every(
              (roof) =>
                Math.hypot(
                  piece.at[0] - roof.at[0],
                  piece.at[2] - roof.at[1]
                ) >=
                  piece.size[0] / 2 + roof.width * Math.SQRT1_2 ||
                piece.at[1] - piece.size[1] / 2 >= crownOf(roof)
            ))
      ),
    burning = roofs
      // Ordered by where each stands, not which lot it is, so when a street clears some of its lots, a house that's
      //  left mostly keeps its fire, unless a lot taken further out in place of those cleared ranks ahead of it.
      .map((roof) => {
        const spot = spotOf(roof.at, centre);

        return { roof, spot, order: share(seed, spot) };
      })
      .filter(({ roof }) => roof.at[1] < centre[1])
      .sort((a, b) => a.order - b.order)
      .map(({ roof, spot }) =>
        column(
          roof.at[0],
          roof.eaves,
          roof.at[1],
          roof.width / 2,
          units,
          seed,
          spot
        )
      )
      .filter(clear)
      .slice(0, columns);

  if (burning.length > 0) {
    return burning.flat();
  }

  // Behind its plaza, or further back where a house or what stands among its roofs is there (a landmark doesn't burn),
  //  or its smoke would reach into one, chimneys and all, or its units' room; then either side of that line, east
  //  first, as a small capital's palace and factory can take all of it between them (#1445). None where there's
  //  nowhere.
  return (
    GROUND_SPOTS.map(([aside, further]): [number, number] => [
      centre[0] + aside,
      centre[1] - DISORDER.behindPlaza - further,
    ])
      .filter(([u, v]) =>
        [...roofs, ...among].every(
          (roof) =>
            Math.hypot(u - roof.at[0], v - roof.at[1]) >=
            roof.width * Math.SQRT1_2 + DISORDER.fireWidth / 2
        )
      )
      .map(([u, v]) =>
        column(
          u,
          ground(u, v),
          v,
          DISORDER.fireWidth,
          units,
          seed,
          spotOf([u, v], centre)
        )
      )
      .find(clear) ?? []
  );
};

export default disorderPieces;
