// Where your cities' Wonders stand on the 3D map (docs/3d-renderer.md §7.6, plan 5.1): each on a square of its own
//  among its city's, near the city, as Civ5 places them. Pure: `Land.ts` says what each square is, and lays what's
//  chosen.
//
// What's chosen hangs only on what changes seldom in a game: the land and the sea, hills and rivers, specials, where
//  each city stands and the Wonders it has. So the same world always gives the same squares, on a page loaded afresh
//  as on one that's played on, and a city growing, its houses and the squares it works never move a Wonder. What can
//  move one, documented as such: a mine, a fortress, an airbase or a hut on its square, or a city founded there, which
//  takes the ground; such a square freed, by that going or another Wonder sold or lost, which may suit it better; the
//  land or the sea changing, or a special of its land's own, or a tile newly seen; a city founded, lost or captured
//  beside its area's sea, whose quay a `harbour` keeps off; and a Wonder built that chooses before it, in a city with
//  a lower seed or earlier in the table in its own.

import {
  WonderSiteKind,
  byWonderOrder,
  wonderSiteOf,
} from '@civ-clone/ui-models-builtin/wonders';
import {
  GAP,
  Site,
  SprawlPlace,
  apart,
  boxesApart,
  channelStrip,
  citySeed,
  fromFootprint,
  fromSite,
  siteFootprint,
  strip,
} from './sprawl';

/** One of a city's squares, as a Wonder's site: what it is, as `Land.ts` reads it from the world. */
export type WonderGround = {
  // The square, by a key of its own ("x,y").
  at: string;
  // How many steps from the city it is: 1 for one of its neighbours.
  ring: number;
  // Land, seen, mountains included (`steep` says); or the sea. Neither, for a square never seen.
  land: boolean;
  sea: boolean;
  // Too steep to build on: mountains.
  steep: boolean;
  // Taken by what holds the ground: a city, a mine, a fortress, an airbase or a hut. Fields give way to a Wonder, as
  //  they do to a city's houses (§7.2).
  taken: boolean;
  // Land beside the sea, or the sea beside the land.
  shore: boolean;
  // The sea square a city's street runs down to its quay on (`quayOf`), kept for its docks.
  quay: boolean;
  hill: boolean;
  river: boolean;
  // A special of its land's own, not one a mark brings (#2141): a Wonder covers one only where nothing else in its ring
  //  suits it.
  special: boolean;
};

/**
 * A city with Wonders, or an aqueduct: where it stands, by a key of its own, its seed (`citySeed`), its Wonders, its
 *  squares, and whether it has an aqueduct (`aqueducts.ts`).
 */
export type WonderCity = {
  at: string;
  seed: number;
  wonders: readonly string[];
  ground: readonly WonderGround[];
  aqueduct?: true;
};

/** Where a Wonder stands: its city, by its square's key, the Wonder, and the ground it found, as its site kind. */
export type WonderPlace = {
  city: string;
  wonder: string;
  kind: WonderSiteKind;
};

// What a Wonder whose site's `kind` finds no square of that kind stands on instead.
const FALLBACK: { readonly [kind in WonderSiteKind]: WonderSiteKind[] } = {
  land: ['land'],
  coast: ['coast', 'land'],
  harbour: ['harbour', 'coast', 'land'],
  line: ['line'],
};

/** Whether `ground` suits a Wonder whose site is of `kind`, as far as what's on it goes. */
export const suits = (kind: WonderSiteKind, ground: WonderGround): boolean => {
  const buildable = ground.land && !ground.steep && !ground.taken;

  switch (kind) {
    case 'harbour':
      return ground.sea && ground.shore && !ground.quay && !ground.taken;
    case 'coast':
      return buildable && ground.shore;
    default:
      return buildable;
  }
};

/**
 * Where each of `cities`' Wonders stands, by its square's key. Each city in turn, by its seed, then its square, and
 *  each of its Wonders in the order the built-in set gives them (`byWonderOrder`), takes the square that fits it best
 *  of those its site's kind allows, or the next kind's where none does (a `harbour` on the coast, then any land; a
 *  `coast` on any land), and no square another Wonder took:
 *  - the nearest ring first, but a `line`'s the furthest, its city's outer edge;
 *  - then the ground it prefers, hills or a river, where it has a preference;
 *  - then a tile with no special of its land's own;
 *  - then by a seed from the city, the Wonder and the square, so each Wonder of a city has an order of its own.
 *  A Wonder that finds no square isn't placed: a city can have more Wonders than squares that suit them.
 */
export const wonderSites = (
  cities: readonly WonderCity[]
): Map<string, WonderPlace> => {
  const placed = new Map<string, WonderPlace>();

  [...cities]
    .sort((a, b) => a.seed - b.seed || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .forEach(({ at: city, seed, wonders, ground }) => {
      [...new Set(wonders)].sort(byWonderOrder).forEach((wonder) => {
        const { kind, prefers } = wonderSiteOf(wonder);

        for (const fallback of FALLBACK[kind]) {
          const outward = fallback === 'line' ? -1 : 1,
            ranked = ground
              .filter(
                (square) => !placed.has(square.at) && suits(fallback, square)
              )
              .map((square) => ({
                square,
                key: [
                  square.ring * outward,
                  prefers !== undefined && !square[prefers] ? 1 : 0,
                  square.special ? 1 : 0,
                  citySeed(`${seed}:${wonder}:${square.at}`),
                ],
              }))
              .sort((a, b) => {
                for (let index = 0; index < a.key.length; index++) {
                  const difference = a.key[index]! - b.key[index]!;

                  if (difference !== 0) {
                    return difference;
                  }
                }

                return a.square.at < b.square.at ? -1 : 1;
              });

          if (ranked.length > 0) {
            placed.set(ranked[0]!.square.at, { city, wonder, kind: fallback });

            return;
          }
        }
      });
    });

  return placed;
};

/** One square of a `line` Wonder's run (the Great Wall): its city, the squares of the run it joins, and its gate. */
export type WallPiece = {
  city: string;
  joins: string[];
  gate: boolean;
};

/** How many squares a `line` Wonder's run reaches each way from its own square, at most. */
export const WALL_REACH = 2;

/**
 * The runs of the `line` Wonders `placed` (the Great Wall), by square: from the Wonder's own square, its gate, along
 *  its city's edge each way, a square at a time through the squares beside it across an edge (`edges`, by key), as
 *  far as `WALL_REACH`: each the next of its city's squares as far out as the Wonder's own that suits it (`suits`),
 *  with no special, and no Wonder's or other run's; hills first, then by a seed from the city and the square. Chosen
 *  after every Wonder's square, so a run never moves one; a Wonder on a square shortens the run there. A run of one
 *  square, the Wonder's own, where none beside it suits.
 */
export const wallRuns = (
  cities: readonly WonderCity[],
  placed: ReadonlyMap<string, WonderPlace>,
  edges: (key: string) => readonly string[]
): Map<string, WallPiece> => {
  const runs = new Map<string, WallPiece>(),
    byCity = new Map(cities.map((city) => [city.at, city]));

  [...placed]
    .filter(([, { kind }]) => kind === 'line')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .forEach(([at, { city: cityAt }]) => {
      const city = byCity.get(cityAt);

      if (city === undefined) {
        return;
      }

      const grounds = new Map(city.ground.map((square) => [square.at, square])),
        ring = grounds.get(at)?.ring,
        open = (key: string): boolean => {
          const square = grounds.get(key);

          return (
            square !== undefined &&
            square.ring === ring &&
            suits('line', square) &&
            !square.special &&
            !placed.has(key) &&
            !runs.has(key)
          );
        },
        // The next square along from `end`, of those beside it across an edge that are open, hills first.
        next = (end: string): string | null =>
          edges(end)
            .filter(open)
            .map((key) => ({
              key,
              rank: [
                grounds.get(key)!.hill ? 0 : 1,
                citySeed(`${city.seed}:wall:${key}`),
              ],
            }))
            .sort(
              (a, b) =>
                a.rank[0]! - b.rank[0]! ||
                a.rank[1]! - b.rank[1]! ||
                (a.key < b.key ? -1 : 1)
            )[0]?.key ?? null,
        pieces: string[] = [at];

      runs.set(at, { city: cityAt, joins: [], gate: true });

      // Each way from its gate in turn, as far as it reaches.
      [0, 1].forEach(() => {
        let end = at;

        for (let step = 0; step < WALL_REACH; step++) {
          const along = next(end);

          if (along === null) {
            break;
          }

          runs.set(along, { city: cityAt, joins: [end], gate: false });
          runs.get(end)!.joins.push(along);
          pieces.push(along);
          end = along;
        }
      });

      // A run of one: the Wonder alone, as any other.
      if (pieces.length === 1) {
        runs.delete(at);
      }
    });

  return runs;
};

/**
 * How big a Wonder's plain placeholder is (plan 5.1), until the model set has its own (5.2): how wide across its front
 *  and how deep, the largest with room first.
 */
export const WONDER_FOOTINGS: readonly (readonly [number, number])[] = [
  [0.26, 0.2],
  [0.2, 0.16],
  [0.15, 0.12],
];

// How far round from north a Wonder's place on its square is tried, each way in turn, clockwise first, a thirty-second
//  of a turn at a time, as far as half a turn; and how much further out it's tried each time round.
const WONDER_TURN = Math.PI / 16,
  HALF_TURN = 16,
  WONDER_OUT = 0.02;

/** What's on a Wonder's square that it keeps clear of, and how far. */
export type WonderClear = {
  // Its lines: roads, railroads and the roads past its corners, kept `line` either side; one of no length, round it.
  lines: readonly (readonly [
    readonly [number, number],
    readonly [number, number]
  ])[];
  line: number;
  // The ways units walk from its middle into the cities beside it, where no road takes them, kept `lane` either side.
  lanes: readonly (readonly [
    readonly [number, number],
    readonly [number, number]
  ])[];
  lane: number;
  // The ways units walk off it to the land beside it, where no road takes them nor a city's there, kept `path` either
  //  side where there's room, and walked through where there's not.
  paths?: readonly (readonly [
    readonly [number, number],
    readonly [number, number]
  ])[];
  path?: number;
  // The rivers' channels through it, each line of each course and how far either side its bed reaches.
  channels: readonly (readonly [
    readonly [number, number],
    readonly [number, number],
    number
  ])[];
  // What's claimed its place there first (specials, a hut): where, and how far round it.
  taken: readonly (readonly [number, number, number])[];
  // How far from the square's middle a unit standing there keeps what's round it.
  stand: number;
  // How high the ground is at a point, below 0 under the water.
  ground: (u: number, v: number) => number;
  // At sea: it stands in the water, not out of it.
  afloat?: boolean;
  // The way it's looked for from, round the square's middle, as an angle from +u towards +v: north (-v) where none.
  from?: number;
  // The sizes tried, across and deep, the largest with room first: `WONDER_FOOTINGS` where none's given (a natural
  //  wonder's are its own).
  footings?: readonly (readonly [number, number])[];
};

// How many points across and along a Wonder's site its ground's looked at (`siteGrid`): 0.065 apart at the most, on
//  the largest of `WONDER_FOOTINGS`.
const SITE_GRID = 5;

/**
 * The points of a grid across a site with `corners` (`siteFootprint`, in order round it), `SITE_GRID` each way, its
 *  corners and edges among them: where its ground's looked at.
 */
export const siteGrid = (
  corners: readonly (readonly [number, number])[]
): [number, number][] => {
  const [a, b, c, d] = corners as [
      readonly [number, number],
      readonly [number, number],
      readonly [number, number],
      readonly [number, number]
    ],
    points: [number, number][] = [];

  for (let row = 0; row < SITE_GRID; row++) {
    for (let column = 0; column < SITE_GRID; column++) {
      const s = column / (SITE_GRID - 1),
        t = row / (SITE_GRID - 1);

      points.push([
        (a[0] * (1 - s) + b[0] * s) * (1 - t) + (d[0] * (1 - s) + c[0] * s) * t,
        (a[1] * (1 - s) + b[1] * s) * (1 - t) + (d[1] * (1 - s) + c[1] * s) * t,
      ]);
    }
  }

  return points;
};

/**
 * Where a Wonder's placeholder stands on its square at `place`: the largest of `WONDER_FOOTINGS` (or `clear`'s own) with
 *  room, facing the square's middle, where a unit stands: as near it as there's room, and at that distance as near
 *  north of it as there's room (or the way `clear` says to look from), so behind it where the largest fits there; on
 *  the square,
 *  with room to its edge, out of the water (or, `afloat`, in it) across it (`siteGrid`), and clear of what `clear`
 *  says. None where nothing has room. It's tried no further out than a little past where a square reaches on any grid
 *  (a diamond's corners are 0.71 from its middle).
 */
export const wonderSiteOn = (
  place: SprawlPlace,
  clear: WonderClear
): Site | null => {
  const [u, v] = place.centre,
    turns = Array.from({ length: HALF_TURN + 1 }, (_, step) => step).flatMap(
      (step) => (step === 0 || step === HALF_TURN ? [step] : [step, -step])
    ),
    strips = [
      ...clear.lines
        .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0)
        .map(([a, b]) => strip([a, b], clear.line)),
      ...clear.lanes
        .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0)
        .map(([a, b]) => strip([a, b], clear.lane)),
      ...clear.channels.map(([a, b, reach]) => channelStrip([a, b, reach])),
    ],
    // The ways units walk off it, each kept clear where there's room for the Wonder anywhere: first with them, then not.
    walking = [
      (clear.paths ?? [])
        .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0)
        .map(([a, b]) => strip([a, b], clear.path ?? 0)),
      [],
    ],
    // A road on its own, a line of no length: kept clear all round it.
    points = clear.lines
      .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) === 0)
      .map(([a]) => a),
    // Whether the ground at a point is what it stands on: out of the water, or, afloat, in it.
    grounded = ([gu, gv]: readonly [number, number]): boolean =>
      clear.afloat === true
        ? clear.ground(gu, gv) < 0
        : clear.ground(gu, gv) >= 0;

  for (const paths of walking.filter(
    (each, index) => index === 0 || walking[0]!.length > 0
  )) {
    for (const [width, depth] of clear.footings ?? WONDER_FOOTINGS) {
      for (
        let out = clear.stand + GAP + depth / 2;
        out - depth / 2 <= 0.75;
        out += WONDER_OUT
      ) {
        for (const turn of turns) {
          const angle = (clear.from ?? -Math.PI / 2) + turn * WONDER_TURN,
            at: [number, number] = [
              u + Math.cos(angle) * out,
              v + Math.sin(angle) * out,
            ],
            site: Site = {
              at,
              facing: Math.atan2(u - at[0], v - at[1]),
              width,
              depth,
            },
            corners = siteFootprint(site),
            edges = corners.map(([cu, cv], index): [number, number] => {
              const [nu, nv] = corners[(index + 1) % corners.length]!;

              return [(cu + nu) / 2, (cv + nv) / 2];
            });

          // The quickest looks first.
          if (
            fromSite([u, v], site) >= clear.stand + GAP - 1e-9 &&
            siteFootprint({
              ...site,
              width: width + GAP * 2,
              depth: depth + GAP * 2,
            }).every(([cu, cv]) => place.owns(cu, cv)) &&
            // Its middle, corners and edges' middles first, as most that fail do there; then a grid across it, so
            //  no spit of land or inlet as wide as the grid's points are apart is under it (#1483).
            [at, ...corners, ...edges].every(grounded) &&
            siteGrid(corners).every(grounded) &&
            clear.taken.every(
              ([tu, tv, room]) => fromFootprint([tu, tv], corners) >= room + GAP
            ) &&
            points.every(
              (point) => fromFootprint(point, corners) >= clear.line + GAP
            ) &&
            [...strips, ...paths].every(
              (each) =>
                boxesApart(corners, each, GAP) || apart(corners, each, GAP)
            )
          ) {
            return site;
          }
        }
      }
    }
  }

  return null;
};

export default wonderSites;
