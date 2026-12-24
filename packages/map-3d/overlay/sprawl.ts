// A city's sprawl on its own square on the 3D map (docs/3d-renderer.md §7.2, plan 4.1): a plaza at its middle, streets
//  from it out to each way a road comes in and down to its quay, and lots along them and round them, each holding a
//  building. Pure, and seeded from the city: the same city at the same size, on the same roads, is laid out the same
//  every time.
//
// - The lots are one seeded sequence, nearest the middle first: rows along its streets and lanes, and a jostled grid
//   over the rest of the square behind them. A city of a size takes that many from the front: one that grows keeps its
//   buildings and adds the next out; one that shrinks loses the outermost. Nothing about a lot hangs on the size but
//   its storeys.
// - Side streets, lanes narrower than its streets, run round its middle and out from it between its streets
//   (`lanesFor`): seeded, so the same city has the same lanes at every size, and gently bent, not ruled straight. They
//   go nowhere out of the city, so its walls have no gate for them.
// - A lot in a row beside a street or a lane is set along it, its front the same small way back from its edge, and
//   faces it, square to it, so the houses line it; any other faces the plaza.
// - Each building's footprint, out to its eaves, is clear of the streets, the plaza, the stand of a unit in front of
//   the buildings and the ring at its feet, and every lot before it, and inside the walls' ring. So a road built to the
//   city runs a street in through the lots in its way, rather than laying the city out afresh.
// - From size 4, its houses spill onto its neighbours' squares (`suburb`): each neighbour lays them on its own ground,
//   as each square lays its own half of a road, by how far out the city has spread, so it needs to know only its
//   neighbours.

import type {
  BuildingStyle,
  Era,
  EraShares,
} from '@civ-clone/ui-protocol/types';
import {
  FOOTINGS,
  Footing,
  LANDMARKS,
  Landmark,
  PluginLandmark,
  footingOf,
} from './landmarks';
import type { PierBeside } from './docks';

/** A square a city stands on, as the overlay knows it (`OverlayPlace`). */
export type SprawlPlace = {
  centre: readonly [number, number];
  // The middle of the neighbour `offset` away, at the copy of the world nearest this square.
  toward(offset: readonly [number, number]): readonly [number, number];
  // Whether a point is on this square.
  owns(u: number, v: number): boolean;
  // Where a street out towards the neighbour `offset` away leaves the square, where it's not halfway to it: beside a
  //  river linking them, on the bank the road it meets keeps to (`bankEnd`, `banks.ts`).
  edge?(offset: readonly [number, number]): readonly [number, number] | null;
};

/**
 * A lot: where its building stands, how wide its footprint is (a square, out to its roof's eaves), which way its front
 *  faces (as `atan2` of the way, `u` then `v`), how many storeys it has, and which of a city's roofs it has, as a share
 *  from 0 to 1, its own however many lots a street clears before it.
 */
export type Lot = {
  at: [number, number];
  width: number;
  facing: number;
  storeys: number;
  roof: number;
};

/**
 * A landmark's place in a city (`landmarks.ts`): where its middle is, which way its front faces (as a lot's, `atan2` of
 *  the way, `u` then `v`), how wide it is across its front, and how deep.
 */
export type Site = {
  at: [number, number];
  facing: number;
  width: number;
  depth: number;
};

/**
 * A city laid out: its plaza, its streets (each from the plaza's edge to the edge of the square), its lots, and where
 *  each of its landmarks stands, those it has where there's room (`landmarks.ts`): missing with none.
 */
export type CityLayout = {
  plaza: { at: readonly [number, number]; radius: number };
  streets: [readonly [number, number], readonly [number, number]][];
  // Its side streets (`lanesFor`), each a run of points, `LANE` wide: what's left of them clear of its landmarks.
  lanes: (readonly [number, number])[][];
  lots: Lot[];
  sites?: { [landmark in Landmark]?: Site };
  // Where each of a game's plugin's buildings it has that the map draws as a landmark stands (`PluginLandmark`), by
  //  type name, where there's room: missing with none.
  pluginSites?: { [name: string]: Site };
};

/**
 * What a city's sprawl is laid out from: its seed, how many lots it has built (`lotsFor`), how many storeys taller
 *  those near its middle stand (`tierFor`), the ways its streets go out, and its neighbours of sea, one of which its
 *  quay's street goes down to, by their offsets. In civil disorder, how many columns of smoke rise from fires on its
 *  roofs (`disorder.ts`); celebrating, how many flags fly from its roofs (`celebration.ts`): each none, or missing,
 *  when it isn't. The era its buildings are built in (`eras.ts`), its owner's age (D9): missing with none, so it's
 *  laid as it always has been. Its lots are the same in every era. Whether it has walls (`walled`, a rival's as its
 *  stand-in says), standing on the ring `WALLS` keeps for them: missing where it hasn't. The buildings of its own the
 *  map draws as landmarks (`landmarks.ts`), your own city's, by type name, in their order there: missing with none.
 *  And those of a game's plugin's buildings it has that the map draws as landmarks, each drawn as a built-in one
 *  (`pluginLandmarksOf`), in their names' order: missing with none.
 */
export type CityPlan = {
  seed: number;
  lots: number;
  tier: number;
  ways: (readonly [number, number])[];
  sea: (readonly [number, number])[];
  disorder?: number;
  celebration?: number;
  era?: Era;
  // How much of that era, and those before it, its owner knows (0 to 1 each), which of its houses are built in which
  //  (`lotEraOf`): missing where the rules send none, when they're all in it.
  eraShares?: EraShares;
  // The tradition its houses are built in, its owner's civilization's (`STYLES` in `eras.ts`): missing with none, when
  //  they're built as each era's are.
  style?: BuildingStyle;
  walled?: true;
  landmarks?: Landmark[];
  pluginLandmarks?: PluginLandmark[];
  // Docks out from its quay (`docks.ts`), where it has a Harbour and the sea's beside it.
  docks?: true;
  // The piers of the cities beside it laid before its own, which its own keeps clear of (`pierOf`, #1468): missing
  //  where there are none.
  piersBeside?: PierBeside[];
  // Its owner's two colours (`coloursOf`), which its barracks' flag flies: none where its owner, or their colours,
  //  aren't known.
  colours?: readonly [string, string, string?];
};

/**
 * A city's walls: the ring they stand on, from the square's middle, and how far they reach from it each way, their
 *  towers too: its buildings inside, the houses it spreads round it outside.
 */
export const WALLS = { radius: 0.42, thickness: 0.025 } as const;

/** How far from the middle a building reaches, at the most: the walls' inner edge. */
export const SPRAWL_REACH = WALLS.radius - WALLS.thickness;

/** How far across the plaza is, from the middle. */
export const PLAZA = 0.07;

/** How wide a street is. */
export const STREET = 0.04;

/** How wide a side street is. */
export const LANE = 0.026;

/**
 * How far round the spot in front of the buildings where a unit stands is kept clear: its stand, and the ring at the
 *  feet of the one awaiting orders, or a fortified one's bank.
 */
export const UNIT_ROOM = 0.25;

/** The room left round each building, at the least. */
export const GAP = 0.004;

/** How far back from the edge of the street or lane it's beside a house's front stands. */
export const FRONTAGE = 0.008;

// How far apart lots are laid, before they're jostled, and how far they're jostled.
const SPACING = 0.08,
  JOSTLE = 0.012;

// How wide a building's footprint is at the narrowest, and how much wider some are.
const NARROWEST = 0.045,
  WIDER = 0.02;

// Mixed into the city's seed for its roofs, so they're seeded apart from where its lots stand.
const ROOFED = 0x2545f491;

// How far out from the middle buildings stand taller as the city grows.
const MIDDLE = 0.18;

// How many lots a city has at the most on its own square, and how many it has at size 1.
const MOST = 30,
  FIRST = 5;

/** How many lots a city of `size` has built on its own square: more as it grows, up to as many as fit. */
export const lotsFor = (size: number): number =>
  Math.min(MOST, FIRST + Math.max(0, size - 1) * 2);

/** How many storeys taller the buildings near a city's middle stand at `size`: one more each six sizes. */
export const tierFor = (size: number): number =>
  Math.floor(Math.max(0, size - 1) / 6);

/** A number for a city from a string that names it, its square (`townSeedOf`): the same every time. */
export const citySeed = (id: string): number => {
  let hash = 2166136261;

  for (let index = 0; index < id.length; index++) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 16777619);
  }

  return hash >>> 0;
};

/**
 * What a city seeded `seed` of `size` is laid out from, with its streets out the `ways`, and the `sea` beside it; and,
 *  in civil disorder, its fires' columns (`disorder`, from `disorder.ts`'s `disorderColumns`), none when it isn't;
 *  celebrating, its flags (`celebration`); the era it's built in, none with no era; whether it's `walled`; its
 *  `landmarks`, those of its buildings the map draws so; whether it has `docks`, a Harbour's, where it's beside
 *  the sea; how much of its era and those before its owner knows, where the rules say; and its `pluginLandmarks`,
 *  those of a game's plugin's buildings the map draws so.
 */
export const planFor = (
  seed: number,
  size: number,
  ways: readonly (readonly [number, number])[],
  sea: readonly (readonly [number, number])[] = [],
  disorder = 0,
  celebration = 0,
  era: Era | null = null,
  walled = false,
  landmarks: readonly Landmark[] = [],
  docks = false,
  eraShares: EraShares | null = null,
  style: BuildingStyle | null = null,
  pluginLandmarks: readonly PluginLandmark[] = []
): CityPlan => ({
  seed,
  lots: lotsFor(size),
  tier: tierFor(size),
  ways: [...ways],
  sea: [...sea],
  ...(disorder > 0 ? { disorder } : {}),
  ...(celebration > 0 ? { celebration } : {}),
  ...(era ? { era } : {}),
  ...(era && eraShares !== null ? { eraShares } : {}),
  ...(style ? { style } : {}),
  ...(walled ? { walled: true as const } : {}),
  ...(landmarks.length > 0 ? { landmarks: [...landmarks] } : {}),
  ...(docks && sea.length > 0 ? { docks: true as const } : {}),
  ...(pluginLandmarks.length > 0
    ? { pluginLandmarks: pluginLandmarks.map((landmark) => ({ ...landmark })) }
    : {}),
});

/**
 * The way down to the quay of a city on the square at `place`, beside the `sea` (its neighbours' offsets): the one most
 *  nearly the way they lie on the ground, taken together, so it has one quay however much sea's beside it. None, with
 *  none.
 */
export const quayOf = (
  place: SprawlPlace,
  sea: readonly (readonly [number, number])[]
): (readonly [number, number])[] => {
  const [u, v] = place.centre,
    ways = sea.map((offset) => {
      const [nu, nv] = place.toward(offset),
        length = Math.hypot(nu - u, nv - v);

      return {
        offset,
        du: length === 0 ? 0 : (nu - u) / length,
        dv: length === 0 ? 0 : (nv - v) / length,
      };
    }),
    su = ways.reduce((sum, { du }) => sum + du, 0),
    sv = ways.reduce((sum, { dv }) => sum + dv, 0),
    most = ({ du, dv }: { du: number; dv: number }): number =>
      du * su + dv * sv;

  return ways.length === 0
    ? []
    : [
        ways.reduce((best, way) => (most(way) > most(best) ? way : best))
          .offset,
      ];
};

/** A share, 0 to 1, from a seed and a number: the same each time. */
export const share = (seed: number, n: number): number => {
  let h = Math.imul(seed ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);

  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;

  return (h >>> 0) / 4294967296;
};

type Point = readonly [number, number];

// Where `p` falls along the segment `a`–`b`, from 0 at `a` to 1 at `b`, past them off its ends.
const along = (p: Point, a: Point, b: Point): number => {
  const du = b[0] - a[0],
    dv = b[1] - a[1],
    length = du * du + dv * dv;

  return length === 0 ? 0 : ((p[0] - a[0]) * du + (p[1] - a[1]) * dv) / length;
};

/** A site's footprint: its four corners, turned to face its way, `width` across its front and `depth` deep. */
export const siteFootprint = ({
  at: [u, v],
  facing,
  width,
  depth,
}: Site): Point[] => {
  const across = [
      (Math.cos(facing) * width) / 2,
      (-Math.sin(facing) * width) / 2,
    ],
    ahead = [(Math.sin(facing) * depth) / 2, (Math.cos(facing) * depth) / 2];

  return [
    [u - across[0]! - ahead[0]!, v - across[1]! - ahead[1]!],
    [u + across[0]! - ahead[0]!, v + across[1]! - ahead[1]!],
    [u + across[0]! + ahead[0]!, v + across[1]! + ahead[1]!],
    [u - across[0]! + ahead[0]!, v - across[1]! + ahead[1]!],
  ];
};

/** How far the point `at` is from the site `site`, or none inside it. */
export const fromSite = (
  [pu, pv]: Point,
  { at: [u, v], facing, width, depth }: Site
): number => {
  const du = pu - u,
    dv = pv - v,
    across = du * Math.cos(facing) - dv * Math.sin(facing),
    ahead = du * Math.sin(facing) + dv * Math.cos(facing);

  return Math.hypot(
    Math.max(0, Math.abs(across) - width / 2),
    Math.max(0, Math.abs(ahead) - depth / 2)
  );
};

/** A lot's footprint: its four corners, turned to face its way. */
export const footprintOf = ({
  at: [u, v],
  width,
  facing,
}: Pick<Lot, 'at' | 'width' | 'facing'>): Point[] => {
  const half = width / 2,
    // Across its front, and the way it faces.
    across = [Math.cos(facing) * half, -Math.sin(facing) * half],
    ahead = [Math.sin(facing) * half, Math.cos(facing) * half];

  return [
    [u - across[0]! - ahead[0]!, v - across[1]! - ahead[1]!],
    [u + across[0]! - ahead[0]!, v + across[1]! - ahead[1]!],
    [u + across[0]! + ahead[0]!, v + across[1]! + ahead[1]!],
    [u - across[0]! + ahead[0]!, v - across[1]! + ahead[1]!],
  ];
};

/** A strip `wide` across along a segment: its four corners. */
export const stripAcross = (
  [a, b]: readonly [Point, Point],
  wide: number
): Point[] => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
    nu = (-(b[1] - a[1]) / length) * (wide / 2),
    nv = ((b[0] - a[0]) / length) * (wide / 2);

  return [
    [a[0] + nu, a[1] + nv],
    [b[0] + nu, b[1] + nv],
    [b[0] - nu, b[1] - nv],
    [a[0] - nu, a[1] - nv],
  ];
};

/** A street's strip: its four corners, `STREET` wide. */
export const stripOf = (street: readonly [Point, Point]): Point[] =>
  stripAcross(street, STREET);

/** Whether two convex shapes, by their corners in order, are at least `gap` apart, along one of their sides' ways. */
export const apart = (p: Point[], q: Point[], gap: number): boolean => {
  // By loops rather than arrays, as a city's sprawl asks it thousands of times: a side of no length has no way.
  for (const shape of [p, q]) {
    for (let index = 0; index < shape.length; index++) {
      const corner = shape[index]!,
        next = shape[(index + 1) % shape.length]!,
        length = Math.hypot(next[0] - corner[0], next[1] - corner[1]),
        nu = -(next[1] - corner[1]) / length,
        nv = (next[0] - corner[0]) / length;

      if (!(length > 0)) {
        continue;
      }

      let pLow = Infinity,
        pHigh = -Infinity,
        qLow = Infinity,
        qHigh = -Infinity;

      for (const [u, v] of p) {
        const onto = u * nu + v * nv;

        pLow = Math.min(pLow, onto);
        pHigh = Math.max(pHigh, onto);
      }

      for (const [u, v] of q) {
        const onto = u * nu + v * nv;

        qLow = Math.min(qLow, onto);
        qHigh = Math.max(qHigh, onto);
      }

      if (qLow - pHigh >= gap || pLow - qHigh >= gap) {
        return true;
      }
    }
  }

  return false;
};

/** How far the point `at` is from the footprint `corners` (a square, turned), or none inside it. */
export const fromFootprint = (at: Point, corners: Point[]): number => {
  const [a, b, , d] = corners as [Point, Point, Point, Point],
    // How far along each side it is, and how far past their ends.
    across = along(at, a, b),
    ahead = along(at, a, d),
    width = Math.hypot(b[0] - a[0], b[1] - a[1]);

  return (
    Math.hypot(
      Math.max(0, -across, across - 1),
      Math.max(0, -ahead, ahead - 1)
    ) * width
  );
};

// How far round from its heading a landmark's site is tried, each way in turn, clockwise first (east, from north), a
//  thirty-second of a turn at a time, as far as its footing says, half a turn at the most; and how much further out
//  it's tried each time round. Half a turn either way is the same way, tried once.
const SITE_TURN = Math.PI / 16,
  HALF_TURN = 16,
  SITE_STEP = 0.02;

/**
 * Where a landmark stands, as its `footing` (`landmarks.ts`) has it, in a city on the square at `place`: facing its
 *  middle, as near it as there's room, and as near its heading as there's room; on its square, inside its walls, and
 *  clear of its plaza, its streets (`strips`), the spot `inFront` where its units stand, and the landmarks found room
 *  for before it (`taken`, their footprints). None where there's no room.
 */
const siteFor = (
  place: SprawlPlace,
  strips: Point[][],
  inFront: Point,
  taken: readonly Point[][],
  { width, depth, heading, round }: Footing,
  // How far out its middle may be, at the most.
  furthest = Infinity
): Site | undefined => {
  const [u, v] = place.centre,
    turns = Array.from(
      { length: Math.min(round, HALF_TURN) + 1 },
      (_, step) => step
    ).flatMap((step) =>
      step === 0 || step === HALF_TURN ? [step] : [step, -step]
    );

  for (
    let out = PLAZA + GAP + depth / 2;
    out + depth / 2 <= SPRAWL_REACH - GAP && out <= furthest + 1e-9;
    out += SITE_STEP
  ) {
    for (const turn of turns) {
      const angle = -Math.PI / 2 + heading + turn * SITE_TURN,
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
        corners = siteFootprint(site);

      // The quickest looks first.
      if (
        fromSite([u, v], site) >= PLAZA + GAP - 1e-9 &&
        fromSite(inFront, site) >= UNIT_ROOM + GAP &&
        corners.every(
          ([cu, cv]) => Math.hypot(cu - u, cv - v) <= SPRAWL_REACH - GAP
        ) &&
        taken.every((other) => apart(corners, other, GAP)) &&
        strips.every((strip) => apart(corners, strip, GAP)) &&
        corners.every(([cu, cv]) => place.owns(cu, cv))
      ) {
        return site;
      }
    }
  }

  return undefined;
};

// Its ring lane: how far out it runs, give or take, by its seed, and how much each of its points is moved in or out
//  of that, so it wanders; how many points it has round. Its lanes out: how many it's tried with, how near the way a
//  street goes one may run at the least, so it's between them, and how far its middle's thrown to one side; where it
//  stops short of the walls.
const RING = 0.205,
  RING_SPREAD = 0.012,
  RING_WANDER = 0.008,
  RING_POINTS = 18,
  LANES_OUT = 4,
  LANE_FROM_STREET = 0.5,
  LANE_BEND = 0.018,
  LANE_SHORT = 0.02;

// Mixed into the city's seed for its lanes, so they're seeded apart from its lots, and for its rows of lots along its
//  streets and lanes; how many lots a row has at the most, and the room between two in a row.
const LANED = 0x5bd1e995,
  ROWED = 0x27d4eb2f,
  ROW_MOST = 12,
  ROW_GAP = GAP * 1.5;

/**
 * A city's side streets on the square at `place`, seeded `seed`, with its `streets`: a lane round its middle, wandering
 *  a little in and out, and lanes out from it towards its walls, between its streets, each bent a little to one side.
 *  Each a run of points, cut where it would leave its square or reach its walls. Only the lanes out hang on its
 *  streets, one too near the way a street goes left out, so a road built to it changes no more than that.
 */
export const lanesFor = (
  place: SprawlPlace,
  seed: number,
  streets: readonly (readonly [Point, Point])[]
): Point[][] => {
  const [u, v] = place.centre,
    laned = seed ^ LANED,
    radius = RING + (share(laned, 0) - 0.5) * 2 * RING_SPREAD,
    turned = share(laned, 1) * Math.PI * 2,
    fits = ([pu, pv]: Point): boolean =>
      place.owns(pu, pv) &&
      Math.hypot(pu - u, pv - v) <= SPRAWL_REACH - LANE / 2 - GAP,
    // Runs of points, cut where one doesn't fit.
    runsOf = (points: Point[]): Point[][] =>
      points
        .reduce<Point[][]>(
          (runs, point) => {
            if (fits(point)) {
              runs[runs.length - 1]!.push(point);
            } else if (runs[runs.length - 1]!.length > 0) {
              runs.push([]);
            }

            return runs;
          },
          [[]]
        )
        .filter((run) => run.length > 1),
    ringAt = (angle: number, n: number): Point => {
      const out = radius + (share(laned, 2 + n) - 0.5) * 2 * RING_WANDER;

      return [u + Math.cos(angle) * out, v + Math.sin(angle) * out];
    },
    ring = Array.from({ length: RING_POINTS }, (_, n) =>
      ringAt(turned + (n / RING_POINTS) * Math.PI * 2, n)
    ),
    // Round from where it's cut, if it is, so a run that wraps round isn't in two.
    cut = ring.findIndex((point) => !fits(point)),
    rings =
      cut === -1
        ? [[...ring, ring[0]!]]
        : runsOf([...ring.slice(cut), ...ring.slice(0, cut)]),
    ways = streets.map(([a, b]) => Math.atan2(b[1] - a[1], b[0] - a[0])),
    out = Array.from({ length: LANES_OUT }, (_, n) => {
      const angle =
        turned +
        (n / LANES_OUT) * Math.PI * 2 +
        // No further either way than leaves two neighbours far enough apart that one street is too near only one.
        (share(laned, 40 + n) - 0.5) *
          ((Math.PI * 2) / LANES_OUT - LANE_FROM_STREET * 2);

      return { angle, n };
    })
      .filter(({ angle }) =>
        ways.every(
          (way) =>
            Math.abs(
              Math.atan2(Math.sin(angle - way), Math.cos(angle - way))
            ) >= LANE_FROM_STREET
        )
      )
      .flatMap(({ angle, n }) => {
        const from = radius,
          to = SPRAWL_REACH - LANE_SHORT,
          middle = (from + to) / 2,
          bend = (share(laned, 50 + n) - 0.5) * 2 * LANE_BEND,
          at = (r: number, side: number): Point => [
            u + Math.cos(angle) * r - Math.sin(angle) * side,
            v + Math.sin(angle) * r + Math.cos(angle) * side,
          ];

        return runsOf([at(from, 0), at(middle, bend), at(to, 0)]);
      });

  return [...rings, ...out];
};

/** A run of points' segments, each from one point to the next. */
export const segmentsOf = (run: readonly Point[]): [Point, Point][] =>
  run.slice(1).map((point, index) => [run[index]!, point]);

/**
 * The sprawl of a city planned as `plan` on the square at `place`, with streets out the plan's ways (its neighbours'
 *  offsets: those a road comes in from, and its quay's), and a unit's spot kept clear at `inFront`.
 */
export const sprawl = (
  place: SprawlPlace,
  {
    seed,
    lots: built,
    tier,
    ways,
    sea,
    landmarks = [],
    pluginLandmarks = [],
  }: CityPlan,
  inFront: Point
): CityLayout => {
  const [u, v] = place.centre,
    streets = [
      ...ways.map((offset) => ({ offset, road: true })),
      ...quayOf(place, sea).map((offset) => ({ offset, road: false })),
    ].flatMap(({ offset, road }): [Point, Point][] => {
      const [nu, nv] = place.toward(offset),
        beside = road ? place.edge?.(offset) ?? null : null,
        edge: [number, number] =
          beside === null
            ? [(u + nu) / 2, (v + nv) / 2]
            : [beside[0], beside[1]],
        du = edge[0] - u,
        dv = edge[1] - v,
        length = Math.hypot(du, dv);

      return length === 0
        ? []
        : [[[u + (du / length) * PLAZA, v + (dv / length) * PLAZA], edge]];
    }),
    strips = streets.map(stripOf),
    // Its side streets, and their segments' strips, which its lots keep clear of as they do its streets'.
    lanes = lanesFor(place, seed, streets),
    laneSegments = lanes.flatMap(segmentsOf),
    laneStrips = laneSegments.map((segment) => stripAcross(segment, LANE)),
    // Where its landmarks stand (`landmarks.ts`), each facing its middle, as near it as there's room and as near the
    //  way its footing has it (a palace behind its plaza, to the north, away from its units, so it's seen past them
    //  from the south), round either way and further out where its streets or those before it are in the way. Each
    //  is found room for alike whether the city has them or not, so its place never moves as others are built or
    //  sold; and kept where it would stand with no streets while that's clear, so a road built into the city moves
    //  only those in its way and those they push aside (#1442, `sitesFor`). On its square, inside its walls, and
    //  clear of the plaza, its streets and its units.
    //  None for one where there's no room anywhere.
    sites = sitesFor(place, strips, inFront, landmarks),
    present = landmarks.flatMap((landmark): [Landmark, Site][] => {
      const site = sites[landmark];

      return site === undefined ? [] : [[landmark, site]];
    }),
    // A game's plugin's, found room for after every one built in, so none of those moves for one.
    pluginSites = pluginSitesFor(
      place,
      strips,
      inFront,
      landmarks,
      pluginLandmarks
    ),
    landmarkCorners = [
      ...present.map(([, site]) => site),
      ...Object.values(pluginSites),
    ].map(siteFootprint),
    // Its streets and lanes, each segment with how wide it is.
    fronts = [
      ...streets.map((segment) => ({ segment, wide: STREET })),
      ...laneSegments.map((segment) => ({ segment, wide: LANE })),
    ],
    // Whether a lot `width` wide at `at` is beside a street or a lane, across from it within its own width of its edge,
    //  where the row along it stands rather than a lot facing the plaza.
    besideAWay = (at: Point, width: number): boolean =>
      fronts.some(({ segment: [a, b], wide }) => {
        const t = along(at, a, b),
          near: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

        return (
          t >= 0 &&
          t <= 1 &&
          Math.hypot(near[0] - at[0], near[1] - at[1]) <= wide / 2 + width + GAP
        );
      }),
    cells = Math.ceil(SPRAWL_REACH / SPACING),
    candidates: (Lot & { order: number })[] = [];

  // A grid over the square, each lot jostled from its corner, and ordered by how far out it is, jostled too.
  for (let j = -cells; j <= cells; j++) {
    for (let i = -cells; i <= cells; i++) {
      const n = (j + cells) * (cells * 2 + 1) + (i + cells),
        at: [number, number] = [
          u + i * SPACING + (share(seed, n * 4) - 0.5) * 2 * JOSTLE,
          v + j * SPACING + (share(seed, n * 4 + 1) - 0.5) * 2 * JOSTLE,
        ],
        out = Math.hypot(at[0] - u, at[1] - v),
        width = NARROWEST + share(seed, n * 4 + 2) * WIDER;

      if (out > SPRAWL_REACH || !place.owns(at[0], at[1])) {
        continue;
      }

      if (besideAWay(at, width)) {
        continue;
      }

      candidates.push({
        at,
        width,
        facing: Math.atan2(u - at[0], v - at[1]),
        roof: share(seed ^ ROOFED, n),
        // Taller near the middle as the city grows, and some a storey taller anyway.
        storeys:
          1 +
          (out < MIDDLE ? tier : 0) +
          (share(seed, n * 4 + 3) < 0.2 ? 1 : 0),
        order: out + share(seed, n * 4 + 3) * 0.03,
      });
    }
  }

  // Rows along each side of each street and lane, from its start: each lot set its own width along it, the room left
  //  round each between them, its front `FRONTAGE` back from the edge, facing it. Seeded by where the segment starts,
  //  from the middle, so a street or a lane keeps its row however many others there are.
  fronts.forEach(({ segment: [a, b], wide }) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
      du = (b[0] - a[0]) / length,
      dv = (b[1] - a[1]) / length,
      key =
        (Math.round((a[0] - u) * 4096) * 65537 +
          Math.round((a[1] - v) * 4096)) >>>
        0,
      rowed = (seed ^ ROWED ^ key) >>> 0;

    [-1, 1].forEach((side) => {
      for (let k = 0, s = 0; k < ROW_MOST; k++) {
        const n = (side + 1) * ROW_MOST + k,
          width = NARROWEST + share(rowed, n * 4) * WIDER,
          middle = s + width / 2,
          off = wide / 2 + FRONTAGE + width / 2;

        s += width + ROW_GAP;

        if (middle > length) {
          break;
        }

        const at: [number, number] = [
            a[0] + du * middle - dv * off * side,
            a[1] + dv * middle + du * off * side,
          ],
          out = Math.hypot(at[0] - u, at[1] - v);

        if (out > SPRAWL_REACH || !place.owns(at[0], at[1])) {
          continue;
        }

        candidates.push({
          at,
          width,
          // Facing across to the way.
          facing: Math.atan2(dv * side, -du * side),
          roof: share((seed ^ ROOFED ^ key) >>> 0, n),
          storeys:
            1 +
            (out < MIDDLE ? tier : 0) +
            (share(rowed, n * 4 + 3) < 0.2 ? 1 : 0),
          order: out + share(rowed, n * 4 + 3) * 0.03,
        });
      }
    });
  });

  candidates.sort((a, b) => a.order - b.order);

  // Each in turn, where it's clear of everything and every lot before it: the same lots whatever the size, so a size
  //  takes them from the front.
  const lots: Lot[] = [],
    footprints: Point[][] = [];

  candidates.forEach(({ at, width, facing, storeys, roof }) => {
    const footprint = footprintOf({ at, width, facing });

    if (
      footprint.every(
        ([cu, cv]) => Math.hypot(cu - u, cv - v) <= SPRAWL_REACH - GAP
      ) &&
      fromFootprint([u, v], footprint) >= PLAZA + GAP &&
      fromFootprint(inFront, footprint) >= UNIT_ROOM + GAP &&
      strips.every((strip) => apart(footprint, strip, GAP)) &&
      laneStrips.every((strip) => apart(footprint, strip, GAP)) &&
      footprints.every((other) => apart(footprint, other, GAP))
    ) {
      lots.push({ at, width, facing, storeys, roof });
      footprints.push(footprint);
    }
  });

  // Those in its landmarks' way gone, and no others in their place: so the same city's houses but those are all
  //  where they'd be if it had none of them, whatever its size, a size taking its houses from the front of those left,
  //  the next lots out making it up.
  return {
    plaza: { at: [u, v], radius: PLAZA },
    streets,
    // Its lanes, cut where a landmark stands on them: it takes their place.
    lanes: lanes.flatMap((run) =>
      landmarkCorners.length === 0
        ? [run]
        : segmentsOf(run)
            .reduce<Point[][]>(
              (runs, segment) => {
                const last = runs[runs.length - 1]!;

                if (
                  landmarkCorners.every((corners) =>
                    apart(stripAcross(segment, LANE), corners, GAP)
                  )
                ) {
                  if (last.length === 0) {
                    last.push(segment[0]);
                  }

                  last.push(segment[1]);
                } else if (last.length > 0) {
                  runs.push([]);
                }

                return runs;
              },
              [[]]
            )
            .filter((each) => each.length > 1)
    ),
    lots: lots
      .filter((_, index) =>
        landmarkCorners.every((corners) =>
          apart(footprints[index]!, corners, GAP)
        )
      )
      .slice(0, built),
    ...(present.length === 0 ? {} : { sites: Object.fromEntries(present) }),
    ...(Object.keys(pluginSites).length === 0 ? {} : { pluginSites }),
  };
};

/**
 * How much further out from a city's middle a landmark that must move may be found room for, clear of those after it
 *  that nothing's yet in the way of where they'd stand with no streets, before it's found room nearer, clear only of
 *  those before it, moving those after it in its way (#1442).
 */
export const LANDMARK_SHIFT = 0.15;

// What's been found for a square's landmarks with each set of streets, as far down their order as has been asked for:
//  where each stands with no streets (`unstreeted`), those of them its streets are clear of (`clear`, their
//  footprints), and where each stands with them (`found`, and `taken`, their footprints). A city's landmarks are found
//  room for alike whichever it has, which this depends on: so one asked about again with no more of them is only
//  looked up, and with more, carried on from where it was left. Kept with the place itself, which is taken never to
//  change where it is or what it owns: the map makes one anew for each square it draws, so this is for those who keep
//  one, a suite laying one city out with every mix of its landmarks.
type Sited = {
  unstreeted: (Site | undefined)[];
  clear: (Point[] | null)[];
  taken: Point[][];
  found: (Site | undefined)[];
  // Where a game's plugin's landmarks stand (`pluginSitesFor`), by which they are and which built-in ones the city has.
  plugins: Map<string, (Site | undefined)[]>;
};

const sited = new WeakMap<SprawlPlace, Map<string, Sited>>();

/**
 * Where each landmark the map draws (`LANDMARKS`) stands in a city on the square at `place`, with its streets'
 *  `strips` and its units at `inFront`, if there's room for it (#1442). First where each would stand with no streets,
 *  in their order, clear of those before it. Then, in their order, each kept there where its streets and those found
 *  room for before it are clear of it; or else found room for as near its heading as there's room: clear of those
 *  after it that no street or landmark's yet in the way of there, if that's no more than `LANDMARK_SHIFT` further
 *  out, or else clear only of those before it. So a road built into the city, or lost, moves only the landmarks in
 *  its way and those they push aside, the same ones whatever order its roads were built in. Building or selling one
 *  moves none, as all are found room for alike whether the city has them or not.
 */
const sitesFor = (
  place: SprawlPlace,
  strips: Point[][],
  inFront: Point,
  has: readonly Landmark[]
): { [landmark in Landmark]?: Site } => {
  const last = Math.max(
    ...has.map((landmark) => LANDMARKS.indexOf(landmark)),
    -1
  );

  if (last < 0) {
    return {};
  }

  const { found } = sitedTo(place, strips, inFront, last);

  return Object.fromEntries(
    LANDMARKS.slice(0, last + 1).flatMap(
      (landmark, index): [Landmark, Site][] => {
        const site = found[index];

        // Its own copy, as a caller may keep it.
        return site === undefined
          ? []
          : [[landmark, { ...site, at: [...site.at] }]];
      }
    )
  );
};

/**
 * Where each of a game's plugin's landmarks a city on the square at `place` has stands (`PluginLandmark`), in their
 *  order, with its streets' `strips` and its units at `inFront`, if there's room for it. After every landmark the map
 *  draws (`LANDMARKS`) is found room for, as `sitesFor` finds it, so none of those ever moves for one: each as near the
 *  middle and its heading as there's room, clear of all of those, whether the city has them or not, and of those of its
 *  plugin's before it; or, where there's no room for it so, clear only of the built-in ones the city `has`. So one
 *  stays where it is as the built-in ones are built or sold while there's room for it clear of them all, but may move
 *  as another of a plugin's that comes before it is built or sold.
 */
const pluginSitesFor = (
  place: SprawlPlace,
  strips: Point[][],
  inFront: Point,
  has: readonly Landmark[],
  plugins: readonly PluginLandmark[]
): { [name: string]: Site } => {
  if (plugins.length === 0) {
    return {};
  }

  const sited = sitedTo(place, strips, inFront, LANDMARKS.length - 1),
    key = JSON.stringify([plugins, [...has].sort()]);

  if (!sited.plugins.has(key)) {
    const { found, taken } = sited,
      // The footprints of the built-in ones it has, the least its plugin's must be clear of.
      own = LANDMARKS.flatMap((landmark, index) => {
        const site = found[index];

        return site !== undefined && has.includes(landmark)
          ? [siteFootprint(site)]
          : [];
      }),
      // Its plugin's found room for so far: never in `taken`, which every city on the square shares.
      theirs: Point[][] = [];

    sited.plugins.set(
      key,
      plugins.map((landmark) => {
        const footing = footingOf(landmark),
          site =
            siteFor(place, strips, inFront, [...taken, ...theirs], footing) ??
            siteFor(place, strips, inFront, [...own, ...theirs], footing);

        if (site !== undefined) {
          theirs.push(siteFootprint(site));
        }

        return site;
      })
    );
  }

  const found = sited.plugins.get(key)!;

  return Object.fromEntries(
    plugins.flatMap(({ name }, index): [string, Site][] => {
      const site = found[index];

      // Its own copy, as a caller may keep it.
      return site === undefined ? [] : [[name, { ...site, at: [...site.at] }]];
    })
  );
};

/**
 * What's been found for the landmarks of a city on the square at `place`, with its streets' `strips` and its units at
 *  `inFront`, as far down their order as `last` at least (`sitesFor`).
 */
const sitedTo = (
  place: SprawlPlace,
  strips: Point[][],
  inFront: Point,
  last: number
): Sited => {
  const [u, v] = place.centre,
    key = JSON.stringify([inFront, strips]),
    places = sited.get(place) ?? new Map<string, Sited>();

  if (!sited.has(place)) {
    sited.set(place, places);
  }

  if (!places.has(key)) {
    // Where each stands with no streets, and those its streets are clear of, which it's kept clear of if it can be.
    const opens: Point[][] = [],
      unstreeted = LANDMARKS.map((landmark) => {
        const site = siteFor(place, [], inFront, opens, FOOTINGS[landmark]);

        if (site !== undefined) {
          opens.push(siteFootprint(site));
        }

        return site;
      });

    places.set(key, {
      unstreeted,
      clear: unstreeted.map((site) => {
        const corners = site === undefined ? null : siteFootprint(site);

        return corners !== null &&
          strips.every((strip) => apart(corners, strip, GAP))
          ? corners
          : null;
      }),
      taken: [],
      found: [],
      plugins: new Map(),
    });
  }

  const entry = places.get(key)!,
    { unstreeted, clear, taken, found } = entry;

  // Each in its order, from where the last call for these streets left off.
  for (let index = found.length; index <= last; index++) {
    const footing = FOOTINGS[LANDMARKS[index]!],
      open = unstreeted[index],
      corners = clear[index] ?? null,
      // Those after it still to be kept where they stand with no streets: clear of its streets, and of those found
      //  room for so far.
      others = clear.flatMap((each, at) =>
        at > index &&
        each !== null &&
        taken.every((other) => apart(each, other, GAP))
          ? [each]
          : []
      ),
      site =
        open !== undefined &&
        corners !== null &&
        taken.every((other) => apart(corners, other, GAP))
          ? open
          : siteFor(
              place,
              strips,
              inFront,
              [...taken, ...others],
              footing,
              open === undefined
                ? Infinity
                : Math.hypot(open.at[0] - u, open.at[1] - v) + LANDMARK_SHIFT
            ) ?? siteFor(place, strips, inFront, taken, footing);

    if (site !== undefined) {
      taken.push(siteFootprint(site));
    }

    found.push(site);
  }

  return entry;
};

/** From what size a city's houses spill onto its neighbours' squares. */
export const SUBURBS_FROM = 4;

// How far from a city's middle its houses reach on its neighbours' squares at `SUBURBS_FROM`, how much further each size
//  after, and how many sizes they go on spreading.
const SUBURB_FIRST = 0.62,
  SUBURB_STEP = 0.05,
  SUBURB_STEPS = 12;

// How far apart a neighbour's lots are laid, before they're jostled: a little further than in the city.
const SUBURB_SPACING = 0.085;

/**
 * How far a house on a neighbour's square keeps from the middle of its roads and railroads, and of those past its
 *  corners: a ballast's half-width. So its houses line them closely, and a unit walking along one passes through them
 *  (#1282).
 */
export const ROADSIDE = 0.055;

/**
 * How far a house on a neighbour's square keeps from the middle of a way in, where units walk with no road to show it:
 *  as far as a unit's figures reach across its way, so they walk between the houses, not through them. Its stand and
 *  ring, wider and low, still reach into the walls of the nearest (#1282).
 */
export const WALKWAY = 0.13;

// How many lots there are along one road or railroad on a neighbour's square at the most, each side: more than fit along
//  its half, from the square's middle to its edge.
const ALONG_MOST = 32;

// Mixed into the city's seed for its lots on a neighbour's square, so each neighbour's are its own.
const SUBURBED = 0x6c8e9cf5;

/** From what size a city's houses line the roads on the squares two out from it (`SuburbPlan#far`). */
export const FAR_SUBURBS_FROM = 10;

// How far from a city's middle its houses reach along the roads two out at `FAR_SUBURBS_FROM`: across the near part of
//  the nearest such square, whose nearest edge is 1.5 out on the square grid and middle 2. A step further each size
//  after, as on its neighbours' squares, to past the middle at 2.4. Tuned for the square grid: on a hex grid, the
//  squares between the axes have their middles at about 1.73, so the houses there reach past them from the first.
const FAR_SUBURB_FIRST = 1.85;

// How many of the lots along the roads two out are built: more than at the edge of its neighbours' squares, so they
//  read as a row of houses along the road out of town.
const FAR_BUILT = 0.7;

/** How many steps out along the roads two out a city of `size` has spread: none below `FAR_SUBURBS_FROM`. */
export const farSuburbStepsFor = (size: number): number =>
  size < FAR_SUBURBS_FROM
    ? 0
    : Math.min(SUBURB_STEPS, size - FAR_SUBURBS_FROM + 1);

/** How far from its middle a city `steps` out (`farSuburbStepsFor`) reaches along the roads two out: none at none. */
export const farSuburbReach = (steps: number): number =>
  steps <= 0
    ? 0
    : FAR_SUBURB_FIRST + (Math.min(steps, SUBURB_STEPS) - 1) * SUBURB_STEP;

/** How many steps out onto its neighbours' squares a city of `size` has spread: none below `SUBURBS_FROM`. */
export const suburbStepsFor = (size: number): number =>
  size < SUBURBS_FROM ? 0 : Math.min(SUBURB_STEPS, size - SUBURBS_FROM + 1);

/** How far from its middle a city `steps` out (`suburbStepsFor`) reaches on its neighbours' squares: none at none. */
export const suburbReach = (steps: number): number =>
  steps <= 0
    ? 0
    : SUBURB_FIRST + (Math.min(steps, SUBURB_STEPS) - 1) * SUBURB_STEP;

/**
 * A city's houses on a neighbour's square: its seed, how many steps out it's spread (`suburbStepsFor`), and the
 *  offset from that square to the city's; and the era they're built in, its own (`CityPlan#era`), missing with none,
 *  and how much of it and the ages before its owner knows (`CityPlan#eraShares`); and the tradition they're built in,
 *  its own (`CityPlan#style`). On a square two out from the city (`far`), its houses only line the square's roads
 *  and railroads, as a town's do along the roads out of it, and its steps are `farSuburbStepsFor`'s.
 */
export type SuburbPlan = {
  seed: number;
  steps: number;
  city: readonly [number, number];
  far?: true;
  era?: Era;
  eraShares?: EraShares;
  style?: BuildingStyle;
};

/** A road or railroad on a square, from its middle out one way, along its bend: `key` is the way it goes, its own. */
export type Run = {
  key: number;
  points: readonly Point[];
  // How far it reaches either side of its middle, as drawn (a road's width, a railroad's ballast), where that's known.
  half?: number;
};

/**
 * What's on a square beside a city that its houses keep clear of, line or stand on their own side of: the same for every
 *  city beside it, so each city's houses there hang on nothing else's.
 */
export type SuburbClear = {
  // Its roads and railroads (`ROADSIDE` either side of their middles), which its houses line.
  runs: readonly Run[];
  // Other lines across it, kept clear (`ROADSIDE` either side) but not lined: the roads past its corners.
  lines: readonly (readonly [Point, Point])[];
  // The way a unit walks from its middle into each city beside it, where no road takes it: to the spot where units stand
  //  in front of the city's buildings. Kept clear (`WALKWAY` either side), and lined.
  lanes: readonly (readonly [Point, Point])[];
  // Those spots, in front of each city beside it.
  stands: readonly Point[];
  // The middles of the other cities beside it, whatever their size: each city builds on its own side of the square,
  //  nearer its own middle than theirs.
  others: readonly Point[];
  // What's claimed its place there first (its specials and hut): where, and how far round it.
  taken: readonly (readonly [number, number, number])[];
  // How high the ground is at a point, below 0 under the water: no house stands with any of it in the sea. Dry
  //  everywhere without it.
  ground?: (u: number, v: number) => number;
  // The rivers' channels through it (`Layer#channels`): each line of each course, and how far either side its bed
  //  reaches, kept clear, round its ends too.
  channels?: readonly (readonly [Point, Point, number])[];
};

// How much of the lots a city has room for on a neighbour's square are built, from all of them at its edge to fewer
//  further out: the town thins as it goes.
const builtShare = (out: number): number =>
  1 - 0.55 * Math.min(1, Math.max(0, (out - 0.5) / 0.7));

/** A strip `wide` either side of the segment `a`–`b`. */
export const strip = (
  [a, b]: readonly [Point, Point],
  wide: number
): Point[] => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
    nu = (-(b[1] - a[1]) / length) * wide,
    nv = ((b[0] - a[0]) / length) * wide;

  return [
    [a[0] + nu, a[1] + nv],
    [b[0] + nu, b[1] + nv],
    [b[0] - nu, b[1] - nv],
    [a[0] - nu, a[1] - nv],
  ];
};

/**
 * A river's channel from `a` to `b`, `reach` either side: a strip as far either side, and as far on past each end, so
 *  it covers the channel's round ends, a little more at their corners.
 */
export const channelStrip = ([a, b, reach]: readonly [
  Point,
  Point,
  number
]): Point[] => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]),
    [du, dv] =
      length === 0 ? [1, 0] : [(b[0] - a[0]) / length, (b[1] - a[1]) / length];

  return strip(
    [
      [a[0] - du * reach, a[1] - dv * reach],
      [b[0] + du * reach, b[1] + dv * reach],
    ],
    reach
  );
};

// The pieces of a run, from point to point, but those of no length.
const piecesOf = (points: readonly Point[]): [Point, Point][] =>
  points
    .slice(1)
    .map((to, index): [Point, Point] => [points[index]!, to])
    .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0);

/** Whether the boxes round two shapes are at least `gap` apart: a quick look before `apart`. */
export const boxesApart = (p: Point[], q: Point[], gap: number): boolean =>
  Math.min(...q.map(([u]) => u)) - Math.max(...p.map(([u]) => u)) >= gap ||
  Math.min(...p.map(([u]) => u)) - Math.max(...q.map(([u]) => u)) >= gap ||
  Math.min(...q.map(([, v]) => v)) - Math.max(...p.map(([, v]) => v)) >= gap ||
  Math.min(...p.map(([, v]) => v)) - Math.max(...q.map(([, v]) => v)) >= gap;

/**
 * The houses a city planned as `plan` has on its neighbour's square at `place`: lots from a jostled grid over the
 *  square, and along each of its roads and railroads, either side, seeded from the city, the way to it and each road's
 *  way, nearest the city first, thinning outward, as far out as its steps reach. Each building's footprint, out to its
 *  eaves:
 *  - is on the square, with room to its edge;
 *  - is on the city's own side of it, nearer its middle than any other city's beside it;
 *  - is outside the city's walls, and clear of a unit in front of each city's buildings and of one standing on the
 *    square, at its middle;
 *  - is clear of the square's roads, railroads and the ways units walk from it into the cities beside it, of what's
 *    claimed its place there first, and of the lots before it.
 *
 * A lot beside a road, railroad or way in faces it, square to it; any other faces the city. What it builds hangs on
 *  the city and the square alone, not another city's houses, so it keeps them as it grows whatever the others do.
 */
export const suburb = (
  place: SprawlPlace,
  { seed: citySeed, steps, city, far }: SuburbPlan,
  clear: SuburbClear
): Lot[] => {
  const reach = far ? farSuburbReach(steps) : suburbReach(steps);

  if (reach === 0) {
    return [];
  }

  const [u, v] = place.centre,
    middle = place.toward(city),
    seed = citySeed ^ Math.imul(SUBURBED, (city[0] + 7) * 31 + (city[1] + 7)),
    runPieces = clear.runs.flatMap(({ points }) => piecesOf(points)),
    // The streets its houses line, and how far they keep from each one's middle: its roads and railroads, at the
    //  roadside, and the ways in, a unit's width either side, where nothing else shows the way it walks.
    streets = [
      ...runPieces.map((line) => ({ line, wide: ROADSIDE })),
      ...clear.lanes
        .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0)
        .map((line) => ({ line, wide: WALKWAY })),
    ],
    // Those, and a road's width either side of those past its corners.
    strips = [
      ...streets.map(({ line, wide }) => strip(line, wide)),
      ...clear.lines
        .filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0)
        .map((line) => strip(line, ROADSIDE)),
      ...(clear.channels ?? []).map(channelStrip),
    ],
    // Which way a lot at `at` faces: square to the street it's beside, towards it, or else to the city.
    facingAt = (at: Point, width: number): number => {
      const beside = streets
        .map(({ line: [a, b], wide }) => {
          const t = along(at, a, b),
            near: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

          return {
            t,
            near,
            off: Math.hypot(near[0] - at[0], near[1] - at[1]),
            wide,
          };
        })
        .filter(
          ({ t, off, wide }) =>
            t >= 0 && t <= 1 && off <= wide + width + GAP && off > 0
        )
        .sort((a, b) => a.off - b.off)[0];

      return beside === undefined
        ? Math.atan2(middle[0] - at[0], middle[1] - at[1])
        : Math.atan2(beside.near[0] - at[0], beside.near[1] - at[1]);
    },
    // Far enough each way to cover a square on any grid: a diamond's corners are 0.71 out, a hex's 0.58.
    cells = Math.ceil(0.75 / SUBURB_SPACING),
    candidates: (Lot & { order: number })[] = [],
    // How wide the `n`th lot is.
    widthOf = (n: number): number => NARROWEST + share(seed, n * 5 + 2) * WIDER,
    // How far `at` is from the nearest of the square's roads and railroads.
    fromRuns = (at: Point): number =>
      Math.min(
        Infinity,
        ...runPieces.map(([a, b]) => {
          const t = Math.max(0, Math.min(1, along(at, a, b)));

          return Math.hypot(
            a[0] + (b[0] - a[0]) * t - at[0],
            a[1] + (b[1] - a[1]) * t - at[1]
          );
        })
      ),
    // The `n`th lot, at `at`, if it's in reach, on the square and among those built as the town thins, and, from the
    //  grid, `off` the roadside, which is left for the lots along the roads.
    consider = (n: number, at: [number, number], grid: boolean): void => {
      const out = Math.hypot(at[0] - middle[0], at[1] - middle[1]),
        order = out + share(seed, n * 5 + 3) * 0.03,
        width = widthOf(n);

      if (
        order <= reach &&
        share(seed, n * 5 + 4) < (far ? FAR_BUILT : builtShare(out)) &&
        place.owns(at[0], at[1]) &&
        (!grid || fromRuns(at) >= ROADSIDE + GAP * 2 + NARROWEST + WIDER)
      ) {
        candidates.push({
          at,
          width,
          facing: facingAt(at, width),
          roof: share(seed ^ ROOFED, n),
          // A storey, and some two.
          storeys: 1 + (share(seed, n * 5 + 3) < 0.15 ? 1 : 0),
          order,
        });
      }
    };

  // A jostled grid over the square: none two out, where the houses only line the roads.
  for (let j = far ? cells + 1 : -cells; j <= cells; j++) {
    for (let i = -cells; i <= cells; i++) {
      const n = (j + cells) * (cells * 2 + 1) + (i + cells);

      consider(
        n,
        [
          u + i * SUBURB_SPACING + (share(seed, n * 5) - 0.5) * 2 * JOSTLE,
          v + j * SUBURB_SPACING + (share(seed, n * 5 + 1) - 0.5) * 2 * JOSTLE,
        ],
        true
      );
    }
  }

  // And along each road and railroad, either side of it, its front at the roadside, so the houses line them as a town's
  //  do along the roads out of it: along its bend, its lots as far apart as the widest, each seeded from the way it goes,
  //  so the lots along one way are the same lots wherever its bend moves them. Its bend hangs on all the square's ways
  //  (`routeLeaving`), so a road built or drawn another way may move them with it.
  clear.runs.forEach(({ key, points }) => {
    const pieces = piecesOf(points).map(([from, to]) => ({
        from,
        to,
        length: Math.hypot(to[0] - from[0], to[1] - from[1]),
      })),
      length = pieces.reduce((sum, piece) => sum + piece.length, 0),
      count = Math.min(
        ALONG_MOST,
        Math.floor(length / (NARROWEST + WIDER + GAP * 2))
      );

    for (let k = 0; k < count; k++) {
      [1, -1].forEach((side, sideIndex) => {
        const n = (cells * 2 + 1) ** 2 + (key * ALONG_MOST + k) * 2 + sideIndex,
          off = ROADSIDE + widthOf(n) / 2 + GAP * 2;
        // How far along it, and so along which piece of it.
        let t =
          ((k + 0.5) / count) * length + (share(seed, n * 5) - 0.5) * JOSTLE;

        for (const [index, { from, to, length: piece }] of pieces.entries()) {
          if (t <= piece || index === pieces.length - 1) {
            const du = (to[0] - from[0]) / piece,
              dv = (to[1] - from[1]) / piece;

            consider(
              n,
              [
                from[0] + du * t - dv * off * side,
                from[1] + dv * t + du * off * side,
              ],
              false
            );
            break;
          }

          t -= piece;
        }
      });
    }
  });

  candidates.sort((a, b) => a.order - b.order);

  // How much nearer the city's middle than `other`'s a point is, as far as it is from the line halfway between them.
  const nearer = ([pu, pv]: Point, other: Point): number =>
    (Math.hypot(pu - other[0], pv - other[1]) ** 2 -
      Math.hypot(pu - middle[0], pv - middle[1]) ** 2) /
    (2 * Math.hypot(other[0] - middle[0], other[1] - middle[1]));

  // Each in turn, where it's clear: a lot's taken or not whatever the city's size, so as it spreads it keeps those it
  //  has and adds the next out.
  const lots: Lot[] = [],
    footprints: Point[][] = [];

  candidates.forEach(({ at, width, facing, storeys, roof }) => {
    const footprint = footprintOf({ at, width, facing });

    if (
      // On the square, with room to its edge.
      footprintOf({ at, width: width + GAP * 2, facing }).every(([cu, cv]) =>
        place.owns(cu, cv)
      ) &&
      // On the city's own side, with room to the line halfway to each other.
      clear.others.every((other) =>
        footprint.every((corner) => nearer(corner, other) >= GAP / 2)
      ) &&
      fromFootprint(middle, footprint) >=
        WALLS.radius + WALLS.thickness + GAP &&
      clear.stands.every(
        (stand) => fromFootprint(stand, footprint) >= UNIT_ROOM + GAP
      ) &&
      fromFootprint(place.centre, footprint) >= UNIT_ROOM + GAP &&
      // Out of the water, at its middle and every corner.
      [at, ...footprint].every(
        ([gu, gv]) => (clear.ground?.(gu, gv) ?? 0) >= 0
      ) &&
      clear.taken.every(
        ([tu, tv, room]) => fromFootprint([tu, tv], footprint) >= room + GAP
      ) &&
      strips.every(
        (strip) =>
          boxesApart(footprint, strip, GAP) || apart(footprint, strip, GAP)
      ) &&
      footprints.every(
        (other) =>
          boxesApart(footprint, other, GAP) || apart(footprint, other, GAP)
      )
    ) {
      lots.push({ at, width, facing, storeys, roof });
      footprints.push(footprint);
    }
  });

  return lots;
};

export default sprawl;
