// How a city's buildings look in each era (docs/3d-renderer.md §7.3, plan 4.2): each lot's building as its owner's age
//  has it (D9), the same lots in every era, so a city that enters a new one keeps its streets and the places its
//  buildings stand, and only what stands there changes. With no era (a world with no game, or rules that send none),
//  as the map has always drawn them.

import type {
  BuildingStyle,
  Era,
  EraShares,
} from '@civ-clone/ui-protocol/types';
import type { Lot } from './sprawl';

/**
 * A roof's shape: four slopes to a point (`hipped`), two to a ridge running back from the building's front, its
 *  gable end to the street (`gabled`), a cone over round walls, a hut's (`conical`), or a slab (`flat`).
 */
export type Roofing = 'hipped' | 'gabled' | 'conical' | 'flat';

/**
 * The detail a building's walls and roof are drawn with (#1573, `overlayMaterial.ts`), worked out where each point is
 *  on them (`Facade`). Its walls: none (daub, as a hut's), narrow windows (stone), a timber frame, a line at each floor
 *  with windows (stucco), windows (brick and plaster), or bands of glass. Its roof: thatch, tile, slate, shingle or a
 *  concrete slab, each weathered in patches about half a roof across, which show at any distance, under courses which show only
 *  near, fading to their average further off. A landmark's own: masonry, blocks in courses, as fine as brick
 *  on a chimney; a column's fluting; a counter's planks; an awning's stripes; and an arcade, a row of arches each
 *  storey, as round a colosseum.
 */
export const FACADE = {
  daub: 0,
  stone: 2,
  timber: 3,
  stucco: 4,
  brick: 5,
  glass: 6,
  plaster: 7,
  thatch: 8,
  tile: 9,
  slate: 10,
  shingle: 11,
  concrete: 12,
  masonry: 13,
  fluted: 14,
  planks: 15,
  stripes: 16,
  arcade: 17,
} as const;

/** One of a building's looks' detail (`FACADE`). */
export type FacadeStyle = (typeof FACADE)[keyof typeof FACADE];

/**
 * What a building's walls or roof are drawn with: their look's detail (`style`), how tall a storey is (a roof's
 *  courses, how far apart), where they're measured up from (the ground at its highest under its walls, its eaves under
 *  its roof), whether they're round, along which they're measured round its middle rather than along each face,
 *  whether they're a roof, measured each triangle its own way rather than from the walls' corners (`facadeOn` in
 *  `overlayMesh.ts`), and how far along they start, so no two roofs are weathered alike.
 */
export type Facade = {
  style: FacadeStyle;
  storey: number;
  base: number;
  round?: boolean;
  roof?: boolean;
  from?: number;
};

/**
 * How an era's buildings look: their walls' and roofs' colours, each building's seeded, none its owner's, which its
 *  name carries; how tall a storey is; how high a roof rises over its eaves, as a share of its width (a flat roof's
 *  slab); its shape, round walls under a cone; and how many storeys a building has, from its lot's (`Lot#storeys`: one
 *  or two, more near the middle as the city grows).
 */
export type EraLook = {
  walls: readonly string[];
  roofs: readonly string[];
  storey: number;
  rise: number;
  roofing: Roofing;
  storeys: (lotStoreys: number) => number;
  // Its walls' detail (`FACADE`), and its roofs', each its colour's (`roofs`) at the same place.
  wallStyle: FacadeStyle;
  roofStyles: readonly FacadeStyle[];
  // How many chimneys its houses have at most, and their colour: none before the medieval era, two to a terrace's
  //  house in the industrial (`overlayMesh.ts`'s `chimneys`); and whether its roofs carry plant, a modern block's.
  chimneys: number;
  chimney: string;
  plant?: boolean;
};

/** The colours a city's roofs come in, each building's seeded, with no era. */
export const ROOFS = ['#9c5a3c', '#7d4a36', '#6f6a64', '#8b6b4a'] as const;

/** How tall a city's building's storey is, and how high its roof rises over its eaves, as a share of its width. */
export const STOREY = 0.045,
  ROOF_RISE = 0.4;

/** How many storeys a modern city's tallest towers have. */
export const TOWERS = 9;

/** A city's buildings' walls, with no era. */
export const HOUSE = '#c4b8a2';

/** As the map has always drawn a city's buildings: with no era. */
export const UNDATED: EraLook = {
  walls: [HOUSE],
  roofs: ROOFS,
  storey: STOREY,
  rise: ROOF_RISE,
  roofing: 'hipped',
  storeys: (lotStoreys) => lotStoreys,
  wallStyle: FACADE.plaster,
  roofStyles: [FACADE.tile, FACADE.tile, FACADE.slate, FACADE.shingle],
  chimneys: 0,
  chimney: '#7a5040',
};

/** Each era's buildings. */
export const LOOKS: { readonly [era in Era]: EraLook } = {
  // Huts: round daub walls under thatched cones, a storey each, lower than a house's.
  ancient: {
    walls: ['#a88d68', '#9b8060', '#b09672'],
    roofs: ['#b59d5e', '#a68f52', '#c0a868'],
    storey: 0.036,
    rise: 0.55,
    roofing: 'conical',
    storeys: () => 1,
    wallStyle: FACADE.daub,
    roofStyles: [FACADE.thatch, FACADE.thatch, FACADE.thatch],
    chimneys: 0,
    chimney: '#7d7468',
  },
  // Whitewashed stone under low terracotta roofs.
  classical: {
    walls: ['#e2dac8', '#d6ccb6', '#e8e0d0'],
    roofs: ['#b8613f', '#a9563a', '#c26d47'],
    storey: STOREY,
    rise: 0.22,
    roofing: 'hipped',
    storeys: (lotStoreys) => lotStoreys,
    wallStyle: FACADE.stone,
    roofStyles: [FACADE.tile, FACADE.tile, FACADE.tile],
    chimneys: 0,
    chimney: '#7d7468',
  },
  // Timber and plaster under steep gables of slate, shingle and thatch, their gable ends to the street.
  medieval: {
    walls: ['#d8ccae', '#c9b996', '#bfae8c'],
    roofs: ['#5f5852', '#6e5c4a', '#7d6a52', '#8a7a5a'],
    storey: STOREY,
    rise: 0.6,
    roofing: 'gabled',
    storeys: (lotStoreys) => lotStoreys,
    wallStyle: FACADE.timber,
    roofStyles: [FACADE.slate, FACADE.shingle, FACADE.shingle, FACADE.thatch],
    chimneys: 1,
    chimney: '#7d7468',
  },
  // Ochre stucco under hipped roofs of tile, a little taller a storey.
  renaissance: {
    walls: ['#dcc394', '#cfb07c', '#e2cfa8'],
    roofs: ROOFS,
    storey: 0.048,
    rise: 0.35,
    roofing: 'hipped',
    storeys: (lotStoreys) => lotStoreys,
    wallStyle: FACADE.stucco,
    roofStyles: [FACADE.tile, FACADE.tile, FACADE.slate, FACADE.shingle],
    chimneys: 1,
    chimney: '#a2614a',
  },
  // Brick terraces under slate, a storey taller.
  industrial: {
    walls: ['#9a5843', '#8b4d3a', '#a5624b', '#7f4a3a'],
    roofs: ['#4f545b', '#5a6067', '#464a50'],
    storey: STOREY,
    rise: 0.28,
    roofing: 'gabled',
    storeys: (lotStoreys) => lotStoreys + 1,
    wallStyle: FACADE.brick,
    roofStyles: [FACADE.slate, FACADE.slate, FACADE.slate],
    chimneys: 2,
    chimney: '#6b3b2e',
  },
  // Concrete and glass blocks with flat roofs, twice as many storeys and one more, so those near the middle, taller as
  //  the city grows, stand over the rest; nine at the most, so a big city's middle doesn't tower without limit over
  //  its units, which stand in front of it.
  modern: {
    walls: ['#b8bdc2', '#a9b1b9', '#c8c5be', '#9ea6ad'],
    roofs: ['#7d838a', '#6f757c'],
    storey: 0.042,
    rise: 0.05,
    roofing: 'flat',
    storeys: (lotStoreys) => Math.min(TOWERS, lotStoreys * 2 + 1),
    wallStyle: FACADE.glass,
    roofStyles: [FACADE.concrete, FACADE.concrete],
    chimneys: 0,
    chimney: '#8d939a',
    plant: true,
  },
};

// A flat roof of earth or plaster over mud brick, a slab a little over its eaves.
const EARTHEN_RISE = 0.06;

/**
 * Each tradition's buildings (`BuildingStyle`, a civilization's), in the eras it builds its own way: before the
 *  industrial age, after which every city builds alike. Where a tradition has none for an era, its buildings are the
 *  era's own (`LOOKS`), as timber's always are: the map's eras were drawn as timber builds.
 */
export const STYLES: {
  readonly [style in BuildingStyle]: { readonly [era in Era]?: EraLook };
} = {
  // Mud brick under flat roofs of earth, whitewashed and taller as the ages go on, never a chimney: never taller than
  //  the era's own, so its landmarks still stand over them.
  earthen: {
    ancient: {
      walls: ['#b48a5e', '#a67d55', '#bd9466'],
      roofs: ['#9e7b55', '#93714d'],
      storey: 0.036,
      rise: EARTHEN_RISE,
      roofing: 'flat',
      storeys: () => 1,
      wallStyle: FACADE.daub,
      roofStyles: [FACADE.daub, FACADE.daub],
      chimneys: 0,
      chimney: '#7d7468',
    },
    classical: {
      walls: ['#e6d9bd', '#d9c7a3', '#c9ad84'],
      roofs: ['#a88560', '#9b7a57'],
      storey: STOREY,
      rise: EARTHEN_RISE,
      roofing: 'flat',
      storeys: (lotStoreys) => lotStoreys,
      wallStyle: FACADE.daub,
      roofStyles: [FACADE.daub, FACADE.daub],
      chimneys: 0,
      chimney: '#7d7468',
    },
    medieval: {
      walls: ['#d7b98c', '#ccab7c', '#e3cfae'],
      roofs: ['#b08d66', '#a3825e'],
      storey: STOREY,
      rise: EARTHEN_RISE,
      roofing: 'flat',
      storeys: (lotStoreys) => lotStoreys,
      wallStyle: FACADE.stucco,
      roofStyles: [FACADE.daub, FACADE.daub],
      chimneys: 0,
      chimney: '#7d7468',
    },
    renaissance: {
      walls: ['#eee3cc', '#e2c99d', '#d4b07e'],
      roofs: ['#bc9a72', '#ae8d68'],
      storey: 0.048,
      rise: EARTHEN_RISE,
      roofing: 'flat',
      storeys: (lotStoreys) => lotStoreys,
      wallStyle: FACADE.stucco,
      roofStyles: [FACADE.daub, FACADE.daub],
      chimneys: 0,
      chimney: '#7d7468',
    },
  },
  // Whitewashed stone and stucco under low terracotta, through the medieval age as well as the classical.
  stone: {
    medieval: {
      walls: ['#ece4d2', '#e0d3b8', '#d2c3a2'],
      roofs: ['#b5603c', '#a65838', '#c07250'],
      storey: STOREY,
      rise: 0.25,
      roofing: 'hipped',
      storeys: (lotStoreys) => lotStoreys,
      wallStyle: FACADE.stucco,
      roofStyles: [FACADE.tile, FACADE.tile, FACADE.tile],
      chimneys: 1,
      chimney: '#8a6a52',
    },
  },
  // Dark tiled hipped roofs over white plaster and red-brown timber.
  eastern: {
    classical: {
      walls: ['#e9e4da', '#8f3b2c', '#dcd5c6'],
      roofs: ['#4d5150', '#585b57', '#434746'],
      storey: STOREY,
      rise: 0.3,
      roofing: 'hipped',
      storeys: (lotStoreys) => lotStoreys,
      wallStyle: FACADE.plaster,
      roofStyles: [FACADE.tile, FACADE.tile, FACADE.tile],
      chimneys: 0,
      chimney: '#7d7468',
    },
    medieval: {
      walls: ['#7e3326', '#efeae0', '#93412f'],
      roofs: ['#3f4a47', '#4a5550', '#384240'],
      storey: STOREY,
      rise: 0.34,
      roofing: 'hipped',
      storeys: (lotStoreys) => lotStoreys,
      wallStyle: FACADE.timber,
      roofStyles: [FACADE.tile, FACADE.tile, FACADE.tile],
      chimneys: 0,
      chimney: '#7d7468',
    },
    renaissance: {
      walls: ['#f1ece2', '#e4ddcf', '#8a3a2b'],
      roofs: ['#3a4446', '#454f51', '#50595a'],
      storey: 0.048,
      rise: 0.32,
      roofing: 'hipped',
      storeys: (lotStoreys) => lotStoreys,
      wallStyle: FACADE.plaster,
      roofStyles: [FACADE.tile, FACADE.tile, FACADE.tile],
      chimneys: 1,
      chimney: '#6e6a64',
    },
  },
  timber: {},
};

/**
 * How a city's buildings look in `era`, built in its civilization's tradition (`style`, `STYLES`) where it has one:
 *  as the map has always drawn them, with no era.
 */
export const lookOf = (
  era?: Era | null,
  style?: BuildingStyle | null
): EraLook =>
  era
    ? (style ? STYLES[style]?.[era] : undefined) ?? LOOKS[era] ?? UNDATED
    : UNDATED;

/** The eras in the order a player comes to them. */
export const ERAS: readonly Era[] = [
  'ancient',
  'classical',
  'medieval',
  'renaissance',
  'industrial',
  'modern',
];

// The share of a lot's roof (`Lot#roof`) it's brought up to an age by, apart from its walls' and its roof's, and from
//  whether it has chimneys (`chimneysOn` in `overlayMesh.ts`, by 13.7 times it): by 13 times it, the first tenth of a
//  city's houses to change were all ones with chimneys (#1658).
const ERA_FROM_ROOF = 37;

/**
 * The era `lot` is built in, in a city of `era` whose owner knows `shares` of it and every age before it
 *  (`EraShares`, 0 to 1 each). Their shares added up are how many ages' worth they know; less the lot's own share,
 *  its whole part is the lot's age, by its place among them (`ERAS`), no later than the city's. So each advance moves
 *  each house an age forward at most, the same houses staying changed as more follow, and a house lags its owner's
 *  learning by an age at most; coming into a new age moves no more than any other advance. Its own era where there
 *  are no shares (rules that send none).
 */
export const lotEraOf = (
  lot: Lot,
  era?: Era | null,
  shares?: EraShares | null
): Era | null => {
  if (!era) {
    return null;
  }

  if (shares === undefined || shares === null) {
    return era;
  }

  const own = (lot.roof * ERA_FROM_ROOF) % 1,
    at = ERAS.indexOf(era),
    known = ERAS.slice(0, at + 1).reduce(
      (total, age) => total + (shares[age] ?? 0),
      0
    );

  return ERAS[Math.min(at, Math.max(0, Math.floor(known - own + 1e-9)))]!;
};

/**
 * What stands on a lot, as `look` has it: its walls' and roof's colours, its roof's detail (`FACADE`), its storeys,
 *  and how tall each is.
 */
export type Building = {
  walls: string;
  roof: string;
  roofStyle: FacadeStyle;
  storeys: number;
  storey: number;
};

// The share of a lot's roof (`Lot#roof`, its own, from 0 to 1) its walls are picked by, apart from its roof's.
const WALLS_FROM_ROOF = 7;

/** The building `look` puts on `lot`: its colours by the lot's own share, and its storeys from the lot's. */
export const buildingOf = (lot: Lot, look: EraLook): Building => ({
  walls:
    look.walls[
      Math.floor(((lot.roof * WALLS_FROM_ROOF) % 1) * look.walls.length)
    ]!,
  roof: look.roofs[Math.floor(lot.roof * look.roofs.length)]!,
  roofStyle: look.roofStyles[Math.floor(lot.roof * look.roofStyles.length)]!,
  storeys: look.storeys(lot.storeys),
  storey: look.storey,
});

/**
 * How `lot`'s building looks, in a city of `era` whose owner knows `shares` of the ages (`lotEraOf`), in its
 *  civilization's tradition (`style`).
 */
export const lotLookOf = (
  lot: Lot,
  era?: Era | null,
  shares?: EraShares | null,
  style?: BuildingStyle | null
): EraLook => lookOf(lotEraOf(lot, era, shares), style);

export default lookOf;
