// The land's height and colour at any point on the ground (docs/3d-renderer.md §4.1): one continuous function, built
//  from each square's terrain and blended across squares, on any grid.
//
// - **Blending:** a point takes every square whose middle is within `REACH` of it, each weighted by the kernel
//   (`kernel.ts`). That's its square and its neighbours, and on the hex grid a next-ring hex too near a corner, which a
//   neighbour list would miss: chosen by distance, the land has no step anywhere.
// - **Peaks** (`peaked`) are weighted by the square of their weight, outside the blend, so a mountain's peak stays in
//   its own square rather than lifting the plain beside it.
// - **Knolls** (`knolls`, Hills): a few rounded hills of each square's own, round its middle and wholly inside it,
//   added outside the blend too (`KNOLLS`).
// - **Ranges:** neighbouring peaks are joined by a ridge, from one peak down to a saddle and up to the other, so
//   mountains side by side make a range rather than a row of cones. Across the ridge, it falls away as a peak does,
//   so the plain beside a range is barely lifted either. Where ridges and peaks meet, the land is the highest of them.
// - **Noise** repeats over the world's period, so the wrap has no seam either.
// - **The sea's floor,** under every square the engine says is water, falls away from the shore, by how far a square is from land, walking the squares outwards from
//   it as far as `seaFloor.reach`.
// - **A square never seen** has no relief of its own: the client is never told its terrain. Beside land seen, that land
//   carries on into it under the cloud, as it's blended, so there's no wall at its edge (#1393), brought under the
//   cloud where the cloud's whole and to sea level further off (`UNDER_CLOUD`). With nothing seen beside it, it's
//   flat, at sea level.
// - **Rivers** (§5.3, `rivers.ts`) cut their channels into the land, each from a river square seen to its neighbours
//   seen across an edge, with a river or water: their banks wet, darker.
//
// Deterministic: the same squares always give the same land.

import { GroundLayout } from '../layouts/GroundLayout';
import { REACH, distanceOf, weight } from './kernel';
import { smooth } from './cover';
import { Noise, fractalNoise, periodicNoise } from './noise';
import {
  BANK,
  Course,
  DEPTH,
  FLOOR,
  MOUTH,
  OVER_SEA,
  POND,
  POOL_WIDTH,
  PlacedCourse,
  RIVER_SHARPEST,
  RIVER_SWAY,
  RIVER_TURN,
  RIVER_WIDTH,
  STEPS,
  alongOf,
  bedWidthOf,
  bendOf,
  courseFrom,
  cutBy,
  nearestOn,
  pointAlong,
  pondAt,
  riverSeed,
  riverWidthOf,
  underLand,
} from './rivers';
import { leavingWay } from '../ways';
import { Link, drainageOf, flowsOf } from './flow';
import { LAKE_FLOOR, lakesOf } from './lakes';
import { joinsOf } from './joins';
import {
  Relief,
  ReliefShape,
  SURFACES,
  TerrainEntry,
  seaFloor,
  terrainEntry,
  unknownTerrain,
} from '@civ-clone/ui-models-builtin/terrain';

/**
 * How much heavier the water squares' lake share counts than the land beside water's, at a point both reach: enough
 *  that a lake's own water stays a lake's beside land that's beside the sea too.
 */
const LAKE_WATER_WEIGHT = 8;

// How far to either side of a river's course the land's looked at for water, to keep its bow off the sea (#2275): past
//  halfway to a tile's edge, into the tiles beside it.
const SEA_LOOK = 0.6;

/** What the relief needs of the world: its size, each square's terrain, and each square's neighbours. */
export type ReliefSource = {
  width: number;
  height: number;
  // Whether the world goes round east to west, as it does unless it's said not to, and wraps over its poles.
  wrapsX?: boolean;
  wrapsY: boolean;
  // The terrain at (`x`, `y`), on the world (`x` from 0 to `width`, `y` from 0 to `height`): `Unknown` for a square
  //  never seen.
  terrainAt(x: number, y: number): string;
  // Whether the tile at (`x`, `y`) is water (`isSea`): its floor is the sea's.
  waterAt(x: number, y: number): boolean;
  // The squares next to (`x`, `y`), on the world, as the topology has them.
  neighbours(x: number, y: number): [number, number][];
  // Whether there's a river on the square at (`x`, `y`): Civ1's `River` terrain, or Civ2's `River` feature. None where
  //  it's not given.
  riverAt?(x: number, y: number): boolean;
  // The squares next to (`x`, `y`) across an edge, as the topology has them (`edgeDirections`), which a river joins.
  edgeNeighbours?(x: number, y: number): [number, number][];
  // Whether the square at (`x`, `y`) has what a pond would be under built on it: a city, its fields, a fort, a mine, a
  //  goody hut. A river on its own there is a pool, not a pond (`POND`). None where it's not given.
  builtAt?(x: number, y: number): boolean;
  // Whether the land of the square at (`x`, `y`) is levelled (`levelled`): a game's plugin's natural wonder stands on
  //  it, filling it, which its relief would bury. None where it's not given.
  levelledAt?(x: number, y: number): boolean;
  // Where a city on the square at (`x`, `y`) has its quay (`quayOf`): the neighbour across an edge, by offset, its
  //  street runs down to the sea at, where its harbour's cut into the land (`HARBOUR_CUT`, #1467). None where there's
  //  no city, no sea beside it, or its quay's on a corner, which has room for its docks as it is; or it's not given.
  quayAt?(x: number, y: number): readonly [number, number] | null;
};

/** A point's height, in world units, and its colour, as linear red, green and blue from 0 to 1. */
export type GroundSample = {
  height: number;
  colour: [number, number, number];
  // How much of each surface (`SURFACES`, in order) its ground is, blended as its colour is, summing to 1: or none, on
  //  a square never seen.
  surfaces: number[];
  // How much of what its ground's blended from, weighed as its surfaces are, is water squares: 1 at sea, 0 inland,
  //  between at the shore, whatever its height (though above the sea's level its surfaces take none of theirs).
  shore: number;
  // How much of the water its height's blended from, weighed as that is, is a lake's (`terrain/lakes.ts`): of the water
  //  squares, and of the land's beside water, as much as the water beside it is (`Square#lake`), so it reaches down a
  //  river's channel to a lake; the water's weighed heavier (`LAKE_WATER_WEIGHT`). 1 in a lake and at its shore, a
  //  little less where its banks are beside the sea too (about 0.9 at its shore there), 0 at sea, and where there's
  //  none.
  lake: number;
  // Whether the point is on a square never seen, which cloud covers.
  unseen: boolean;
};

export interface ReliefMap {
  sample(u: number, v: number): GroundSample;
  height(u: number, v: number): number;
  /**
   * Reads every square's terrain again, after the world's tiles have changed: the squares whose land has, those whose
   *  terrain has and the mountains a range joins to them, or did, whose ridge to them has come or gone. Given
   *  `released`, those alone are looked at first, and the rest read again only if one of them has changed, as most
   *  changes (a unit moving, a city growing) change no terrain, and reading it all takes milliseconds. A square seen
   *  changes the land carried on into squares never seen (`UNDER_CLOUD`) too, beside it and wherever else that's
   *  blended from it, which aren't listed: `Land` rebuilds the land over its own reach round each square listed
   *  (`Land#reach`, 4 or 5), which takes them in.
   */
  refresh(
    released?: readonly (readonly [number, number])[]
  ): [number, number][];
  /**
   * Every river's course, once each, with the middle of the square that makes it, on the world's first copy, and which
   *  way it flows (`terrain/flow.ts`): 1 along its points, -1 back along them, 0 still.
   */
  courses(): readonly PlacedCourse[];
  /**
   * The rivers' courses that reach into the square at (`x`, `y`), each placed at that square's copy of the world: its
   *  points, how wide its water is either side at each, and which way it flows. None made by a square never seen, but
   *  those made beside one can reach into it, and cut the land carried on there (`UNDER_CLOUD`).
   */
  coursesAt(x: number, y: number): readonly RiverPath[];
  /**
   * Whether there can be a pool at the point (`u`, `v`) (`POOLS`): on a `pools` terrain, seen, not built on, and no
   *  nearer a square of water than pools keep off. A square's pools are all on it, so there are none where this isn't
   *  so, and what's under the water there is the sea or a lake.
   */
  poolsAt(u: number, v: number): boolean;
}

/**
 * A river's course where it lies on the ground: its points (`u`, `v`), and at each how wide its water is either side,
 *  and its level, which its channel's cut under (`rivers.ts`); and a pond's shore.
 */
export type RiverPath = {
  points: readonly (readonly [number, number])[];
  widths: readonly number[];
  levels: readonly number[];
  // A pond's shore round its point (`pondShore`), how far out each way round; none for the rest.
  pond?: readonly number[] | null;
  // Whether it's a mouth, its far end in the sea, opening out as it comes to the coast (`FLARE`).
  mouth?: boolean;
  // Which way it flows (`terrain/flow.ts`): 1 along its points, -1 back along them, 0 (or none given) still.
  flow?: number;
};

// How much of a peak's height is its own, weighted by the square of its weight: the rest is in the blend with its
//  neighbours.
const PEAK_SHARE = 0.65;

/**
 * The relief of land levelled for what fills its square (`ReliefSource#levelledAt`), from its terrain's: gentle swells,
 *  no higher nor rougher than a plain's, so no peak, knoll, dune or pool rises through what stands there, and it joins
 *  no range; blended into its neighbours' at its edges as any square's is.
 */
export const LEVELLED = { base: 0.03, roughness: 0.015 } as const;

export const levelled = (relief: Relief): Relief => ({
  base: Math.min(relief.base, LEVELLED.base),
  roughness: Math.min(relief.roughness, LEVELLED.roughness),
  shape: 'rolling',
});

// A CSS hex colour as linear red, green and blue, for the renderer's lighting.
const linear = (hex: string): [number, number, number] => {
  const channel = (offset: number): number => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;

    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };

  return [channel(1), channel(3), channel(5)];
};

// Land never seen with no land seen near: flat, at sea level, the colour of land never seen, with no surface.
const UNSEEN_COLOUR = linear(unknownTerrain.colour);

const flatUnseen = (): GroundSample => ({
  height: 0,
  colour: [...UNSEEN_COLOUR],
  surfaces: SURFACES.map(() => 0),
  shore: 0,
  lake: 0,
  unseen: true,
});

/**
 * Over how far under the sea's level the land takes the colour and surface of the sea's floor beside it, from all of
 *  it there to none at the sea's level (#1508). Above the sea, the land is its own squares' colour and surface down to
 *  the water, not darkened by the floor's nor sanded by its surface, so a coast isn't a dark band; under it, the floor
 *  carries on from the land, where the sea all but hides it.
 */
export const SEA_FLOOR_FADE = 0.01;

// A river's banks, wet: darker, muddy, and how much of it they take at the water's edge; and over how far they fade out
//  as the land comes down to the sea's level, where the sea's drawn.
const WET_BANK = linear('#3e4630'),
  // And on the inside of a bend, sand (`SAND`): pale, as a desert's, a little greyer for the water it's under.
  SAND_BANK = linear('#b5a47a'),
  SAND_SURFACE = SURFACES.indexOf('sand'),
  WET_SHARE = 0.55,
  WET_FADE = 0.0002;

// A river's course, kept by its ends: how it's drawn and the squares it reaches into, to tell which have changed; and
//  the middle of the square that makes it, on the world's first copy.
type Kept = {
  drawn: string;
  into: number[];
  course: Course;
  u: number;
  v: number;
  // The lowest of the land round each of its points (`rivers`), kept till land it reaches into changes.
  lows: number[];
  // Which way it flows (`terrain/flow.ts`): the square that makes it, the river square it joins, and the water square
  //  it runs into as a mouth, by their places.
  link: Link;
};

// What's kept for each square, read once per refresh: and for a peak, where it stands off the square's middle and how
//  much taller or lower it is than the terrain's, its own, so a range of mountains isn't a grid of cones.
type Square = {
  relief: Relief;
  colour: [number, number, number];
  // Its surface, by its place in `SURFACES`: the sea's floor is sand.
  surface: number;
  // Whether it's water (`isSea`).
  water: boolean;
  // How much of its water is a lake's (`terrain/lakes.ts`): a water square's, all or none; a land square's, as much as
  //  the water squares beside it are; and none where there are none.
  lake: number | null;
  unknown: boolean;
  peak: { u: number; v: number; scale: number };
  // A `knolls` terrain's hills, from its middle (`knollsOf`); none for any other.
  knolls: readonly Knoll[];
  // Whether it's a `pools` terrain built on (`ReliefSource#builtAt`), round which there are no pools (`POOLS`).
  built: boolean;
  // Where a city on it has its quay, by offset (`ReliefSource#quayAt`): its harbour's cut toward it. None elsewhere.
  quay: readonly [number, number] | null;
};

/**
 * A city's harbour (#1467): the land cut down under its quay, so the sea comes in to `water` out from its middle along
 *  the way to its quay's middle, and its docks have room before a ship there, however steep the land it stands on. A
 *  strip `half` either side of that way, the land falling `slope` for each unit out, to no deeper than `floor`, eased
 *  in over `edge` past its sides, from `from` to `to` out, so the town inside its walls stands as it was, and off
 *  again from the quay's middle to `beyond` past it, so a far shore across the water isn't cut. Only where the land's
 *  over `floor`, so the cove runs on through the shallows to meet the sea's bed without a step, and only on the
 *  city's own square and its quay's: the land on another square beside the quay is as it was. On flatter land, whose
 *  sea comes in nearer than `water`, it cuts little more than the shallows.
 */
export const HARBOUR_CUT = {
  water: 0.55,
  slope: 1,
  floor: -0.02,
  half: 0.22,
  edge: 0.1,
  from: 0.4,
  to: 0.48,
  beyond: 0.2,
} as const;

/** How far a peak can stand off its square's middle, and a terrain's colour reach past its edge, in world units. */
export const WANDER = 0.22;

/** How far a range's saddle can stand off the line between its two peaks, either way, in world units. */
export const BEND = 0.12;

/**
 * Land never seen beside land seen (#1393): the seen land carries on under the cloud, as it's blended, rather than
 *  dropping to sea level at the edge as a wall, and so does the sea's floor, under its water. What stands over
 *  `ceiling` is brought down to it, under the cloud (`CLOUD_HEIGHT`, 0.18), smoothly from the edge, wholly by `within`
 *  from it (in world units), where the cloud's whole; and from `flatFrom` to `flat` it all comes down to sea level, as
 *  land seen nowhere near is. `flat` is under the nearest a square comes to one not beside it, on any grid (a hex's,
 *  1/√3), so only squares beside land seen have any.
 */
export const UNDER_CLOUD = {
  ceiling: 0.14,
  within: 0.3,
  flatFrom: 0.4,
  flat: 0.55,
  // Carried on at the sea's level or under it, the land's dry, not wet as the shore; as wet as the land seen from this
  //  far over it, and smoothly between.
  dry: 0.01,
} as const;

// How low a range's saddle is between its peaks, as a share of the lower peak's own height: from `low` to `high`.
const SADDLE = { low: 0.2, high: 0.5 };

// A range's ridge between two neighbouring peaks: its crest runs from one peak (`a`) down to its saddle (`m`) and up
//  to the other (`b`), each point as (`u`, `v`) from the middle of the square that makes it, and how high each stands
//  over the blend, as a peak's own height is. How rough it is, as its peaks are. And a circle round it as far as it
//  reaches (`cu`, `cv`, and its radius squared), past which it's nothing.
type Ridge = {
  au: number;
  av: number;
  ah: number;
  mu: number;
  mv: number;
  mh: number;
  bu: number;
  bv: number;
  bh: number;
  roughness: number;
  cu: number;
  cv: number;
  reach: number;
};

// Half a ridge, at (`pu`, `pv`): from its peak at (`su`, `sv`), `sh` high, to its saddle at (`eu`, `ev`), `eh` high.
//  Its crest falls from the peak and levels out at the saddle; across it, the land falls away by the kernel squared,
//  as a peak's does, so the end past its peak is that peak exactly. `rough` is the noise on it there. Where it doesn't
//  reach, it's nothing, lower than any land.
const halfRidge = (
  pu: number,
  pv: number,
  su: number,
  sv: number,
  sh: number,
  eu: number,
  ev: number,
  eh: number,
  rough: number
): number => {
  const du = eu - su,
    dv = ev - sv,
    length = du * du + dv * dv,
    t =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((pu - su) * du + (pv - sv) * dv) / length)),
    w = weight(distanceOf(pu - su - du * t, pv - sv - dv * t)),
    fall = 1 - t;

  return w === 0
    ? -Infinity
    : w * w * (sh + (eh - sh) * (1 - fall * fall * fall) + rough);
};

// A square's own fraction from 0 to 1, from its co-ordinates, the seed and what it's for.
const chance = (x: number, y: number, seed: number, salt: number): number => {
  let h =
    (Math.imul(x, 374761393) +
      Math.imul(y, 668265263) +
      Math.imul(seed, 2246822519) +
      Math.imul(salt, 3266489917)) |
    0;

  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;

  return (h >>> 0) / 4294967296;
};

/**
 * Where the peak of the square at (`x`, `y`) stands off its middle, within `WANDER` either way, and how much taller or
 *  lower than its terrain's it is, from `seed`: the same every time.
 */
export const peakOf = (
  x: number,
  y: number,
  seed: number
): { u: number; v: number; scale: number } => ({
  u: (chance(x, y, seed, 1) * 2 - 1) * WANDER,
  v: (chance(x, y, seed, 2) * 2 - 1) * WANDER,
  scale: 0.75 + chance(x, y, seed, 3) * 0.5,
});

/**
 * A `knolls` terrain's square (Hills) is a set of hills rather than one (#1511): `fewest` to `most` rounded hills, the
 *  first the biggest. Each reaches out from its top a share of the radius of the circle inside the square's outline
 *  (its `inner`), and stands so high, in world units: so each is wholly inside the square, nothing at its edge, and the
 *  land has no step there, on any grid. Each stands round the square's middle, its top at least `clear` of its reach
 *  from it and past the shelf there (`HILL_SHELF`), narrower where that leaves it less room than its reach, so the
 *  middle's left level between them, as high as the square's own swells: where a unit stands, roads and railroads meet
 *  (`overlay/junctions.ts`) and a river runs, between the hills rather than over or through them.
 */
export const KNOLLS = {
  fewest: 3,
  most: 4,
  bigReach: [0.26, 0.28],
  bigHeight: [0.1, 0.14],
  reach: [0.2, 0.26],
  height: [0.06, 0.1],
  clear: 0.7,
} as const;

/** One of a square's knolls: its top, from the square's middle; how far it reaches from there; and how high it is. */
export type Knoll = { u: number; v: number; reach: number; height: number };

/**
 * Hills that run across squares (#1517), as Civ1's do: where two Hills squares share an edge, a long, low hill lies
 *  across it on a slant, so a block of hills is ridges running one way rather than a set of hills to each square. Each
 *  is a raised cosine over an ellipse round the middle of the edge they share, level along its crest for `crest` of its
 *  length either way: `length` from there along its crest and `width` across it, each a share of the way between the
 *  squares' middles, and `height` high, in world units, from the first to the second of each, seeded from the pair. Its
 *  crest runs `slant` from across (the way down and to the east, as Civ1's), turned no more than `turn` either way by
 *  noise over the world, so it isn't the same everywhere; drawn in where it would come within `clear` of either
 *  square's middle (as a share of its ellipse, so 1 is its edge), so units stand, roads meet and rivers run between
 *  them, as between knolls; and left out where that leaves it under `least` long, or where it runs within `askew` of
 *  the way between them, as it'd lie between them rather than across it. It's there as much as the land round it is
 *  Hills, by the blend's weights: none at `share[0]` or less, so none on a square of anything else, even at a corner
 *  where three of four squares are Hills; all of it from `share[1]`. So the land beside a block of hills is never
 *  lifted. And on a square with a ridge across one of its own edges, as much as one's there, its own knolls (`KNOLLS`)
 *  are lower, by up to `knolls` of their height, so a block of hills reads as its ridges, with a few low knolls
 *  between; a square with none keeps its knolls as they are.
 */
/**
 * The shelf at a Hills square's middle, where a unit stands (#1517): its knolls and the ridges through it lift none of
 *  the land within `from` of its middle, a little past the stand's reach (`STAND_REACH`, 0.2) so the land as it's drawn
 *  (a mesh about 0.125 apart, whose triangles under the stand's rim reach a little past it) is nearly level under it,
 *  rising smoothly to their full height by `to`, inside every grid's square (whose nearest edge is 0.5 from its
 *  middle), so there's no step at its edge.
 */
export const HILL_SHELF = { from: 0.24, to: 0.36 } as const;

/**
 * An ice sheet (#1366): an `ice` terrain's land, Arctic's and Glacier's, raised `lift` over the land round it as a
 *  sheet, as much as the land round a point is an ice sheet's by the blend's weights, from none at `share[0]` to all of
 *  it at `share[1]`, so it rises over a neighbouring tundra's land in a slope. And none where the land would be at the
 *  water's level, all of it `edge[1]` over it, so where it meets the sea or a lake it breaks off in a cliff, of ice
 *  rather than rock (`terrain/cover.ts`' `iceFace`).
 */
export const ICE = {
  lift: 0.16,
  share: [0.1, 1],
  edge: [0, 0.005],
} as const;

/**
 * A desert's dunes (#1366): long crests across the way the wind blows (`towards`, radians round from east towards
 *  south, as `wind.ts`'s `WIND.towards`), about `apart` apart, fitted to a whole number across the world each way it
 *  repeats, so they meet themselves where it wraps. Each rises gently on the side the wind comes from, `windward` of
 *  the way from one trough to the next, and falls steeply on the other. They bend, their crests pushed along the wind
 *  by up to `bend` of the way between them by a noise in cells `bendCell` across; and they're more or less, from
 *  `least` of them to all, by another in cells `patchCell` across, so a desert's in fields of them rather than one even
 *  pattern. They're the desert's own, so they run on across its squares and fade out into its neighbours' land as its
 *  share of each point does; and they level out round each square's middle (`level`).
 */
export const DUNES = {
  towards: 0.35,
  apart: 0.85,
  windward: 0.7,
  bend: 0.6,
  bendCell: 1.4,
  least: 0.35,
  patchCell: 2.5,
  // Level within the first of these of the middle of the square a point's in, whichever square's dunes they are, and
  //  wholly dunes past the second, so what stands there stands level: past a unit's stand (`STAND_REACH`, 0.2) by
  //  about a step of the land's mesh (0.125), as the mesh's triangles under the stand's rim reach that far.
  level: [0.3, 0.45],
} as const;

/**
 * The dunes' noise (`DUNES`) on a world repeating every `period`, from `seed`: from 0 in a trough to 1 on a crest,
 *  where there's all of them; never below 0, so a desert's dunes rise from its level and never dip under the sea's.
 */
export const dunesOf = (
  period: { u: number | null; v: number | null },
  seed: number
): Noise => {
  const fitted = (wave: number, span: number | null): number =>
      span === null
        ? wave
        : (Math.round((wave * span) / (Math.PI * 2)) * Math.PI * 2) / span,
    across = fitted(
      (Math.cos(DUNES.towards) * Math.PI * 2) / DUNES.apart,
      period.u
    ),
    down = fitted(
      (Math.sin(DUNES.towards) * Math.PI * 2) / DUNES.apart,
      period.v
    ),
    bending = periodicNoise({ cell: DUNES.bendCell, period, seed: seed + 10 }),
    patches = periodicNoise({ cell: DUNES.patchCell, period, seed: seed + 11 });

  return (u, v) => {
    const along =
        (across * u + down * v) / (Math.PI * 2) + bending(u, v) * DUNES.bend,
      through = along - Math.floor(along),
      // Up its gentle side, then down its steep one, rounded at both.
      rise =
        through < DUNES.windward
          ? smooth(0, DUNES.windward, through)
          : 1 - smooth(DUNES.windward, 1, through),
      how = DUNES.least + (1 - DUNES.least) * smooth(-0.4, 0.4, patches(u, v));

    return rise * how;
  };
};

/**
 * A swamp's pools (#1366): a `pools` terrain's land dips as much as `depth` under its own level where noise of about
 *  `cell` across (a second, of `wobble` that, roughening its shores) is over `noise[0]`, all of it from `noise[1]`, so
 *  there's open water, a lake's (`terrain/lakes.ts`), in patches between the reeds. Fewer towards the swamp's edge:
 *  none where `share[0]` or less of the land round it is a `pools` terrain's, by the blend's weights, as at its edge
 *  with any other land, all of it from `share[1]`. Only on a `pools` terrain's own squares seen and not built on
 *  (`ReliefSource#builtAt`): none on any other land, nor on one built on, so a city or a fort stands on dry land, nor
 *  on one never seen; rising from none at the edge of any such square beside it to all of it `dry` from it, so there's
 *  no step, and no pool's cut off at its tile's edge. None within `kept[0]` of the middle of a square of water, all of
 *  it from `kept[1]`, so a swamp's coast shelves gently into the sea's water or a lake's, its pools inland. And none
 *  within `level[0]` of a square's middle, all of it from `level[1]`, so a unit's stand (`STAND_REACH`, 0.2) is on dry
 *  land, past it by about a step of the land's mesh (0.125), as its triangles under the stand's rim reach that far.
 *  Each of these limits shrinks the pools towards it, raising the noise they need by up to `shrink`, more than any
 *  reaches over `noise[0]`, rather than making them shallower, so even the smallest has a steep shore, not a scrap of
 *  water barely under the surface. Its water's wholly a lake's from `lake` of a pool, so even its shallowest edge is.
 */
export const POOLS = {
  cell: 0.6,
  wobble: 0.4,
  noise: [-0.08, 0.12],
  depth: 0.07,
  share: [0.3, 0.6],
  kept: [0.9, 1.15],
  dry: 0.25,
  shrink: 1,
  level: [0.28, 0.42],
  lake: 0.08,
} as const;

export const HILL_RIDGES = {
  length: [0.4, 0.75],
  width: [0.18, 0.3],
  height: [0.12, 0.22],
  slant: Math.PI / 4,
  turn: Math.PI / 6,
  // Turned up to `wiggle` either way from the slant, and moved along its edge up to `shift` of the way between the
  //  middles either way, by noise over the world, so neighbouring pieces turn and move alike and a ridge wanders as it
  //  runs on, still joined; and left out `gaps` of the time, so now and then it breaks.
  wiggle: Math.PI / 7,
  shift: 0.18,
  gaps: 0.06,
  // Now and then (`spurs` of the edges with a ridge) a shorter, lower spur across the same edge, turned `spurTurn`
  //  from the ridge's slant, so ridges branch.
  spurs: 0.2,
  spurTurn: Math.PI / 2,
  spurLength: [0.3, 0.5],
  spurHeight: [0.08, 0.14],
  clear: 1.15,
  least: 0.3,
  askew: Math.PI / 6,
  share: [0.8, 0.95],
  knolls: 0.75,
  crest: 0.4,
} as const;

/**
 * A ridge across the edge between two Hills squares (`HILL_RIDGES`): the middle of the edge from the middle of the
 *  square that makes it (`mu`, `mv`); the way its crest runs (`du`, `dv`, a unit); how far it reaches along it and
 *  across; and how high it is.
 */
export type HillRidge = {
  mu: number;
  mv: number;
  du: number;
  dv: number;
  length: number;
  width: number;
  height: number;
};

/**
 * How high a `HillRidge` lifts the land at (`pu`, `pv`), from the middle of the square that makes it: smoothly from
 *  nothing at the edge of its ellipse to its height along the middle of its crest (a raised cosine).
 */
export const hillRidgeHeight = (
  { mu, mv, du, dv, length, width, height }: HillRidge,
  pu: number,
  pv: number
): number => {
  const ou = pu - mu,
    ov = pv - mv,
    // Along its crest, level for its middle `HILL_RIDGES.crest` either way, so the pieces of a ridge across a block of
    //  hills join with no more than a gentle saddle between them.
    along = Math.max(
      0,
      (Math.abs(ou * du + ov * dv) / length - HILL_RIDGES.crest) /
        (1 - HILL_RIDGES.crest)
    ),
    across = (ov * du - ou * dv) / width,
    out = distanceOf(along, across);

  return out < 1 ? (height * (1 + Math.cos(Math.PI * out))) / 2 : 0;
};

/**
 * The ridge across the edge between the square at (`x`, `y`), whose middle's at (`cu`, `cv`), and its neighbour, whose
 *  middle's (`bu`, `bv`) from its own, from `seed`, as it lies on the slant `angle` (`HILL_RIDGES`), or where it's a
 *  `spur`, across it; or null where that runs too near the way between the middles, or it'd be too short to clear
 *  them. Then `moved` along the edge and turned by `wiggle`, though never so far it runs nearer that way.
 */
export const hillRidgeOf = (
  x: number,
  y: number,
  salt: number,
  seed: number,
  bu: number,
  bv: number,
  angle: number,
  spur = false,
  // How far it's moved along the edge, from -1 to 1 of `HILL_RIDGES.shift`; and turned.
  moved = 0,
  wiggle = 0
): HillRidge | null => {
  const between = (range: readonly [number, number], at: number): number =>
      range[0] + (range[1] - range[0]) * chance(x, y, seed, salt + at),
    either = (most: number, at: number): number =>
      (chance(x, y, seed, salt + at) * 2 - 1) * most,
    apart = distanceOf(bu, bv),
    // A spur's turned a little more its own way.
    slant =
      angle + (spur ? HILL_RIDGES.spurTurn + either(HILL_RIDGES.wiggle, 0) : 0),
    // How far it's turned from the way between the middles, either way (a half turn round, as a ridge is the same turned
    //  a half turn), from it slanting; and wiggled, but no nearer than `askew`. A wiggle's less than twice `askew`, so
    //  one into that band from either side is turned back out to the side it came from, its slant's.
    way = Math.atan2(bv, bu),
    from = (turn: number): number =>
      ((((turn - way) % Math.PI) + Math.PI * 1.5) % Math.PI) - Math.PI / 2,
    slanted = from(slant),
    wiggled = from(slant + wiggle),
    turned =
      way +
      (Math.abs(wiggled) >= HILL_RIDGES.askew
        ? wiggled
        : Math.sign(slanted) * HILL_RIDGES.askew),
    du = Math.cos(turned),
    dv = Math.sin(turned),
    width = apart * between(HILL_RIDGES.width, 1),
    // Its middle: the edge's, moved along the edge.
    shift = moved * HILL_RIDGES.shift * apart,
    mu = bu / 2 - (bv / apart) * shift,
    mv = bv / 2 + (bu / apart) * shift,
    // As long as leaves each middle `clear` out of its ellipse, with its level crest.
    length = [
      [0, 0],
      [bu, bv],
    ].reduce((longest, [pu, pv]) => {
      const ou = pu! - mu,
        ov = pv! - mv,
        along = Math.abs(ou * du + ov * dv),
        across = Math.abs(ov * du - ou * dv),
        room = HILL_RIDGES.clear ** 2 - (across / width) ** 2;

      return room <= 0
        ? longest
        : Math.min(
            longest,
            along /
              (HILL_RIDGES.crest + (1 - HILL_RIDGES.crest) * Math.sqrt(room))
          );
    }, apart * between(spur ? HILL_RIDGES.spurLength : HILL_RIDGES.length, 2)),
    // How far from the way between the middles it runs, at the edge, as it slants.
    askew = Math.abs(Math.sin(slanted));

  return askew < Math.sin(HILL_RIDGES.askew) ||
    length < apart * HILL_RIDGES.least
    ? null
    : {
        mu,
        mv,
        du,
        dv,
        length,
        width,
        height: between(spur ? HILL_RIDGES.spurHeight : HILL_RIDGES.height, 3),
      };
};

/**
 * The knolls of the square at (`x`, `y`), from `seed`, inside a circle `inner` across from its middle: each its own
 *  size, round the middle, the same every time.
 */
export const knollsOf = (
  x: number,
  y: number,
  seed: number,
  inner: number
): Knoll[] => {
  const count =
      KNOLLS.fewest +
      Math.floor(chance(x, y, seed, 20) * (KNOLLS.most - KNOLLS.fewest + 1)),
    turn = chance(x, y, seed, 21) * Math.PI * 2,
    between = (range: readonly [number, number], salt: number): number =>
      range[0] + (range[1] - range[0]) * chance(x, y, seed, salt);

  return Array.from({ length: Math.min(count, KNOLLS.most) }, (_, at) => {
    const big = at === 0,
      wide = inner * between(big ? KNOLLS.bigReach : KNOLLS.reach, 22 + at * 4),
      height = between(big ? KNOLLS.bigHeight : KNOLLS.height, 23 + at * 4),
      // Its top at least `clear` of its reach from the middle, and past the shelf (`HILL_SHELF`), so it stands whole
      //  beside it; and no further than leaves it wholly inside, narrower where that's less than its reach.
      least = Math.max(wide * KNOLLS.clear, HILL_SHELF.to),
      reach = Math.max(0, Math.min(wide, inner - least)),
      out =
        least +
        Math.max(0, inner - reach - least) * chance(x, y, seed, 24 + at * 4),
      angle =
        turn +
        (at * Math.PI * 2) / count +
        (chance(x, y, seed, 25 + at * 4) - 0.5) * (Math.PI / count);

    return {
      u: Math.cos(angle) * out,
      v: Math.sin(angle) * out,
      reach,
      height,
    };
  });
};

/**
 * How high a square's `knolls` lift the land at (`pu`, `pv`) from its middle: the highest of them there, each smoothly
 *  from nothing at its reach to its height at its top (a raised cosine), so where two meet there's a crease between.
 */
export const knollHeight = (
  knolls: readonly Knoll[],
  pu: number,
  pv: number
): number => {
  let top = 0;

  for (const { u, v, reach, height } of knolls) {
    const distance = distanceOf(pu - u, pv - v);

    if (distance < reach) {
      top = Math.max(
        top,
        (height * (1 + Math.cos((Math.PI * distance) / reach))) / 2
      );
    }
  }

  return top;
};

export const createRelief = ({
  layout,
  ranges: joined = true,
  hillRidges: hillsJoined = true,
  seed = 1,
  source,
}: {
  layout: GroundLayout;
  // Whether neighbouring peaks are joined into ranges: they are, unless asked not to (for the tests to compare).
  ranges?: boolean;
  // Whether Hills squares that share an edge have a ridge across it (`HILL_RIDGES`): they do, unless asked not to (for
  //  the tests to compare).
  hillRidges?: boolean;
  seed?: number;
  source: ReliefSource;
}): ReliefMap => {
  const { width, height, wrapsY } = source,
    wrapsX = source.wrapsX ?? true,
    period = layout.period(),
    rolling = fractalNoise([
      periodicNoise({ cell: 0.7, period, seed }),
      periodicNoise({ cell: 0.35, period, seed: seed + 1 }),
      periodicNoise({ cell: 0.17, period, seed: seed + 2 }),
    ]),
    ridges = fractalNoise([
      periodicNoise({ cell: 0.45, period, seed: seed + 3 }),
      periodicNoise({ cell: 0.22, period, seed: seed + 4 }),
    ]),
    // A crest where the noise crosses 0, from -1 between them to 1 on them.
    ridged: Noise = (u, v) => 1 - 2 * Math.abs(ridges(u, v)),
    // How far a point's colour is taken from, across and down, so terrains' edges wander rather than run straight.
    wanderU = periodicNoise({ cell: 0.8, period, seed: seed + 5 }),
    wanderV = periodicNoise({ cell: 0.8, period, seed: seed + 6 }),
    // Which way hills' ridges turn from their slant (`HILL_RIDGES`), slowly over the world; and more quickly, a little,
    //  and how far they're moved along their edges, so they wander.
    hillTurn = periodicNoise({ cell: 3, period, seed: seed + 7 }),
    hillWiggle = periodicNoise({ cell: 1.3, period, seed: seed + 8 }),
    hillShift = periodicNoise({ cell: 1.7, period, seed: seed + 9 }),
    // The dunes' crests (`DUNES`): which way they bend, and how much of them there is, over the world.
    dunes = dunesOf(period, seed),
    // Where a swamp's pools are (`POOLS`).
    pools = fractalNoise([
      periodicNoise({ cell: POOLS.cell, period, seed: seed + 12 }),
      periodicNoise({
        cell: POOLS.cell * POOLS.wobble,
        period,
        seed: seed + 13,
      }),
    ]),
    // Which noise each shape rides on. Noise depends on the point alone, not the square, so each is taken once a point.
    noiseFor: {
      [shape in ReliefShape]: 'rolling' | 'ridged' | 'dunes' | null;
    } = {
      flat: null,
      rolling: 'rolling',
      ridged: 'ridged',
      peaked: 'ridged',
      knolls: 'rolling',
      dunes: 'dunes',
      pools: null,
      ice: 'rolling',
    };

  // Every square's terrain, by its index on the world, and what it was read as, to tell which have changed since. And
  //  the ridges of the ranges that reach into each square, for its points to take, and where the middle of the square
  //  each was made by is from its own (`u`, `v` by turns).
  let squares: Square[] = [],
    read: string[] = [],
    riversBuilt: boolean[] = [],
    ridgesIn: Ridge[][] = [],
    madeFrom: number[][] = [],
    // Which squares a range joins: peaks seen, on land.
    ranged: boolean[] = [],
    // The hills' ridges across their edges that reach into each square, and where the middle of the square each was
    //  made by is from its own, as with ranges (`HILL_RIDGES`); and which squares are Hills seen, on land.
    hillRidgesIn: HillRidge[][] = [],
    hillsFrom: number[][] = [],
    // Which squares have a hills' ridge of their own, across one of their edges: their knolls are lower.
    hillRidged: boolean[] = [],
    hilled: boolean[] = [],
    // Which squares are a lake's (`terrain/lakes.ts`).
    lakes: boolean[] = [],
    // Which squares never seen have a square seen beside them, across an edge or a corner: those whose land carries on
    //  what's seen. No point of any other is within `UNDER_CLOUD.flat` of land seen, on any grid (the relief suite
    //  checks), so any other is flat.
    frontier: boolean[] = [],
    // The rivers' courses that reach into each square, and where the middle of the square each was made by is from its
    //  own, as with ranges; and each course, by its ends, as it's drawn and the squares it reaches into, to tell which
    //  have changed.
    riversIn: Course[][] = [],
    riversFrom: number[][] = [],
    coursesBy = new Map<string, Kept>(),
    // Which way each course flows, by its key (`terrain/flow.ts`).
    flows = new Map<string, -1 | 0 | 1>(),
    // And by the course itself, for the squares it reaches into, gathered from those when first asked after either's
    //  changed.
    flowsByCourse: Map<Course, -1 | 0 | 1> | null = null;

  const index = (x: number, y: number): number | null => {
    // Most squares asked for are on the world as they are: no wrapping to work out, which every point of the land asks.
    if (x >= 0 && x < width && y >= 0 && y < height) {
      return y * width + x;
    }

    // Past an edge of a world that doesn't go round that way: no tile.
    if (
      (!wrapsY && (y < 0 || y >= height)) ||
      (!wrapsX && (x < 0 || x >= width))
    ) {
      return null;
    }

    const wrappedX = ((x % width) + width) % width;

    const wrappedY = ((y % height) + height) % height;

    return wrappedY * width + wrappedX;
  };

  // Each square's neighbours, by their indices on the world, as the topology has them: worked out once, as the lakes
  //  are walked and their shores weighed on every full refresh (#1533).
  let neighbourIndices: (readonly number[])[] | null = null;

  const neighboursOf = (at: number): readonly number[] => {
    if (neighbourIndices === null) {
      neighbourIndices = Array.from({ length: width * height }, (_, square) =>
        source
          .neighbours(square % width, Math.floor(square / width))
          .map(([x, y]) => index(x, y))
          .filter((there): there is number => there !== null)
      );
    }

    return neighbourIndices[at]!;
  };

  // How far each square is from land, in steps, walking out from every square of land at once: as far as the sea's
  //  floor goes on falling, past which every square is as deep.
  const distancesFromLand = (land: boolean[]): number[] => {
    const distance = new Array<number>(width * height).fill(Infinity),
      queue: [number, number][] = [];

    land.forEach((isLand, at) => {
      if (isLand) {
        distance[at] = 0;
        queue.push([at % width, Math.floor(at / width)]);
      }
    });

    for (const [x, y] of queue) {
      const here = distance[y * width + x] ?? Infinity;

      if (here >= seaFloor.reach) {
        continue;
      }

      source.neighbours(x, y).forEach(([nx, ny]) => {
        const at = ny * width + nx;

        if ((distance[at] ?? Infinity) > here + 1) {
          distance[at] = here + 1;
          queue.push([nx, ny]);
        }
      });
    }

    return distance;
  };

  // What the square at (`x`, `y`) is read as: its terrain's name, whether it's water, and whether it has a river.
  // Whether the square at (`x`, `y`), named `name`, is a `pools` terrain built on, which has none (`POOLS`).
  const builtPools = (x: number, y: number, name: string): boolean =>
    terrainEntry(name).relief.shape === 'pools' &&
    source.builtAt?.(x, y) === true;

  const readAs = (x: number, y: number): string => {
    const name = source.terrainAt(x, y);

    return name === 'Unknown'
      ? name
      : `${name}${source.waterAt(x, y) ? ' water' : ''}${
          // Built on, or not, where it's a swamp's: only there, as its pools are drawn in.
          builtPools(x, y, name) ? ' built' : ''
        }${
          // Levelled, or not, for what fills it, on land.
          !source.waterAt(x, y) && source.levelledAt?.(x, y) === true
            ? ' levelled'
            : ''
        }${
          // A city's quay, where its harbour's cut.
          (() => {
            const quay = source.quayAt?.(x, y) ?? null;

            return quay === null ? '' : ` quay ${quay.join(',')}`;
          })()
        }${source.riverAt?.(x, y) === true ? ' river' : ''}`;
  };

  // Whether the tile at (`x`, `y`) is a river's, built on: a pond, or a spring, only where it's not. Anywhere on a
  //  river, as where its network's joined as a tree (`joins.ts`), a tile with rivers either side can be one's end.
  //  Apart from what it's read as, as its land's only changed where there was a pond or a spring, or is one now.
  const builtRiver = (x: number, y: number): boolean =>
    source.terrainAt(x, y) !== 'Unknown' &&
    source.riverAt?.(x, y) === true &&
    source.builtAt?.(x, y) === true;

  const refresh = (
    released?: readonly (readonly [number, number])[]
  ): [number, number][] => {
    // Only these may have changed: none has, so nothing's to read again.
    if (
      released !== undefined &&
      read.length > 0 &&
      released.every(([x, y]) => {
        const at = index(x, y);

        return (
          at === null ||
          (read[at] === readAs(x, y) && riversBuilt[at] === builtRiver(x, y))
        );
      })
    ) {
      return [];
    }

    const names: string[] = [],
      water: boolean[] = [],
      entries: TerrainEntry[] = [],
      now: string[] = [],
      nowBuilt: boolean[] = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const name = source.terrainAt(x, y);

        names.push(name);
        water.push(name !== 'Unknown' && source.waterAt(x, y));
        entries.push(terrainEntry(name));
        now.push(readAs(x, y));
        nowBuilt.push(builtRiver(x, y));
      }
    }

    const distance = distancesFromLand(
        names.map((name, at) => name !== 'Unknown' && !water[at])
      ),
      // A square seen can make a lake of water some way off, or the sea of one, which hasn't changed itself, but whose
      //  water and shore have: so each of those is changed too.
      lake = lakesOf(
        water,
        names.map((name) => name === 'Unknown'),
        neighboursOf,
        // The world's poles, where it doesn't wrap over them, and its sides, where it doesn't go round.
        (at) =>
          (!wrapsY && (at < width || at >= (height - 1) * width)) ||
          (!wrapsX && (at % width === 0 || at % width === width - 1))
      ),
      changed: [number, number][] = [];

    now.forEach((was, at) => {
      if (read[at] !== was || (lakes[at] ?? false) !== lake[at]) {
        changed.push([at % width, Math.floor(at / width)]);
      }
    });

    // A river's tile built on, or cleared: its rivers looked at again, below, and only those whose pond or spring has
    //  come or gone taken as changed.
    const rebuilt = nowBuilt.some((is, at) => is !== riversBuilt[at]);

    read = now;
    riversBuilt = nowBuilt;
    lakes = lake;

    // How much of the water beside the land at `at` is a lake's, if there's any: none to weigh where there's no lake
    //  anywhere (a lake's share is then none wherever it's blended), nor on land unseen, which isn't blended.
    const anyLake = lake.includes(true),
      besideLake = (at: number, unseen: boolean): number | null => {
        if (!anyLake || unseen) {
          return null;
        }

        let beside = 0,
          laked = 0;

        neighboursOf(at).forEach((there) => {
          if (water[there] === true) {
            beside++;
            laked += lake[there] === true ? 1 : 0;
          }
        });

        return beside > 0 ? laked / beside : null;
      };

    squares = entries.map((entry, at) => {
      const unknown = entry === unknownTerrain,
        x = at % width,
        y = Math.floor(at / width),
        peak = peakOf(x, y, seed);

      if (!water[at]) {
        const flat = !unknown && source.levelledAt?.(x, y) === true,
          relief = flat ? levelled(entry.relief) : entry.relief;

        return {
          relief,
          colour: linear(entry.colour),
          surface: SURFACES.indexOf(entry.surface),
          water: false,
          lake: besideLake(at, unknown),
          unknown,
          peak,
          knolls:
            relief.shape === 'knolls'
              ? knollsOf(x, y, seed, insides[y & 1] ?? 0)
              : [],
          built: !unknown && !flat && builtPools(x, y, names[at] ?? ''),
          quay: unknown ? null : source.quayAt?.(x, y) ?? null,
        };
      }

      // The sea's floor, from shallow at the shore to deep `reach` squares out; a lake's, deeper than that beside its
      //  shore, and as deep as the sea's further out (`LAKE_FLOOR`).
      const out = Math.min(distance[at] ?? Infinity, seaFloor.reach),
        sea =
          seaFloor.shore +
          ((seaFloor.deep - seaFloor.shore) * Math.max(0, out - 1)) /
            Math.max(1, seaFloor.reach - 1),
        depth = lake[at] ? Math.min(LAKE_FLOOR, sea) : sea;

      return {
        relief: { ...entry.relief, base: depth },
        colour: linear(entry.colour),
        surface: SURFACES.indexOf('sand'),
        water: true,
        lake: lake[at] === true ? 1 : 0,
        unknown,
        peak,
        knolls: [],
        built: false,
        quay: null,
      };
    });

    // The squares whose land has changed: those whose terrain has, and the peaks a range joins to one of them, or did,
    //  whose ridge to it has come or gone.
    const was = ranged,
      reshaped = new Map<string, [number, number]>(
        changed.map(([x, y]) => [`${x},${y}`, [x, y]])
      );

    ranged = squares.map(
      ({ relief, unknown }, at) =>
        !unknown && !water[at] && relief.shape === 'peaked'
    );

    const wasHilled = hilled;

    hilled = squares.map(
      ({ relief, unknown }, at) =>
        !unknown && !water[at] && relief.shape === 'knolls'
    );
    frontier = squares.map(
      ({ unknown }, at) =>
        unknown &&
        source.neighbours(at % width, Math.floor(at / width)).some(([x, y]) => {
          const there = index(x, y);

          return there !== null && squares[there]?.unknown === false;
        })
    );

    // The ranges made again only when a square they join has changed, or one now joins them: a square of sea or plain
    //  newly seen, the most common change, leaves them as they are.
    if (
      changed.some(([x, y]) => {
        const at = y * width + x;

        return ranged[at] === true || was[at] === true;
      })
    ) {
      [ridgesIn, madeFrom] = ranges();
    }

    // The hills' ridges, likewise, and the Hills beside each square that's changed that is or was Hills, whose ridge
    //  to it has come or gone.
    const hillsChanged = changed.filter(([x, y]) => {
      const at = y * width + x;

      return hilled[at] === true || wasHilled[at] === true;
    });

    if (hillsChanged.length > 0) {
      [hillRidgesIn, hillsFrom, hillRidged] = hillRidges();
    }

    hillsChanged.forEach(([x, y]) =>
      (source.edgeNeighbours?.(x, y) ?? []).forEach(([nx, ny]) => {
        const there = index(nx, ny);

        if (there !== null && hilled[there] === true) {
          reshaped.set(`${nx},${ny}`, [nx, ny]);
        }
      })
    );

    changed.forEach(([x, y]) => {
      const at = y * width + x;

      if (ranged[at] !== true && was[at] !== true) {
        return;
      }

      source.neighbours(x, y).forEach(([nx, ny]) => {
        const there = index(nx, ny);

        // One that's no longer ranged has changed itself.
        if (there !== null && ranged[there] === true) {
          reshaped.set(`${nx},${ny}`, [nx, ny]);
        }
      });
    });

    // The rivers made again, now the land's as it is, and every square a river that's changed reaches into, or did.
    //  The land round a course is looked at again only where it may have changed: within a few steps of a square
    //  whose land has, as far as the sea's floor's walk, as land that comes or goes deepens or shallows the sea that
    //  far out, which the land at the shore is blended from.
    if (changed.length > 0 || rebuilt) {
      const old = coursesBy,
        stale = new Set<number>(),
        walked: [number, number, number][] = [...reshaped.values()].map(
          ([x, y]) => [x, y, 0]
        );

      for (const [x, y, out] of walked) {
        const at = index(x, y);

        if (at === null || stale.has(at)) {
          continue;
        }

        stale.add(at);

        if (out <= seaFloor.reach) {
          source
            .neighbours(x, y)
            .forEach(([nx, ny]) => walked.push([nx, ny, out + 1]));
        }
      }

      [riversIn, riversFrom, coursesBy] = rivers(water, old, stale);
      flowsByCourse = null;

      new Set([...old.keys(), ...coursesBy.keys()]).forEach((key) => {
        const before = old.get(key),
          after = coursesBy.get(key);

        if (
          before !== undefined &&
          after !== undefined &&
          before.drawn === after.drawn
        ) {
          return;
        }

        [...(before?.into ?? []), ...(after?.into ?? [])].forEach((at) =>
          reshaped.set(`${at % width},${Math.floor(at / width)}`, [
            at % width,
            Math.floor(at / width),
          ])
        );
      });

      // Which way each flows, worked out again over every river, as a mouth seen, or a lake joined to the sea, can turn
      //  a river round far from what's changed: the squares each that's turned reaches into have changed too, as its
      //  water's laid again.
      const was = flows;

      flowsByCourse = null;
      flows = flowsOf(
        [...coursesBy.values()].map(({ link }) => link),
        (at) => lakes[at] ?? false
      );

      coursesBy.forEach(({ into, link: { key } }) => {
        if ((was.get(key) ?? 0) !== flows.get(key)) {
          into.forEach((at) =>
            reshaped.set(`${at % width},${Math.floor(at / width)}`, [
              at % width,
              Math.floor(at / width),
            ])
          );
        }
      });

      // Where each river rises, a spring (`SPRING`, #1590): at a square only one course meets, a river's end, which
      //  flows away from it; of a river that meets the sea or a lake somewhere, as one that meets neither drains to its
      //  lowest square only for want of knowing where it goes, and which end that is can change as the land's found;
      //  with every square beside it seen, so it's not a river running on into the unknown, and a spring doesn't come
      //  and go as the world's found; and nothing built on it, as a pond's. Worked out again over every river, as their
      //  flows are, and the squares a course whose spring has come or gone reaches into have changed too.
      const meeting = new Map<
          number,
          [course: Course, end: number, rises: boolean][]
        >(),
        meets = (
          at: number,
          course: Course,
          end: number,
          rises: boolean
        ): void => {
          meeting.set(at, [...(meeting.get(at) ?? []), [course, end, rises]]);
        },
        // Each river square's network, by one square of it, and the networks that meet water.
        network = new Map<number, number>(),
        networkOf = (at: number): number => {
          let root = at;

          while ((network.get(root) ?? root) !== root) {
            root = network.get(root)!;
          }

          // Every square on the way there joined straight to it, so a long river's walked once.
          for (let on = at; on !== root; ) {
            const next = network.get(on) ?? root;

            network.set(on, root);
            on = next;
          }

          return root;
        },
        drained = new Set<number>();

      coursesBy.forEach(({ link: { from, to } }) => {
        if (to !== null) {
          network.set(networkOf(from), networkOf(to));
        }
      });
      coursesBy.forEach(({ course, link: { key, from, to, water: into } }) => {
        const flow = flows.get(key) ?? 0;

        if (into !== null) {
          drained.add(networkOf(from));
        }

        // A pool or a pond is no river's end; a mouth's no river's end to rise at, though its first may be one nothing
        //  else meets (`Course#lone`).
        meets(
          from,
          course,
          to === null && into === null ? -1 : 0,
          to !== null && into === null && flow === 1
        );

        if (to !== null) {
          meets(to, course, STEPS, flow === -1);
        }
      });

      meeting.forEach((courses, at) => {
        const [[course, end, rises]] = courses as [[Course, number, boolean]],
          x = at % width,
          y = Math.floor(at / width);

        // A river's end that nothing else meets narrows to it (`TAPER`, #2275), with every square beside it seen, so
        //  it's not a river running on into the unknown.
        if (
          courses.length === 1 &&
          end >= 0 &&
          (source.edgeNeighbours?.(x, y) ?? []).every(([nx, ny]) => {
            const there = index(nx, ny);

            return there === null || squares[there]?.unknown !== true;
          })
        ) {
          course.lone = [...course.lone, end];

          if (
            rises &&
            drained.has(networkOf(at)) &&
            source.builtAt?.(x, y) !== true
          ) {
            course.spring = end;
          }
        }
      });

      coursesBy.forEach(({ course, into, link: { key } }) => {
        const before = old.get(key);

        // One newly made, or made again, has had its squares taken as changed already, by how it's drawn.
        if (
          before !== undefined &&
          (before.course.spring !== course.spring ||
            before.course.lone.join() !== course.lone.join())
        ) {
          into.forEach((at) =>
            reshaped.set(`${at % width},${Math.floor(at / width)}`, [
              at % width,
              Math.floor(at / width),
            ])
          );
        }
      });
    }

    return [...reshaped.values()];
  };

  // How far a square's furthest corner is from its middle, on a row of each parity.
  const cornerOf = (parity: number): number => {
    const [cu, cv] = layout.centre(0, parity);

    return Math.max(
      ...layout.outline(0, parity).map(([u, v]) => distanceOf(u - cu, v - cv))
    );
  };

  // The offsets from a square, by its row's parity, of every square whose middle is within `radius` of its middle.
  const offsetsWithin = (
    parity: number,
    radius: number
  ): [number, number][] => {
    const [cu, cv] = layout.centre(0, parity),
      found: [number, number][] = [];

    for (let dy = -8; dy <= 8; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const [u, v] = layout.centre(dx, parity + dy);

        if (distanceOf(u - cu, v - cv) < radius + 1e-9) {
          found.push([dx, dy]);
        }
      }
    }

    return found;
  };

  // The ways from the square at (`x`, `y`) to its neighbour at (`nx`, `ny`) on the world: to the copy of it whose
  //  middle is nearest, across the world's seam or over its poles if that's nearer, or to each that's as near (on a
  //  world two squares across, or down). By its middle, not its index: on the staggered and hex grids, a row's
  //  neighbours lie half a step aside.
  const stepsTo = (
    x: number,
    y: number,
    nx: number,
    ny: number
  ): [number, number][] => {
    // On a world six squares or more each way it wraps, a neighbour's nearest copy is the nearest by its index: it's
    //  a step or two away one way, and four or more the other.
    if ((!wrapsX || width >= 6) && (!wrapsY || height >= 6)) {
      const nearest = (delta: number, period: number): number => {
          const ahead = ((delta % period) + period) % period;

          return ahead * 2 < period ? ahead : ahead - period;
        },
        dx = wrapsX ? nearest(nx - x, width) : nx - x,
        dy = wrapsY ? nearest(ny - y, height) : ny - y;

      return dx === 0 && dy === 0 ? [] : [[dx, dy]];
    }

    // Each copy's way, one the near side of the world, one the far; and, level with it, the next either side, which on
    //  a world one tile across are as near a row up as it is, or the tile's own, beside itself (#1226).
    const copies = (delta: number, period: number): number[] => {
        const ahead = ((delta % period) + period) % period;

        return ahead === 0 ? [0, period, -period] : [ahead, ahead - period];
      },
      [cu, cv] = layout.centre(x, y),
      ways = (wrapsX ? copies(nx - x, width) : [nx - x]).flatMap((dx) =>
        (wrapsY ? copies(ny - y, height) : [ny - y]).flatMap(
          (dy): [number, number, number][] => {
            if (dx === 0 && dy === 0) {
              return [];
            }

            const [u, v] = layout.centre(x + dx, y + dy);

            return [[dx, dy, distanceOf(u - cu, v - cv)]];
          }
        )
      ),
      nearest = Math.min(...ways.map(([, , away]) => away));

    return ways
      .filter(([, , away]) => away <= nearest + 1e-9)
      .map(([dx, dy]) => [dx, dy]);
  };

  // How far a square's furthest neighbour's middle is from its own, on a row of either parity.
  const furthest = Math.max(
    ...[0, 1].flatMap((parity) => {
      const [cu, cv] = layout.centre(0, parity);

      return source.neighbours(0, parity).flatMap(([nx, ny]) =>
        stepsTo(0, parity, nx, ny).map(([dx, dy]) => {
          const [u, v] = layout.centre(dx, parity + dy);

          return distanceOf(u - cu, v - cv);
        })
      );
    }),
    1
  );

  // The squares a ridge can reach into, from the square it's kept by, by its row's parity: as far as its far peak is,
  //  the furthest neighbour's middle, and as far again as that peak wanders and its saddle bends, and the kernel's
  //  reach past that to a square's furthest corner.
  //  Each with where its middle is from the square's, worked out once.
  const reachOfRidges = [0, 1].map((parity) => {
    const [cu, cv] = layout.centre(0, parity);

    return offsetsWithin(
      parity,
      furthest +
        WANDER * Math.SQRT2 +
        BEND +
        REACH +
        Math.max(cornerOf(0), cornerOf(1))
    ).flatMap(([dx, dy]) => {
      const [u, v] = layout.centre(dx, parity + dy);

      return [dx, dy, u - cu, v - cv];
    });
  });

  // How far the point (`pu`, `pv`) is from the line from (`su`, `sv`) to (`eu`, `ev`).
  const toSegment = (
    pu: number,
    pv: number,
    su: number,
    sv: number,
    eu: number,
    ev: number
  ): number => {
    const du = eu - su,
      dv = ev - sv,
      length = du * du + dv * dv,
      t =
        length === 0
          ? 0
          : Math.max(
              0,
              Math.min(1, ((pu - su) * du + (pv - sv) * dv) / length)
            );

    return distanceOf(pu - su - du * t, pv - sv - dv * t);
  };

  // Every range's ridge, joining each peak to each neighbouring peak, across an edge or a corner, listed under every
  //  square it reaches into, with where the square that made it is from that square's middle. Each is made once, by the
  //  end that comes first down the world (or along it, on the same row), so every square it reaches, at every copy of
  //  the world, has the same ridge.
  const ranges = (): [Ridge[][], number[][]] => {
    const listed: Ridge[][] = squares.map(() => []),
      offsetsOf: number[][] = squares.map(() => []),
      corner = Math.max(cornerOf(0), cornerOf(1));

    if (!joined) {
      return [listed, offsetsOf];
    }

    squares.forEach((square, at) => {
      if (ranged[at] !== true) {
        return;
      }

      const x = at % width,
        y = Math.floor(at / width),
        [cu, cv] = layout.centre(x, y);

      // The way to each ranged neighbour, once each, with its index on the world.
      const steps = new Map<string, [number, number, number]>();

      source.neighbours(x, y).forEach(([nx, ny]) => {
        const there = index(nx, ny);

        if (there !== null && ranged[there] === true) {
          stepsTo(x, y, nx, ny).forEach(([dx, dy]) =>
            steps.set(`${dx},${dy}`, [dx, dy, there])
          );
        }
      });

      steps.forEach(([dx, dy, there]) => {
        const other = squares[there];

        if (other === undefined) {
          return;
        }

        // Made by the other end.
        if (dy < 0 || (dy === 0 && dx < 0)) {
          return;
        }

        const [tu, tv] = layout.centre(x + dx, y + dy),
          { peak: from, relief: fromRelief } = square,
          { peak: to, relief: toRelief } = other,
          au = from.u,
          av = from.v,
          bu = tu - cu + to.u,
          bv = tv - cv + to.v,
          ah = fromRelief.base * PEAK_SHARE * from.scale,
          bh = toRelief.base * PEAK_SHARE * to.scale,
          length = distanceOf(bu - au, bv - av) || 1,
          // Each ridge its own, from the square it's made by and which way it runs.
          salt = 16 + (dy + 2) * 5 + (dx + 2),
          bend = (chance(x, y, seed, salt) * 2 - 1) * BEND,
          share =
            SADDLE.low +
            (SADDLE.high - SADDLE.low) * chance(x, y, seed, salt + 32),
          mu = (au + bu) / 2 - ((bv - av) / length) * bend,
          mv = (av + bv) / 2 + ((bu - au) / length) * bend,
          // A circle round it as far as it reaches: about its saddle, out to the further peak, and the kernel's reach.
          reach =
            Math.max(
              distanceOf(au - mu, av - mv),
              distanceOf(bu - mu, bv - mv)
            ) + REACH,
          ridge: Ridge = {
            au,
            av,
            ah,
            mu,
            mv,
            mh: share * Math.min(ah, bh),
            bu,
            bv,
            bh,
            roughness: (fromRelief.roughness + toRelief.roughness) / 2,
            cu: mu,
            cv: mv,
            reach: reach * reach,
          };

        // As far from its saddle as a square's middle can be with it reaching into the square, and from its crest.
        const near = (Math.sqrt(ridge.reach) + corner) ** 2,
          candidates = reachOfRidges[y & 1] ?? [];

        // Each candidate square: its offset (`dx`, `dy`) and where its middle is (`ou`, `ov`), four numbers to one.
        for (let at = 0; at < candidates.length; at += 4) {
          const ou = candidates[at + 2]!,
            ov = candidates[at + 3]!;

          if (
            (ou - mu) ** 2 + (ov - mv) ** 2 >= near ||
            Math.min(
              toSegment(ou, ov, au, av, mu, mv),
              toSegment(ou, ov, mu, mv, bu, bv)
            ) >=
              REACH + corner
          ) {
            continue;
          }

          const into = index(x + candidates[at]!, y + candidates[at + 1]!);

          if (into !== null) {
            listed[into]?.push(ridge);
            offsetsOf[into]?.push(ou, ov);
          }
        }
      });
    });

    return [listed, offsetsOf];
  };

  // The hills' ridges (`HILL_RIDGES`): one across each edge two Hills squares share, made by one of them, and listed for
  //  each square it reaches into, with where the middle of the square that made it is from that square's.
  const hillRidges = (): [HillRidge[][], number[][], boolean[]] => {
    const listed: HillRidge[][] = squares.map(() => []),
      offsetsOf: number[][] = squares.map(() => []),
      own = squares.map(() => false),
      corner = Math.max(cornerOf(0), cornerOf(1)),
      neighboursOf = source.edgeNeighbours ?? (() => []);

    if (!hillsJoined) {
      return [listed, offsetsOf, own];
    }

    squares.forEach((_, at) => {
      if (hilled[at] !== true) {
        return;
      }

      const x = at % width,
        y = Math.floor(at / width),
        [cu, cv] = layout.centre(x, y),
        steps = new Map<string, [number, number]>();

      neighboursOf(x, y).forEach(([nx, ny]) => {
        const there = index(nx, ny);

        if (there !== null && hilled[there] === true) {
          stepsTo(x, y, nx, ny).forEach(([dx, dy]) =>
            steps.set(`${dx},${dy}`, [dx, dy])
          );
        }
      });

      steps.forEach(([dx, dy]) => {
        // Made by the other end.
        if (dy < 0 || (dy === 0 && dx < 0)) {
          return;
        }

        const [tu, tv] = layout.centre(x + dx, y + dy),
          bu = tu - cu,
          bv = tv - cv,
          // Its slant, by the noise at the middle of the edge, so both ends see the same.
          angle =
            HILL_RIDGES.slant +
            HILL_RIDGES.turn * hillTurn(cu + bu / 2, cv + bv / 2),
          wiggle = HILL_RIDGES.wiggle * hillWiggle(cu + bu / 2, cv + bv / 2),
          moved = hillShift(cu + bu / 2, cv + bv / 2),
          salt = 40 + (dy + 2) * 20 + (dx + 2) * 4,
          // Left out now and then, so ridges break; and now and then, where there's one, a spur across it too. Rolled
          //  past every piece's own salts, so neither follows how long or high another is.
          main =
            chance(x, y, seed, salt + 400) < HILL_RIDGES.gaps
              ? null
              : hillRidgeOf(
                  x,
                  y,
                  salt,
                  seed,
                  bu,
                  bv,
                  angle,
                  false,
                  moved,
                  wiggle
                ),
          pieces = [
            main,
            main !== null && chance(x, y, seed, salt + 401) < HILL_RIDGES.spurs
              ? hillRidgeOf(
                  x,
                  y,
                  salt + 200,
                  seed,
                  bu,
                  bv,
                  angle,
                  true,
                  moved,
                  wiggle
                )
              : null,
          ];

        pieces.forEach((ridge) => {
          if (ridge === null) {
            return;
          }

          own[at] = true;

          const other = index(x + dx, y + dy);

          if (other !== null) {
            own[other] = true;
          }

          // As far from its middle as its ellipse reaches, past its level crest, and a square's corner beyond.
          const near = (distanceOf(ridge.length, ridge.width) + corner) ** 2,
            candidates = reachOfRidges[y & 1] ?? [];

          for (let at = 0; at < candidates.length; at += 4) {
            const ou = candidates[at + 2]!,
              ov = candidates[at + 3]!;

            if ((ou - ridge.mu) ** 2 + (ov - ridge.mv) ** 2 >= near) {
              continue;
            }

            const into = index(x + candidates[at]!, y + candidates[at + 1]!);

            if (into !== null) {
              listed[into]?.push(ridge);
              offsetsOf[into]?.push(ou, ov);
            }
          }
        });
      });
    });

    return [listed, offsetsOf, own];
  };

  // The squares a river's course can reach into, from the square that makes it, by its row's parity: as far as the
  //  furthest neighbour's middle, and its bend, and its mouth's width, its bed and its bank, and a square's furthest
  //  corner past that. Each with where its middle is from the square's.
  const widest = Math.max(
      RIVER_WIDTH * MOUTH,
      POOL_WIDTH,
      POND.radius * (1 + POND.wobble)
    ),
    reachOfRivers = [0, 1].map((parity) => {
      const [cu, cv] = layout.centre(0, parity);

      return offsetsWithin(
        parity,
        furthest +
          bendOf(furthest) +
          widest +
          FLOOR +
          BANK +
          Math.max(cornerOf(0), cornerOf(1))
      ).flatMap(([dx, dy]) => {
        const [u, v] = layout.centre(dx, parity + dy);

        return [dx, dy, u - cu, v - cv];
      });
    });

  // Every river's course (`rivers.ts`): from each river square seen, on land, to each neighbour seen across an edge
  //  with a river, made once, by the end that comes first down the world (or along it, on the same row), as a range's
  //  ridge is; to each such neighbour that's water, a mouth; or, with neither, a pool. Each leaves each end the way the
  //  river goes through that square (`leavingWay`), so it's one curve through it: a mouth's sea end, along its line.
  //  Each with its level: at each end,
  //  under the lowest of the land seen and dry round every course from that end (of a mouth, only up to the coast), as
  //  it would be with no rivers; between them, from one to the other, but never over the land round each point; and a
  //  mouth's down to the sea's at the coast. Listed under every square it reaches into, as ridges
  //  are; and by its ends, with how it's drawn and the squares it reaches into, to tell which change. The land round
  //  a course is looked at again only where one of the squares it reaches into is `stale`: otherwise it's as `kept`.
  const rivers = (
    water: boolean[],
    kept: ReadonlyMap<string, Kept>,
    stale: ReadonlySet<number>
  ): [Course[][], number[][], Map<string, Kept>] => {
    const listed: Course[][] = squares.map(() => []),
      offsetsOf: number[][] = squares.map(() => []),
      byKey = new Map<string, Kept>(),
      period = layout.period(),
      edgeNeighbours = source.edgeNeighbours,
      rivered = squares.map(
        ({ unknown }, at) =>
          !unknown &&
          water[at] !== true &&
          source.riverAt?.(at % width, Math.floor(at / width)) === true
      );

    if (edgeNeighbours === undefined || !rivered.includes(true)) {
      return [listed, offsetsOf, byKey];
    }

    const made: {
      course: Course;
      x: number;
      y: number;
      key: string;
      from: number;
      to: number | null;
      water: number | null;
    }[] = [];

    // Each river square's way to each neighbour it joins, once each, with its index on the world.
    const stepsOf = new Map<number, Map<string, [number, number, number]>>();

    rivered.forEach((isRiver, at) => {
      if (!isRiver) {
        return;
      }

      const x = at % width,
        y = Math.floor(at / width),
        steps = new Map<string, [number, number, number]>();

      edgeNeighbours(x, y).forEach(([nx, ny]) => {
        const there = index(nx, ny);

        // Neither a river nor water: or never seen, which is neither. Nor itself, on a world one tile across: a river
        //  joins no copy of its own tile. `joinsOf` drops such a ring too, so this only spares it the step.
        if (
          there === null ||
          there === at ||
          (rivered[there] !== true && water[there] !== true)
        ) {
          return;
        }

        stepsTo(x, y, nx, ny).forEach(([dx, dy]) =>
          steps.set(`${dx},${dy}`, [dx, dy, there])
        );
      });

      stepsOf.set(at, steps);
    });

    // Of those, the ones each network keeps, as a river is (`joinsOf`, #1903): a tree with one mouth, rather than a ring
    //  wherever three squares each touch the other two and a mouth into every square of sea beside the coast. Each lake
    //  by its body, its squares joined as the topology's neighbours join them, so a network joins it once.
    const lakeBody = new Map<number, number>();

    lakes.forEach((isLake, start) => {
      if (!isLake || lakeBody.has(start)) {
        return;
      }

      const body = [start];

      lakeBody.set(start, start);

      for (let next = 0; next < body.length; next++) {
        const at = body[next]!;

        source
          .neighbours(at % width, Math.floor(at / width))
          .forEach(([nx, ny]) => {
            const there = index(nx, ny);

            if (
              there !== null &&
              lakes[there] === true &&
              !lakeBody.has(there)
            ) {
              lakeBody.set(there, start);
              body.push(there);
            }
          });
      }
    });

    joinsOf(
      stepsOf,
      (there) =>
        rivered[there] === true
          ? { river: true }
          : { river: false, lake: lakeBody.get(there) ?? null },
      (at) =>
        source
          .neighbours(at % width, Math.floor(at / width))
          .some(([nx, ny]) => {
            const there = index(nx, ny);

            return there !== null && squares[there]?.unknown === true;
          }),
      (at, [dx, dy]) => {
        const x = at % width,
          y = Math.floor(at / width),
          [cu, cv] = layout.centre(x, y),
          [tu, tv] = layout.centre(x + dx, y + dy);

        return [tu - cu, tv - cv];
      }
    ).forEach((steps, at) => stepsOf.set(at, steps));

    // Each course to be made, by its ends, as `made` has them: once each between two rivers, by the end that comes first
    //  down the world (or along it, on the same row); to water, a mouth; with neither, a pool.
    const linkOf = (at: number, dx: number, dy: number, there: number) => {
      const mouth = water[there] === true;

      return !mouth && (dy < 0 || (dy === 0 && dx < 0))
        ? null
        : {
            key: `${at}${mouth ? '~' : '>'}${dx},${dy}`,
            to: mouth ? null : there,
            water: mouth ? there : null,
          };
    };

    // How many squares drain through each river square (`drainageOf`, #1572), from how they join alone, before any
    //  course is made, so how wide each is never hangs on where it's cut: only a network meeting the sea or a lake has
    //  more than 1 through any square, and there it drains the way its water's laid, which a course's levels don't
    //  change.
    const links: Link[] = [];

    stepsOf.forEach((steps, at) => {
      if (steps.size === 0) {
        links.push({
          key: `${at}`,
          from: at,
          to: null,
          water: null,
          level: 0,
          toLevel: 0,
        });
      }

      steps.forEach(([dx, dy, there]) => {
        const link = linkOf(at, dx, dy, there);

        if (link !== null) {
          links.push({ ...link, from: at, level: 0, toLevel: 0 });
        }
      });
    });

    const drainage = drainageOf(links, (at) => lakes[at] ?? false),
      // Half the width of the river through the square `at` (`RIVER_WIDTHS`).
      widthAt = (at: number): number =>
        riverWidthOf(drainage.through.get(at) ?? 1);

    // Which way the river leaves the square `at`'s middle towards its neighbour (`dx`, `dy`) away, as it goes through
    //  the square (`leavingWay`): every course from the square asks it of the same ways, so they agree.
    const leaving = (
      at: number,
      dx: number,
      dy: number
    ): [number, number] | null => {
      const steps = stepsOf.get(at);

      if (steps === undefined) {
        return null;
      }

      const x = at % width,
        y = Math.floor(at / width);

      return leavingWay(
        {
          centre: layout.centre(x, y),
          toward: ([ox, oy]) => layout.centre(x + ox, y + oy),
          seed: riverSeed(x, y, seed),
        },
        [dx, dy],
        [...steps.values()].map(([sx, sy]): [number, number] => [sx, sy]),
        {
          // Beside the sea, unswayed, so it doesn't swing towards the coast (#2275).
          sway: edgeNeighbours(x, y).some(([nx, ny]) => {
            const there = index(nx, ny);

            return there !== null && water[there] === true;
          })
            ? 0
            : RIVER_SWAY,
          turn: RIVER_TURN,
          sharpest: RIVER_SHARPEST,
        }
      );
    };

    // Which way a course from (`cu`, `cv`) to (`tu`, `tv`) bows to keep off the sea beside it (`courseFrom`'s `away`,
    //  #2275): the land a little to either side of it, along it, looked at for water; away from the side that has any,
    //  not at all where both do, or by its seed where neither does.
    const awayFrom = (
      cu: number,
      cv: number,
      tu: number,
      tv: number
    ): number | null => {
      const du = tu - cu,
        dv = tv - cv,
        length = Math.hypot(du, dv),
        wet = (side: number): boolean =>
          [0.25, 0.5, 0.75].some((t) => {
            const [sx, sy] = layout.tileAt(
                cu + du * t - (dv / length) * SEA_LOOK * side,
                cv + dv * t + (du / length) * SEA_LOOK * side
              ),
              there = index(sx, sy);

            return there !== null && water[there] === true;
          }),
        left = wet(1),
        right = wet(-1);

      return left && right ? 0 : left ? -1 : right ? 1 : null;
    };

    // Which way a course from the square `at` comes to its neighbour `there`, (`ou`, `ov`) from its middle: the way the
    //  river leaves `there` back towards it, turned round, or, from no river there, nothing.
    const arriving = (
      there: number,
      ou: number,
      ov: number
    ): [number, number] | null => {
      const x = there % width,
        y = Math.floor(there / width),
        [bu, bv] = layout.centre(x, y),
        back = [...(stepsOf.get(there)?.values() ?? [])].find(([ex, ey]) => {
          const [eu, ev] = layout.centre(x + ex, y + ey);

          return Math.abs(eu - bu + ou) + Math.abs(ev - bv + ov) < 1e-6;
        }),
        way = back === undefined ? null : leaving(there, back[0], back[1]);

      return way === null ? null : [-way[0], -way[1]];
    };

    stepsOf.forEach((steps, at) => {
      const x = at % width,
        y = Math.floor(at / width),
        [cu, cv] = layout.centre(x, y);

      // Alone: a pond, where every square beside it's been seen and nothing's built on it; otherwise a pool, as the
      //  river may go on into a square not yet seen, so a pond doesn't turn into a river as the world's found, and a
      //  city's houses, fields or fort would stand in the water.
      if (steps.size === 0) {
        made.push({
          course: courseFrom(x, y, 0, 0, {
            seed,
            pond:
              source.builtAt?.(x, y) !== true &&
              edgeNeighbours(x, y).every(([nx, ny]) => {
                const there = index(nx, ny);

                return there === null || squares[there]?.unknown !== true;
              }),
          }),
          x,
          y,
          key: `${at}`,
          from: at,
          to: null,
          water: null,
        });

        return;
      }

      steps.forEach(([dx, dy, there]) => {
        const link = linkOf(at, dx, dy, there);

        // Between two rivers, made by the other end.
        if (link === null) {
          return;
        }

        const mouth = link.water !== null,
          [tu, tv] = layout.centre(x + dx, y + dy);

        made.push({
          course: courseFrom(x, y, tu - cu, tv - cv, {
            mouth,
            widths: [widthAt(at), mouth ? widthAt(at) : widthAt(there)],
            salt: (dy + 2) * 5 + (dx + 2),
            seed,
            start: leaving(at, dx, dy),
            end: mouth ? null : arriving(there, tu - cu, tv - cv),
            away: mouth ? null : awayFrom(cu, cv, tu, tv),
          }),
          x,
          y,
          key: link.key,
          from: at,
          to: link.to,
          water: link.water,
        });
      });
    });

    // A pond drawn in where the land round it slopes, so it isn't cut into the hillside as a quarry: the widest of its
    //  shore drawn in by each of `POND.shrinks`, no nearer than `POND.least`, that the land round its bed, where it's
    //  seen and dry, falls no more than `POND.drop` across; or the narrowest. Its widths, its shore's furthest.
    const pondOn = (course: Course, cu: number, cv: number): void => {
      const shore = course.pond!,
        drawnIn = (scale: number): number[] =>
          shore.map((out) => Math.max(POND.least, out * scale)),
        drop = (drawn: readonly number[]): number => {
          let low = Infinity,
            high = -Infinity;

          drawn.forEach((out, side) => {
            const angle = (side / drawn.length) * Math.PI * 2,
              u = cu + Math.cos(angle) * (out + FLOOR),
              v = cv + Math.sin(angle) * (out + FLOOR),
              [sx, sy] = layout.tileAt(u, v),
              there = index(sx, sy),
              square = there === null ? undefined : squares[there];

            if (square !== undefined && !square.unknown && !square.water) {
              const { height } = landAt(u, v);

              low = Math.min(low, height);
              high = Math.max(high, height);
            }
          });

          return high > low ? high - low : 0;
        },
        drawn =
          POND.shrinks.map(drawnIn).find((each) => drop(each) <= POND.drop) ??
          drawnIn(POND.shrinks[POND.shrinks.length - 1]!);

      course.pond = drawn;
      course.widths = course.widths.map(() => Math.max(...drawn));
    };

    // The lowest of the land seen and dry round each of each course's points: at it, and either side at its bed's edge
    //  and at its bank's top, there and every quarter of a step to the points either side of it, so a dip between two
    //  is counted. Either side square to the piece it's on, and at a bend, square to the way between the points a
    //  quarter of a step either side too: land that dips there, as ridged hills 0.22 high did on the iso grid, by 0.0024
    //  over the level otherwise (#1516), is counted, and its level's under it.
    const lows = made.map(({ course, x, y, key }) => {
      const before = kept.get(key);

      // As it was, where none of the land it reaches into has changed, nor its shape (a river beside either end may
      //  turn it).
      if (
        before !== undefined &&
        !before.into.some((at) => stale.has(at)) &&
        before.course.points.length === course.points.length &&
        before.course.points.every((n, at) => n === course.points[at]) &&
        (before.course.pond === null) === (course.pond === null) &&
        // A pond's are its shore's, drawn in (`pondOn`); a river's, by how much drains through it.
        (course.pond !== null ||
          before.course.widths.every((n, at) => n === course.widths[at]))
      ) {
        // A pond as it was drawn in, where it was (`pondOn`).
        course.pond = before.course.pond;
        course.widths = before.course.widths;

        return before.lows;
      }

      const [cu, cv] = layout.centre(x, y),
        pool = course.points.every((n) => n === 0);

      if (course.pond !== null) {
        pondOn(course, cu, cv);
      }

      const lowAt = (along: number): number => {
        const [pu, pv, du, dv] = pointAlong(course, along),
          bed = bedWidthOf(alongOf(course.widths, along)),
          // How many ways round a pool or a pond it's looked at.
          sides = course.pond === null ? 8 : POND.sides,
          length = distanceOf(du, dv),
          // And, at a point between two pieces (a whole step, not an end), the way between the points a quarter of a
          //  step either side, which at a bend is between the two pieces': elsewhere both are on one piece, its own.
          [bu, bv] =
            !pool && Number.isInteger(along) && along > 0 && along < STEPS
              ? (() => {
                  const [au, av] = pointAlong(course, along - 0.25),
                    [eu, ev] = pointAlong(course, along + 0.25);

                  return [eu - au, ev - av];
                })()
              : [0, 0],
          bisected = distanceOf(bu, bv),
          // At its bed's edge, and its bank's top: square to the piece it's on, and to the way between those either
          //  side; a pond's, all round its shore.
          ways: [number, number][] = [0, BANK].flatMap((past) =>
            pool
              ? Array.from({ length: sides }, (_, way): [number, number] => {
                  const angle = (way / sides) * Math.PI * 2,
                    out =
                      (course.pond === null
                        ? bed
                        : pondAt(course.pond, angle) + FLOOR) + past;

                  return [Math.cos(angle) * out, Math.sin(angle) * out];
                })
              : [
                  [(-dv / length) * (bed + past), (du / length) * (bed + past)],
                  [(dv / length) * (bed + past), (-du / length) * (bed + past)],
                  ...(bisected > 0
                    ? ([
                        [
                          (-bv / bisected) * (bed + past),
                          (bu / bisected) * (bed + past),
                        ],
                        [
                          (bv / bisected) * (bed + past),
                          (-bu / bisected) * (bed + past),
                        ],
                      ] as [number, number][])
                    : []),
                ]
          );
        let low = Infinity;

        [[0, 0] as [number, number], ...ways].forEach(([ou, ov]) => {
          const u = cu + pu + ou,
            v = cv + pv + ov,
            [sx, sy] = layout.tileAt(u, v),
            there = index(sx, sy),
            square = there === null ? undefined : squares[there];

          if (square !== undefined && !square.unknown && !square.water) {
            low = Math.min(low, landAt(u, v).height);
          }
        });

        return low;
      };

      // A pool's or a pond's points are all at its middle: its lowest's the same at each, worked out once.
      const once = pool ? lowAt(0) : null,
        quarters = Array.from(
          { length: STEPS * 4 + 1 },
          (_, quarter) => once ?? lowAt(quarter / 4)
        );

      // Each point's, under the lowest along both pieces beside it, up to the last quarter before the points either
      //  side (whose own levels see to those): so the water drawn between two points, a mix of their levels, is under
      //  the land at every quarter along it, as both are, wherever along either piece the land dips. A mouth's, from two
      //  points before the coast to the coast, only halfway to the points either side, so its level doesn't come down
      //  to the sea's a point early from the low land at the coast, leaving its water held under the land where that's
      //  still over the sea (#1572).
      return course.widths.map((_, step) => {
        const reach =
          course.mouth && step >= STEPS / 2 - 2 && step <= STEPS / 2 ? 2 : 3;

        return Math.min(
          ...Array.from(
            { length: reach * 2 + 1 },
            (_, off) => quarters[step * 4 + off - reach] ?? Infinity
          )
        );
      });
    });

    // Each end's level, the same for every course from it, so they meet at one: under the lowest round each's end there.
    const ends = new Map<number, number>();

    made.forEach(({ from, to }, which) => {
      const low = lows[which] ?? [];

      ends.set(from, Math.min(ends.get(from) ?? Infinity, low[0] ?? Infinity));

      if (to !== null) {
        ends.set(
          to,
          Math.min(ends.get(to) ?? Infinity, low[STEPS] ?? Infinity)
        );
      }
    });

    const levelAt = (end: number): number => {
        const low = ends.get(end) ?? Infinity;

        return Number.isFinite(low) ? Math.max(OVER_SEA, underLand(low)) : 0;
      },
      corner = Math.max(cornerOf(0), cornerOf(1));

    // Between its ends, from one's level to the other's, but never over the land round each point, nor under `OVER_SEA`,
    //  which wins where the land's lower than that: a mouth's from its end's down to the sea's at the coast, and on down
    //  under it, so its bed's under the sea past the coast.
    made.forEach(({ course, x, y, key, from, to, water: mouthOf }, which) => {
      const a = levelAt(from),
        b = to === null ? (course.mouth ? Math.min(0, a) : a) : levelAt(to),
        low = lows[which] ?? [];

      course.levels = course.widths.map((_, step) => {
        // Each end exactly its end's level.
        const t = step / STEPS,
          between = !course.mouth
            ? a * (1 - t) + b * t
            : t <= 0.5
            ? a * (1 - t * 2) + b * t * 2
            : b - (t - 0.5) * 2 * DEPTH;

        // Never under `OVER_SEA` but along a mouth, so the sea shows in no river's channel but where it meets the sea.
        return step === 0 || (step === STEPS && !course.mouth)
          ? between
          : course.mouth
          ? Math.min(between, underLand(low[step] ?? Infinity))
          : Math.max(
              OVER_SEA,
              Math.min(between, underLand(low[step] ?? Infinity))
            );
      });

      const candidates = reachOfRivers[y & 1] ?? [],
        near = (Math.sqrt(course.reach) + corner) ** 2,
        into: number[] = [];

      for (let at = 0; at < candidates.length; at += 4) {
        const ou = candidates[at + 2]!,
          ov = candidates[at + 3]!;

        if (
          (ou - course.cu) ** 2 + (ov - course.cv) ** 2 >= near ||
          nearestOn(course, ou, ov)[0] >= widest + FLOOR + BANK + corner
        ) {
          continue;
        }

        const there = index(x + candidates[at]!, y + candidates[at + 1]!);

        if (there !== null) {
          listed[there]?.push(course);
          offsetsOf[there]?.push(ou, ov);
          into.push(there);
        }
      }

      const [mu, mv] = layout.centre(x, y);

      byKey.set(key, {
        drawn: JSON.stringify([
          course.points,
          course.widths,
          course.levels,
          // Only a safeguard: a pond's widths differ from a pool's already.
          course.pond,
        ]),
        into,
        lows: lows[which] ?? [],
        link: {
          key,
          from,
          to,
          water: mouthOf,
          level: course.levels[0] ?? 0,
          toLevel: course.levels[STEPS] ?? 0,
        },
        course,
        u: period.u === null ? mu : ((mu % period.u) + period.u) % period.u,
        v: period.v === null ? mv : ((mv % period.v) + period.v) % period.v,
      });
    });

    return [listed, offsetsOf, byKey];
  };

  // The offsets from a square, by its row's parity, of every square whose middle can be within `REACH` of a point in
  //  it: as far as `REACH` past the square's furthest corner.
  const offsetsFor = (parity: number): [number, number][] => {
    const [cu, cv] = layout.centre(0, parity),
      corner = Math.max(
        ...layout.outline(0, parity).map(([u, v]) => distanceOf(u - cu, v - cv))
      ),
      found: [number, number][] = [];

    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const [u, v] = layout.centre(dx, parity + dy);

        // As far again as a peak or a colour wanders: up to `WANDER` either way, so its diagonal.
        if (
          distanceOf(u - cu, v - cv) <
          REACH + corner + WANDER * Math.SQRT2 + 1e-9
        ) {
          found.push([dx, dy]);
        }
      }
    }

    return found;
  };

  const offsets = [offsetsFor(0), offsetsFor(1)];

  // The offsets from a square, by its row's parity, of its neighbours and itself: the cities whose quays it may be.
  const neighbours = [0, 1].map((parity) => offsetsWithin(parity, furthest));

  // Each square's outline, from its middle, by its row's parity: (`u`, `v`) by turns.
  const outlines = [0, 1].map((parity) => {
    const [cu, cv] = layout.centre(0, parity);

    return layout.outline(0, parity).flatMap(([u, v]) => [u - cu, v - cv]);
  });

  // The radius of the circle inside each square's outline, by its row's parity: how far its nearest edge is.
  const insides = outlines.map((corners) => {
    const count = corners.length / 2;
    let least = Infinity;

    for (let at = 0; at < count; at++) {
      const next = (at + 1) % count;

      least = Math.min(
        least,
        toSegment(
          0,
          0,
          corners[at * 2]!,
          corners[at * 2 + 1]!,
          corners[next * 2]!,
          corners[next * 2 + 1]!
        )
      );
    }

    return least;
  });

  // How far a point (`pu`, `pv`, from a square's middle) is from the square, on a row of `parity`: from its nearest
  //  edge, as it's outside it.
  const fromOutline = (pu: number, pv: number, parity: number): number => {
    const corners = outlines[parity] ?? [],
      count = corners.length / 2;
    let least = Infinity;

    for (let at = 0; at < count; at++) {
      const next = (at + 1) % count;

      least = Math.min(
        least,
        toSegment(
          pu,
          pv,
          corners[at * 2]!,
          corners[at * 2 + 1]!,
          corners[next * 2]!,
          corners[next * 2 + 1]!
        )
      );
    }

    return least;
  };

  // The land's height `height` at (`u`, `v`), on the square at (`x0`, `y0`), `own`, with the harbours of the cities
  //  near it cut into it (`HARBOUR_CUT`): its own city's, or, at sea, that of each city beside it whose quay it is.
  const harbourCut = (
    u: number,
    v: number,
    x0: number,
    y0: number,
    own: Square,
    height: number
  ): number => {
    if (height <= HARBOUR_CUT.floor || (own.quay === null && !own.water)) {
      return height;
    }

    const { water, slope, floor, half, edge, from, to, beyond } = HARBOUR_CUT,
      ownAt = index(x0, y0),
      cities: (readonly [number, number])[] =
        own.quay === null ? neighbours[y0 & 1] ?? [] : [[0, 0]];

    let cut = height;

    for (const [dx, dy] of cities) {
      const x = x0 + dx,
        y = y0 + dy,
        at = index(x, y),
        quay = at === null ? null : squares[at]?.quay ?? null;

      // At sea, only a city whose quay this square is.
      if (
        quay === null ||
        (own.quay === null && index(x + quay[0], y + quay[1]) !== ownAt)
      ) {
        continue;
      }

      const [cu, cv] = layout.centre(x, y),
        [mu, mv] = layout.centre(x + quay[0], y + quay[1]),
        length = Math.hypot(mu - cu, mv - cv);

      if (length === 0) {
        continue;
      }

      const au = (mu - cu) / length,
        av = (mv - cv) / length,
        out = (u - cu) * au + (v - cv) * av,
        aside = Math.abs((v - cv) * au - (u - cu) * av),
        // How much of the cut there is: eased off past its sides, short of its start, and past the quay's middle.
        eased =
          (1 - smooth(half, half + edge, aside)) *
          smooth(from, to, out) *
          (1 - smooth(length, length + beyond, out));

      if (eased <= 0) {
        continue;
      }

      const depth = Math.max(floor, slope * (water - out));

      cut = Math.min(cut, height + (depth - height) * eased);
    }

    return cut;
  };

  // Whether `square` can have pools at all (`POOLS`): a `pools` terrain, seen, not built on.
  const canPool = (square: Square): boolean =>
    square.relief.shape === 'pools' &&
    !square.built &&
    !square.water &&
    !square.unknown;

  // The land at (`u`, `v`) as it would be with no rivers: what their levels are taken from.
  const landAt = (u: number, v: number): GroundSample => {
    const [x0, y0] = layout.tileAt(u, v),
      own = index(x0, y0),
      ownSquare = own === null ? null : squares[own] ?? null;

    // Off a world that doesn't wrap over the poles, or never seen with nothing seen beside it: flat, at sea level.
    if (
      own === null ||
      ownSquare === null ||
      (ownSquare.unknown && frontier[own] !== true)
    ) {
      return flatUnseen();
    }

    // Never seen: how far it is from the nearest land seen, and flat if that's as far as land carried on reaches,
    //  before the blend's worked out.
    let fromSeen = Infinity;

    if (ownSquare.unknown) {
      (offsets[y0 & 1] ?? []).forEach(([dx, dy]) => {
        const x = x0 + dx,
          y = y0 + dy,
          at = index(x, y);

        if (at !== null && squares[at]?.unknown === false) {
          const [cu, cv] = layout.centre(x, y);

          fromSeen = Math.min(fromSeen, fromOutline(u - cu, v - cv, y & 1));
        }
      });

      if (fromSeen >= UNDER_CLOUD.flat) {
        return flatUnseen();
      }
    }

    // Each noise at this point, once it's asked for.
    let rollingHere: number | null = null,
      ridgedHere: number | null = null,
      dunesHere: number | null = null;

    const noiseHere = (which: 'rolling' | 'ridged' | 'dunes'): number =>
      which === 'rolling'
        ? (rollingHere ??= rolling(u, v))
        : which === 'ridged'
        ? (ridgedHere ??= ridged(u, v))
        : (dunesHere ??= dunes(u, v));

    // Whether there can be pools here at all, on the point's own square (`POOLS`): if not, none of their distances
    //  are looked for.
    const poolable = canPool(ownSquare);
    let total = 0,
      blended = 0,
      // The Hills squares' part of the height's weights, for their ridges (`HILL_RIDGES`); and the swamps', not built
      //  on, for their pools (`POOLS`).
      hilly = 0,
      pooled = 0,
      // For pools: how far the nearest square of water's middle is, within the blend's reach; and the nearest square of
      //  land with none, built on (`Square#built`) or never seen, from its outline.
      fromKept = Infinity,
      fromDry = Infinity,
      // The ice sheets' part of the height's weights (`ICE`).
      iced = 0,
      peaks = 0,
      shades = 0,
      // Each surface's share, weighed as the colour is, but of squares seen alone: a square never seen has none.
      surfaces = SURFACES.map(() => 0),
      surfaced = 0,
      watered = 0,
      // The water squares' part of the height's weights, and the lakes'; and the same of the land beside water.
      waterWeight = 0,
      lakeWeight = 0,
      besideWeight = 0,
      besideLakeWeight = 0,
      red = 0,
      green = 0,
      blue = 0,
      // The land squares' part of each alone, which is all there is above the sea's level (`SEA_FLOOR_FADE`).
      landShades = 0,
      landRed = 0,
      landGreen = 0,
      landBlue = 0,
      landSurfaced = 0;
    const landSurfaces = SURFACES.map(() => 0);

    // How much of a desert's dunes there is here (`DUNES.level`), once it's asked for.
    let duneLevel: number | null = null;

    const levelHere = (): number => {
      const [ou, ov] = layout.centre(x0, y0);

      return smooth(DUNES.level[0], DUNES.level[1], distanceOf(u - ou, v - ov));
    };

    // Where the colour's taken from.
    const colourU = u + WANDER * wanderU(u, v),
      colourV = v + WANDER * wanderV(u, v);

    // A loop rather than `forEach`, as this is every point of the land's, for every square about it.
    for (const [dx, dy] of offsets[y0 & 1] ?? []) {
      const x = x0 + dx,
        y = y0 + dy,
        at = index(x, y);

      if (at === null) {
        continue;
      }

      const square = squares[at];

      if (square === undefined) {
        continue;
      }

      const [cu, cv] = layout.centre(x, y),
        { relief, colour, peak, surface } = square,
        w = weight(distanceOf(u - cu, v - cv)),
        // A peak's own, from where it stands; and the colour's, sharper than the land's, from where it's taken.
        peakW =
          relief.shape === 'peaked'
            ? weight(distanceOf(u - cu - peak.u, v - cv - peak.v))
            : 0,
        shade = weight(distanceOf(colourU - cu, colourV - cv)) ** 3;

      if (w > 0) {
        const noise = noiseFor[relief.shape],
          rough =
            (noise === null ? 0 : relief.roughness * noiseHere(noise)) *
            // Dunes level out round the middle of the square the point's in, where units and a city stand, whichever
            //  square's they are (`DUNES.level`).
            (relief.shape === 'dunes' ? (duneLevel ??= levelHere()) : 1);

        if (relief.shape === 'peaked') {
          blended += w * (relief.base * (1 - PEAK_SHARE) + rough * 0.5);
        } else {
          blended += w * (relief.base + rough);
        }

        total += w;

        if (relief.shape === 'knolls' && !square.unknown && !square.water) {
          hilly += w;
        }

        if (poolable) {
          if (
            relief.shape === 'pools' &&
            !square.unknown &&
            !square.water &&
            !square.built
          ) {
            pooled += w;
          }

          if (square.water && !square.unknown) {
            fromKept = Math.min(fromKept, distanceOf(u - cu, v - cv));
          } else if (
            at !== own &&
            (square.unknown || relief.shape !== 'pools' || square.built)
          ) {
            fromDry = Math.min(fromDry, fromOutline(u - cu, v - cv, y & 1));
          }
        }

        if (relief.shape === 'ice' && !square.unknown && !square.water) {
          iced += w;
        }

        if (square.lake !== null && !square.unknown) {
          if (square.water) {
            waterWeight += w;
            lakeWeight += square.lake * w;
          } else {
            besideWeight += w;
            besideLakeWeight += square.lake * w;
          }
        }
      }

      if (peakW > 0) {
        const rough = relief.roughness * noiseHere('ridged');

        peaks +=
          peakW * peakW * (relief.base * PEAK_SHARE * peak.scale + rough * 0.5);
      }

      shades += shade;

      if (!square.unknown) {
        surfaces[surface] = (surfaces[surface] ?? 0) + shade;
        surfaced += shade;
        watered += square.water ? shade : 0;

        if (!square.water) {
          landSurfaces[surface] = (landSurfaces[surface] ?? 0) + shade;
          landSurfaced += shade;
        }
      }

      red += shade * colour[0];
      green += shade * colour[1];
      blue += shade * colour[2];

      if (!square.water) {
        landShades += shade;
        landRed += shade * colour[0];
        landGreen += shade * colour[1];
        landBlue += shade * colour[2];
      }
    }

    // The ranges through this square: the highest of them and the peaks, so a ridge leaves its own peaks as they are.
    const through = own === null ? [] : ridgesIn[own] ?? [],
      makers = own === null ? [] : madeFrom[own] ?? [];
    let mountains = peaks;

    if (through.length > 0) {
      const [ou, ov] = layout.centre(x0, y0);

      through.forEach((ridge, which) => {
        // The point, from the middle of the square that made the ridge.
        const pu = u - ou + (makers[which * 2] ?? 0),
          pv = v - ov + (makers[which * 2 + 1] ?? 0);

        if ((pu - ridge.cu) ** 2 + (pv - ridge.cv) ** 2 >= ridge.reach) {
          return;
        }

        const rough = ridge.roughness * noiseHere('ridged') * 0.5;

        mountains = Math.max(
          mountains,
          halfRidge(
            pu,
            pv,
            ridge.au,
            ridge.av,
            ridge.ah,
            ridge.mu,
            ridge.mv,
            ridge.mh,
            rough
          ),
          halfRidge(
            pu,
            pv,
            ridge.bu,
            ridge.bv,
            ridge.bh,
            ridge.mu,
            ridge.mv,
            ridge.mh,
            rough
          )
        );
      });
    }

    // Its own square's knolls, where it's a set of hills (`KNOLLS`): each inside it, so only its own reach it. And the
    //  hills' ridges across the edges between Hills squares near it (`HILL_RIDGES`), as much as the land's Hills here:
    //  the highest of all of them.
    const hillsThrough = hillRidgesIn[own] ?? [],
      hillsShare =
        hillsThrough.length === 0 || total === 0
          ? 0
          : smooth(HILL_RIDGES.share[0], HILL_RIDGES.share[1], hilly / total),
      knolled =
        ownSquare.knolls.length === 0 && hillsShare === 0
          ? 0
          : (() => {
              const [ou, ov] = layout.centre(x0, y0),
                hillsMakers = hillsFrom[own] ?? [];
              let top =
                ownSquare.knolls.length === 0
                  ? 0
                  : knollHeight(ownSquare.knolls, u - ou, v - ov) *
                    (hillRidged[own] === true
                      ? 1 - HILL_RIDGES.knolls * hillsShare
                      : 1);

              if (hillsShare > 0) {
                hillsThrough.forEach((ridge, which) => {
                  top = Math.max(
                    top,
                    hillsShare *
                      hillRidgeHeight(
                        ridge,
                        u - ou + (hillsMakers[which * 2] ?? 0),
                        v - ov + (hillsMakers[which * 2 + 1] ?? 0)
                      )
                  );
                });
              }

              // None where a unit stands at the middle, so its stand rests on the land there, rising from round it.
              return (
                top *
                smooth(
                  HILL_SHELF.from,
                  HILL_SHELF.to,
                  distanceOf(u - ou, v - ov)
                )
              );
            })(),
      // Where there's a swamp's pool (`POOLS`), as much as there is: as a lake's water, whatever its height, so its
      //  shore's a lake's; and how far the land dips under it. Each limit shrinks the pools towards it, by raising the
      //  noise they need, rather than making them shallower, so they keep their steep shores to the end.
      pooledHere =
        pooled === 0 || !poolable
          ? 0
          : smooth(POOLS.share[0], POOLS.share[1], pooled / total) *
            smooth(POOLS.kept[0], POOLS.kept[1], fromKept) *
            smooth(0, POOLS.dry, fromDry) *
            (() => {
              const [ou, ov] = layout.centre(x0, y0);

              return smooth(
                POOLS.level[0],
                POOLS.level[1],
                distanceOf(u - ou, v - ov)
              );
            })(),
      poolShare =
        pooledHere === 0
          ? 0
          : smooth(
              POOLS.noise[0],
              POOLS.noise[1],
              pools(u, v) - (1 - pooledHere) * POOLS.shrink
            ),
      dip = POOLS.depth * poolShare,
      // The land as it would be with no ice sheet; and the sheet's lift over it (`ICE`), as much as the land round it
      //  is ice, and none at the water's edge, rising to all of it a little over it, so it stands in a cliff there.
      bare = (total > 0 ? blended / total : 0) + mountains + knolled,
      uncut =
        (iced === 0
          ? bare
          : bare +
            ICE.lift *
              smooth(ICE.share[0], ICE.share[1], iced / total) *
              smooth(ICE.edge[0], ICE.edge[1], bare)) - dip,
      // And where a city's harbour's cut into it (`HARBOUR_CUT`).
      carried = harbourCut(u, v, x0, y0, ownSquare, uncut),
      // How much of the whole blend it takes, water squares and all, rather than the land squares' alone (squares never
      //  seen count as land for colour, though they've no surface): all of it `SEA_FLOOR_FADE` under the sea's level,
      //  none at it or above, smoothly between, the two results mixed rather than the squares' weights scaled, so the
      //  colour fades as evenly as the height; the whole blend where there's no land's to take.
      sea = 1 - smooth(-SEA_FLOOR_FADE, 0, carried),
      mixed = (
        whole: number,
        land: number,
        shareOfWhole: number,
        shareOfLand: number
      ): number =>
        // The land's a part of the whole, so where there's any land, there's a whole.
        land > 0
          ? (shareOfLand / land) * (1 - sea) + (shareOfWhole / whole) * sea
          : shareOfWhole / whole,
      [mixedRed, mixedGreen, mixedBlue]: [number, number, number] =
        shades > 0
          ? [
              mixed(shades, landShades, red, landRed),
              mixed(shades, landShades, green, landGreen),
              mixed(shades, landShades, blue, landBlue),
            ]
          : ownSquare.colour;

    // Never seen (`UNDER_CLOUD`): the land seen beside it carries on under the cloud, as it's blended, so there's no
    //  wall at the edge, brought under the cloud where it's whole, and to sea level further off; with no surface
    //  there, as the cloud's. The sea's floor carries on under the sea's level too, and the water over it, so there's
    //  no edge to either where the cloud thins (#1725).
    if (ownSquare.unknown) {
      const under = smooth(0, UNDER_CLOUD.within, fromSeen),
        flat = smooth(UNDER_CLOUD.flatFrom, UNDER_CLOUD.flat, fromSeen),
        [red0, green0, blue0] = ownSquare.colour;

      return {
        height:
          (carried * (1 - under) +
            Math.min(carried, UNDER_CLOUD.ceiling) * under) *
          (1 - flat),
        colour:
          shades > 0
            ? [
                mixedRed + (red0 - mixedRed) * flat,
                mixedGreen + (green0 - mixedGreen) * flat,
                mixedBlue + (blue0 - mixedBlue) * flat,
              ]
            : ownSquare.colour,
        // The surfaces of the land seen beside it, which is all that's blended here, less and less as it goes under
        //  the cloud and none where the cloud's whole: so a rock face or a snow cap at the edge doesn't end at a line,
        //  and nothing's given away, as it's only what's been seen.
        surfaces:
          surfaced > 0
            ? surfaces.map(
                (share, at) =>
                  mixed(surfaced, landSurfaced, share, landSurfaces[at] ?? 0) *
                  (1 - under)
              )
            : SURFACES.map(() => 0),
        // As wet as the land seen at their edge, and less under the cloud as its surfaces are. Dry where it's the
        //  sea's floor carried on (from no higher than `UNDER_CLOUD.dry`): it's under water, but for where it comes up
        //  to sea level further off, which, wet, would be a dark, shining band along the cloud's edge.
        shore:
          surfaced > 0
            ? (watered / surfaced) *
              (1 - under) *
              smooth(0, UNDER_CLOUD.dry, carried)
            : 0,
        lake: 0,
        unseen: true,
      };
    }

    return {
      height: carried,
      colour: [mixedRed, mixedGreen, mixedBlue],
      // Never none at a point seen: its own square's middle is within the kernel's reach of where the colour's taken
      //  from (its furthest corner and `WANDER` along both ways, 1.02 at most, against `REACH`, 1.2).
      surfaces:
        surfaced > 0
          ? surfaces.map((share, at) =>
              mixed(surfaced, landSurfaced, share, landSurfaces[at] ?? 0)
            )
          : SURFACES.map((_, at) => (at === ownSquare.surface ? 1 : 0)),
      // How much of what it's blended from is water, whatever its height: where it's wet (`terrain/cover.ts`).
      shore: surfaced > 0 ? watered / surfaced : ownSquare.water ? 1 : 0,
      // The water squares' share and the land beside water's, pooled with the water's weighed heavier
      //  (`LAKE_WATER_WEIGHT`): mostly the water's within a lake, so a lake's banks beside the sea too take a little of
      //  the sea's there; the land's where no water square reaches; and blended as smoothly as the kernel's weights
      //  between, rather than stepping where a water square's reach ends (#1530).
      lake: Math.max(
        smooth(0, POOLS.lake, poolShare),
        waterWeight + besideWeight > 0
          ? (LAKE_WATER_WEIGHT * lakeWeight + besideLakeWeight) /
              (LAKE_WATER_WEIGHT * waterWeight + besideWeight)
          : 0
      ),
      unseen: false,
    };
  };

  // The land as the rivers through its square cut it, the lowest any does, and its banks wet as the wettest makes them.
  const sample = (u: number, v: number): GroundSample => {
    const land = landAt(u, v);

    // Never seen and at sea level, as all of it is but what's carried on from what's seen beside it: as it is. Carried
    //  on, the rivers there cut it as they cut the land seen, so there's no wall at the edge there either.
    if (land.unseen && land.height === 0) {
      return land;
    }

    const [x0, y0] = layout.tileAt(u, v),
      own = index(x0, y0),
      through = own === null ? [] : riversIn[own] ?? [],
      makers = own === null ? [] : riversFrom[own] ?? [];

    if (through.length === 0) {
      return land;
    }

    const [ou, ov] = layout.centre(x0, y0);
    let cut = land.height,
      wet = 0,
      sand = 0;

    through.forEach((course, which) => {
      const [height, wetness, sandiness] = cutBy(
        course,
        u - ou + (makers[which * 2] ?? 0),
        v - ov + (makers[which * 2 + 1] ?? 0),
        land.height
      );

      cut = Math.min(cut, height);
      wet = Math.max(wet, wetness);
      sand = Math.max(sand, sandiness);
    });

    if (wet === 0 && sand === 0 && cut === land.height) {
      return land;
    }

    // Not where the sea's drawn, in a mouth or on the sea's floor under it: banks are land, so they fade out as the land
    //  comes down the last `WET_FADE` to the sea's level, which a river's bed only comes down to within a thousandth or
    //  so of the sea's.
    const dry = Math.max(0, Math.min(1, cut / WET_FADE)),
      fade = dry * dry * (3 - 2 * dry),
      // Sand where it's sandy, and wet mud on what's left of the bank.
      sandy = sand * fade,
      share = wet * WET_SHARE * fade * (1 - sandy),
      [red, green, blue] = land.colour,
      [wr, wg, wb] = [
        red + (WET_BANK[0] - red) * share,
        green + (WET_BANK[1] - green) * share,
        blue + (WET_BANK[2] - blue) * share,
      ];

    return {
      ...land,
      height: cut,
      colour: [
        wr + (SAND_BANK[0] - wr) * sandy,
        wg + (SAND_BANK[1] - wg) * sandy,
        wb + (SAND_BANK[2] - wb) * sandy,
      ],
      // As much in all as before, which fades under the cloud beside a square never seen.
      surfaces:
        sandy === 0 || land.surfaces.length === 0
          ? land.surfaces
          : (() => {
              const total = land.surfaces.reduce((sum, each) => sum + each, 0);

              return land.surfaces.map(
                (each, at) =>
                  each * (1 - sandy) + (at === SAND_SURFACE ? sandy * total : 0)
              );
            })(),
    };
  };

  refresh();

  return {
    sample,
    height: (u: number, v: number): number => sample(u, v).height,
    refresh,
    poolsAt: (u, v) => {
      const [x0, y0] = layout.tileAt(u, v),
        own = index(x0, y0),
        ownSquare = own === null ? undefined : squares[own];

      if (
        ownSquare === undefined ||
        ownSquare === null ||
        !canPool(ownSquare)
      ) {
        return false;
      }

      // Not as near a square of water as pools keep off (`POOLS.kept`): what's under the water there is the sea or a
      //  lake.
      for (const [dx, dy] of offsets[y0 & 1] ?? []) {
        const at = index(x0 + dx, y0 + dy),
          square = at === null ? undefined : squares[at];

        if (square?.water && !square.unknown) {
          const [cu, cv] = layout.centre(x0 + dx, y0 + dy);

          if (distanceOf(u - cu, v - cv) < POOLS.kept[0]) {
            return false;
          }
        }
      }

      return true;
    },
    coursesAt: (x, y) => {
      const at = index(x, y),
        through = at === null ? [] : riversIn[at] ?? [],
        makers = at === null ? [] : riversFrom[at] ?? [],
        [cu, cv] = layout.centre(x, y);

      flowsByCourse ??= new Map(
        [...coursesBy.values()].map(({ course, link: { key } }) => [
          course,
          flows.get(key) ?? 0,
        ])
      );

      const flowOf = flowsByCourse;

      // Where the middle of the square that made each is, from this square's at this copy of the world.
      return through.map((course, which) => {
        const mu = cu - (makers[which * 2] ?? 0),
          mv = cv - (makers[which * 2 + 1] ?? 0);

        return {
          points: course.widths.map((_, step): [number, number] => [
            mu + (course.points[step * 2] ?? 0),
            mv + (course.points[step * 2 + 1] ?? 0),
          ]),
          widths: course.widths,
          levels: course.levels,
          pond: course.pond,
          mouth: course.mouth,
          flow: flowOf.get(course) ?? 0,
        };
      });
    },
    courses: () =>
      [...coursesBy.values()].map(({ course, u, v, link: { key } }) => ({
        course,
        u,
        v,
        flow: flows.get(key) ?? 0,
      })),
  };
};

export default createRelief;
