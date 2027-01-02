// The shapes laid on the land (docs/3d-renderer.md §5.2, §5.4, plan 3.4), from what `overlayFor` says a square has, made
//  by code for the built-in set:
//  - roads, railroads and fields are draped over the land, sampled along it, a little above it; where a road, railroad
//    or runway crosses a river's water, it's on a bridge, a little over it, with walls either side;
//  - pollution is smog, a see-through haze draped higher over it, a mesh of its own;
//  - a city in civil disorder's smoke is see-through too, a mesh of its own again;
//  - mines, fortresses, airbases, specials and huts are small solids standing on it, specials at sea on the water;
//  - a city's lot is its sprawl, and a city's houses spill onto its neighbours' squares as it grows;
//  - what stands on a square stands away from its middle, where a unit stands, each at a place of its own seeded from
//    the square, so they don't line up from square to square.
//
// A chunk's squares are one mesh, their colours in its vertices: one draw call a chunk at each copy of the world, like
//  the land's (#1204), one more for its smog, one for its smoke, and two for its fire, its colour then its cores' depth, where it has any. Its
//  points are relative to the chunk's corner, as the land's are.

import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  EulerOrder,
  ExtrudeGeometry,
  Matrix3,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import {
  SpecialLook,
  isAfloat,
  specialLook,
} from '@civ-clone/ui-models-builtin/specials';
import { seaFloor } from '@civ-clone/ui-models-builtin/terrain';
import {
  Growth,
  Plant,
  Stand,
  PlantKind,
  growthOf,
} from '@civ-clone/ui-models-builtin/vegetation';
import { BeastKind, beastParts, beastReach } from './beasts';
import { AqueductOn, Route, RubblePlan, SquareOverlay } from './overlayFor';
import { aqueductCourse, aqueductTops } from './aqueducts';
import {
  CityLayout,
  CityPlan,
  GAP,
  Lot,
  Run,
  LANE,
  STREET,
  Site,
  UNIT_ROOM,
  WALKWAY,
  WALLS,
  footprintOf,
  planFor,
  quayOf,
  share,
  siteFootprint,
  segmentsOf,
  sprawl,
  suburb,
} from './sprawl';
import {
  DOCKS,
  PIER_HEAD,
  PIER_PILES,
  dockLookOf,
  pierClearOf,
  pierOf,
} from './docks';
import { IN_FRONT_OF_CITY } from '../markers/drawMarker';
import {
  FOOTINGS,
  IMPROVEMENT_FOOTINGS,
  LANDMARKS,
  Landmark,
} from './landmarks';
import type { ImprovementShape } from '@civ-clone/ui-models-builtin/improvements';
import { LANDMARK_LOOK_SMALLEST } from '@civ-clone/ui-models-builtin/landmarks';
import disorderPieces, { Roof, plumeClearOf } from './disorder';
import celebrationPieces from './celebration';
import {
  EraLook,
  FACADE,
  Facade,
  FacadeStyle,
  ROOFS,
  STOREY,
  UNDATED,
  buildingOf,
  lookOf,
  lotLookOf,
} from './eras';
import { ditherRank } from './thinning';
import { standAt } from './stands';
import {
  FIELD,
  Frame,
  fieldAngle,
  clipTo,
  edgesOf,
  plotsOf,
  reachIn,
  reachOf,
  seamReach,
  sameGrid,
  ripened,
  spanAcross,
  spanInside,
  Stage,
} from './plots';
import {
  WINDING,
  ditchWays,
  lengthOf,
  nearestAlong,
  partOf,
  ditchSway,
  sweep,
} from './ditches';
import { CROPS, CROP_GROUNDS, CropKind, cropAt, sownWith } from './crops';
import { wonderSiteOn } from './wonders';
import {
  WALL as GREAT_WALL,
  WALL_STONE as GREAT_WALL_STONE,
  alongCourse,
  courseLength,
  wallCourse,
  wallEnd,
  wallGaps,
  wallJoint,
  wallLengths,
} from './walls';
import {
  WONDER_LOOK_FOOTING,
  WonderPart,
  WonderShape,
  wonderLookOf,
} from '@civ-clone/ui-models-builtin/wonderLooks';
import { NATURAL_WONDER_PARTS } from '@civ-clone/ui-models-builtin/naturalWonders';
import { RiverPath } from '../terrain/relief';
import {
  halfwayTo as halfway,
  leavingWay,
  seededFraction as fraction,
  wayIndex,
} from '../ways';
import { FLOOR, bedOf, bedWidthOf, pondAt } from '../terrain/rivers';
import { STAND_REACH } from '../markers/standHeight';
import { LEAP, SWIM, Swimmer, leapLaid, loopCentre } from '../swimming';
import { RIVER_LIFT, RibbonMesh, cutAlong, lay } from '../terrain/ribbons';
import { WIND, isStill } from '../wind';
import type { Plume } from '../plume';
import {
  FLAME,
  FLAME_TONGUES,
  flameExtent,
  plumeEmbers,
  plumeEnvelope,
  plumePuffs,
  plumeRate,
} from '../plume';
import { BankPlace, bankEnd, bankHalf, offTheRivers } from './banks';
import { FIELD_TILE } from '../terrain/surfaces';

/**
 * The models a set draws a special with: each model's id among every set's, which a herd's beasts take in turn, and
 *  how far the biggest of them reaches from its origin in its own units, across (to either side) and along (ahead or behind).
 */
export type SpecialModels = {
  ids: readonly string[];
  across: number;
  along: number;
  // How tall the tallest of them stands over its origin, in its own units; none known, as tall as it's long.
  tall?: number;
};

/**
 * A model a set draws what lives on a pond with (a duck, `ModelManifest#names.pond`): its id among every set's, and how
 *  far it reaches ahead or behind its origin, which is on the waterline, in its own units: it's laid as long as the
 *  built-in set's (`POND_LIFE.duck`).
 */
export type PondModel = { id: string; along: number };

/**
 * The model a set draws a Wonder with: its id among every set's, and its box in its own units, from its lowest corner
 *  to its highest, across (x), up (y) and deep (z), its front +z.
 */
export type WonderModel = {
  id: string;
  min: readonly [number, number, number];
  max: readonly [number, number, number];
};

/** A way water's laid along (`Layer#waterways`): how wide, all along or at each point, and how fast it flows. */
export type Waterway = {
  points: readonly (readonly [number, number])[];
  width: number | readonly number[];
  speed: number;
  // Whether it runs on into the sea's water at the shore (a feeder from the sea), coming down onto the land as that
  //  comes down to the sea's level, in the sea's colour; or not, `LIFT.ditch` over the land all along.
  ashore?: boolean;
};

/** Where a square is, and what it needs to know of the land round it, to lay its overlay. */
export type OverlayPlace = {
  centre: readonly [number, number];
  // The middle of the neighbour `offset` away, at the copy of the world nearest this square.
  toward(offset: readonly [number, number]): readonly [number, number];
  // The middle of the neighbour `offset` away where it lays its own overlay, at its own copy of the world: another than
  //  `toward`'s across the world's seam. As `toward`'s, where it's not given.
  home?(offset: readonly [number, number]): readonly [number, number];
  // How far from its middle the square reaches every way (its outline's nearest edge).
  radius: number;
  // Half the biggest square, with sides along the ground's axes, that fits inside it: where fields are laid.
  inner: number;
  heightAt(u: number, v: number): number;
  // The land's height as the water reads it (`Land#waterHeightAt`): under 0 where the water's surface is drawn, but 0
  //  beside a point never seen, so nothing's taken to float there: as `heightAt`, where it's not given.
  waterHeightAt?(u: number, v: number): number;
  // Whether there can be a pool of still water at a point (`ReliefMap#poolsAt`), which a road crosses on a causeway
  //  (`CAUSEWAY`): nowhere, where it's not given.
  poolsAt?(u: number, v: number): boolean;
  // A number of the square's own, for where things stand on it.
  seed: number;
  // How far it is from the equator, from 0 there to 1 at the poles.
  latitude: number;
  // How far a point `v` down the ground is from the equator, as `latitude` is for the square's middle: for woods'
  //  stands, whose centres may be on another square. Where it's not given, the square's own.
  latitudeAt?(v: number): number;
  // Its corners, as the layout has them.
  outline: readonly (readonly [number, number])[];
  // Whether a point is on this square, as the layout says (`GroundLayout#tileAt`): each point is on one square, and on
  //  none past the edge of a world that doesn't wrap.
  owns(u: number, v: number): boolean;
  // Every neighbour's offset, as the topology has them.
  around: readonly (readonly [number, number])[];
  // How far apart the world's copies are, across, and down where it wraps over the poles.
  period: { u: number | null; v: number | null };
  // The model a set of models draws a kind of plant on this square with, by its id among every set's, or nothing,
  //  where it's drawn as the built-in set's: a tree as a set's, set where it's drawn.
  plantModel?(kind: PlantKind): string | null;
  // The models a set of models draws a special on this square with (`SpecialModels`), by the engine's names for its
  //  terrain and the feature, or nothing, where it's drawn as the built-in set's.
  specialModel?(terrain: string, feature: string): SpecialModels | null;
  // The model a set of models draws a Wonder with (`WonderModel`), by the engine's name for it, or nothing, where it's
  //  drawn as the built-in set's look.
  wonderModel?(wonder: string): WonderModel | null;
  // The model a set of models draws what lives on a pond with (`PondModel`), by its kind (`duck`), or nothing, where
  //  it's drawn as the built-in set's look.
  pondModel?(kind: string): PondModel | null;
  // The model a set of models draws a game's plugin's tile improvement with (a `WonderModel`, laid by its box), by the
  //  engine's name for it, or nothing, where it's drawn as the look the plugin gives it.
  improvementModel?(improvement: string): WonderModel | null;
  // The model a set of models draws a game's plugin's natural wonder with (a `WonderModel`, laid by its box), by the
  //  engine's name for its feature, or nothing, where it's drawn as the look the plugin gives it.
  naturalWonderModel?(naturalWonder: string): WonderModel | null;
  // The model a set of models draws a game's plugin's city building with (a `WonderModel`, laid by its box), by the
  //  engine's name for it, or nothing, where it's drawn as the landmark the plugin has it drawn as.
  buildingModel?(building: string): WonderModel | null;
  // How far the model a set draws a kind of plant with reaches round its origin, for each of its height, where it's
  //  known: the room a plant of that kind takes, in place of the built-in set's shape's (`ROOM`).
  plantReach?(kind: PlantKind): number | null;
  // The rivers' courses through the square (`ReliefMap#coursesAt`): what's laid on it keeps clear of their channels,
  //  and its roads, railroads and the rest cross their water on bridges.
  rivers?: readonly RiverPath[];
  // How far apart the land's points are, across and down, where `heightAt` is the land as its mesh draws it (flat
  //  triangles between them, each cell split as `cellHeight` says): what's laid flat on it is cut
  //  along its cells there (`cutAlong`), so it lies exactly its lift over it everywhere. Where it's not given, what's
  //  laid flat follows the land only at its own points.
  spacing?: readonly [across: number, down: number];
};

/**
 * The room a plant of `kind` takes at its usual size on `place`: as far as the model a set draws it with reaches, at
 *  the height it's drawn (`PLANT_HEIGHT`), or the built-in set's shape's room.
 */
export const roomOf = (place: OverlayPlace, kind: PlantKind): number => {
  const reach = place.plantReach?.(kind) ?? null;

  return reach === null ? ROOM[kind] : reach * PLANT_HEIGHT[kind];
};

/**
 * A chunk's overlay as three.js takes it: triangles, each point's normal and colour, relative to its corner; its haze,
 *  see-through, as smog over pollution, and its smoke, see-through too, rising from a city in civil disorder: each
 *  triangles, each point's colour and how solid it is (four numbers a point); and the plants a set of models draws, by
 *  the model: where each stands, relative to the corner, how tall it's drawn, which way it's turned, its rank for
 *  thinning them, and how far its front's raised (`PLANT_NUMBERS` numbers each).
 */
export type OverlayMesh = {
  u: number;
  v: number;
  positions: Float32Array;
  normals: Float32Array;
  colours: Float32Array;
  // Which way each point's field's rows run, along the ground (east, south), for its texture (`stage.ts`); none (0, 0)
  //  for a point not of a field's rows.
  grain: Float32Array;
  // Where the chunk's corner is in its points' fields' texture, along their rows and across them, as far into a tile
  //  of it (`FIELD_TILE`): so a plot's texture runs on across the edge between two chunks (`overlayMaterial.ts`).
  grainShift: Float32Array;
  // Where each point's plant's foot is, relative to the corner (east, south), how far above it the point is, and how
  //  tall the plant is, for it to sway in the wind (`wind.ts`, `overlayMaterial.ts`); none (all 0) for a point not of a
  //  plant that sways.
  sway: Float32Array;
  // Where each point of a building is on its own walls (`Facade`, #1573): how far along them and how far up from its
  //  ground, its look (`FacadeStyle`) and how tall a storey is; all 0, drawn plain, for a point not of one.
  facade: Float32Array;
  // Its water, a field's ditches and the channel feeding them, relative to the corner, drawn with the rivers'
  //  (`riverMaterial.ts`): each point's foam, how far into the water it is, how much it's the sea's (none) and which way
  //  it flows; none where it has none.
  water: {
    positions: Float32Array;
    indices: Uint32Array;
    foam: Float32Array;
    deep: Float32Array;
    toSea: Float32Array;
    land: Float32Array;
    flow: Float32Array;
  } | null;
  haze: { positions: Float32Array; colours: Float32Array };
  // The glow round a ruin yet to be found (`glow.ts`), laid as the haze is, drawn adding its light to what's under it.
  glow: { positions: Float32Array; colours: Float32Array };
  // Smoke rising from a city in civil disorder, a factory's chimneys and a volcano, each point its plume's foot
  //  (`plume.ts`), drawn see-through.
  smoke: { positions: Float32Array; colours: Float32Array };
  // The flames of a city in civil disorder (`disorder.ts`) and the embers rising from them and from a volcano, each
  //  point its tongue's or its plume's foot (`plume.ts`), drawn in their own colours whatever the light, so they glow
  //  in a shadow and on their side away from the sun.
  fire: { positions: Float32Array; colours: Float32Array };
  plants: { [model: string]: Float32Array };
  // The fish a set's models draw that swim near the camera (`swimming.ts`), by the model, `SWIMMER_NUMBERS` each.
  swimmers: { [model: string]: Float32Array };
};

/**
 * How many numbers each fish that swims has in an overlay (`OverlayMesh#swimmers`): where it's laid at the water's
 *  surface (u, y, v, relative to the corner, as its plant is), which way it faces, what it swims round (u, v, relative
 *  too), whether it's laid leaping (1 or 0), the first of its splash's points in the overlay's and how many (none for
 *  one that doesn't leap), a number of its own and its shoal's, how far it may dip under the surface and
 *  how much of its pitch it turns through (`Swimmer`, `swimmerFrom`).
 */
export const SWIMMER_NUMBERS = 13;

/**
 * How many numbers each plant a set draws has in an overlay: where it stands (u, y, v), how tall, its turn, its rank
 *  among its chunk's for thinning: its lattice's dither (`ditherRank` in `thinning.ts`), or, for a plant scattered
 *  about its square, a fraction from the square's seed; and how far its front's raised, in radians (a fish leaping;
 *  none for the rest).
 */
export const PLANT_NUMBERS = 7;

// Triangles as they're made: three numbers a point for each; the haze's and the smoke's, their colours four a point;
//  and the plants a set draws, `PLANT_NUMBERS` numbers each, by the model.
export type Soup = {
  positions: number[];
  normals: number[];
  colours: number[];
  // The runs of points laid as a field's rows: from the first to past the last, and which way the rows run (east,
  //  south), four numbers a run (`Layer#grained`).
  grained: number[];
  // The runs of points laid as a plant that sways in the wind (`wind.ts`): from the first to past the last, where its
  //  foot is (east, up, south) and how tall it is, six numbers a run (`Layer#swayed`).
  swaying: number[];
  // Each point laid as a building's walls, five numbers a point: the point's index, how far along them, how far up,
  //  its look and how tall a storey is (`Facade`, `Layer#solid`).
  facades: number[];
  haze: { positions: number[]; colours: number[] };
  glow: { positions: number[]; colours: number[] };
  smoke: { positions: number[]; colours: number[] };
  fire: { positions: number[]; colours: number[] };
  // Water laid on it, a field's ditches and the channel feeding them, drawn as the rivers' is (`terrain/ribbons.ts`).
  water: RibbonMesh;
  plants: Map<string, number[]>;
  swimmers: Map<string, number[]>;
};

/** An empty soup of triangles, for squares to be laid into one at a time. */
export const soup = (): Soup => ({
  positions: [],
  normals: [],
  colours: [],
  grained: [],
  swaying: [],
  facades: [],
  haze: { positions: [], colours: [] },
  glow: { positions: [], colours: [] },
  smoke: { positions: [], colours: [] },
  fire: { positions: [], colours: [] },
  water: {
    positions: [],
    indices: [],
    foam: [],
    deep: [],
    toSea: [],
    land: [],
    flow: [],
  },
  plants: new Map(),
  swimmers: new Map(),
});

// How far over the land each kind is laid, so the later is over the earlier: fields, then roads, railroads, an
//  airbase's runway; each its own, so no two lie in one plane where they cross.
export const LIFT = {
  field: 0.01,
  ditch: 0.011,
  detail: 0.012,
  road: 0.014,
  // An airbase's apron, over a road it crosses, under a railroad's ballast.
  apron: 0.015,
  ballast: 0.016,
  sleeper: 0.018,
  rail: 0.02,
  // An airbase's runway and its markings, over a railroad that crosses it.
  runway: 0.022,
  marking: 0.024,
} as const;

/**
 * A bridge, where a road, railroad or an airbase's runway crosses a river's water (docs/3d-renderer.md §5.3): its deck
 *  is `clearance` over the water's surface, flat across it and `past` either side, then falls to the land as steeply
 *  as `slope`, for no more than `reach` further; and its walls stand `parapet` over the deck, `thick` thick, their
 *  inner faces from `under` under it: more than a route laid on the deck, sampled more coarsely than its walls, is ever
 *  off it where it bends, so no gap shows under them.
 */
export const BRIDGE = {
  clearance: 0.008,
  past: 0.03,
  slope: 0.35,
  reach: 0.1,
  parapet: 0.012,
  thick: 0.008,
  under: 0.005,
} as const;

/**
 * A causeway (#1581): where there can be a pool (`OverlayPlace#poolsAt`, on a swamp), what's laid on a bridge's deck (a
 *  road, a railroad) is never lower than `level` over the still water at the sea's level, so it crosses a pool over its
 *  water and meets the land at its shore with no step; with a bridge's walls along it over the water. Not by the sea, a
 *  lake or a harbour, as near as which there can be no pool. That holds while the land's no lower than `level` where
 *  pools stop being kept off the water (`POOLS.kept`), as it is on the built-in terrain (about 0.003 to 0.005).
 */
export const CAUSEWAY = { level: 0.003 } as const;

/** How high over a river's water a fortress's wall leaves a gate for it, where the wall crosses it. */
export const WATER_GATE = 0.02;

// How long each length of a bridge's walls is, at most, so they follow the deck and the way it bends; and how long its
//  walls are at the least, where they're drawn at all, so a road just reaching over the water has none.
const WALL_PIECE = 0.03,
  WALL_SHORTEST = 0.06;

// How finely a draped strip follows the land: finer than the land's points are apart (0.125).
const STEP = 0.06,
  ROAD = '#8c7a58',
  BALLAST = '#5f5953',
  RAIL = '#a9abae',
  SLEEPER = '#5e432b',
  STONE = '#9d968a',
  TARMAC = '#4a4c50',
  WOOD = '#6b4a2e',
  // A whale's spout.
  SPOUT = '#eef3f5',
  SPOIL = '#7a6a58',
  // A barn's walls and roof, a haystack, a silo, a mine's iron and its engine house's chimney, and a tunnel's mouth.
  BARN = '#8a3a2a',
  BARN_ROOF = '#4a3a32',
  // A farmhouse's walls and roof, its own, so a city's houses are told from it.
  FARMHOUSE = '#cdbf9f',
  FARM_ROOF = '#7a5a3a',
  STRAW = '#d4bc6a',
  SILO = '#b4b8bc',
  IRON = '#3a3a3a',
  // A railroad bridge's girders, and the concrete walls of an airbase's runway where it crosses a river.
  GIRDER = '#5d6268',
  CONCRETE = '#a3a29b',
  BRICK = '#8a5a44',
  MOUTH = '#141210',
  // A mountain's rock (as the land's, `Mountains`), where a tunnel's dug into it.
  HILLSIDE = '#77726a',
  WALL = '#c9b48e',
  // A fortress's towers' roofs; an airbase's markings, its hangar's walls, roof and doors, and its control tower's
  //  glass.
  SLATE = '#5a5e68',
  MARKING = '#e8e8e8',
  HANGAR = '#8a9096',
  HANGAR_ROOF = '#a9afb5',
  DOOR = '#3a3e44',
  GLASS = '#2e3d48',
  SMOG = '#584b34';

/** How high smog hangs over the land, at its lowest and highest, in world units (a figure's about 0.15 tall). */
export const SMOG_LIFT = [0.07, 0.16] as const;

/** How far smog reaches from a square's middle, in its radius (as far as its nearest edge), past it so neighbours join. */
export const SMOG_REACH = 1.4;

/** How wide a colosseum's arena is, of the colosseum, where its seats come down to it. */
export const ARENA = 0.5;

// The shapes solids are made from: each a unit across, cut to size.
const box = new BoxGeometry(1, 1, 1),
  cylinder = new CylinderGeometry(0.5, 0.5, 1, 8),
  cone = new ConeGeometry(0.5, 1, 8),
  // A cone a hair across at its top, a hut's roof: its triangles meet down whole edges, each top point as far round as
  //  its slope rather than all at one, so its detail (`facadeOn`) has no seam down it and runs straight down it.
  hutRoof = new CylinderGeometry(1e-5, 0.5, 1, 8),
  pyramid = new ConeGeometry(0.5, 1, 4),
  // Four-sided, drawn in to six tenths at its top: an obelisk.
  obelisk = new CylinderGeometry(0.3, 0.5, 1, 4),
  // A three-sided cylinder, a gabled roof lying along its length: its faces flat, each lit as one.
  prism = (() => {
    const made = new CylinderGeometry(0.5, 0.5, 1, 3).toNonIndexed();

    made.computeVertexNormals();

    return made;
  })(),
  sphere = new SphereGeometry(0.5, 8, 6),
  // Half a cylinder lying along z, its flat side down, from 0 up to a half: a hangar's vaulted roof.
  vault = (() => {
    const made = new CylinderGeometry(
      0.5,
      0.5,
      1,
      8,
      1,
      false,
      -Math.PI / 2,
      Math.PI
    );

    made.rotateX(-Math.PI / 2);

    return made;
  })(),
  // A cylinder open at both ends, smoother than a solid's: a colosseum's outer wall.
  arenaWall = new CylinderGeometry(0.5, 0.5, 1, 16, 1, true),
  // A solid cylinder as smooth: a colosseum's arena.
  cylinder16 = new CylinderGeometry(0.5, 0.5, 1, 16),
  // A colosseum's seats: open at both ends, drawn in from a half across at its top to `ARENA` of it at its foot, and
  //  facing in, so it's seen from above, from inside it, and lit as a bowl.
  bowl = (() => {
    const made = new CylinderGeometry(
        0.5,
        ARENA / 2,
        1,
        16,
        1,
        true
      ).toNonIndexed(),
      positions = made.getAttribute('position'),
      normals = made.getAttribute('normal');

    for (let at = 0; at < positions.count; at += 3) {
      [positions, normals].forEach((attribute) => {
        const [x, y, z] = [
          attribute.getX(at + 1),
          attribute.getY(at + 1),
          attribute.getZ(at + 1),
        ];

        attribute.setXYZ(
          at + 1,
          attribute.getX(at + 2),
          attribute.getY(at + 2),
          attribute.getZ(at + 2)
        );
        attribute.setXYZ(at + 2, x, y, z);
      });
    }

    for (let at = 0; at < normals.count; at++) {
      normals.setXYZ(
        at,
        -normals.getX(at),
        -normals.getY(at),
        -normals.getZ(at)
      );
    }

    return made;
  })(),
  // The top half of a sphere, from its middle up: a silo's roof.
  dome = new SphereGeometry(0.5, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2),
  // A dome open a hair at its top, as a hut's roof is (`hutRoof`), so its detail (`facadeOn`) has no seam where its
  //  triangles would meet at a point: a palace's tower's.
  cupola = new SphereGeometry(
    0.5,
    8,
    3,
    0,
    Math.PI * 2,
    1e-4,
    Math.PI / 2 - 1e-4
  ),
  // A wedge, its front face upright (towards +z), sloping from that face's top back to its bottom: the rock a tunnel's
  //  dug into. Its faces flat.
  wedge = (() => {
    const made = new ExtrudeGeometry(
      new Shape([
        new Vector2(0.5, -0.5),
        new Vector2(0.5, 0.5),
        new Vector2(-0.5, -0.5),
      ]),
      { depth: 1, bevelEnabled: false }
    );

    made.translate(0, 0, -0.5);
    made.rotateY(-Math.PI / 2);
    made.computeVertexNormals();

    return made;
  })(),
  // Plants are many, thousands to a chunk: few sides each, and no ends where nothing sees them.
  stem = new CylinderGeometry(0.5, 0.5, 1, 4, 1, true),
  tier = new ConeGeometry(0.5, 1, 5, 1, true),
  crown = new SphereGeometry(0.5, 5, 3),
  // A log, open at its ends, which its cut ends close, each a flat disc facing out.
  log = new CylinderGeometry(0.5, 0.5, 1, 8, 1, true),
  // A post, six-sided and open at its ends, which stand on something and under something: a temple's column. Turned a
  //  twelfth, so it has a corner across its middle each way, where its detail (`facadeOn`) mirrors round, and none of
  //  its faces is all at one place round it.
  post = new CylinderGeometry(0.5, 0.5, 1, 6, 1, true, Math.PI / 6),
  cutEnd = new CircleGeometry(0.5, 8);

// Where on a square its mine, hut, specials and farm stand, by seeded angle and how far out: plants keep clear of them.
const SPOTS = {
  mine: [3, 0.8],
  // A hut's ruins, as far out as a special, where they've the most room: towards a corner.
  hut: [11, 0.85],
  special: (index: number): [number, number] => [index + 1, 0.85],
  farm: [7, 0.78],
} as const;

// How much room a mine and a farm's buildings take, as a special does (`SPECIAL_ROOMS`): big enough to be seen at
//  play's zoom, inside the square, the most there's room for, down to the last, drawn to fit.
const MINE_ROOMS = [0.15, 0.12, 0.1] as const,
  FARM_ROOMS = [0.13, 0.1, 0.08] as const;

// How far a road reaches either side of its middle, and a railroad's ballast.
const ROAD_HALF = 0.035,
  BALLAST_HALF = 0.05;

// A fortress's walls, how far out from the square's middle, in its radius, how thick and how tall over the highest of
//  the ground under them, and how wide a gate in them is with no road through it; its towers' radius and height, and
//  their roofs'; and how far apart the merlons along the top of its walls are.
export const FORTRESS = {
  half: 0.62,
  thick: 0.03,
  tall: 0.05,
  gate: 0.08,
  tower: 0.035,
  towerTall: 0.09,
  roof: 0.042,
  roofTall: 0.055,
  merlons: 0.045,
} as const;

// A city's walls (`CityPlan#walled`), on the ring its sprawl keeps for them (`WALLS`): as a fortress's, a little
//  thinner, and its round towers narrower, so they and their roofs stand inside the ring, clear of its buildings and of
//  the houses it spreads round it.
export const CITY_WALLS = {
  thick: 0.024,
  tall: 0.05,
  merlons: 0.045,
  tower: 0.022,
  towerTall: 0.085,
  roof: 0.025,
  roofTall: 0.035,
} as const;

// A room's middle, and eight ways round its edge, a unit out: where it's asked whether all of it is out of the water.
const ROUND: readonly (readonly [number, number])[] = [
  [0, 0],
  ...Array.from(
    { length: 8 },
    (_, k) =>
      [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)] as const
  ),
];

// How much room a special takes round where it stands: a herd, a stack or a pile big enough to be seen at play's zoom,
//  as far from the square's middle as clears the unit's stand (`SPOTS.special`), and inside the square but for a little
//  (`EDGE_REACH`), so in one of its corners where there's room. Where there's less (roads, walls, a smaller square), it
//  takes the most there is, and is drawn smaller, down to the last.
const SPECIAL_ROOMS = [0.2, 0.16, 0.13, 0.1] as const,
  EDGE_REACH = 0.03;

// What stands on a square keeps this far, and its room, from the middle of its lines (half a road's width, and a
//  little), and from the middle of the square (the unit's stand, and a little); and how many angles round a claim tries.
export const LINE_CLEAR = 0.05,
  STAND_CLEAR = 0.22,
  CLAIM_ANGLES = 72;

/** How far either side of a point the land's height is read for its normal. */
export const NORMAL_STEP = 0.05;
// Colours as three.js works in them, each worked out once.
const colours = new Map<string, [number, number, number]>();

const colourOf = (css: string): [number, number, number] => {
  let colour = colours.get(css);

  if (colour === undefined) {
    const { r, g, b } = new Color(css);

    colour = [r, g, b];
    colours.set(css, colour);
  }

  return colour;
};

// Each shape's triangles, a point at a time, worked out once: solids are copies of them, moved into place.
const triangles = new WeakMap<
  BufferGeometry,
  { positions: Float32Array; normals: Float32Array }
>();

const trianglesOf = (
  shape: BufferGeometry
): { positions: Float32Array; normals: Float32Array } => {
  let made = triangles.get(shape);

  if (made === undefined) {
    const flat = shape.index === null ? shape : shape.toNonIndexed();

    made = {
      positions: new Float32Array(flat.getAttribute('position').array),
      normals: new Float32Array(flat.getAttribute('normal').array),
    };
    triangles.set(shape, made);

    if (flat !== shape) {
      flat.dispose();
    }
  }

  return made;
};

/** Where the sun is, from what it lights: the stage puts its light there (`stage.ts`). */
export const SUN_FROM = [30, 40, 20] as const;

// Worked in, a solid at a time.
const MATRIX = new Matrix4(),
  NORMALS = new Matrix3(),
  POSITION = new Vector3(),
  ROTATION = new Quaternion(),
  EULER = new Euler(),
  SCALE = new Vector3();

/**
 * The channels of the `rivers` through a square: each line of each course, with how far either side of it its
 *  channel's flat bed reaches (`bedWidthOf`).
 */
export const channelsOf = (
  rivers: readonly RiverPath[]
): [readonly [number, number], readonly [number, number], number][] =>
  rivers.flatMap(({ points, widths }) =>
    points
      .slice(1)
      .map(
        (
          to,
          at
        ): [readonly [number, number], readonly [number, number], number] => [
          points[at]!,
          to,
          bedWidthOf(Math.max(widths[at] ?? 0, widths[at + 1] ?? 0)),
        ]
      )
  );

// A river through a square, for the bridges over it: its course, and a circle round all its bridges reach, past which
//  it's nothing: (`cu`, `cv`), and the radius.
type Water = { path: RiverPath; cu: number; cv: number; reach: number };

/** Lays shapes for one square into a soup of triangles. */
class Layer {
  readonly soup: Soup;
  readonly place: OverlayPlace;
  // The rivers' channels through the square, each line of each course with how far either side of it its channel's
  //  flat bed reaches (its water's width and `FLOOR`): what's laid on the square keeps clear of them, as of its lines.
  readonly channels: [
    readonly [number, number],
    readonly [number, number],
    number
  ][];

  // The rivers through the square, for the bridges over them.
  readonly #waters: Water[];

  constructor(soup: Soup, place: OverlayPlace) {
    this.soup = soup;
    this.place = place;
    this.#waters = (place.rivers ?? []).map((path) => {
      const { points, widths } = path,
        [su, sv] = points[0]!,
        [eu, ev] = points[points.length - 1]!,
        cu = (su + eu) / 2,
        cv = (sv + ev) / 2;

      return {
        path,
        cu,
        cv,
        reach:
          Math.max(
            ...points.map(
              ([u, v], at) => Math.hypot(u - cu, v - cv) + (widths[at] ?? 0)
            )
          ) +
          BRIDGE.past +
          BRIDGE.reach,
      };
    });
    this.channels = channelsOf(place.rivers ?? []);
  }

  // The land's height at a point; at sea, the water's surface.
  ground(u: number, v: number, afloat = false): number {
    const height = this.place.heightAt(u, v);

    return afloat ? Math.max(0, height) : height;
  }

  // Where (`u`, `v`) is by a river through the square, if its bridges reach it: its water's surface there and how far
  //  past its water's edge it is (less than none over its water), by where it falls along its course (`riverNear`).
  //  Its water lies on its bed, `RIVER_LIFT` over it, but never under the sea's level (`ribbons.ts`).
  #near(
    { path, cu, cv, reach }: Water,
    u: number,
    v: number
  ): [surface: number, beyond: number] | null {
    if ((u - cu) ** 2 + (v - cv) ** 2 >= reach * reach) {
      return null;
    }

    const [distance, width, level] = riverNear(path, u, v);

    return [Math.max(0, bedOf(level) + RIVER_LIFT), distance - width];
  }

  /**
   * How high a bridge's deck is at (`u`, `v`): `BRIDGE.clearance` over a river's water, across it and `BRIDGE.past`
   *  either side, then falling as steeply as `BRIDGE.slope`; the highest of the rivers' there, and none (`-Infinity`)
   *  where none reaches. Or a causeway's (`CAUSEWAY`), if higher, where there can be a pool.
   */
  deckAt(u: number, v: number): number {
    return Math.max(
      this.#spanAt(u, v),
      this.pooled && this.place.poolsAt?.(u, v) === true
        ? CAUSEWAY.level
        : -Infinity
    );
  }

  // A bridge's deck over the rivers alone at (`u`, `v`), or none (`-Infinity`).
  #spanAt(u: number, v: number): number {
    let highest = -Infinity;

    for (const water of this.#waters) {
      const near = this.#near(water, u, v);

      if (near !== null) {
        const out = Math.max(0, near[1] - BRIDGE.past);

        if (out <= BRIDGE.reach) {
          highest = Math.max(
            highest,
            near[0] + BRIDGE.clearance - BRIDGE.slope * out
          );
        }
      }
    }

    return highest;
  }

  /** The water's surface at (`u`, `v`), where it's over a river's water or `BRIDGE.past` its edge; or none. */
  waterAt(u: number, v: number): number | null {
    let highest: number | null = null;

    for (const water of this.#waters) {
      const near = this.#near(water, u, v);

      if (near !== null && near[1] <= BRIDGE.past) {
        highest = Math.max(highest ?? -Infinity, near[0]);
      }
    }

    return highest;
  }

  #pooled: boolean | undefined;

  /**
   * Whether the square, or one beside it, can have pools (`OverlayPlace#poolsAt`), so what's laid on a deck here may be
   *  on a causeway (`CAUSEWAY`). Asked of each square's middle, once.
   */
  get pooled(): boolean {
    const { poolsAt, centre, around, toward } = this.place;

    return (this.#pooled ??=
      poolsAt !== undefined &&
      (poolsAt(...centre) ||
        around.some((offset) => poolsAt(...toward(offset)))));
  }

  /** Whether any river runs through the square, for a bridge over it, or it may have a causeway over a pool. */
  get bridging(): boolean {
    return this.#waters.length > 0 || this.pooled;
  }

  /**
   * Whether a bridge's or a causeway's wall stands at (`u`, `v`): where a bridge's deck is over the land, or a
   *  causeway's over a pool's water, not where it's only a little over low, dry land.
   */
  walledAt(u: number, v: number): boolean {
    const ground = this.ground(u, v);

    return (
      this.#spanAt(u, v) > ground ||
      (ground < 0 && this.pooled && this.place.poolsAt?.(u, v) === true)
    );
  }

  // The land's normal at a point, from its height either side; or a bridge's deck's, where it's on one, `deck` high at
  //  the point. A deck rises less than a unit for a unit along (`BRIDGE.slope` across its river, and its river's level
  //  falling as steeply as about 0.75 along it, under 0.83 together, since #1391), so where it's further under the land
  //  either side than the step to it, it's under the land there too, and needn't be asked. Not so just past a deck's
  //  reach, where it's none, where another river's cut the land far lower than its own: there a normal can miss the
  //  deck beside it; nor where a river's level climbs, as it does in places till they're ordered downhill (#1388),
  //  more steeply than that.
  #normal(u: number, v: number, deck = -Infinity): [number, number, number] {
    const e = NORMAL_STEP;
    let east = this.place.heightAt(u + e, v),
      west = this.place.heightAt(u - e, v),
      south = this.place.heightAt(u, v + e),
      north = this.place.heightAt(u, v - e);

    if (deck + e >= Math.min(east, west, south, north)) {
      east = Math.max(east, this.deckAt(u + e, v));
      west = Math.max(west, this.deckAt(u - e, v));
      south = Math.max(south, this.deckAt(u, v + e));
      north = Math.max(north, this.deckAt(u, v - e));
    }

    const du = (east - west) / (2 * e),
      dv = (south - north) / (2 * e),
      length = Math.hypot(du, 1, dv);

    return [-du / length, 1 / length, -dv / length];
  }

  // Each point laid on a bridge's deck, or where one might be, as it's worked out once: how high, and its normal, by
  //  where it is, across then down. Strips' and ribbons' triangles share their corners, so each is laid several times.
  readonly #decked = new Map<
    number,
    Map<number, [height: number, nx: number, ny: number, nz: number]>
  >();

  #point(
    u: number,
    v: number,
    lift: number,
    colour: [number, number, number],
    bridged = false
  ): void {
    // On no deck: not what a deck's for, or with no river through the square and no pools on it or beside it.
    if (!bridged || !this.bridging) {
      this.soup.positions.push(u, this.ground(u, v) + lift, v);
      this.soup.normals.push(...this.#normal(u, v));
      this.soup.colours.push(...colour);

      return;
    }

    let across = this.#decked.get(u);

    if (across === undefined) {
      across = new Map();
      this.#decked.set(u, across);
    }

    let at = across.get(v);

    if (at === undefined) {
      const deck = this.deckAt(u, v);

      at = [Math.max(this.ground(u, v), deck), ...this.#normal(u, v, deck)];
      across.set(v, at);
    }

    this.soup.positions.push(u, at[0] + lift, v);
    this.soup.normals.push(at[1], at[2], at[3]);
    this.soup.colours.push(...colour);
  }

  // How far apart what's laid flat must have points of its own, to follow what it lies on: nothing, where it's cut
  //  along the land's cells (`#flat`) and so lies exactly on it however far apart they are; but `STEP` for a route
  //  that may be on a bridge's deck or a causeway's (anywhere on a square a river reaches into, or with pools on it or
  //  beside it), as a deck is curved, not flat between the land's points, or where the land's cells aren't known.
  #step(bridged: boolean): number {
    return this.place.spacing === undefined || (bridged && this.bridging)
      ? STEP
      : Infinity;
  }

  // A shape laid flat on the land, its corners anticlockwise seen from above and convex, `lift` over it: cut along the
  //  land's cells where they're known (`OverlayPlace#spacing`), so each piece lies over one of its triangles and the
  //  whole of it exactly `lift` over the land, not only at its corners; over a bridge's deck where it's `bridged`.
  //  Where they're not known, a fan of triangles from its first corner.
  #flat(
    corners: readonly (readonly [number, number])[],
    lift: number,
    colour: [number, number, number],
    bridged: boolean
  ): void {
    const spacing = this.place.spacing,
      pieces =
        spacing === undefined
          ? [corners]
          : cutAlong(corners, spacing[0], spacing[1], this.place.heightAt);

    pieces.forEach((piece) => {
      for (let at = 1; at + 1 < piece.length; at++) {
        const [pu, pv] = piece[0]!,
          [qu, qv] = piece[at]!,
          [ru, rv] = piece[at + 1]!;

        // None with no area, where a cut runs through a corner.
        if (Math.abs((qu - pu) * (rv - pv) - (qv - pv) * (ru - pu)) < 1e-12) {
          continue;
        }

        this.#point(pu, pv, lift, colour, bridged);
        this.#point(qu, qv, lift, colour, bridged);
        this.#point(ru, rv, lift, colour, bridged);
      }
    });
  }

  // A cell of a strip or a ribbon laid flat on the land, `lift` over it: from (`a`) to (`b`) along its left edge, and
  //  (`c`) to (`d`) along its right, so anticlockwise seen from above it's `a`, `b`, `d`, `c`. Two triangles where the
  //  land's cells aren't known, or where it's bent so it isn't convex; one shape, cut along the land's cells, where
  //  they are, as it's fewer pieces than its two triangles cut apart.
  #cell(
    a: readonly [number, number],
    b: readonly [number, number],
    c: readonly [number, number],
    d: readonly [number, number],
    lift: number,
    colour: [number, number, number],
    bridged: boolean
  ): void {
    const round = [a, b, d, c],
      turns = round.map(([u, v], at) => {
        const [bu, bv] = round[(at + 1) % 4]!,
          [cu, cv] = round[(at + 2) % 4]!;

        return (bu - u) * (cv - bv) - (bv - v) * (cu - bu);
      });

    if (
      this.place.spacing !== undefined &&
      (turns.every((turn) => turn > 0) || turns.every((turn) => turn < 0))
    ) {
      this.#flat(round, lift, colour, bridged);

      return;
    }

    this.#flat([a, b, c], lift, colour, bridged);
    this.#flat([b, d, c], lift, colour, bridged);
  }

  /**
   * What `lay` lays, as a field's rows running `angle` round from east towards south, for its texture: each point
   *  that way in the overlay's grain (`OverlayMesh#grain`).
   */
  grained(angle: number, lay: () => void): void {
    const from = this.soup.positions.length / 3;

    lay();

    const to = this.soup.positions.length / 3;

    if (to > from) {
      this.soup.grained.push(from, to, Math.cos(angle), Math.sin(angle));
    }
  }

  /**
   * What `lay` lays, as a plant `tall` tall with its foot at `foot` (east, up, south), that sways in the wind: each
   *  point with its foot and how tall it is in the overlay's sway (`OverlayMesh#sway`).
   */
  swayed(
    foot: readonly [number, number, number],
    tall: number,
    lay: () => void
  ): void {
    const from = this.soup.positions.length / 3;

    lay();

    const to = this.soup.positions.length / 3;

    if (to > from) {
      this.soup.swaying.push(from, to, ...foot, tall);
    }
  }

  /** A convex shape laid flat on the land, its corners either way round, `lift` over it. */
  shape(
    corners: readonly (readonly [number, number])[],
    css: string,
    lift: number
  ): void {
    const turn = corners.reduce((sum, [u, v], at) => {
      const [nu, nv] = corners[(at + 1) % corners.length]!;

      return sum + u * nv - nu * v;
    }, 0);

    // Wound as a strip's cells are (`#cell`), so it faces up.
    this.#flat(
      turn > 0 ? [...corners].reverse() : corners,
      lift,
      colourOf(css),
      false
    );
  }

  /**
   * Water along each of `ways`, ditches' and a channel's, `width` wide (or as wide as `width` gives for each of its
   *  points), drawn as a river's is (`Soup#water`): mitred where it bends, so its pieces neither overlap nor part; laid
   *  on the land as a river's is, cut along its cells (`lay`), but `LIFT.ditch` over it, over the fields' rows, and
   *  never raised onto the sea; deepest down its middle, none at its banks; flowing along it, from its first point to
   *  its last, `speed` of a river's flow; never white. All laid as one: where two meet, the water's as deep as the
   *  deeper of them and flows its way, so there's no seam where one runs into another (#1548).
   */
  waterways(ways: readonly Waterway[]): void {
    const laid = ways
        .map(({ points, width, speed, ashore = false }) => {
          // Half as wide as it is at each point.
          const halfAt = (at: number) =>
            (typeof width === 'number' ? width : width[at]!) / 2;

          // Which way each length runs, a unit long, half as wide as it is at its ends, and how fast it flows; none
          //  where two points are one.
          return {
            ashore,
            lengths: points
              .slice(1)
              .map((to, at) => {
                const from = points[at]!,
                  length = Math.hypot(to[0] - from[0], to[1] - from[1]);

                return length === 0
                  ? null
                  : ([
                      (to[0] - from[0]) / length,
                      (to[1] - from[1]) / length,
                      from,
                      to,
                      length,
                      halfAt(at),
                      halfAt(at + 1),
                      speed,
                    ] as const);
              })
              .filter((length) => length !== null),
          };
        })
        .filter(({ lengths }) => lengths.length > 0),
      all = laid.flatMap(({ lengths }) => lengths);

    if (all.length === 0) {
      return;
    }

    // Each corner's two sides: across the way in and the way out, mitred, but no further out than twice its width
    //  (where it turns back on itself by more than two thirds of a half turn).
    const sidesOf = (lengths: (typeof laid)[number]['lengths']) =>
        Array.from({ length: lengths.length + 1 }, (_, at) => {
          const [iu, iv] = lengths[Math.max(0, at - 1)]!,
            [ou, ov] = lengths[Math.min(lengths.length - 1, at)]!,
            point = at === 0 ? lengths[0]![2] : lengths[at - 1]![3],
            half = at === 0 ? lengths[0]![5] : lengths[at - 1]![6],
            // Across the mitre, to the left of the way.
            nu = -(iv + ov),
            nv = iu + ou,
            norm = Math.hypot(nu, nv),
            // How far out along it the sides are, so they're `half` from either length's middle.
            out =
              norm < 1e-9
                ? half
                : half / Math.max(0.5, (nu * -iv + nv * iu) / norm);

          return norm < 1e-9
            ? ([
                [point[0] - iv * half, point[1] + iu * half],
                [point[0] + iv * half, point[1] - iu * half],
              ] as const)
            : ([
                [point[0] + (nu / norm) * out, point[1] + (nv / norm) * out],
                [point[0] - (nu / norm) * out, point[1] - (nv / norm) * out],
              ] as const);
        }),
      // How deep the water is at a point, from none at a bank to 1 down a middle, and how it flows there: the deepest
      //  length's, or where none is (out at a mitre's corner), the nearest's.
      // Each length's box, out as far past its ends and sides as two and a half times as wide as it is at its widest:
      //  further than any of its mitres' corners, where it's at least 1.5 under none deep. Every point laid is within
      //  some length's mitre, so the deepest at it is never one whose box it's out of, which needn't be looked at.
      boxes = all.map(([, , from, to, , first, last]) => {
        const pad = Math.max(first, last) * 2.5;

        return [
          Math.min(from[0], to[0]) - pad,
          Math.max(from[0], to[0]) + pad,
          Math.min(from[1], to[1]) - pad,
          Math.max(from[1], to[1]) + pad,
        ] as const;
      }),
      // The last point asked about, and what it is, as each point's depth and flow are asked about in turn.
      last = { u: NaN, v: NaN, deep: 0, flow: [0, 0] as [number, number] },
      waterAt = (
        u: number,
        v: number
      ): { deep: number; flow: [number, number] } => {
        if (u === last.u && v === last.v) {
          return last;
        }

        let deepest = -Infinity,
          flow: [number, number] = [0, 0];

        all.forEach(([du, dv, from, , length, first, end, speed], at) => {
          const [u0, u1, v0, v1] = boxes[at]!;

          if (u < u0 || u > u1 || v < v0 || v > v1) {
            return;
          }

          const along = Math.max(
              0,
              Math.min(length, (u - from[0]) * du + (v - from[1]) * dv)
            ),
            off = Math.hypot(
              u - from[0] - du * along,
              v - from[1] - dv * along
            ),
            half = Math.max(1e-9, first + ((end - first) * along) / length),
            deep = 1 - off / half;

          if (deep > deepest) {
            deepest = deep;
            flow = [du * speed, dv * speed];
          }
        });

        Object.assign(last, {
          u,
          v,
          deep: Math.max(0, Math.min(1, deepest)),
          flow,
        });

        return last;
      },
      { heightAt, spacing } = this.place,
      // Either side of each way's middle (`lay` winds each to face up), those running on into the sea's water apart.
      piecesOf = (ashore: boolean) =>
        laid.flatMap(({ lengths, ashore: from }) => {
          if (from !== ashore) {
            return [];
          }

          const sides = sidesOf(lengths);

          return lengths.flatMap((_, at): [number, number][][] => {
            const [left0, right0] = sides[at]!,
              [left1, right1] = sides[at + 1]!,
              middle0: [number, number] = [
                (left0[0] + right0[0]) / 2,
                (left0[1] + right0[1]) / 2,
              ],
              middle1: [number, number] = [
                (left1[0] + right1[0]) / 2,
                (left1[1] + right1[1]) / 2,
              ];

            return [
              [[...left0], [...left1], middle1, middle0],
              [middle0, middle1, [...right1], [...right0]],
            ];
          });
        }),
      on = {
        at: (u: number, v: number) => heightAt(u, v),
        spacingU: spacing?.[0] ?? UNCUT,
        spacingV: spacing?.[1] ?? UNCUT,
      },
      // Deep and flowing as the deepest of all the ways at each point, those laid apart too, so where they overlap
      //  they're alike.
      water = {
        shade: () => 0,
        deep: (u: number, v: number) => waterAt(u, v).deep,
        flow: (u: number, v: number) => waterAt(u, v).flow,
      };

    lay(this.soup.water, piecesOf(false), on, {
      lift: LIFT.ditch,
      // On the land as it is, even under the sea, where the rivers' shader hides it, not raised onto its surface.
      sea: -Infinity,
      ...water,
    });
    // How much it's as it is by the sea rather than as a ditch is: none where it's over a ditch's water, as it runs
    //  into it, all of it from `FEEDER.join` off it.
    const ditchLengths = laid
        .filter(({ ashore }) => !ashore)
        .flatMap(({ lengths }) => lengths),
      seaward = (u: number, v: number) => {
        const off = ditchLengths.reduce(
            (least, [du, dv, from, , length, first, last]) => {
              const along = Math.max(
                0,
                Math.min(length, (u - from[0]) * du + (v - from[1]) * dv)
              );

              return Math.min(
                least,
                Math.hypot(u - from[0] - du * along, v - from[1] - dv * along) -
                  (first + ((last - first) * along) / length)
              );
            },
            Infinity
          ),
          t = Math.max(0, Math.min(1, off / FEEDER.join));

        return t * t * (3 - 2 * t);
      };

    lay(this.soup.water, piecesOf(true), on, {
      // Down to the land as that comes down to the sea's level, so it goes under the sea's water where that begins.
      lift: (u, v) => {
        const height = heightAt(u, v),
          low = Math.max(
            0,
            Math.min(LIFT.ditch, (height * LIFT.ditch) / FEEDER.under)
          );

        // Up to a ditch's height by a ditch, but only over the sea's level, so it still goes under the sea's water.
        return height > 0
          ? LIFT.ditch + (low - LIFT.ditch) * seaward(u, v)
          : low;
      },
      // On the land as it is, even under the sea, not raised onto its surface: the sea's water, clear at its edge,
      //  covers it more the deeper it goes, until the rivers' shader hides it.
      sea: -Infinity,
      under: FEEDER.under,
      // And the sea's colour by then, a ditch's by a ditch; past that, more than all of it, however near a ditch, so
      //  the rivers' shader fades it out as the land goes under the sea's water, gone where it's `FEEDER.under` under
      //  it (`riverMaterial.ts`).
      toSea: (u, v) => {
        const share = Math.max(
          0,
          Math.min(2, 1 - heightAt(u, v) / FEEDER.under)
        );

        const near = seaward(u, v);

        // All the way to 2 where it's cut back, however near a ditch.
        return share <= 1 ? share * near : near + (share - 1) * (2 - near);
      },
      ...water,
    });
  }

  /**
   * A strip `width` wide draped over the land from one point to another, `lift` over it: over a bridge's deck where
   *  it's `bridged` and crosses a river.
   */
  strip(
    from: readonly [number, number],
    to: readonly [number, number],
    width: number,
    css: string,
    lift: number,
    bridged = false
  ): void {
    const colour = colourOf(css),
      length = Math.hypot(to[0] - from[0], to[1] - from[1]);

    if (length === 0) {
      return;
    }

    // Cut along it and across it finer than the land's points are apart where it's not cut along the land's own
    //  cells, or it's on a bridge's deck, which isn't flat between them (`#step`), so it follows them between too.
    const step = this.#step(bridged),
      steps = Math.max(1, Math.ceil(length / step)),
      strands = Math.max(1, Math.ceil(width / step)),
      // Across the strip, from its right edge to its left.
      side = [
        (-(to[1] - from[1]) / length) * width,
        ((to[0] - from[0]) / length) * width,
      ],
      at = (t: number, w: number): [number, number] => [
        from[0] + (to[0] - from[0]) * t + side[0]! * (w - 0.5),
        from[1] + (to[1] - from[1]) * t + side[1]! * (w - 0.5),
      ];

    for (let step = 0; step < steps; step++) {
      for (let strand = 0; strand < strands; strand++) {
        const [u0, v0] = at(step / steps, (strand + 1) / strands),
          [u1, v1] = at((step + 1) / steps, (strand + 1) / strands),
          [u2, v2] = at(step / steps, strand / strands),
          [u3, v3] = at((step + 1) / steps, strand / strands);

        // Wound anticlockwise seen from above (`v` runs south), so it faces up and isn't culled.
        this.#cell(
          [u0, v0],
          [u1, v1],
          [u2, v2],
          [u3, v3],
          lift,
          colour,
          bridged
        );
      }
    }
  }

  /**
   * A ribbon `width` wide draped over the land along `points`, `lift` over it: across it at each point square to the
   *  way it goes there (`ways`, or from the point before to the one after), so it bends with no notch on the outside of
   *  a bend, as strips end to end would leave. Over a bridge's deck where it's `bridged` and crosses a river.
   */
  ribbon(
    points: readonly (readonly [number, number])[],
    width: number,
    css: string,
    lift: number,
    ways?: readonly (readonly [number, number])[],
    bridged = false
  ): void {
    const colour = colourOf(css),
      // Across it at each point, from its right edge to its left, square to the way it goes there.
      sides = points.map((point, index) => {
        const before = points[index - 1] ?? point,
          after = points[index + 1] ?? point,
          [du, dv] = ways?.[index] ?? [
            after[0] - before[0],
            after[1] - before[1],
          ],
          length = Math.hypot(du, dv);

        return length === 0
          ? ([0, 0] as const)
          : ([(-dv / length) * width, (du / length) * width] as const);
      });

    for (let index = 0; index + 1 < points.length; index++) {
      const from = points[index]!,
        to = points[index + 1]!,
        fromSide = sides[index]!,
        toSide = sides[index + 1]!,
        length = Math.hypot(to[0] - from[0], to[1] - from[1]);

      if (length === 0) {
        continue;
      }

      // Cut along it and across it finer than the land's points are apart where it's not cut along the land's own
      //  cells, or it's on a bridge's deck (`#step`), so it follows them between too.
      const step = this.#step(bridged),
        steps = Math.max(1, Math.ceil(length / step)),
        strands = Math.max(1, Math.ceil(width / step)),
        at = (t: number, w: number): [number, number] => [
          from[0] +
            (to[0] - from[0]) * t +
            (fromSide[0] + (toSide[0] - fromSide[0]) * t) * (w - 0.5),
          from[1] +
            (to[1] - from[1]) * t +
            (fromSide[1] + (toSide[1] - fromSide[1]) * t) * (w - 0.5),
        ];

      for (let step = 0; step < steps; step++) {
        for (let strand = 0; strand < strands; strand++) {
          const [u0, v0] = at(step / steps, (strand + 1) / strands),
            [u1, v1] = at((step + 1) / steps, (strand + 1) / strands),
            [u2, v2] = at(step / steps, strand / strands),
            [u3, v3] = at((step + 1) / steps, strand / strands);

          // Wound as a strip's are, facing up.
          this.#cell(
            [u0, v0],
            [u1, v1],
            [u2, v2],
            [u3, v3],
            lift,
            colour,
            bridged
          );
        }
      }
    }
  }

  /**
   * A haze `radius` across hanging over the land round `centre`, `lift` over it, following it: as solid as `alpha` at
   *  its middle, thinning to nothing at its edge, in wisps (`seed`), see-through, so the land shows through it. Past
   *  the shore it rides the water's surface rather than the sea's floor. Its spokes no further apart at its edge than
   *  its rings, so it follows a slope rather than cutting into it. Laid `into` the haze, or the glow (`glow.ts`), which
   *  is as smooth as light, with no wisps.
   */
  haze(
    centre: readonly [number, number],
    radius: number,
    css: string,
    alpha: number,
    lift: number,
    seed: number,
    into: 'haze' | 'glow' = 'haze'
  ): void {
    const [r, g, b] = colourOf(css),
      [u, v] = centre,
      rings = Math.max(2, Math.ceil(radius / STEP)),
      sides = Math.max(14, Math.ceil((2 * Math.PI * radius) / STEP)),
      at = (ring: number, side: number): [number, number] => {
        const angle = (side / sides) * Math.PI * 2,
          out = (ring / rings) * radius;

        return [u + Math.cos(angle) * out, v + Math.sin(angle) * out];
      },
      // Thick in the middle, thinning smoothly to nothing at the edge (its last ring), each point a little thicker or
      //  thinner.
      solid = (ring: number, side: number): number => {
        const out = ring / rings,
          falls = (1 - out * out) ** 1.5,
          wisp =
            into === 'glow'
              ? 1
              : 0.65 + 0.35 * fraction(seed, ring * 97 + (side % sides));

        return alpha * falls * wisp;
      },
      point = (ring: number, side: number): void => {
        const [pu, pv] = ring === 0 ? [u, v] : at(ring, side);

        this.soup[into].positions.push(
          pu,
          this.ground(pu, pv, true) + lift,
          pv
        );
        this.soup[into].colours.push(r, g, b, solid(ring, side));
      };

    for (let ring = 0; ring < rings; ring++) {
      for (let side = 0; side < sides; side++) {
        if (ring === 0) {
          point(0, 0);
          point(1, side + 1);
          point(1, side);
        } else {
          point(ring, side);
          point(ring, side + 1);
          point(ring + 1, side);
          point(ring, side + 1);
          point(ring + 1, side + 1);
          point(ring + 1, side);
        }
      }
    }
  }

  /**
   * A disc `radius` across draped over the land round `centre`, `lift` over it: over a bridge's deck where it's
   *  `bridged` and over a river.
   */
  disc(
    centre: readonly [number, number],
    radius: number,
    css: string,
    lift: number,
    sides = 12,
    bridged = false
  ): void {
    const colour = colourOf(css),
      [u, v] = centre,
      // In rings no further apart than the land's points where it's not cut along the land's own cells, or it's on a
      //  bridge's deck (`#step`), so a wide one follows the land too.
      rings = Math.max(1, Math.ceil(radius / this.#step(bridged))),
      at = (ring: number, side: number): [number, number] => {
        const angle = (side / sides) * Math.PI * 2,
          out = (ring / rings) * radius;

        return [u + Math.cos(angle) * out, v + Math.sin(angle) * out];
      };

    for (let ring = 0; ring < rings; ring++) {
      for (let side = 0; side < sides; side++) {
        const outerA = at(ring + 1, side),
          outerB = at(ring + 1, side + 1);

        if (ring === 0) {
          this.#flat([[u, v], outerB, outerA], lift, colour, bridged);
        } else {
          const innerA = at(ring, side),
            innerB = at(ring, side + 1);

          this.#flat([innerA, innerB, outerA], lift, colour, bridged);
          this.#flat([innerB, outerB, outerA], lift, colour, bridged);
        }
      }
    }
  }

  /**
   * A flat four-sided face, its corners in order round it, facing `normal` (a unit long): two triangles, wound to face
   *  that way, so they're drawn from that side.
   */
  face(
    corners: readonly (readonly [number, number, number])[],
    normal: readonly [number, number, number],
    colour: readonly [number, number, number]
  ): void {
    const [a, b, c, d] = corners as [
        readonly [number, number, number],
        readonly [number, number, number],
        readonly [number, number, number],
        readonly [number, number, number]
      ],
      // Which way the first triangle faces as its corners are given: anticlockwise, seen from the side it faces.
      e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
      facing =
        (e1[1]! * e2[2]! - e1[2]! * e2[1]!) * normal[0] +
        (e1[2]! * e2[0]! - e1[0]! * e2[2]!) * normal[1] +
        (e1[0]! * e2[1]! - e1[1]! * e2[0]!) * normal[2],
      order = facing >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];

    order.forEach((corner) => {
      this.soup.positions.push(...corner);
      this.soup.normals.push(...normal);
      this.soup.colours.push(...colour);
    });
  }

  /**
   * A solid made of `shape`, its middle at (`u`, `y`, `v`), as big as `size`, turned by `turn`; a building's walls or
   *  roof, drawn with its look's detail, where it's given a `facade`.
   */
  solid(
    shape: BufferGeometry,
    at: readonly [number, number, number],
    size: readonly [number, number, number],
    css: string,
    turn: readonly [number, number, number] = [0, 0, 0],
    order: EulerOrder = 'XYZ',
    facade: Facade | null = null
  ): void {
    const { positions, normals } = trianglesOf(shape),
      first = this.soup.positions.length / 3,
      matrix = MATRIX.compose(
        POSITION.set(...at),
        ROTATION.setFromEuler(EULER.set(...turn, order)),
        SCALE.set(...size)
      ),
      e = matrix.elements,
      n = NORMALS.getNormalMatrix(matrix).elements,
      [r, g, b] = colourOf(css),
      soup = this.soup;

    // Each point moved into place, and its normal turned with it: no geometry made for it, as a chunk lays thousands.
    for (let at = 0; at < positions.length; at += 3) {
      const x = positions[at]!,
        y = positions[at + 1]!,
        z = positions[at + 2]!,
        nx = normals[at]!,
        ny = normals[at + 1]!,
        nz = normals[at + 2]!,
        tx = n[0]! * nx + n[3]! * ny + n[6]! * nz,
        ty = n[1]! * nx + n[4]! * ny + n[7]! * nz,
        tz = n[2]! * nx + n[5]! * ny + n[8]! * nz,
        length = Math.hypot(tx, ty, tz) || 1;

      soup.positions.push(
        e[0]! * x + e[4]! * y + e[8]! * z + e[12]!,
        e[1]! * x + e[5]! * y + e[9]! * z + e[13]!,
        e[2]! * x + e[6]! * y + e[10]! * z + e[14]!
      );
      soup.normals.push(tx / length, ty / length, tz / length);
      soup.colours.push(r, g, b);
    }

    if (facade !== null) {
      facadeOn(soup, first, positions, size, facade);
    }
  }

  /**
   * A `shape`, a unit each way about its middle, swept along a line from `points`' `first` to its `last`: its length
   *  (z) along the line, its width (x) `wide` `across` it, and its height (y) from `foot` to `head`, all as they are at
   *  each point of the line, so one laid after another meets it however the line bends or climbs. The points are `each`
   *  apart.
   */
  swept(
    shape: BufferGeometry,
    {
      points,
      across,
      foot,
      head,
    }: {
      points: readonly (readonly [number, number])[];
      across: readonly (readonly [number, number])[];
      foot: readonly number[];
      head: readonly number[];
    },
    first: number,
    last: number,
    wide: number,
    each: number,
    css: string,
    facade: Facade
  ): void {
    const { positions, normals } = trianglesOf(shape),
      [r, g, b] = colourOf(css),
      soup = this.soup;

    for (let at = 0; at < positions.length; at += 3) {
      const along = first + (positions[at + 2]! + 0.5) * (last - first),
        from = Math.min(last - 1, Math.max(first, Math.floor(along))),
        t = along - from,
        between = (ends: readonly number[]): number =>
          ends[from]! + (ends[from + 1]! - ends[from]!) * t,
        [au, av] = points[from]!,
        [bu, bv] = points[from + 1]!,
        // Across it there, and along it, square to that.
        cu = across[from]![0] + (across[from + 1]![0] - across[from]![0]) * t,
        cv = across[from]![1] + (across[from + 1]![1] - across[from]![1]) * t,
        out = positions[at]! * wide,
        low = between(foot),
        y = low + (positions[at + 1]! + 0.5) * (between(head) - low),
        // Its normal turned to face as the line does.
        nu = cu * normals[at]! - cv * normals[at + 2]!,
        nv = cv * normals[at]! + cu * normals[at + 2]!,
        length = Math.hypot(nu, normals[at + 1]!, nv) || 1;

      soup.facades.push(
        soup.positions.length / 3,
        along * each,
        y - facade.base,
        facade.style,
        facade.storey
      );
      soup.positions.push(
        au + (bu - au) * t + cu * out,
        y,
        av + (bv - av) * t + cv * out
      );
      soup.normals.push(nu / length, normals[at + 1]! / length, nv / length);
      soup.colours.push(r, g, b);
    }
  }

  /**
   * A strip along a line through `points`, each `each` from the one before: from `a` to `b`, each how far `across` the
   *  line it is, and how far over its `tops`. It faces up, or to the left of the way from `a` to `b` seen from ahead.
   *  In courses of stone, where there's a `storey`.
   */
  course(
    points: readonly (readonly [number, number])[],
    across: readonly (readonly [number, number])[],
    tops: readonly number[],
    a: readonly [number, number],
    b: readonly [number, number],
    each: number,
    css: string,
    storey?: number
  ): void {
    const [r, g, blue] = colourOf(css),
      soup = this.soup,
      wide = Math.hypot(b[0] - a[0], b[1] - a[1]),
      // Which way it faces across the line, and up.
      [out, up] = [-(b[1] - a[1]) / wide, (b[0] - a[0]) / wide],
      corner = (index: number, end: readonly [number, number]): void => {
        const [u, v] = points[index]!,
          [cu, cv] = across[index]!,
          before = Math.max(0, index - 1),
          after = Math.min(points.length - 1, index + 1),
          slope = (tops[after]! - tops[before]!) / ((after - before) * each),
          // Along the line, at its slope, so it's lit as it leans.
          n = [cu * out + cv * up * slope, up, cv * out - cu * up * slope],
          length = Math.hypot(...n);

        if (storey !== undefined) {
          soup.facades.push(
            soup.positions.length / 3,
            index * each,
            end[1] + (Math.abs(out) > 0.5 ? 0 : end[0]),
            FACADE.masonry,
            storey
          );
        }

        soup.positions.push(
          u + cu * end[0],
          tops[index]! + end[1],
          v + cv * end[0]
        );
        soup.normals.push(...n.map((part) => part / length));
        soup.colours.push(r, g, blue);
      };

    for (let index = 0; index + 1 < points.length; index++) {
      corner(index, a);
      corner(index + 1, a);
      corner(index + 1, b);
      corner(index, a);
      corner(index + 1, b);
      corner(index, b);
    }
  }

  /**
   * A fire's flames (`plume.ts`): its tongues, overlapping (`FLAME_TONGUES`), each standing upright round its foot
   *  (`u`, `y`, `v`) as much of `width` across and `height` tall as it is, and cut into rungs up it so it bends (each
   *  a quad turned about the upright to face the camera as it's drawn), its flame licking up it. Each of its points is
   *  its tongue's foot, its width and height and its rung's bottom, of its height, in its colour; which corner it is
   *  told by its place.
   */
  flame(
    [u, y, v]: readonly [number, number, number],
    width: number,
    height: number
  ): void {
    const fire = this.soup.fire;

    FLAME_TONGUES.forEach(([across, along, wide, tall]) => {
      for (let rung = 0; rung < FLAME.rungs; rung++) {
        for (let corner = 0; corner < 6; corner++) {
          fire.positions.push(u + across * width, y, v + along * width);
          fire.colours.push(width * wide, height * tall, rung / FLAME.rungs, 0);
        }
      }
    });
  }

  /**
   * A plume of smoke (`plume.ts`): its puffs, each a quad drawn at its foot as it rises, billows and drifts its way;
   *  and, where it rises from a fire, its embers too (in the fire's geometry). Each of their points is the plume's
   *  foot, its scale, its lean and how fast its puffs rise in its colour (an ember's 1; less than 0 where it's
   *  `steam`), which corner it is told by its place.
   */
  plume({ foot, scale, lean, steam }: Plume, embers: boolean): void {
    const smoke = this.soup.smoke,
      fire = this.soup.fire,
      rate = plumeRate(scale) * (steam === true ? -1 : 1);

    for (let point = plumePuffs(scale) * 6; point > 0; point--) {
      smoke.positions.push(...foot);
      smoke.colours.push(scale, lean[0], lean[1], rate);
    }

    if (embers) {
      for (let point = plumeEmbers(scale) * 6; point > 0; point--) {
        fire.positions.push(...foot);
        fire.colours.push(scale, lean[0], lean[1], 1);
      }
    }
  }

  /** A point `distance` of the square's reach from its middle, at its `n`th seeded angle. */
  spot(n: number, distance: number): [number, number] {
    const angle = fraction(this.place.seed, n) * Math.PI * 2,
      [u, v] = this.place.centre;

    return [
      u + Math.cos(angle) * distance * this.place.radius,
      v + Math.sin(angle) * distance * this.place.radius,
    ];
  }

  // The lines across the square that what stands on it keeps clear of: its roads and railroads, a fortress's walls,
  //  an airbase's runway. And what stands there already: where, and how much room it takes.
  readonly lines: [readonly [number, number], readonly [number, number]][] = [];
  // Its roads and railroads among them, each from its middle out one way, keyed by that way: the houses of a city beside
  //  it line them. And the roads past its corners, and the piers of the cities beside it, which they keep clear of too.
  readonly runs: Run[] = [];
  readonly past: [readonly [number, number], readonly [number, number]][] = [];
  // What bridges' walls open for as they do for the square's roads and railroads: an airbase's runway and its apron,
  //  and a road or railroad on its own, which isn't one of its runs. And roads' and railroads' bridges' walls, laid
  //  last, once all of those are known.
  readonly crossings: Run[] = [];
  readonly later: (() => void)[] = [];
  readonly taken: [number, number, number][] = [];
  // Where each plant grown stands, and what it is.
  readonly grown: [number, number, PlantKind][] = [];
  // The fish a set's models draw here, to swim once all that's laid has taken its room (`settleSwimmers`).
  readonly fish: FishLaid[] = [];

  /**
   * How much more than it needs something taking `room` at (`u`, `v`) has clear: of the square's lines, of its rivers'
   *  channels, of what stands there already (`taken`, or those of it given), and of the unit's stand at its middle,
   *  the least of them; and, if it's to stay `inside`, of the square's edge, but for `EDGE_REACH`. Less than none where
   *  it hasn't enough.
   */
  clearance(
    u: number,
    v: number,
    room: number,
    inside = false,
    stand = STAND_CLEAR,
    taken: readonly (readonly [number, number, number])[] = this.taken
  ): number {
    const [cu, cv] = this.place.centre,
      { outline } = this.place;
    let least = Math.hypot(u - cu, v - cv) - stand - room;

    this.lines.forEach(([a, b]) => {
      least = Math.min(least, distanceTo(u, v, a, b) - LINE_CLEAR - room);
    });
    this.channels.forEach(([a, b, reach]) => {
      least = Math.min(least, distanceTo(u, v, a, b) - reach - room);
    });
    taken.forEach(([tu, tv, other]) => {
      least = Math.min(least, Math.hypot(u - tu, v - tv) - other - room);
    });

    if (inside) {
      // How far inside the edge, or past it, less than none.
      const edge =
        Math.min(
          ...outline.map((corner, index) =>
            distanceTo(u, v, corner, outline[(index + 1) % outline.length]!)
          )
        ) * (this.place.owns(u, v) ? 1 : -1);

      least = Math.min(least, edge + EDGE_REACH - room);
    }

    return least;
  }

  /**
   * Whether (`u`, `v`) has `room` clear of the square's lines, of its rivers' channels, of what stands there already
   *  (`taken`, or those of it given), and of the stand, by `stand` from the middle.
   */
  hasRoom(
    u: number,
    v: number,
    room: number,
    stand = STAND_CLEAR,
    taken: readonly (readonly [number, number, number])[] = this.taken
  ): boolean {
    return this.clearance(u, v, room, false, stand, taken) >= 0;
  }

  /**
   * A place for something taking `room`, about `distance` of the square's reach from its middle, taken for it: the
   *  first with room for it of 72 angles round from its `n`th seeded one, at that distance, then a little nearer, then a
   *  little further. Where none has room (a fortress's walls, or roads every way), the one with the most.
   */
  claim(n: number, distance: number, room: number): [number, number] {
    const { at } = this.#search(n, distance, room);

    this.taken.push([at[0], at[1], room]);

    return at;
  }

  /**
   * A place for something taking the most of `rooms` (largest first) it has room for inside the square, but for
   *  `EDGE_REACH`, taken for it, with the room it takes: as `claim`, but trying a ring a little nearer in too, and the
   *  last of `rooms` where none has room for any. Only where it's `dry`, if that's asked, and none where nowhere is.
   *  The `distance` may be given for each room, for something whose largest needs trying further out.
   */
  claimMost(
    n: number,
    distance: number | ((room: number) => number),
    rooms: readonly number[]
  ): [number, number, number];
  claimMost(
    n: number,
    distance: number | ((room: number) => number),
    rooms: readonly number[],
    dry: (u: number, v: number, room: number) => boolean
  ): [number, number, number] | null;
  claimMost(
    n: number,
    distance: number | ((room: number) => number),
    rooms: readonly number[],
    dry?: (u: number, v: number, room: number) => boolean
  ): [number, number, number] | null {
    const out = (room: number): number =>
      typeof distance === 'number' ? distance : distance(room);
    let found = this.#search(n, out(rooms[0]!), rooms[0]!, true, dry),
      room = rooms[0]!;

    for (const each of rooms.slice(1)) {
      if (found.clear >= 0) {
        break;
      }

      found = this.#search(n, out(each), each, true, dry);
      room = each;
    }

    if (found.clear === -Infinity) {
      return null;
    }

    this.taken.push([found.at[0], found.at[1], room]);

    return [found.at[0], found.at[1], room];
  }

  /**
   * A place for something taking the most of `rooms` (largest first) it has room for inside the square, as
   *  `claimMost`, but tried from `angle` round, not a seeded one, taken for it, with the room it takes, only where it's
   *  `fit` (on the land, or in the sea): or none, where there's no room for even the last of `rooms`, and nothing's
   *  taken.
   */
  claimFrom(
    angle: number,
    distance: number,
    rooms: readonly number[],
    fit: (u: number, v: number, room: number) => boolean
  ): [number, number, number] | null {
    for (const room of rooms) {
      const found = this.#searchFrom(angle, distance, room, true, fit);

      if (found.clear >= 0) {
        this.taken.push([found.at[0], found.at[1], room]);

        return [found.at[0], found.at[1], room];
      }
    }

    return null;
  }

  // The first place with room, as `claim` tries them, or the one with the most, and how much it has to spare: of those
  //  `dry`, if that's asked, and none to spare (`-Infinity`) where none is.
  #search(
    n: number,
    distance: number,
    room: number,
    inside = false,
    dry?: (u: number, v: number, room: number) => boolean
  ): { at: [number, number]; clear: number } {
    return this.#searchFrom(
      fraction(this.place.seed, n) * Math.PI * 2,
      distance,
      room,
      inside,
      dry
    );
  }

  // As `#search`, from `first` round.
  #searchFrom(
    first: number,
    distance: number,
    room: number,
    inside = false,
    dry?: (u: number, v: number, room: number) => boolean
  ): { at: [number, number]; clear: number } {
    const [u, v] = this.place.centre;
    let best: [number, number] = [u, v],
      most = -Infinity;

    // Inside a square, a ring a little nearer than the first too, where a hex's corners have the most room.
    for (const out of inside
      ? [distance, distance * 0.94, distance * 0.88, distance * 1.1]
      : [distance, distance * 0.88, distance * 1.1]) {
      for (let k = 0; k < CLAIM_ANGLES; k++) {
        const angle = first + (k / CLAIM_ANGLES) * Math.PI * 2,
          at: [number, number] = [
            u + Math.cos(angle) * out * this.place.radius,
            v + Math.sin(angle) * out * this.place.radius,
          ],
          clear = this.clearance(at[0], at[1], room, inside);

        // Only where it'd be taken is it asked whether it's dry, as that's dearer.
        if (
          (clear >= 0 || clear > most) &&
          dry !== undefined &&
          !dry(at[0], at[1], room)
        ) {
          continue;
        }

        if (clear >= 0) {
          return { at, clear };
        }

        if (clear > most) {
          best = at;
          most = clear;
        }
      }
    }

    return { at: best, clear: most };
  }
}

// A road or railroad that joins nothing, and isn't on its own (beside a city, under a railroad), isn't drawn, as on the
//  2D map.
const drawn = (route: Route): boolean => route.alone || route.joins.length > 0;

/** How far a road's half bows from the straight line at most, as a share of its length, where it has no way through. */
export const ROAD_BOW = 0.09;

/**
 * How far a route's way through a square's middle turns from the straight line between the two ways it joins there,
 *  at most, either way, in radians: a seeded sway, so a long straight road or railroad meanders from square to square
 *  rather than running like a ruler's line.
 */
export const ROUTE_SWAY = 0.2;

// How many pieces a road's half is drawn in, along its bend, at the fewest: more where it's long, so each is shorter
//  than a draped strip's step, and the ribbon needn't cut them again.
const ROAD_PIECES = 8;

// How little a road through a square turns at its middle, as the cosine of the angle between the ways its halves go,
//  in and out, for its bridges' walls to be one, mitred there: a road straight through, however its halves bow.
const THROUGH = 0.3;

// The keys of what bridges' walls open for that isn't one of a square's runs (`Layer#crossings`): its own, apart from
//  the runs' (`wayIndex`, 300 and more).
const RUNWAY_KEY = 0,
  APRON_KEY = 1,
  ALONE_ROAD = 2,
  ALONE_RAILROAD = 3;

/** All the ways a square's roads and railroads leave it: its road's and its railroad's, which share none. */
export const routeWays = (
  overlay: Pick<SquareOverlay, 'road' | 'railroad'>
): (readonly [number, number])[] => [
  ...(overlay.road?.joins ?? []),
  ...(overlay.railroad?.joins ?? []),
];

/**
 * Where a square is, for its roads' and railroads' halves: its middle, its neighbours', a number of its own; and, where
 *  rivers run through it, its outline and them, so they keep to a river's bank (`bankEnd`, `overlay/banks.ts`).
 */
export type RoutePlace = Pick<OverlayPlace, 'centre' | 'toward' | 'seed'> &
  Partial<Pick<OverlayPlace, 'outline' | 'rivers'>>;

// Whether a river runs through the square, for its routes, so they may keep to a bank there.
const banked = (place: RoutePlace): place is RoutePlace & BankPlace =>
  place.outline !== undefined && (place.rivers?.length ?? 0) > 0;

/**
 * Which way the half of a route out of a square towards its neighbour `offset` away leaves the square's middle, as a
 *  unit, given all the ways (`ways`) its roads and railroads leave it: so the halves of a way through the square are
 *  one smooth curve, not two lines meeting at an angle. Its ways are paired, the most nearly opposite first, where they
 *  turn no more than a right angle (a sharper turn's no way through, but a hairpin): each pair's halves leave the
 *  middle back to back, along the line from one way to the other, swayed a seeded way (`ROUTE_SWAY`). A way left over
 *  leaves it halfway between its own way and the nearer way of the pairs', so it merges into the way through rather
 *  than meeting it square on; or, with no way through it can merge into, nothing: it bows its own way (`ROAD_BOW`).
 *  Rivers' courses pair their ways the same way (`leavingWay`, `ways.ts`).
 */
export const routeLeaving = (
  place: RoutePlace,
  offset: readonly [number, number],
  ways: readonly (readonly [number, number])[],
  from?: readonly [number, number]
): [number, number] | null => {
  const options = {
    sway: ROUTE_SWAY,
    ...(from === undefined ? {} : { from }),
  };

  if (!banked(place)) {
    return leavingWay(place, offset, ways, options);
  }

  const beside = {
      ...options,
      end: (way: readonly [number, number]) =>
        bankEnd(place, way)?.point ?? null,
    },
    // Each way through kept off the rivers it's beside, the same for both its halves (`offTheRivers`).
    kept = leavingWay(place, offset, ways, {
      ...beside,
      adjust: (line, one, other) =>
        offTheRivers(place, from ?? place.centre, other, one, line),
      adjustLeft: (way, own) =>
        offTheRivers(place, from ?? place.centre, own, null, way),
    });

  // Where it can't be, a half beside a river eases onto its bank its own way, and one that isn't leaves as the way
  //  through would, as before it was kept off them.
  return kept !== null || bankEnd(place, offset) !== null
    ? kept
    : leavingWay(place, offset, ways, beside);
};

/**
 * The half of a road or railroad from a square's middle towards its neighbour `offset` away (`halfway` there, which
 *  the neighbour lays the other half from), as points along it, from the middle, given all the ways the square's
 *  roads and railroads leave it (`ways`): a lane rather than a ruler's line. It leaves the middle the way
 *  `routeLeaving` gives, so a way through the square is one curve, or, with none, bowing a seeded way and as far as
 *  `ROAD_BOW` from the straight line; and comes to the edge along the straight line between the squares' middles, so
 *  it meets the neighbour's half, which does the same, smoothly, at the same point, whatever ways the neighbour has.
 *  It stays on its own square, but beside a river, where its bank may take it just past a corner (`BANK_CORNER`), into
 *  the square that shares it, which keeps clear of it (`SquareOverlay#pastRoutes`). Where the square's routes meet off its middle (`junction`, an offset from it, as
 *  `SquareOverlay#junction` has it: on a mountain, beside its peak), it starts there instead, and leaves it as they
 *  pair from there, so every half on the square still starts at one point.
 */
export const roadHalf = (
  place: RoutePlace,
  offset: readonly [number, number],
  ways: readonly (readonly [number, number])[] = [offset],
  junction: readonly [number, number] = [0, 0]
): { points: [number, number][]; ways: [number, number][] } => {
  const [cu, cv] = place.centre,
    [hu, hv] = halfway(place, offset),
    // Along the line between the squares' middles, from this one's to the edge.
    lineU = hu - cu,
    lineV = hv - cv,
    // Where it leaves the square, and the way it goes there: beside the river that links the squares, along it; or
    //  halfway, along the line.
    bank = banked(place) ? bankEnd(place, offset) : null,
    [mu, mv] = bank?.point ?? [hu, hv],
    // Where it starts, and how far it is from there to the edge.
    u = cu + junction[0],
    v = cv + junction[1],
    du = mu - u,
    dv = mv - v,
    length = Math.hypot(du, dv);

  if (length === 0 || Math.hypot(lineU, lineV) === 0) {
    return { points: [[u, v]], ways: [[0, 0]] };
  }

  // The way it leaves where it starts, as the way through the square it's half of does, if it's one.
  const leaving = routeLeaving(
      place,
      offset,
      ways,
      junction[0] === 0 && junction[1] === 0 ? undefined : [u, v]
    ),
    // Beside the river linking the squares, from where the routes meet onto its bank: along it, its width off it.
    beside =
      bank === null || !banked(place)
        ? null
        : bankHalf(
            place,
            offset,
            [u, v],
            Math.max(ROAD_PIECES, Math.ceil((length * 1.02) / STEP)),
            leaving
          );

  if (beside !== null) {
    return beside;
  }

  // A cubic: its second handle two thirds along the line between the squares' middles, so it ends along it; its first
  //  a third of the way along the way it leaves where it starts, or, with none, a third along the way to the edge, out
  //  to the side (a cubic's bow there is 4/9 of its handle's reach).
  const reach =
      ((fraction(place.seed, wayIndex(offset)) * 2 - 1) * ROAD_BOW * length) /
      (4 / 9),
    side = [-dv / length, du / length],
    handle =
      leaving === null
        ? [u + du / 3 + side[0]! * reach, v + dv / 3 + side[1]! * reach]
        : [u + (leaving[0] * length) / 3, v + (leaving[1] * length) / 3],
    later =
      bank === null
        ? [cu + (lineU * 2) / 3, cv + (lineV * 2) / 3]
        : [
            mu - (bank.way[0] * Math.hypot(lineU, lineV)) / 3,
            mv - (bank.way[1] * Math.hypot(lineU, lineV)) / 3,
          ];

  const pieces = Math.max(ROAD_PIECES, Math.ceil((length * 1.02) / STEP)),
    ts = Array.from({ length: pieces + 1 }, (_, index) => index / pieces);

  return {
    points: ts.map((t) => {
      const a = (1 - t) ** 3,
        b = 3 * (1 - t) ** 2 * t,
        c = 3 * (1 - t) * t ** 2,
        d = t ** 3;

      return [
        a * u + b * handle[0]! + c * later[0]! + d * mu,
        a * v + b * handle[1]! + c * later[1]! + d * mv,
      ];
    }),
    // The way it goes at each point, the curve's own, so its last is along the straight line exactly.
    ways: ts.map((t) => {
      const a = 3 * (1 - t) ** 2,
        b = 6 * (1 - t) * t,
        c = 3 * t ** 2,
        wu =
          a * (handle[0]! - u) +
          b * (later[0]! - handle[0]!) +
          c * (mu - later[0]!),
        wv =
          a * (handle[1]! - v) +
          b * (later[1]! - handle[1]!) +
          c * (mv - later[1]!),
        size = Math.hypot(wu, wv);

      return size === 0 ? [du / length, dv / length] : [wu / size, wv / size];
    }),
  };
};

/** Where a square's roads and railroads meet, as an offset from its middle: its own (`SquareOverlay#junction`), or it. */
export const junctionOn = (
  overlay: Pick<SquareOverlay, 'junction'>
): readonly [number, number] => overlay.junction ?? [0, 0];

const road = (
  layer: Layer,
  route: Route,
  ways: readonly (readonly [number, number])[],
  junction: readonly [number, number] = [0, 0]
): void => {
  const { place } = layer;

  if (!drawn(route)) {
    return;
  }

  const halves = route.joins.map((offset) =>
      roadHalf(place, offset, ways, junction)
    ),
    keys = route.joins.map(wayIndex);

  halves.forEach(({ points, ways }) =>
    layer.ribbon(points, ROAD_HALF * 2, ROAD, LIFT.road, ways, true)
  );

  // Its bridges' walls. Through the square, where its two halves turn no more than `THROUGH` at its middle, both
  //  halves' as one, from one edge to the other, mitred at its middle, so they meet; otherwise each half's, open where
  //  they meet.
  const [a, b] = halves,
    // Which way it comes in to its middle along its first half, and which way it goes out along its second.
    [inU, inV] = a === undefined ? [0, 0] : [-a.ways[0]![0], -a.ways[0]![1]],
    [outU, outV] = b?.ways[0] ?? [0, 0],
    through = halves.length === 2 && inU * outU + inV * outV >= THROUGH;

  if (through) {
    const [iu, iv] = leftOf([inU, inV]),
      [ou, ov] = leftOf([outU, outV]),
      // On both edges: as far along their sides' sum as makes it a unit along each.
      mitre = 1 + iu * ou + iv * ov;

    layer.later.push(() =>
      bridgeWalls(
        layer,
        [...[...a!.points].reverse(), ...b!.points.slice(1)],
        ROAD_HALF,
        LIFT.road,
        STONE,
        [
          ...layer.runs.filter(({ key }) => key !== keys[0] && key !== keys[1]),
          ...layer.crossings,
        ],
        [
          ...a!.ways
            .slice(1)
            .reverse()
            .map(([u, v]) => leftOf([-u, -v])),
          [(iu + ou) / mitre, (iv + ov) / mitre],
          ...b!.ways.slice(1).map(leftOf),
        ]
      )
    );
  } else {
    halves.forEach(({ points, ways }, index) =>
      layer.later.push(() =>
        bridgeWalls(
          layer,
          points,
          ROAD_HALF,
          LIFT.road,
          STONE,
          [
            ...layer.runs.filter(({ key }) => key !== keys[index]),
            ...layer.crossings,
          ],
          ways.map(leftOf)
        )
      )
    );
  }

  // On its own, its disc's what others' walls open for.
  if (route.alone) {
    layer.crossings.push({
      key: ALONE_ROAD,
      points: [place.centre, place.centre],
      half: 0.09,
    });
  }

  // Where its halves meet, rounded: where its routes meet.
  layer.disc(
    [place.centre[0] + junction[0], place.centre[1] + junction[1]],
    route.alone ? 0.09 : 0.035,
    ROAD,
    LIFT.road,
    12,
    true
  );
};

// How far a railroad's rails are from its middle, either side.
const GAUGE = 0.025;

// How many sleepers lie across each half of a railroad, evenly along it, none at its ends, so they're as far apart
//  across the edge between two squares as along either: a half from the square's middle. One from where its routes
//  meet off the middle (`SquareOverlay#junction`), as many more or fewer as it's longer or shorter along its bend, so
//  they lie as far apart.
const SLEEPERS = 5;

const railroad = (
  layer: Layer,
  route: Route,
  ways: readonly (readonly [number, number])[],
  junction: readonly [number, number] = [0, 0]
): void => {
  if (!drawn(route)) {
    return;
  }

  const { place } = layer,
    [cu, cv] = place.centre,
    // Each half, as it bends (`roadHalf`), as a road's do. Alone, a short length of it straight across the square.
    halves: { points: [number, number][]; ways: [number, number][] }[] =
      route.alone
        ? [1, -1].map((way) => ({
            points: [
              [cu, cv],
              [cu + 0.12 * way, cv],
            ],
            ways: [
              [way, 0],
              [way, 0],
            ],
          }))
        : route.joins.map((offset) => roadHalf(place, offset, ways, junction)),
    // Each length's key among the square's runs, so its bridge's walls open only for the others.
    keys = route.alone
      ? []
      : route.joins.map((offset) => wayIndex(offset) + 100);

  // On its own, what others' walls open for.
  if (route.alone) {
    layer.crossings.push({
      key: ALONE_RAILROAD,
      points: [halves[0]!.points[1]!, halves[1]!.points[1]!],
      half: BALLAST_HALF,
    });
  }

  halves.forEach(({ points, ways: along }, index) => {
    const sides = along.map(leftOf),
      // How far along it each point is.
      distances = points.reduce<number[]>(
        (sum, point, at) =>
          at === 0
            ? [0]
            : [
                ...sum,
                sum[at - 1]! +
                  Math.hypot(
                    point[0] - points[at - 1]![0],
                    point[1] - points[at - 1]![1]
                  ),
              ],
        []
      ),
      total = distances[distances.length - 1] ?? 0,
      // The point `distance` along it, and the way across it there.
      at = (
        distance: number
      ): { point: [number, number]; side: [number, number] } => {
        const next = Math.max(
            1,
            distances.findIndex((each) => each >= distance)
          ),
          from = next - 1,
          span = distances[next]! - distances[from]!,
          t = span === 0 ? 0 : (distance - distances[from]!) / span,
          [su, sv] = [
            sides[from]![0] + (sides[next]![0] - sides[from]![0]) * t,
            sides[from]![1] + (sides[next]![1] - sides[from]![1]) * t,
          ],
          size = Math.hypot(su, sv) || 1;

        return {
          point: [
            points[from]![0] + (points[next]![0] - points[from]![0]) * t,
            points[from]![1] + (points[next]![1] - points[from]![1]) * t,
          ],
          side: [su / size, sv / size],
        };
      };

    layer.ribbon(points, BALLAST_HALF * 2, BALLAST, LIFT.ballast, along, true);
    layer.later.push(() =>
      bridgeWalls(
        layer,
        points,
        BALLAST_HALF,
        LIFT.ballast,
        GIRDER,
        [
          ...layer.runs.filter((run) => run.key !== keys[index]),
          ...layer.crossings.filter(({ key }) => key !== ALONE_RAILROAD),
        ],
        sides
      )
    );

    // Sleepers across it, then the two rails over them, following its bend: as many as from the middle, or from where
    //  its routes meet, as far apart, by its length along its bend (#1506), as a half from there bows.
    const offset = route.alone ? undefined : route.joins[index],
      [eu, ev] = offset === undefined ? [0, 0] : halfway(place, offset),
      fromMiddle = Math.hypot(eu - place.centre[0], ev - place.centre[1]),
      sleepers =
        offset === undefined ||
        fromMiddle === 0 ||
        (junction[0] === 0 && junction[1] === 0)
          ? SLEEPERS
          : Math.max(1, Math.round((SLEEPERS * total) / fromMiddle));

    if (total > 0) {
      for (let sleeper = 0; sleeper < sleepers; sleeper++) {
        const {
          point: [u, v],
          side: [su, sv],
        } = at(((sleeper + 0.5) / sleepers) * total);

        layer.strip(
          [u + su * GAUGE * 1.8, v + sv * GAUGE * 1.8],
          [u - su * GAUGE * 1.8, v - sv * GAUGE * 1.8],
          0.014,
          SLEEPER,
          LIFT.sleeper,
          true
        );
      }
    }

    [1, -1].forEach((way) =>
      layer.ribbon(
        points.map(([u, v], point) => [
          u + sides[point]![0] * GAUGE * way,
          v + sides[point]![1] * GAUGE * way,
        ]),
        0.01,
        RAIL,
        LIFT.rail,
        along,
        true
      )
    );
  });

  layer.disc(
    [place.centre[0] + junction[0], place.centre[1] + junction[1]],
    0.05,
    BALLAST,
    LIFT.ballast,
    12,
    true
  );
};

// The shortest piece of a row of crops left between houses, or at its end: shorter, it's left out.
const SHORTEST_ROW = 0.04;

// How far apart a row's land is sampled along it, for where it's ashore (`ashore`): no further than its shortest piece.
const ASHORE_STEP = 0.04;

/**
 * Where a row's piece from `a` to `b` along it is out of the water, as `groundAt` has the land along its middle: each
 *  stretch where it's at or over the sea's level, from where the land comes up out of it to where it goes under,
 *  sampled every `ASHORE_STEP` and found between to a ten-thousandth. The whole piece where it's all ashore.
 */
export const ashore = (
  a: number,
  b: number,
  groundAt: (s: number) => number
): [number, number][] => {
  const steps = Math.max(1, Math.ceil((b - a) / ASHORE_STEP)),
    at = (step: number) => a + ((b - a) * step) / steps,
    dry = Array.from(
      { length: steps + 1 },
      (_, step) => groundAt(at(step)) >= 0
    ),
    // Where the land crosses the sea's level between `from`, `dryFrom` there, and `to`.
    crossing = (from: number, to: number, dryFrom: boolean): number => {
      let low = from,
        high = to;

      while (high - low > 1e-4) {
        const middle = (low + high) / 2;

        if (groundAt(middle) >= 0 === dryFrom) {
          low = middle;
        } else {
          high = middle;
        }
      }

      return (low + high) / 2;
    },
    stretches: [number, number][] = [];
  let start: number | null = dry[0] ? a : null;

  for (let step = 1; step <= steps; step++) {
    if (dry[step] !== dry[step - 1]) {
      const edge = crossing(at(step - 1), at(step), dry[step - 1]!);

      if (dry[step]) {
        start = edge;
      } else {
        stretches.push([start!, edge]);
        start = null;
      }
    }
  }

  if (start !== null) {
    stretches.push([start, b]);
  }

  return stretches;
};

/** Where a row's piece `[a, b]` may be sown: its part wholly inside the reach (`inside`), if `SHORTEST_ROW` long. */
const sownOf = (
  [a, b]: readonly [number, number],
  inside: readonly [number, number] | null
): [number, number] | null => {
  const sa = Math.max(a, inside?.[0] ?? Infinity),
    sb = Math.min(b, inside?.[1] ?? -Infinity);

  return sb - sa >= SHORTEST_ROW ? [sa, sb] : null;
};

/**
 * What's left of the run from `from` to `to`, along a row across the square at `v`, `width` across, clear of the
 *  `houses` (footprints) by `GAP`: the pieces between them, each at least `SHORTEST_ROW` long.
 */
export const rowAround = (
  from: number,
  to: number,
  v: number,
  width: number,
  houses: readonly (readonly (readonly [number, number])[])[],
  channels: readonly (readonly [
    readonly [number, number],
    readonly [number, number],
    number
  ])[] = []
): [number, number][] => {
  const blocked = [
      ...houses
        .filter(
          (corners) =>
            Math.min(...corners.map(([, cv]) => cv)) - GAP < v + width / 2 &&
            Math.max(...corners.map(([, cv]) => cv)) + GAP > v - width / 2
        )
        .map((corners): [number, number] => [
          Math.min(...corners.map(([cu]) => cu)) - GAP,
          Math.max(...corners.map(([cu]) => cu)) + GAP,
        ]),
      ...channels.flatMap(([a, b, reach]) => {
        const across = channelAcross(a, b, reach, v, width);

        return across === null ? [] : [across];
      }),
    ].sort((a, b) => a[0] - b[0]),
    pieces: [number, number][] = [];
  let start = from;

  blocked.forEach(([a, b]) => {
    if (a - start >= SHORTEST_ROW) {
      pieces.push([start, Math.min(a, to)]);
    }

    start = Math.max(start, b);
  });

  if (to - start >= SHORTEST_ROW) {
    pieces.push([start, to]);
  }

  return pieces.filter(([a, b]) => b - a >= SHORTEST_ROW);
};

// Where `slope · u + offset` is between `low` and `high`, along a line: all of it, none, or between two `u`.
const between = (
  slope: number,
  offset: number,
  low: number,
  high: number
): [number, number] | null => {
  if (slope === 0) {
    return offset >= low && offset <= high ? [-Infinity, Infinity] : null;
  }

  const p = (low - offset) / slope,
    q = (high - offset) / slope;

  return [Math.min(p, q), Math.max(p, q)];
};

/**
 * How far across a row `width` wide along `v` a river's channel crosses it, from `a` to `b` and `reach` either side,
 *  with `GAP` either end: or nowhere. Its crossing of each of five lines down the row, its edges and between: on each,
 *  where it meets the channel's round ends, and the band between them, all one, as the channel's convex.
 */
export const channelAcross = (
  a: readonly [number, number],
  b: readonly [number, number],
  reach: number,
  v: number,
  width: number
): [number, number] | null => {
  const du = b[0] - a[0],
    dv = b[1] - a[1],
    length = Math.hypot(du, dv);
  let low = Infinity,
    high = -Infinity;

  const take = (span: readonly [number, number] | null): void => {
    if (span !== null && span[0] <= span[1]) {
      low = Math.min(low, span[0]);
      high = Math.max(high, span[1]);
    }
  };

  [-0.5, -0.25, 0, 0.25, 0.5].forEach((share) => {
    const line = v + width * share;

    // Its round ends.
    [a, b].forEach(([cu, cv]) => {
      const half = reach * reach - (line - cv) ** 2;

      take(half < 0 ? null : [cu - Math.sqrt(half), cu + Math.sqrt(half)]);
    });

    if (length === 0) {
      return;
    }

    // The band between them: how far along the line from `a` to `b` a point is, from 0 to 1, and how far across it,
    //  within `reach` either way; each straight along the row.
    const along = between(
        du / length ** 2,
        ((line - a[1]) * dv - a[0] * du) / length ** 2,
        0,
        1
      ),
      across = between(
        dv / length,
        (-a[0] * dv - (line - a[1]) * du) / length,
        -reach,
        reach
      );

    take(
      along === null || across === null
        ? null
        : [Math.max(along[0], across[0]), Math.min(along[1], across[1])]
    );
  });

  return low === Infinity ? null : [low - GAP, high + GAP];
};

// A square's fields (docs/3d-renderer.md §5.4): a patchwork of plots (`plotsOf`, `plots.ts`), with margins between them
//  and ditches along some, at the fields' `angle` (`fieldAngle`): along the land's contours where it slopes. Each
//  plot's rows are sown with a crop that suits its land and its latitude (`crops.ts`), each row in its crop's colour
//  with its plants standing on it, smaller and greener where the plot's young, and none on bare earth where it's
//  fallow; more rows on farmland, sown with two crops in turn. They reach to within a margin of an edge with fields
//  across it (`fielded`, its neighbours' offsets), meeting theirs there (`reachOf`), each row's end cut to the reach
//  (`clipTo`); but a plot carried on across an edge to a neighbour's fields like its own (`alike`: as irrigated, on the
//  same terrain, so sown with the same crop) runs on to the edge, and the neighbour's half of it on from there. They
//  give way to a city's houses on the square, stopping short of them, and to the rivers through it, stopping short of
//  their channels.
const fields = (
  layer: Layer,
  kind: 'irrigation' | 'farmland',
  angle: number,
  houses: readonly (readonly (readonly [number, number])[])[],
  terrain: string,
  claims: readonly (readonly [number, number, number])[],
  walks: Walks,
  fielded: readonly (readonly [number, number])[] = [],
  watered: readonly (readonly [number, number])[] = [],
  alike: readonly (readonly [number, number])[] = []
): void => {
  const { centre, inner, period, latitude, outline } = layer.place,
    latitudeAt = layer.place.latitudeAt ?? (() => latitude),
    sown = sownWith(
      cropAt(terrain, centre[0], centre[1], period, latitudeAt),
      kind === 'farmland'
    ),
    // As far apart as the rows of a square's fields were, side by side across the biggest square inside its outline.
    width = (inner * FIELD.reach * 2) / (kind === 'farmland' ? 6 : 4),
    // Where the neighbours with fields have their middles: one across an edge has its middle as the edge's mirror of
    //  this square's.
    besides = fielded.map((offset) => {
      const at = layer.place.toward(offset),
        [hu, hv] = layer.place.home?.(offset) ?? at;

      // Across the world's seam, the neighbour lays its fields' grid from its own copy, so it's not this one's.
      return {
        at,
        seamless: Math.hypot(hu - at[0], hv - at[1]) < 1e-6,
        alike: alike.some(([du, dv]) => du === offset[0] && dv === offset[1]),
      };
    }),
    besideOf = ([u, v]: readonly [number, number]) =>
      besides.find(
        ({ at: [bu, bv] }) =>
          Math.hypot(bu - u, bv - v) < layer.place.radius * 0.2
      ),
    reach = reachOf({
      centre,
      outline,
      fielded: (across) => besideOf(across) !== undefined,
    }),
    // Which of its edges have a neighbour's fields like its own across them, sown with the same crop, laid at the same
    //  angle, on the same grid, which it cuts its plots at, as the neighbour lays the rest of them (#1551): not across
    //  the world's seam.
    joined = edgesOf(centre, outline).map(({ across }) => {
      const beside = besideOf(across);

      return (
        beside !== undefined &&
        beside.seamless &&
        beside.alike &&
        cropAt(terrain, beside.at[0], beside.at[1], period, latitudeAt) ===
          sown[0] &&
        sameGrid(
          fieldAngle({
            centre: beside.at,
            period,
            heightAt: (u, v) => layer.place.heightAt(u, v),
          }),
          angle
        )
      );
    }),
    { plots, ditches } = plotsOf({
      centre,
      reach,
      angle,
      contour: steepness(layer.place) >= FIELD.slopeTo,
      kind,
      outline,
      joined,
    }),
    // What's in a frame's way, as it has them: houses' corners, rivers' channels, and any `more` channels.
    inFrame = (frame: Frame, more: Layer['channels'] = []) => ({
      houses: houses.map((corners) =>
        corners.map(([u, v]) => frame.into(u, v))
      ),
      channels: [...layer.channels, ...more].map(
        ([a, b, reach]) =>
          [frame.into(...a), frame.into(...b), reach] as [
            readonly [number, number],
            readonly [number, number],
            number
          ]
      ),
    });

  // The ditches as they're laid, winding along their margins (`ditchWays`) and round the houses in their way, or
  //  stopping short of those there's no way round: each one's points on the ground. Where a river crosses one, it runs
  //  into the river's water either side.
  const // The rivers' channels, drawn in as far as a ditch runs into their water.
    intoRivers = layer.channels.map(
      ([a, b, reach]) =>
        [a, b, Math.max(0, reach * FEEDER.into - GAP)] as [Point, Point, number]
    ),
    pieces = ditches.flatMap(({ frame, t, band, span }) => {
      const channels = intoRivers.map(
          ([a, b, reach]) =>
            [frame.into(...a), frame.into(...b), reach] as [
              Point,
              Point,
              number
            ]
        ),
        around = houses.map((corners) =>
          corners.map(([u, v]) => frame.into(u, v))
        );

      // Between the rivers first, which it doesn't go round, then round the houses.
      return rowAround(span[0], span[1], t, DITCH_WIDE, [], channels).flatMap(
        ([from, to]) =>
          ditchWays(
            rowAround(from, to, t, DITCH_WIDE + WINDING.sway * 2, around),
            ditchSway(frame, centre, band),
            ([as, at], [bs, bt]) => {
              const a: Point = [as, t + at],
                b: Point = [bs, t + bt];

              return (
                layer.place.owns(...frame.at(...a)) &&
                layer.place.owns(...frame.at(...b)) &&
                clearOfHouses(a, b, around, GAP + DITCH_WIDE / 2)
              );
            }
          ).map((way) => way.map(([s, off]) => frame.at(s, t + off)))
      );
    }),
    feeder = feederOf(layer, pieces, reach, watered, houses),
    // What the rows give way to, as they do to a river's: the channel feeding them, and the ditches where they leave
    //  their margins to go round a house.
    feeding: Layer['channels'] = [
      ...(feeder === null ? [] : [[feeder, FEEDER.wide / 2] as const]),
      ...pieces.map((way) => [way, DITCH_WIDE / 2 - GAP] as const),
    ].flatMap(([way, reach]) =>
      way
        .slice(1)
        .map((to, at): [Point, Point, number] => [way[at]!, to, reach])
    );

  // Each plot's rows, as far as they're laid: cut to the fields' reach and clear of what's in their way, the channel
  //  feeding the ditches too, and where their plants may stand, wholly inside it.
  // Whether its middle's under the sea's level, where the rows aren't cut to the shore.
  const drowned = layer.ground(...centre) < 0;

  const seam = seamReach(reach, outline, joined),
    laid = plots.map(({ frame, from, to, stage, cut }) => {
      // Its rows cut to the reach, or where it's cut across a joined edge, on to it, its plants too, so they carry on
      //  into the neighbour's half with no gap.
      const polygon = reachIn(frame, cut === true ? seam : reach),
        within = polygon,
        { houses: around, channels } = inFrame(frame, feeding),
        // About `width` apart (up to a quarter more, rather than squeezing in a row), filling the plot.
        rows = Math.max(1, Math.ceil((to[1] - from[1]) / width - 0.25)),
        step = (to[1] - from[1]) / rows,
        wide = step * 0.8;

      return {
        frame,
        stage,
        cut: cut === true,
        wide,
        rows: Array.from({ length: rows }, (_, row) => {
          const t = from[1] + step * (row + 0.5),
            span = spanAcross(polygon, t, wide),
            sown = spanInside(within, t, wide);

          return {
            row,
            t,
            polygon,
            sown,
            pieces:
              span === null
                ? []
                : rowAround(
                    Math.max(from[0], span[0]),
                    Math.min(to[0], span[1]),
                    t,
                    wide,
                    around,
                    channels
                  ),
          };
        }),
      };
    }),
    // Lays a plot's rows at `stage`, and sows them, or only counts what would stand there where it's `dry`: how many
    //  of its plants stand bigger than a shoot.
    layPlot = (plot: number, stage: Stage, dry = false): number => {
      const { frame, wide, rows } = laid[plot]!;

      return rows.reduce(
        (standing, { row, t, polygon, sown: inside, pieces: runs }) => {
          const crop = sown[row % sown.length]!;

          return runs.reduce((more, [a, b], piece) => {
            // Its ends cut to the reach, and to the shore where the land along its middle goes under the sea's level
            //  (#1540), but for a square that's all under it, whose rows are all that shows it's irrigated; textured
            //  along its rows (`OverlayMesh#grain`).
            (dry
              ? []
              : drowned
              ? [[a, b] as [number, number]]
              : ashore(a, b, (s) => layer.ground(...frame.at(s, t)))
            ).forEach(([from, to]) => {
              const corners = clipTo(
                [
                  [from, t - wide / 2],
                  [to, t - wide / 2],
                  [to, t + wide / 2],
                  [from, t + wide / 2],
                ],
                polygon
              );

              if (corners.length >= 3) {
                layer.grained(frame.angle, () =>
                  layer.shape(
                    corners.map(([ps, pt]) => frame.at(ps, pt)),
                    stage === 'fallow'
                      ? FALLOW
                      : stage === 'young'
                      ? youngOf(crop)
                      : CROPS[crop].ground,
                    LIFT.field
                  )
                );
              }
            });

            // Its plants where they're wholly inside the row's polygon.
            const sowing = sownOf([a, b], inside);

            return (
              more +
              (stage !== 'fallow' && sowing !== null
                ? sow(
                    layer,
                    crop,
                    sowing,
                    t,
                    wide,
                    plot * 256 + row * 16 + piece,
                    claims,
                    walks,
                    frame,
                    stage === 'young' ? YOUNG.size : 1,
                    dry
                  )
                : 0)
            );
          }, standing);
        },
        0
      );
    },
    ripe = laid.flatMap(({ stage }, plot) => (stage === 'ripe' ? [plot] : [])),
    // The ripe plots first, and how many of their plants stand.
    standing = ripe.reduce((count, plot) => count + layPlot(plot, 'ripe'), 0),
    // Where none of theirs stands (none's ripe, or a ripe plot's rows are too short for one, or roads leave them no
    //  room), the plot where the most would stand is made ripe, so a square always shows its crop standing.
    first =
      standing > 0
        ? -1
        : ripened(
            laid.map(({ stage }) => stage),
            // Not one cut across a joined edge, whose other half's laid as the neighbour has it.
            laid.map(({ stage, cut }, plot) =>
              stage === 'ripe' || cut ? 0 : layPlot(plot, 'ripe', true)
            )
          );

  laid.forEach(({ stage }, plot) => {
    if (stage !== 'ripe') {
      layPlot(plot, plot === first ? 'ripe' : stage);
    }
  });

  // Each flowing away from where the channel feeding them comes from; the one it meets, either way from there. Each
  //  narrows to its end, where it runs out among the plots, but not where it's fed, nor where it runs on across an edge
  //  or into a river.
  const meets = feeder?.[feeder.length - 1] ?? null,
    source = feeder?.[0] ?? centre,
    runsOn = ([u, v]: Point, [bu, bv]: Point): boolean => {
      const length = Math.hypot(u - bu, v - bv) || 1,
        past = 0.02 / length,
        [pu, pv] = [u + (u - bu) * past, v + (v - bv) * past];

      return (
        !layer.place.owns(pu, pv) ||
        layer.channels.some(
          ([a, b, reach]) => distanceTo(pu, pv, a, b) <= reach
        )
      );
    },
    // All the water, laid as one.
    water: Waterway[] = [],
    // A ditch's water from its first point, narrowing at its ends that end among the plots.
    ditch = (way: readonly Point[], fed: boolean): void => {
      if (way.length < 2) {
        return;
      }

      const long = lengthOf(way),
        starts = !fed && !runsOn(way[0]!, way[1]!),
        ends = !runsOn(way[way.length - 1]!, way[way.length - 2]!);
      let along = 0;

      water.push({
        points: way,
        width: way.map(([u, v], at) => {
          const before = way[at - 1];

          along +=
            before === undefined ? 0 : Math.hypot(u - before[0], v - before[1]);

          return (
            DITCH_WIDE *
            Math.min(
              starts ? tapered(along, long) : 1,
              ends ? tapered(long - along, long) : 1
            )
          );
        }),
        speed: DITCH_FLOW,
      });
    };

  if (feeder !== null) {
    const last = feeder.length - 1;

    // As wide as the ditch it joins, where it joins it; first, so its water's the one that shows there.
    water.push({
      points: feeder,
      width: feeder.map(
        (_, at) =>
          FEEDER.wide +
          (DITCH_WIDE - FEEDER.wide) *
            Math.max(0, Math.min(1, (at / last - 0.5) * 2))
      ),
      speed: FEEDER.flow,
      // From the sea, where no river runs through the tile (`feederOf`), it runs on into its water.
      ashore: !(layer.place.rivers ?? []).some(({ points }) =>
        points.some(([u, v]) => layer.place.owns(u, v))
      ),
    });
  }

  pieces.forEach((way) => {
    const on = meets === null ? null : nearestAlong(way, meets[0], meets[1]);

    if (on !== null && on.distance <= DITCH_WIDE) {
      const long = lengthOf(way);

      ditch(partOf(way, on.along, 0), true);
      ditch(partOf(way, on.along, long), true);

      return;
    }

    const [a, b] = [way[0]!, way[way.length - 1]!];

    ditch(
      Math.hypot(a[0] - source[0], a[1] - source[1]) <=
        Math.hypot(b[0] - source[0], b[1] - source[1])
        ? way
        : [...way].reverse(),
      false
    );
  });

  layer.waterways(water);
};

// How much of its width a ditch is `from` its end, `long` in all: all of it, drawn in over its last `TAPER`.
const TAPER = { over: 0.08, to: 0.2 } as const,
  tapered = (from: number, long: number): number => {
    const t = Math.min(1, from / Math.min(TAPER.over, long / 2));

    return TAPER.to + (1 - TAPER.to) * Math.sqrt(t * (2 - t));
  };

// Whether the line from `a` to `b` keeps `room` clear of every one of the `houses` (convex footprints).
const clearOfHouses = (
  a: Point,
  b: Point,
  houses: readonly (readonly Point[])[],
  room: number
): boolean => {
  const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

  return houses.every((corners) => {
    const sides = corners.map((corner, at) => {
        const [nu, nv] = corners[(at + 1) % corners.length]!;

        return (
          (nu - corner[0]) * (middle[1] - corner[1]) -
          (nv - corner[1]) * (middle[0] - corner[0])
        );
      }),
      within =
        sides.every((side) => side >= 0) || sides.every((side) => side <= 0);

    return (
      !within &&
      corners.every((corner, at) => {
        const next = corners[(at + 1) % corners.length]!;

        // Short lines, so their ends and middles are near enough.
        return (
          distanceTo(corner[0], corner[1], a, b) >= room &&
          [a, middle, b].every(
            ([u, v]) => distanceTo(u, v, corner, next) >= room
          )
        );
      })
    );
  });
};

/**
 * The channel feeding a tile's ditches (`pieces`, each's way) from the water its fields are irrigated from: a river
 *  through the tile (`OverlayPlace#rivers`, the points of its courses on the tile itself, not a neighbour's
 *  reaching in), from inside its water where it comes nearest them; or else the sea beside it (`watered`, its
 *  neighbours that are, by offset), from out under its water. One smooth curve, setting off straight from the water and
 *  turning into the nearest ditch, along it, the way most of it runs; or where there's no ditch, to the nearest of the
 *  fields' `reach`. Turned the other way along the ditch, or more or less strongly, or at last straight across to it,
 *  where that keeps it clear of the `houses` (footprints). Its points, from where it starts to where it meets them;
 *  none where there's no water to feed them from, or no way clear of the houses.
 */
export const feederOf = (
  layer: Pick<Layer, 'place'>,
  pieces: readonly (readonly (readonly [number, number])[])[],
  reach: readonly (readonly [number, number])[],
  watered: readonly (readonly [number, number])[],
  houses: readonly (readonly (readonly [number, number])[])[]
): [number, number][] | null => {
  const { centre, rivers = [], seed, owns } = layer.place,
    // The ways it may meet: the ditches, or where there are none, the reach's edge.
    lines: readonly (readonly Point[])[] =
      pieces.length > 0
        ? pieces
        : reach.length > 0
        ? [[...reach, reach[0]!]]
        : [[centre, centre]],
    // Where it'd meet them from (`u`, `v`): the nearest point of any.
    nearestTo = (u: number, v: number) =>
      lines
        .map((way) => ({ way, ...nearestAlong(way, u, v) }))
        .reduce((best, next) => (next.distance < best.distance ? next : best)),
    meeting = (u: number, v: number): [number, number] => nearestTo(u, v).at,
    // Where it could start: each point on the square along each river's course, out into its water towards the
    //  fields; or, where none is, a little past the edge towards each neighbour that's water.
    fromRivers = rivers.flatMap(({ points, widths, pond }) =>
      points.flatMap(([u, v], at): [number, number][] => {
        if (!owns(u, v)) {
          return [];
        }

        const [mu, mv] = meeting(u, v),
          distance = Math.hypot(mu - u, mv - v) || 1,
          // How far its water reaches that way: a pond's shore, a river's half-width.
          edge =
            ((pond ?? null) !== null
              ? pondAt(pond!, Math.atan2(mv - v, mu - u))
              : widths[at] ?? 0) * FEEDER.into;

        return [
          [u + ((mu - u) / distance) * edge, v + ((mv - v) / distance) * edge],
        ];
      })
    ),
    starts: [number, number][] =
      fromRivers.length > 0
        ? fromRivers
        : watered.map((offset): [number, number] => {
            const [tu, tv] = layer.place.toward(offset);

            return [
              centre[0] + (tu - centre[0]) * FEEDER.past,
              centre[1] + (tv - centre[1]) * FEEDER.past,
            ];
          });

  if (starts.length === 0) {
    return null;
  }

  // The nearest start to the fields, and where it'd meet them.
  const { start, way, at, along, distance } = starts
      .map((start) => ({ start, ...nearestTo(start[0], start[1]) }))
      .reduce((best, next) => (next.distance < best.distance ? next : best)),
    end = at;

  if (distance < DITCH_WIDE) {
    return null;
  }

  // Its ways to try, best first: turning into the ditch the way most of it runs from there, or the other way, joining
  //  it further on, as far as there's room, and as strongly as its length allows; and at last straight to it.
  const out: Point = [
      (end[0] - start[0]) / distance,
      (end[1] - start[1]) / distance,
    ],
    long = lengthOf(way),
    // Where it'd join the ditch, which way that runs there, and how strongly it'd turn into it.
    joins =
      pieces.length === 0
        ? []
        : [1, -1]
            .map((turn) => ({ turn, room: turn > 0 ? long - along : along }))
            .sort((a, b) => b.room - a.room)
            .flatMap(({ turn, room }) =>
              // At the ditch's end, turning on along the rest of it; otherwise further along.
              [1, 0.6, 0.3].flatMap((strong) => {
                const on =
                    Math.min(FEEDER.onto * distance, room * 0.6) * strong,
                  next = partOf(
                    way,
                    along + turn * on,
                    along + turn * Math.min(room, on + FEEDER.step)
                  );

                if (next.length < 2) {
                  return [];
                }

                const [to, further] = [next[0]!, next[next.length - 1]!],
                  size =
                    Math.hypot(further[0] - to[0], further[1] - to[1]) || 1,
                  hold = (FEEDER.hold * distance * strong) / size;

                return [
                  {
                    to,
                    arriving: [
                      (further[0] - to[0]) * hold,
                      (further[1] - to[1]) * hold,
                    ] as Point,
                  },
                ];
              })
            ),
    // Setting off straight for it, or where that's not clear, to one side or the other.
    joining = [0, 0.5, -0.5, 1, -1].flatMap((aside) =>
      joins.map(({ to, arriving }) => {
        const hold = FEEDER.hold * distance;

        return sweep(
          start,
          [(out[0] - out[1] * aside) * hold, (out[1] + out[0] * aside) * hold],
          to,
          arriving
        );
      })
    ),
    // Bending one way or the other, its middle as far as `FEEDER.bend` of its length off the straight, then straight.
    bend = (fraction(seed, 7300) * 2 - 1) * FEEDER.bend * distance,
    across = [bend, -bend, 0].map((by) => {
      // The bend's middle, as a quadratic curve's control, as a Hermite curve's ways.
      const turned: Point = [-out[1] * by, out[0] * by],
        half: Point = [end[0] - start[0], end[1] - start[1]];

      return sweep(
        start,
        [half[0] + turned[0] * 2, half[1] + turned[1] * 2],
        end,
        [half[0] - turned[0] * 2, half[1] - turned[1] * 2]
      );
    }),
    steps = Math.max(4, Math.ceil((distance * 1.3) / FEEDER.step)),
    // Each house's bounds, `GAP` and the channel's half-width round it.
    room = GAP + FEEDER.wide / 2,
    bounds = houses.map((corners) => [
      Math.min(...corners.map(([cu]) => cu)) - room,
      Math.max(...corners.map(([cu]) => cu)) + room,
      Math.min(...corners.map(([, cv]) => cv)) - room,
      Math.max(...corners.map(([, cv]) => cv)) + room,
    ]),
    // Whether a way keeps clear of every house, at every point of it.
    clear = (curve: (t: number) => [number, number]) =>
      Array.from({ length: steps * 2 + 1 }, (_, at) =>
        curve(at / (steps * 2))
      ).every(([u, v]) =>
        bounds.every(
          ([left, right, top, bottom]) =>
            u < left! || u > right! || v < top! || v > bottom!
        )
      ),
    curve = [...joining, ...across].find(clear);

  if (curve === undefined) {
    return null;
  }

  const { heightAt } = layer.place,
    toSea = fromRivers.length === 0,
    // Whether its way's on the tile's own land there, or on the shore or out under the sea of a neighbour that's water
    //  (a point is on one where it's on this tile, moved back by as much as that one's middle is off): not where the
    //  sea's deep enough to hide it, nor across any other neighbour.
    onLand = (t: number) => {
      const [u, v] = curve(t);

      return (
        (owns(u, v) ||
          (toSea &&
            watered.some((offset) => {
              const [tu, tv] = layer.place.toward(offset);

              return owns(u - tu + centre[0], v - tv + centre[1]);
            }))) &&
        heightAt(u, v) > (toSea ? -FEEDER.under : 0)
      );
    },
    // Where it first comes onto it, from the sea: none of it's laid across a neighbour's land.
    ashore = Array.from({ length: steps + 1 }, (_, at) => at / steps).find(
      onLand
    );

  if (ashore === undefined) {
    return null;
  }

  // Where its way crosses the coast (or the square's edge), between its last point off its land and its first on it.
  let [low, high] = [Math.max(0, ashore - 1 / steps), ashore];

  if (ashore > 0) {
    for (let halve = 0; halve < 12; halve++) {
      const middle = (low + high) / 2;

      if (onLand(middle)) {
        high = middle;
      } else {
        low = middle;
      }
    }
  }

  const course = [
    curve(high),
    ...Array.from({ length: steps + 1 }, (_, at) => at / steps)
      .filter((t) => t > high + 1e-9)
      .map(curve),
  ];

  // None where all there is of it is where it ends.
  return course.length < 2 ? null : course;
};

// How steep the land is at a square's middle, rising for a unit across, as `fieldAngle` has it.
const steepness = (place: OverlayPlace): number => {
  const [u, v] = place.centre,
    e = FIELD.slopeStep;

  return Math.hypot(
    (place.heightAt(u + e, v) - place.heightAt(u - e, v)) / (2 * e),
    (place.heightAt(u, v + e) - place.heightAt(u, v - e)) / (2 * e)
  );
};

/** A fallow plot's bare earth. */
export const FALLOW = '#7b6448';

// A ditch's width; and a young crop's green, how far its row's colour is towards it, and how big its plants are
//  against a ripe crop's.
export const DITCH_WIDE = 0.016,
  // How fast a ditch's water flows, of a river's (`Layer#waterways`).
  DITCH_FLOW = 0.3,
  // The channel feeding a square's ditches (`feederOf`): how wide; how fast it flows; how far its middle bends off the
  //  straight, of its length; how long its pieces are; how far into a river's water it starts, of the water's
  //  half-width, so it meets it with no gap; and how far towards a neighbour that's water, of the way to its middle,
  //  before it's cut back to where it's `under` the sea's level, where the sea hides it; how far along the ditch it
  //  joins from the nearest point of it, of how far off that is; and how strongly it holds to the way it sets off and
  //  the way it joins the ditch, of the same; and from the sea, over how far off a ditch it comes back up to a
  //  ditch's height and colour, so it's the ditch's where it runs into it.
  FEEDER = {
    wide: 0.024,
    flow: 0.5,
    bend: 0.12,
    step: 0.03,
    into: 0.8,
    past: 0.9,
    under: 0.03,
    onto: 0.7,
    hold: 1.2,
    join: 0.08,
  } as const,
  // How far apart the land's cells are, where it's not said, for water laid on it (`Layer#waterways`): none between.
  UNCUT = 1e4,
  YOUNG = { green: '#6e9a3c', share: 0.55, size: 0.6 } as const;

/** A young crop's row's colour: its ripe colour, `YOUNG.share` of the way to `YOUNG.green`. */
export const youngOf = (crop: CropKind): string =>
  `#${new Color(CROPS[crop].ground)
    .lerp(new Color(YOUNG.green), YOUNG.share)
    .getHexString()}`;

// How big a crop's plants are against their usual (`PLANT_HEIGHT`), from the smallest to the biggest; a date grove's
//  palms smaller than a wild one's; and how far, in its plants' spacing, each is jittered from its place.
const SOWN = [0.9, 1.1] as const,
  GROVE_PALM = 0.85,
  JITTER_SOWN = 0.15,
  // How big, against its own size, a plant at a field's edge is where it hasn't room to be its size.
  SOWN_EDGE = 0.5,
  // How near the middle a crop may reach: into the unit's stand's outer ring (`STAND_REACH`, 0.2), but not over its
  //  figures, as near as a woods' tallest trees' crowns reach (`CROWN_OVER`), which may poke through that ring too.
  SOWN_STAND = 0.17;

/**
 * How tall a crop may stand on the unit's stand at the square's middle, lower than the stand, as woods' undergrowth
 *  does; an orchard's or a grove's trees don't stand there at all.
 */
export const SHOOTS = 0.025;

/**
 * A row's piece from `a` to `b` along the row at `v`, `wide` across, sown with `crop`'s plants: on a jittered grid its
 *  `spacing` of their heights apart along it and across it, as many across as fit, each turned its own way, a vine
 *  row's along the row. Each reaches no further than the piece (its room, as far as a set's model reaches or the
 *  built-in set's shape, `roomOf`), so none reaches past its ends into a house or a river's channel, and none is
 *  bigger than the row has room for across; none under water. Each stands where it has room clear of the square's
 *  roads, of `claims` (a special, a hut, a mine) and of its rivers' channels, and of the figures on the unit's stand
 *  (`Layer#hasRoom`, `SOWN_STAND`), and a tree of the ways units walk off a Wonder's square (`walks`); where it hasn't,
 *  half its size where that has room (`SOWN_EDGE`), and where that hasn't either, only a shoot lower than the stand, as
 *  woods' ground cover does (`COVER_CLEAR`), and no orchard's or grove's tree. Each ranked for thinning by a number of
 *  its own, the `piece`th of the square's. How many stand bigger than a shoot; only counted, none grown, where it's
 *  `dry` (as where each has room doesn't hang on the others).
 */
const sow = (
  layer: Layer,
  crop: CropKind,
  [a, b]: readonly [number, number],
  v: number,
  wide: number,
  piece: number,
  claims: readonly (readonly [number, number, number])[],
  walks: Walks,
  frame: Frame,
  scale: number,
  dry = false
): number => {
  const { seed, centre } = layer.place,
    // Whether something taking `room` at (`x`, `y`) is clear of the ways units walk off the square (`walksIn`).
    walkable = (x: number, y: number, room: number): boolean =>
      walks.lanes.every(
        ([from, to]) => distanceTo(x, y, from, to) >= WALKWAY + room
      ) &&
      walks.paths.every(
        ([from, to]) => distanceTo(x, y, from, to) >= WALK_ROOM + room
      ),
    { spacing, colour, detail, tree } = CROPS[crop],
    usual = (crop === 'palm' ? GROVE_PALM : 1) * scale,
    // How far one reaches round where it stands, at its usual size.
    reach = roomOf(layer.place, crop),
    biggest = Math.min(usual * SOWN[1], (wide / 2 + GAP) / reach),
    // As far apart as at its full size, so a young crop's plants are smaller, not closer together.
    step = PLANT_HEIGHT[crop] * (usual / scale) * spacing,
    // Where along the piece they may stand, and how far either side of the row's middle.
    inset = reach * biggest,
    length = b - a - 2 * inset,
    along = length < 0 ? 0 : Math.floor(length / step) + 1,
    across = Math.max(1, Math.floor(wide / step)),
    spread = Math.max(0, wide / 2 + GAP - inset),
    jitter = step * JITTER_SOWN,
    // The built-in set's shape's colours, where no set draws it.
    plant: Plant = { kind: crop, count: 1, size: SOWN, colour, detail };
  let standing = 0;

  for (let i = 0; i < along; i++) {
    for (let j = 0; j < across; j++) {
      const n = 3000 + piece * 4096 + (i * across + j) * 8,
        x = Math.min(
          b - inset,
          Math.max(
            a + inset,
            a +
              inset +
              (along === 1 ? length / 2 : (length * i) / (along - 1)) +
              (fraction(seed, n) * 2 - 1) * jitter
          )
        ),
        y = Math.min(
          v + spread,
          Math.max(
            v - spread,
            v +
              (across === 1 ? 0 : spread * ((j / (across - 1)) * 2 - 1)) +
              (fraction(seed, n + 1) * 2 - 1) * jitter
          )
        ),
        [u, w] = frame.at(x, y),
        // A vine row's along its row: its length along `x`, turned about up as the frame is (`Layer#solid`).
        facing =
          crop === 'vines'
            ? (fraction(seed, n + 3) - 0.5) * 0.2 - frame.angle
            : fraction(seed, n + 3) * Math.PI * 2;
      let size = Math.min(
        biggest,
        usual * (SOWN[0] + (SOWN[1] - SOWN[0]) * fraction(seed, n + 2))
      );

      if (layer.ground(u, w) < 0) {
        continue;
      }

      // As big as it has room for, or half that, by a road or what's claimed its place: the edge of a field. Its room
      //  keeps clear of the figures on the unit's stand (`SOWN_STAND`); an orchard's or a grove's tree, of the ways
      //  units walk off a Wonder's square too, as the Wonder does.
      const fits = [size, size * SOWN_EDGE].find(
        (tried) =>
          layer.hasRoom(u, w, reach * tried, SOWN_STAND, claims) &&
          (!tree || walkable(u, w, reach * tried))
      );

      if (fits !== undefined) {
        size = fits;

        if (size * PLANT_HEIGHT[crop] > SHOOTS) {
          standing++;
        }
      } else {
        size = Math.min(size, SHOOTS / PLANT_HEIGHT[crop]);

        if (tree || !layer.hasRoom(u, w, reach * size, COVER_CLEAR, claims)) {
          continue;
        }
      }

      if (!dry) {
        grow(layer, plant, crop, u, w, size, facing, fraction(seed, n + 4));
      }
    }
  }

  return standing;
};

// The colours a city's roofs come in with no era (`eras.ts`), as the suites read them from here.
export { ROOFS, hutRoof };

// A city's paving, and how wide a building's walls are, under the eaves of a roof its lot's width. Its buildings'
//  walls and roofs are its era's (`eras.ts`), each building's seeded: none in its owner's colours, which its name
//  carries. So a city taken looks the same, as its marker does, till its battle's blow, as it's laid till then
//  (`Land#keepCities`); then in its new owner's era.
const PAVING = '#a39a88',
  WALLED = 0.86;

/**
 * A city's sprawl on its lot (`sprawl.ts`): its plaza paved, its streets out to the roads and its quay, and a building
 *  on each lot built, facing its way, its roof's eaves out to the lot's edges, standing on the land where it is.
 */
const city = (layer: Layer, plan: CityPlan): void => {
  const { place } = layer,
    [u, v] = place.centre,
    // Where its units stand, in front of its buildings, which keep clear of them, as its disorder does.
    units: [number, number] = [u, v + IN_FRONT_OF_CITY],
    // Its streets meet the roads coming in where they leave their squares: beside a river, on its bank.
    {
      plaza,
      streets,
      lanes,
      lots,
      sites = {},
      pluginSites = {},
    } = sprawl(
      banked(place)
        ? { ...place, edge: (offset) => bankEnd(place, offset)?.point ?? null }
        : place,
      plan,
      units
    );

  // On a bridge's deck where it's over a river, as the roads that come into it are, so they meet it at its height.
  layer.disc(plaza.at, plaza.radius, PAVING, LIFT.road, 16, true);
  streets.forEach(([from, to]) =>
    layer.strip(from, to, STREET, PAVING, LIFT.road, true)
  );
  // Its side streets, each segment of a lane in turn, with a round of paving at each of its points, so a bend has no
  //  notch, nor where a ring closes or two runs of one meet, and its ends are rounded.
  lanes.forEach((run) => {
    segmentsOf(run).forEach(([from, to]) =>
      layer.strip(from, to, LANE, PAVING, LIFT.road, true)
    );
    run.forEach((at) => layer.disc(at, LANE / 2, PAVING, LIFT.road, 8, true));
  });
  // Each building in its owner's era (`eras.ts`), or one before where it's yet to come up to it (`lotLookOf`), on
  //  the same lots as in any other; its landmarks in its era.
  const look = lookOf(plan.era),
    lotLook = (lot: Lot): EraLook =>
      lotLookOf(lot, plan.era, plan.eraShares, plan.style);

  lots.forEach((lot) => house(layer, lot, { look: lotLook(lot) }));

  // Its landmarks (`landmarks.ts`), those it has where there's room for them: its palace, if it's the capital, its
  //  temple, its marketplace, its factory, its library, its colosseum, its cathedral, its granary and its university;
  //  and what stands there, for its smoke and flags to keep clear of.
  //  And a game's plugin's, each built as the landmark it's like, its storeys scaled as its site is (`footingOf`), or
  //  drawn by a set's model of it where one has one, fitted to the same site (`layBoxModel`): the same in every era,
  //  with none of the smoke the one it's like would have, and what's round it kept clear of it up to its top.
  const landmarks = [
    ...LANDMARKS.flatMap((landmark) => {
      const site = sites[landmark];

      return site === undefined ? [] : BUILT[landmark](layer, site, look, plan);
    }),
    ...(plan.pluginLandmarks ?? []).flatMap(({ name, like, scale }) => {
      // Its own, never one `Object`'s (a building named `toString` that found no room).
      const site = Object.prototype.hasOwnProperty.call(pluginSites, name)
        ? pluginSites[name]
        : undefined;

      if (site === undefined) {
        return [];
      }

      const model = layer.place.buildingModel?.(name) ?? null;

      if (model === null) {
        return BUILT[like](layer, site, scaledLook(look, scale), plan);
      }

      // All of its box, up to its top, as a roof for the rest to keep clear of.
      const top = layBoxModel(layer, site, model);

      return [siteRoof(site, top, top)];
    }),
  ];

  // Its factories' smoke, from each chimney, where all of it keeps clear of every landmark's roof, a cathedral's
  //  spire, say, in the way the wind takes it (`plumeClearOf`).
  landmarks.forEach(
    ({ smoke }) =>
      smoke !== undefined &&
      plumeClearOf(smoke, FACTORY_SMOKE_BALLS, landmarks) &&
      layer.plume(smoke, false)
  );

  // Its walls, if it has them, round its buildings, with gates where its streets leave.
  if (plan.walled === true) {
    cityWalls(layer, streets, units);
  }

  // Its docks, if it has a Harbour, out from its quay into the sea (`docks.ts`).
  if (plan.docks === true) {
    docks(layer, plan);
  }

  // Its houses' roofs, as they're laid, for what's laid on them, and how high their chimneys reach.
  const roofs = (): Roof[] =>
    lots.map((lot) => {
      const built = lotLook(lot),
        { top, peak } = houseHeights(layer, lot, heightsIn(lot, built));

      return {
        at: lot.at,
        width: lot.width,
        eaves: top,
        peak,
        crown: top + crownOver(lot, built, lot.width * built.rise),
      };
    });

  // In civil disorder: fires on some of its roofs behind its middle, and smoke rising from them, leaning away from its
  //  units and with the wind (`disorder.ts`), each on the house that's laid there; the smoke see-through, so a unit
  //  behind it shows, whichever way the camera looks.
  if ((plan.disorder ?? 0) > 0) {
    disorderPieces({
      centre: [u, v],
      units,
      roofs: roofs(),
      among: landmarks,
      seed: plan.seed,
      columns: plan.disorder ?? 0,
      ground: (gu, gv) => layer.ground(gu, gv),
    }).forEach(({ kind, at, size, plume }) => {
      if (kind === 'fire') {
        // Its tongues within its size, however they lick and flicker (`flameExtent`, `FLAME.tallest`).
        layer.flame(
          [at[0], at[1] - size[1] / 2, at[2]],
          size[0] / 2 / flameExtent(),
          size[1] / FLAME.tallest
        );
      } else if (plume !== undefined) {
        layer.plume(plume, true);
      }
    });
  }

  // Celebrating: flags on some of its roofs (`celebration.ts`), each on the house that's laid there.
  if ((plan.celebration ?? 0) > 0) {
    celebrationPieces({
      centre: [u, v],
      units,
      roofs: roofs(),
      among: landmarks,
      seed: plan.seed,
      flags: plan.celebration ?? 0,
    }).forEach(({ at, size, colour, turn }) =>
      layer.solid(box, at, size, colour, [0, turn, 0])
    );
  }
};

// What a destroyed city's rubble is laid with, as well as its houses' own colours: the soot of the fires that took it,
//  and the moss that grows over it as it breaks down.
export const RUBBLE_COLOURS = { soot: '#2f2a27', moss: '#5f7a3c' } as const;

// How thick the stubs of a ruined house's walls are.
const RUBBLE_WALL = 0.007;

/**
 * The rubble of a city destroyed on the square (`RubblePlan`), as it breaks down: on each lot its town had, the stubs
 *  of a house's walls in their own colours, some fallen, round a heap of what fell in, its roof's colour, sooty at
 *  first, mossy later. As it goes from fresh (`broken` 0) to gone (1), its walls fall lower, its heaps settle, and
 *  more of its lots are bare. Each lot taken, so what's laid after keeps clear of it.
 */
const rubble = (layer: Layer, plan: RubblePlan): void => {
  const { place } = layer,
    [u, v] = place.centre,
    { lots } = sprawl(place, plan, [u, v + IN_FRONT_OF_CITY]),
    standing = 1 - plan.broken,
    { seed } = plan;

  lots.forEach((lot, index) => {
    const n = 2100 + index * 16;

    // Cleared away, more of them the further it's gone.
    if (fraction(seed, n) < plan.broken * 0.85) {
      return;
    }

    const look = lotLookOf(lot, plan.era, plan.eraShares, plan.style),
      building = buildingOf(lot, look),
      { low, top } = houseHeights(layer, lot, heightsIn(lot, look)),
      tall = top - low,
      half = (lot.width * WALLED) / 2,
      at = turned(lot.at[0], lot.at[1], lot.facing);

    layer.taken.push([lot.at[0], lot.at[1], lot.width * 0.6]);

    // Its four walls' stubs, some fallen altogether, each broken to a height of its own.
    (
      [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const
    ).forEach(([sx, sz], side) => {
      if (fraction(seed, n + 1 + side) < 0.3) {
        return;
      }

      const height =
          tall * standing * (0.3 + 0.6 * fraction(seed, n + 5 + side)),
        long = half * 2 * (0.5 + 0.5 * fraction(seed, n + 9 + side));

      if (height < 0.002) {
        return;
      }

      const [wu, wv] = at(
          sx * (half - RUBBLE_WALL / 2),
          sz * (half - RUBBLE_WALL / 2)
        ),
        [across, along] = sx === 0 ? [long, RUBBLE_WALL] : [RUBBLE_WALL, long],
        ground = layer.ground(wu, wv);

      layer.solid(
        box,
        [wu, low + (ground - low + height) / 2, wv],
        [across, ground - low + height, along],
        building.walls,
        [0, lot.facing, 0]
      );
    });

    // What fell in, heaped inside them: sooty while it's fresh, mossy as it settles.
    const heap = tall * (0.15 + 0.3 * standing),
      [hu, hv] = lot.at,
      hy = layer.ground(hu, hv);

    layer.solid(
      pyramid,
      [hu, hy + heap / 2 - 0.002, hv],
      [half * 1.5, heap, half * 1.5],
      plan.broken < 0.25
        ? RUBBLE_COLOURS.soot
        : plan.broken > 0.6
        ? RUBBLE_COLOURS.moss
        : building.roof,
      [0, lot.facing + fraction(seed, n + 13) * Math.PI, 0]
    );
  });
};

// How deep under the water a pier's piles, or its mole, reach: past the sea's floor beside the land (`seaFloor.shore`).
const PIER_FOOT = -0.06,
  // How thick its deck is; and its bollards' size and colour. Its piles' are `docks.ts`'s.
  PIER_DECK = 0.01,
  BOLLARD = {
    across: 0.009,
    tall: 0.01,
    colour: '#3b3a38',
    apart: 0.07,
  } as const;

/**
 * A city's docks, a Harbour's (`docks.ts`): its pier out from its quay's shore, beside the street down to it, built in
 *  its era: its deck, held up by piles or a stone mole down into the water, with bollards along its edges, and, a
 *  deep-water one, a head across its end; and a lighthouse at its end (`lighthouse`). None where the land doesn't meet
 *  the water near enough (`pierOf`).
 */
const docks = (layer: Layer, plan: CityPlan): void => {
  const [quay] = quayOf(layer.place, plan.sea),
    pier =
      quay === undefined
        ? null
        : pierOf(layer.place, quay, plan.seed, {
            channels: layer.channels,
            sea: plan.sea,
            beside: plan.piersBeside ?? [],
          });

  if (pier === null) {
    return;
  }

  const look = dockLookOf(plan.era),
    { from, to, along, across } = pier,
    length = Math.hypot(to[0] - from[0], to[1] - from[1]),
    facing = Math.atan2(-along[1], along[0]),
    top = DOCKS.deck,
    under = top - PIER_DECK,
    at = (t: number, aside = 0): [number, number] => [
      from[0] + (to[0] - from[0]) * t + across[0] * aside,
      from[1] + (to[1] - from[1]) * t + across[1] * aside,
    ],
    middle = at(0.5);

  layer.solid(
    box,
    [middle[0], top - PIER_DECK / 2, middle[1]],
    [length, PIER_DECK, DOCKS.width],
    look.deck,
    [0, facing, 0]
  );

  // What holds it up: a mole, solid down into the water; or a pile under each side, at each end and evenly between.
  if (look.under === 'mole') {
    layer.solid(
      box,
      [middle[0], (under + PIER_FOOT) / 2, middle[1]],
      [length, under - PIER_FOOT, DOCKS.width * 0.92],
      look.support,
      [0, facing, 0]
    );
  } else {
    const count = Math.max(1, Math.round(length / PIER_PILES.apart)),
      inset = DOCKS.width / 2 - PIER_PILES.thick;

    for (let p = 0; p <= count; p++) {
      [-1, 1].forEach((side) => {
        const [pu, pv] = at(p / count, side * inset);

        layer.solid(
          box,
          [pu, (under + PIER_FOOT) / 2, pv],
          [PIER_PILES.thick, under - PIER_FOOT, PIER_PILES.thick],
          look.support,
          [0, facing, 0]
        );
      });
    }
  }

  // Where its lighthouse stands: as near its end as keeps clear of a ship at the quay, on its deck; or nowhere, where
  //  it's too short.
  const ship = layer.place.toward(quay!),
    foot = (DOCKS.width * LIGHTHOUSE.foot) / 2,
    // How far back from its end, along it, its middle stands, so it's `LIGHTHOUSE.clear` from the ship's spot.
    aside = Math.abs(
      (ship[0] - to[0]) * across[0] + (ship[1] - to[1]) * across[1]
    ),
    out = (ship[0] - to[0]) * along[0] + (ship[1] - to[1]) * along[1],
    back = Math.max(
      foot,
      Math.sqrt(Math.max(0, LIGHTHOUSE.clear ** 2 - aside ** 2)) - out
    ),
    light: [number, number] | null =
      back + foot <= length
        ? [to[0] - along[0] * back, to[1] - along[1] * back]
        : null;

  // Bollards along both its edges, evenly, clear of its ends and its lighthouse.
  const bollards = Math.max(1, Math.floor(length / BOLLARD.apart)),
    edge = DOCKS.width / 2 - BOLLARD.across;

  for (let b = 1; b <= bollards; b++) {
    [-1, 1].forEach((side) => {
      const [bu, bv] = at(b / (bollards + 1), side * edge);

      if (
        light !== null &&
        Math.hypot(bu - light[0], bv - light[1]) < foot + BOLLARD.across
      ) {
        return;
      }

      layer.solid(
        cylinder,
        [bu, top + BOLLARD.tall / 2, bv],
        [BOLLARD.across, BOLLARD.tall, BOLLARD.across],
        BOLLARD.colour
      );
    });
  }

  // A deep-water pier's head, across its end, and a pile under each of its ends.
  if (look.head) {
    const [hu, hv] = [
      to[0] - along[0] * (PIER_HEAD.along / 2),
      to[1] - along[1] * (PIER_HEAD.along / 2),
    ];

    layer.solid(
      box,
      [hu, top - PIER_DECK / 2, hv],
      [PIER_HEAD.along, PIER_DECK, PIER_HEAD.across],
      look.deck,
      [0, facing, 0]
    );
    [-1, 1].forEach((side) => {
      const reach = PIER_HEAD.across / 2 - PIER_PILES.thick;

      layer.solid(
        box,
        [
          hu + across[0] * side * reach,
          (under + PIER_FOOT) / 2,
          hv + across[1] * side * reach,
        ],
        [PIER_PILES.thick, under - PIER_FOOT, PIER_PILES.thick],
        look.support,
        [0, facing, 0]
      );
    });
  }

  // Its lighthouse.
  if (light !== null) {
    lighthouse(layer, light, plan.era);
  }
};

/**
 * A lighthouse's size, in squares: how wide its tower is at its foot, of its pier's width; how tall it stands over the
 *  deck, a beacon's and a tower's with a lantern; how many bands of colour a banded one is painted in, up it; and how
 *  tall its lantern, its gallery and its cap are, and how far its gallery reaches out, of its tower's top; and how
 *  far its middle keeps from where a ship at its quay stands, past a ship's bow as it turns there and a Carrier's
 *  flight deck turned to a corner.
 */
export const LIGHTHOUSE = {
  foot: 0.7,
  beacon: 0.09,
  tower: 0.12,
  bands: 4,
  lantern: 0.016,
  gallery: 0.004,
  cap: 0.014,
  reach: 1.4,
  clear: 0.47,
} as const;

/**
 * Each era's lighthouse: a stone beacon, its fire burning on top, up to the medieval; a tower painted in bands, under
 *  a lantern of glass, a gallery round it and a cap, from the renaissance.
 */
export const LIGHTHOUSE_LOOKS = {
  beacon: { stone: '#bfb3a0', fire: '#f2a33a' },
  banded: {
    bands: ['#f1efe9', '#b8322a'],
    lantern: '#f6d77a',
    gallery: '#3a3a3a',
    cap: '#b8322a',
  },
} as const;

// Which eras' lighthouses are towers painted in bands, rather than beacons of stone.
const BANDED: { readonly [era in NonNullable<CityPlan['era']>]: boolean } = {
  ancient: false,
  classical: false,
  medieval: false,
  renaissance: true,
  industrial: true,
  modern: true,
};

// Round shapes drawn in towards their tops, a unit each way, by how wide their tops are of their feet.
const tapers = new Map<number, BufferGeometry>();

/** A round shape drawn in towards its top, a unit each way, its top `ratio` as wide as its foot. */
const taperOf = (ratio: number): BufferGeometry => {
  let made = tapers.get(ratio);

  if (made === undefined) {
    made = new CylinderGeometry(ratio / 2, 0.5, 1, 16);
    tapers.set(ratio, made);
  }

  return made;
};

/**
 * A lighthouse on a city's pier (`docks.ts`), its middle at `[lu, lv]`, standing on its deck, inside its width: up to the medieval era a round beacon of stone, drawn in as it rises, its fire on top;
 *  from the renaissance a tower painted in bands, white and red, under a lit lantern, a gallery round its foot and a
 *  red cap.
 */
const lighthouse = (
  layer: Layer,
  [lu, lv]: readonly [number, number],
  era?: CityPlan['era'] | null
): void => {
  const foot = DOCKS.width * LIGHTHOUSE.foot,
    deck = DOCKS.deck,
    banded = era ? BANDED[era] : false,
    tall = banded ? LIGHTHOUSE.tower : LIGHTHOUSE.beacon,
    top = deck + tall,
    // How wide it is at `height` over the deck: drawn in to 0.72 of its foot at its top, as its tower's shape is.
    wideAt = (height: number): number => foot * (1 - 0.28 * (height / tall));

  if (!banded) {
    const { stone, fire } = LIGHTHOUSE_LOOKS.beacon,
      flame = foot * 0.45;

    layer.solid(
      taperOf(0.72),
      [lu, deck + tall / 2, lv],
      [foot, tall, foot],
      stone,
      [0, 0, 0],
      'XYZ',
      landmarkDetail(FACADE.masonry, tall / 6, deck, true)
    );
    layer.solid(
      cone,
      [lu, top + flame / 2, lv],
      [wideAt(tall) * 0.6, flame, wideAt(tall) * 0.6],
      fire
    );

    return;
  }

  const { bands, lantern, gallery, cap } = LIGHTHOUSE_LOOKS.banded,
    each = tall / LIGHTHOUSE.bands;

  // Its tower, a band at a time, each drawn in as the whole is, so each meets the next.
  for (let band = 0; band < LIGHTHOUSE.bands; band++) {
    const below = band * each,
      wide = wideAt(below);

    layer.solid(
      taperOf(wideAt(below + each) / wide),
      [lu, deck + below + each / 2, lv],
      [wide, each, wide],
      bands[band % bands.length]!
    );
  }

  // Its gallery, a disc reaching out round the lantern's foot, the lantern lit, and its cap.
  const crown = wideAt(tall),
    out = crown * LIGHTHOUSE.reach;

  layer.solid(
    cylinder16,
    [lu, top + LIGHTHOUSE.gallery / 2, lv],
    [out, LIGHTHOUSE.gallery, out],
    gallery
  );
  layer.solid(
    cylinder16,
    [lu, top + LIGHTHOUSE.gallery + LIGHTHOUSE.lantern / 2, lv],
    [crown * 0.8, LIGHTHOUSE.lantern, crown * 0.8],
    lantern
  );
  layer.solid(
    cone,
    [
      lu,
      top + LIGHTHOUSE.gallery + LIGHTHOUSE.lantern + LIGHTHOUSE.cap / 2,
      lv,
    ],
    [crown, LIGHTHOUSE.cap, crown],
    cap
  );
};

/** How tall a building stands: its storeys, each `storey` tall, and how high its roof rises over its eaves (`rise`). */
type Heights = { storey: number; storeys: number; rise: number };

// How tall the building `look` puts on `lot` stands.
const heightsIn = (lot: Lot, look: EraLook): Heights => {
  const { storeys, storey } = buildingOf(lot, look);

  return { storey, storeys, rise: look.rise };
};

/**
 * How a house on `lot` stands: from the lowest of the ground under it, so it stands on a slope with no gap under any
 *  corner, to its storeys over the highest, and its roof's peak over that (a flat roof's slab).
 */
const houseHeights = (
  layer: Layer,
  lot: Lot,
  { storey, storeys, rise }: Heights
): { low: number; top: number; peak: number } => {
  const grounds = [[lot.at[0], lot.at[1]] as const, ...footprintOf(lot)].map(
      ([gu, gv]) => layer.ground(gu, gv)
    ),
    top = Math.max(...grounds) + storey * storeys;

  return {
    low: Math.min(...grounds) - 0.005,
    top,
    peak: top + lot.width * rise,
  };
};

// A chimney's breadth, of its house's width, how far over its roof's peak it stands, of the same, and its pot's
//  colour; how far towards its ends a house's chimneys stand from its middle, along its ridge, and how far off it a
//  hipped roof's single one stands; and the share of its era's houses with chimneys (as many as `EraLook#chimneys`),
//  the rest with none.
const STACK = 0.14,
  STACK_OVER = 0.3,
  STACK_POT = '#3a3330',
  // A pot's height, of its chimney's breadth, standing on the chimney's top.
  STACK_POT_HIGH = 0.5,
  STACK_ALONG = 0.3,
  STACK_OFF = 0.16,
  STACKED = 0.75,
  // A modern block's plant's height, of its width.
  PLANT_HIGH = 0.22;

/**
 * How many chimneys a house on `lot` has in its era (`look`), as `rooftop` stands them: its era's, or none on some
 *  houses, by the lot's own share (apart from those its colours are picked by, `buildingOf`).
 */
export const chimneysOn = (lot: Lot, look: EraLook): number =>
  (lot.roof * 13.7) % 1 < STACKED ? look.chimneys : 0;

/**
 * How high what stands on a house's roof reaches over its walls' `top`, under a roof rising `rise` (`rooftop`): a
 *  modern block's plant, its chimneys' pots, or its roof's peak where it has neither.
 */
const crownOver = (lot: Lot, look: EraLook, rise: number): number =>
  look.roofing === 'conical'
    ? rise
    : look.plant
    ? rise + lot.width * PLANT_HIGH
    : chimneysOn(lot, look) > 0
    ? rise + lot.width * (STACK_OVER + STACK * STACK_POT_HIGH)
    : rise;

/**
 * What stands on a house's roof, turned its way, over its walls' `top` and a roof rising `rise` (#1573): its era's
 *  chimneys, of brick or stone, each with a dark pot, near its ends along its ridge (off it, under a hipped roof, which
 *  has none), standing from inside its roof to over its peak; or a modern block's plant, a box on its slab.
 */
const rooftop = (
  layer: Layer,
  lot: Lot,
  look: EraLook,
  top: number,
  rise: number
): void => {
  const {
      at: [bu, bv],
      width,
      facing,
    } = lot,
    // A point across (`x`) and along (`z`) the house, as it's turned, on the ground.
    placed = turned(bu, bv, facing),
    // The lot's own share, apart from those its colours are picked by (`buildingOf`).
    own = (lot.roof * 13.7) % 1;

  if (look.plant) {
    const [pu, pv] = placed(width * 0.12, -width * 0.1),
      high = lot.width * PLANT_HIGH;

    layer.solid(
      box,
      [pu, top + rise + high / 2, pv],
      [width * 0.34, high, width * 0.26],
      look.chimney,
      [0, facing, 0]
    );

    return;
  }

  const count = chimneysOn(lot, look);

  for (let at = 0; at < count; at++) {
    const end = count === 2 ? (at === 0 ? -1 : 1) : own < STACKED / 2 ? -1 : 1,
      across = look.roofing === 'hipped' ? STACK_OFF * end : 0,
      [cu, cv] = placed(width * across, width * STACK_ALONG * end),
      high = rise + width * STACK_OVER,
      breadth = width * STACK;

    layer.solid(
      box,
      [cu, top + high / 2, cv],
      [breadth, high, breadth],
      look.chimney,
      [0, facing, 0]
    );
    layer.solid(
      box,
      [cu, top + high + (breadth * STACK_POT_HIGH) / 2, cv],
      [breadth * 0.45, breadth * STACK_POT_HIGH, breadth * 0.45],
      STACK_POT,
      [0, facing, 0]
    );
  }
};

// How far apart a house's roof's courses are, of its width, and how far along its roof each house's weathering starts,
//  at most, by its lot's own share (`Lot#roof`), so no two roofs are weathered alike.
const ROOF_COURSE = 0.14,
  ROOF_FROM = 40;

/**
 * A house on its lot, facing its way, its roof's eaves out to the lot's edges, standing on the land where it is: in a
 *  city's era (`look`, `eras.ts`), as the map has always drawn them with none, unless it's given walls, a roof and a
 *  storey's height of its own (a farmhouse's).
 */
const house = (
  layer: Layer,
  lot: Lot,
  {
    look = UNDATED,
    walls,
    roof,
    storey,
  }: { look?: EraLook; walls?: string; roof?: string; storey?: number } = {}
): void => {
  const {
      at: [bu, bv],
      width,
      facing,
    } = lot,
    building = buildingOf(lot, look),
    heights = { ...heightsIn(lot, look), storey: storey ?? building.storey },
    { low, top } = houseHeights(layer, lot, heights),
    rise = width * look.rise,
    wallsCss = walls ?? building.walls,
    roofCss = roof ?? building.roof,
    // Its walls' detail measured up from the ground at its highest, as its storeys stand on it (`Facade`). Not a
    //  farmhouse's, which is given its own colours: it stays plain.
    plain = walls !== undefined || roof !== undefined,
    base = top - heights.storey * heights.storeys,
    wallFacade = (round = false): Facade | null =>
      plain
        ? null
        : { style: look.wallStyle, storey: heights.storey, base, round },
    // Its roof's, measured up from its eaves, its courses a share of its width apart, and starting along it at its own
    //  place, so no two are weathered alike.
    roofFacade = (round = false): Facade | null =>
      plain
        ? null
        : {
            style: building.roofStyle,
            storey: width * ROOF_COURSE,
            base: top,
            round,
            roof: true,
            from: lot.roof * ROOF_FROM,
          };

  // Round walls under a cone, as a hut's, or four under the roof its era has.
  if (look.roofing === 'conical') {
    layer.solid(
      cylinder,
      [bu, (low + top) / 2, bv],
      [width * WALLED, top - low, width * WALLED],
      wallsCss,
      [0, facing, 0],
      'XYZ',
      wallFacade(true)
    );
    layer.solid(
      hutRoof,
      [bu, top + rise / 2, bv],
      [width, rise, width],
      roofCss,
      [0, facing, 0],
      'XYZ',
      roofFacade(true)
    );

    return;
  }

  layer.solid(
    box,
    [bu, (low + top) / 2, bv],
    [width * WALLED, top - low, width * WALLED],
    wallsCss,
    [0, facing, 0],
    'XYZ',
    wallFacade()
  );

  if (!plain) {
    rooftop(layer, lot, look, top, rise);
  }

  if (look.roofing === 'flat') {
    // A slab over its walls, out to the lot's edges.
    layer.solid(
      box,
      [bu, top + rise / 2, bv],
      [width, rise, width],
      roofCss,
      [0, facing, 0],
      'XYZ',
      roofFacade()
    );

    return;
  }

  if (look.roofing === 'gabled') {
    // Two slopes to a ridge running back from its front, out to the lot's edges, its gable end to the street. A prism's
    //  triangle's base is 0.866 across and a quarter below its middle, its peak half above.
    layer.solid(
      prism,
      [bu, top + rise / 3, bv],
      [width / (Math.sqrt(3) / 2), width, rise / 0.75],
      roofCss,
      [-Math.PI / 2, facing, 0],
      'YXZ',
      roofFacade()
    );

    return;
  }

  // A four-sided cone, turned an eighth to square with the walls: its base's corners at half its size, so a base
  //  `width` across, out to the lot's edges.
  layer.solid(
    pyramid,
    [bu, top + rise / 2, bv],
    [width * Math.SQRT2, rise, width * Math.SQRT2],
    roofCss,
    [0, facing + Math.PI / 4, 0],
    'XYZ',
    roofFacade()
  );
};

/**
 * A landmark's walls' detail, as its era's houses' are (`house`): measured up from `base`, its storeys its era's; none
 *  of daub, a hut's, which is plain. Round where it's `round`. A palace's, of stone where its era's houses are timber
 *  framed (`grand`), so it isn't taken for a large house.
 */
const landmarkWalls = (
  look: EraLook,
  base: number,
  round = false,
  grand = false
): Facade | null =>
  look.wallStyle === FACADE.daub
    ? null
    : {
        style:
          grand && look.wallStyle === FACADE.timber
            ? FACADE.stone
            : look.wallStyle,
        storey: look.storey,
        base,
        round,
      };

/**
 * A landmark's roof's detail, in its era's first roof colour, as a house's roof in it is: measured from its `eaves`, its
 *  courses a share of `wide` apart, as a house's are of its width. Round where it's `round`.
 */
const landmarkRoof = (
  look: EraLook,
  wide: number,
  eaves: number,
  round = false
): Facade => ({
  style: look.roofStyles[0]!,
  storey: wide * ROOF_COURSE,
  base: eaves,
  round,
  roof: true,
});

/** A landmark's own detail (`FACADE`): `style`, measured up from `base`, each `storey` tall; round where it's `round`. */
const landmarkDetail = (
  style: FacadeStyle,
  storey: number,
  base: number,
  round = false
): Facade => ({ style, storey, base, round });

// How many storeys a palace's hall has, as its era builds them (`EraLook#storeys`), and an ancient one's, under its
//  cone; how many more its tower rises over the hall; and how wide an ancient palace's side huts are, of its depth.
const PALACE_HALL = 2,
  PALACE_HUT = 3,
  PALACE_TOWER = 3,
  PALACE_HUTS = 0.6;

/** How wide a palace's tower is, of the palace's depth. */
export const PALACE_TOWER_WIDE = 0.6;

/**
 * A capital's palace on its site (`sprawl.ts`'s `Site`), in its era (`eras.ts`), its walls and roofs in its era's
 *  first colours: a hall across its front, under a roof whose ridge runs along it (a slab, modern), and a tower over
 *  its middle, three storeys over the hall, and a storey over the tallest building a city as tall as `tier` has
 *  (`tierFor`), under a pyramid where its era's roofs are gabled, or else a dome, a modern one's among the flat roofs
 *  of the blocks round it. In the ancient era, a great round hall under a cone, three huts' storeys tall, with a hut
 *  either side. Standing on the land where it is, from the lowest of it. Returns what stands there, as roofs, for
 *  what's laid round it to keep clear of.
 */
const palace = (
  layer: Layer,
  site: Site,
  look: EraLook,
  tier: number
): Roof[] => {
  const {
      at: [pu, pv],
      facing,
      width,
      depth,
    } = site,
    { low, base } = siteGround(layer, site),
    walls = look.walls[0]!,
    roof = look.roofs[0]!,
    // Along its front, from its middle.
    across = [Math.cos(facing), -Math.sin(facing)] as const;

  if (look.roofing === 'conical') {
    // A round hall, `wide` across, at (`hu`, `hv`), `storeys` tall, under a cone as its era's huts are; and its roof.
    const hut = (
      hu: number,
      hv: number,
      wide: number,
      storeys: number
    ): Roof => {
      const top = base + look.storey * storeys,
        rise = wide * look.rise;

      layer.solid(
        cylinder,
        [hu, (low + top) / 2, hv],
        [wide * WALLED, top - low, wide * WALLED],
        walls,
        [0, 0, 0],
        'XYZ',
        landmarkWalls(look, base, true)
      );
      layer.solid(
        hutRoof,
        [hu, top + rise / 2, hv],
        [wide, rise, wide],
        roof,
        [0, 0, 0],
        'XYZ',
        landmarkRoof(look, wide, top, true)
      );

      return { at: [hu, hv], width: wide, eaves: top, peak: top + rise };
    };

    return [
      hut(pu, pv, depth, PALACE_HUT),
      ...[-1, 1].map((side) => {
        const out = width / 2 - (depth * PALACE_HUTS) / 2;

        return hut(
          pu + across[0] * side * out,
          pv + across[1] * side * out,
          depth * PALACE_HUTS,
          1
        );
      }),
    ];
  }

  const storeys = look.storeys(PALACE_HALL),
    top = base + look.storey * storeys,
    rise = depth * look.rise;

  layer.solid(
    box,
    [pu, (low + top) / 2, pv],
    [width * WALLED, top - low, depth * WALLED],
    walls,
    [0, facing, 0],
    'XYZ',
    landmarkWalls(look, base, false, true)
  );

  if (look.roofing === 'flat') {
    layer.solid(
      box,
      [pu, top + rise / 2, pv],
      [width, rise, depth],
      roof,
      [0, facing, 0],
      'XYZ',
      landmarkRoof(look, depth, top)
    );
  } else {
    // Two slopes to a ridge along its front, out to its edges, as a gabled house's are, turned a quarter.
    layer.solid(
      prism,
      [pu, top + rise / 3, pv],
      [depth / (Math.sqrt(3) / 2), width, rise / 0.75],
      roof,
      [-Math.PI / 2, facing + Math.PI / 2, 0],
      'YXZ',
      landmarkRoof(look, depth, top)
    );
  }

  // Its tower, over its middle: over the hall, and over the city's tallest buildings, near its middle, a storey taller
  //  each six sizes than its others (`Lot#storeys`), and some a storey taller still.
  const wide = depth * PALACE_TOWER_WIDE,
    crown =
      base +
      look.storey *
        Math.max(storeys + PALACE_TOWER, look.storeys(tier + 2) + 1);

  layer.solid(
    box,
    [pu, (low + crown) / 2, pv],
    [wide, crown - low, wide],
    walls,
    [0, facing, 0],
    'XYZ',
    landmarkWalls(look, base, false, true)
  );

  if (look.roofing === 'gabled') {
    layer.solid(
      pyramid,
      [pu, crown + wide * 0.4, pv],
      [wide * Math.SQRT2, wide * 0.8, wide * Math.SQRT2],
      roof,
      [0, facing + Math.PI / 4, 0],
      'XYZ',
      landmarkRoof(look, wide, crown)
    );
  } else {
    // A dome over the tower's top.
    layer.solid(
      cupola,
      [pu, crown, pv],
      [wide, wide, wide],
      roof,
      [0, 0, 0],
      'XYZ',
      landmarkRoof(look, wide, crown, true)
    );
  }

  // What stands there, as roofs: the hall's, as wide as its corners reach from its middle, and the tower's.
  return [
    siteRoof(site, top, top + rise),
    {
      at: site.at,
      width: wide,
      eaves: crown,
      peak: crown + (look.roofing === 'gabled' ? wide * 0.8 : wide / 2),
    },
  ];
};

/** How far a landmark's foot is sunk below the lowest ground under it, so no sliver of light shows under it. */
const SITE_SINK = 0.005;

/**
 * How a landmark on `site` stands on the land: from the lowest of the ground under it (`low`), so it stands on a slope
 *  with no gap under any corner, its storeys rising from the highest (`base`). The ground's taken at its middle, its
 *  corners and its sides' middles: it's wider than a house, so the ground can bow between its corners.
 */
const siteGround = (
  layer: Layer,
  site: Site
): { low: number; base: number } => {
  const corners = siteFootprint(site),
    grounds = [
      site.at,
      ...corners,
      ...corners.map(([cu, cv], index): [number, number] => {
        const [nu, nv] = corners[(index + 1) % corners.length]!;

        return [(cu + nu) / 2, (cv + nv) / 2];
      }),
    ].map(([gu, gv]) => layer.ground(gu, gv));

  return { low: Math.min(...grounds) - SITE_SINK, base: Math.max(...grounds) };
};

/** What stands on `site`, from `eaves` up to `peak`, as a roof: as wide as its corners reach from its middle. */
const siteRoof = (site: Site, eaves: number, peak: number): Roof => ({
  at: site.at,
  width: Math.hypot(site.width, site.depth) * Math.SQRT1_2,
  eaves,
  peak,
});

/** A point `ahead` of a site's middle, the way it faces, and `across` it, to its right as it's faced. */
const onSite = (
  { at: [u, v], facing }: Site,
  across: number,
  ahead: number
): [number, number] => [
  u + Math.cos(facing) * across + Math.sin(facing) * ahead,
  v - Math.sin(facing) * across + Math.cos(facing) * ahead,
];

// A temple's stone, its cella's, and how many steps its platform has, each a quarter of a storey tall and drawn in
//  as far as `TEMPLE_STEP` all round; how many columns stand along its front and its back, and how wide each is, of
//  the temple's width; and how many storeys an ancient temple's terraces have, each drawn in by a share of its size.
export const TEMPLE_STONE = '#ece7dc',
  CELLA = '#d8cfbd',
  TEMPLE_STEPS = 3,
  TEMPLE_STEP = 0.004,
  TEMPLE_COLUMNS = 6,
  TEMPLE_COLUMN = 0.07,
  ZIGGURAT = 3,
  ZIGGURAT_IN = 0.22,
  // How many grooves run up a temple's column, round it; and how tall an ancient temple's mud bricks' storey is, of
  //  its era's, so they're laid in courses finer than a stone temple's blocks.
  FLUTES = 16,
  MUD_BRICK = 0.4;

/**
 * A temple on its site (`sprawl.ts`'s `Site`), facing the city's middle: on a stepped platform of pale stone, a row
 *  of columns along its front and its back round its walls, each a storey taller than its era's smallest building,
 *  under a low roof in its era's first roof colour whose gable faces the middle, a pediment over its columns. In the
 *  ancient era, a terraced platform of mud brick, three huts' storeys tall, each terrace drawn in, with a shrine on
 *  top under a cone. Standing on the land where it is, from the lowest of it. Returns what stands there, as roofs, for
 *  what's laid round it to keep clear of.
 */
const temple = (layer: Layer, site: Site, look: EraLook): Roof[] => {
  const {
      at: [tu, tv],
      facing,
      width,
      depth,
    } = site,
    { low, base } = siteGround(layer, site),
    roof = look.roofs[0]!;

  if (look.roofing === 'conical') {
    let floor = low,
      top = base;

    for (let terrace = 0; terrace < ZIGGURAT; terrace++) {
      const drawnIn = 1 - terrace * ZIGGURAT_IN;

      top = base + look.storey * (terrace + 1);
      layer.solid(
        box,
        [tu, (floor + top) / 2, tv],
        [width * drawnIn, top - floor, depth * drawnIn],
        look.walls[terrace % look.walls.length]!,
        [0, facing, 0],
        'XYZ',
        landmarkDetail(FACADE.masonry, look.storey * MUD_BRICK, base)
      );
      floor = top;
    }

    // Its shrine, on its top terrace, round under a cone, as its era's huts are.
    const shrine = depth * (1 - ZIGGURAT * ZIGGURAT_IN),
      eaves = top + look.storey * 0.7,
      rise = shrine * look.rise;

    layer.solid(
      cylinder,
      [tu, (top + eaves) / 2, tv],
      [shrine * WALLED, eaves - top, shrine * WALLED],
      look.walls[0]!,
      [0, 0, 0],
      'XYZ',
      landmarkWalls(look, top, true)
    );
    layer.solid(
      hutRoof,
      [tu, eaves + rise / 2, tv],
      [shrine, rise, shrine],
      roof,
      [0, 0, 0],
      'XYZ',
      landmarkRoof(look, shrine, eaves, true)
    );

    return [siteRoof(site, eaves, eaves + rise)];
  }

  // Its platform, a step at a time, each drawn in all round.
  const step = look.storey / 4;

  for (let index = 0; index < TEMPLE_STEPS; index++) {
    const inset = index * TEMPLE_STEP * 2;

    layer.solid(
      box,
      [tu, (low + base + step * (index + 1)) / 2, tv],
      [width - inset, base + step * (index + 1) - low, depth - inset],
      TEMPLE_STONE,
      [0, facing, 0],
      'XYZ',
      landmarkDetail(FACADE.masonry, look.storey, base)
    );
  }

  const floor = base + step * TEMPLE_STEPS,
    // Its columns' width and depth, inside the platform's top step, and how tall they stand.
    wide = width - TEMPLE_STEPS * TEMPLE_STEP * 2,
    deep = depth - TEMPLE_STEPS * TEMPLE_STEP * 2,
    column = width * TEMPLE_COLUMN,
    eaves = floor + look.storey * (look.storeys(1) + 1),
    lintel = look.storey / 4,
    rise = wide * 0.22;

  // Its walls, inside its columns, and its columns along its front and its back.
  layer.solid(
    box,
    [tu, (floor + eaves) / 2, tv],
    [wide - column * 3, eaves - floor, deep - column * 3],
    CELLA,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.masonry, look.storey, base)
  );
  [-1, 1].forEach((end) => {
    for (let index = 0; index < TEMPLE_COLUMNS; index++) {
      const [cu, cv] = onSite(
        site,
        ((index + 0.5) / TEMPLE_COLUMNS - 0.5) * (wide - column),
        (end * (deep - column)) / 2
      );

      layer.solid(
        post,
        [cu, (floor + eaves) / 2, cv],
        [column, eaves - floor, column],
        TEMPLE_STONE,
        [0, 0, 0],
        'XYZ',
        landmarkDetail(FACADE.fluted, (Math.PI * column) / FLUTES, floor, true)
      );
    }
  });
  // The lintel over them, and two slopes to a ridge running back from its front, its gable over its front's columns.
  layer.solid(
    box,
    [tu, eaves + lintel / 2, tv],
    [wide, lintel, deep],
    TEMPLE_STONE,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.masonry, look.storey, base)
  );
  layer.solid(
    prism,
    [tu, eaves + lintel + rise / 3, tv],
    [wide / (Math.sqrt(3) / 2), deep, rise / 0.75],
    roof,
    [-Math.PI / 2, facing, 0],
    'YXZ',
    landmarkRoof(look, wide, eaves + lintel)
  );

  return [siteRoof(site, eaves + lintel, eaves + lintel + rise)];
};

// A marketplace's stalls, in rows across its front and back to front; their counters' wood, how tall the counters
//  stand, of a storey, and how wide, of a stall; how high their awnings' eaves are, of a storey, how high an awning
//  rises over them, of its width, and the colours they come in, each stall's seeded.
export const STALLS = [3, 2] as const,
  COUNTER = '#8a6a48',
  COUNTER_TALL = 0.35,
  COUNTER_WIDE = 0.6,
  AWNING_EAVES = 0.9,
  AWNING_RISE = 0.4,
  AWNINGS = [
    '#c8402e',
    '#e0b23a',
    '#3d6fb0',
    '#4f8f4a',
    '#e8e2d4',
    '#d0702c',
  ] as const;

// Mixed into the city's seed for its stalls' awnings, apart from what else it seeds. How many planks a counter's front
//  is, up it, and how many pairs of stripes an awning has, across it.
const AWNED = 0x5e1a7b3d,
  PLANKS = 3,
  STRIPES = 4;

/**
 * A marketplace on its site, paved over, with stalls in rows on it, each a counter under an awning, the awnings in
 *  bright colours, each stall's seeded from the city's `seed`; a storey tall in any era, as its era's storeys are
 *  tall. Each stall stands on its paving, from the highest of the land across the site, or of a bridge's deck under it
 *  where a river runs across, so its counter shows over the paving everywhere. Returns what stands there, as a roof,
 *  for what's laid round it to keep clear of.
 */
const marketplace = (
  layer: Layer,
  site: Site,
  look: EraLook,
  seed: number
): Roof[] => {
  const { facing, width, depth } = site,
    { base } = siteGround(layer, site),
    [across, back] = STALLS,
    stall = Math.min(width / across, depth / back),
    counterWide = stall * COUNTER_WIDE,
    counterDeep = counterWide * 0.6,
    rise = stall * AWNING_RISE,
    // The paving's surface at a point: on the land, or on a river's deck where that's higher.
    paved = (pu: number, pv: number) =>
      Math.max(layer.ground(pu, pv), layer.deckAt(pu, pv)) + LIFT.road;
  let highest = -Infinity;

  // Its paving, back to front across it, as its plaza's is.
  layer.strip(
    onSite(site, 0, -depth / 2),
    onSite(site, 0, depth / 2),
    width,
    PAVING,
    LIFT.road,
    true
  );

  for (let row = 0; row < back; row++) {
    for (let column = 0; column < across; column++) {
      const stallAcross = ((column + 0.5) / across - 0.5) * width,
        stallAhead = ((row + 0.5) / back - 0.5) * depth,
        [su, sv] = onSite(site, stallAcross, stallAhead),
        // The paving under its counter, at its middle and its corners: it stands from the lowest, a little into it, and
        //  its storey's counted from the highest, or the land's highest across the site.
        under = [
          [0, 0],
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([sideways, forward]) =>
          paved(
            ...onSite(
              site,
              stallAcross + (sideways! * counterWide) / 2,
              stallAhead + (forward! * counterDeep) / 2
            )
          )
        ),
        foot = Math.min(...under) - 0.003,
        floor = Math.max(base + LIFT.road, ...under),
        counter = floor + look.storey * COUNTER_TALL,
        eaves = floor + look.storey * AWNING_EAVES;

      highest = Math.max(highest, eaves);
      layer.solid(
        box,
        [su, (foot + counter) / 2, sv],
        [counterWide, counter - foot, counterDeep],
        COUNTER,
        [0, facing, 0],
        'XYZ',
        landmarkDetail(FACADE.planks, (counter - floor) / PLANKS, floor)
      );
      // A pole up the middle of it, and its awning on top, a four-sided cone turned an eighth to square with the
      //  counter, out to the stall's edges.
      layer.solid(
        stem,
        [su, (counter + eaves) / 2, sv],
        [stall * 0.06, eaves - counter, stall * 0.06],
        COUNTER,
        [0, 0, 0],
        'XYZ',
        landmarkDetail(FACADE.planks, eaves - counter, counter, true)
      );
      layer.solid(
        pyramid,
        [su, eaves + rise / 2, sv],
        [stall * 0.9 * Math.SQRT2, rise, stall * 0.9 * Math.SQRT2],
        AWNINGS[
          Math.floor(
            share(seed ^ AWNED, row * across + column) * AWNINGS.length
          )
        ]!,
        [0, facing + Math.PI / 4, 0],
        'XYZ',
        {
          ...landmarkDetail(FACADE.stripes, stall / STRIPES, eaves),
          roof: true,
        }
      );
    }
  }

  return [siteRoof(site, highest, highest + rise)];
};

// A factory's brick, its roof's slate and its chimneys' tops; how many storeys its shed has, as low as it's long; how
//  many ridges its roof has, back to front, each rising over its eaves by a share of its width; and its chimneys: how
//  many, how wide, how far out either side of its middle they stand, of its width, and how far back, of its depth, so
//  they're at its back corners, on its roof; and how many storeys they rise over its roof, and over the city's
//  tallest buildings, at the least.
export const FACTORY_BRICK = '#7a3f2e',
  FACTORY_ROOF = '#4f545b',
  CHIMNEY_TOP = '#3a3532',
  FACTORY_STOREYS = 2,
  FACTORY_RIDGES = 4,
  FACTORY_RIDGE_RISE = 0.6,
  CHIMNEYS = 2,
  CHIMNEY = 0.014,
  CHIMNEY_OUT = 0.33,
  CHIMNEY_BACK = 0.3,
  CHIMNEY_OVER_ROOF = 4,
  CHIMNEY_OVER_CITY = 2,
  // How tall a storey of its chimneys' brick courses is, of a chimney's width: four courses to it.
  CHIMNEY_BRICK = 0.8;

/**
 * A factory on its site, facing the city's middle: a long, low brick shed, two of its era's storeys tall, under a row
 *  of ridges running along its front, and tall brick chimneys at its back corners, rising four storeys over its roof
 *  and two over the city's tallest buildings, near its middle, a storey taller each six sizes than its others (`tier`,
 *  `tierFor`). Standing on the land where it is, from the lowest of it. Returns what stands there, as roofs, for what's
 *  laid round it to keep clear of: its shed, and each chimney.
 */
const factory = (
  layer: Layer,
  site: Site,
  look: EraLook,
  tier: number
): Roof[] => {
  const {
      at: [fu, fv],
      facing,
      width,
      depth,
    } = site,
    { low, base } = siteGround(layer, site),
    storeys = FACTORY_STOREYS,
    eaves = base + look.storey * storeys,
    ridge = depth / FACTORY_RIDGES,
    rise = ridge * FACTORY_RIDGE_RISE,
    crown =
      base +
      look.storey *
        Math.max(
          storeys + CHIMNEY_OVER_ROOF,
          look.storeys(tier + 2) + CHIMNEY_OVER_CITY
        );

  layer.solid(
    box,
    [fu, (low + eaves) / 2, fv],
    [width * WALLED, eaves - low, depth * WALLED],
    FACTORY_BRICK,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.brick, look.storey, base)
  );

  // Its ridges, each two slopes along its front, turned a quarter as a palace's hall's is.
  for (let index = 0; index < FACTORY_RIDGES; index++) {
    const [ru, rv] = onSite(
      site,
      0,
      ((index + 0.5) / FACTORY_RIDGES - 0.5) * depth
    );

    layer.solid(
      prism,
      [ru, eaves + rise / 3, rv],
      [ridge / (Math.sqrt(3) / 2), width, rise / 0.75],
      FACTORY_ROOF,
      [-Math.PI / 2, facing + Math.PI / 2, 0],
      'YXZ',
      { ...landmarkRoof(look, ridge, eaves), style: FACADE.slate }
    );
  }

  // Its chimneys, at its back corners, away from the middle, either side, each up to a darker band at its top.
  const chimneys = Array.from({ length: CHIMNEYS }, (_, index) =>
      onSite(
        site,
        (index % 2 === 0 ? -1 : 1) * width * CHIMNEY_OUT,
        -depth * CHIMNEY_BACK
      )
    ),
    band = crown - CHIMNEY;

  chimneys.forEach(([cu, cv]) => {
    layer.solid(
      cylinder,
      [cu, (eaves + band) / 2, cv],
      [CHIMNEY, band - eaves, CHIMNEY],
      FACTORY_BRICK,
      [0, 0, 0],
      'XYZ',
      landmarkDetail(FACADE.masonry, CHIMNEY * CHIMNEY_BRICK, eaves, true)
    );
    layer.solid(
      cylinder,
      [cu, crown - CHIMNEY / 2, cv],
      [CHIMNEY * 1.3, CHIMNEY, CHIMNEY * 1.3],
      CHIMNEY_TOP
    );
  });

  // Smoke rising from each, drifting with the wind (`plume.ts`): from just over its top, so none of it comes down into
  //  the chimney, whatever its phase. Laid with the city's other landmarks, where all of it keeps clear of them.
  const lean: [number, number] = [
      Math.cos(WIND.towards),
      Math.sin(WIND.towards),
    ],
    [first] = plumeEnvelope(FACTORY_SMOKE, lean, FACTORY_SMOKE_BALLS);

  return [
    siteRoof(site, eaves, eaves + rise),
    ...chimneys.map(
      ([cu, cv]): Roof => ({
        at: [cu, cv],
        width: CHIMNEY * 1.3,
        eaves: crown,
        peak: crown,
        smoke: {
          foot: [cu, crown + first!.reach - first!.at[1] + 0.002, cv],
          scale: FACTORY_SMOKE,
          lean,
        },
      })
    ),
  ];
};

/**
 * How high a factory's chimneys' smoke rises over them (`plume.ts`), and how many balls up it it's kept clear of the
 *  city's other landmarks by (`plumeEnvelope`).
 */
export const FACTORY_SMOKE = 0.3,
  FACTORY_SMOKE_BALLS = 16;

// A library's hall: how many of its era's storeys tall it is, how deep its porch is, of its depth, and how many columns
//  stand along it; its dome's copper, and how wide its dome is, of the hall's depth.
export const LIBRARY_STOREYS = 2,
  LIBRARY_PORCH = 0.24,
  LIBRARY_COLUMNS = 4,
  LIBRARY_DOME = '#6f9a88',
  LIBRARY_DOME_WIDE = 0.8;

/**
 * A library on its site, facing the city's middle: a hall two storeys tall, low among its era's houses, in its
 *  era's walls (of stone where they're timber framed, and of mud brick where they're daub), with a porch across its
 *  front, a row of pale stone columns on a stone floor under a pediment in its era's first roof colour; a ledge of
 *  stone round its flat roof, and a copper dome over its middle. Standing on the land where it is, from the lowest of
 *  it. Returns what stands there, as roofs, for what's laid round it to keep clear of.
 */
const library = (layer: Layer, site: Site, look: EraLook): Roof[] => {
  const { facing, width, depth } = site,
    { low, base } = siteGround(layer, site),
    porch = depth * LIBRARY_PORCH,
    hall = depth - porch,
    // The hall's middle, behind its porch, and the porch's.
    [hu, hv] = onSite(site, 0, -porch / 2),
    [pu, pv] = onSite(site, 0, hall / 2),
    eaves = base + look.storey * LIBRARY_STOREYS,
    step = look.storey / 4,
    lintel = look.storey / 4,
    top = eaves + lintel,
    column = width * TEMPLE_COLUMN,
    rise = width * 0.15,
    wide = hall * LIBRARY_DOME_WIDE;

  layer.solid(
    box,
    [hu, (low + eaves) / 2, hv],
    [width * WALLED, eaves - low, hall * WALLED],
    look.walls[0]!,
    [0, facing, 0],
    'XYZ',
    landmarkWalls(look, base, false, true) ??
      landmarkDetail(FACADE.masonry, look.storey * MUD_BRICK, base)
  );
  // Its porch's floor, a step up, back to the hall's walls, and its columns along its front.
  const gap = (hall * (1 - WALLED)) / 2,
    [fu, fv] = onSite(site, 0, hall / 2 - gap / 2);

  layer.solid(
    box,
    [fu, (low + base + step) / 2, fv],
    [width, base + step - low, porch + gap],
    TEMPLE_STONE,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.masonry, look.storey, base)
  );

  for (let index = 0; index < LIBRARY_COLUMNS; index++) {
    const [cu, cv] = onSite(
      site,
      ((index + 0.5) / LIBRARY_COLUMNS - 0.5) * (width - column),
      depth / 2 - column
    );

    layer.solid(
      post,
      [cu, (base + step + eaves) / 2, cv],
      [column, eaves - base - step, column],
      TEMPLE_STONE,
      [0, 0, 0],
      'XYZ',
      landmarkDetail(
        FACADE.fluted,
        (Math.PI * column) / FLUTES,
        base + step,
        true
      )
    );
  }

  // A ledge round its roof, over the hall and its porch, the porch's pediment over it, its gable to the front, and the
  //  dome over the hall's middle.
  layer.solid(
    box,
    [site.at[0], eaves + lintel / 2, site.at[1]],
    [width, lintel, depth],
    TEMPLE_STONE,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.masonry, look.storey, base)
  );
  layer.solid(
    prism,
    [pu, top + rise / 3, pv],
    [width / (Math.sqrt(3) / 2), porch, rise / 0.75],
    look.roofs[0]!,
    [-Math.PI / 2, facing, 0],
    'YXZ',
    landmarkRoof(look, width, top)
  );
  layer.solid(
    cupola,
    [hu, top, hv],
    [wide, wide, wide],
    LIBRARY_DOME,
    [0, 0, 0],
    'XYZ',
    { ...landmarkRoof(look, wide, top, true), style: FACADE.slate }
  );

  return [
    siteRoof(site, top, top + rise),
    { at: [hu, hv], width: wide, eaves: top, peak: top + wide / 2 },
  ];
};

// A colosseum's stone and its arena's sand; how tall its wall is, of its width, as low and wide as the Roman one, in
//  any era, and how many rows of arches it has; and how high its arena's floor is, of its wall. How wide its arena
//  is is `ARENA`, by the shapes, as its seats are made to it.
export const COLOSSEUM_STONE = '#d6c6a2',
  ARENA_SAND = '#d8bd86',
  COLOSSEUM_TALL = 0.28,
  COLOSSEUM_ROWS = 3,
  ARENA_FLOOR = 0.15;

/**
 * A colosseum on its site: a low oval wall of pale stone, three rows of arches round it, and inside it, seats in tiers
 *  down to an oval arena of sand, which show from above. Standing on the land where it is, from the lowest of it.
 *  Returns what stands there, as a roof, for what's laid round it to keep clear of.
 */
const colosseum = (layer: Layer, site: Site, look: EraLook): Roof[] => {
  const {
      at: [cu, cv],
      facing,
      width,
      depth,
    } = site,
    { low, base } = siteGround(layer, site),
    tall = width * COLOSSEUM_TALL,
    top = base + tall,
    floor = base + tall * ARENA_FLOOR,
    row = tall / COLOSSEUM_ROWS;

  layer.solid(
    arenaWall,
    [cu, (low + top) / 2, cv],
    [width, top - low, depth],
    COLOSSEUM_STONE,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.arcade, row, base, true)
  );
  // Its seats, in tiers, four to a row of arches, as a wall's courses are, and its arena, a hair over the seats' foot.
  layer.solid(
    bowl,
    [cu, (floor + top) / 2, cv],
    [width, top - floor, depth],
    COLOSSEUM_STONE,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.masonry, row, floor, true)
  );
  layer.solid(
    cylinder16,
    [cu, (low + floor) / 2 + 0.0005, cv],
    [width * ARENA, floor - low, depth * ARENA],
    ARENA_SAND,
    [0, facing, 0]
  );

  return [siteRoof(site, top, top)];
};

// A cathedral's stone and its roofs' lead; how wide its nave is, of its width, and how many storeys it rises; its
//  tower's width, of its width, and how many storeys it rises over the nave, and over the city's tallest buildings, at
//  the least; and how tall its spire is, of the tower's width.
export const CATHEDRAL_STONE = '#cfc7b6',
  CATHEDRAL_ROOF = '#5a6068',
  NAVE = 0.6,
  NAVE_STOREYS = 3,
  CATHEDRAL_TOWER = 0.5,
  TOWER_OVER_NAVE = 3,
  TOWER_OVER_CITY = 2,
  SPIRE = 2.4;

/**
 * A cathedral on its site, facing the city's middle, of pale stone in any era, its windows in rows: a long nave
 *  back from its front, three of its era's storeys tall under a steep roof of lead, crossed by a transept as tall, and
 *  a square tower at its front, its spire over the city's tallest buildings, near its middle (`tier`, `tierFor`).
 *  Standing on the land where it is, from the lowest of it. Returns what stands there, as roofs, for what's laid round
 *  it to keep clear of.
 */
const cathedral = (
  layer: Layer,
  site: Site,
  look: EraLook,
  tier: number
): Roof[] => {
  const { facing, width, depth } = site,
    { low, base } = siteGround(layer, site),
    nave = width * NAVE,
    tower = width * CATHEDRAL_TOWER,
    long = depth - tower,
    [nu, nv] = onSite(site, 0, -tower / 2),
    [cu, cv] = onSite(site, 0, -tower / 2 - long * 0.15),
    [tu, tv] = onSite(site, 0, depth / 2 - tower / 2),
    eaves = base + look.storey * NAVE_STOREYS,
    rise = nave * 0.8,
    crown =
      base +
      look.storey *
        Math.max(
          NAVE_STOREYS + TOWER_OVER_NAVE,
          look.storeys(tier + 2) + TOWER_OVER_CITY
        ),
    spire = tower * SPIRE,
    walls = landmarkDetail(FACADE.stone, look.storey, base),
    lead = (wide: number, from: number): Facade => ({
      ...landmarkRoof(look, wide, from),
      style: FACADE.slate,
    });

  // Its nave, back from its tower, under two slopes to a ridge running back from its front.
  layer.solid(
    box,
    [nu, (low + eaves) / 2, nv],
    [nave, eaves - low, long],
    CATHEDRAL_STONE,
    [0, facing, 0],
    'XYZ',
    walls
  );
  layer.solid(
    prism,
    [nu, eaves + rise / 3, nv],
    [nave / (Math.sqrt(3) / 2), long, rise / 0.75],
    CATHEDRAL_ROOF,
    [-Math.PI / 2, facing, 0],
    'YXZ',
    lead(nave, eaves)
  );
  // Its transept, across it, as wide as the site, as deep as the nave's wide, its ridge across, turned a quarter.
  layer.solid(
    box,
    [cu, (low + eaves) / 2, cv],
    [width, eaves - low, nave],
    CATHEDRAL_STONE,
    [0, facing, 0],
    'XYZ',
    walls
  );
  layer.solid(
    prism,
    [cu, eaves + rise / 3, cv],
    [nave / (Math.sqrt(3) / 2), width, rise / 0.75],
    CATHEDRAL_ROOF,
    [-Math.PI / 2, facing + Math.PI / 2, 0],
    'YXZ',
    lead(nave, eaves)
  );
  // Its tower, at its front, and its spire, a four-sided cone turned an eighth to square with it.
  layer.solid(
    box,
    [tu, (low + crown) / 2, tv],
    [tower, crown - low, tower],
    CATHEDRAL_STONE,
    [0, facing, 0],
    'XYZ',
    walls
  );
  layer.solid(
    pyramid,
    [tu, crown + spire / 2, tv],
    [tower * Math.SQRT2, spire, tower * Math.SQRT2],
    CATHEDRAL_ROOF,
    [0, facing + Math.PI / 4, 0],
    'XYZ',
    lead(tower, crown)
  );

  return [
    siteRoof(site, eaves, eaves + rise),
    { at: [tu, tv], width: tower, eaves: crown, peak: crown + spire },
  ];
};

// A granary's silos: how many stand side by side, and how tall each is, of its width, squat in any era.
export const SILOS = 2,
  SILO_TALL = 1.2;

/**
 * A granary on its site: silos side by side across it, each round in its era's walls (mud brick where they're daub),
 *  under a cone of its era's first roof colour, as a hut's is. Standing on the land where it is, from the lowest of it.
 *  Returns what stands there, as roofs, for what's laid round it to keep clear of.
 */
const granary = (layer: Layer, site: Site, look: EraLook): Roof[] => {
  const { width, depth } = site,
    { low, base } = siteGround(layer, site),
    wide = Math.min(width / SILOS, depth),
    eaves = base + wide * SILO_TALL,
    rise = wide * 0.6;

  return Array.from({ length: SILOS }, (_, index): Roof => {
    const at = onSite(site, ((index + 0.5) / SILOS - 0.5) * width, 0);

    layer.solid(
      cylinder16,
      [at[0], (low + eaves) / 2, at[1]],
      [wide * WALLED, eaves - low, wide * WALLED],
      look.walls[index % look.walls.length]!,
      [0, 0, 0],
      'XYZ',
      landmarkWalls(look, base, true) ??
        landmarkDetail(FACADE.masonry, look.storey * MUD_BRICK, base, true)
    );
    layer.solid(
      hutRoof,
      [at[0], eaves + rise / 2, at[1]],
      [wide, rise, wide],
      look.roofs[0]!,
      [0, 0, 0],
      'XYZ',
      landmarkRoof(look, wide, eaves, true)
    );

    return { at, width: wide, eaves, peak: eaves + rise };
  });
};

// A university's hall: how many of its era's storeys tall it is; its tower's width, of the hall's depth, and how many
//  storeys it rises over the hall.
export const UNIVERSITY_STOREYS = 2,
  UNIVERSITY_TOWER = 0.55,
  UNIVERSITY_TOWER_OVER = 2;

/**
 * A university on its site, facing the city's middle: a long hall across its front, two of its era's storeys tall, in
 *  its era's walls (of stone where they're timber framed, of mud brick where they're daub), under two slopes to a
 *  ridge along it (a slab, where its era's roofs are flat), and a square tower over its middle, two storeys over the
 *  hall, under a pyramid in its era's first roof colour. Standing on the land where it is, from the lowest of it.
 *  Returns what stands there, as roofs, for what's laid round it to keep clear of.
 */
const university = (layer: Layer, site: Site, look: EraLook): Roof[] => {
  const {
      at: [uu, uv],
      facing,
      width,
      depth,
    } = site,
    { low, base } = siteGround(layer, site),
    walls =
      landmarkWalls(look, base, false, true) ??
      landmarkDetail(FACADE.masonry, look.storey * MUD_BRICK, base),
    eaves = base + look.storey * UNIVERSITY_STOREYS,
    rise = depth * Math.min(look.rise, 0.5),
    tower = depth * UNIVERSITY_TOWER,
    crown = eaves + look.storey * UNIVERSITY_TOWER_OVER,
    spire = tower * 0.8;

  layer.solid(
    box,
    [uu, (low + eaves) / 2, uv],
    [width * WALLED, eaves - low, depth * WALLED],
    look.walls[0]!,
    [0, facing, 0],
    'XYZ',
    walls
  );

  if (look.roofing === 'flat') {
    layer.solid(
      box,
      [uu, eaves + rise / 4, uv],
      [width, rise / 2, depth],
      look.roofs[0]!,
      [0, facing, 0],
      'XYZ',
      landmarkRoof(look, depth, eaves)
    );
  } else {
    // Two slopes to a ridge along its front, out to its edges, as a palace's hall's are.
    layer.solid(
      prism,
      [uu, eaves + rise / 3, uv],
      [depth / (Math.sqrt(3) / 2), width, rise / 0.75],
      look.roofs[0]!,
      [-Math.PI / 2, facing + Math.PI / 2, 0],
      'YXZ',
      landmarkRoof(look, depth, eaves)
    );
  }

  // Its tower, over its middle, and a pyramid on it, turned an eighth to square with it.
  layer.solid(
    box,
    [uu, (low + crown) / 2, uv],
    [tower, crown - low, tower],
    look.walls[0]!,
    [0, facing, 0],
    'XYZ',
    walls
  );
  layer.solid(
    pyramid,
    [uu, crown + spire / 2, uv],
    [tower * Math.SQRT2, spire, tower * Math.SQRT2],
    look.roofs[0]!,
    [0, facing + Math.PI / 4, 0],
    'XYZ',
    landmarkRoof(look, tower, crown)
  );

  return [
    siteRoof(site, eaves, eaves + (look.roofing === 'flat' ? rise / 2 : rise)),
    { at: site.at, width: tower, eaves: crown, peak: crown + spire },
  ];
};

// A roof over a block on `site` `wide` across and `deep` back to front, its middle at `at`, its eaves at `eaves`: two
//  slopes to a ridge along its front, or a slab where its era's roofs are flat, in its era's first roof colour, its
//  rise `rise`. Returns its peak.
const ridgeRoof = (
  layer: Layer,
  at: Point,
  facing: number,
  wide: number,
  deep: number,
  eaves: number,
  rise: number,
  look: EraLook
): number => {
  if (look.roofing === 'flat') {
    layer.solid(
      box,
      [at[0], eaves + rise / 4, at[1]],
      [wide, rise / 2, deep],
      look.roofs[0]!,
      [0, facing, 0],
      'XYZ',
      landmarkRoof(look, deep, eaves)
    );

    return eaves + rise / 2;
  }

  layer.solid(
    prism,
    [at[0], eaves + rise / 3, at[1]],
    [deep / (Math.sqrt(3) / 2), wide, rise / 0.75],
    look.roofs[0]!,
    [-Math.PI / 2, facing + Math.PI / 2, 0],
    'YXZ',
    landmarkRoof(look, deep, eaves)
  );

  return eaves + rise;
};

// A barracks' two wings, along its front and its back, each a share of its depth; how many of its era's storeys they
//  are, low and long; its flagpole's height, in storeys over the wings' eaves; its flag's colour, where its city's
//  owner isn't known, and its size, of the pole's height; and how deep the band of its owner's second colour across
//  its middle is, of the flag's depth.
export const BARRACKS_WING = 0.4,
  BARRACKS_STOREYS = 0.75,
  FLAGPOLE = '#4a4440',
  FLAGPOLE_OVER = 1.6,
  FLAG = '#b8322a',
  FLAG_WIDE = 0.28,
  FLAG_DEEP = 0.18,
  FLAG_BAND = 1 / 3;

/**
 * Barracks on their site, facing the city's middle: two long, low wings, along its front and its back, three quarters
 *  of a storey of its era's tall, in its era's walls (mud brick where they're daub), each under a ridge along it (a
 *  slab where its era's roofs are flat), a drill yard between them, and a flagpole in the yard's middle, its flag
 *  flying over the wings: its owner's first colour with a band of their second across its middle (`colours`), or plain
 *  red where they're not known. Standing on the land where it is, from the lowest of it. Returns what stands there, as
 *  roofs, for what's laid round it to keep clear of.
 */
const barracks = (
  layer: Layer,
  site: Site,
  look: EraLook,
  colours?: readonly [string, string, string?]
): Roof[] => {
  const { facing, width, depth } = site,
    { low, base } = siteGround(layer, site),
    walls =
      landmarkWalls(look, base) ??
      landmarkDetail(FACADE.masonry, look.storey * MUD_BRICK, base),
    deep = depth * BARRACKS_WING,
    eaves = base + look.storey * BARRACKS_STOREYS,
    rise = deep * Math.min(look.rise, 0.5),
    roofs = [-1, 1].map((side): Roof => {
      const at = onSite(site, 0, (side * (depth - deep)) / 2);

      layer.solid(
        box,
        [at[0], (low + eaves) / 2, at[1]],
        [width * WALLED, eaves - low, deep * WALLED],
        look.walls[0]!,
        [0, facing, 0],
        'XYZ',
        walls
      );

      const peak = ridgeRoof(layer, at, facing, width, deep, eaves, rise, look);

      return {
        at,
        width: Math.hypot(width, deep) * Math.SQRT1_2,
        eaves,
        peak,
      };
    }),
    pole = Math.max(width, depth) * 0.04,
    top = eaves + look.storey * FLAGPOLE_OVER,
    flag = (top - base) * FLAG_WIDE,
    [pu, pv] = site.at,
    [fu, fv] = onSite(site, flag / 2, 0);

  // From the yard's lowest ground, so it stands on a slope rather than floating over it.
  layer.solid(
    post,
    [pu, (low + top) / 2, pv],
    [pole, top - low, pole],
    FLAGPOLE,
    [0, 0, 0],
    'XYZ'
  );
  const flagAt: [number, number, number] = [
      fu,
      top - (top - base) * FLAG_DEEP * 0.5 - pole,
      fv,
    ],
    flagDeep = (top - base) * FLAG_DEEP;

  layer.solid(
    box,
    flagAt,
    [flag, flagDeep, pole / 2],
    colours?.[0] ?? FLAG,
    [0, facing, 0],
    'XYZ'
  );

  // Its band, a little thicker than the flag so it shows on both faces, and a little shorter so its ends don't meet
  //  the flag's. None where the owner's colours are one.
  if (colours !== undefined && colours[1] !== colours[0]) {
    layer.solid(
      box,
      flagAt,
      [flag * 0.98, flagDeep * FLAG_BAND, pole * 0.7],
      colours[1],
      [0, facing, 0],
      'XYZ'
    );
  }

  // Its flag, from its pole out: reaching as far as its end, as a roof's reach is (`disorder.ts`).
  return [
    ...roofs,
    {
      at: site.at,
      width: (flag + pole) * Math.SQRT2,
      eaves: top - flag,
      peak: top,
    },
  ];
};

// A courthouse's block: how many of its era's storeys it is; how deep its portico is, of its depth, and how many
//  columns stand along its front; and its cupola's width, of its depth, and how many storeys it rises over the roof.
export const COURTHOUSE_STOREYS = 2,
  PORTICO = 0.3,
  PORTICO_COLUMNS = 4,
  CUPOLA = 0.3,
  CUPOLA_OVER = 1;

/**
 * A courthouse on its site, facing the city's middle: a square block, two of its era's storeys tall, in its era's
 *  grand walls (mud brick where they're daub), under a ridge along its front (a slab where its era's roofs are flat),
 *  with a portico at its front, a row of pale stone columns under a pediment, and a cupola on its roof over its
 *  middle, under a pyramid. Standing on the land where it is, from the lowest of it. Returns what stands there, as
 *  roofs, for what's laid round it to keep clear of.
 */
const courthouse = (layer: Layer, site: Site, look: EraLook): Roof[] => {
  const { facing, width, depth } = site,
    { low, base } = siteGround(layer, site),
    walls =
      landmarkWalls(look, base, false, true) ??
      landmarkDetail(FACADE.masonry, look.storey * MUD_BRICK, base),
    porch = depth * PORTICO,
    deep = depth - porch,
    hall = onSite(site, 0, -porch / 2),
    eaves = base + look.storey * COURTHOUSE_STOREYS,
    rise = width * 0.2,
    column = width * TEMPLE_COLUMN,
    lintel = look.storey / 4;

  layer.solid(
    box,
    [hall[0], (low + eaves) / 2, hall[1]],
    [width * WALLED, eaves - low, deep * WALLED],
    look.walls[0]!,
    [0, facing, 0],
    'XYZ',
    walls
  );

  const peak = ridgeRoof(layer, hall, facing, width, deep, eaves, rise, look);

  // Its portico: a step of stone under it, its columns along its front, a lintel over them and a pediment, its gable
  //  to the front.
  const porchAt = onSite(site, 0, (depth - porch) / 2),
    step = look.storey / 4;

  layer.solid(
    box,
    [porchAt[0], (low + base + step) / 2, porchAt[1]],
    [width, base + step - low, porch],
    TEMPLE_STONE,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.masonry, look.storey, base)
  );

  for (let index = 0; index < PORTICO_COLUMNS; index++) {
    const [cu, cv] = onSite(
      site,
      ((index + 0.5) / PORTICO_COLUMNS - 0.5) * (width - column * 2),
      depth / 2 - column
    );

    layer.solid(
      post,
      [cu, (base + step + eaves) / 2, cv],
      [column, eaves - base - step, column],
      TEMPLE_STONE,
      [0, 0, 0],
      'XYZ',
      landmarkDetail(FACADE.fluted, (Math.PI * column) / FLUTES, base, true)
    );
  }

  layer.solid(
    box,
    [porchAt[0], eaves + lintel / 2, porchAt[1]],
    [width, lintel, porch],
    TEMPLE_STONE,
    [0, facing, 0],
    'XYZ',
    landmarkDetail(FACADE.masonry, look.storey, base)
  );
  layer.solid(
    prism,
    [porchAt[0], eaves + lintel + rise / 3, porchAt[1]],
    [width / (Math.sqrt(3) / 2), porch, rise / 0.75],
    TEMPLE_STONE,
    [-Math.PI / 2, facing, 0],
    'YXZ',
    landmarkDetail(FACADE.masonry, look.storey, base)
  );

  // Its cupola, over its middle, on its roof.
  const cupola = depth * CUPOLA,
    from = peak - rise / 2,
    crown = peak + look.storey * CUPOLA_OVER,
    cap = cupola * 0.9;

  layer.solid(
    box,
    [hall[0], (from + crown) / 2, hall[1]],
    [cupola, crown - from, cupola],
    look.walls[0]!,
    [0, facing, 0],
    'XYZ',
    walls
  );
  layer.solid(
    pyramid,
    [hall[0], crown + cap / 2, hall[1]],
    [cupola * Math.SQRT2, cap, cupola * Math.SQRT2],
    look.roofs[0]!,
    [0, facing + Math.PI / 4, 0],
    'XYZ',
    landmarkRoof(look, cupola, crown)
  );

  return [
    siteRoof(site, eaves, Math.max(peak, eaves + lintel + rise)),
    { at: hall, width: cupola, eaves: crown, peak: crown + cap },
  ];
};

// A bank's block: how many of its era's storeys it is, and its stone; how far its cornice reaches out, of its width,
//  and how deep it is, of a storey; how many bays its pilasters part its front into, one at each corner and one
//  between each two, and how wide each is, of its width.
export const BANK_STOREYS = 3,
  BANK_STONE = '#d9d2c3',
  CORNICE_OUT = 0.08,
  CORNICE_DEEP = 0.3,
  PILASTERS = 5,
  PILASTER = 0.06;

/**
 * A bank on its site, facing the city's middle: a square block of pale stone with windows, three of its era's storeys
 *  tall (of mud brick in its era's walls where they're daub, as an ancient treasury's), under a flat roof behind a
 *  cornice that reaches out all round, and plain pilasters up its front between its windows, standing out from its
 *  wall. Standing on the land where it
 *  is, from the lowest of it. Returns what stands there, as a roof, for what's laid round it to keep clear of.
 */
const bank = (layer: Layer, site: Site, look: EraLook): Roof[] => {
  const {
      at: [bu, bv],
      facing,
      width,
      depth,
    } = site,
    { low, base } = siteGround(layer, site),
    daub = look.wallStyle === FACADE.daub,
    stone = daub ? look.walls[0]! : BANK_STONE,
    // Its walls in stone with windows, or mud brick; its cornice and pilasters plain courses.
    walls = daub
      ? landmarkDetail(FACADE.masonry, look.storey * MUD_BRICK, base)
      : landmarkDetail(FACADE.stone, look.storey, base),
    plain = landmarkDetail(FACADE.masonry, look.storey, base),
    eaves = base + look.storey * BANK_STOREYS,
    cornice = look.storey * CORNICE_DEEP,
    out = width * CORNICE_OUT,
    pilaster = width * PILASTER;

  layer.solid(
    box,
    [bu, (low + eaves) / 2, bv],
    [width * WALLED, eaves - low, depth * WALLED],
    stone,
    [0, facing, 0],
    'XYZ',
    walls
  );
  layer.solid(
    box,
    [bu, eaves + cornice / 2, bv],
    [width + out, cornice, depth + out],
    stone,
    [0, facing, 0],
    'XYZ',
    plain
  );

  for (let index = 0; index <= PILASTERS; index++) {
    const [pu, pv] = onSite(
      site,
      (index / PILASTERS - 0.5) * (width * WALLED - pilaster),
      (depth * WALLED) / 2
    );

    layer.solid(
      box,
      [pu, (base + eaves) / 2, pv],
      [pilaster, eaves - base, pilaster / 2],
      stone,
      [0, facing, 0],
      'XYZ',
      plain
    );
  }

  // Out to its cornice's corners.
  return [
    {
      at: site.at,
      width: Math.hypot(width + out, depth + out) * Math.SQRT1_2,
      eaves,
      peak: eaves + cornice,
    },
  ];
};

// Where on a square a game's plugin's improvements stand, by seeded angle and how far out, as `SPOTS`' do, but further
//  out for one too large to clear a unit at the middle there, as far as its room and the unit's stand need, a little
//  over (`improvementOut`); and how much smaller than its look says each may be drawn, where its square hasn't the
//  room, the most there's room for.
const IMPROVEMENT_SPOT = (index: number): [number, number] => [17 + index, 0.6],
  IMPROVEMENT_FITS = [1, 0.85, 0.7] as const,
  IMPROVEMENT_OVER = 0.01;

/**
 * How far out of a square `radius` across a game's plugin's improvement taking `room` is first tried, as a share of
 *  its radius: `IMPROVEMENT_SPOT`'s, or where it just clears a unit's stand at the middle, if that's further, so a
 *  large one has its full size on a square with room for it.
 */
const improvementOut =
  (radius: number) =>
  (room: number): number =>
    Math.max(
      IMPROVEMENT_SPOT(0)[1],
      (STAND_CLEAR + room) / radius + IMPROVEMENT_OVER
    );

/**
 * A place for a shape of an improvement's own, the most of `rooms` there is, `out` from its tile's middle: all of
 *  the north-east quarter first, smaller if need be, then all but the south-west. An add-on that builds one is likely to
 *  mark its tile too, with a badge that's in the south-west while the map isn't turned (`laidMarks`), and would cover it.
 */
const claimBehind = (
  layer: Layer,
  out: (room: number) => number,
  rooms: readonly number[],
  dry: (u: number, v: number, room: number) => boolean
): [number, number, number] | null => {
  const [cu, cv] = layer.place.centre,
    first = (fraction(layer.place.seed, 17) - 1) * (Math.PI / 2),
    quarters = [
      (u: number, v: number): boolean => u >= cu - 1e-9 && v <= cv + 1e-9,
      (u: number, v: number): boolean => u >= cu - 1e-9 || v <= cv + 1e-9,
    ];

  for (const clear of quarters) {
    for (const room of rooms) {
      const found = layer.claimFrom(
        first,
        out(room),
        [room],
        (u, v, taking) => clear(u, v) && dry(u, v, taking)
      );

      if (found !== null) {
        return found;
      }
    }
  }

  return null;
};

/**
 * How much smaller than its look a game's plugin's improvement drawn at `scale` may be, largest first, where its square
 *  hasn't the room: never smaller than the smallest a look may be (`LANDMARK_LOOK_SMALLEST`), as a temple's steps, a
 *  fixed size each, would leave its walls inside out.
 */
export const improvementFits = (scale: number): number[] =>
  IMPROVEMENT_FITS.filter(
    (fit) => fit === 1 || scale * fit >= LANDMARK_LOOK_SMALLEST - 1e-9
  );

/**
 * A game's plugin's improvements on a square (`PluginImprovements`), each built as the landmark or shape it's like, scaled, in
 *  the era its square's given, or drawn by a set's model of it where one has one, fitted to the same site: on the
 *  most room there is for it out of the water, as a hut's ruins are, or else where there's the most, facing the
 *  square's middle, a little smaller where there's not room for all of it.
 */
const pluginImprovements = (layer: Layer, overlay: SquareOverlay): void => {
  const built = overlay.pluginImprovements;

  if (built === undefined) {
    return;
  }

  const { centre, seed } = layer.place,
    look = lookOf(built.era),
    plan = planFor(seed, 1, [], [], 0, 0, built.era);

  built.looks.forEach(({ name, like, scale }, index) => {
    const footing = { ...FOOTINGS, ...IMPROVEMENT_FOOTINGS }[like],
      width = footing.width * scale,
      depth = footing.depth * scale,
      full = Math.hypot(width, depth) / 2,
      rooms = improvementFits(scale).map((fit) => full * fit),
      out = improvementOut(layer.place.radius),
      dry = (u: number, v: number, room: number): boolean =>
        ROUND.every(
          ([du, dv]) => layer.ground(u + du * room, v + dv * room) >= 0
        ),
      [u, v, room] =
        (like === 'Camp' || like === 'Derrick'
          ? claimBehind(layer, out, rooms, dry)
          : null) ??
        layer.claimMost(IMPROVEMENT_SPOT(index)[0], out, rooms, dry) ??
        layer.claimMost(IMPROVEMENT_SPOT(index)[0], out, rooms),
      fit = room / full,
      site: Site = {
        at: [u, v],
        facing: Math.atan2(centre[0] - u, centre[1] - v),
        width: width * fit,
        depth: depth * fit,
      },
      model = layer.place.improvementModel?.(name) ?? null;

    // A set's model of it, in place of its look, on the same site, as a Wonder's is on its own (`layBoxModel`).
    if (model !== null) {
      layBoxModel(layer, site, model);

      return;
    }

    if (like === 'Camp' || like === 'Derrick') {
      SHAPED[like](layer, site);

      return;
    }

    BUILT[like](layer, site, scaledLook(look, scale * fit), plan);
  });
};

/**
 * A set's model laid by its box on `site` (a Wonder's, or a game's plugin's tile improvement's or city building's): as
 *  big as fits the
 *  site across and deep, and no taller than `WONDER_TALL` of its width, its box's middle on the site's, turned with
 *  it; standing on the land from halfway between the lowest of it and the highest, so on a slope it's sunk no more into
 *  the high side than it stands over the low; or `afloat`, its origin at the water's surface, its waterline. Drawn as
 *  a set's specials are, never thinned. Says how high its box's top is laid.
 */
const layBoxModel = (
  layer: Layer,
  site: Site,
  model: WonderModel,
  afloat = false
): number => {
  const {
      at: [wu, wv],
      facing,
      width,
      depth,
    } = site,
    { low, base } = afloat ? { low: 0, base: 0 } : siteGround(layer, site),
    cos = Math.cos(facing),
    sin = Math.sin(facing),
    [ax, ay, az] = model.min,
    [bx, by, bz] = model.max,
    grown = Math.min(
      width / Math.max(bx - ax, 1e-6),
      depth / Math.max(bz - az, 1e-6),
      (width * WONDER_TALL) / Math.max(by - ay, 1e-6)
    ),
    // Its box's middle, from its origin, turned with it.
    mx = ((ax + bx) / 2) * grown,
    mz = ((az + bz) / 2) * grown,
    // Where its origin is laid, up.
    origin = afloat ? 0 : (low + base) / 2 - ay * grown,
    laid = layer.soup.plants.get(model.id) ?? [];

  laid.push(
    wu - (mx * cos + mz * sin),
    origin,
    wv - (mz * cos - mx * sin),
    grown,
    facing,
    0,
    0
  );
  layer.soup.plants.set(model.id, laid);

  return origin + by * grown;
};

/** A beam of `css`, `thick` across, from `from` to `to`, each `[u, y, v]`. */
const beam = (
  layer: Layer,
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  thick: number,
  css: string
): void => {
  const [du, dy, dv] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]],
    length = Math.hypot(du, dy, dv);

  layer.solid(
    box,
    [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
    [thick, length, thick],
    css,
    [Math.acos(dy / length), Math.atan2(du, dv), 0],
    'YXZ'
  );
};

// A camp's hides, its tent's band and its doorway, and its rails; and how tall its fence and its tent stand, of its
//  yard's width.
const HIDE = '#c99a5e',
  HIDE_BAND = '#8e3a26',
  TENT_DOOR = '#2a1c12',
  FENCE_RAIL = '#8a6238',
  FENCE_TALL = 0.16,
  TENT_TALL = 0.5;

/**
 * A camp on its site: a hide tent at one end of a yard, its poles crossed over its top and its doorway to the yard,
 *  and a fence of two rails round the rest, each post on the ground where it is, open at the front.
 */
const camp = (layer: Layer, site: Site): void => {
  const { width, depth, facing } = site,
    tall = width * FENCE_TALL,
    thick = width * 0.03,
    // The tent's middle, its foot's width and its height.
    wide = Math.min(width * 0.46, depth * 0.8),
    [tu, tv] = onSite(site, width / 2 - wide / 2, 0),
    ground = layer.ground(tu, tv),
    high = width * TENT_TALL,
    foot = ground - SITE_SINK,
    top = ground + high,
    // The lowest of the ground under it: on a slope its hide hangs down to that, so it doesn't stand clear of the land.
    { low } = siteGround(layer, {
      at: [tu, tv],
      facing,
      width: wide,
      depth: wide,
    });

  if (low < foot) {
    layer.solid(
      cylinder,
      [tu, (low + foot) / 2, tv],
      [wide, foot - low, wide],
      HIDE,
      [0, facing, 0]
    );
  }

  layer.solid(
    cone,
    [tu, (foot + top) / 2, tv],
    [wide, top - foot, wide],
    HIDE,
    [0, facing, 0]
  );
  // A band painted round it, a little proud of its side.
  layer.solid(
    cylinder,
    [tu, ground + high * 0.42, tv],
    [wide * 0.62, high * 0.06, wide * 0.62],
    HIDE_BAND,
    [0, facing, 0]
  );
  // Its poles, through its top.
  [0, 1, 2].forEach((pole) => {
    const angle = facing + (pole * Math.PI * 2) / 3,
      out = wide * 0.1;

    beam(
      layer,
      [
        tu - Math.sin(angle) * out,
        top - high * 0.12,
        tv - Math.cos(angle) * out,
      ],
      [
        tu + Math.sin(angle) * out,
        top + high * 0.14,
        tv + Math.cos(angle) * out,
      ],
      thick * 0.7,
      WOOD
    );
  });
  // Its doorway, leaning back as its side does.
  const [du, dv] = onSite(site, width / 2 - wide / 2, wide * 0.4);

  layer.solid(
    prism,
    [du, ground + high * 0.13, dv],
    [wide * 0.36, wide * 0.1, high * 0.4],
    TENT_DOOR,
    [-Math.PI / 2 - Math.atan2(wide / 2, high), facing, 0],
    'YXZ'
  );

  // The fence: from behind the tent round the far end to the front, its posts about a quarter of the yard apart.
  const left = -width / 2 + thick / 2,
    right = width / 2 - wide,
    back = -depth / 2 + thick / 2,
    front = depth / 2 - thick / 2,
    middle = (left + right) / 2,
    posts = (
      [
        [right, back],
        [middle, back],
        [left, back],
        [left, (back + front) / 2],
        [left, front],
        [middle, front],
      ] as const
    ).map(([across, ahead]): [number, number, number] => {
      const [pu, pv] = onSite(site, across, ahead);

      return [pu, layer.ground(pu, pv), pv];
    });

  posts.forEach(([pu, py, pv], index) => {
    layer.solid(
      box,
      [pu, py + (tall - SITE_SINK) / 2, pv],
      [thick, tall + SITE_SINK, thick],
      WOOD,
      [0, facing, 0]
    );

    const next = posts[index + 1];

    if (next !== undefined) {
      [0.45, 0.85].forEach((share) =>
        beam(
          layer,
          [pu, py + tall * share, pv],
          [next[0], next[1] + tall * share, next[2]],
          thick * 0.6,
          FENCE_RAIL
        )
      );
    }
  });
};

// A derrick's steel, its braces', its engine house's walls and roof; how tall it stands, of its site's width; how wide
//  its tower is at its foot, of its site's depth, and at its top, of that; and how many stages it's braced in.
const DERRICK_STEEL = '#8b929b',
  DERRICK_BRACE = '#666d76',
  ENGINE_WALL = '#a4512c',
  ENGINE_ROOF = '#7e8388',
  DERRICK_TALL = 1.9,
  DERRICK_FOOT = 0.8,
  DERRICK_TOP = 0.24,
  DERRICK_STAGES = 4;

/**
 * An oil well's derrick on its site: a lattice tower of steel on a plank floor, braced in stages, narrowing to the
 *  block at its top, with what it drills with hung down its middle; and its engine house beside it.
 */
const derrick = (layer: Layer, site: Site): void => {
  const { width, depth, facing } = site,
    { low, base } = siteGround(layer, site),
    floor = base + depth * 0.06,
    wide = depth * DERRICK_FOOT,
    tall = width * DERRICK_TALL,
    top = floor + tall,
    thick = width * 0.045,
    aside = -width / 2 + depth / 2,
    [du, dv] = onSite(site, aside, 0),
    // The tower's four corners `share` of the way up it.
    corners = (share: number): [number, number, number][] =>
      (
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const
      ).map(([across, ahead]) => {
        const half = (wide / 2) * (1 - share * (1 - DERRICK_TOP)),
          [cu, cv] = onSite(site, aside + across * half, ahead * half);

        return [cu, floor + tall * share, cv];
      });

  layer.solid(
    box,
    [du, (low + floor) / 2, dv],
    [depth, floor - low, depth],
    WOOD,
    [0, facing, 0]
  );

  const feet = corners(0),
    crown = corners(1);

  feet.forEach((corner, index) =>
    beam(layer, corner, crown[index]!, thick, DERRICK_STEEL)
  );

  for (let stage = 0; stage < DERRICK_STAGES; stage++) {
    const below = corners(stage / DERRICK_STAGES),
      above = corners((stage + 1) / DERRICK_STAGES);

    below.forEach((corner, index) => {
      const next = (index + 1) % below.length;

      beam(layer, corner, above[next]!, thick * 0.5, DERRICK_BRACE);
      beam(layer, above[index]!, above[next]!, thick * 0.6, DERRICK_STEEL);
    });
  }

  layer.solid(
    box,
    [du, top + thick / 2, dv],
    [wide * 0.4, thick * 1.4, wide * 0.4],
    IRON,
    [0, facing, 0]
  );
  beam(layer, [du, floor, dv], [du, top, dv], thick * 0.5, IRON);

  // Its engine house, in the room left beside it.
  const houseWide = (width - depth) * 0.9,
    houseDeep = depth * 0.62,
    houseTall = depth * 0.42,
    [hu, hv] = onSite(site, width / 2 - houseWide / 2, 0);

  layer.solid(
    box,
    [hu, (low + base + houseTall) / 2, hv],
    [houseWide, base + houseTall - low, houseDeep],
    ENGINE_WALL,
    [0, facing, 0]
  );
  layer.solid(
    box,
    [hu, base + houseTall + thick * 0.4, hv],
    [houseWide * 1.12, thick * 0.8, houseDeep * 1.12],
    ENGINE_ROOF,
    [0.12, facing, 0],
    'YXZ'
  );
};

/** How each shape only a tile improvement is drawn as (`IMPROVEMENT_SHAPES`) is built on its site, whatever its era. */
const SHAPED: {
  readonly [shape in ImprovementShape]: (layer: Layer, site: Site) => void;
} = { Camp: camp, Derrick: derrick };

/** An era's look with its storeys `scale` as tall, for a game's plugin's landmark drawn like a built-in one, scaled. */
const scaledLook = (look: EraLook, scale: number): EraLook =>
  scale === 1 ? look : { ...look, storey: look.storey * scale };

/** How each landmark the map draws (`landmarks.ts`) is built on its site, in its city's era, for the city's plan. */
const BUILT: {
  readonly [landmark in Landmark]: (
    layer: Layer,
    site: Site,
    look: EraLook,
    plan: CityPlan
  ) => Roof[];
} = {
  Palace: (layer, site, look, { tier }) => palace(layer, site, look, tier),
  Temple: (layer, site, look) => temple(layer, site, look),
  Marketplace: (layer, site, look, { seed }) =>
    marketplace(layer, site, look, seed),
  Factory: (layer, site, look, { tier }) => factory(layer, site, look, tier),
  Library: (layer, site, look) => library(layer, site, look),
  Colosseum: (layer, site, look) => colosseum(layer, site, look),
  Cathedral: (layer, site, look, { tier }) =>
    cathedral(layer, site, look, tier),
  Granary: (layer, site, look) => granary(layer, site, look),
  University: (layer, site, look) => university(layer, site, look),
  Barracks: (layer, site, look, { colours }) =>
    barracks(layer, site, look, colours),
  Courthouse: (layer, site, look) => courthouse(layer, site, look),
  Bank: (layer, site, look) => bank(layer, site, look),
};

// How tall a set's model of a Wonder may stand, of its site's width: a slender tower's left room across rather than
//  shrunk to its footprint's height.
export const WONDER_TALL = 1.75;

// Each shape a Wonder's parts are made of (`WonderShape`), as the overlay's.
const WONDER_SHAPES: {
  readonly [shape in Exclude<WonderShape, 'plume' | 'steam'>]: BufferGeometry;
} = {
  box,
  cylinder,
  cone,
  sphere,
  pyramid,
  obelisk,
  dome,
  gable: prism,
  wedge,
};

/**
 * One of your cities' Wonders, `name`, on its site (`wonders.ts`'s `wonderSiteOn`), as the built-in set's look for it
 *  (`wonderLooks.ts`): standing on the land, its parts measured up from the highest of it, as a house's storeys are,
 *  so none is sunk into a slope, and each part on the ground carried down to the lowest of it, a skirt in its own
 *  colour, as a house's walls are, so none has a gap under it; or `afloat`, at the water's surface. Each part scaled
 *  with the site from the largest footing, turned with it to face the square's middle.
 */
const wonderPlaceholder = (
  layer: Layer,
  site: Site,
  name: string,
  afloat = false
): void => {
  const {
    at: [wu, wv],
    width,
    depth,
  } = site;

  const model = layer.place.wonderModel?.(name) ?? null;

  // A set's model of it, in place of its look (`layBoxModel`).
  if (model !== null) {
    layBoxModel(layer, site, model, afloat);
    layer.taken.push([wu, wv, Math.hypot(width, depth) / 2]);

    return;
  }

  layParts(layer, site, wonderLookOf(name), afloat);

  // Round its corners, so what's round it keeps clear of every one.
  layer.taken.push([wu, wv, Math.hypot(width, depth) / 2]);
};

/**
 * A Wonder's parts (`WonderPart`), or a natural wonder's, on `site`: standing on the land, measured up from the highest
 *  of it, as a house's storeys are, so none is sunk into a slope, and each part on the ground carried down to the
 *  lowest of it, a skirt in its own colour, as a house's walls are, so none has a gap under it; or `afloat`, at the
 *  water's surface. Each part scaled with the site from the largest footing (`WONDER_LOOK_FOOTING`), turned with it to
 *  face the square's middle. Or, `sloping` (a natural wonder's), a cone on the ground carried down to the lowest of
 *  it as its own slope, wider, rather than on a skirt, so a peak rises out of the land as a hill does rather than
 *  standing on a plinth: no wider than its site, so steeper where the land falls further than that.
 */
const layParts = (
  layer: Layer,
  site: Site,
  parts: readonly WonderPart[],
  afloat: boolean,
  sloping = false
): void => {
  const {
      at: [wu, wv],
      facing,
      width,
    } = site,
    { low, base } = afloat ? { low: 0, base: 0 } : siteGround(layer, site),
    floor = base,
    scale = width / WONDER_LOOK_FOOTING[0],
    cos = Math.cos(facing),
    sin = Math.sin(facing);

  parts.forEach(({ shape, at: [x, y, z], size, colour, turn = 0, tip = 0 }) => {
    const [w, h, d] = size.map((each) => each * scale) as [
        number,
        number,
        number
      ],
      u = wu + (x * cos + z * sin) * scale,
      v = wv + (z * cos - x * sin) * scale,
      foot = floor + y * scale,
      way = facing + turn,
      // How far its slope's carried down below its foot, for a cone on sloping ground.
      drop =
        sloping && !afloat && shape === 'cone' && y <= 0 && tip === 0 && h > 0
          ? floor - low
          : 0;

    if (drop > 0) {
      // As much wider as its slope reaches down, but no wider than keeps it on its site, so it's clear of the unit at
      //  the square's middle and of what's laid after: steeper, where the land falls further than that.
      const wider = Math.max(
        1,
        Math.min(
          (h + drop) / h,
          (site.width - 2 * Math.abs(x * scale)) / w,
          (site.depth - 2 * Math.abs(z * scale)) / d
        )
      );

      layer.solid(
        cone,
        [u, foot - drop + (h + drop) / 2, v],
        [w * wider, h + drop, d * wider],
        colour,
        [0, way, 0],
        'YXZ'
      );

      return;
    }

    switch (shape) {
      // Square at its foot, its corners on its axes: turned an eighth, so its sides are along the site's.
      case 'pyramid':
      case 'obelisk':
        layer.solid(
          WONDER_SHAPES[shape],
          [u, foot + h / 2, v],
          [w * Math.SQRT2, h, d * Math.SQRT2],
          colour,
          [tip, way + Math.PI / 4, 0],
          'YXZ'
        );
        break;
      // From its middle up: twice as tall as the half drawn.
      case 'dome':
        layer.solid(
          dome,
          [u, foot, v],
          [w, h * 2, d],
          colour,
          [tip, way, 0],
          'YXZ'
        );
        break;
      // Lying along its depth, as a building's roof (`roofs`).
      case 'gable':
        layer.solid(
          prism,
          [u, foot + h / 3, v],
          [w / (Math.sqrt(3) / 2), d, h / 0.75],
          colour,
          [-Math.PI / 2, way, 0],
          'YXZ'
        );
        break;
      // A plume of smoke rising from its foot (`plume.ts`), as high as it's tall, drifting with the wind, embers
      //  rising into it.
      case 'plume':
        layer.plume(
          {
            foot: [u, foot, v],
            scale: h,
            lean: [Math.cos(WIND.towards), Math.sin(WIND.towards)],
          },
          true
        );
        break;
      // A plume of steam rising from its foot (`plume.ts`), as high as it's tall, leaning a little with the wind.
      case 'steam':
        layer.plume(
          {
            foot: [u, foot, v],
            scale: h,
            lean: [
              Math.cos(WIND.towards) * STEAM_LEAN,
              Math.sin(WIND.towards) * STEAM_LEAN,
            ],
            steam: true,
          },
          false
        );
        break;
      default:
        layer.solid(
          WONDER_SHAPES[shape],
          [u, foot + h / 2, v],
          [w, h, d],
          colour,
          [tip, way, 0],
          'YXZ'
        );
    }

    // Its skirt, where it stands on sloping ground (but a ball, which only touches it, or a part tipped over): from
    //  its foot down to the lowest of the ground under the site, as wide and deep as it is, round under a round part.
    if (
      !afloat &&
      y <= 0 &&
      shape !== 'sphere' &&
      shape !== 'plume' &&
      shape !== 'steam' &&
      tip === 0 &&
      floor - low > SITE_SINK + 1e-6
    ) {
      layer.solid(
        ['cylinder', 'cone', 'dome'].includes(shape) ? cylinder : box,
        [u, (low + floor) / 2, v],
        [w, floor - low, d],
        colour,
        [0, way, 0]
      );
    }
  });
};

// How far either side of a unit's walk off a Wonder's square to the land beside it, where no road takes it nor a city
//  waits there, the Wonder keeps where it has room (#1471): a unit's shoulders.
export const WALK_ROOM = 0.03;

/**
 * The ways units walk from the square into each city beside it (`SquareOverlay#beside`): straight from its middle to
 *  where units stand in each, in front of its buildings, but where its road or railroad goes that way, which they walk
 *  (`Land#roadPath`); and those spots.
 */
type Walks = {
  lanes: [[number, number], [number, number]][];
  stands: [number, number][];
  paths: [[number, number], [number, number]][];
};

export const walksIn = (
  { place }: { readonly place: OverlayPlace },
  overlay: SquareOverlay
): Walks => {
  const same = (a: readonly [number, number], b: readonly [number, number]) =>
      a[0] === b[0] && a[1] === b[1],
    standOf = (offset: readonly [number, number]): [number, number] => {
      const [cu, cv] = place.toward(offset);

      return [cu, cv + IN_FRONT_OF_CITY];
    };

  const off = (offset: readonly [number, number]): boolean =>
    ![...(overlay.road?.joins ?? []), ...(overlay.railroad?.joins ?? [])].some(
      (join) => same(join, offset)
    );

  return {
    lanes: overlay.beside
      .filter(off)
      .map((offset): [[number, number], [number, number]] => [
        [place.centre[0], place.centre[1]],
        standOf(offset),
      ]),
    stands: overlay.beside.map(standOf),
    paths: (overlay.walks ?? [])
      .filter(
        (offset) =>
          off(offset) && !overlay.beside.some((city) => same(city, offset))
      )
      .map((offset): [[number, number], [number, number]] => [
        [place.centre[0], place.centre[1]],
        [...place.toward(offset)] as [number, number],
      ]),
  };
};

/**
 * The sizes a natural wonder's site is tried at, across and deep, the largest with room first, at its shape's own size:
 *  as a Wonder's footings (`WONDER_FOOTINGS`), each as deep as a Wonder's look of its width, but larger, as it fills
 *  its square.
 */
export const NATURAL_WONDER_FOOTINGS: readonly (readonly [number, number])[] = [
  0.36, 0.33, 0.3, 0.26, 0.2, 0.15,
].map(
  (width) =>
    [width, (width * WONDER_LOOK_FOOTING[1]) / WONDER_LOOK_FOOTING[0]] as const
);

/**
 * The sizes a natural wonder drawn `scale` its shape's own size is tried at (`NATURAL_WONDER_FOOTINGS`, scaled); and,
 *  for one larger than its own, those at its own size among them, the largest first, so it's never drawn smaller than
 *  one at its own size would be.
 */
export const naturalWonderFootings = (
  scale: number
): (readonly [number, number])[] => {
  const scaled = NATURAL_WONDER_FOOTINGS.map(
      ([width, depth]) => [width * scale, depth * scale] as const
    ),
    own = scale > 1 ? NATURAL_WONDER_FOOTINGS : [];

  return [...scaled, ...own]
    .sort(([a], [b]) => b - a)
    .filter(
      ([width], index, all) =>
        index === 0 || Math.abs(width - all[index - 1]![0]) > 1e-9
    );
};

/**
 * Where a game's plugin's natural wonder stands on its square (`naturalWonder`) where there's no room for even
 *  its smallest footing clear of what's there: that, north of a unit at its middle, beyond its `stand` (a ship's, at
 *  sea), as it's drawn wherever the engine put it.
 */
const crowdedNaturalWonder = (
  place: OverlayPlace,
  footings: readonly (readonly [number, number])[],
  stand: number
): Site => {
  const [width, depth] = footings[footings.length - 1]!,
    [u, v] = place.centre;

  return {
    at: [u, v - (stand + GAP + depth / 2)],
    facing: 0,
    width,
    depth,
  };
};

/** How big a set's model of a natural wonder is drawn: 100 of its units, metres, to a square, whatever the set's scale. */
export const NATURAL_WONDER_MODEL_SCALE = 1 / 100;

/**
 * A set's model of a volcano's crater, as models-realistic-cc0 makes Krakatoa's, in metres as the model is: at its
 *  middle, its rim the model's highest point, `across` wide and `deep`. The map lays its fire in it, its flames
 *  rising `above` its rim, and its smoke from it, so the model has neither.
 */
export const VOLCANO_MODEL_CRATER = { across: 11, deep: 3.5, above: 2.5 };

/**
 * A set's model of a geyser, as models-realistic-cc0 makes Old Faithful's, in metres as the model is: its vent at its
 *  middle, `high` up from its foot. The map lays its steam rising from it, so the model has none.
 */
export const GEYSER_MODEL_VENT = { high: 4.7 };

// How far a geyser's steam leans with the wind, of as far as smoke does: its column rises nearly straight.
export const STEAM_LEAN = 0.35;

/**
 * A set's model of a natural wonder (`naturalWonder`), drawn `NATURAL_WONDER_MODEL_SCALE` as big, as its set makes it
 *  to fill its square: its box's middle on the square's, facing north (its front, +z, south), its foot, its height 0,
 *  on the lowest of the land under it (but no lower than the water's surface), the rest of the land rising into it; or `afloat`, its origin, its waterline, at
 *  the water's surface. It claims no room: what's on its square is drawn where it would be, but its fields give way to
 *  it. Its site, what it covers.
 */
const layNaturalWonderModel = (
  layer: Layer,
  model: WonderModel,
  afloat: boolean
): Site => {
  const [u, v] = layer.place.centre,
    grown = NATURAL_WONDER_MODEL_SCALE,
    [ax, , az] = model.min,
    [bx, , bz] = model.max,
    mx = ((ax + bx) / 2) * grown,
    mz = ((az + bz) / 2) * grown,
    site: Site = {
      at: [u, v],
      facing: 0,
      width: (bx - ax) * grown,
      depth: (bz - az) * grown,
    },
    // On land, never below the water's surface, where its square's beside the sea and its edges reach the shore.
    low = afloat ? 0 : Math.max(0, siteGround(layer, site).low),
    laid = layer.soup.plants.get(model.id) ?? [];

  laid.push(u - mx, low, v - mz, grown, 0, 0, 0);
  layer.soup.plants.set(model.id, laid);

  return site;
};

/**
 * A game's plugin's natural wonder on its square (`SquareOverlay#naturalWonder`). A set's model of it fills its square
 *  (`layNaturalWonderModel`). Its look, its shape's parts (`NATURAL_WONDER_PARTS`), fills as much of it as there's room
 *  for: on the largest site that's clear of what's there, of the ways units walk off it and into the cities beside it,
 *  and of a unit at its middle, as a Wonder's is (`wonderSiteOn`), but larger (`naturalWonderFootings`); or, where
 *  there's none, its smallest beyond the unit, north of the middle (`crowdedNaturalWonder`); its cones' slopes carried
 *  down towards the lowest of the land under it (`layParts`); and what's laid after keeps clear of it. At sea, it
 *  stands in the water. Its site, or none where there's no natural wonder.
 */
const naturalWonder = (layer: Layer, overlay: SquareOverlay): Site | null => {
  const natural = overlay.naturalWonder;

  if (natural === undefined) {
    return null;
  }

  const { place } = layer,
    // Only a tile at sea has a shore (`overlayFor`).
    afloat = overlay.shore !== undefined,
    model = place.naturalWonderModel?.(natural.name) ?? null;

  if (model !== null) {
    const site = layNaturalWonderModel(layer, model, afloat);

    // A volcano's fire in its model's crater, at its middle, its rim its highest point (`VOLCANO_MODEL_CRATER`), and
    //  its smoke rising from it, as from the built-in set's (`naturalWonders.ts`), as high again as its model's as wide
    //  as the square's own look of it is.
    if (natural.shape === 'volcano') {
      const plume = NATURAL_WONDER_PARTS.volcano.find(
          ({ shape }) => shape === 'plume'
        ),
        [, top] = model.max,
        low = afloat ? 0 : Math.max(0, siteGround(layer, site).low),
        { across, deep, above } = VOLCANO_MODEL_CRATER,
        scale = NATURAL_WONDER_MODEL_SCALE;

      // Its tongues within the crater's rim, however they lick and flicker (`flameExtent`), and over it as high as
      //  `above` (`FLAME.tallest`).
      layer.flame(
        [site.at[0], low + (top - deep) * scale, site.at[1]],
        ((across / 2) * scale) / flameExtent(),
        ((deep + above) * scale) / FLAME.tallest
      );

      if (plume !== undefined) {
        layer.plume(
          {
            foot: [
              site.at[0],
              low + top * NATURAL_WONDER_MODEL_SCALE,
              site.at[1],
            ],
            scale:
              plume.size[1] * Math.min(1, site.width / WONDER_LOOK_FOOTING[0]),
            lean: [Math.cos(WIND.towards), Math.sin(WIND.towards)],
          },
          true
        );
      }
    }

    // A geyser's steam rising from its model's vent, at its middle (`GEYSER_MODEL_VENT`), as from the built-in set's
    //  (`naturalWonders.ts`), as high as the square's own look of it is.
    if (natural.shape === 'geyser') {
      const steam = NATURAL_WONDER_PARTS.geyser.find(
          ({ shape }) => shape === 'steam'
        ),
        low = afloat ? 0 : Math.max(0, siteGround(layer, site).low);

      if (steam !== undefined) {
        layer.plume(
          {
            foot: [
              site.at[0],
              low + GEYSER_MODEL_VENT.high * NATURAL_WONDER_MODEL_SCALE,
              site.at[1],
            ],
            scale:
              steam.size[1] * Math.min(1, site.width / WONDER_LOOK_FOOTING[0]),
            lean: [
              Math.cos(WIND.towards) * STEAM_LEAN,
              Math.sin(WIND.towards) * STEAM_LEAN,
            ],
            steam: true,
          },
          false
        );
      }
    }

    return site;
  }

  const walks = walksIn(layer, overlay),
    footings = naturalWonderFootings(natural.scale),
    stand = afloat ? DOCKS.stand : UNIT_ROOM,
    site =
      wonderSiteOn(place, {
        lines: layer.lines,
        line: LINE_CLEAR,
        lanes: walks.lanes,
        lane: WALKWAY,
        paths: walks.paths,
        path: WALK_ROOM,
        channels: layer.channels,
        taken: [
          ...layer.taken,
          ...walks.stands.map(([u, v]): [number, number, number] => [
            u,
            v,
            UNIT_ROOM,
          ]),
        ],
        stand,
        ground: (u, v) => place.heightAt(u, v),
        footings,
        ...(afloat ? { afloat } : {}),
      }) ?? crowdedNaturalWonder(place, footings, stand);

  layParts(layer, site, NATURAL_WONDER_PARTS[natural.shape], afloat, true);

  // Round its corners, so what's laid after keeps clear of every one.
  layer.taken.push([...site.at, Math.hypot(site.width, site.depth) / 2]);

  return site;
};

// A point on the map, across and down.
type Point = readonly [number, number];

// How much wider and taller than its towers the Great Wall's gatehouse is.
const GATEHOUSE = 1.6,
  GATE_TALL = 1.3;

// How far along the Great Wall from an opening's edge a tower by it stands: its corners clear of the opening.
const TOWER_IN = (GREAT_WALL.tower / 2) * Math.SQRT2;

// An aqueduct's stone and its water: pale stone in any era, as a Roman one's.
export const AQUEDUCT_STONE = '#cbbd9e',
  AQUEDUCT_WATER = '#4a7fa8';

/**
 * An aqueduct's size: how thick it is, and how tall over the ground at each end of its piece on a square; about how
 *  wide its arches are; how deep the stone over them that carries its channel; how wide its spring house is; and its
 *  channel's lips' height, of its thickness, and the water's width between them.
 */
export const AQUEDUCT = {
  thick: 0.035,
  tall: 0.09,
  bay: 0.035,
  deck: 0.012,
  springHouse: 0.07,
  lip: 0.3,
  channel: 0.6,
} as const;

// How wide each pier of an aqueduct's arch is, and how deep the stone over its crown, of the bay's width.
const ARCH_PIER = 0.15,
  ARCH_OVER = 0.12;

// The shapes of aqueduct's bays made so far, by how tall each is.
const archBays = new Map<number, BufferGeometry>();

/**
 * One bay of an aqueduct's arches, a unit each way about its middle, along z and across x: a pier either side and a
 *  round arch between them, open through, under the stone over it, shaped as one `tall` times as tall as it's wide, a
 *  quarter at a time, so its arch is round when it's drawn so. Made once for each shape.
 */
const archBay = (tall: number): BufferGeometry => {
  const shape = Math.min(8, Math.max(0.5, Math.round(tall * 4) / 4));
  let made = archBays.get(shape);

  if (made === undefined) {
    const half = 0.5 - ARCH_PIER,
      top = shape / 2,
      bottom = -shape / 2,
      // Where its arch springs from its piers: its crown under its top by the stone over it, or from its foot.
      spring = Math.max(bottom, top - ARCH_OVER - half);

    made = new ExtrudeGeometry(
      new Shape([
        new Vector2(-0.5, bottom),
        new Vector2(-half, bottom),
        new Vector2(-half, spring),
        ...Array.from({ length: 7 }, (_, index) => {
          const angle = Math.PI * (1 - (index + 1) / 8);

          return new Vector2(
            Math.cos(angle) * half,
            spring + Math.sin(angle) * half
          );
        }),
        new Vector2(half, spring),
        new Vector2(half, bottom),
        new Vector2(0.5, bottom),
        new Vector2(0.5, top),
        new Vector2(-0.5, top),
      ]),
      { depth: 1, bevelEnabled: false }
    );
    made.translate(0, 0, -0.5);
    made.scale(1, 1 / shape, 1);
    made.rotateY(Math.PI / 2);
    archBays.set(shape, made);
  }

  return made;
};

// Where an aqueduct's run ends on a river it takes its water from, as a point: the nearest point of its channels to
//  where it comes in, `joint`, clear of the middle by `clear`. None where it ends elsewhere.
const aqueductEnd = (
  layer: Layer,
  { source }: AqueductOn,
  joint: Point,
  clear: number
): Point | null => {
  const { centre } = layer.place;

  return source === 'river'
    ? layer.channels
        .flatMap(([a, b]) =>
          Array.from(
            { length: 9 },
            (_, index): Point => [
              a[0] + ((b[0] - a[0]) * index) / 8,
              a[1] + ((b[1] - a[1]) * index) / 8,
            ]
          )
        )
        .filter(
          ([u, v]) => Math.hypot(u - centre[0], v - centre[1]) >= clear + 0.01
        )
        .sort(
          (a, b) =>
            Math.hypot(a[0] - joint[0], a[1] - joint[1]) -
            Math.hypot(b[0] - joint[0], b[1] - joint[1])
        )[0] ?? null
    : null;
};

/**
 * How steeply the land rises across the edge between two tiles, along the way over it, at an aqueduct's joint on it:
 *  the same from either tile, so its channel carries on from one to the other at one slope. No steeper either way than
 *  its water would run down.
 */
const aqueductSlope = (layer: Layer, [u, v]: Point, way: Point): number => {
  const e = 0.1,
    rise =
      layer.ground(u + way[0] * e, v + way[1] * e) -
      layer.ground(u - way[0] * e, v - way[1] * e);

  return Math.min(0.5, Math.max(-0.5, rise / (2 * e)));
};

/**
 * A piece of an aqueduct's run across the tile (`aqueducts.ts`), where its overlay has one: from joint to joint, out
 *  along each edge past the room round a unit, the one beside its city on the edge of its city's tile; or, at its run's
 *  far end, to its river, or a quarter of the way round the middle from where it comes in, on the side away from its
 *  city. It's one smooth curve, straight over each edge, and drawn out round a unit at its middle only where it has to
 *  be (`aqueductCourse`). Its channel is `AQUEDUCT.tall` over the ground at each end of the piece, and as steep there
 *  as the land across the edge (`aqueductSlope`), so its pieces meet and carry straight on, and is one smooth line
 *  between them, never less than about half as tall over the ground (`aqueductTops`). Its stone, its lips and the water
 *  between them are laid as one length from end to end, so nothing breaks it, over a row of open arches (`archBay`)
 *  that follow its curve and its slope; where it stands tall, over a row of larger ones under them, down to the ground,
 *  as the Pont du Gard's are. At a spring, a spring house, a stone tower over its channel under a stone pyramid; and
 *  where it ends at a river or with no water in reach, a pier, as where it meets its city's tile, which lays none of
 *  it. What's laid after it keeps off it, as off a road.
 */
const aqueduct = (layer: Layer, overlay: SquareOverlay): void => {
  const piece = overlay.aqueduct;

  if (piece === undefined) {
    return;
  }

  const { place } = layer,
    { centre } = place,
    city: [number, number] = [
      centre[0] + piece.city[0],
      centre[1] + piece.city[1],
    ],
    clear = UNIT_ROOM + GAP + AQUEDUCT.thick,
    // How far out along an edge from its middle its joints are: past the room round a unit, so a straight run's
    //  straight, but short of the edge's end, where it would cross a third tile; the same from either side.
    halfEdge =
      Math.min(
        ...place.outline.map((corner, index) => {
          const next = place.outline[(index + 1) % place.outline.length]!;

          return Math.hypot(next[0] - corner[0], next[1] - corner[1]);
        })
      ) / 2,
    joints = piece.joins.map((offset) =>
      wallJoint(
        centre,
        place.toward(offset),
        city,
        Math.min(clear + AQUEDUCT.thick, halfEdge - AQUEDUCT.thick * 1.5)
      )
    ),
    // The way along it over each joint's edge, square to it: in over the first, and out over the next.
    ways = piece.joins.map((offset, index): Point => {
      const [u, v] = place.toward(offset),
        out = Math.hypot(u - centre[0], v - centre[1]) || 1,
        side = index === 0 ? -1 : 1;

      return [(side * (u - centre[0])) / out, (side * (v - centre[1])) / out];
    });

  if (joints.length === 0) {
    return;
  }

  const from = joints[0]!,
    // Where it goes from its one joint, at its run's far end: to its river; or else a quarter of the way round the
    //  middle from where it comes in, on the side away from its city, past the room round a unit.
    to: Point =
      joints[1] ??
      aqueductEnd(layer, piece, from, clear) ??
      (() => {
        const [ju, jv] = [from[0] - centre[0], from[1] - centre[1]],
          out = Math.hypot(ju, jv) || 1,
          // Square to the way in, either side: the one further from the city.
          side = -jv * piece.city[0] + ju * piece.city[1] > 0 ? -1 : 1,
          reach = clear + GREAT_WALL.end;

        return [
          centre[0] + ((-jv * side) / out) * reach,
          centre[1] + ((ju * side) / out) * reach,
        ] as Point;
      })(),
    course = aqueductCourse(centre, from, to, clear, ways[0]!, ways[1]),
    total = courseLength(course);

  if (total < 1e-6) {
    return;
  }

  // A whole number of bays along it, as near as fits to as wide as its arches are, and where it is at each bay's ends.
  const bays = Math.max(4, Math.round(total / AQUEDUCT.bay)),
    each = total / bays,
    points = Array.from(
      { length: bays + 1 },
      (_, index): Point => alongCourse(course, index * each)
    ),
    // Across it at each: to the right of the way along it, as its next tile's is at a joint.
    across = points.map((_, index): Point => {
      const [au, av] = points[Math.max(0, index - 1)]!,
        [bu, bv] = points[Math.min(bays, index + 1)]!,
        long = Math.hypot(bu - au, bv - av) || 1,
        [du, dv] =
          (index === 0 ? ways[0] : index === bays ? ways[1] : undefined) ??
          ([(bu - au) / long, (bv - av) / long] as const);

      return [dv, -du];
    }),
    grounds = points.map((point) => layer.ground(...point)),
    tops = aqueductTops(
      grounds.map((ground) => Math.max(0, ground) + AQUEDUCT.tall / 2),
      total,
      Math.max(0, grounds[0]!) + AQUEDUCT.tall,
      Math.max(0, grounds[bays]!) + AQUEDUCT.tall,
      aqueductSlope(layer, from, ways[0]!),
      ways[1] === undefined
        ? (Math.max(0, grounds[bays]!) - Math.max(0, grounds[0]!)) / total
        : aqueductSlope(layer, to, ways[1])
    ),
    feet = grounds.map((ground) => ground - 0.006),
    heads = tops.map((top) => top - AQUEDUCT.deck),
    // Which of its bays stand tall enough for a row of larger arches under its own, down to the ground.
    tall = Array.from(
      { length: bays },
      (_, bay) =>
        Math.min(heads[bay]! - feet[bay]!, heads[bay + 1]! - feet[bay + 1]!) >
        AQUEDUCT.bay * 2.2
    ),
    lip = AQUEDUCT.thick * AQUEDUCT.lip,
    half = AQUEDUCT.thick / 2,
    inner = half * AQUEDUCT.channel,
    facade = (low: number) => landmarkDetail(FACADE.masonry, AQUEDUCT.bay, low);

  points.slice(1).forEach((point, index) => {
    layer.lines.push([points[index]!, point]);
    layer.past.push([points[index]!, point]);
  });

  // Its arches, each bay from its foot to its head as they are at each of its ends, so they follow its curve and slope.
  const row = (
    first: number,
    last: number,
    foot: readonly number[],
    head: readonly number[]
  ): void =>
    layer.swept(
      archBay((head[first]! - foot[first]!) / ((last - first) * each)),
      { points, across, foot, head },
      first,
      last,
      AQUEDUCT.thick,
      each,
      AQUEDUCT_STONE,
      facade(Math.min(foot[first]!, foot[last]!))
    );

  for (let bay = 0; bay < bays; bay++) {
    row(
      bay,
      bay + 1,
      tall[bay]! ? heads.map((height) => height - AQUEDUCT.bay) : feet,
      heads
    );
  }

  for (let bay = 0; bay < bays; bay++) {
    if (tall[bay]!) {
      let past = bay;

      while (past < bays && tall[past]!) {
        past++;
      }

      // Two bays of its own wide, or one, or three, where that's what's left.
      while (bay < past) {
        const wide = past - bay === 1 ? 1 : past - bay === 3 ? 3 : 2;

        row(
          bay,
          bay + wide,
          feet,
          heads.map((height) => height - AQUEDUCT.bay)
        );
        bay += wide;
      }
    }
  }

  // Its channel, from end to end: up one side, over its lip, down to its water, over it, and back over the other.
  const skirt: readonly Point[] = [
      [-half, -AQUEDUCT.deck],
      [-half, lip],
      [-inner, lip],
      [-inner, lip * 0.7],
    ],
    strips = [
      ...skirt.slice(1).map((end, index) => [skirt[index]!, end] as const),
      ...skirt.slice(1).map(
        (end, index) =>
          [
            [-end[0], end[1]],
            [-skirt[index]![0], skirt[index]![1]],
          ] as const
      ),
    ];

  strips.forEach(([a, b]) =>
    layer.course(points, across, tops, a, b, each, AQUEDUCT_STONE, AQUEDUCT.bay)
  );
  layer.course(
    points,
    across,
    tops,
    [-inner, lip * 0.7],
    [inner, lip * 0.7],
    each,
    AQUEDUCT_WATER
  );

  // A block of stone at an end, its first (`at` 0) or last (`bays`), `wide` across, from the ground up to `over` its
  //  channel's top there.
  const headingAt = (at: number) => Math.atan2(-across[at]![1], across[at]![0]),
    heading = headingAt(bays),
    block = (wide: number, over: number, at = bays): number => {
      const top = tops[at]! + over,
        [u, v] = at === 0 ? from : to;

      layer.solid(
        box,
        [u, (feet[at]! + top) / 2, v],
        [wide, top - feet[at]!, wide],
        AQUEDUCT_STONE,
        [0, headingAt(at), 0],
        'XYZ',
        facade(feet[at]!)
      );

      return top;
    };

  // Where it meets its city's tile, which lays none of it, a pier closing its channel's end.
  piece.joins.forEach((offset, index) => {
    const [u, v] = place.toward(offset);

    if (Math.hypot(u - city[0], v - city[1]) < 1e-6) {
      block(AQUEDUCT.thick * 1.15, lip, index === 0 ? 0 : bays);
    }
  });

  // At its run's far end: a spring house, at a spring, its walls over its channel's lips, under a pyramid of stone; a
  //  pier, at a river or where it has no water, as high as its lips.
  if (piece.source !== undefined) {
    const spring = piece.source === 'spring',
      eaves = block(
        spring ? AQUEDUCT.springHouse : AQUEDUCT.thick * 1.15,
        spring ? lip * 3 : lip
      );

    if (spring) {
      layer.solid(
        pyramid,
        [to[0], eaves + AQUEDUCT.springHouse * 0.3, to[1]],
        [
          AQUEDUCT.springHouse * Math.SQRT2,
          AQUEDUCT.springHouse * 0.6,
          AQUEDUCT.springHouse * Math.SQRT2,
        ],
        AQUEDUCT_STONE,
        [0, heading + Math.PI / 4, 0],
        'XYZ',
        landmarkDetail(FACADE.masonry, AQUEDUCT.bay, eaves)
      );
    }
  }
};

/**
 * How far from its tile's middle the Great Wall's run keeps: out of the room kept for a unit there, which holds its
 *  stand, its ring and a fortified one's bank (`UNIT_ROOM`), by a gap, and by its gatehouse's corners, the widest of
 *  what stands on it.
 */
export const GREAT_WALL_CLEAR =
  UNIT_ROOM + GAP + GREAT_WALL.tower * GATEHOUSE * Math.SQRT1_2;

/**
 * A piece of the Great Wall's run across the square (`walls.ts`), where its overlay has one: from joint to joint, or out
 *  to its run's end, bowed away from its city clear of a unit at its middle (`GREAT_WALL_CLEAR`); open where a way a
 *  unit walks, a road, a railroad or a river crosses it, a tower either side of each opening, at its
 *  run's end and at its middle; at the Wonder's own square, its gate, the opening at its middle between its gatehouse's
 *  larger towers, or a gatehouse where nothing crosses. Not over the water. What's laid after it keeps off it, as off
 *  a road.
 */
const greatWall = (layer: Layer, overlay: SquareOverlay): void => {
  const piece = overlay.wall;

  if (piece === undefined) {
    return;
  }

  const { place } = layer,
    { centre } = place,
    city: [number, number] = [
      centre[0] + piece.city[0],
      centre[1] + piece.city[1],
    ],
    joints = piece.joins.map((offset) =>
      wallJoint(centre, place.toward(offset), city)
    ),
    course = wallCourse(
      centre,
      joints,
      piece.city,
      GREAT_WALL_CLEAR,
      // A run's end between the ways off the square, not along one.
      joints.length === 1
        ? wallEnd(
            centre,
            joints[0]!,
            piece.city,
            (overlay.walks ?? []).map((offset): Point => {
              const [wu, wv] = place.toward(offset);

              return [wu - centre[0], wv - centre[1]];
            })
          )
        : undefined
    );

  if (course.length === 0) {
    return;
  }

  const walks = walksIn(layer, overlay),
    crossings: [Point, Point, number][] = [
      ...[...walks.lanes, ...walks.paths].map(
        ([a, b]): [Point, Point, number] => [a, b, WALK_ROOM]
      ),
      ...([overlay.road, overlay.railroad] as const).flatMap((route) =>
        route !== null && drawn(route)
          ? route.joins.flatMap((offset) => {
              const { points } = roadHalf(
                place,
                offset,
                routeWays(overlay),
                junctionOn(overlay)
              );

              return points
                .slice(1)
                .map((point, index): [Point, Point, number] => [
                  points[index]!,
                  point,
                  route === overlay.road ? ROAD_HALF : BALLAST_HALF,
                ]);
            })
          : []
      ),
      ...layer.channels.map(([a, b, reach]): [Point, Point, number] => [
        a,
        b,
        reach,
      ]),
    ],
    gaps = wallGaps(course, crossings),
    total = courseLength(course),
    middle = total / 2,
    gapAt = (distance: number) =>
      gaps.find(([open, close]) => distance >= open && distance <= close),
    tower = (distance: number, size: number, tall: number): void => {
      const [u, v] = alongCourse(course, distance),
        [nu, nv] = alongCourse(course, Math.min(total, distance + 0.01)),
        [pu, pv] = alongCourse(course, Math.max(0, distance - 0.01)),
        ground = layer.ground(u, v);

      if (ground < 0) {
        return;
      }

      layer.solid(
        box,
        [u, ground - 0.006 + (tall + 0.006) / 2, v],
        [size, tall + 0.006, size],
        GREAT_WALL_STONE,
        [0, Math.atan2(nu - pu, nv - pv), 0]
      );
    };

  wallLengths(course, gaps).forEach(({ from, to }) => {
    const grounds = [layer.ground(...from), layer.ground(...to)],
      low = Math.min(...grounds) - 0.006,
      top = Math.max(...grounds) + GREAT_WALL.tall,
      long = Math.hypot(to[0] - from[0], to[1] - from[1]);

    layer.lines.push([from, to]);
    layer.past.push([from, to]);

    if (Math.max(...grounds) < 0) {
      return;
    }

    layer.solid(
      box,
      [(from[0] + to[0]) / 2, (low + top) / 2, (from[1] + to[1]) / 2],
      // A little long, so its lengths meet where it bends.
      [GREAT_WALL.thick, top - low, long + GREAT_WALL.thick / 2],
      GREAT_WALL_STONE,
      [0, Math.atan2(to[0] - from[0], to[1] - from[1]), 0]
    );
  });

  const gate = gapAt(middle);

  // A tower either side of each opening, standing on the wall past its edge, and at the run's end; at the Wonder's own
  //  square, its gate, the opening at its middle, its gatehouse's towers either side, larger.
  gaps.forEach((gap) => {
    const size = piece.gate && gap === gate ? GATEHOUSE : 1,
      into = TOWER_IN * size;

    [gap[0] - into, gap[1] + into]
      .filter((distance) => distance > 0 && distance < total)
      .forEach((distance) =>
        tower(
          distance,
          GREAT_WALL.tower * size,
          GREAT_WALL.towerTall * (size === 1 ? 1 : GATE_TALL)
        )
      );
  });

  if (piece.joins.length === 1 && gapAt(total) === undefined) {
    tower(total, GREAT_WALL.tower, GREAT_WALL.towerTall);
  }

  // A tower at its middle, where nothing crosses it; at its gate, where nothing does, its gatehouse.
  if (gate === undefined) {
    tower(
      middle,
      GREAT_WALL.tower * (piece.gate ? GATEHOUSE : 1),
      GREAT_WALL.towerTall * (piece.gate ? GATE_TALL : 1)
    );
  }
};

/**
 * The houses of the cities beside the square that have spread onto it (`suburb`), each on its own side of it, clear of
 *  what's on it, its roads and railroads and those past its corners, and the ways units walk from it into each city
 *  beside it, where no road takes them; each taken once laid, so what grows there keeps clear of it. Their footprints.
 */
const suburbs = (
  layer: Layer,
  overlay: SquareOverlay
): (readonly (readonly [number, number])[])[] => {
  if (overlay.suburbs.length === 0) {
    return [];
  }

  const { place } = layer,
    same = (a: readonly [number, number], b: readonly [number, number]) =>
      a[0] === b[0] && a[1] === b[1],
    { lanes, stands } = walksIn(layer, overlay),
    clear = {
      runs: [...layer.runs],
      lines: [...layer.past],
      lanes,
      stands,
      // What's claimed its place there first: each city's lots are all laid out before any is taken, so none hangs on
      //  another city's houses, only on the city and the square.
      taken: layer.taken,
      // Out of the sea, where the land dips below it at the shore.
      ground: (u: number, v: number) => place.heightAt(u, v),
      // And out of the rivers' channels.
      channels: layer.channels,
    },
    // Each with the era its city's built in (`eras.ts`), as on its own square.
    lots = overlay.suburbs.flatMap((plan) =>
      suburb(place, plan, {
        ...clear,
        // Every other city beside it, and, two out, the others whose houses line its roads too.
        others: [
          ...overlay.beside,
          ...overlay.suburbs.filter(({ far }) => far).map(({ city }) => city),
        ]
          .filter((offset) => !same(offset, plan.city))
          .map((offset) => place.toward(offset)),
      }).map((lot): [Lot, EraLook] => [
        lot,
        lotLookOf(lot, plan.era, plan.eraShares, plan.style),
      ])
    );

  return lots.map(([lot, look]) => {
    house(layer, lot, { look });
    // Round its corners, so what's round it keeps clear of every one.
    layer.taken.push([lot.at[0], lot.at[1], (lot.width / 2) * Math.SQRT2]);

    return footprintOf(lot);
  });
};

// Where `local` is, `x` across and `z` along from (`u`, `v`), turned `facing` about the vertical.
const turned =
  (u: number, v: number, facing: number) =>
  (x: number, z: number): [number, number] =>
    [
      u + x * Math.cos(facing) + z * Math.sin(facing),
      v + z * Math.cos(facing) - x * Math.sin(facing),
    ];

// A gabled roof along `facing`, its ridge `length` long, its eaves `width` apart at `top`, the walls' tops, pitched at
//  an eighth of a turn: a three-sided prism on its side, its ends the gables.
const gable = (
  layer: Layer,
  [u, v]: readonly [number, number],
  top: number,
  width: number,
  length: number,
  facing: number,
  css: string
): void => {
  const height = width / 2;

  // Its triangle's base is 0.866 across and a quarter below its middle, its peak half above.
  layer.solid(
    prism,
    [u, top + height / 3, v],
    [width / (Math.sqrt(3) / 2), length, height / 0.75],
    css,
    [-Math.PI / 2, facing, 0],
    'YXZ'
  );
};

// Which way the land falls the most from `back` behind (`u`, `v`) to `ahead` of it, of 32 ways round, as a turn about
//  the vertical (as `turned` takes it): across all of what's laid there, so a ridge or a saddle nearby doesn't turn it
//  up the slope, and in a hollow, the way it rises least. None where it's about flat, falling by less than a twentieth
//  of the way any way.
const downhill = (
  layer: Layer,
  [u, v]: readonly [number, number],
  back: number,
  ahead: number
): number | null => {
  let way = 0,
    most = -Infinity,
    least = Infinity;

  for (let k = 0; k < 32; k++) {
    const facing = (k / 32) * Math.PI * 2,
      [su, sv] = [Math.sin(facing), Math.cos(facing)],
      falls =
        layer.ground(u - su * back, v - sv * back) -
        layer.ground(u + su * ahead, v + sv * ahead);

    if (falls > most) {
      way = facing;
      most = falls;
    }

    least = Math.min(least, falls);
  }

  return Math.max(most, -least) < (back + ahead) * 0.05 ? null : way;
};

// The lowest of the ground under something round, `radius` across at (`u`, `v`), at its middle and its rim's eight
//  corners (as `cylinder` and `cone` have them), and a little below: where it stands, so none of it hangs over a slope.
const footOf = (layer: Layer, u: number, v: number, radius: number): number =>
  Math.min(
    ...ROUND.map(([du, dv]) => layer.ground(u + du * radius, v + dv * radius))
  ) - 0.002;

// A mine at (`u`, `v`), as big as `room` has space for: on a mountain, a tunnel's timbered mouth in the slope, a fan
//  of spoil below it and a cart on its track; elsewhere, a headframe over its shaft, braced, its wheel at the top, an
//  engine house with its chimney behind it, a cart, and spoil heaps.
const mine = (
  layer: Layer,
  [u, v]: readonly [number, number],
  room: number,
  terrain: string
): void => {
  const { seed, centre } = layer.place,
    f = room / MINE_ROOMS[0],
    // On a mountain, facing down the slope, from the ground behind its mouth to where its spoil's tipped, or out from
    //  the square's middle where that's about flat; elsewhere, its own way.
    facing =
      terrain === 'Mountains'
        ? downhill(layer, [u, v], 0.03 * f, 0.075 * f) ??
          Math.atan2(u - centre[0], v - centre[1])
        : fraction(seed, 41) * Math.PI * 2,
    at = turned(u, v, facing),
    ground = (x: number, z: number) => layer.ground(...at(x, z)),
    // A heap of spoil, its peak over the ground at its middle, its rim down into the ground at its lowest.
    heap = (x: number, z: number, size: number) => {
      const [hu, hv] = at(x * f, z * f),
        radius = 0.04 * size * f,
        peak = layer.ground(hu, hv) + 0.0445 * size * f,
        base = footOf(layer, hu, hv, radius);

      layer.solid(
        cone,
        [hu, (base + peak) / 2, hv],
        [radius * 2, peak - base, radius * 2],
        SPOIL
      );
    },
    // A cart, its body down to the lowest of the ground under it.
    cart = (x: number, z: number) => {
      const [cu, cv] = at(x * f, z * f),
        y = layer.ground(cu, cv),
        low =
          Math.min(
            ...[-1, 1].flatMap((sx) =>
              [-1, 1].map((sz) =>
                ground((x + sx * 0.012) * f, (z + sz * 0.017) * f)
              )
            )
          ) - 0.002;

      layer.solid(
        box,
        [cu, (low + y + 0.024 * f) / 2, cv],
        [0.024 * f, y + 0.024 * f - low, 0.034 * f],
        IRON,
        [0, facing, 0]
      );
      layer.solid(
        box,
        [cu, y + 0.026 * f, cv],
        [0.02 * f, 0.006 * f, 0.03 * f],
        '#4a4440',
        [0, facing, 0]
      );
    };

  if (terrain === 'Mountains') {
    // Its frame, posts and a lintel, its top over the highest of the ground behind it and at its posts' feet; its
    //  mouth, dark, in the frame; the rock it's dug into, rising behind it, its face upright behind the mouth, over the
    //  lintel, and sloping back into the ground, so seen from behind it's a rise in the slope; and the fan of spoil
    //  tipped down in front. Each down into the ground at its lowest, so none hangs over the slope below.
    const lowest = (points: readonly (readonly [number, number])[]) =>
        Math.min(...points.map(([x, z]) => ground(x * f, z * f))),
      top =
        Math.max(
          ground(0, -0.03 * f),
          ground(-0.03 * f, 0),
          ground(0.03 * f, 0)
        ) +
        0.07 * f,
      across = (half: number, zs: readonly number[]) =>
        zs.flatMap((z) => [-half, 0, half].map((x) => [x, z] as const)),
      [mu, mv] = at(0, -0.007 * f),
      mouth = lowest(across(0.025, [-0.004, -0.01])) - 0.004,
      [ru, rv] = at(0, -0.071 * f),
      rock =
        lowest(across(0.0425, [-0.011, -0.041, -0.071, -0.101, -0.131])) -
        0.004;

    layer.solid(
      box,
      [mu, (mouth + top - 0.01 * f) / 2, mv],
      [0.05 * f, top - 0.01 * f - mouth, 0.006 * f],
      MOUTH,
      [0, facing, 0]
    );
    layer.solid(
      wedge,
      [ru, (rock + top + 0.012 * f) / 2, rv],
      [0.085 * f, top + 0.012 * f - rock, 0.12 * f],
      HILLSIDE,
      [0, facing, 0]
    );
    [-1, 1].forEach((side) => {
      const [pu, pv] = at(side * 0.03 * f, 0),
        foot =
          lowest(
            across(0.005, [-0.005, 0.005]).map(
              ([x, z]) => [x + side * 0.03, z] as const
            )
          ) - 0.002;

      layer.solid(
        box,
        [pu, (foot + top) / 2, pv],
        [0.01 * f, top - foot, 0.01 * f],
        WOOD,
        [0, facing, 0]
      );
    });

    // Its lintel, from the frame's front back to the rock's face, over the mouth's top.
    const [lu, lv] = at(0, -0.0025 * f);

    layer.solid(
      box,
      [lu, top + 0.002 * f, lv],
      [0.075 * f, 0.012 * f, 0.017 * f],
      WOOD,
      [0, facing, 0]
    );
    heap(0.0, 0.075, 1.3);
    heap(0.06, 0.06, 0.8);
    // Beside the big heap, clear of it.
    cart(-0.065, 0.035);

    return;
  }

  // The headframe: four legs leaning in, a brace round them halfway up, and the wheel on top, square with the way it
  //  faces, from the lowest of the ground at their feet, which lean out to 0.035 of its size, and a little below.
  const y =
      Math.min(
        ...[
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].map(([sx, sz]) => ground(sx! * 0.035 * f, sz! * 0.035 * f))
      ) - 0.004,
    height = 0.15 * f;

  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].forEach(([sx, sz]) => {
    const [lu, lv] = at(sx! * 0.022 * f, sz! * 0.022 * f);

    layer.solid(
      box,
      [lu, y + height / 2, lv],
      [0.008 * f, height, 0.008 * f],
      WOOD,
      [-sz! * 0.12, facing, sx! * 0.12],
      'YXZ'
    );
  });
  layer.solid(
    box,
    [u, y + height * 0.5, v],
    [0.04 * f, 0.006 * f, 0.04 * f],
    WOOD,
    [0, facing, 0]
  );
  layer.solid(
    cylinder,
    [u, y + height + 0.01 * f, v],
    [0.05 * f, 0.008 * f, 0.05 * f],
    IRON,
    [Math.PI / 2, facing, 0],
    'YXZ'
  );

  // The engine house, behind it, with its chimney: its walls from the lowest of the ground under it to their height
  //  over the highest, as a house's are, and its roof's ridge along its longer side.
  const [eu, ev] = at(0, -0.075 * f),
    grounds = [-0.03, 0.03].flatMap((x) =>
      [-0.1, -0.05].map((z) => ground(x * f, z * f))
    ),
    engine = Math.min(...grounds, layer.ground(eu, ev)) - 0.004,
    eaves = Math.max(...grounds, layer.ground(eu, ev)) + 0.05 * f;

  layer.solid(
    box,
    [eu, (engine + eaves) / 2, ev],
    [0.06 * f, eaves - engine, 0.05 * f],
    WALL,
    [0, facing, 0]
  );
  gable(
    layer,
    [eu, ev],
    eaves,
    0.054 * f,
    0.064 * f,
    facing + Math.PI / 2,
    BARN_ROOF
  );

  const [cu, cv] = at(0.025 * f, -0.095 * f);

  layer.solid(
    cylinder,
    [cu, (engine + eaves + 0.05 * f) / 2, cv],
    [0.012 * f, eaves + 0.05 * f - engine, 0.012 * f],
    BRICK
  );
  heap(0.075, 0.035, 1);
  heap(-0.06, 0.06, 0.8);
  cart(0.05, -0.02);
};

/** The colours a fortress is drawn in: its stone, and its towers' slate roofs. */
export const FORTRESS_COLOURS = { stone: STONE, slate: SLATE } as const;

/**
 * The colours roads and railroads are drawn in: a road's, a railroad's ballast, sleepers and rails, and a city's
 *  streets and plaza.
 */
export const ROUTE_COLOURS = {
  road: ROAD,
  ballast: BALLAST,
  sleeper: SLEEPER,
  rail: RAIL,
  street: PAVING,
} as const;

/**
 * The colours a bridge's walls are drawn in: a road's stone (as a fortress's), a railroad's girders, and an airbase's
 *  runway's concrete.
 */
export const BRIDGE_COLOURS = {
  stone: STONE,
  girder: GIRDER,
  concrete: CONCRETE,
} as const;

/**
 * The colours an airbase is drawn in: its runway's tarmac and markings, its hangar's walls, roof and doors, and its
 *  control tower's glass.
 */
export const AIRBASE_COLOURS = {
  tarmac: TARMAC,
  marking: MARKING,
  hangar: HANGAR,
  roof: HANGAR_ROOF,
  door: DOOR,
  glass: GLASS,
} as const;

/**
 * The colours a mine's parts are drawn in: on a mountain, its tunnel's mouth, its timbers (posts and lintel, and a
 *  headframe's legs elsewhere) and the rock it's dug into; elsewhere, its engine house's walls and roof; and its spoil
 *  and its iron (a cart, and a headframe's wheel).
 */
export const MINE_COLOURS = {
  mouth: MOUTH,
  timber: WOOD,
  rock: HILLSIDE,
  engine: WALL,
  roof: BARN_ROOF,
  spoil: SPOIL,
  iron: IRON,
} as const;

/**
 * The colours fields are drawn in: each crop's rows (`crops.ts`), ripe and young, and a fallow plot's bare earth (their
 *  ditches are water, `Soup#water`).
 */
export const FIELD_COLOURS: readonly string[] = [
  ...CROP_GROUNDS,
  ...(Object.keys(CROPS) as CropKind[]).map(youngOf),
  FALLOW,
];

/**
 * The colours a farm's buildings are drawn in, among its fields, none a city's: its farmhouse's walls and roof, its
 *  barn's, its haystacks and its silo.
 */
export const FARMSTEAD_COLOURS: readonly string[] = [
  FARMHOUSE,
  FARM_ROOF,
  BARN,
  BARN_ROOF,
  STRAW,
  SILO,
];

// A farm's buildings at (`u`, `v`), as big as `room` has space for, square with the fields' rows, which lie at `angle`
//  (`fieldAngle`): a farmhouse, its barn beside it, and haystacks, or on farmland a silo. Their footprints, for the
//  rows to keep clear of.
const farmstead = (
  layer: Layer,
  kind: 'irrigation' | 'farmland',
  [u, v]: readonly [number, number],
  room: number,
  angle: number
): (readonly (readonly [number, number])[])[] => {
  const { seed } = layer.place,
    f = room / FARM_ROOMS[0],
    // Along the rows or across them: turned `-angle`, its own `x` runs along them (`turned`).
    facing = -angle + (fraction(seed, 43) < 0.5 ? 0 : Math.PI / 2),
    at = turned(u, v, facing),
    farmhouse: Lot = {
      at: at(-0.04 * f, 0.03 * f),
      width: 0.06 * f,
      facing,
      storeys: 1,
      roof: fraction(seed, 44),
    },
    barnAt = at(0.035 * f, -0.02 * f),
    // The barn's footprint, out to its roof's eaves and ends, in order round it.
    barn = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sz]) =>
      at((0.035 + sx! * 0.032) * f, (-0.02 + sz! * 0.042) * f)
    ),
    // Its walls, from the lowest of the ground under it to their height over the highest, as a house's are.
    grounds = [barnAt, ...barn].map(([bu, bv]) => layer.ground(bu, bv)),
    low = Math.min(...grounds) - 0.004,
    eaves = Math.max(...grounds) + 0.045 * f;

  // The farmhouse's storey as much smaller as the rest, so it's no taller for its width where there's less room.
  house(layer, farmhouse, {
    walls: FARMHOUSE,
    roof: FARM_ROOF,
    storey: STOREY * f,
  });
  layer.solid(
    box,
    [barnAt[0], (low + eaves) / 2, barnAt[1]],
    [0.06 * f, eaves - low, 0.08 * f],
    BARN,
    [0, facing, 0]
  );
  gable(layer, barnAt, eaves, 0.064 * f, 0.084 * f, facing, BARN_ROOF);

  // Haystacks, or a silo, beside them.
  const yard = at(-0.045 * f, -0.045 * f),
    yardGround = layer.ground(...yard);

  // Each down into the ground at its lowest, its top over the ground at its middle.
  if (kind === 'farmland') {
    const foot = footOf(layer, ...yard, 0.015 * f);

    layer.solid(
      cylinder,
      [yard[0], (foot + yardGround + 0.1 * f) / 2, yard[1]],
      [0.03 * f, yardGround + 0.1 * f - foot, 0.03 * f],
      SILO
    );
    layer.solid(
      dome,
      [yard[0], yardGround + 0.1 * f, yard[1]],
      [0.03 * f, 0.04 * f, 0.03 * f],
      SILO
    );
  } else {
    [
      [0, 0],
      [0.03, 0.012],
    ].forEach(([x, z]) => {
      const [hu, hv] = at(-0.045 * f + x! * f, -0.045 * f + z! * f),
        hy = layer.ground(hu, hv),
        foot = footOf(layer, hu, hv, 0.013 * f);

      layer.solid(
        cylinder,
        [hu, (foot + hy + 0.02 * f) / 2, hv],
        [0.026 * f, hy + 0.02 * f - foot, 0.026 * f],
        STRAW
      );
      layer.solid(
        cone,
        [hu, hy + 0.03 * f, hv],
        [0.03 * f, 0.022 * f, 0.03 * f],
        STRAW
      );
    });
  }

  // The yard's, round its haystacks or its silo, in order round it.
  const [right, near] = kind === 'farmland' ? [-0.03, -0.03] : [0, -0.018];

  return [
    footprintOf(farmhouse),
    barn,
    [
      [-0.06, -0.06],
      [right, -0.06],
      [right, near],
      [-0.06, near],
    ].map(([x, z]) => at(x! * f, z! * f)),
  ];
};

// Where segment `a`-`b` crosses side `from`-`to`, how far along the side, 0 to 1; or none.
const crossing = (
  [au, av]: readonly [number, number],
  [bu, bv]: readonly [number, number],
  [fu, fv]: readonly [number, number],
  [tu, tv]: readonly [number, number]
): number | null => {
  const ru = bu - au,
    rv = bv - av,
    su = tu - fu,
    sv = tv - fv,
    across = ru * sv - rv * su;

  if (Math.abs(across) < 1e-12) {
    return null;
  }

  const along = ((fu - au) * sv - (fv - av) * su) / across,
    side = ((fu - au) * rv - (fv - av) * ru) / across;

  // A hair either way, so a road through a corner crosses both sides there.
  return along >= -1e-9 &&
    along <= 1 + 1e-9 &&
    side >= -1e-9 &&
    side <= 1 + 1e-9
    ? side
    : null;
};

// The lowest and highest of the ground under a box at (`u`, `v`), `across` by `along` turned `facing`, at its middle,
//  its corners and the middles of its sides.
const groundUnder = (
  layer: Layer,
  [u, v]: readonly [number, number],
  across: number,
  along: number,
  facing: number
): [number, number] => {
  const at = turned(u, v, facing),
    heights = [-1, 0, 1].flatMap((sx) =>
      [-1, 0, 1].map((sz) =>
        layer.ground(...at((sx * across) / 2, (sz * along) / 2))
      )
    );

  return [Math.min(...heights), Math.max(...heights)];
};

/**
 * How thick and tall a wall is, and how far apart the merlons along its top; its round towers' radius and height, and
 *  their roofs'.
 */
type WallLook = {
  thick: number;
  tall: number;
  merlons: number;
  tower: number;
  towerTall: number;
  roof: number;
  roofTall: number;
};

// How long each length of a wall is at most, so it steps with the ground; and how wide a gate's square towers are.
const WALL_STEP = 0.08,
  GATE_TOWER = 0.036;

/**
 * A length of stone wall from `from` to `to`, `step` long, its outer side `out` (a unit across the ground, square to
 *  it), and `past` longer at each end (where lengths meet at an angle, so they join on the outside): from the lowest of
 *  the ground under it to its height over the highest, with merlons along its outer edge, as many as fit. Over a
 *  river's water, at its middle or either end, it stands clear of it, a gate for it under the wall. Its length is
 *  given, not measured, so how many merlons fit is as its caller worked it out, where it's a half to round. Returns
 *  how high its top is, under its merlons.
 */
const wallLength = (
  layer: Layer,
  from: readonly [number, number],
  to: readonly [number, number],
  step: number,
  out: readonly [number, number],
  { thick, tall, merlons }: Pick<WallLook, 'thick' | 'tall' | 'merlons'>,
  past = 0
): number => {
  const way = [(to[0] - from[0]) / step, (to[1] - from[1]) / step] as const,
    facing = Math.atan2(-way[1], way[0]),
    middle: [number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
    long = step + past * 2,
    [low, high] = groundUnder(layer, middle, long, thick, facing),
    water = [from, middle, to].reduce<number | null>((highest, at) => {
      const here = layer.waterAt(...at);

      return here === null ? highest : Math.max(highest ?? here, here);
    }, null),
    bottom = water === null ? low - 0.004 : Math.max(low, water + WATER_GATE),
    top = Math.max(high, bottom - tall / 2) + tall;

  layer.solid(
    box,
    [middle[0], (bottom + top) / 2, middle[1]],
    [long, top - bottom, thick],
    STONE,
    [0, facing, 0]
  );

  const count = Math.max(1, Math.round(step / merlons)),
    inset = thick / 2 - 0.005;

  for (let m = 0; m < count; m++) {
    const share = (m + 0.5) / count;

    layer.solid(
      box,
      [
        from[0] + (to[0] - from[0]) * share + out[0] * inset,
        top + 0.007,
        from[1] + (to[1] - from[1]) * share + out[1] * inset,
      ],
      [Math.min(0.018, step / count - 0.008), 0.018, 0.01],
      STONE,
      [0, facing, 0]
    );
  }

  return top;
};

// How far over a wall's top, under its merlons, a gate's tower stands at the least, and a round tower: as on the level.
const OVER_WALL = { gate: 0.022, round: 0.035 } as const;

/**
 * A square tower beside a gate at `at`, its sides along and across the wall (`facing`, the wall's), standing on the
 *  ground, a little over the wall's height (`tall`), and as high as `atLeast`, under a slate roof, its eaves a hair
 *  past its walls, inside its gate's margin.
 */
const gateTower = (
  layer: Layer,
  at: readonly [number, number],
  facing: number,
  tall: number,
  atLeast = -Infinity
): void => {
  const [low, high] = groundUnder(layer, at, GATE_TOWER, GATE_TOWER, facing),
    top = Math.max(high + tall + OVER_WALL.gate, atLeast);

  layer.solid(
    box,
    [at[0], (low - 0.004 + top) / 2, at[1]],
    [GATE_TOWER, top - low + 0.004, GATE_TOWER],
    STONE,
    [0, facing, 0]
  );
  layer.solid(
    pyramid,
    [at[0], top + 0.016, at[1]],
    [0.04 * Math.SQRT2, 0.03, 0.04 * Math.SQRT2],
    SLATE,
    [0, facing + Math.PI / 4, 0]
  );
};

/**
 * A round tower at `at`, standing on the ground, `towerTall` over the highest of it and as high as `atLeast`, under a
 *  slate cone `roof` round and `roofTall` tall.
 */
const roundTower = (
  layer: Layer,
  [u, v]: readonly [number, number],
  {
    tower,
    towerTall,
    roof,
    roofTall,
  }: Pick<WallLook, 'tower' | 'towerTall' | 'roof' | 'roofTall'>,
  atLeast = -Infinity
): void => {
  const heights = ROUND.map(([du, dv]) =>
      layer.ground(u + du * tower, v + dv * tower)
    ),
    bottom = Math.min(...heights) - 0.004,
    top = Math.max(Math.max(...heights) + towerTall, atLeast);

  layer.solid(
    cylinder,
    [u, (bottom + top) / 2, v],
    [tower * 2, top - bottom, tower * 2],
    STONE
  );
  // Its foot a hair under the tower's top.
  layer.solid(
    cone,
    [u, top + roofTall / 2 - 0.0025, v],
    [roof * 2, roofTall, roof * 2],
    SLATE
  );
};

/**
 * A fortress round the square's middle, its walls along `fortressLines`: each wall in lengths that step with the
 *  ground, from the lowest under each to its height over the highest, with merlons along its outer edge; a round tower
 *  at each corner under a slate roof; and a gate, flanked by two square towers, wherever a road or railroad leaves
 *  through its walls, wide enough for it at the angle it crosses, or in its south wall (towards the camera at its
 *  starting heading) where none does. Where a road leaves through a corner, both walls are open there, as wide as the
 *  widest gate that opened it, with no tower; and a gate's tower too near a corner's isn't drawn, nor one by a river
 *  (`Layer#waterAt`).
 */
const fortress = (layer: Layer): void => {
  const corners = fortressCorners(layer.place),
    length = Math.hypot(
      corners[1]![0] - corners[0]![0],
      corners[1]![1] - corners[0]![1]
    ),
    // Where each road or railroad leaves through a side: which side, how far along it, and how far either side of
    //  that its gate opens: its half-width across the wall, at the angle it crosses, and enough that a gate's tower,
    //  as deep as the wall, clears its edge, and a little more, as a road bends.
    gates: [number, number, number][] = [];

  layer.runs.forEach(({ points, half = ROAD_HALF }) =>
    points.slice(1).forEach((point, index) =>
      corners.forEach((corner, side) => {
        const from = points[index]!,
          next = corners[(side + 1) % 4]!,
          along = crossing(from, point, corner, next);

        if (along === null) {
          return;
        }

        // How square to the wall it crosses: its way's share across the wall, which runs along the side.
        const [ru, rv] = [point[0] - from[0], point[1] - from[1]],
          [su, sv] = [
            (next[0] - corner[0]) / length,
            (next[1] - corner[1]) / length,
          ],
          square = Math.max(
            0.2,
            Math.abs(ru * sv - rv * su) / Math.hypot(ru, rv)
          ),
          // Never the root of less than nothing, as its share can round to a hair over one.
          slant = Math.sqrt(Math.max(0, 1 - square * square)) / square;

        gates.push([
          side,
          along * length,
          // No more than half a side, however slant.
          Math.min(half / square + 0.018 * slant + 0.008, length / 2 - 0.01),
        ]);
      })
    )
  );

  if (gates.length === 0) {
    gates.push([2, length / 2, FORTRESS.gate / 2]);
  }

  const { tower, tall } = FORTRESS,
    // Each side's gaps, from and to, along it.
    gaps = [0, 1, 2, 3].map((side) =>
      gates
        .filter(([each]) => each === side)
        .map(([, at, wide]): [number, number] => [at - wide, at + wide])
    ),
    // A corner is open where a gap on either side reaches into its tower: then both its walls are, there, as far from
    //  it as the furthest end of the gaps that opened it.
    open = corners.map((_, corner) =>
      Math.max(
        0,
        ...gaps[corner]!.filter(([from]) => from < tower).map(([, to]) => to),
        ...gaps[(corner + 3) % 4]!.filter(([, to]) => to > length - tower).map(
          ([from]) => length - from
        )
      )
    );

  open.forEach((wide, corner) => {
    if (wide > 0) {
      gaps[corner]!.push([-wide, wide]);
      gaps[(corner + 3) % 4]!.push([length - wide, length + wide]);
    }
  });

  // Each side's gaps in order along it, those that overlap as one.
  gaps.forEach((side, index) => {
    const merged: [number, number][] = [];

    side
      .sort((a, b) => a[0] - b[0])
      .forEach(([from, to]) => {
        const last = merged[merged.length - 1];

        if (last !== undefined && from <= last[1]) {
          last[1] = Math.max(last[1], to);
        } else {
          merged.push([from, to]);
        }
      });
    gaps[index] = merged;
  });

  corners.forEach((corner, side) => {
    const next = corners[(side + 1) % 4]!,
      way = [(next[0] - corner[0]) / length, (next[1] - corner[1]) / length],
      // Its length turned to lie along the side; outward is to its left as it goes round.
      facing = Math.atan2(-way[1]!, way[0]!),
      out = [way[1]!, -way[0]!],
      point = (along: number, outward = 0): [number, number] => [
        corner[0] + way[0]! * along + out[0]! * outward,
        corner[1] + way[1]! * along + out[1]! * outward,
      ],
      // The lengths of wall between its gaps.
      walls: [number, number][] = [];
    let from = 0;

    gaps[side]!.forEach(([a, b]) => {
      if (a > from) {
        walls.push([from, a]);
      }

      from = Math.max(from, b);
    });

    if (from < length) {
      walls.push([from, length]);
    }

    walls.forEach(([a, b]) => {
      const steps = Math.max(1, Math.ceil((b - a) / WALL_STEP)),
        step = (b - a) / steps;

      for (let k = 0; k < steps; k++) {
        wallLength(
          layer,
          point(a + step * k),
          point(a + step * (k + 1)),
          step,
          out as [number, number],
          FORTRESS
        );
      }
    });

    // A square tower each side of each gap, but at an open corner, where it'd stand in a corner's tower, or in a
    //  river's water.
    const clear = tower + GATE_TOWER,
      first = open[side]! > 0 ? 0 : clear,
      last = length - (open[(side + 1) % 4]! > 0 ? 0 : clear);

    gaps[side]!.forEach(([a, b]) =>
      [a, b].forEach((end, index) => {
        if (end <= first || end >= last) {
          return;
        }

        const at = point(end + (index === 0 ? -1 : 1) * (GATE_TOWER / 2));

        // None by a river, where it leaves the way a road does, as a city's walls have none by one (#1438).
        if (layer.waterAt(at[0], at[1]) === null) {
          gateTower(layer, at, facing, tall);
        }
      })
    );
  });

  // A round tower at each corner that isn't open, under a slate roof.
  corners.forEach((at, corner) => {
    if (open[corner]! === 0) {
      roundTower(layer, at, FORTRESS);
    }
  });
};

// A fortress's corners, round its square's middle, in order round it, from the north-west: its walls are the lines
//  between them.
const fortressCorners = (
  place: Pick<OverlayPlace, 'centre' | 'radius'>
): [number, number][] => {
  const half = place.radius * FORTRESS.half,
    [u, v] = place.centre;

  return [
    [u - half, v - half],
    [u + half, v - half],
    [u + half, v + half],
    [u - half, v + half],
  ];
};

/**
 * A city's walls (`CityPlan#walled`) round its buildings, on the ring its sprawl keeps for them (`WALLS`): lengths of
 *  wall round it that step with the ground, meeting on the outside where they turn, with merlons along their outer
 *  edges; open in front, where its units stand (`units`), as far as the room its buildings keep for them, and a gate
 *  wherever one of its `streets` leaves, each flanked by two square towers, as a fortress's are; and a round tower
 *  between each two ways its streets can go, as its grid has them round it (every world wraps both ways, so a square
 *  has all its grid's neighbours), but by a gate, where its towers stand. Gates too near each other for a length of
 *  wall between them, with a tower each side, are one. Each tower stands over the walls beside it, however the ground
 *  rises under them. Where the ring reaches past the shore,
 *  no length stands with an end or its middle in the sea, nor a tower with its middle there, so its stone reaches no
 *  more than a tower's reach past it; and no tower stands by a river, which the walls cross, a gate for it under them.
 */
const cityWalls = (
  layer: Layer,
  streets: CityLayout['streets'],
  units: readonly [number, number]
): void => {
  const [u, v] = layer.place.centre,
    { radius } = WALLS,
    { thick, tall, tower } = CITY_WALLS,
    turn = Math.PI * 2,
    // The point `angle` round the ring.
    on = (angle: number): [number, number] => [
      u + Math.cos(angle) * radius,
      v + Math.sin(angle) * radius,
    ],
    onLand = (at: readonly [number, number]): boolean =>
      layer.ground(at[0], at[1]) >= 0,
    // Where a tower can stand: on land, and not by a river.
    dry = (at: readonly [number, number]): boolean =>
      onLand(at) && layer.waterAt(at[0], at[1]) === null,
    // Each length of wall laid, as the angles round the ring it reaches from and to, and how high its top is.
    laid: [number, number, number][] = [],
    // How high a tower `reach` round, `angle` round the ring, stands at the least, `over` the top of the walls it's
    //  among.
    overWalls = (angle: number, reach: number, over: number): number =>
      Math.max(
        -Infinity,
        ...laid
          .filter(([a, b]) =>
            [-turn, 0, turn].some(
              (shift) =>
                a < angle + shift + reach / radius &&
                b > angle + shift - reach / radius
            )
          )
          .map(([, , top]) => top + over)
      ),
    // Its front, where its units stand: as far either way round as the ring's inside comes within the room its
    //  buildings keep for them (`UNIT_ROOM`), and a gap, so none of it does.
    inside = WALLS.radius - WALLS.thickness,
    toUnits = Math.hypot(units[0] - u, units[1] - v),
    room = UNIT_ROOM + GAP,
    front = Math.acos(
      Math.max(
        -1,
        Math.min(
          1,
          (inside * inside + toUnits * toUnits - room * room) /
            (2 * inside * toUnits)
        )
      )
    ),
    // Each gate, as the angles round the ring it opens from and to: in front, and where each street leaves, as wide as
    //  the street, which runs straight out from the middle, square across the ring, and enough more that a gate's tower
    //  clears its edge, and a little, as a fortress's.
    gates = [
      [Math.atan2(units[1] - v, units[0] - u), front * radius] as const,
      ...streets.map(
        ([, to]) =>
          [
            Math.atan2(to[1] - v, to[0] - u),
            STREET / 2 + GATE_TOWER / 2 + 0.008,
          ] as const
      ),
    ]
      .map(([angle, half]): [number, number] => {
        const at = ((angle % turn) + turn) % turn;

        return [at - half / radius, at + half / radius];
      })
      .sort((a, b) => a[0] - b[0]),
    // How little wall between two gates makes them one: less than a tower each side, and a hair.
    near = (GATE_TOWER * 2 + 0.01) / radius,
    open: [number, number][] = [];

  gates.forEach(([from, to]) => {
    const last = open[open.length - 1];

    if (last !== undefined && from - last[1] < near) {
      last[1] = Math.max(last[1], to);
    } else {
      open.push([from, to]);
    }
  });

  // And round the ring, the last with the first.
  if (
    open.length > 1 &&
    open[0]![0] + turn - open[open.length - 1]![1] < near
  ) {
    const last = open.pop()!;

    open[0] = [last[0] - turn, Math.max(open[0]![1], last[1] - turn)];
  }

  // The walls from each gate round to the next, and its towers either side.
  open.forEach(([, from], index) => {
    const to =
        open[(index + 1) % open.length]![0] +
        (index === open.length - 1 ? turn : 0),
      arc = to - from;

    if (arc <= 0) {
      return;
    }

    const steps = Math.max(1, Math.ceil((arc * radius) / WALL_STEP)),
      step = arc / steps,
      // How long each length is, a chord across its share of the ring; and how much longer at each end, so those
      //  either side of a turn meet on the outside.
      chord = 2 * radius * Math.sin(step / 2),
      past = (thick / 2) * Math.tan(step / 2);

    for (let k = 0; k < steps; k++) {
      const a = from + step * k,
        middle = a + step / 2;

      if ([a, middle, a + step].every((at) => onLand(on(at)))) {
        laid.push([
          a - past / radius,
          a + step + past / radius,
          wallLength(
            layer,
            on(a),
            on(a + step),
            chord,
            [Math.cos(middle), Math.sin(middle)],
            CITY_WALLS,
            past
          ),
        ]);
      }
    }

    // A gate's tower at each end, square to the ring there, over the length it stands on.
    [from + GATE_TOWER / 2 / radius, to - GATE_TOWER / 2 / radius].forEach(
      (angle) => {
        const at = on(angle);

        if (dry(at)) {
          gateTower(
            layer,
            at,
            Math.atan2(-Math.cos(angle), -Math.sin(angle)),
            tall,
            overWalls(angle, GATE_TOWER * Math.SQRT1_2, OVER_WALL.gate)
          );
        }
      }
    );
  });

  // A round tower halfway between each two ways its streets can go, as its grid has them round it, but in an opening,
  //  and clear of the gates' towers, over the lengths it stands among. On the grids there are, they stand at least
  //  22.5° from any street's way and 16° from the front's edges, further than a gate and its margin (`clear`, 14.7°)
  //  reach: the margin's kept as a guard.
  const clear = (tower + GATE_TOWER + GAP) / radius,
    ways = layer.place.around
      .map((offset) => {
        const [nu, nv] = layer.place.toward(offset),
          angle = Math.atan2(nv - v, nu - u);

        return ((angle % turn) + turn) % turn;
      })
      .sort((a, b) => a - b);

  ways.forEach((way, index) => {
    const next =
        ways[(index + 1) % ways.length]! +
        (index === ways.length - 1 ? turn : 0),
      angle = (way + next) / 2,
      at = on(angle);

    if (
      dry(at) &&
      !open.some(([from, to]) =>
        [-turn, 0, turn].some(
          (shift) => angle + shift > from - clear && angle + shift < to + clear
        )
      )
    ) {
      roundTower(
        layer,
        at,
        CITY_WALLS,
        overWalls(angle, tower, OVER_WALL.round)
      );
    }
  });
};

// Where an airbase's runway is: how far south of the square's middle, how wide, and how far it reaches either side, in
//  the square's radius.
export const RUNWAY = { south: 0.12, wide: 0.12, reach: 0.75 } as const;

/**
 * An airbase: a runway across the square south of its middle, marked with a dashed line down its middle, its edges and
 *  bars at each end; a hangar under a vaulted roof, its doors facing the runway, and an apron of tarmac between; and a
 *  control tower. The hangar and the tower each claim the most room there is for them, as a special does.
 */
const airbase = (layer: Layer): void => {
  const [u, v] = layer.place.centre,
    reach = layer.place.radius * RUNWAY.reach,
    rv = v + RUNWAY.south,
    marking = (
      from: readonly [number, number],
      to: readonly [number, number],
      wide: number
    ) => layer.strip(from, to, wide, MARKING, LIFT.marking, true);

  layer.strip(
    [u - reach, rv],
    [u + reach, rv],
    RUNWAY.wide,
    TARMAC,
    LIFT.runway,
    true
  );

  // Its edges, and a bar across each end, then dashes down its middle between them.
  [-1, 1].forEach((side) =>
    marking(
      [u - reach * 0.96, rv + side * (RUNWAY.wide / 2 - 0.008)],
      [u + reach * 0.96, rv + side * (RUNWAY.wide / 2 - 0.008)],
      0.005
    )
  );
  [-1, 1].forEach((end) =>
    [-0.036, -0.012, 0.012, 0.036].forEach((across) =>
      marking(
        [u + end * reach * 0.92, rv + across],
        [u + end * (reach * 0.92 - 0.04), rv + across],
        0.012
      )
    )
  );

  for (let dash = -reach * 0.7; dash < reach * 0.7; dash += 0.07) {
    marking([dash + u, rv], [dash + u + 0.035, rv], 0.006);
  }

  // The hangar, square to the runway, its doors towards it, and the apron out to it.
  const [hu, hv, room] = layer.claimMost(5, 0.6, [0.1, 0.08, 0.06]),
    toward = hv < rv ? 1 : -1,
    facing = toward > 0 ? 0 : Math.PI,
    wide = room * 0.95,
    long = room * 1.2,
    at = turned(hu, hv, facing),
    [low, high] = groundUnder(layer, [hu, hv], wide, long, facing),
    eaves = high + room * 0.12,
    door = at(0, long / 2),
    // The apron, from the hangar's doors to just inside the runway's edge, half as wide either side.
    apronEnd: [number, number] = [
      door[0],
      rv - toward * (RUNWAY.wide / 2 - 0.004),
    ],
    apronHalf = wide * 0.3,
    // The runway and the apron as lines their bridges' walls stand along: each open where the other meets it, and
    //  where a road or railroad crosses.
    runway: Run = {
      key: RUNWAY_KEY,
      points: [
        [u - reach, rv],
        [u + reach, rv],
      ],
      half: RUNWAY.wide / 2,
    },
    apron: Run = { key: APRON_KEY, points: [door, apronEnd], half: apronHalf },
    // What else on the square their walls open for: a road or railroad on its own.
    alone = layer.crossings.filter(
      ({ key }) => key !== RUNWAY_KEY && key !== APRON_KEY
    );

  // Roads' and railroads' bridges' walls open for it, laid after it.
  layer.crossings.push(apron);

  layer.strip(door, apronEnd, apronHalf * 2, TARMAC, LIFT.apron, true);
  bridgeWalls(layer, runway.points, RUNWAY.wide / 2, LIFT.runway, CONCRETE, [
    ...layer.runs,
    apron,
    ...alone,
  ]);
  bridgeWalls(layer, apron.points, apronHalf, LIFT.apron, CONCRETE, [
    ...layer.runs,
    runway,
    ...alone,
  ]);
  // What's claimed after keeps clear of it.
  layer.lines.push([door, apronEnd]);
  layer.solid(
    box,
    [hu, (low - 0.004 + eaves) / 2, hv],
    [wide, eaves - low + 0.004, long],
    HANGAR,
    [0, facing, 0]
  );
  layer.solid(vault, [hu, eaves, hv], [wide, wide, long], HANGAR_ROOF, [
    0,
    facing,
    0,
  ]);

  const [du, dv] = at(0, long / 2 + 0.002);

  layer.solid(
    box,
    [du, (low + eaves + wide * 0.3) / 2, dv],
    [wide * 0.7, eaves + wide * 0.3 - low, 0.004],
    DOOR,
    [0, facing, 0]
  );

  // The control tower: a shaft, its glass cab, and its roof.
  const [tu, tv, towerRoom] = layer.claimMost(9, 0.6, [0.06, 0.05, 0.04]),
    f = towerRoom / 0.06,
    [shaftLow, shaftHigh] = groundUnder(
      layer,
      [tu, tv],
      0.024 * f,
      0.024 * f,
      0
    ),
    cab = shaftHigh + 0.09 * f;

  layer.solid(
    box,
    [tu, (shaftLow - 0.004 + cab) / 2, tv],
    [0.024 * f, cab - shaftLow + 0.004, 0.024 * f],
    HANGAR
  );
  layer.solid(
    box,
    [tu, cab + 0.011 * f, tv],
    [0.044 * f, 0.022 * f, 0.044 * f],
    GLASS
  );
  layer.solid(
    box,
    [tu, cab + 0.025 * f, tv],
    [0.052 * f, 0.006 * f, 0.052 * f],
    HANGAR
  );
};

// Smog: a low haze over the square, reaching a little over its edges so polluted neighbours' join, and wisps over it,
//  higher and thinner, each its own way round.
const pollution = (layer: Layer): void => {
  const { radius, seed } = layer.place;

  layer.haze(
    layer.place.centre,
    radius * SMOG_REACH,
    SMOG,
    0.85,
    SMOG_LIFT[0],
    seed
  );
  layer.haze(
    layer.place.centre,
    radius * 1.2,
    SMOG,
    0.5,
    (SMOG_LIFT[0] + SMOG_LIFT[1]) / 2,
    seed + 7
  );

  for (let n = 0; n < 3; n++) {
    layer.haze(
      layer.spot(11 + n, 0.45),
      radius * (0.55 + 0.2 * fraction(seed, 50 + n)),
      SMOG,
      0.5,
      SMOG_LIFT[0] + (SMOG_LIFT[1] - SMOG_LIFT[0]) * ((n + 1) / 3),
      seed + n + 1
    );
  }
};

// The shapes a beast's parts are made from.
const BEAST_SHAPES = { box, sphere, ball: crown, cylinder, cone } as const;

// A beast of `kind` standing on the land at (`u`, `v`), `scale` times its size, facing `facing`, in `colours`.
const beast = (
  layer: Layer,
  kind: BeastKind,
  [u, v]: readonly [number, number],
  scale: number,
  facing: number,
  colours: { coat: string; detail: string; pale: string }
): void => {
  const y = layer.ground(u, v),
    cos = Math.cos(facing),
    sin = Math.sin(facing);

  beastParts[kind].forEach(
    ({ shape, colour, at: [x, py, z], size, pitch = 0, roll = 0 }) =>
      layer.solid(
        BEAST_SHAPES[shape],
        [
          u + (x * cos + z * sin) * scale,
          y + py * scale,
          v + (z * cos - x * sin) * scale,
        ],
        [size[0] * scale, size[1] * scale, size[2] * scale],
        colours[colour],
        // Its own roll and pitch, then turned with the beast.
        [pitch, facing, roll],
        'YXZ'
      )
  );
};

// A herd's beasts as they stand round where it's laid, `count` of them, each beast `across` and `along` its own size:
//  side by side, each a little ahead or behind its own way, by the `n`th special's seed.
const herdMembers = (
  seed: number,
  n: number,
  count: number,
  across: number,
  along: number
): { side: number; ahead: number }[] =>
  Array.from({ length: count }, (_, k) => ({
    side: (k - (count - 1) / 2) * across * 2.3,
    ahead:
      count === 1 ? 0 : (fraction(seed, n * 31 + k + 60) - 0.5) * along * 0.3,
  }));

// How far a herd's furthest beast reaches from where it's laid, at its own size, with a little over for each beast's
//  own turn.
const herdReach = (
  members: readonly { side: number; ahead: number }[],
  across: number,
  along: number
): number =>
  Math.max(
    ...members.map(({ side, ahead }) =>
      Math.hypot(Math.abs(side) + across, Math.abs(ahead) + along)
    )
  ) * 1.08;

// How big a beast of a herd of `count` is at most, of its own size (`across`, `along`): as big as the whole herd,
//  side by side, each as far ahead as one may be, would be in the most room a special takes; so one standing apart
//  (`spreadBeasts`) is no bigger than it would be with the rest.
const herdBiggest = (count: number, across: number, along: number): number =>
  SPECIAL_ROOMS[0] /
  Math.max(
    herdReach(
      herdMembers(0, 0, count, across, along).map(({ side }) => ({
        side,
        ahead: along * 0.15,
      })),
      across,
      along
    ),
    1e-6
  );

// A special's beasts round `at`, side by side as a herd grazes, each a little ahead or behind and turned a little its
//  own way, its coat the next of its look's from the `member`th: as big as `room` has space for, and no bigger than a
//  little over life; one of a herd of `herdOf` standing apart, no bigger than it would be with the rest.
const herd = (
  layer: Layer,
  look: SpecialLook,
  kind: BeastKind,
  at: readonly [number, number],
  room: number,
  n: number,
  member = 0,
  herdOf = look.count
): void => {
  const { seed } = layer.place,
    { across, along } = beastReach(kind),
    heading = fraction(seed, n * 31 + 17) * Math.PI * 2,
    members = herdMembers(seed, n, look.count, across, along),
    scale = Math.min(
      1.1,
      room / herdReach(members, across, along),
      herdOf === look.count ? Infinity : herdBiggest(herdOf, across, along)
    ),
    coats = [look.colour, ...(look.coats ?? [])],
    cos = Math.cos(heading),
    sin = Math.sin(heading);

  members.forEach(({ side, ahead }, k) => {
    const where: [number, number] = [
      at[0] + (side * cos + ahead * sin) * scale,
      at[1] + (ahead * cos - side * sin) * scale,
    ];

    // None stands in the sea, where its room reaches past the shore.
    if (inTheSea(layer.ground(...where))) {
      return;
    }

    beast(
      layer,
      kind,
      where,
      scale,
      heading + (fraction(seed, n * 31 + k + 70) - 0.5) * 0.4,
      {
        coat: coats[(k + member) % coats.length]!,
        detail: look.detail ?? look.colour,
        pale: look.pale ?? look.detail ?? look.colour,
      }
    );
  });
};

// `count` points round `at`, `out` from it, evenly from the `n`th seeded angle, each with its angle; just `at` for one.
const ring = (
  layer: Layer,
  count: number,
  at: readonly [number, number],
  out: number,
  n: number
): [number, number, number][] => {
  const start = fraction(layer.place.seed, n * 31 + 5) * Math.PI * 2;

  return Array.from({ length: count }, (_, k) => {
    const angle = start + (k / count) * Math.PI * 2;

    return count === 1
      ? [at[0], at[1], angle]
      : [at[0] + Math.cos(angle) * out, at[1] + Math.sin(angle) * out, angle];
  });
};

// Logs stacked along `facing`, three, then two, then one on top, as many as `count`, their cut ends pale, `fit` times
//  their size.
const logStack = (
  layer: Layer,
  look: SpecialLook,
  [u, v]: readonly [number, number],
  facing: number,
  fit: number
): void => {
  const y = layer.ground(u, v),
    cos = Math.cos(facing),
    sin = Math.sin(facing),
    radius = 0.025 * fit,
    length = 0.17 * fit,
    ends = look.detail ?? look.colour;
  let left = look.count;

  for (let row = 0; left > 0; row++) {
    const inRow = Math.min(left, Math.max(1, 3 - row));

    for (let k = 0; k < inRow; k++) {
      const across = (k - (inRow - 1) / 2) * radius * 2.05,
        up = radius + row * radius * 1.75,
        at = (along: number): [number, number, number] => [
          u + across * cos + along * sin,
          y + up,
          v + along * cos - across * sin,
        ];

      // Along `facing`, its length the cylinder's height laid down, and its ends, each facing out.
      layer.solid(
        log,
        at(0),
        [radius * 2, length, radius * 2],
        look.colour,
        [Math.PI / 2, facing, 0],
        'YXZ'
      );
      [-1, 1].forEach((end) =>
        layer.solid(
          cutEnd,
          at((end * length) / 2),
          [radius * 2, radius * 2, 1],
          ends,
          [0, facing + (end < 0 ? Math.PI : 0), 0]
        )
      );
    }

    left -= inRow;
  }
};

// How far each special laid round a point reaches from it at its own size, so it's drawn to fit its room: the ring it's
//  laid round, and the most its shapes reach past it, from their sizes below.
const SPECIAL_REACH: { readonly [shape in SpecialLook['shape']]?: number } = {
  // A ring of lumps 0.07 out, each 0.078 across at most; the one in the middle is 1.3 times that.
  rocks: 0.07 + 0.039,
  crop: 0.075 + 0.0375,
  fish: 0.08 + 0.0325,
  // Its flukes, behind its back.
  whale: Math.hypot(0.13 + 0.0175, 0.0475),
  // A slab's corner, the widest of them.
  floes: 0.075 + Math.hypot(0.06, 0.051),
  // Its base's corner.
  derrick: Math.SQRT1_2 * 0.11,
  // Its stained ground.
  seep: 0.115,
  // Its bed of rock, which the crystals leaning out round it stay within.
  crystals: 0.1,
  // The palms round its pool and their crowns (their lean's `SPECIAL_LEAN`).
  oasis: 0.09 + 0.055,
  peat: 0.075 + Math.hypot(0.0375, 0.025),
  // Logs three across, 2.05 of their radius (0.025) apart, and 0.17 long.
  logs: Math.hypot(0.025 * 2.05 + 0.025, 0.085),
  cairn: 0.0375,
};

// How far a special laid round a point reaches from it at its own size (`SPECIAL_REACH`): a fish on its own, swimming
//  apart from its shoal (`spreadBeasts`), only as far as its own length.
const specialReach = (look: SpecialLook): number | undefined =>
  look.shape === 'fish' && look.count === 1
    ? 0.0325
    : SPECIAL_REACH[look.shape];

// Whether a special's piece at a height of the land `y` would stand deeper than the sea's floor begins beside land: a
//  guard for ground deeper than any a claim reaches, as `EDGE_REACH` keeps claims to their square. Land just under the
//  water's level at a shore, as a low swamp's can be, isn't.
const inTheSea = (y: number): boolean => y < seaFloor.shore;

// How far an oasis's palms lean out at their tops, whatever its size, as they're as tall.
const SPECIAL_LEAN = 0.16 * Math.sin(0.15) * 0.5;

// How high a leaping fish is over where it'd swim, and how far its front's raised, in radians, as its leap has it when
//  it swims (`leapLaid`), so it swims on from there; and whether a shoal's `index`th fish leaps (its `member`th, where
//  they swim apart, `spreadBeasts`): every third.
const FISH_LEAP = leapLaid(),
  fishLeaps = (index: number, member: number): boolean =>
    (index + member) % 3 === 1;

/**
 * Where a fish leaps from the water (#1510): a splash on the sea's surface under it, flat and white, so a shoal's seen
 *  from afar, white on the water, as its fish under the surface aren't. Only under one that leaps: still fish swimming
 *  with a ripple over each read as a mistake. `SHOAL_SPLASH.splash` of the shoal's size across, `above` over the
 *  surface: over it, so the sea, drawn after, doesn't hide it.
 */
export const SHOAL_SPLASH = {
  // As long as the built-in set's fish, so a shoal reaches no further than its fish do.
  splash: 0.065,
  above: 0.002,
};

const shoalSplash = (
  layer: Layer,
  [u, v]: readonly [number, number],
  // The water's surface under it (or the land, where it's over the water).
  surface: number,
  f: number
): void =>
  layer.solid(
    sphere,
    [u, surface + SHOAL_SPLASH.above, v],
    [SHOAL_SPLASH.splash * f, 0.002, SHOAL_SPLASH.splash * f],
    SPOUT
  );

// A fish a set's model draws, as it's laid (`Layer#fish`): the model's id, where at the water's surface, which way it
//  faces, whether it leaps, its splash's points, how long it is, and a number of its own and its shoal's. Each is laid
//  apart from the rest of its shoal (`spreadBeasts`), and swims a loop of its own (`loopOf`) or where it is.
type FishLaid = {
  id: string;
  home: readonly [number, number, number];
  facing: number;
  leaping: boolean;
  splash: readonly [number, number];
  length: number;
  seed: number;
  shoal: number;
};

// Whether a fish there swims in water (#1935): below the waterline, a little, rather than as deep as the sea floor goes
//  off a coast (`inTheSea`), which an Ocean square beside the land reaches only in places.
const FISH_WATERLINE = -0.005;
const fishSea = (y: number): boolean => y < FISH_WATERLINE;

/**
 * Where a fish swims (`SWIM.loops`): round the middle of the widest loop through where it's laid, along the way it
 *  faces, on its left or its right, that's all sea, clear of all else that's taken room on its square (but its own) and
 *  of the loops its mates swim (`loops`),
 *  of its lines and of the unit's stand; out past the square's edge, at sea, where it must; or none, with room for none,
 *  and it swims where it is.
 */
const loopOf = (
  layer: Layer,
  { home: [u, , v], facing, length, seed }: FishLaid,
  loops: readonly (readonly [number, number, number])[]
): [number, number] | null => {
  const taken = [
      ...layer.taken.filter(([tu, tv]) => Math.hypot(tu - u, tv - v) > 1e-6),
      ...loops,
    ],
    left = seed % 2 === 0;

  for (const radius of SWIM.loops) {
    for (const side of [left, !left]) {
      const [cu, cv] = loopCentre([u, v], facing, radius, side),
        // Its fish's whole length, and a little more, all the way round (#1935).
        reach = radius + length / 2 + 0.005,
        sea = Array.from(
          { length: 24 },
          (_, k) => (k / 24) * Math.PI * 2
        ).every((angle) =>
          fishSea(
            layer.ground(
              cu + Math.cos(angle) * reach,
              cv + Math.sin(angle) * reach
            )
          )
        );

      if (
        sea &&
        layer.clearance(cu, cv, reach, false, STAND_CLEAR, taken) >= 0
      ) {
        return [cu, cv];
      }
    }
  }

  return null;
};

// Whether all of a round `reach` across about `at` is in water (`fishSea`), its middle and 24 points round its edge, so
//  a shore between two of them is narrower than a fish.
const roundAtSea = (
  layer: Layer,
  [u, v]: readonly [number, number],
  reach: number
): boolean =>
  fishSea(layer.ground(u, v)) &&
  Array.from({ length: 24 }, (_, k) => (k / 24) * Math.PI * 2).every((way) =>
    fishSea(layer.ground(u + Math.cos(way) * reach, v + Math.sin(way) * reach))
  );

// How far a fish may dip under the surface as it swims (`SWIM.dip`, at most), and how much of its pitch it turns
//  through (`Swimmer`), so neither its belly nor its nose nor its tail ever touches the sea floor where the water's
//  shallow: by the shallowest of the floor under all of its body on its way, round `centre` from as far in as it
//  breathes (`SWIM.breathe`) to as far out as it's laid, or, swimming where it is, as far as it drifts. Tipped up to
//  leap it's at the surface, so its tail's as deep as its pitch tips it; dipping, its nose is as deep as its dip and
//  its pitch together, its pitch no steeper than `DIP_SLOPE` times its dip over its speed.
const swimDepth = (
  layer: Layer,
  { home: [hu, , hv], length }: { home: readonly number[]; length: number },
  [cu, cv]: readonly [number, number]
): [number, number] => {
  const out = Math.hypot(hu! - cu, hv! - cv),
    inner = Math.max(0, out * (1 - SWIM.breathe) - length / 2),
    outer = out < 1e-9 ? SWIM.drift + length / 2 : out + length / 2,
    rings = Math.max(2, Math.ceil((outer - inner) / 0.004) + 1),
    shallowest = Math.max(
      ...Array.from({ length: rings }, (_, ring) => {
        const radius = inner + ((outer - inner) * ring) / (rings - 1);

        return Array.from({ length: 24 }, (_, k) => {
          const way = (k / 24) * Math.PI * 2;

          return layer.ground(
            cu + Math.cos(way) * radius,
            cv + Math.sin(way) * radius
          );
        });
      }).flat()
    ),
    depth = Math.max(0, -shallowest - DIP_CLEAR),
    pitch = Math.min(1, depth / (LEAP.pitch * (length / 2))),
    dip = Math.min(
      SWIM.dip,
      depth / (1 + (pitch * DIP_SLOPE * length) / (2 * SWIM.speed))
    );

  return [dip, pitch];
};

// How far over the sea floor a fish keeps, all of it, as it dips and leaps.
const DIP_CLEAR = 0.006;

// How steeply a fish's dip changes, at most, for each of its depth, each second (`swimming.ts`'s `dipAt`).
const DIP_SLOPE = 2;

/**
 * A fish to swim from what an overlay lays for it (`SWIMMER_NUMBERS` numbers, the `n`th of `laid`), its chunk's
 *  corner at (`u`, `v`): where it is, as `Swimmer` has it, and its splash's first point and how many.
 */
export const swimmerFrom = (
  laid: ArrayLike<number>,
  n: number,
  [u, v]: readonly [number, number]
): { swimmer: Swimmer; splash: [number, number] } => {
  const at = (k: number) => laid[n * SWIMMER_NUMBERS + k]!;

  return {
    swimmer: {
      home: [u + at(0), at(1), v + at(2)],
      facing: at(3),
      centre: [u + at(4), v + at(5)],
      leaping: at(6) === 1,
      seed: at(9),
      shoal: at(10),
      dip: at(11),
      pitch: at(12),
    },
    splash: [at(7), at(8)],
  };
};

// Each fish laid, by its model, as `SWIMMER_NUMBERS` numbers, to swim: round its own loop (`loopOf`), where it has
//  room for one, or where it is.
const settleSwimmers = (layer: Layer): void => {
  // The loops taken so far, each as far round its middle as it reaches, so no two cross and their fish swim through
  //  one another.
  const loops: [number, number, number][] = [];

  layer.fish.forEach((fish) => {
    const loop = loopOf(layer, fish, loops),
      // With room for no loop, where it's laid: it swims where it is (`SWIM.wander`).
      centre = loop ?? [fish.home[0], fish.home[2]];

    if (loop !== null) {
      loops.push([
        ...loop,
        Math.hypot(fish.home[0] - loop[0], fish.home[2] - loop[1]) +
          fish.length / 2,
      ]);
    }

    const laid = layer.soup.swimmers.get(fish.id) ?? [];

    laid.push(
      ...fish.home,
      fish.facing,
      ...centre,
      fish.leaping ? 1 : 0,
      ...fish.splash,
      fish.seed,
      fish.shoal,
      ...swimDepth(layer, fish, centre)
    );
    layer.soup.swimmers.set(fish.id, laid);
  });
};

// A peat stack's turves, from the bottom: the special's own colour (none here), then drier and lighter by turns.
const PEAT_LAYERS: readonly (string | null)[] = [null, '#6b5034', null];

// How long a special's piece drawn by a set's model is, laid round a point as the built-in set's are, at its own size:
//  as long as the built-in set's whale (its back, 0.24 long, and its flukes past it) and fish (0.065), and the rest as
//  a crop's.
const SPECIAL_MODEL_LENGTH: {
  readonly [shape in SpecialLook['shape']]?: number;
} = { whale: 0.13 + 0.0175 + 0.12, fish: 0.065 };

/**
 * How tall a special's piece drawn by a set's model is at most, as a share of how long it's laid, so a tall thin plant
 *  (a palm, a spice's stems) is no taller beside the rest than the built-in set's are.
 */
export const SPECIAL_MODEL_TALL = 1.5;

/**
 * How many of a special's pieces a set's models lay, where it's fewer than the built-in set's: a set's log pile is a
 *  pile, not a log.
 */
export const SPECIAL_MODEL_COUNT: {
  readonly [shape in SpecialLook['shape']]?: number;
} = { logs: 2 };

/**
 * One special drawn by a set's models (`models`), round `at`, as big as `room` has space for, each copy laid as a set's
 *  plant is, turned its way and scaled from its own units: a herd's beasts side by side as the built-in set's graze,
 *  their spacing the model's own, each taking the next model; and no bigger than the built-in set's beast at its
 *  biggest, so a herd is as big beside the rest as it was. The rest laid round a ring as the built-in set's are, each
 *  as long as its piece: a whale and fish at the water's surface, the rest on the land, none in the sea.
 */
const specialModels = (
  layer: Layer,
  look: SpecialLook,
  models: SpecialModels,
  at: readonly [number, number],
  room: number,
  n: number,
  member = 0,
  herdOf = look.count
): void => {
  const { seed } = layer.place,
    { ids, across, along } = models,
    lay = (
      k: number,
      [u, v]: readonly [number, number],
      y: number,
      scale: number,
      facing: number,
      raised = 0
    ): void => {
      const id = ids[(k + member) % ids.length]!,
        laid = layer.soup.plants.get(id) ?? [];

      laid.push(u, y, v, scale, facing, 0, raised);
      layer.soup.plants.set(id, laid);
    };

  switch (look.shape) {
    case 'horse':
    case 'ox':
    case 'deer':
    case 'fox':
    case 'elephant':
    case 'seal':
    case 'bird': {
      const heading = fraction(seed, n * 31 + 17) * Math.PI * 2,
        members = herdMembers(seed, n, look.count, across, along),
        reach = herdReach(members, across, along),
        scale = Math.min(
          (beastReach(look.shape).along * 1.1) / Math.max(along, 1e-6),
          room / Math.max(reach, 1e-6),
          herdOf === look.count ? Infinity : herdBiggest(herdOf, across, along)
        ),
        cos = Math.cos(heading),
        sin = Math.sin(heading);

      members.forEach(({ side, ahead }, k) => {
        const where: [number, number] = [
            at[0] + (side * cos + ahead * sin) * scale,
            at[1] + (ahead * cos - side * sin) * scale,
          ],
          y = layer.ground(...where);

        // None stands in the sea, where its room reaches past the shore.
        if (!inTheSea(y)) {
          lay(
            k,
            where,
            y,
            scale,
            heading + (fraction(seed, n * 31 + k + 70) - 0.5) * 0.4
          );
        }
      });

      return;
    }
    default:
  }

  const afloat = isAfloat(look),
    count = Math.min(look.count, SPECIAL_MODEL_COUNT[look.shape] ?? Infinity),
    f = Math.min(1, room / (specialReach(look) ?? room)),
    // An oasis's palms round its pool's edge, as the built-in set's are.
    out = count === 1 ? 0 : (look.shape === 'oasis' ? 0.09 : 0.075) * f,
    length = (SPECIAL_MODEL_LENGTH[look.shape] ?? 0.15) * f,
    // As long as its piece, never reaching past its room from the ring, whatever its own width, and no taller than
    //  `SPECIAL_MODEL_TALL` of its length.
    scale = Math.min(
      length / Math.max(along * 2, 1e-6),
      Math.max(room - out, 0) / Math.max(Math.hypot(along, across), 1e-6),
      (length * SPECIAL_MODEL_TALL) / Math.max(models.tall ?? along * 2, 1e-6)
    );

  // An oasis's pool, the map's own, as the built-in set's, its palms round it.
  if (look.shape === 'oasis' && !inTheSea(layer.ground(...at))) {
    layer.disc(at, 0.1 * f, look.detail ?? look.colour, LIFT.detail);
  }

  const middle: [number, number] = [at[0], at[1]];

  ring(layer, count, middle, out, n).forEach(([u, v, angle], index) => {
    const y = layer.ground(u, v, afloat),
      // Every third fish leaping clear of the water, as the built-in set's do.
      leaps = look.shape === 'fish' && fishLeaps(index, member);

    if (!afloat && inTheSea(y)) {
      return;
    }

    // A whale's in the water: never laid on the land (#1935). A fish's place is in the sea already (`spreadBeasts`).
    if (look.shape === 'whale' && !fishSea(layer.ground(u, v))) {
      return;
    }

    // A fish leaping, a splash under it: its points, to take away while it swims.
    const splash = layer.soup.positions.length / 3;

    if (leaps) {
      shoalSplash(layer, [u, v], y, f);
    }

    // To swim, near the camera: a loop of its own, once there's room for it, or where it is.
    if (look.shape === 'fish') {
      layer.fish.push({
        id: ids[(index + member) % ids.length]!,
        home: [u, y, v],
        facing: -angle,
        leaping: leaps,
        splash: [splash, layer.soup.positions.length / 3 - splash],
        length,
        seed: Math.floor(fraction(seed, n * 31 + index + 90) * 0x7fffffff),
        shoal: Math.floor(fraction(seed, (n - member) * 31 + 91) * 0x7fffffff),
      });
    }

    // Fish swim round; the rest each turned its own way.
    lay(
      index,
      [u, v],
      leaps ? y + FISH_LEAP.above : y,
      scale,
      look.shape === 'fish'
        ? -angle
        : fraction(seed, n * 31 + index + 17) * Math.PI * 2,
      leaps ? FISH_LEAP.raised : 0
    );
  });
};

// The shapes a special's several pieces of are each laid apart round its square (`spreadBeasts`): its beasts and fish.
const SPREAD_SHAPES: ReadonlySet<SpecialLook['shape']> = new Set([
  'horse',
  'ox',
  'deer',
  'fox',
  'seal',
  'bird',
  'fish',
]);

/** How far from a square's middle a herd's beasts stand apart (`spreadBeasts`), of its reach, about. */
const SPREAD_OUT = 0.72;

/**
 * How each square's beasts or fish are grouped as they stand apart (`spreadBeasts`), by its seed, so no two squares
 *  look alike: in as many as `groups` groups (one to the second, no more than there are of them), each its own way
 *  round, as much as `sway` of its share of the way round off even; each group from `out[0]` to `out[1]` of
 *  `SPREAD_OUT` out (no nearer, as the middle's kept clear for a unit's stand, `STAND_CLEAR`; a beast no further than
 *  `SPREAD_OUT`, `spreadBeasts`), and each of its own
 *  as much as `scatter` of that nearer or further; the group's spread round as much as `across` (radians) for each of
 *  its own.
 */
export const SPREAD_GROUPS = {
  groups: [1, 3],
  sway: 0.35,
  out: [0.75, 1.2],
  scatter: 0.12,
  across: 0.45,
} as const;

// Where `spreadPlan`'s draws from a square's seed start, apart from the rest of this file's but crops' sowing.
const SPREAD_SEED = 20000;

/**
 * The ways round, and how far out (of `SPREAD_OUT`), the `index`th special's `count` beasts or fish are asked to
 *  stand apart on a square with `seed` (`SPREAD_GROUPS`), before each's moved as far as it must to have room: none
 *  further than `furthest`, the whole range scaled to end there.
 */
export const spreadPlan = (
  seed: number,
  index: number,
  count: number,
  furthest: number = SPREAD_GROUPS.out[1]
): [angle: number, out: number][] => {
  // Its own draws from the seed, none another's (`SPREAD_SEED`), each special's apart from the next.
  const pick = (k: number) => fraction(seed, SPREAD_SEED + index * 64 + k),
    [fewest, most] = SPREAD_GROUPS.groups,
    groups = Math.min(
      count,
      fewest + Math.floor(pick(40) * (most - fewest + 1))
    ),
    first = pick(50) * Math.PI * 2,
    // Each group's way round and how far out.
    ways = Array.from({ length: groups }, (_, g): [number, number] => [
      first +
        ((g + (pick(41 + g) - 0.5) * 2 * SPREAD_GROUPS.sway) / groups) *
          Math.PI *
          2,
      SPREAD_GROUPS.out[0] +
        (furthest / (1 + SPREAD_GROUPS.scatter) - SPREAD_GROUPS.out[0]) *
          pick(45 + g),
    ]);

  return Array.from({ length: count }, (_, k) => {
    // The `k`th goes to a group by turns, and is the `of`th of its `size`.
    const g = k % groups,
      size = Math.floor(count / groups) + (g < count % groups ? 1 : 0),
      of = Math.floor(k / groups),
      [way, out] = ways[g]!;

    return [
      way +
        (of - (size - 1) / 2) * SPREAD_GROUPS.across +
        (pick(51 + k) - 0.5) * SPREAD_GROUPS.across * 0.5,
      Math.min(
        furthest,
        out * (1 + (pick(60 + k) - 0.5) * 2 * SPREAD_GROUPS.scatter)
      ),
    ];
  });
};

/**
 * Where the `index`th special's beasts stand apart round its square, each its own place, with the room it takes, taken
 *  for them: each where its square's own plan asks (`spreadPlan`, in groups its own way round, each its own way out),
 *  or, where there's no room there, the first place with room on from it round the square (`claimFrom`), as far
 *  out, a little nearer or further, or else 0.72 out (`SPREAD_OUT`); each as big as it'd be in the herd, or a little
 *  smaller where there's less room. None, where it's one beast, or not beasts or fish, or where there's no room for
 *  them all apart, and nothing's taken, so they're laid together. Fish are never laid together, as a shoal round one middle would swim over the land wherever there
 *  isn't room apart (#1935): as many as there's room for apart, none with room for none.
 */
const spreadBeasts = (
  layer: Layer,
  look: SpecialLook,
  index: number
): [number, number, number][] | null => {
  if (look.count < 2 || !SPREAD_SHAPES.has(look.shape)) {
    return null;
  }

  const { seed } = layer.place,
    // The room one takes at its biggest: a fish its own length; a beast as big as it is in the herd at its biggest.
    biggest =
      look.shape === 'fish'
        ? specialReach({ ...look, count: 1 })!
        : (() => {
            const { across, along } = beastReach(look.shape as BeastKind);

            return (
              Math.min(1.1, herdBiggest(look.count, across, along)) *
              herdReach(herdMembers(seed, 0, 1, across, along), across, along)
            );
          })(),
    rooms = [1, 0.85, 0.7].map((share) => biggest * share),
    // A beast no further out than `SPREAD_OUT`, as only its middle's sure to be on the land, so it'd hang over the
    //  water at the edge of a strip of it; a fish, all of whose room is in the water, as far as its plan asks.
    plan = spreadPlan(
      seed,
      index,
      look.count,
      look.shape === 'fish' ? SPREAD_GROUPS.out[1] : 1
    ),
    taken = layer.taken.length,
    apart: [number, number, number][] = [];

  // A fish in the sea, all of its room, so it never swims over the land beside it (#1935); a beast on the land.
  const fits = (u: number, v: number, room: number): boolean =>
    look.shape === 'fish'
      ? roundAtSea(layer, [u, v], room + SWIM.drift + 0.005)
      : !inTheSea(layer.ground(u, v));

  for (let k = 0; k < look.count; k++) {
    // Where the plan asks, or nearest it round its square as far out as `SPREAD_OUT`, unless it asked for just that.
    const [angle, out] = plan[k]!,
      at =
        layer.claimFrom(angle, SPREAD_OUT * out, rooms, fits) ??
        (out === 1 ? null : layer.claimFrom(angle, SPREAD_OUT, rooms, fits));

    if (at === null) {
      // Not all of them. Fish as many as there's room for, each apart, never together, as a shoal round one middle
      //  would swim over the land wherever there isn't room apart (#1935); none, with room for none. Beasts none
      //  taken, so they're laid together.
      if (look.shape === 'fish') {
        continue;
      }

      layer.taken.length = taken;

      return null;
    }

    apart.push(at);
  }

  return apart;
};

// One special, standing round `at`, as big as `room` has space for, and no bigger than its own size: logs a little
//  bigger, as they're small for their room. The rest, but beasts and logs, keep their height where they've less room,
//  so they're never lower than they were. On land, none of its pieces stands in the sea, where its room reaches past a
//  shore, as no beast of a herd does.
const special = (
  layer: Layer,
  look: SpecialLook,
  at: readonly [number, number],
  room: number,
  n: number,
  models: SpecialModels | null = null,
  member = 0,
  herdOf = look.count
): void => {
  if (models !== null) {
    specialModels(layer, look, models, at, room, n, member, herdOf);

    return;
  }

  const { seed } = layer.place,
    detail = look.detail ?? look.colour,
    facing = fraction(seed, n * 31 + 17) * Math.PI * 2,
    // How much of its own size it's drawn across: each size and how far apart below is times this, but heights.
    f = Math.min(
      look.shape === 'logs' ? 1.2 : 1,
      (room - (look.shape === 'oasis' ? SPECIAL_LEAN : 0)) /
        (specialReach(look) ?? room)
    );

  switch (look.shape) {
    case 'horse':
    case 'ox':
    case 'deer':
    case 'fox':
    case 'elephant':
    case 'seal':
    case 'bird':
      herd(layer, look, look.shape, at, room, n, member, herdOf);

      return;
    case 'logs':
      // Not in the sea.
      if (!inTheSea(layer.ground(...at))) {
        logStack(layer, look, at, facing, f);
      }

      return;
    case 'rocks': {
      // A lump in the middle, bigger, and the rest round it.
      const lumps: [number, number, number][] = [
        [at[0], at[1], 1.3],
        ...ring(layer, look.count - 1, at, 0.07 * f, n).map(
          ([u, v]): [number, number, number] => [u, v, 1]
        ),
      ];

      lumps.forEach(([u, v, big], index) => {
        const y = layer.ground(u, v);

        if (!inTheSea(y)) {
          layer.solid(
            sphere,
            [u, y + 0.016 * big, v],
            [0.078 * big * f, 0.055 * big, 0.068 * big * f],
            index % 2 === 1 ? detail : look.colour,
            [0, fraction(seed, n * 31 + index + 17) * Math.PI * 2, 0]
          );
        }
      });

      return;
    }
    case 'seep': {
      // The ground it has stained; a pool in the middle, its edge bulging, with a sheen where it wells up; and the rest
      //  run out from it, each smaller than the last.
      if (inTheSea(layer.ground(...at))) {
        return;
      }

      const lobes = ring(layer, 3, at, 0.034 * f, n + 1),
        small = ring(layer, look.count, at, 0.088 * f, n);

      lobes.forEach(([u, v]) =>
        layer.disc([u, v], 0.07 * f, detail, LIFT.field)
      );
      lobes.forEach(([u, v], index) =>
        layer.disc(
          [u, v],
          (0.046 - index * 0.007) * f,
          look.colour,
          LIFT.detail
        )
      );
      small.forEach(([u, v], index) => {
        if (!inTheSea(layer.ground(u, v))) {
          layer.disc(
            [u, v],
            (0.022 - index * 0.004) * f,
            look.colour,
            LIFT.detail
          );
        }
      });
      layer.solid(
        sphere,
        [at[0], layer.ground(...at) + LIFT.detail, at[1]],
        [0.05 * f, 0.018, 0.04 * f],
        look.pale ?? look.colour,
        [0, fraction(seed, n * 31 + 18) * Math.PI * 2, 0]
      );

      return;
    }
    case 'crystals': {
      // Tall ones out of a bed of rock, the biggest in the middle, the rest leaning out round it, in two shades.
      const y = layer.ground(...at);

      if (inTheSea(y)) {
        return;
      }

      layer.solid(
        sphere,
        [at[0], y + 0.012, at[1]],
        [0.2 * f, 0.05, 0.18 * f],
        detail,
        [0, fraction(seed, n * 31 + 17) * Math.PI * 2, 0]
      );
      layer.solid(
        pyramid,
        [at[0], y + 0.125, at[1]],
        [0.08 * f, 0.24, 0.08 * f],
        look.colour,
        [0, fraction(seed, n * 31 + 18) * Math.PI * 2, 0]
      );
      ring(layer, look.count - 1, at, 0.06 * f, n).forEach(
        ([u, v, angle], index) => {
          const tall = 0.17 - (index % 3) * 0.03;

          layer.solid(
            pyramid,
            [u, y + tall / 2 + 0.01, v],
            [0.06 * f, tall, 0.06 * f],
            index % 2 === 1 ? look.colour : look.pale ?? look.colour,
            [Math.sin(angle) * 0.35, 0, -Math.cos(angle) * 0.35]
          );
        }
      );

      return;
    }
    default:
  }

  ring(
    layer,
    look.count,
    at,
    (look.shape === 'fish' ? 0.08 : 0.075) * f,
    n
  ).forEach(([u, v, angle], index) => {
    const afloat = isAfloat(look),
      y = layer.ground(u, v, afloat),
      turn = fraction(seed, n * 31 + index + 17) * Math.PI * 2;

    // An oasis's pool and palms, and a cairn, see to it themselves.
    if (
      !afloat &&
      look.shape !== 'oasis' &&
      look.shape !== 'cairn' &&
      inTheSea(y)
    ) {
      return;
    }

    switch (look.shape) {
      case 'crop':
        layer.solid(
          cylinder,
          [u, y + 0.03, v],
          [0.014 * f, 0.06, 0.014 * f],
          detail
        );
        layer.solid(
          sphere,
          [u, y + 0.08, v],
          [0.075 * f, 0.065, 0.075 * f],
          look.colour
        );
        break;
      case 'fish': {
        // Every third leaping clear of the water, a splash under it, the rest at its surface, swimming round.
        const leaps = fishLeaps(index, member);

        if (leaps) {
          shoalSplash(layer, [u, v], y, f);
        }

        layer.solid(
          sphere,
          [u, y + (leaps ? 0.01 + FISH_LEAP.above : 0.01), v],
          [0.024 * f, 0.018, 0.065 * f],
          look.colour,
          [leaps ? -FISH_LEAP.raised : 0, -angle, 0],
          'YXZ'
        );
        break;
      }
      case 'whale': {
        // Its back, its flukes, and its spout, white over it.
        const ahead = (out: number): [number, number] => [
          u + Math.sin(turn) * out * f,
          v + Math.cos(turn) * out * f,
        ];

        layer.solid(
          sphere,
          [u, y, v],
          [0.085 * f, 0.06, 0.24 * f],
          look.colour,
          [0, turn, 0]
        );
        layer.solid(
          box,
          [ahead(-0.13)[0], y + 0.02, ahead(-0.13)[1]],
          [0.095 * f, 0.007, 0.035 * f],
          look.colour,
          [0, turn, 0]
        );
        layer.solid(
          cone,
          [ahead(0.06)[0], y + 0.07, ahead(0.06)[1]],
          [0.035 * f, 0.09, 0.035 * f],
          SPOUT
        );
        layer.solid(
          sphere,
          [ahead(0.06)[0], y + 0.12, ahead(0.06)[1]],
          [0.06 * f, 0.03, 0.06 * f],
          SPOUT
        );
        break;
      }
      case 'floes': {
        // Flat slabs of all sizes, just out of the water.
        const wide = 0.8 + 0.4 * fraction(seed, n * 31 + index + 53);

        layer.solid(
          box,
          [u, y + 0.008, v],
          [0.1 * wide * f, 0.022, 0.085 * wide * f],
          index % 2 === 1 ? detail : look.colour,
          [0, turn, 0]
        );
        break;
      }
      case 'derrick':
        layer.solid(box, [u, y + 0.01, v], [0.11 * f, 0.02, 0.11 * f], detail);
        layer.solid(
          pyramid,
          [u, y + 0.13, v],
          [0.075 * f, 0.24, 0.075 * f],
          look.colour,
          [0, Math.PI / 4, 0]
        );
        break;
      case 'oasis': {
        if (index === 0 && !inTheSea(layer.ground(...at))) {
          layer.disc(at, 0.1 * f, detail, LIFT.detail);
        }

        // Its palms round the pool's edge, leaning out a little.
        const [pu, pv] = [
            at[0] + Math.cos(angle) * 0.09 * f,
            at[1] + Math.sin(angle) * 0.09 * f,
          ],
          py = layer.ground(pu, pv);

        if (inTheSea(py)) {
          break;
        }

        layer.solid(
          cylinder,
          [pu, py + 0.08, pv],
          [0.014, 0.16, 0.014],
          WOOD,
          [0.15, Math.PI / 2 - angle, 0],
          'YXZ'
        );
        layer.solid(
          cone,
          [
            pu + Math.cos(angle) * SPECIAL_LEAN,
            py + 0.165,
            pv + Math.sin(angle) * SPECIAL_LEAN,
          ],
          [0.11 * f, 0.035, 0.11 * f],
          look.colour
        );
        break;
      }
      case 'peat':
        // A stack of cut turves, each layer a little smaller, dark and light by turns, as cut peat dries.
        PEAT_LAYERS.forEach((colour, layerIndex) =>
          layer.solid(
            box,
            [u, y + 0.005 + layerIndex * 0.01, v],
            [
              (0.075 - layerIndex * 0.006) * f,
              0.01,
              (0.05 - layerIndex * 0.004) * f,
            ],
            colour ?? look.colour,
            [0, turn + (layerIndex % 2) * 0.12, 0]
          )
        );
        break;
      default:
        // A cairn: stones piled, smaller as they go up, not in the sea.
        if (inTheSea(layer.ground(...at))) {
          break;
        }

        layer.solid(
          sphere,
          [at[0], layer.ground(at[0], at[1]) + 0.018 + index * 0.027, at[1]],
          [(0.075 - index * 0.01) * f, 0.037, (0.075 - index * 0.01) * f],
          look.colour
        );
    }
  });
};

/**
 * How much room a goody hut's ruins take, as a special does (`SPECIAL_ROOMS`): about a third of the square at the most,
 *  so they're seen at play's zoom among what grows there, down to the last where there's less room, drawn to fit.
 */
export const RUIN_ROOMS = [0.2, 0.17, 0.14, 0.11, 0.08] as const;

/**
 * The glow round a ruin yet to be found (`glow.ts`): how far it reaches, of the ruin's room; its colour, how much light
 *  it adds at its middle, thinning to none at its edge; and how far over the land it lies: over all that's laid flat
 *  on it (`LIFT`, up to 0.024) and the rivers' water, and the land where it bulges between the glow's points, so they
 *  take its light rather than hiding it. Writing no depth, it hides nothing under it.
 */
export const RUIN_GLOW = {
  reach: 2.4,
  css: '#ffcf6b',
  alpha: 0.75,
  lift: 0.035,
} as const;

// How far a ruin's laid out reaches from its middle, before it's drawn to fit its room.
const RUIN_REACH = 0.17;

// A ruin's weathered stone, its shadowed courses and paving, and the moss and ivy over it.
export const RUIN_COLOURS = {
  stone: '#dcd2b8',
  worn: '#b4a88c',
  moss: '#5f7a3c',
  ivy: '#3d6a2c',
} as const;

// What grows through a ruin, by its square's terrain: a tree beside its middle (none where none would grow), what
//  grows low about its stones, and whether moss and ivy grow over them (not in a desert). None on ground where nothing
//  grows (glacier, the sea).
export const RUIN_GROWTH: {
  readonly [terrain: string]: {
    tree: Plant | null;
    low: Plant | null;
    green: boolean;
  };
} = (() => {
  const plant = (kind: PlantKind, colour: string, detail: string): Plant => ({
      kind,
      count: 1,
      size: [1, 1],
      colour,
      detail,
    }),
    oak = plant('oak', '#3b5e2c', '#4b3a28'),
    broadleaf = plant('broadleaf', '#35602f', '#4a3424'),
    bush = plant('bush', '#4e7a32', '#4e7a32');

  return {
    Grassland: { tree: oak, low: bush, green: true },
    Plains: {
      tree: broadleaf,
      low: plant('shrub', '#7a7a3a', '#6a5a36'),
      green: true,
    },
    Hills: {
      tree: oak,
      low: plant('shrub', '#5e6e36', '#5e5036'),
      green: true,
    },
    Forest: {
      tree: oak,
      low: plant('scrub', '#4e6c36', '#4e6c36'),
      green: true,
    },
    Jungle: {
      tree: plant('tropical', '#2f7330', '#5a4630'),
      low: plant('bush', '#2f6b2a', '#2f6b2a'),
      green: true,
    },
    Swamp: {
      tree: plant('deadTree', '#4a4036', '#4a4036'),
      low: plant('reeds', '#7a8a4a', '#5a6a38'),
      green: true,
    },
    Tundra: {
      tree: null,
      low: plant('scrub', '#6a6a4e', '#5a5444'),
      green: true,
    },
    Mountains: {
      tree: null,
      low: plant('scrub', '#5e6648', '#5e6648'),
      green: true,
    },
    Desert: {
      tree: null,
      low: plant('cactus', '#5a7a3e', '#5a7a3e'),
      green: false,
    },
  };
})();

/**
 * A goody hut, as the ruins of something old, in place of Civ1's huts (#1513): an L of broken walls with a round
 *  tower's stub at their corner, a row of columns before them, some fallen, a floor of paving, rubble, moss along their
 *  tops and ivy down their faces, a tree grown up beside the middle and plants about the stones. Each turned and
 *  broken by the square's seed, so no two are alike, at `at`, drawn to fit `room` (`RUIN_ROOMS`). On a slope, what
 *  stands on the ground reaches down to the lowest of it, and paving lies only where it's gentle.
 */
const ruin = (
  layer: Layer,
  at: readonly [number, number],
  room: number,
  terrain: string
): void => {
  const { seed } = layer.place,
    // Drawn to fill its room.
    s = room / RUIN_REACH,
    turn = fraction(seed, 1500) * Math.PI * 2,
    [cos, sin] = [Math.cos(turn), Math.sin(turn)],
    // A point of the ruin, `x` along it and `z` across, at its full size, on the square.
    point = (x: number, z: number): [number, number] => [
      at[0] + (x * cos - z * sin) * s,
      at[1] + (x * sin + z * cos) * s,
    ],
    // The ground under a block's corners, `x`, `z` its middle and `size` across it (along, across), turned with the
    //  ruin and `twist` more: the lowest and the highest.
    under = (
      x: number,
      z: number,
      along: number,
      across: number,
      twist: number
    ): [number, number] => {
      const [u, v] = point(x, z),
        [c, n] = [Math.cos(turn + twist), Math.sin(turn + twist)],
        [a, b] = [(along * s) / 2, (across * s) / 2],
        heights = [
          [a, b],
          [a, -b],
          [-a, b],
          [-a, -b],
        ].map(([da, db]) =>
          layer.ground(u + da! * c - db! * n, v + da! * n + db! * c)
        );

      return [Math.min(...heights), Math.max(...heights)];
    },
    // A block of stone, its middle at `x`, `z`, `size` across it (along, up, across), `size[1]` over the ground at its
    //  middle, less a little sunk, and `lift` more; turned with the ruin and `twist` more. One on the ground reaches
    //  down to the lowest of the ground under it, so none of it hangs over a slope.
    block = (
      x: number,
      z: number,
      size: readonly [number, number, number],
      css: string,
      lift = 0,
      twist = 0
    ): void => {
      const [u, v] = point(x, z),
        [w, h, d] = [size[0] * s, size[1] * s, size[2] * s],
        top = layer.ground(u, v) + h - 0.006 * s + lift * s,
        bottom =
          lift > 0
            ? top - h
            : Math.min(
                top - h,
                under(x, z, size[0], size[2], twist)[0] - 0.002
              );

      layer.solid(box, [u, (top + bottom) / 2, v], [w, top - bottom, d], css, [
        0,
        -turn - twist,
        0,
      ]);
    },
    { stone, worn, moss, ivy } = RUIN_COLOURS,
    growth = RUIN_GROWTH[terrain] ?? null,
    green = growth?.green ?? false;

  // The floor: paving, some of it gone.
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const [x, z] = [-0.075 + i * 0.05, -0.045 + j * 0.045],
        [low, high] = under(x, z, 0.046, 0.041, 0);

      // Gone, or where the ground's too steep for a slab to lie on it.
      if (fraction(seed, 1510 + i * 3 + j) < 0.3 || high - low > 0.012 * s) {
        continue;
      }

      block(x, z, [0.046, 0.008, 0.041], worn);
    }
  }

  // Its walls, an L, broken lower as they go from their corner, and gaps where they've fallen.
  (
    [
      // Along its back, then down its side.
      [-0.1, -0.075, 1, 0, 9],
      [-0.1, -0.075, 0, 1, 6],
    ] as const
  ).forEach(([x0, z0, dx, dz, pieces], wall) => {
    for (let piece = 0; piece < pieces; piece++) {
      const t = piece / pieces,
        n = 1530 + wall * 20 + piece,
        // Its moss's, its ivy's and how far its ivy hangs: numbers of their own.
        m = 1700 + wall * 20 + piece,
        height =
          (0.11 - 0.07 * t) *
          (0.75 + 0.5 * fraction(seed, n)) *
          (piece === 0 ? 1 : fraction(seed, n + 40) < 0.18 ? 0 : 1);

      if (height <= 0) {
        continue;
      }

      const x = x0 + dx * (piece + 0.5) * 0.025,
        z = z0 + dz * (piece + 0.5) * 0.025,
        [along, across] = dx === 1 ? [0.026, 0.016] : [0.016, 0.026];

      block(x, z, [along, height, across], stone);

      // Moss along its top, on some.
      if (green && fraction(seed, m) < 0.55) {
        block(
          x,
          z,
          [along + 0.004, 0.005, across + 0.004],
          moss,
          height - 0.003
        );
      }

      // Ivy down its outer face, from its top, on some.
      if (green && fraction(seed, m + 40) < 0.45) {
        const down = height * (0.4 + 0.5 * fraction(seed, m + 80)),
          [ix, iz] = [x - dz * 0.009, z - dx * 0.009],
          // From the wall's top, as the ground is at the wall's middle, not at the ivy's.
          rise =
            (layer.ground(...point(x, z)) - layer.ground(...point(ix, iz))) / s;

        block(
          ix,
          iz,
          dx === 1 ? [along, down, 0.004] : [0.004, down, across],
          ivy,
          height - down + rise
        );
      }
    }
  });

  // A round tower's stub at the walls' corner, its top broken: higher on one side.
  {
    const [u, v] = point(-0.105, -0.08),
      y = layer.ground(u, v),
      high = (0.13 + 0.05 * fraction(seed, 1590)) * s,
      // Down to the lowest of the ground round it, so it doesn't hang over a slope.
      foot = Math.min(y - 0.006 * s, footOf(layer, u, v, 0.03 * s));

    layer.solid(
      cylinder,
      [u, (y + high * 0.6 - 0.006 * s + foot) / 2, v],
      [0.06 * s, y + high * 0.6 - 0.006 * s - foot, 0.06 * s],
      stone
    );

    const [hu, hv] = point(-0.115, -0.09);

    layer.solid(
      cylinder,
      [hu, y + high * 0.6 + (high * 0.4) / 2 - 0.008 * s, hv],
      [0.035 * s, high * 0.4, 0.035 * s],
      stone
    );
    // Moss over the lower part's top, where moss grows.
    if (green) {
      layer.solid(
        cylinder,
        [u, y + high * 0.6 - 0.006 * s, v],
        [0.062 * s, 0.005 * s, 0.062 * s],
        moss
      );
    }
  }

  // A row of columns before it, broken off at heights of their own, some fallen beside where they stood.
  [-0.09, -0.05, -0.01, 0.03, 0.07].forEach((x, index) => {
    const n = 1600 + index * 4,
      fallen = index > 0 && fraction(seed, n) < 0.3,
      [u, v] = point(x, 0.075),
      y = layer.ground(u, v);

    // Its base.
    block(x, 0.075, [0.03, 0.01, 0.03], worn);

    if (fallen) {
      // Its drums lying where it fell, along the front, apart.
      [0, 1, 2].forEach((drum) => {
        const [du, dv] = point(x + 0.01 + drum * 0.019, 0.095 + drum * 0.003),
          // On the lowest of the ground under it, so it doesn't hang over a slope.
          dy = footOf(layer, du, dv, 0.01 * s);

        layer.solid(
          cylinder,
          [du, dy + 0.009 * s, dv],
          [0.018 * s, 0.019 * s, 0.018 * s],
          stone,
          [0, -turn, Math.PI / 2],
          'YXZ'
        );
      });

      return;
    }

    // From the lowest of the ground under it, up through its base, to `high` over the ground at its middle.
    const high = (0.045 + 0.06 * fraction(seed, n + 1)) * s,
      foot = footOf(layer, u, v, 0.01 * s),
      top = y + 0.002 * s + high;

    layer.solid(
      cylinder,
      [u, (foot + top) / 2, v],
      [0.02 * s, top - foot, 0.02 * s],
      stone,
      [0, -turn, 0]
    );

    // The tallest keep their capitals.
    if (high > 0.09 * s) {
      block(x, 0.075, [0.03, 0.008, 0.03], stone, 0.004 + high / s);
    }
  });

  // Rubble, fallen from the walls.
  for (let index = 0; index < 6; index++) {
    const n = 1630 + index * 3,
      size = 0.008 + 0.01 * fraction(seed, n + 2);

    block(
      -0.06 + 0.15 * fraction(seed, n),
      -0.055 + 0.15 * fraction(seed, n + 1),
      [size, size * 0.8, size * 1.2],
      index % 2 === 0 ? stone : worn,
      0,
      fraction(seed, 1820 + index) * Math.PI
    );
  }

  // What's grown up through it: a tree beside its middle, and what grows low about its stones.
  if (growth === null) {
    return;
  }

  if (growth.tree !== null) {
    const [u, v] = point(-0.05, -0.04);

    grow(
      layer,
      growth.tree,
      growth.tree.kind,
      u,
      v,
      0.6 * s,
      turn,
      fraction(seed, 1660)
    );
    layer.grown.push([u, v, growth.tree.kind]);
  }

  if (growth.low !== null) {
    (
      [
        [-0.07, 0.04],
        [0.08, -0.05],
        [0.1, 0.02],
        [-0.03, -0.11],
      ] as const
    ).forEach(([x, z], index) => {
      const [u, v] = point(x, z);

      grow(
        layer,
        growth.low!,
        growth.low!.kind,
        u,
        v,
        (0.7 + 0.3 * fraction(seed, 1670 + index)) * s,
        fraction(seed, 1680 + index) * Math.PI * 2,
        fraction(seed, 1690 + index)
      );
      layer.grown.push([u, v, growth.low!.kind]);
    });
  }
};

// How much room each plant takes, round where it stands, at its usual size.
const ROOM: { [kind in PlantKind]: number } = {
  conifer: 0.06,
  broadleaf: 0.07,
  // Its fronds, and their lean off its trunk.
  palm: 0.085,
  deadTree: 0.05,
  fir: 0.045,
  oak: 0.085,
  birch: 0.045,
  tropical: 0.09,
  banana: 0.06,
  bush: 0.035,
  shrub: 0.03,
  scrub: 0.03,
  reeds: 0.03,
  bulrush: 0.03,
  rock: 0.04,
  cactus: 0.03,
  // Crops, sown in a field's rows, which keep clear of what's there themselves (`fields`).
  wheat: 0.03,
  barley: 0.03,
  millet: 0.035,
  rice: 0.025,
  vegetables: 0.03,
  vines: 0.03,
  olive: 0.05,
  apple: 0.05,
};

/**
 * How tall each kind of plant stands at its usual size, as the built-in set's shapes below make it: a set of models
 *  draws its plants as tall.
 */
export const PLANT_HEIGHT: { readonly [kind in PlantKind]: number } = {
  conifer: 0.21,
  broadleaf: 0.175,
  palm: 0.18,
  deadTree: 0.12,
  fir: 0.24,
  oak: 0.17,
  birch: 0.2,
  tropical: 0.25,
  banana: 0.095,
  bush: 0.0425,
  shrub: 0.05,
  scrub: 0.018,
  reeds: 0.07,
  bulrush: 0.08,
  rock: 0.032,
  cactus: 0.1,
  wheat: 0.06,
  barley: 0.06,
  millet: 0.07,
  rice: 0.055,
  vegetables: 0.05,
  vines: 0.06,
  olive: 0.11,
  apple: 0.11,
};

// One plant, standing at (`u`, `v`), `s` times its usual size, turned `facing` about the vertical, with its `rank` for
//  thinning a set's (`ditherRank`).
const grow = (
  layer: Layer,
  plant: Plant,
  kind: PlantKind,
  u: number,
  v: number,
  s: number,
  facing: number,
  rank: number
): void => {
  const y = layer.ground(u, v),
    model = layer.place.plantModel?.(kind) ?? null;

  // As a set of models draws it: where it stands, as tall as the built-in set's would be, and its turn.
  if (model !== null) {
    const laid = layer.soup.plants.get(model) ?? [];

    laid.push(u, y, v, PLANT_HEIGHT[kind] * s, facing, rank, 0);
    layer.soup.plants.set(model, laid);

    return;
  }

  // Laid as the built-in set's shape, swaying in the wind unless it's too stiff to (`wind.ts`).
  if (isStill(kind)) {
    growShape(layer, plant, kind, u, y, v, s, facing);
  } else {
    layer.swayed([u, y, v], PLANT_HEIGHT[kind] * s, () =>
      growShape(layer, plant, kind, u, y, v, s, facing)
    );
  }
};

// One plant laid as the built-in set's shape for `kind`, its foot at (`u`, `y`, `v`), `s` times its usual size, turned
//  `facing` about the vertical.
const growShape = (
  layer: Layer,
  { colour, detail }: Plant,
  kind: PlantKind,
  u: number,
  y: number,
  v: number,
  s: number,
  facing: number
): void => {
  switch (kind) {
    case 'conifer':
      layer.solid(
        stem,
        [u, y + 0.025 * s, v],
        [0.016 * s, 0.05 * s, 0.016 * s],
        detail
      );
      layer.solid(
        tier,
        [u, y + 0.09 * s, v],
        [0.11 * s, 0.12 * s, 0.11 * s],
        colour
      );
      layer.solid(
        tier,
        [u, y + 0.16 * s, v],
        [0.08 * s, 0.1 * s, 0.08 * s],
        colour
      );
      break;
    case 'broadleaf':
      layer.solid(
        stem,
        [u, y + 0.04 * s, v],
        [0.018 * s, 0.08 * s, 0.018 * s],
        detail
      );
      layer.solid(
        crown,
        [u, y + 0.12 * s, v],
        [0.13 * s, 0.11 * s, 0.13 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'palm':
      layer.solid(
        stem,
        [u, y + 0.08 * s, v],
        [0.012 * s, 0.16 * s, 0.012 * s],
        detail,
        [0.12, facing, 0]
      );
      layer.solid(
        tier,
        [u + 0.01 * s, y + 0.165 * s, v],
        [0.15 * s, 0.03 * s, 0.15 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'deadTree':
      layer.solid(
        stem,
        [u, y + 0.06 * s, v],
        [0.014 * s, 0.12 * s, 0.014 * s],
        detail
      );
      layer.solid(
        box,
        [u + 0.02 * s, y + 0.09 * s, v],
        [0.006 * s, 0.05 * s, 0.006 * s],
        detail,
        [0, facing, -0.7]
      );
      break;
    case 'fir':
      // A narrow spire of three tiers.
      layer.solid(
        stem,
        [u, y + 0.03 * s, v],
        [0.014 * s, 0.06 * s, 0.014 * s],
        detail
      );
      [
        [0.08, 0.09, 0.1],
        [0.14, 0.07, 0.09],
        [0.2, 0.05, 0.08],
      ].forEach(([at, wide, tall]) =>
        layer.solid(
          tier,
          [u, y + at! * s, v],
          [wide! * s, tall! * s, wide! * s],
          colour,
          [0, facing, 0]
        )
      );
      break;
    case 'oak':
      // A thick trunk under a wide crown, and a lobe of it to one side.
      layer.solid(
        stem,
        [u, y + 0.035 * s, v],
        [0.024 * s, 0.07 * s, 0.024 * s],
        detail
      );
      layer.solid(
        crown,
        [u, y + 0.11 * s, v],
        [0.17 * s, 0.12 * s, 0.17 * s],
        colour,
        [0, facing, 0]
      );
      layer.solid(
        crown,
        [
          u + Math.cos(facing) * 0.04 * s,
          y + 0.13 * s,
          v - Math.sin(facing) * 0.04 * s,
        ],
        [0.1 * s, 0.08 * s, 0.1 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'birch':
      // A slender white trunk, its small crown high on it.
      layer.solid(
        stem,
        [u, y + 0.06 * s, v],
        [0.011 * s, 0.12 * s, 0.011 * s],
        detail
      );
      layer.solid(
        crown,
        [u, y + 0.15 * s, v],
        [0.08 * s, 0.1 * s, 0.08 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'tropical':
      // A tall trunk, its crown flat and wide over the canopy.
      layer.solid(
        stem,
        [u, y + 0.1 * s, v],
        [0.016 * s, 0.2 * s, 0.016 * s],
        detail
      );
      layer.solid(
        crown,
        [u, y + 0.22 * s, v],
        [0.18 * s, 0.06 * s, 0.18 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'banana':
      // A short stem under two sprays of broad leaves.
      layer.solid(
        stem,
        [u, y + 0.03 * s, v],
        [0.014 * s, 0.06 * s, 0.014 * s],
        detail
      );
      layer.solid(
        tier,
        [u, y + 0.07 * s, v],
        [0.12 * s, 0.04 * s, 0.12 * s],
        colour,
        [0, facing, 0]
      );
      layer.solid(
        tier,
        [u, y + 0.08 * s, v],
        [0.09 * s, 0.03 * s, 0.09 * s],
        colour,
        [0, facing + 0.6, 0]
      );
      break;
    case 'bush':
      layer.solid(
        crown,
        [u, y + 0.02 * s, v],
        [0.06 * s, 0.045 * s, 0.06 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'shrub':
      layer.solid(
        tier,
        [u, y + 0.025 * s, v],
        [0.05 * s, 0.05 * s, 0.05 * s],
        colour,
        [0, facing, 0]
      );
      layer.solid(
        tier,
        [u + 0.02 * s, y + 0.018 * s, v + 0.01 * s],
        [0.035 * s, 0.036 * s, 0.035 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'scrub':
      // A low mound, its five sides open beneath: woods' undergrowth is mostly scrub, so it's cheap.
      layer.solid(
        tier,
        [u, y + 0.009 * s, v],
        [0.05 * s, 0.018 * s, 0.05 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'reeds':
      [-1, 0, 1].forEach((lean) =>
        layer.solid(
          box,
          [u + lean * 0.008 * s, y + 0.035 * s, v],
          [0.005, 0.07 * s, 0.005],
          lean === 0 ? colour : detail,
          [0, facing, lean * 0.18]
        )
      );
      break;
    case 'bulrush':
      // Reeds, the middle two with a brown head near the top.
      [-1, 0, 1].forEach((lean) => {
        layer.solid(
          box,
          [u + lean * 0.009 * s, y + 0.04 * s, v],
          [0.004, 0.08 * s, 0.004],
          colour,
          [0, facing, lean * 0.16]
        );

        if (lean !== 1) {
          layer.solid(
            box,
            [u + lean * 0.015 * s, y + 0.066 * s, v],
            [0.008 * s, 0.022 * s, 0.008 * s],
            detail,
            [0, facing, lean * 0.16]
          );
        }
      });
      break;
    case 'wheat':
    case 'barley':
    case 'millet':
    case 'rice': {
      // A tuft of stalks, its ears its colour: five triangles, as a field holds dozens.
      const tall = PLANT_HEIGHT[kind] * s;

      layer.solid(
        tier,
        [u, y + tall / 2, v],
        [0.04 * s, tall, 0.04 * s],
        colour,
        [0, facing, 0]
      );
      break;
    }
    case 'vegetables':
      // A low leafy head.
      layer.solid(
        tier,
        [u, y + 0.025 * s, v],
        [0.05 * s, 0.05 * s, 0.05 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'vines':
      // A length of a vine row, trained along its wire, along the way it's turned: a long low mound.
      layer.solid(
        tier,
        [u, y + 0.03 * s, v],
        [0.055 * s, 0.06 * s, 0.025 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'olive':
    case 'apple':
      // A small fruit tree: a short trunk and a round crown.
      layer.solid(
        stem,
        [u, y + 0.025 * s, v],
        [0.012 * s, 0.05 * s, 0.012 * s],
        detail
      );
      layer.solid(
        crown,
        [u, y + 0.07 * s, v],
        [0.07 * s, 0.08 * s, 0.07 * s],
        colour,
        [0, facing, 0]
      );
      break;
    case 'rock':
      layer.solid(
        crown,
        [u, y + 0.012 * s, v],
        [0.07 * s, 0.04 * s, 0.06 * s],
        colour,
        [0, facing, 0]
      );
      break;
    default:
      // A cactus, and its arm.
      layer.solid(
        stem,
        [u, y + 0.05 * s, v],
        [0.018 * s, 0.1 * s, 0.018 * s],
        colour
      );
      layer.solid(
        box,
        [u + 0.015 * s, y + 0.06 * s, v],
        [0.025 * s, 0.01 * s, 0.01 * s],
        colour,
        [0, facing, 0]
      );
  }
};

/** How far each kind of plant's shape reaches round it at its usual size, which it keeps clear of what's near it. */
export { ROOM as PLANT_ROOM };

/**
 * One plant of `kind`, `s` times its usual size, laid alone on flat ground at (0, 0), turned `facing`: the built-in
 *  set's shape for it.
 */
export const plantShape = (kind: PlantKind, s = 1, facing = 0): Soup => {
  const into = soup(),
    layer = new Layer(into, {
      centre: [0, 0],
      toward: () => [0, 0],
      radius: 0.5,
      inner: 0.35,
      heightAt: () => 0,
      seed: 0,
      latitude: 0,
      outline: [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ],
      owns: () => true,
      around: [],
      period: { u: 100, v: 100 },
    });

  grow(
    layer,
    { kind, count: 1, size: [s, s], colour: '#4a7a3a', detail: '#5a4630' },
    kind,
    0,
    0,
    s,
    facing,
    0
  );

  return into;
};

// How far the point (`u`, `v`) is from the line from `a` to `b`, squared: to compare, with no root to take.
const squaredDistanceTo = (
  u: number,
  v: number,
  a: readonly [number, number],
  b: readonly [number, number]
): number => {
  const du = b[0] - a[0],
    dv = b[1] - a[1],
    length = du * du + dv * dv,
    t =
      length === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / length)
          );

  const eu = u - (a[0] + du * t),
    ev = v - (a[1] + dv * t);

  return eu * eu + ev * ev;
};

// How far the point (`u`, `v`) is from the line from `a` to `b`.
const distanceTo = (
  u: number,
  v: number,
  a: readonly [number, number],
  b: readonly [number, number]
): number => Math.sqrt(squaredDistanceTo(u, v, a, b));

/**
 * Where `path` runs nearest (`u`, `v`): how far that is from its middle line, and how wide its water is either side
 *  and its level there, by where the point falls along the line between its ends, as its channel's cut takes them
 *  (`cutBy` in `rivers.ts`), so they change smoothly as the point moves. A pond's as wide as its shore's that way
 *  round.
 */
export const riverNear = (
  { points, widths, levels, pond = null }: RiverPath,
  u: number,
  v: number
): [distance: number, width: number, level: number] => {
  const steps = points.length - 1,
    [su, sv] = points[0]!,
    [eu, ev] = points[steps]!,
    du = eu - su,
    dv = ev - sv,
    length = du * du + dv * dv,
    along =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, ((u - su) * du + (v - sv) * dv) / length)) *
          steps,
    step = Math.max(0, Math.min(steps - 1, Math.floor(along))),
    t = steps === 0 ? 0 : along - step,
    next = steps === 0 ? step : step + 1;
  // Compared squared, a root taken only of the nearest: this is asked of every point near a river.
  let squared = (u - su) * (u - su) + (v - sv) * (v - sv);

  for (let at = 0; at < steps; at++) {
    squared = Math.min(
      squared,
      squaredDistanceTo(u, v, points[at]!, points[at + 1]!)
    );
  }

  return [
    Math.sqrt(squared),
    pond === null
      ? (widths[step] ?? 0) * (1 - t) + (widths[next] ?? 0) * t
      : pondAt(pond, Math.atan2(v - sv, u - su)),
    (levels[step] ?? 0) * (1 - t) + (levels[next] ?? 0) * t,
  ];
};

// Whether (`u`, `v`) is on one of `runs`: nearer its middle than `half` either side.
const onAnother = (u: number, v: number, runs: readonly Run[]): boolean => {
  for (const { points, half = ROAD_HALF } of runs) {
    for (let at = 1; at < points.length; at++) {
      if (distanceTo(u, v, points[at - 1]!, points[at]!) < half - 1e-9) {
        return true;
      }
    }
  }

  return false;
};

// A bridge's wall at a point along it: where its inner and outer faces stand, and how high its foot, the deck and its
//  top are.
type WallAt = {
  inner: [number, number];
  outer: [number, number];
  foot: number;
  deck: number;
  top: number;
};

// Whether a bridge's wall at `middle` is on the line between it at `a` and at `b`, where it stands and how high, so one
//  length from `a` to `b` follows it as two would.
const inLine = (a: WallAt, middle: WallAt, b: WallAt): boolean => {
  const du = b.inner[0] - a.inner[0],
    dv = b.inner[1] - a.inner[1],
    length = du * du + dv * dv,
    t =
      length === 0
        ? 0
        : ((middle.inner[0] - a.inner[0]) * du +
            (middle.inner[1] - a.inner[1]) * dv) /
          length,
    off = (
      p: readonly [number, number],
      q: readonly [number, number],
      r: readonly [number, number]
    ) =>
      Math.abs((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])),
    level = (key: 'foot' | 'deck' | 'top') =>
      Math.abs(middle[key] - (a[key] + (b[key] - a[key]) * t));

  return (
    length > 0 &&
    off(a.inner, middle.inner, b.inner) < 1e-9 &&
    off(a.outer, middle.outer, b.outer) < 1e-9 &&
    level('foot') < 1e-7 &&
    level('deck') < 1e-7 &&
    level('top') < 1e-7
  );
};

// To the left of the way (`u`, `v`), as long.
const leftOf = ([u, v]: readonly [number, number]): [number, number] => [-v, u];

/**
 * A bridge's walls along each side of a road, railroad or runway (`points`, `half` either side of its middle, laid
 *  `lift` over its deck), where it's on one: from the land or the river's bed under them to `BRIDGE.parapet` over the
 *  deck. Each stands on its edge as `Layer#ribbon` lays it, `half` along `sides` either side of each point (to its
 *  left as it goes, a unit long, or longer where two halves of a road meet at an angle, so it's on both their edges;
 *  or square to the way from the point before to the one after), so it follows its bends and ends where it does, and in
 *  lengths that follow the deck. Not where they'd stand on one of `others` (the square's other roads and railroads,
 *  and what else they open for, `Layer#crossings`, each `half` either side of its line), so they open where those join
 *  or cross it: at the square's middle, where they meet, its disc's no wider than the widest of them.
 */
const bridgeWalls = (
  layer: Layer,
  points: readonly (readonly [number, number])[],
  half: number,
  lift: number,
  css: string,
  others: readonly Run[],
  given?: readonly (readonly [number, number])[]
): void => {
  // None where no river runs through the square and it can have no causeway.
  if (!layer.bridging) {
    return;
  }

  const { thick, parapet } = BRIDGE,
    colour = colourOf(css),
    // Across it at each point, to its left as it goes.
    sides =
      given ??
      points.map((point, index) => {
        const before = points[index - 1] ?? point,
          after = points[index + 1] ?? point,
          length = Math.hypot(after[0] - before[0], after[1] - before[1]);

        return length === 0
          ? ([0, 0] as const)
          : leftOf([
              (after[0] - before[0]) / length,
              (after[1] - before[1]) / length,
            ]);
      }),
    // Its points finer, no further apart than `WALL_PIECE`, each with which way's across it there, between its points'
    //  as a ribbon has it, and which way it goes.
    along: {
      at: [number, number];
      side: [number, number];
      way: [number, number];
    }[] = [];

  points.slice(1).forEach((to, index) => {
    const from = points[index]!,
      length = Math.hypot(to[0] - from[0], to[1] - from[1]),
      fromSide = sides[index]!,
      toSide = sides[index + 1]!;

    if (length === 0) {
      return;
    }

    const pieces = Math.ceil(length / WALL_PIECE),
      last = index === points.length - 2;

    for (let piece = 0; piece <= (last ? pieces : pieces - 1); piece++) {
      const t = piece / pieces;

      along.push({
        at: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t],
        side: [
          fromSide[0] + (toSide[0] - fromSide[0]) * t,
          fromSide[1] + (toSide[1] - fromSide[1]) * t,
        ],
        way: [(to[0] - from[0]) / length, (to[1] - from[1]) / length],
      });
    }
  });

  [1, -1].forEach((hand) => {
    // Each point's wall: where its inner and outer faces stand, and how high its foot, the deck and its top are.
    const walls = along.map(({ at, side }) => {
        const inner: [number, number] = [
            at[0] + side[0] * half * hand,
            at[1] + side[1] * half * hand,
          ],
          outer: [number, number] = [
            at[0] + side[0] * (half + thick) * hand,
            at[1] + side[1] * (half + thick) * hand,
          ],
          ground = layer.ground(...inner),
          deck = Math.max(ground, layer.deckAt(...inner)) + lift;

        return {
          inner,
          outer,
          foot: Math.min(ground, layer.ground(...outer)) - 0.003,
          deck,
          top: deck + parapet,
        };
      }),
      // Whether there's a wall between each point and the next: where the edge it stands on is on a bridge's deck, there
      //  and not only at the middle, as a runway's far edge needn't be; and clear of the square's other roads and
      //  railroads.
      standing = along.slice(1).map((_, index) => {
        const { inner, outer } = walls[index]!,
          next = walls[index + 1]!,
          mu = (inner[0] + next.inner[0]) / 2,
          mv = (inner[1] + next.inner[1]) / 2;

        return (
          layer.walledAt(mu, mv) &&
          // None of its corners on another road or railroad.
          !onAnother(inner[0], inner[1], others) &&
          !onAnother(outer[0], outer[1], others) &&
          !onAnother(next.inner[0], next.inner[1], others) &&
          !onAnother(next.outer[0], next.outer[1], others)
        );
      });

    // None shorter than `WALL_SHORTEST`.
    for (let from = 0; from < standing.length; ) {
      if (!standing[from]) {
        from++;

        continue;
      }

      let to = from,
        length = 0;

      while (to < standing.length && standing[to]) {
        const [au, av] = along[to]!.at,
          [bu, bv] = along[to + 1]!.at;

        length += Math.hypot(bu - au, bv - av);
        to++;
      }

      if (length < WALL_SHORTEST) {
        standing.fill(false, from, to);
      }

      from = to;
    }

    // Each run of it, from where it starts to where it stops, in as few lengths as follow it: one where it runs
    //  straight and its foot, the deck and its top rise or fall evenly.
    for (let from = 0; from < standing.length; ) {
      if (!standing[from]) {
        from++;

        continue;
      }

      let to = from;

      while (to < standing.length && standing[to]) {
        to++;
      }

      for (let start = from, at = from + 1; at <= to; at++) {
        if (at < to && inLine(walls[start]!, walls[at]!, walls[at + 1]!)) {
          continue;
        }

        const a = walls[start]!,
          b = walls[at]!,
          [su, sv] = along[start]!.side,
          out = Math.hypot(su, sv) || 1,
          outward: [number, number, number] = [
            (su / out) * hand,
            0,
            (sv / out) * hand,
          ];

        // Its outer face, from its foot; its inner face, over the deck; and its top.
        layer.face(
          [
            [a.outer[0], a.foot, a.outer[1]],
            [b.outer[0], b.foot, b.outer[1]],
            [b.outer[0], b.top, b.outer[1]],
            [a.outer[0], a.top, a.outer[1]],
          ],
          outward,
          colour
        );
        // From a hair under the deck, as the route's laid less finely than its walls where its deck bends.
        layer.face(
          [
            [a.inner[0], a.deck - BRIDGE.under, a.inner[1]],
            [b.inner[0], b.deck - BRIDGE.under, b.inner[1]],
            [b.inner[0], b.top, b.inner[1]],
            [a.inner[0], a.top, a.inner[1]],
          ],
          [-outward[0], 0, -outward[2]],
          colour
        );
        layer.face(
          [
            [a.inner[0], a.top, a.inner[1]],
            [a.outer[0], a.top, a.outer[1]],
            [b.outer[0], b.top, b.outer[1]],
            [b.inner[0], b.top, b.inner[1]],
          ],
          [0, 1, 0],
          colour
        );
        start = at;
      }

      // Its ends, facing out along it.
      (
        [
          [walls[from]!, along[from]!.way, -1],
          [walls[to]!, along[to - 1]!.way, 1],
        ] as const
      ).forEach(([{ inner, outer, foot, top }, [gu, gv], toward]) =>
        layer.face(
          [
            [inner[0], foot, inner[1]],
            [outer[0], foot, outer[1]],
            [outer[0], top, outer[1]],
            [inner[0], top, inner[1]],
          ],
          [gu * toward, 0, gv * toward],
          colour
        )
      );

      from = to;
    }
  });
};

/**
 * What lives at a pond's edge and on it (#1509): reeds and bulrushes, in `clumps` round its shore, each about `spread`
 *  across, `stalks` to a clump, from `inside` its shore in the shallows to `outside` it on the wet ground of its bed,
 *  as much as `bare` of the way round left without; and `ducks` on its water, each `duck` long, as near its shore as
 *  `fromShore` of the way out, no nearer its middle. Each clear of the square's lines and the unit's stand at its
 *  middle, and of what's taken room, on the square.
 */
export const POND_LIFE = {
  clumps: 14,
  spread: 0.035,
  stalks: [4, 7] as const,
  inside: 0.03,
  outside: 0.07,
  bare: 0.2,
  ducks: [1, 3] as const,
  duck: 0.055,
  fromShore: [0.6, 0.88] as const,
  // How far under the water's surface a set's duck sits, so its open underside, cut at its waterline, never shows.
  dip: 0.002,
  // How far reeds and ducks keep from the middle: out of the unit's stand (`STAND_REACH`), nearer than the rest keep, as
  //  they're at its water's edge and on its water.
  stand: STAND_REACH,
};

// A pond's reeds and bulrushes: as a swamp's reeds, and bulrushes with their brown heads.
const POND_REEDS: readonly Plant[] = [
  {
    kind: 'reeds',
    count: 1,
    size: [1.1, 1.5],
    colour: '#6f8a44',
    detail: '#5a7036',
  },
  {
    kind: 'bulrush',
    count: 1,
    size: [1.1, 1.4],
    colour: '#5f7a3a',
    detail: '#5a3a22',
  },
];

// Whether (`u`, `v`) on the square has `room` clear of its lines and the unit's stand at its middle, and of what's
//  taken room: as `Layer#clearance`, but on the water of its rivers' channels, as what's at a pond's edge is; `stand`
//  from the middle.
const clearOnWater = (
  layer: Layer,
  u: number,
  v: number,
  room: number,
  stand = STAND_CLEAR,
  taken: readonly (readonly [number, number, number])[] = layer.taken
): boolean => {
  const [cu, cv] = layer.place.centre;

  return (
    layer.place.owns(u, v) &&
    Math.hypot(u - cu, v - cv) >= stand + room &&
    layer.lines.every(
      ([a, b]) => distanceTo(u, v, a, b) >= LINE_CLEAR + room
    ) &&
    taken.every(([tu, tv, other]) => Math.hypot(u - tu, v - tv) >= other + room)
  );
};

// A duck on the water at (`u`, `y`, `v`), facing `facing` (its front along (sin, cos) of it): a drake's head green, a
//  duck's brown.
const duck = (
  layer: Layer,
  [u, y, v]: readonly [number, number, number],
  facing: number,
  drake: boolean
): void => {
  const model = layer.place.pondModel?.('duck') ?? null;

  // A set's: as long as the built-in set's, a little under the water's surface, as it's cut flat at its waterline and
  //  open underneath there, so its hollow never shows.
  if (model !== null) {
    const laid = layer.soup.plants.get(model.id) ?? [];

    laid.push(
      u,
      y - POND_LIFE.dip,
      v,
      POND_LIFE.duck / Math.max(model.along * 2, 1e-6),
      facing,
      0,
      0
    );
    layer.soup.plants.set(model.id, laid);

    return;
  }

  const long = POND_LIFE.duck,
    ahead = (by: number): [number, number] => [
      u + Math.sin(facing) * by,
      v + Math.cos(facing) * by,
    ],
    [hu, hv] = ahead(long * 0.42),
    [bu, bv] = ahead(long * 0.62);

  layer.solid(
    sphere,
    [u, y + long * 0.12, v],
    [long * 0.62, long * 0.4, long],
    drake ? '#7d766a' : '#8b6c4c',
    [0, facing, 0]
  );
  layer.solid(
    sphere,
    [hu, y + long * 0.42, hv],
    [long * 0.36, long * 0.36, long * 0.4],
    drake ? '#2b5a37' : '#7a5838',
    [0, facing, 0]
  );
  layer.solid(
    box,
    [bu, y + long * 0.38, bv],
    [long * 0.16, long * 0.08, long * 0.22],
    '#d8a42a',
    [0, facing, 0]
  );
};

/**
 * Lily pads on still water, on a square whose growth has them (`Growth#floating`: a swamp's pools, #1366): in
 *  `clusters` seeded about the square, as far out as its reach, `pads` to a cluster, each `size` across, as far as
 *  `spread` from its cluster's middle. Only on its own water, all of it, where the land's at least `deep` under the
 *  water's surface (at 0) at its middle, so none at its shore, and none within `fromSea` of the middle of a neighbour
 *  that's the sea (`SquareOverlay#seaward`), as its shore's the sea's; `lift` over the surface, so each is drawn over
 *  the water; and as many as `flowers` of them with a flower. Each clear of the square's lines, its rivers, the unit's
 *  stand and what has taken room, and taking its own.
 */
export const LILY_PADS = {
  clusters: 9,
  pads: [3, 7] as const,
  spread: 0.07,
  size: [0.03, 0.05] as const,
  deep: 0.01,
  lift: 0.0015,
  flowers: 0.2,
  fromSea: 0.8,
};

// A lily pad's corners and the middles of its sides, as `cylinder` has them, each a unit long from its middle, by its
//  turn round (radians): which way each is, and how far out, as the sides' middles are nearer.
const padRim = (turn: number): [number, number][] =>
  Array.from({ length: 16 }, (_, at): [number, number] => {
    const angle = (at / 16) * Math.PI * 2 + turn,
      out = at % 2 === 0 ? 1 : Math.cos(Math.PI / 8);

    return [Math.sin(angle) * out, Math.cos(angle) * out];
  });

const lilyPads = (
  layer: Layer,
  { colour, flower }: { colour: string; flower: string },
  seaward: readonly (readonly [number, number])[]
): void => {
  const seas = seaward.map((offset) => layer.place.toward(offset));

  const { centre, radius, seed, heightAt } = layer.place,
    owns = (u: number, v: number) => layer.place.owns(u, v),
    // Under the water as its mesh is drawn, and as the water's drawn over it.
    under = (u: number, v: number, depth: number) =>
      heightAt(u, v) < -depth &&
      (layer.place.waterHeightAt?.(u, v) ?? heightAt(u, v)) < -depth;

  for (let cluster = 0; cluster < LILY_PADS.clusters; cluster++) {
    const n = 2000 + cluster * 53,
      angle = fraction(seed, n) * Math.PI * 2,
      out = Math.sqrt(fraction(seed, n + 1)) * radius,
      mu = centre[0] + Math.cos(angle) * out,
      mv = centre[1] + Math.sin(angle) * out,
      pads =
        LILY_PADS.pads[0] +
        Math.floor(
          fraction(seed, n + 2) * (LILY_PADS.pads[1] - LILY_PADS.pads[0] + 1)
        );

    for (let pad = 0; pad < pads; pad++) {
      const m = n + 3 + pad * 5,
        turn = fraction(seed, m) * Math.PI * 2,
        away = Math.sqrt(fraction(seed, m + 1)) * LILY_PADS.spread,
        u = mu + Math.cos(turn) * away,
        v = mv + Math.sin(turn) * away,
        size =
          LILY_PADS.size[0] +
          fraction(seed, m + 2) * (LILY_PADS.size[1] - LILY_PADS.size[0]),
        room = size / 2,
        spin = fraction(seed, m + 3) * Math.PI * 2;

      // On its own square's water alone, not the sea's past its shore; all of it: its middle deep enough, and each of
      //  its corners and sides on the water, so none's in the mud at a pool's edge or reaches onto a neighbour, whose
      //  reeds don't see it.
      if (
        !owns(u, v) ||
        seas.some(
          ([su, sv]) => Math.hypot(u - su, v - sv) < LILY_PADS.fromSea
        ) ||
        !under(u, v, LILY_PADS.deep) ||
        padRim(spin).some(([du, dv]) => {
          const ru = u + du * room,
            rv = v + dv * room;

          return !owns(ru, rv) || !under(ru, rv, 0);
        }) ||
        !layer.hasRoom(u, v, room)
      ) {
        continue;
      }

      layer.solid(
        cylinder,
        [u, LILY_PADS.lift, v],
        [size, 0.002, size],
        colour,
        [0, spin, 0]
      );

      if (fraction(seed, m + 4) < LILY_PADS.flowers) {
        layer.solid(
          sphere,
          [u, LILY_PADS.lift + 0.004, v],
          [size * 0.35, size * 0.25, size * 0.35],
          flower,
          [0, 0, 0]
        );
      }

      layer.taken.push([u, v, room]);
    }
  }
};

// A pond's reeds and bulrushes round its shore, and its ducks (`POND_LIFE`): only the pond's own square's, round its
//  middle, each taking its room.
const pondLife = (layer: Layer): void => {
  const [cu, cv] = layer.place.centre,
    { seed } = layer.place,
    pond = (layer.place.rivers ?? []).find(
      ({ points, pond }) =>
        pond !== null &&
        pond !== undefined &&
        points.every(
          ([u, v]) => Math.abs(u - cu) < 1e-6 && Math.abs(v - cv) < 1e-6
        )
    );

  if (pond === undefined) {
    return;
  }

  const shore = pond.pond!,
    at = (angle: number, out: number): [number, number] => [
      cu + Math.cos(angle) * out,
      cv + Math.sin(angle) * out,
    ];

  for (let clump = 0; clump < POND_LIFE.clumps; clump++) {
    if (fraction(seed, clump * 7 + 400) < POND_LIFE.bare) {
      continue;
    }

    const angle =
        ((clump + (fraction(seed, clump * 7 + 401) - 0.5) * 0.6) /
          POND_LIFE.clumps) *
        Math.PI *
        2,
      [u, v] = at(
        angle,
        pondAt(shore, angle) -
          POND_LIFE.inside +
          fraction(seed, clump * 7 + 402) *
            (POND_LIFE.inside + POND_LIFE.outside)
      );

    // Each stalk where its own room's clear (a set's reeds, `roomOf`, may take more than the built-in set's), of all
    //  that was there before its clump, but not of the rest of its clump, which grows as close as reeds do; then all of
    //  them taking their room.
    const before = layer.taken.slice(),
      grown: [number, number, number][] = [],
      stalks =
        POND_LIFE.stalks[0] +
        Math.floor(
          fraction(seed, clump * 7 + 403) *
            (POND_LIFE.stalks[1] - POND_LIFE.stalks[0] + 1)
        );

    for (let stalk = 0; stalk < stalks; stalk++) {
      const n = clump * 97 + stalk * 5 + 500,
        turn = fraction(seed, n) * Math.PI * 2,
        out = Math.sqrt(fraction(seed, n + 1)) * POND_LIFE.spread,
        plant = POND_REEDS[fraction(seed, n + 2) < 0.4 ? 1 : 0]!;

      const su = u + Math.cos(turn) * out,
        sv = v + Math.sin(turn) * out,
        size =
          plant.size[0] +
          fraction(seed, n + 3) * (plant.size[1] - plant.size[0]),
        room = roomOf(layer.place, plant.kind) * size;

      if (clearOnWater(layer, su, sv, room, POND_LIFE.stand, before)) {
        grow(
          layer,
          plant,
          plant.kind,
          su,
          sv,
          size,
          fraction(seed, n + 4) * Math.PI * 2,
          fraction(seed, n + 2)
        );
        grown.push([su, sv, room]);
      }
    }

    layer.taken.push(...grown);
  }

  const ducks =
    POND_LIFE.ducks[0] +
    Math.floor(
      fraction(seed, 600) * (POND_LIFE.ducks[1] - POND_LIFE.ducks[0] + 1)
    );

  for (let each = 0, tries = 0; each < ducks && tries < ducks * 6; tries++) {
    const angle = fraction(seed, tries * 3 + 610) * Math.PI * 2,
      [lo, hi] = POND_LIFE.fromShore,
      [u, v] = at(
        angle,
        pondAt(shore, angle) *
          (lo + fraction(seed, tries * 3 + 611) * (hi - lo))
      ),
      room = POND_LIFE.duck / 2,
      // On the water, all of it.
      onWater =
        Math.hypot(u - cu, v - cv) + room <=
        pondAt(shore, Math.atan2(v - cv, u - cu));

    if (onWater && clearOnWater(layer, u, v, room, POND_LIFE.stand)) {
      duck(
        layer,
        [u, layer.waterAt(u, v) ?? layer.ground(u, v), v],
        fraction(seed, tries * 3 + 612) * Math.PI * 2,
        each % 2 === 0
      );
      layer.taken.push([u, v, room]);
      each++;
    }
  }
};

// What grows on the square, each where it has room: clear of the unit's stand at its middle, its roads, its mine, hut
//  and specials, and the plants already there.
const plants = (layer: Layer, overlay: SquareOverlay): void => {
  const growth = growthOf(overlay.terrain);

  if (growth === null) {
    return;
  }

  const { centre, radius, seed } = layer.place;

  growth.plants.forEach((plant, which) => {
    for (let index = 0; index < plant.count; index++) {
      const n = 1000 + which * 97 + index * 7,
        size =
          plant.size[0] + (plant.size[1] - plant.size[0]) * fraction(seed, n),
        kind = plant.kind,
        room = roomOf(layer.place, kind) * size;

      // A few tries for a place with room.
      for (let attempt = 0; attempt < 6; attempt++) {
        const angle = fraction(seed, n + 2 + attempt * 2) * Math.PI * 2,
          out = Math.sqrt(fraction(seed, n + 3 + attempt * 2)) * radius * 0.92,
          u = centre[0] + Math.cos(angle) * out,
          v = centre[1] + Math.sin(angle) * out;

        if (layer.hasRoom(u, v, room)) {
          // Not on a lattice: ranked by a number of its own.
          grow(layer, plant, kind, u, v, size, angle, fraction(seed, n + 50));
          layer.taken.push([u, v, room]);
          layer.grown.push([u, v, kind]);
          break;
        }
      }
    }
  });
};

// Woods (`Growth#canopy`) grow as one canopy across their squares: their trees stand at the points of a lattice laid
//  over the whole ground, each jittered about its cell, each on the square the layout says it's on, so no point is
//  planted twice or past the world's edge, and the canopy runs right across the edge between two squares. The lattice
//  repeats with the world's period, so it has no seam either. Woods are whole across a square, and across the edge to a
//  neighbour of the same woods; within `MARGIN` of the edge to other ground (or the corner), they thin to a fringe, so
//  a lone square of forest is a whole wood too. Each point has numbers of its own, for whether it's planted, what grows
//  there and how big, so a neighbour turning to woods only adds trees, away from the shore (where the land under a
//  tree can fall below the sea with it): each keeps the room it would whole, and the same lines clear (its own roads,
//  and its neighbours' that cross its corners). Their undergrowth (`Growth#undergrowth`) grows the same way, on a
//  lattice of its own.
/**
 * How far apart woods' trees' lattice points are, about, where their growth doesn't say (`Growth#spacing`): as many
 *  as fit the world's period exactly. Not a whole share of a square, so the points don't line up with squares' edges,
 *  and the fringe at an edge to other ground has points at every distance from it.
 */
export const CANOPY = 0.17;

// How far a point's jittered from its cell's middle, either way, as a share of the cell: it keeps trees apart.
const JITTER = 0.3,
  // How far in from the edge to other ground the woods thin, and the share of points planted at that edge.
  MARGIN = 0.15,
  FRINGE = 0.5,
  // How big woods' plants grow against their usual, from the fringe to where they're whole.
  GROWN = [0.9, 1.3] as const;

/**
 * Round the clearing a unit stands in: how far out from where its trees may first stand they grow smaller (`GLADE`), and
 *  how small they are there (`GLADE_SIZE`), so the tallest don't wall a unit in. What grows lower than a unit's stand
 *  is thick (`STAND_HEIGHT` on the markers, 0.03) grows in the clearing too (`GROUND_COVER`), as near the middle as
 *  `COVER_CLEAR` and its room, under the stand where a unit stands on it.
 */
export const GLADE = 0.12,
  GLADE_SIZE = 0.7,
  // How much of a tree's room its crown may reach over the clearing by: over the stand's rim (0.2 from the middle), not
  //  as far in as its figures.
  CROWN_OVER = 0.35,
  GROUND_COVER = 0.03,
  COVER_CLEAR = 0.04;

// A lattice point's own fraction, the `n`th, from where it is on the world.
const pointFraction = (i: number, j: number, n: number): number =>
  fraction(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 0x5bd1e995, n);

/** A plant of woods, and where it stands: as `woods` lays it, without laying it. */
export type LatticePlant = {
  u: number;
  v: number;
  kind: PlantKind;
  plant: Plant;
  size: number;
  // The room it keeps, as if it were as big as it grows where the woods are whole: the same however whole they are
  //  here, so a neighbour turning to woods doesn't crowd it out.
  room: number;
  facing: number;
  // Its rank for thinning a set's: the dither's for its cell (`ditherRank`).
  rank: number;
};

// The plants of a lattice about `spacing` apart over the whole ground that are on `place`: on as many of its points as
//  `share` says where the woods are whole, fewer at their fringe, each of `plants` as often as its count says, or where
//  there are `stands`, each of its stand's plants (`standAt`). Each point's numbers are its own, from the `first`th, so
//  two lattices' points don't share theirs.
const latticePlants = (
  overlay: SquareOverlay,
  place: OverlayPlace,
  spacing: number,
  share: number,
  plants: readonly Plant[],
  first: number,
  stands?: readonly Stand[]
): LatticePlant[] => {
  const { centre, outline, owns, around, period, toward, latitude } = place,
    latitudeAt = place.latitudeAt ?? (() => latitude),
    weights = (at: number) =>
      (stands ?? []).map(
        ({ weight: [equator, poles] }) => equator + (poles - equator) * at
      ),
    cellsU =
      period.u === null ? null : Math.max(1, Math.round(period.u / spacing)),
    stepU = period.u === null || cellsU === null ? spacing : period.u / cellsU,
    cellsV =
      period.v === null ? null : Math.max(1, Math.round(period.v / spacing)),
    stepV = period.v === null || cellsV === null ? spacing : period.v / cellsV,
    us = outline.map(([u]) => u),
    vs = outline.map(([, v]) => v),
    [firstI, lastI] = [
      Math.floor(Math.min(...us) / stepU) - 1,
      Math.ceil(Math.max(...us) / stepU),
    ],
    [firstJ, lastJ] = [
      Math.floor(Math.min(...vs) / stepV) - 1,
      Math.ceil(Math.max(...vs) / stepV),
    ],
    // The middles of the squares round it that aren't the same woods: other ground.
    open = around
      .filter(
        ([dx, dy]) => !overlay.woods.some(([wx, wy]) => wx === dx && wy === dy)
      )
      .map((offset) => {
        const [mu, mv] = toward(offset),
          length = Math.hypot(mu - centre[0], mv - centre[1]);

        return { mu, mv, length };
      }),
    totalOf = (each: readonly Plant[]) =>
      each.reduce((sum, { count }) => sum + count, 0),
    found: LatticePlant[] = [];

  for (let j = firstJ; j <= lastJ; j++) {
    for (let i = firstI; i <= lastI; i++) {
      // The same point at every copy of the world.
      const ci = cellsU === null ? i : ((i % cellsU) + cellsU) % cellsU,
        cj = cellsV === null ? j : ((j % cellsV) + cellsV) % cellsV,
        u =
          (i + 0.5 + (pointFraction(ci, cj, first + 0) * 2 - 1) * JITTER) *
          stepU,
        v =
          (j + 0.5 + (pointFraction(ci, cj, first + 1) * 2 - 1) * JITTER) *
          stepV;

      if (!owns(u, v)) {
        continue;
      }

      // How whole the woods are here, from 0 at the edge to other ground to 1 `MARGIN` in from it or more: how far in
      //  it is from the line halfway to each neighbour that's other ground, the nearest.
      const whole = open.reduce((least, { mu, mv, length }) => {
        const inward =
          length / 2 -
          ((u - centre[0]) * (mu - centre[0]) +
            (v - centre[1]) * (mv - centre[1])) /
            length;

        return Math.min(least, Math.max(0, inward) / MARGIN);
      }, 1);

      if (
        pointFraction(ci, cj, first + 2) >=
        (FRINGE + (1 - FRINGE) * whole) * share
      ) {
        continue;
      }

      // Which of its plants, or its stand's, as often as each's count says.
      const here =
        stands === undefined || stands.length === 0
          ? plants
          : stands[
              standAt({
                u,
                v,
                own: pointFraction(ci, cj, first + 4),
                period,
                latitudeAt,
                weights,
              })
            ]!.plants;
      let pick = pointFraction(ci, cj, first + 3) * totalOf(here),
        plant = here[0]!;

      for (const each of here) {
        plant = each;
        pick -= each.count;

        if (pick < 0) {
          break;
        }
      }

      const kind: PlantKind = plant.kind;

      const usual =
        plant.size[0] +
        (plant.size[1] - plant.size[0]) * pointFraction(ci, cj, first + 5);

      found.push({
        u,
        v,
        kind,
        plant,
        room: roomOf(place, kind) * usual * GROWN[1],
        // Bigger where the woods are whole, so their crowns meet.
        size: usual * (GROWN[0] + (GROWN[1] - GROWN[0]) * whole),
        facing: pointFraction(ci, cj, first + 6) * Math.PI * 2,
        rank: ditherRank(ci, cj, pointFraction(ci, cj, first + 7)),
      });
    }
  }

  return found;
};

/** The trees of woods on `place`, and where each stands: as `woods` lays them, without laying them. */
export const woodsPlants = (
  overlay: SquareOverlay,
  place: OverlayPlace,
  growth: Growth
): LatticePlant[] =>
  latticePlants(
    overlay,
    place,
    growth.spacing ?? CANOPY,
    1,
    growth.plants,
    0,
    growth.stands
  );

/** What grows under woods' trees on `place`, and where each stands: as `woods` lays it, without laying it. */
export const undergrowthPlants = (
  overlay: SquareOverlay,
  place: OverlayPlace,
  growth: Growth
): LatticePlant[] =>
  growth.undergrowth === undefined
    ? []
    : latticePlants(
        overlay,
        place,
        growth.undergrowth.spacing,
        growth.undergrowth.share,
        growth.undergrowth.plants,
        10
      );

// The roads between the square's neighbours that cross its corners (a diagonal road beside it), as its own lines.
const pathsPast = (layer: Layer, overlay: SquareOverlay): void => {
  const { centre, around, toward } = layer.place,
    // How far its furthest neighbour's middle is: two of its neighbours that far apart or nearer are neighbours.
    furthest = Math.max(
      ...around.map((offset) => {
        const [u, v] = toward(offset);

        return Math.hypot(u - centre[0], v - centre[1]);
      })
    ),
    paths = overlay.paths.map((offset) => toward(offset));

  // Those beside a river as they're drawn, along its bank, which may take them past the corner into the square.
  overlay.pastRoutes?.forEach((route) =>
    route.slice(1).forEach(([bu, bv], index) => {
      const [au, av] = route[index]!,
        line: [[number, number], [number, number]] = [
          [centre[0] + au, centre[1] + av],
          [centre[0] + bu, centre[1] + bv],
        ];

      layer.lines.push(line);
      layer.past.push(line);
    })
  );

  // Only those drawn, where it's said which are.
  if (overlay.pathLinks !== undefined) {
    overlay.pathLinks.forEach(([one, other]) => {
      const a = toward(one),
        b = toward(other);

      layer.lines.push([a, b]);
      layer.past.push([a, b]);
    });

    return;
  }

  paths.forEach((a, index) =>
    paths.slice(index + 1).forEach((b) => {
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= furthest + 1e-6) {
        layer.lines.push([a, b]);
        layer.past.push([a, b]);
      }
    })
  );
};

// How far the trees of woods stand from what has a glade in them, so it isn't lost among them.
const GLADE_ROUND = 0.04;

// Woods' trees, each where it has room clear of the unit's stand, the square's lines and what stands on it: not of
//  each other, as the lattice keeps them apart, and a tree can't see its neighbour's square. And clear of its `glades`,
//  the ground of what stands in them and wants to be seen (a Wonder, a holy site), by `GLADE_ROUND`.
const woods = (
  layer: Layer,
  overlay: SquareOverlay,
  growth: Growth,
  glades: readonly (readonly [number, number, number])[]
): void => {
  const { heightAt, centre } = layer.place,
    inGlade = (u: number, v: number, room: number): boolean =>
      glades.some(
        ([gu, gv, reach]) =>
          Math.hypot(u - gu, v - gv) < reach + room + GLADE_ROUND
      );

  woodsPlants(overlay, layer.place, growth).forEach(
    ({ u, v, kind, plant, size, room, facing, rank }) => {
      // Not in the water at the shore, but for reeds.
      if (kind !== 'reeds' && heightAt(u, v) < 0) {
        return;
      }

      // Its crown may reach over the clearing's edge by some of its room (`CROWN_OVER`), as it spreads over the unit.
      if (
        layer.hasRoom(u, v, room, STAND_CLEAR - room * CROWN_OVER) &&
        !inGlade(u, v, room)
      ) {
        // Smaller near the clearing about the middle, from as near as it could stand.
        const out =
          (Math.hypot(u - centre[0], v - centre[1]) -
            STAND_CLEAR -
            room * (1 - CROWN_OVER)) /
          GLADE;

        grow(
          layer,
          plant,
          kind,
          u,
          v,
          size *
            (GLADE_SIZE + (1 - GLADE_SIZE) * Math.min(1, Math.max(0, out))),
          facing,
          rank
        );
        layer.grown.push([u, v, kind]);
      }
    }
  );

  // Under the trees, and in the clearing what's lower than a unit's stand's top, which is `GROUND_COVER` over the ground
  //  at the middle, where the land may lie lower than under the plant.
  const middle = layer.ground(centre[0], centre[1]);

  undergrowthPlants(overlay, layer.place, growth).forEach(
    ({ u, v, kind, plant, size, room, facing, rank }) => {
      if (heightAt(u, v) < 0) {
        return;
      }

      const low =
        layer.ground(u, v) + PLANT_HEIGHT[kind] * size < middle + GROUND_COVER;

      if (layer.hasRoom(u, v, room, low ? COVER_CLEAR : STAND_CLEAR)) {
        grow(layer, plant, kind, u, v, size, facing, rank);
        layer.grown.push([u, v, kind]);
      }
    }
  );
};

/**
 * Lays `overlay` for the square at `place` into `soup`. What stands on it (its mine, specials, hut, plants), where and
 *  with how much room, the lines across it they keep clear of, its farm's buildings' footprints, which its fields
 *  keep clear of, and the site of a Wonder that stands on it, if one does.
 */
export const layOverlay = (
  overlay: SquareOverlay,
  place: OverlayPlace,
  soup: Soup
): {
  taken: readonly (readonly [number, number, number])[];
  lines: readonly (readonly [
    readonly [number, number],
    readonly [number, number]
  ])[];
  grown: readonly (readonly [number, number, PlantKind])[];
  farm: readonly (readonly (readonly [number, number])[])[];
  wonder?: Site;
  naturalWonder?: Site;
} => {
  const layer = new Layer(soup, place),
    { centre, radius } = place;

  // A city's lot: its sprawl, and nothing else.
  if (overlay.city !== null) {
    city(layer, overlay.city);

    return {
      taken: layer.taken,
      lines: layer.lines,
      grown: layer.grown,
      farm: [],
    };
  }

  // The lines across it, which what stands on it keeps clear of: its roads' and railroads', along their bends.
  const ways = routeWays(overlay);

  [overlay.road, overlay.railroad].forEach((route) => {
    if (route !== null && drawn(route)) {
      route.joins.forEach((offset) => {
        const half = roadHalf(place, offset, ways, junctionOn(overlay)).points;

        half
          .slice(1)
          .forEach((point, index) => layer.lines.push([half[index]!, point]));
        // A railroad's keyed apart from the roads' ways.
        layer.runs.push(
          route === overlay.road
            ? { key: wayIndex(offset), points: half, half: ROAD_HALF }
            : { key: wayIndex(offset) + 100, points: half, half: BALLAST_HALF }
        );
      });

      if (route.alone) {
        layer.lines.push([centre, centre]);
      }
    }
  });

  if (overlay.fortress) {
    const corners = fortressCorners(place);

    corners.forEach((corner, index) =>
      layer.lines.push([corner, corners[(index + 1) % 4]!])
    );
  }

  // An airbase's runway: what else stands there keeps its room clear of the line down its middle, and so of the runway.
  if (overlay.airbase) {
    const reach = radius * RUNWAY.reach;

    layer.lines.push([
      [centre[0] - reach, centre[1] + RUNWAY.south],
      [centre[0] + reach, centre[1] + RUNWAY.south],
    ]);
    layer.crossings.push({
      key: RUNWAY_KEY,
      points: [
        [centre[0] - reach, centre[1] + RUNWAY.south],
        [centre[0] + reach, centre[1] + RUNWAY.south],
      ],
      half: RUNWAY.wide / 2,
    });
  }

  if (overlay.road !== null) {
    road(layer, overlay.road, routeWays(overlay), junctionOn(overlay));
  }

  if (overlay.railroad !== null) {
    railroad(layer, overlay.railroad, routeWays(overlay), junctionOn(overlay));
  }

  // The rubble of a city destroyed there, among its roads, before anything else claims its place.
  if (overlay.rubble !== undefined) {
    rubble(layer, overlay.rubble);
  }

  // A city's lot with its town hidden: the unit standing in front of where its buildings are has its stand clear, as at
  //  the middle.
  if (overlay.front === true) {
    layer.taken.push([centre[0], centre[1] + IN_FRONT_OF_CITY, STAND_CLEAR]);
  }

  if (overlay.mine) {
    const [u, v, room] = layer.claimMost(...SPOTS.mine, MINE_ROOMS);

    mine(layer, [u, v], room, overlay.terrain);
  }

  if (overlay.fortress) {
    fortress(layer);
  }

  if (overlay.airbase) {
    airbase(layer);
  }

  // The Great Wall across it, kept clear by what's laid after it.
  greatWall(layer, overlay);
  aqueduct(layer, overlay);

  // Roads' and railroads' bridges' walls, open for an airbase's apron, now it's laid.
  layer.later.forEach((lay) => lay());

  if (overlay.pollution) {
    pollution(layer);
  }

  // Where the piers of the cities beside it with docks are (`docks.ts`), at sea or on the land beside a corner quay,
  //  kept clear as its lines are, and by the houses of the cities beside it as the roads past its corners are (#1469).
  (overlay.harbours ?? []).forEach(({ city: offset, quay, side }) => {
    const line = pierClearOf(place.toward(quay), place.toward(offset), side);

    if (line !== null) {
      layer.lines.push(line);
      layer.past.push(line);
    }
  });

  // A game's plugin's improvements (`PluginImprovements`), each the landmark it's drawn like, on a spot of its own
  //  claimed as a mine's is, clear of its roads, its mine, its piers and a unit at its middle, and kept clear of by its
  //  specials, its hut and what grows there.
  const improvedFrom = layer.taken.length;

  pluginImprovements(layer, overlay);

  // Where what stands in woods has a glade of its own (`woods`): improvements that clear their ground, and a Wonder.
  //  Each improvement claims one spot, in its looks' order.
  const looks = overlay.pluginImprovements?.looks ?? [],
    glades = layer.taken
      .slice(improvedFrom)
      .filter((_, index) => looks[index]?.clears === true);

  // A game's plugin's natural wonder, filling as much of its square as there's room for, clear of its roads, the roads
  //  past its corners (laid first here, so), its mine, its piers and a unit at its middle: what's laid after, its
  //  specials and its hut, keeps clear of it.
  let naturalSite: Site | null = null;

  if (overlay.naturalWonder !== undefined) {
    pathsPast(layer, overlay);
    naturalSite = naturalWonder(layer, overlay);
  }

  // Each special on a spot of its own, by its place among them all: those a mark brought to a Wonder's tile
  //  (`revealed`) only once the Wonder has its place, so it stays there (#2141).
  const laySpecials = (revealed: boolean): void =>
    overlay.specials.forEach(([terrain, feature], index) => {
      if ((overlay.revealed?.includes(feature) ?? false) !== revealed) {
        return;
      }

      const look = specialLook(terrain, feature),
        models = layer.place.specialModel?.(terrain, feature) ?? null,
        apart = spreadBeasts(layer, look, index);

      // A herd's beasts, or a shoal's fish, each on its own round the tile, where there's room for them all; fish as
      //  many as there's room for (`spreadBeasts`).
      if (apart !== null) {
        apart.forEach(([u, v, room], member) =>
          special(
            layer,
            { ...look, count: 1 },
            [u, v],
            room,
            (index + 1) * 10 + member + 100,
            models,
            member,
            look.count
          )
        );

        return;
      }

      // On the land, where there's land for it: one that stands on it is drawn nowhere at sea, so on a tile by the
      //  shore it would be lost (a mark's, with no badge, #2112).
      const atSea = isAfloat(look),
        [u, v, room] =
          (atSea
            ? null
            : layer.claimMost(
                ...SPOTS.special(index),
                SPECIAL_ROOMS,
                (u, v) => !inTheSea(layer.ground(u, v))
              )) ?? layer.claimMost(...SPOTS.special(index), SPECIAL_ROOMS);

      special(layer, look, [u, v], room, index + 1, models);
    });

  laySpecials(false);

  if (overlay.hut) {
    // Out of the water, as a farm's buildings are, where the shore or a river dips the land below it.
    const [u, v, room] =
      layer.claimMost(...SPOTS.hut, RUIN_ROOMS, (u, v, room) =>
        ROUND.every(
          ([du, dv]) => layer.ground(u + du * room, v + dv * room) >= 0
        )
      ) ?? layer.claimMost(...SPOTS.hut, RUIN_ROOMS);

    ruin(layer, [u, v], room, overlay.terrain);

    // A glow round it, while it's yet to be found (`glow.ts`), so the eye's caught by it among what grows round it.
    layer.haze(
      [u, v],
      room * RUIN_GLOW.reach,
      RUIN_GLOW.css,
      RUIN_GLOW.alpha,
      RUIN_GLOW.lift,
      layer.place.seed,
      'glow'
    );
  }

  // The roads past its corners, then the houses of the cities beside it clear of them and of what's claimed its place,
  //  so a city reaching it moves nothing that was there; then fields round the houses, and plants clear of them. Laid
  //  already where there's a natural wonder.
  if (overlay.naturalWonder === undefined) {
    pathsPast(layer, overlay);
  }

  // One of your cities' Wonders on its land (`wonders.ts`), clear of what's there, of the ways units walk from its
  //  middle into the cities beside it and where they stand there, and of a unit standing at its middle, its ring and a
  //  fortified unit's bank, as a city's buildings are, where it has room: no city's houses spread onto its square,
  //  nothing grows there, and fields give way to it. One at sea (`harbour`) stands in the water, as near its shore as
  //  there's room, clear of the piers and what swims there, of a ship at its middle, and of the ways ships sail off.
  const walks = walksIn(layer, overlay),
    afloat = overlay.wonder?.kind === 'harbour',
    // The way to its shore: its land neighbours' middles' sum of ways from its own, none where they cancel out.
    shore = (overlay.shore ?? []).reduce(
      ([du, dv], offset): [number, number] => {
        const [su, sv] = place.toward(offset);

        return [du + su - centre[0], dv + sv - centre[1]];
      },
      [0, 0]
    ),
    // The Great Wall's own square, where its run's more than it: its wall and gate (`greatWall`).
    wonder =
      overlay.wonder !== undefined && overlay.wall === undefined
        ? wonderSiteOn(place, {
            lines: layer.lines,
            line: LINE_CLEAR,
            lanes: walks.lanes,
            lane: WALKWAY,
            paths: walks.paths,
            path: WALK_ROOM,
            channels: layer.channels,
            taken: [
              ...layer.taken,
              ...walks.stands.map(([u, v]): [number, number, number] => [
                u,
                v,
                UNIT_ROOM,
              ]),
            ],
            // A ship's foam round it at sea, as at a city's docks.
            stand: afloat ? DOCKS.stand : UNIT_ROOM,
            ground: (u, v) => place.heightAt(u, v),
            ...(afloat
              ? {
                  afloat,
                  ...(Math.hypot(...shore) > 1e-6
                    ? { from: Math.atan2(shore[1], shore[0]) }
                    : {}),
                }
              : {}),
          })
        : null,
    standing = [wonder, naturalSite].flatMap((site) =>
      site === null ? [] : [siteFootprint(site)]
    );

  if (wonder !== null) {
    wonderPlaceholder(layer, wonder, overlay.wonder!.name, afloat);
    glades.push(layer.taken[layer.taken.length - 1]!);
  }

  laySpecials(true);

  const houses = suburbs(layer, overlay);

  // A farm's buildings among its fields, where no city's houses have spread onto it, nor a Wonder stands: clear of
  //  what's there, out of the water, as a city's houses are, where a river or the shore dips the land below it, and
  //  none where it's all wet; the fields round them.
  const farm: (readonly (readonly [number, number])[])[] = [];

  if (overlay.irrigation !== null) {
    // The fields' rows' angle, which the farm's buildings are square with.
    const angle = fieldAngle({
      centre: place.centre,
      period: place.period,
      heightAt: (u, v) => place.heightAt(u, v),
    });
    // What's claimed its place before the farm (a special, a hut, a mine), which its crops keep clear of: its rows keep
    //  clear of the farm's own buildings.
    const claims = [...layer.taken],
      claimed =
        houses.length === 0 &&
        overlay.wonder === undefined &&
        overlay.naturalWonder === undefined
          ? layer.claimMost(...SPOTS.farm, FARM_ROOMS, (u, v, room) =>
              ROUND.every(
                ([du, dv]) => layer.ground(u + du * room, v + dv * room) >= 0
              )
            )
          : null;

    if (claimed !== null) {
      const [fu, fv, room] = claimed;

      farm.push(...farmstead(layer, overlay.irrigation, [fu, fv], room, angle));
    }

    fields(
      layer,
      overlay.irrigation,
      angle,
      [...houses, ...farm, ...standing],
      overlay.terrain,
      claims,
      // Where a Wonder or a natural wonder stands, the ways units walk off its square, which it keeps clear of too.
      overlay.wonder === undefined && overlay.naturalWonder === undefined
        ? { lanes: [], stands: [], paths: [] }
        : walks,
      overlay.fields ?? [],
      overlay.watered ?? [],
      overlay.alike ?? []
    );
  }

  // Its pond's reeds and bulrushes and ducks, clear of all that's there, and what grows there clear of them.
  pondLife(layer);

  // What grows there, but not on cleared ground: fields, a fortress, an airbase, a Wonder's tile. Woods as one canopy
  //  across their tiles, with glades in it for what stands there; the rest about the tile's middle.
  const growth = growthOf(overlay.terrain);

  if (
    growth !== null &&
    overlay.vegetation &&
    overlay.irrigation === null &&
    !overlay.fortress &&
    !overlay.airbase &&
    (!looks.some(({ clears }) => clears) || growth.canopy !== undefined)
  ) {
    // What floats on its water first, so what grows in the shallows keeps clear of it.
    if (growth.floating !== undefined) {
      lilyPads(layer, growth.floating, overlay.seaward ?? []);
    }

    if (growth.canopy !== undefined) {
      woods(layer, overlay, growth, glades);
    } else {
      plants(layer, overlay);
    }
  }

  // Once all that's laid has taken its room, where its fish swim.
  settleSwimmers(layer);

  return {
    taken: layer.taken,
    lines: layer.lines,
    grown: layer.grown,
    farm,
    ...(wonder === null ? {} : { wonder }),
    ...(naturalSite === null ? {} : { naturalWonder: naturalSite }),
  };
};

/** The overlay of a chunk whose corner is at (`u`, `v`): each of its squares' laid together, relative to the corner. */
export const overlayMesh = (
  u: number,
  v: number,
  squares: readonly { overlay: SquareOverlay; place: OverlayPlace }[]
): OverlayMesh => {
  const laid = soup();

  squares.forEach(({ overlay, place }) => layOverlay(overlay, place, laid));

  return meshOf(u, v, laid);
};

/**
 * Where each point's plant's foot is, relative to a chunk's corner at (`u`, `v`), how far above it the point is, and
 *  how tall the plant is, four numbers a point, from the runs laid as plants that sway (`Soup#swaying`); all 0 for the
 *  rest.
 */
export const swayOf = (laid: Soup, u: number, v: number): Float32Array => {
  const sway = new Float32Array((laid.positions.length / 3) * 4);

  for (let run = 0; run < laid.swaying.length; run += 6) {
    const [from, to, fu, fy, fv, tall] = laid.swaying.slice(run, run + 6) as [
      number,
      number,
      number,
      number,
      number,
      number
    ];

    for (let point = from; point < to; point++) {
      sway[point * 4] = fu - u;
      sway[point * 4 + 1] = fv - v;
      sway[point * 4 + 2] = laid.positions[point * 3 + 1]! - fy;
      sway[point * 4 + 3] = tall;
    }
  }

  return sway;
};

/**
 * Where each point of a building is on its own walls or roof, four numbers a point (`OverlayMesh#facade`), from those
 *  laid as one (`Soup#facades`); all 0 for the rest.
 */
export const facadeOf = (laid: Soup): Float32Array => {
  const facade = new Float32Array((laid.positions.length / 3) * 4);

  for (let at = 0; at < laid.facades.length; at += 5) {
    const point = laid.facades[at]!;

    facade[point * 4] = laid.facades[at + 1]!;
    facade[point * 4 + 1] = laid.facades[at + 2]!;
    facade[point * 4 + 2] = laid.facades[at + 3]!;
    facade[point * 4 + 3] = laid.facades[at + 4]!;
  }

  return facade;
};

/**
 * Where each point of a building's walls or roof, laid from `first` on, is on them (`Soup#facades`, `Facade`): how far
 *  along and how far up, so a pattern runs along each face and its courses lie level. Round, by how far round its
 *  middle it is from its front, either way, so it has no seam. Walls, along each face as it stands, from its corners.
 *  A roof, each triangle its own way: along its level edge, the eaves on a slope. And on a level face, a flat roof's
 *  top or a box of walls' (a temple's step, a terrace), across and along it, square to its edges.
 */
export const facadeOn = (
  soup: Soup,
  first: number,
  shape: ArrayLike<number>,
  size: readonly [number, number, number],
  facade: Facade
): void => {
  const from = facade.from ?? 0,
    radius = size[0] * 0.5,
    p = soup.positions;

  for (let corner = 0; corner < shape.length / 3; corner += 3) {
    const points = [first + corner, first + corner + 1, first + corner + 2],
      [a, b, c] = points.map((point) => [
        p[point * 3]!,
        p[point * 3 + 1]!,
        p[point * 3 + 2]!,
      ]) as [number[], number[], number[]],
      // The face's normal, not normalised: its level part, and how level it is.
      ux = b[0]! - a[0]!,
      uy = b[1]! - a[1]!,
      uz = b[2]! - a[2]!,
      vx = c[0]! - a[0]!,
      vy = c[1]! - a[1]!,
      vz = c[2]! - a[2]!,
      nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx,
      level = Math.hypot(nx, nz),
      flat = Math.abs(ny) > level * 4,
      // Its level edge's way: square to its normal, across the ground.
      ex = level === 0 ? 1 : nz / level,
      ez = level === 0 ? 0 : -nx / level;
    points.forEach((point, at) => {
      const [x, y, z] = [a, b, c][at]!,
        lx = shape[(corner + at) * 3]!,
        lz = shape[(corner + at) * 3 + 2]!;
      let along: number, up: number;

      if (facade.round) {
        // How far round from its front either way, so it meets itself at its back with no seam, mirrored there and at
        //  its front. A hut's roof's peak's a hair across (`hutRoof`), so each of its triangles' points is as far round
        //  as the slope under it, and its joints run straight down it.
        along = Math.abs(Math.atan2(lz, lx)) * radius;
        up = y! - facade.base;
      } else if (flat) {
        // A level face, a flat roof's top or the top of a box of walls: across it and along it, square to its edges, so
        //  its pattern lies across it, not all on one of its courses' lines.
        along = lx * size[0];
        up = lz * size[2];
      } else if (!facade.roof) {
        // Walls: along a box's faces as it stands, before it's turned, each face's own way, so its windows and frame
        //  are placed from its corners, where two faces meet.
        along = lx * size[0] + lz * size[2];
        up = y! - facade.base;
      } else {
        along = x! * ex + z! * ez;
        up = y! - facade.base;
      }

      soup.facades.push(point, from + along, up, facade.style, facade.storey);
    });
  }
};

/** Which way each point's field's rows run, two numbers a point, from the runs laid as rows (`Soup#grained`). */
export const grainOf = (laid: Soup): Float32Array => {
  const grain = new Float32Array((laid.positions.length / 3) * 2);

  for (let run = 0; run < laid.grained.length; run += 4) {
    const [from, to, east, south] = laid.grained.slice(run, run + 4) as [
      number,
      number,
      number,
      number
    ];

    for (let point = from; point < to; point++) {
      grain[point * 2] = east;
      grain[point * 2 + 1] = south;
    }
  }

  return grain;
};

/**
 * Where a chunk's corner at (`u`, `v`) is in each of its points' fields' texture, which way their rows run (`grain`,
 *  from `grainOf`): how far along them and across them, from the world's corner, in a tile of it (`FIELD_TILE`). None
 *  for a point not of a field's rows.
 */
export const grainShiftOf = (
  grain: Float32Array,
  u: number,
  v: number
): Float32Array => {
  const shift = new Float32Array(grain.length),
    // Kept within a tile, as the texture repeats, so it's as exact as the chunk's own co-ordinates.
    within = (distance: number) =>
      distance - Math.floor(distance / FIELD_TILE) * FIELD_TILE;

  for (let at = 0; at < grain.length; at += 2) {
    const east = grain[at]!,
      south = grain[at + 1]!;

    if (east !== 0 || south !== 0) {
      shift[at] = within(u * east + v * south);
      shift[at + 1] = within(v * east - u * south);
    }
  }

  return shift;
};

/** The overlay of a chunk whose corner is at (`u`, `v`), from what's been laid into `laid`, relative to the corner. */
export const meshOf = (u: number, v: number, laid: Soup): OverlayMesh => {
  const positions = new Float32Array(laid.positions),
    grain = grainOf(laid);

  for (let point = 0; point < positions.length; point += 3) {
    positions[point] = positions[point]! - u;
    positions[point + 2] = positions[point + 2]! - v;
  }

  // The haze's and the smoke's points, relative to the corner too.
  const relative = (points: number[]): Float32Array => {
    const moved = new Float32Array(points);

    for (let point = 0; point < moved.length; point += 3) {
      moved[point] = moved[point]! - u;
      moved[point + 2] = moved[point + 2]! - v;
    }

    return moved;
  };

  return {
    u,
    v,
    positions,
    normals: new Float32Array(laid.normals),
    colours: new Float32Array(laid.colours),
    grain,
    grainShift: grainShiftOf(grain, u, v),
    sway: swayOf(laid, u, v),
    facade: facadeOf(laid),
    water:
      laid.water.indices.length === 0
        ? null
        : {
            positions: relative(laid.water.positions),
            indices: new Uint32Array(laid.water.indices),
            foam: new Float32Array(laid.water.foam),
            deep: new Float32Array(laid.water.deep),
            toSea: new Float32Array(laid.water.toSea),
            land: new Float32Array(laid.water.land),
            flow: new Float32Array(laid.water.flow),
          },
    haze: {
      positions: relative(laid.haze.positions),
      colours: new Float32Array(laid.haze.colours),
    },
    glow: {
      positions: relative(laid.glow.positions),
      colours: new Float32Array(laid.glow.colours),
    },
    smoke: {
      positions: relative(laid.smoke.positions),
      colours: new Float32Array(laid.smoke.colours),
    },
    fire: {
      positions: relative(laid.fire.positions),
      colours: new Float32Array(laid.fire.colours),
    },
    plants: Object.fromEntries(
      [...laid.plants].map(([model, numbers]) => {
        const at = new Float32Array(numbers);

        for (let n = 0; n < at.length; n += PLANT_NUMBERS) {
          at[n] = at[n]! - u;
          at[n + 2] = at[n + 2]! - v;
        }

        return [model, at];
      })
    ),
    // Relative to the corner as the plants are, so each is where its plant's drawn.
    swimmers: Object.fromEntries(
      [...laid.swimmers].map(([model, numbers]) => {
        const at = new Float32Array(numbers);

        for (let n = 0; n < at.length; n += SWIMMER_NUMBERS) {
          at[n] = at[n]! - u;
          at[n + 2] = at[n + 2]! - v;
          at[n + 4] = at[n + 4]! - u;
          at[n + 5] = at[n + 5]! - v;
        }

        return [model, at];
      })
    ),
  };
};

export default overlayMesh;
