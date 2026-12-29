// What three.js draws (docs/3d-renderer.md §9): the land under a sky, lit by the sun and the sky's light, with haze into
//  the distance. Kept apart from the view, which tests stand a stage of their own in for: a test has no GPU to draw
//  with.
//
// The land comes in chunks (`terrain/chunks.ts`), each drawn at every copy of the world the camera can see (§3.1), so
//  the land carries on past the world's seam whichever way it looks. The sea's surface lies over it (`water.ts`). The
//  camera is an orbit (`camera/orbit.ts`): the view says where it is, and the haze, how far it sees, and the sun's
//  shadows are drawn over what it sees (`shadowFit.ts`).

import {
  ACESFilmicToneMapping,
  AgXToneMapping,
  PCFShadowMap,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  FrontSide,
  Frustum,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  GreaterDepth,
  NotEqualStencilFunc,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PerspectiveCamera,
  Plane,
  Quaternion,
  SRGBColorSpace,
  Scene,
  SkinnedMesh,
  Sphere,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { Memory, memoryOf } from './memory';
import { ChunkMesh, coarseSeen } from './terrain/chunks';
import { Puffs, shapePuff } from './billows';
import landMaterial from './landMaterial';
import { glowMaterial } from './glow';
import makeOverlayMaterial from './overlayMaterial';
import { packed, swaying } from './overlay/packed';
import { blow, isStill, leanInstances, windUniforms } from './wind';
import { HighlightMesh } from './highlight';
import type { BorderMesh } from './borders';
import { NameMesh, sheetCells, sheetUvs } from './landmarkNames';
import { nameSheet } from './nameSheet';
import { Tone, litColours } from './battleLights';
import { WORKED_LIGHT } from './workedSquares';
import gridMaterial from './grid';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import riverMaterial, { RIVER_WATER, flowRivers } from './riverMaterial';
import {
  ALOFT_PART,
  BADGES,
  OVER_NAMES,
  FIGURES_PART,
  FIRES_FROM,
  Faded,
  MarkerKit,
  RIG_FIGURE,
  UNIT_PART,
  drawMarker,
  fade,
  markerFigures,
  unfade,
  unfaded,
} from './markers/drawMarker';
import { TileMarker } from './markers/markerFor';
import { beastsLaid, idleChanges } from './idling';
import boundClips from './markers/rigBounds';
import unitUnder, { blinkAs, blinkFigures } from './markers/pickUnit';
import {
  OverlayMesh,
  PLANT_NUMBERS,
  SUN_FROM,
  SWIMMER_NUMBERS,
  swimmerFrom,
  WonderModel,
} from './overlay/overlayMesh';
import {
  PLANTS_THIN_LEAST,
  plantMatrices,
  plantMatrix,
  plantsKept,
} from './overlay/thinning';
import {
  SWIM_FOAM,
  SWIM_REACH,
  Swimmer,
  ringShape,
  swimPose,
  swimRings,
  swimTrails,
} from './swimming';
import { FoamShape, wakeShape } from './wakes';
import { foamMaterial } from './foamMaterial';
import { FIELD_OF_VIEW, Orbit, eye, sightFor } from './camera/orbit';
import Water, {
  AFLOAT_ORDER,
  Clouds,
  BORDER_ORDER,
  FOAM_ORDER,
  GRID_ORDER,
  Ground,
  HIGHLIGHT_ORDER,
  NAME_ORDER,
  SHALLOW,
  FIRE_ORDER,
  FIRE_DEPTH_ORDER,
  SMOG_ORDER,
  SMOKE_ORDER,
} from './water';
import { AfloatLakes, afloatMaterial, afloatSpecials } from './afloat';
import YieldIcons from './yieldIcons';
import type { YieldDrawing } from '@civ-clone/ui-map/MapView3DFactory';
import shadowSides, {
  heightsOf,
  shadeReach,
  modelSeen,
  shadowSeen,
  steadySides,
  widenedBy,
} from './shadowFit';
import Badges from './markers/badges';
import MarkerInstances, { gatherCopies } from './markers/instances';
import {
  fireMaterial,
  fireReach,
  plumeNoise,
  plumeReach,
  smokeMaterial,
} from './plume';
import { YieldMesh } from './yields';
import {
  LoadedModel,
  LoadedRig,
  ModelPart,
  loadModels,
  modelKey,
  rigPart,
} from './models/loadModels';
import { ClipRole, ShotKind } from './models/modelSet';
import {
  ClipBefore,
  ClipUnder,
  Playing,
  RigFacts,
  IDLE_SPREAD,
  idlePhase,
  poseFigures,
  rigFacts,
} from './markers/clips';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

// How long what the map takes of the card's memory stands before it's reckoned again, in ms.
const MEMORY_EVERY = 1000;

/**
 * `attribute`, its numbers let go of once the graphics card has them: nothing reads them after, and it's never
 *  given again. An empty array of its kind is left, so what it takes on the card can still be reckoned (`memoryOf`).
 */
export const onCard = (attribute: BufferAttribute): BufferAttribute =>
  attribute.onUpload(function (this: BufferAttribute) {
    this.array = new (this.array.constructor as new (
      length: number
    ) => BufferAttribute['array'])(0);
  });

/**
 * What's laid on the land given to `geometry` as the card's to have it (`overlay/packed.ts`), but where its points
 *  are; and as given. Each is let go of once the card has it (`onCard`), as the mesh's own numbers are kept to give
 *  it again (`Land`): so it's given afresh, from those, where the card's lost what it had (`webglcontextrestored`).
 */
export const giveOverlay = (
  geometry: BufferGeometry,
  mesh: Parameters<typeof packed>[0]
): ReturnType<typeof packed> => {
  const given = packed(mesh);

  geometry.setAttribute(
    'normal',
    onCard(new BufferAttribute(given.normals, 3, true))
  );
  geometry.setAttribute(
    'color',
    onCard(new BufferAttribute(given.colours, 3, true))
  );
  geometry.setAttribute('detail', onCard(new BufferAttribute(given.detail, 4)));
  geometry.setAttribute(
    'detailKind',
    onCard(new BufferAttribute(given.kinds, 1))
  );

  return given;
};

/** What the stage has drawn, for the debug overlay. */
export type StageStats = {
  drawCalls: number;
  triangles: number;
  geometries: number;
  /** How much of the graphics card's memory it takes, about (`memoryOf`), reckoned again a second on at the soonest. */
  memory: Memory;
};

/** Draws the scene on a canvas. */
export interface Stage {
  render(): void;
  /** Whether units stand on bases from now on: markers drawn after are drawn so (`MarkerKit#bases`). */
  setUnitBases?(shown: boolean): void;
  /** The canvas's box in the page's px, and how many of the screen's pixels one is. */
  resize(width: number, height: number, pixelRatio: number): void;
  /** The land's chunk `i` across and `j` down, drawn at every copy of the world: one drawn before is replaced. */
  setChunk(i: number, j: number, mesh: ChunkMesh): void;
  /**
   * The cloud over squares seen since their chunks were laid cleared as far as it has `now`, in seconds, over `seconds`
   *  (§4.5, `Water#clear`): says whether any is still clearing, so another frame is to be drawn.
   */
  clearCloud?(now: number, seconds: number): boolean;
  /**
   * What's laid on the land of chunk `i` across and `j` down (roads, fields, specials, huts), drawn at every copy of
   *  the world as the land is: one laid before is replaced, and nothing takes it away.
   */
  setOverlay(i: number, j: number, mesh: OverlayMesh | null): void;
  /** Whether the grid's lines are drawn over the land (`grid.ts`), as the player's chosen: they're not, as it comes. */
  showGrid?(shown: boolean): void;
  /**
   * How much is drawn (`quality.ts`): the sun's shadow map, so many texels across, or none for no shadows; the share of
   *  the plants a set's models draw that's drawn at the most; and whether the plants sway in the wind (`blowPlants`).
   */
  quality?(quality: { shadowMap: number; plants: number; wind: boolean }): void;
  /**
   * How the colours are drawn (§9.3, `TONES`): as the art was made, with a film's contrast, or softer. Each material's
   *  shader is made again for it as it's next drawn, by three.js.
   */
  colours?(colours: 'neutral' | 'filmic' | 'soft'): void;
  /**
   * What's marked on the square `key` (`x,y`), standing at `at` (`u`, height, `v`), drawn at every copy of the world:
   *  one marked before is replaced, and nothing takes it away.
   */
  setMarker(
    key: string,
    at: readonly [number, number, number],
    marker: TileMarker | null
  ): void;
  /**
   * Whether the figures of the unit marked on the square `key` are shown, as the unit awaiting orders blinks (§6.3): its
   *  flag and the pointer over it stay, and its stand where it's drawn with a model. Marked again, it's shown till told
   *  otherwise.
   */
  showFigures?(key: string, shown: boolean): void;
  /**
   * The square (`x,y`) whose unit's drawn under the point `ndc` on the screen (from -1 to 1 across, and up), as the
   *  camera last drew it, the nearest to it where several are; or nothing (`markers/pickUnit.ts`). A stage that can't
   *  say leaves the view to pick the ground.
   */
  unitAt?(ndc: readonly [number, number], within?: number): string | null;
  /**
   * A walk under way (`id`, `walks.ts`), drawn as `marker`, its units alone with no city: one drawn before for it is
   *  replaced, and `null` takes it away.
   */
  setWalker(id: string, marker: TileMarker | null): void;
  /**
   * Where the walker `id` is now (`u`, height, `v`, on the world's own copy) and the way its figures face, drawn there at
   *  every copy of the world in sight; and, for an aircraft, how high it's flown off its stand, which stays there, or,
   *  flying over what it attacks as a bomber does, how far it's flown from it each way (`u`, height, `v`).
   */
  placeWalker(
    id: string,
    at: readonly [number, number, number],
    facing: number,
    aloft?: number | readonly [number, number, number]
  ): void;
  /**
   * How solid the walker `id` is drawn, from 1 down to gone at 0, as a unit falling in battle fades (`battles.ts`): with
   *  materials of its own, so no other marker fades with it. Drawn again for it (`setWalker`), it's solid.
   */
  fadeWalker(id: string, opacity: number): void;
  /**
   * The walker `id`'s figures, where its unit's drawn with a model that has a rigged copy, posed as `role`'s clip has
   *  them `seconds` in (plan 2.2, `clips.ts`), each playing `before` till its own time in it comes, where it's given,
   *  and blended with `under` as far as it says: or, for none, standing as the model does.
   */
  poseWalker?(
    id: string,
    role: ClipRole | null,
    seconds: number,
    before?: ClipBefore,
    under?: ClipUnder
  ): void;
  /**
   * The units marked on the squares `keys` (`x,y`) idling (plan 2.2), drawn with their models' rigged copies, each posed
   *  as its idle clip has it `seconds` in, each stack its own way into it (`idlePhase`); every other marker drawn as it
   *  stands. One whose model has no idle clip, or fading, is left as it is, and only a few start idling at a time
   *  (`idleChanges`), the rest the next. Says whether any idles, or is still to start: if so, it's to be asked again on the next frame.
   */
  idle?(keys: ReadonlySet<string>, seconds: number): boolean;
  /**
   * The beasts drawn on specials by sets' models that can idle, each where it stands on the land, by a key of its own
   *  that's the same while it stands there however often its chunk's laid again: those whose models have a rigged
   *  copy with an idle clip.
   */
  idleBeasts?(): Map<string, [number, number]>;
  /**
   * The beasts `keys` (`idleBeasts`) idling, each drawn with its model's rigged copy in place of its model, `seconds`
   *  in by the clock: standing as its model does for a while of its own (`BEAST_STAGGER`), then playing its idle clip
   *  from its start, where it stands so too; every other standing as its model does. Only a few start at a time (`IDLE_SWAPS`), the rest the next. Says whether any idles, or is still
   *  to start: if so, it's to be asked again on the next frame.
   */
  idleSpecials?(keys: ReadonlySet<string>, seconds: number): boolean;
  /**
   * The rivers' water flowing (`riverMaterial.ts`, `FLOW`), as it has by `seconds` in by the clock; or, not `moving`,
   *  still, as it's drawn with less motion asked for.
   */
  flowRivers?(seconds: number, moving: boolean): void;
  /**
   * The sea's waves and surf moving (`water.ts`, `SEA_WAVES`, `SURF`), as they have by `seconds` in by the clock; or,
   *  not `moving`, still, as they're drawn with less motion asked for.
   */
  moveSea?(seconds: number, moving: boolean): void;
  /**
   * The plants swaying in the wind (`wind.ts`), as it's blown by `seconds` in by the clock; or, not `moving`, leaning
   *  still, as they're drawn with less motion asked for.
   */
  blowPlants?(seconds: number, moving: boolean): void;
  /**
   * Whether any plants that sway in the wind, a ruin's glow or a rioting city's flames were in sight when the map was
   *  last drawn, so another frame is to be drawn for them, near enough. With no wind (`quality`), not the plants.
   */
  plantsInSight?(): boolean;
  /**
   * The fish drawn on specials by sets' models that swim near the camera (`swimming.ts`), each where it's laid, by its
   *  key (as `idleBeasts`'): those with room to.
   */
  swimmers?(): Map<string, [number, number]>;
  /**
   * The fish `keys` (`swimmers`) swimming, `seconds` in by the clock, each from where it's laid when it began, its
   *  splash under it taken away while it swims; every other as it's laid, its splash back. Says whether any swims, so
   *  it's to be asked again on the next frame.
   */
  swim?(keys: ReadonlySet<string>, seconds: number): boolean;
  /**
   * What the unit `marker` marks plays where it's drawn with its model's rigged copy (`RigFacts`), as a battle's paced
   *  for it (`clipPace`): nothing where its model has none, or isn't loaded.
   */
  rigFacts?(marker: TileMarker): RigFacts | null;
  /**
   * Where the node `joint` of the walker `id`'s figure `figure` is, as it's posed now (`u`, height, `v`, on the world's
   *  own copy), as a shot leaves it (`shots.ts`): nothing where it isn't drawn with a rigged copy that has it.
   */
  jointAt?(
    id: string,
    figure: number,
    joint: string
  ): [number, number, number] | null;
  /**
   * Where shot `index` of what the walker `id` fires as it's drawn leaves it, as it's turned and placed now (`u`,
   *  height, `v`, on the world's own copy; `muzzleOf`): nothing where it's not drawn.
   */
  muzzleAt?(id: string, index: number): [number, number, number] | null;
  /**
   * A shot (`id`, `shots.ts`) in flight at `at` (`u`, height, `v`, on the world's own copy), `through` its flight from 0
   *  to 1, drawn at every copy of the world in sight as its `kind` is: a bottle alight, tumbling; an arrow, or a
   *  bullet's streak, pointing the way it's `heading` (one long); a shell, a ball; a stone, tumbling. `null` takes it
   *  away.
   */
  shot?(
    id: string,
    at: readonly [number, number, number] | null,
    through?: number,
    kind?: ShotKind,
    heading?: readonly [number, number, number]
  ): void;
  /**
   * How solid the unit marked on the square `key` is drawn, from 0 to 1, as a unit arriving with no move fades in
   *  (`fades.ts`): its city stays solid, and no other marker fades with it. Marked again (`setMarker`), it's solid.
   */
  fadeMarker(key: string, opacity: number): void;
  /**
   * A puff of smoke (`id`, `billows.ts`) where a unit fell in battle, or a shot left a muzzle or landed, bursting
   *  from `at` (`u`, height, `v`, on the world's own copy), `through` its time from 0 to 1, `size` times a fallen
   *  unit's, and, where it `flashes`, alight at its start, a muzzle's or a shell's burst; drawn at every copy of the
   *  world in sight. `null` takes it away.
   */
  puff(
    id: string,
    at: readonly [number, number, number] | null,
    through?: number,
    size?: number,
    flashes?: boolean
  ): void;
  /**
   * A ship's wake (`id`, `wakes.ts`): the foam `shape` says (`wakeShape`), from `at` (`u`, height, `v`, on the world's
   *  own copy), drawn at every copy of the world in sight; what was drawn before for it is replaced, and `null` takes it
   *  away.
   */
  wake(
    id: string,
    at: readonly [number, number, number] | null,
    shape?: FoamShape
  ): void;
  /** What each square yields (`y`), drawn at every copy of the world in sight: what was drawn before is replaced. */
  setYields(mesh: YieldMesh | null): void;
  /**
   * The square under the pointer lit (`highlight.ts`), at every copy of the world in sight, or none: what was lit
   *  before goes.
   */
  setHighlight(mesh: HighlightMesh | null): void;
  /**
   * The squares a city works lit (`workedSquares.ts`), their bands as one (`mergedBands`), in two tones of blue as a
   *  battle's are in theirs (`litColours`), and fainter where anything nearer hides them, at every copy of the world in
   *  sight; or none: what was lit before goes.
   */
  setWorked?(mesh: HighlightMesh | null): void;
  /**
   * Borders (`borders.ts`, #1975), their bands as one, each point in its player's colour, at every copy of the world in
   *  sight; or none: what was drawn before goes. Never asked for in a game without territory.
   */
  setBorders?(mesh: BorderMesh | null): void;
  /**
   * The names of the map's landmarks (`landmarkNames.ts`, #2124), their letters as one, lying on the ground at every
   *  copy of the world in sight; or none: what was drawn before goes. Never asked for in a game whose map has no
   *  landmarks.
   */
  setNames?(mesh: NameMesh | null): void;
  /**
   * A battle's square lit with motion reduced (`battleLights.ts`), by its key (`x,y`): its band (`highlight.ts`), as
   *  bright as `strength` says, a share of its band's own brightness (from 0, and above 1 more solid than the
   *  pointer's), at every copy of the world in sight; or, with no band, no longer lit. Its band's taken when it's first
   *  lit, and only its brightness after.
   */
  lightBattle?(key: string, mesh: HighlightMesh | null, strength: number): void;
  /**
   * The camera, round its focus raised to `height`, the land's there; and the world drawn as far round as `period`
   *  says, if the view's stopped at the poles, rather than as the world wraps. With `asides`, the other cameras it's to
   *  be drawn through too (`drawAside`): the world's copies any of them sees are all there for each, as making them
   *  again at each turn from one to the next takes longer than drawing them.
   */
  view(
    orbit: Orbit,
    height: number,
    period?: { u: number | null; v: number | null },
    asides?: readonly Orbit[]
  ): void;
  /**
   * What's lit, and the yields shown, in the aside `id` (`drawAside`) alone, in place of those the map shows itself
   *  (`setWorked`, `setHighlight`, `setYields`); or, for none, the aside's gone.
   */
  setAside?(
    id: string,
    shows: { worked: HighlightMesh | null; yields: YieldMesh | null } | null
  ): void;
  /**
   * The scene drawn through another camera, as a city's screen shows its city (#2273), on `to`, a canvas of its own,
   *  `size` of the page's pixels across and down. It's drawn on the map's own canvas first, so the map's to be drawn
   *  again after it (`render`), in the same frame.
   */
  drawAside?(
    id: string,
    orbit: Orbit,
    height: number,
    size: readonly [number, number],
    to: HTMLCanvasElement
  ): void;
  stats(): StageStats;
  /**
   * Loads the set of models whose manifest is at `url` (`models/loadModels.ts`), to draw units with: `loaded` is told
   *  of each model as it's ready, by an id of its own among every set's (`modelKey`), with the unit types it draws, and
   *  again once its rigged copy is, where it has one. Each that draws plants (trees) is drawn wherever an overlay's
   *  plants name it, and `grown` is told of it as it's ready, with the plants it draws. Each that draws specials (a
   *  herd's beasts, a whale) is drawn likewise, each copy as big as it's laid, and never fewer far off, and
   *  `specialised` is told of it as it's ready, with the specials it draws, how far it reaches round its origin, and
   *  for each special the models its herd's beasts take in turn (by their ids among every set's). Each that draws a
   *  Wonder is drawn likewise, and `wondered` is told of it as it's ready, with the Wonders it draws and its box; and
   *  each that draws a game's plugin's tile improvement, `improved`, likewise, with the improvements it draws, and a
   *  natural wonder, `naturalised`, with the natural wonders it draws, and a city building, `built`, with the buildings
   *  it draws.
   *  Resolves once all have been tried, or rejects saying why there's none. A stage that draws no models has none.
   */
  loadModels?(
    url: string,
    loaded: (id: string, types: readonly string[]) => void,
    grown?: (id: string, plants: readonly string[], reach: number) => void,
    specialised?: (
      id: string,
      specials: readonly string[],
      size: SpecialSize,
      herds: readonly (readonly string[])[]
    ) => void,
    wondered?: (
      id: string,
      wonders: readonly string[],
      box: Pick<WonderModel, 'min' | 'max'>
    ) => void,
    ponded?: (id: string, kinds: readonly string[], size: SpecialSize) => void,
    improved?: (
      id: string,
      improvements: readonly string[],
      box: Pick<WonderModel, 'min' | 'max'>
    ) => void,
    naturalised?: (
      id: string,
      naturalWonders: readonly string[],
      box: Pick<WonderModel, 'min' | 'max'>
    ) => void,
    built?: (
      id: string,
      buildings: readonly string[],
      box: Pick<WonderModel, 'min' | 'max'>
    ) => void
  ): Promise<void>;
  dispose(): void;
}

/**
 * How far a model a set draws specials with reaches from its origin, in its own units: across (either side of its
 *  length, `x`), and along (ahead or behind, `z`), the further each way; and how tall it stands over it (`y`).
 */
export type SpecialSize = { across: number; along: number; tall: number };

// A model a set draws plants with, as the stage draws it: each of its parts, with its material; and
//  how tall it stands over its origin, where it meets the ground (its roots may reach below), in its own units.
type PlantModel = {
  parts: { geometry: BufferGeometry; material: MeshStandardMaterial }[];
  height: number;
  // How far it reaches round its origin, across the ground, for each of its height, turned any way: the room it takes
  //  (`plantReachOf`).
  reach: number;
  // Drawn fewer when it's small on the screen, as plants are; not a special's beasts.
  thinned: boolean;
  // Whether it's drawn however small it is on the screen: a Wonder's model, as its city's buildings round it are, where
  //  a special's isn't once it's a speck (`modelSeen`).
  stays?: boolean;
  // Whether it swims in the sea, fish or whales (`afloat.ts`): drawn after the sea, seen through the water under it.
  afloat?: boolean;
};

export type StageOptions = {
  // How far along the world repeats, across and down (`null` down for a world that doesn't wrap over the poles).
  period: { u: number | null; v: number | null };
  // How the land's points lie on the ground, for the sea's surface to read their heights.
  ground: Ground;
  // The grid the world's squares lie on, for its lines (`grid.ts`): the square grid's, where it's not said.
  grid?: TopologyId;
  // Drawn as a backdrop (`MapView3DDeps['backdrop']`): bare units.
  backdrop?: object;
  // The icon for a yield (`Food`, `Production`, `Trade`), the map's pack's own or the interface's, or nothing where the
  //  art has none.
  yieldIcon?: (name: string) => CanvasImageSource | null;
  // A plugin's drawing of a yield in code, which stands in for its icon, or nothing.
  yieldDrawing?: (name: string) => YieldDrawing | null;
};

/** Something drawn at every copy of the world in sight: where it lies, how to make another of it, and those drawn now. */
export type Placed = {
  at: readonly [number, number, number];
  make: () => Object3D;
  drawn: Object3D[];
  // A marker as drawn, which its copies are cloned from.
  original?: Object3D;
};

// A beast drawn on a special by a set's model, as its chunk's overlay lays it: the model's id, where it stands on the
//  land, and the matrix it's drawn with among its chunk's (`index` into `matrices`, the model's, which every copy of
//  the chunk shares), kept so it's drawn again once it's stood in for by its rigged copy, idling.
type Beast = {
  id: string;
  at: [number, number];
  matrices: InstancedBufferAttribute;
  index: number;
  matrix: Float32Array;
};

// A fish a set's model draws that swims (`swimming.ts`), as its chunk's overlay lays it: how it swims, where its
//  splash's points are in its chunk's overlay (none for one that doesn't leap), and how big its model's drawn.
type SwimmerLaid = {
  swimmer: Swimmer;
  splash: [number, number];
  scale: number;
};

/** Marks a chunk's overlay with its own copy of its points (`hideSplash`), as the land's are its own. */
const OWN_POINTS = 'ownPoints';

/** The key the fish swimming's foam is drawn by among the wakes (`swimmersFoam`): no walk's. */
const SWIMMERS_FOAM = 'fish swimming';

/** What a beast idling is drawn as, in each copy of its chunk (`Beast`), its key its name's. */
const BEAST_IDLER = 'beast idling';

/**
 * How long a beast that's begun idling stands as its model does at most, in seconds, before its clip plays: each its
 *  own while (`idlePhase` of its key), so a herd that begins together doesn't graze as one.
 */
const BEAST_STAGGER = 2;

// A walker as the stage has it: which way its figures face, how high an aircraft's flown off its stand, how solid it's
//  drawn, and the materials of its own it's drawn with, faded.
type Walking = Placed & {
  facing: number;
  // How far its aircraft's flown from its stand (`u`, height, `v`).
  aloft: readonly [number, number, number];
  opacity: number;
  faded: Faded;
  // The rigged copy its figures are drawn with, if they are, to play its clips; and how they were last posed, to pose
  //  copies made afresh as they were.
  rig: LoadedRig | null;
  posed: {
    role: ClipRole | null;
    seconds: number;
    before?: ClipBefore;
    under?: ClipUnder;
  } | null;
};

// A square's marker as the stage has it: what it marks, how solid it's drawn and with what materials of its own once
//  it's faded, and, idling (`idle`), the rigged copy it plays its idle clip with, the original its copies are made from
//  then, and how far ahead of the clock in it it is.
type Marked = Placed & {
  marker: TileMarker;
  opacity?: number;
  faded?: Faded;
  idling?: { rig: LoadedRig; original: Object3D; phase: number };
};

/** A seed for what's laid by an id, the same each time: a whole number from 0, unlike for ids a letter apart. */
export const seedOf = (id: string): number => {
  let hash = 2166136261;

  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  }

  return (hash >>> 0) % 100000;
};

export type StageFactory = (
  canvas: HTMLCanvasElement,
  options: StageOptions
) => Stage;

// A muted palette (D2): an overcast sky, and a sun low enough to model the relief.
const SKY = 0x9fb3c4,
  SKY_LIGHT = 0xd6e2ec,
  GROUND_LIGHT = 0x5b5140,
  SUN = 0xfff0d8,
  // The square under the pointer's light: a warm white.
  HIGHLIGHT_LIGHT = new Color(0xfff3d6),
  // How far the bands are pulled in front of what they lie on (`polygonOffset`), the same for a battle's band where
  //  it's hidden as where it isn't, so the two are drawn exactly where the other isn't.
  HIGHLIGHT_OFFSET = { factor: -4, units: -8 } as const,
  // A battle's square's light, with motion reduced, in two tones (`litColours`): a dark red at its edge, standing out
  //  by how dark it is from light land (desert, plains, tundra, grassland, arctic), and a light orange within,
  //  standing out by how light it is from dark land (forest, jungle, the sea), once tone-mapped; both apart from the
  //  pointer's warm white and the active unit's ring, drawn half as bright again as the pointer's
  //  (`BATTLE_LIGHT.peak`).
  BATTLE_LIGHT_TONES = [new Color(0x6b1f08), new Color(0xff8a4c)].map(
    ({ r, g, b }): Tone => [r, g, b]
  ) as [Tone, Tone],
  // How solid a battle's band is drawn where anything opaque nearer hides it, as trees, a city's buildings, units or
  //  yields' icons do, on its square or in front of it, or a hill in front: fainter, but there, so a battle in a forest
  //  or a city is seen too.
  BATTLE_LIGHT_THROUGH = 0.6,
  // How solid a landmark's name is where something nearer hides it (a forest's trees, a hill, what stands on it).
  NAME_THROUGH = 0.5,
  // The squares a city works, lit (`workedSquares.ts`), in two tones as a battle's square is: a dark navy at its edge,
  //  standing out from light land, and a pale ice blue within, from dark land, once tone-mapped; apart from the
  //  pointer's warm white, a battle's red and orange and the active unit's gold ring, by more than their colour for a
  //  player who sees colours less well, as blue and orange are told apart by most who confuse reds and greens.
  WORKED_TONES = [new Color(0x06203d), new Color(0xc4ecff)].map(
    ({ r, g, b }): Tone => [r, g, b]
  ) as [Tone, Tone];

/**
 * The copies of the world within `sight` of `focus`, as offsets on the ground: every multiple of the period across, and
 *  down where it wraps, whose copy comes within that distance.
 */
export const copiesNear = (
  focus: readonly [number, number],
  sight: number,
  period: { u: number | null; v: number | null }
): [number, number][] => {
  const along = (middle: number, span: number | null): number[] => {
    if (span === null) {
      return [0];
    }

    const found: number[] = [];

    // A copy's ground runs from its offset to a period on: it's in sight if that meets the focus's reach.
    for (
      let k = Math.floor((middle - sight) / span);
      k * span <= middle + sight;
      k++
    ) {
      found.push(k * span);
    }

    return found;
  };

  return along(focus[0], period.u).flatMap((across) =>
    along(focus[1], period.v).map((down): [number, number] => [across, down])
  );
};

/**
 * How far from the camera's focus the markers are drawn, at every copy of the world that comes within it, on a world
 *  that repeats every `period`: nearer than the land, as they're small that far off. The cities' banners are drawn at
 *  the same copies (`banners.ts`).
 */
export const markerSight = (
  orbit: Orbit,
  period?: { u: number | null; v: number | null }
): number =>
  Math.min(sightFor(orbit.distance, period).far, orbit.distance * 2.2);

/**
 * Where the node `joint` of figure `figure` (`RIG_FIGURE`) is in `drawn`, a thing drawn at the copy of the world at
 *  `offset`, as it's posed and placed now (`u`, height, `v`, on the world's own copy); or nothing, for no such node.
 */
export const jointOf = (
  drawn: Object3D | undefined,
  figure: number,
  joint: string,
  [offsetU, offsetV]: readonly [number, number]
): [number, number, number] | null => {
  const node = drawn
    ?.getObjectsByProperty('name', RIG_FIGURE)
    [figure]?.getObjectByName(joint);

  if (node === undefined) {
    return null;
  }

  // As it's posed and placed now, whatever's changed since it was last drawn: three.js works its matrices out afresh.
  const at = node.getWorldPosition(new Vector3());

  return [at.x - offsetU, at.y, at.z - offsetV];
};

/**
 * Where shot `index` of what the figures in `drawn` fire leaves them (`FIRES_FROM`, `firePoints`), `drawn` a thing
 *  drawn at the copy of the world at `offset`, as they're turned and placed now (`u`, height, `v`, on the world's own
 *  copy): the point it's at, of those its figures keep, round again past the last. Nothing, with no figures, or none
 *  kept, as for one that doesn't fire as it's drawn.
 */
export const muzzleOf = (
  drawn: Object3D | undefined,
  index: number,
  [offsetU, offsetV]: readonly [number, number]
): [number, number, number] | null => {
  const figures = drawn?.getObjectByName(FIGURES_PART),
    points = figures?.userData[FIRES_FROM] as
      | [number, number, number][]
      | undefined;

  if (figures === undefined || points === undefined || points.length === 0) {
    return null;
  }

  // Where they are now, whatever's changed since they were last drawn.
  figures.updateWorldMatrix(true, false);

  const at = new Vector3(...points[index % points.length]!).applyMatrix4(
    figures.matrixWorld
  );

  return [at.x - offsetU, at.y, at.z - offsetV];
};

/**
 * Makes copies of `original` for the copies of the world in sight: with figures drawn with a rigged copy (`rigged`),
 *  each with skeletons of its own (`SkeletonUtils.clone`), as a plain clone's would be bound to the original's bones,
 *  and every copy posed with them.
 */
export const copyOf = (original: Object3D, rigged: boolean) => (): Object3D =>
  rigged ? cloneSkinned(original) : original.clone();

/** Lets go of the skeletons of what's in `drawn`: each skinned mesh's has a texture of its bones, once it's drawn. */
export const letGoOfSkeletons = (drawn: Object3D): void =>
  drawn.traverse((object) => {
    if ((object as SkinnedMesh).isSkinnedMesh) {
      (object as SkinnedMesh).skeleton.dispose();
    }
  });

/**
 * What the camera sees from `orbit` on a world that repeats every `period` (across, and down where it wraps): where the
 *  haze begins and where it hides everything (`sightFor`), and the copies of the world drawn, the land's as far as the
 *  haze and the markers' nearer (`markerSight`). The fewer, the less there is to draw (#1316).
 */
export const sightOf = (
  orbit: Orbit,
  period: { u: number | null; v: number | null }
): {
  near: number;
  far: number;
  land: [number, number][];
  markers: [number, number][];
} => {
  const { near, far } = sightFor(orbit.distance, period);

  return {
    near,
    far,
    land: copiesNear(orbit.focus, far, period),
    markers: copiesNear(orbit.focus, markerSight(orbit, period), period),
  };
};

/**
 * What any of the cameras at `orbits` sees (`sightOf`): the haze as the first has it, and every copy of the world that's
 *  drawn for any of them, each once, in the same order whichever comes first, so they're the same copies as before.
 */
export const sightOfAll = (
  orbits: readonly [Orbit, ...Orbit[]],
  period: { u: number | null; v: number | null }
): ReturnType<typeof sightOf> => {
  const [first, ...others] = orbits,
    own = sightOf(first, period);

  if (others.length === 0) {
    return own;
  }

  const sights = [own, ...others.map((orbit) => sightOf(orbit, period))],
    all = (of: 'land' | 'markers'): [number, number][] =>
      [
        ...new Map(
          sights.flatMap((sight) =>
            sight[of].map((at): [string, [number, number]] => [at.join(), at])
          )
        ).values(),
      ].sort(([u, v], [otherU, otherV]) => u - otherU || v - otherV);

  return { ...own, land: all('land'), markers: all('markers') };
};

/** The planes that keep what lies between the poles, from 0 to `extent` down the ground: three.js keeps n·p + c ≥ 0. */
export const polesAt = (extent: number): Plane[] => [
  new Plane(new Vector3(0, 0, 1), 0),
  new Plane(new Vector3(0, 0, -1), extent),
];

/** The planes that keep what lies between the sides of a world that doesn't go round, from 0 to `extent` across. */
export const sidesAt = (extent: number): Plane[] => [
  new Plane(new Vector3(1, 0, 0), 0),
  new Plane(new Vector3(-1, 0, 0), extent),
];

/**
 * The copies of the world to draw what's laid on a chunk at, from those in sight (`copies`), its reach down the ground
 *  being `span`. With the view stopped at the poles (`stopped`) of a world that wraps over them (`period`), the land just
 *  inside a pole is the far edge's, by wrapping: on a staggered or hex world, between the first row's squares lie the
 *  last row's southern halves, and between the last row's the first row's northern halves. So what reaches past a pole
 *  is drawn a period round as well, where the poles' planes keep only what lies over the land.
 */
export const overlayCopies = (
  copies: readonly (readonly [number, number])[],
  [top, bottom]: readonly [number, number],
  extent: number,
  period: number | null,
  stopped: boolean
): [number, number][] =>
  copies.flatMap(([u, v]): [number, number][] => [
    [u, v],
    ...(stopped && period !== null && bottom > extent
      ? [[u, v - period] as [number, number]]
      : []),
    ...(stopped && period !== null && top < 0
      ? [[u, v + period] as [number, number]]
      : []),
  ]);

/**
 * How far a plant's model reaches round its origin, across the ground, for each of its height: the furthest of its
 *  parts' points from the upright through its origin, as it may be turned any way about it, over how tall it stands.
 */
export const plantReachOf = (geometries: readonly BufferGeometry[]): number => {
  let reach = 0,
    height = 0;

  geometries.forEach((geometry) => {
    const position = geometry.getAttribute('position');

    // A part with no points reaches nowhere.
    if (position === undefined) {
      return;
    }

    for (let n = 0; n < position.count; n++) {
      reach = Math.max(reach, Math.hypot(position.getX(n), position.getZ(n)));
      height = Math.max(height, position.getY(n));
    }
  });

  return reach / Math.max(height, 1e-6);
};

// Where a drawn copy's plants of a model keep how many they are, all of them, as fewer may be drawn.
const ALL_PLANTS = 'allPlants';

// Where what's laid as instances keeps how tall the tallest of them stands, in world units; and whether it isn't drawn
//  once that's a speck on the screen.
const TALL = 'tall',
  SPECK = 'speck';

/** How many times its model's height the tallest of the instances `matrices` lays stands: the longest of their ups. */
export const tallestOf = (matrices: ArrayLike<number>): number => {
  let tallest = 0;

  for (let at = 0; at + 15 < matrices.length; at += 16) {
    tallest = Math.max(
      tallest,
      Math.hypot(matrices[at + 4]!, matrices[at + 5]!, matrices[at + 6]!)
    );
  }

  return tallest;
};

// Where a chunk's geometry keeps how many of its indices are its own triangles' (those after are its coarse ones'), and
//  how far across a coarse cell is, or nothing with none.
const DETAIL = 'detail';

type Detail = { fine: number; cell: number | null };

// Where a copy keeps which copy of the world it's at, as `u,v` (`copiesKept`).
const COPY_AT = 'copyAt';

// Where a copy of a chunk, or of what's laid on one, keeps the sphere round it and all that's on it (`boundsOf`), and how
//  much room that leaves for what moves on it, a beast or a city's smoke, in world units.
const BOUNDS = 'bounds',
  COPY_SLACK = 1;

/**
 * How far from where it stands anything of a unit's or a city's marker reaches, at the most, with room to spare, in
 *  world units: its figures, its flag, what's over it, an aircraft as high as it flies and as far as it flies over the
 *  square it attacks, the next one. Its models are judged too small to draw by it too (`shadeMarker`), so whatever
 *  comes to carry a marker's figures further from where it stands than this has to widen it.
 */
export const MARKER_REACH = 4;

/**
 * How far from where a marker stands what's over it reaches on the screen, at the most, as a share of the view's
 *  height: its badges and labels are sized so, whatever the page's size, a long city's name the widest, about a sixth
 *  either way.
 */
export const MARKER_SHARE = 0.25;

// Where a piece of the land, or of what's laid on it, says it casts a shadow, on its `userData`: it does only while
//  it's near enough what the camera sees to shade it (`shadeLand`).
const CASTS = 'casts';
// On a marker's copy: whether any of its models could be big enough on the screen to be drawn (`shadeMarker`).
const MODELS = 'models';

// Which drawn copies of what's laid on the land have plants that sway in the wind, as its `userData` says, and which
//  plants' materials sway, as theirs says (`wind.ts`).
const SWAYS = 'sways';

// The sun's shadow map's size, in texels a side, and how far the sun is from what it lights (its offset below).
const SHADOW_MAP = 2048,
  SUN_DISTANCE = Math.hypot(...SUN_FROM);

/**
 * How high what takes the sun's shadow reaches over the land it stands on, at the most, with room to spare: what grows
 *  on it (a tree 0.3 tall) and what's built (a city's storeys). Units and aircraft cast shadows but don't take them,
 *  and what casts needs no room: the sun's light is parallel, so it's over what it shades as the box sees it.
 */
export const STANDS_OVER = 1;

/**
 * How the light worked out for each pixel becomes a colour on the screen (§9.3), by the player's choice: Khronos's
 *  neutral tone mapping, the art's colours about as they were made, only the brightest drawn in; ACES, a film's, which
 *  darkens and deepens them, the sea most; or AgX, softer and paler.
 */
export const TONES = {
  neutral: NeutralToneMapping,
  filmic: ACESFilmicToneMapping,
  soft: AgXToneMapping,
} as const;

// The shadow camera's own across and up, in the world, as `aimCameras` reads them.
const ACROSS = new Vector3(),
  UP = new Vector3();

// What an aside shows alone (`Stage#setAside`): its group, its yields' icons, the shape of its band of squares lit, and
//  each of them placed at every copy of the world.
type Aside = {
  group: Group;
  yields: YieldIcons;
  worked: BufferGeometry | null;
  placed: Placed[];
};

/**
 * The scene's `camera` placed and aimed for `orbit`, at its focus raised to `height`, on a world that repeats every
 *  `seen`, as far as it sees (`sightFor`); and the `sun` placed over the focus, its shadows' box fitted round what the
 *  camera sees, of land from `land`'s lowest to its highest and what stands on it (`shadowFit.ts`), within as far round
 *  the focus as they always reached. The haze's start and end, as the camera sees them.
 */
export const aimCameras = (
  camera: PerspectiveCamera,
  sun: DirectionalLight,
  orbit: Orbit,
  height: number,
  seen: { u: number | null; v: number | null },
  [low, high]: readonly [number, number]
): { near: number; far: number } => {
  const [u, v] = orbit.focus,
    [x, y, z] = eye(orbit, height),
    { near, far } = sightFor(orbit.distance, seen);

  camera.position.set(x, y, z);
  camera.lookAt(u, height, v);
  camera.far = far * 1.2;
  // As near as anything gets, no nearer: the depth there is to go round is spread over less, so what's laid a few
  //  thousandths over the land doesn't flicker with it far out.
  camera.near = Math.max(0.1, orbit.distance * 0.02);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  // The sun's direction stays the same wherever the camera looks.
  const reach = orbit.distance * 2.2,
    shadow = sun.shadow.camera;

  sun.position.set(u + SUN_FROM[0], height + SUN_FROM[1], v + SUN_FROM[2]);
  sun.target.position.set(u, height, v);
  // Aimed as three.js aims it as it draws its shadows, to fit it round what the camera sees from there.
  shadow.position.copy(sun.position);
  shadow.lookAt(sun.target.position);
  shadow.updateMatrixWorld();

  // Fitted round what's seen, then steadied (`steadySides`): the same size while the view's about the same, and on
  //  whole texels of the world, by where the box's camera is along its own across and up.
  const sides = steadySides(
    shadowSides(camera, shadow, far, low, high + STANDS_OVER, reach),
    [
      shadow.position.dot(ACROSS.setFromMatrixColumn(shadow.matrixWorld, 0)),
      shadow.position.dot(UP.setFromMatrixColumn(shadow.matrixWorld, 1)),
    ],
    sun.shadow.mapSize.width,
    reach * 2
  );

  shadow.left = sides.left;
  shadow.right = sides.right;
  shadow.top = sides.top;
  shadow.bottom = sides.bottom;
  // As deep as it was wide, round the focus, the sun being as far from it as its offset is long: whatever's between
  //  the sun and what's seen casts its shadow, and the map's bias, a share of its depth, is as it was.
  shadow.near = Math.max(0.5, SUN_DISTANCE - reach * 1.6);
  shadow.far = SUN_DISTANCE + reach * 1.6;
  shadow.updateProjectionMatrix();

  return { near, far };
};

/**
 * `material` drawn only where nothing that stands on the map has marked that it's seen (`overNames`), marking nothing
 *  itself: a landmark's raised name's.
 */
export const notOverMarkers = <T extends Material>(material: T): T => {
  material.stencilWrite = true;
  material.stencilWriteMask = 0;
  material.stencilRef = OVER_NAMES;
  material.stencilFunc = NotEqualStencilFunc;

  return material;
};

export const createStage: StageFactory = (
  canvas,
  { period, ground, grid = 'square', backdrop, yieldIcon, yieldDrawing }
) => {
  // How tall the canvas is in the page's pixels, as it was last sized: how big things look on it (`thinPlants`).
  let viewHeight = canvas.clientHeight || 1;

  // With a stencil: what stands on the map marks where it's seen (`overNames`), for a landmark's raised name.
  const renderer = new WebGLRenderer({
      antialias: true,
      canvas,
      stencil: true,
    }),
    scene = new Scene(),
    camera = new PerspectiveCamera(
      (FIELD_OF_VIEW * 180) / Math.PI,
      1,
      0.1,
      400
    ),
    land = new Group(),
    // The wind the plants sway in (`wind.ts`), the same for every plant: its gusts fitted to the world's period.
    wind = windUniforms(period),
    // The land's colour at each point, and its surfaces' detail over it (`landMaterial.ts`).
    { material, detail } = landMaterial(period, ground.rows * ground.spacingV),
    sun = new DirectionalLight(SUN, 2.6),
    // What's drawn at every copy of the world in sight: the land's chunks by `i,j`, and the squares' markers by `x,y`.
    //  Each has where it lies, how to make one copy of it, and the copies drawn now.
    chunks = new Map<
      string,
      Placed & { geometry: BufferGeometry; river: BufferGeometry | null }
    >(),
    // What's laid on the land, by chunk: its colours in its vertices, a little in front of the land so it doesn't
    //  flicker with it where it lies close.
    overlays = new Map<
      string,
      Placed & {
        geometry: BufferGeometry;
        haze: BufferGeometry | null;
        glow: BufferGeometry | null;
        smoke: BufferGeometry | null;
        fire: BufferGeometry | null;
        water: BufferGeometry | null;
        span: [number, number];
        beasts: Map<string, Beast>;
        swimmers: Map<string, SwimmerLaid>;
        // Given to the card afresh, where it's lost what it had.
        again: () => void;
      }
    >(),
    // Where each beast drawn on a special stands (`Beast`), by its key: the chunk whose overlay lays it.
    beastsAt = new Map<string, string>(),
    // The rigged copies of the models sets draw specials with, by their ids among every set's (`modelKey`), and the
    //  materials their figures are drawn with, as the model's are: one for each of the copy's meshes, in its order; and
    //  whether it swims (`afloat.ts`), drawn after the sea as its model is.
    specialRigs = new Map<
      string,
      { rig: LoadedRig; materials: MeshStandardMaterial[]; afloat: boolean }
    >(),
    // The beasts idling (`idleSpecials`), by their keys: the chunk they're laid in, and when, by the clock, each began
    //  idling, standing as its model does a while of its own before its clip plays (`BEAST_STAGGER`).
    beastIdlers = new Map<string, { chunk: string; start: number }>(),
    // The fish swimming (`swim`), by their keys: the chunk they're laid in, when, by the clock, each began, and its
    //  splash's points in its chunk's overlay as they were, while they're taken away.
    swimming = new Map<
      string,
      { chunk: string; start: number; kept: Float32Array | null }
    >(),
    // Each drawn copy's plants, as a set's models draw them: let go of with it. Every copy sharing a buffer of
    //  matrices is let go of at once, never some of them, as the rest would draw from the buffer let go.
    letGoOfPlants = (drawn: Object3D): void =>
      drawn.children.forEach((child) => {
        if ((child as InstancedMesh).isInstancedMesh) {
          (child as InstancedMesh).dispose();
        }
      }),
    // One copy's plants let go of while others drawn from the same buffer of matrices are kept (`copiesKept`): what
    //  three.js keeps for each of its meshes is let go, and the buffer isn't, as each is given a spare of its own
    //  first, never drawn from, for three.js to let go of in its place.
    spareMatrices = new InstancedBufferAttribute(new Float32Array(16), 16),
    letGoOfPlantsAlone = (drawn: Object3D): void =>
      drawn.children.forEach((child) => {
        if ((child as InstancedMesh).isInstancedMesh) {
          (child as InstancedMesh).instanceMatrix = spareMatrices;
          (child as InstancedMesh).dispose();
        }
      }),
    // The models sets draw plants with, by their ids among every set's (`modelKey`): each of its parts, with its
    //  material, as a tree's leaves are cut out and both sides drawn (its shadow cut out as they are); and how tall the
    //  model stands over its origin, in its own units.
    plantModels = new Map<string, PlantModel>(),
    // A part's material, as a plant's model's drawn: its shadow's cut out as its leaves are, as three.js makes a
    //  shadow's material from it (its map, its alpha test, its side and its clipping).
    //  Where it's of a model `tall` tall in its own units that sways in the wind, each copy leans as the wind has it
    //  (`wind.ts`), weighed by how far above its foot each point is, and how tall the copy's drawn; its shadow doesn't.
    plantMaterialOf = (
      {
        map,
        cutout,
        doubleSided,
      }: Pick<ModelPart, 'map' | 'cutout' | 'doubleSided'>,
      tall: number | null = null
    ): MeshStandardMaterial => {
      const material = new MeshStandardMaterial({
        map,
        roughness: 0.85,
        metalness: 0,
        alphaTest: cutout ? 0.5 : 0,
        side: cutout || doubleSided ? DoubleSide : FrontSide,
        clipShadows: true,
      });

      material.clippingPlanes = overlayMaterial.clippingPlanes;

      if (tall !== null) {
        material.userData[SWAYS] = true;
        material.onBeforeCompile = (shader) =>
          leanInstances(shader, wind, tall);
        material.customProgramCacheKey = () => 'plant-wind';
      }

      return material;
    },
    // A model drawing plants made ready: its parts' materials, clipped as what's laid on the land is.
    //  Swaying in the wind where it `sways`.
    plantModelOf = (model: LoadedModel, sways = false): PlantModel => {
      const box = new Box3();

      model.parts.forEach(({ geometry }) => {
        geometry.computeBoundingBox();
        box.union(geometry.boundingBox!);
      });

      const height = Math.max(box.max.y, 1e-6);

      return {
        parts: model.parts.map((part) => ({
          geometry: part.geometry,
          material: plantMaterialOf(part, sways ? height : null),
        })),
        height,
        reach: plantReachOf(model.parts.map(({ geometry }) => geometry)),
        thinned: true,
      };
    },
    // A model drawing specials made ready, as a plant's, but each copy drawn as big as it's laid, its scale where a
    //  plant's is its height (`specialModels` in the overlay), and never thinned; and how far it reaches round its
    //  origin.
    specialModelOf = (
      model: LoadedModel
    ): { made: PlantModel; size: SpecialSize } => {
      const box = new Box3();

      model.parts.forEach(({ geometry }) => {
        geometry.computeBoundingBox();
        box.union(geometry.boundingBox!);
      });

      return {
        made: { ...plantModelOf(model), height: 1, thinned: false },
        size: {
          across: Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
          along: Math.max(Math.abs(box.min.z), Math.abs(box.max.z)),
          tall: Math.max(box.max.y, 0),
        },
      };
    },
    // What's laid on the land, and its fields' texture (`overlayMaterial.ts`), its plants swaying in the wind.
    { material: overlayMaterial, grain: fieldGrain } =
      makeOverlayMaterial(wind),
    // Smog over pollution: see-through, each point as solid as it says, its colour lit by nothing, as haze is; drawn
    //  after what's solid, writing no depth, so what's behind it shows through and its layers don't hide each other.
    //  Clipped past a pole the view's stopped at, as what's laid on the land is.
    hazeMaterial = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      fog: true,
      // Seen from below, as on a slope facing away steeper than the camera looks down; both sides in one pass, as it's
      //  one colour, so the order its faces are drawn in doesn't show.
      side: DoubleSide,
      forceSinglePass: true,
    }),
    // The glow round a ruin yet to be found (`glow.ts`), slowly brightening and fading as the wind's uniforms say.
    glowing = glowMaterial(wind),
    // The noise smoke billows and flames lick by (`plume.ts`), shared by both.
    noise = plumeNoise(),
    // What the puffs of battle smoke are drawn with (`billows.ts`), by the same noise.
    smokePuffs = new Puffs(wind, noise),
    // Smoke rising from a city in civil disorder and from Krakatoa, its puffs billowing and drifting as it's drawn
    //  (`plume.ts`). Clipped as what's laid on the land is.
    smoking = smokeMaterial(wind, noise),
    // The flames of a city in civil disorder, licking, and embers rising from them and from Krakatoa (`plume.ts`).
    //  Clipped as what's laid on the land is.
    burning = fireMaterial(wind, noise),
    // Its flames' solid cores' depth, so the cloud and smoke behind them are hidden by them.
    burningDepth = fireMaterial(wind, noise, true),
    // What's laid on the land stops where the land does past a pole the view's stopped at: the last row's fields and
    //  roads on a staggered or hex world reach a little past it, where the land, the sea and the cloud stop (and are
    //  drawn a period round too, where the land is theirs: `overlayCopies`).
    extent = ground.rows * ground.spacingV,
    poles = polesAt(extent),
    // And at the sides of a world that doesn't go round (#2451), where a staggered or hex world's odd rows' fields
    //  reach past it the same way: those planes too, each set made once.
    sides = sidesAt(ground.columns * ground.spacingU),
    edges = [...poles, ...sides],
    // What's marked on each square, and, once its unit's faded, how solid and with what materials of its own.
    markers = new Map<string, Marked>(),
    // The squares whose stacks idle (`idle`), and how far into their clips, by the clock, they were last posed.
    idlers = new Set<string>(),
    // The units walking, by their walk's id (`walks.ts`), and fighting, by their battle's (`battles.ts`), each drawn as
    //  its own marker, with no city; the way each faces, how solid it's drawn, and its own materials, once faded.
    walkers = new Map<string, Walking>(),
    // What each figure drawn with a rigged copy plays (`clips.ts`).
    playing = new WeakMap<Object3D, Playing>(),
    // The puffs of smoke where units fell, or shots left or landed, by id: how far through each is, its seed, how big,
    //  whether it flashes, and the material its copies share.
    puffs = new Map<
      string,
      Placed & {
        through: number;
        seed: number;
        size: number;
        flashes: boolean;
        material: MeshBasicMaterial;
      }
    >(),
    // The shots in flight, by id, what each is, how far through each is and which way it's going; and what each kind
    //  is made of, shared: a bottle, alight at its neck, as a thrown one is; an arrow's shaft and head; a bullet's
    //  streak, unlit; and a shell, a dark ball.
    shots = new Map<
      string,
      Placed & {
        kind: ShotKind;
        through: number;
        heading: readonly [number, number, number];
      }
    >(),
    shaftShape = new CylinderGeometry(0.0015, 0.0015, 0.07, 4),
    arrowHeadShape = new ConeGeometry(0.004, 0.012, 4),
    wood = new MeshStandardMaterial({
      color: new Color('#7a5a3a'),
      roughness: 0.8,
      metalness: 0,
    }),
    streakShape = new CylinderGeometry(0.0025, 0.0025, 0.09, 4),
    streakGlow = new MeshBasicMaterial({ color: new Color('#ffe08a') }),
    shellShape = new IcosahedronGeometry(0.012, 1),
    // A bomber's bomb: long and round-ended, falling nose first.
    bombShape = new CapsuleGeometry(0.007, 0.022, 2, 6),
    // A catapult's stone: rough, its faces flat.
    stoneShape = new IcosahedronGeometry(0.02, 0),
    stone = new MeshStandardMaterial({
      color: new Color('#8a8378'),
      roughness: 0.95,
      flatShading: true,
    }),
    iron = new MeshStandardMaterial({
      color: new Color('#2b2b2b'),
      roughness: 0.5,
      metalness: 0.6,
    }),
    bottleShape = new CylinderGeometry(0.006, 0.009, 0.03, 6),
    bottleGlass = new MeshStandardMaterial({
      color: new Color('#3d5a3a'),
      roughness: 0.3,
      metalness: 0,
    }),
    flameShape = new IcosahedronGeometry(0.011, 0),
    flame = new MeshBasicMaterial({ color: new Color('#ffb347') }),
    // The wakes ships leave, by their walk's id, each its foam's own shape; and the foam they're drawn in, seen
    //  through, over the sea (`foamMaterial`). Unlit, so where a line folds over itself, round a turn, it's the same
    //  white either way up.
    wakes = new Map<string, Placed & { shape: BufferGeometry }>(),
    foam = foamMaterial(),
    markersGroup = new Group(),
    kit = new MarkerKit({ surrounds: backdrop === undefined }),
    // What stands over units and cities in `markersGroup`, drawn together (`badges.ts`): gathered as each frame's
    //  drawn.
    badges = new Badges(BADGES),
    // Units' and cities' meshes in `markersGroup`, drawn as instances (`instances.ts`): gathered as each frame's drawn.
    instances = new MarkerInstances(),
    // What each square yields, over the land at every copy of the world, when they're shown.
    yieldsGroup = new Group(),
    // The grid's lines (`grid.ts`): the land's chunks drawn again with them alone, when they're shown.
    lines = gridMaterial(grid),
    // The square under the pointer, lit (`highlight.ts`): a warm white, as bright at each point as it says, seen
    //  through. Pulled in front of what it lies on more than what's laid flat on the land is (the overlay's
    //  `polygonOffset`) and the rivers' water, as they're pulled in front of the land further than the band's lift
    //  over them once the camera's far off, and further still on a slope, where their strips cut across the land's
    //  creases and it doesn't. Not far enough to show through what stands: about two of its own depth slope's pixels.
    highlightGroup = new Group(),
    highlightMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: HIGHLIGHT_OFFSET.factor,
      polygonOffsetUnits: HIGHLIGHT_OFFSET.units,
    }),
    // The names of the map's landmarks (`landmarkNames.ts`), on the ground: their letters' sheet (`nameSheet`), seen
    //  through round each letter, pulled in front of the land as the pointer's band is, and seen from under too, as a
    //  letter over a crease in the land may be turned either way.
    namesMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: HIGHLIGHT_OFFSET.factor,
      polygonOffsetUnits: HIGHLIGHT_OFFSET.units,
    }),
    // A name where it's hidden (`NAME_THROUGH`), under a forest's trees or behind a hill: drawn only where something's
    //  nearer than it is, and fainter, so a forest's name can still be read over its trees. Its offset is the name's
    //  own, so the two are drawn exactly where the other isn't.
    namesThroughMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: NAME_THROUGH,
      depthWrite: false,
      depthFunc: GreaterDepth,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: HIGHLIGHT_OFFSET.factor,
      polygonOffsetUnits: HIGHLIGHT_OFFSET.units,
    }),
    // A name raised over a range, and where it's hidden: as a name on the ground is, but for where a unit or a city
    //  is seen (`OVER_NAMES`), in front of it or behind it, where neither's drawn, so lettering in the air never
    //  hides a piece. Nothing's marked by them.
    raisedNamesMaterial = notOverMarkers(namesMaterial.clone()),
    raisedNamesThroughMaterial = notOverMarkers(namesThroughMaterial.clone()),
    // A battle's band where it's hidden (`BATTLE_LIGHT_THROUGH`): drawn only where something's nearer than it is. Its
    //  offset is the band's own (`HIGHLIGHT_OFFSET`), so the two are drawn exactly where the other isn't.
    battleThroughMaterial = new MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      transparent: true,
      opacity: BATTLE_LIGHT_THROUGH,
      depthWrite: false,
      depthFunc: GreaterDepth,
      polygonOffset: true,
      polygonOffsetFactor: HIGHLIGHT_OFFSET.factor,
      polygonOffsetUnits: HIGHLIGHT_OFFSET.units,
    }),
    yields = new YieldIcons(
      yieldIcon ?? ((): null => null),
      yieldDrawing ?? ((): null => null)
    ),
    water = new Water(ground, new Color(SKY)),
    // The rivers' water (`terrain/ribbons.ts`), white where it breaks (`riverMaterial.ts`), and a lake's where it meets
    //  one, as the sea's surface reads it.
    riverWater = riverMaterial(
      period,
      new Color(SKY),
      water.texture(),
      ground,
      water.sun()
    ),
    // What swims on a lake is tinted towards a lake's colour, not the sea's (#1532).
    afloatLakes: AfloatLakes = {
      texture: water.texture(),
      ground,
      shallow: new Color(RIVER_WATER.shallow),
      deep: new Color(RIVER_WATER.deep),
    },
    clouds = new Clouds(water.texture(), ground),
    fog = new Fog(SKY, 30, 110);

  let idleSeconds = 0,
    // How far into their clips the beasts idling were last posed (`idleSpecials`), by the clock.
    beastSeconds = 0,
    // When the fish swimming were last posed (`swim`), by the clock.
    swimSeconds = 0;
  // The copies of the world drawn now, and their key, to tell when they change.
  let copies: [number, number][] = [[0, 0]],
    copiesKey = '0,0',
    // The markers', fewer: past about twice the camera's distance they're too small and hazy to matter.
    markerCopies: [number, number][] = [[0, 0]],
    markerCopiesKey = '0,0',
    // Whether the view's stopped at the poles.
    stopped = false,
    // The yields drawn now, at every copy of the world in sight, or none.
    yieldsPlaced: Placed | null = null,
    // The square lit now, at every copy of the world in sight, and its shape; or none.
    highlightPlaced: (Placed & { geometry: BufferGeometry }) | null = null,
    // The squares a city works lit now, likewise, as one; or none.
    workedPlaced: (Placed & { geometry: BufferGeometry }) | null = null,
    // The borders drawn now, likewise, as one; or none.
    bordersPlaced: (Placed & { geometry: BufferGeometry }) | null = null,
    namesPlaced: (Placed & { geometry: BufferGeometry }) | null = null,
    // The letters the names' sheet was last drawn for, in its order.
    namesSheetFor: string | null = null;

  // Battles' squares lit with motion reduced, by their keys, at every copy of the world in sight: each's shape, how
  //  bright its band is at each point, and how bright it's lit (`Stage#lightBattle`).
  const battleLightsPlaced = new Map<
    string,
    Placed & {
      geometry: BufferGeometry;
      brightness: Float32Array;
      strength: number;
    }
  >();

  // What each aside (`drawAside`) shows alone, by its id: the squares lit there, and its yields' icons, in a group
  //  that's seen only while it's drawn.
  const asides = new Map<string, Aside>();

  // Taken down: models loaded after are let go of.
  let disposed = false;

  // The card's lost what it had and has its context again: three.js gives it everything again from what it's kept,
  //  which what's laid on the land hasn't (`onCard`), so that's made again first.
  const restored = (): void => overlays.forEach(({ again }) => again());

  canvas.addEventListener('webglcontextrestored', restored);

  // What it takes of the card's memory, as last reckoned for the debug overlay, and when.
  let memory: Memory | null = null,
    memoryAt = 0;

  renderer.outputColorSpace = SRGBColorSpace;
  // For what's laid on the land, to stop at a pole the view's stopped at.
  renderer.localClippingEnabled = true;
  // Khronos's neutral tone mapping (§9.3), as it comes: the player may choose another (`colours`).
  renderer.toneMapping = TONES.neutral;
  renderer.shadowMap.enabled = true;
  // Filtered by a few lookups round each point, softened at its edge. (three.js has dropped its softer filter, and
  //  draws this one for it.)
  renderer.shadowMap.type = PCFShadowMap;

  scene.background = new Color(SKY);
  // Where everything is, worked out as each frame's drawn (`render`), before the badges are gathered, not again.
  scene.matrixWorldAutoUpdate = false;
  // Haze into the distance (§9.3), so the land fades into the sky rather than ending at an edge: how far follows the
  //  camera's distance.
  scene.fog = fog;
  scene.add(new HemisphereLight(SKY_LIGHT, GROUND_LIGHT, 0.9));
  scene.add(land);
  scene.add(markersGroup);
  scene.add(badges.mesh);
  scene.add(instances.group);
  scene.add(yieldsGroup);
  scene.add(highlightGroup);
  scene.add(water.mesh);
  scene.add(clouds.mesh);

  // From the south-east and well up, so slopes facing it are lit and the far sides of ridges fall into shade.
  sun.position.set(...SUN_FROM);
  // One shadow map, over what the camera sees (`aimCameras`).
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  // A thing's copies, one for each copy of the world drawn now, in `parent`.
  const copiesOf = (
    placed: Placed,
    parent: Group,
    at: [number, number][] = copies
  ): Object3D[] =>
    at.map(([offsetU, offsetV]) => {
      const drawn = placed.make();

      drawn.position.set(
        placed.at[0] + offsetU,
        placed.at[1],
        placed.at[2] + offsetV
      );
      drawn.userData[COPY_AT] = `${offsetU},${offsetV}`;
      parent.add(drawn);
      // Where it stands at once, not only once it's drawn: a unit marked since the last frame is picked where it stands
      //  (`unitAt`), not where its clone's matrices left it.
      drawn.updateMatrixWorld(true);

      return drawn;
    });

  // `placed` drawn at the copies `at` in place of those it was (`old`): a copy where it was already is kept as it is,
  //  one where it wasn't is made, and one that's no longer wanted is taken away. So panning across the world's wrap,
  //  where the copies in sight change a few at a time, makes and lets go of those few, not all of everything.
  const copiesKept = (
    placed: Placed,
    parent: Group,
    old: readonly Object3D[],
    at: [number, number][] = copies,
    letGo: (drawn: Object3D) => void = () => {}
  ): Object3D[] => {
    const had = new Map(
        old.map((drawn) => [drawn.userData[COPY_AT] as string, drawn])
      ),
      kept = at.map((offset) => {
        const key = `${offset[0]},${offset[1]}`,
          drawn = had.get(key);

        if (drawn === undefined) {
          return copiesOf(placed, parent, [offset])[0]!;
        }

        had.delete(key);

        return drawn;
      });

    had.forEach((drawn) => {
      letGo(drawn);
      letGoOfSkeletons(drawn);
      parent.remove(drawn);
    });

    return kept;
  };

  // What's laid on a chunk, at the copies it's drawn at.
  const overlayCopiesOf = (
    overlay: Placed & { span: [number, number] }
  ): Object3D[] =>
    copiesOf(
      overlay,
      land,
      overlayCopies(copies, overlay.span, extent, period.v, stopped)
    );

  // The unit's part of each of a marker's copies, its city apart.
  const unitParts = (drawn: readonly Object3D[]): Object3D[] =>
    drawn.flatMap((copy) => {
      const part = copy.getObjectByName(UNIT_PART);

      return part === undefined ? [] : [part];
    });

  // A walker's copies turned the way it faces: only its figures turn, its flag over them as ever. An aircraft's
  //  figures and flag as high as it's flown, off its stand.
  const pose = (walker: Walking): void =>
    walker.drawn.forEach((drawn) => {
      const figures = drawn.getObjectByName(FIGURES_PART),
        aloft = drawn.getObjectByName(ALOFT_PART);

      if (figures !== undefined) {
        figures.rotation.y = walker.facing;
      }

      if (aloft !== undefined) {
        aloft.position.set(...walker.aloft);
      }
    });

  // A shot's copies turned: a bottle's as far as it's tumbled `through` its flight, end over end, a turn and a half,
  //  and a stone's a turn over two ways; an arrow's and a bullet's streak's pointing the way it's going, the streak no
  //  longer than it's gone.
  const up = new Vector3(0, 1, 0),
    pointing = new Vector3();
  const tumble = (shot: {
    drawn: Object3D[];
    kind: ShotKind;
    through: number;
    heading: readonly [number, number, number];
  }): void =>
    shot.drawn.forEach((drawn) => {
      if (shot.kind === 'bottle') {
        drawn.rotation.set(shot.through * Math.PI * 3, 0, 0);
      } else if (shot.kind === 'stone') {
        drawn.rotation.set(
          shot.through * Math.PI * 2,
          shot.through * Math.PI,
          0
        );
      } else if (
        shot.kind === 'arrow' ||
        shot.kind === 'bullet' ||
        shot.kind === 'bomb'
      ) {
        drawn.quaternion.setFromUnitVectors(
          up,
          pointing.set(...shot.heading).normalize()
        );
      }

      // A bullet's streak grows from the muzzle over the first tenth of its flight, rather than reaching back into
      //  whoever fired it.
      if (shot.kind === 'bullet') {
        drawn.scale.set(1, Math.min(1, Math.max(0.01, shot.through * 10)), 1);
      }
    });

  // What a shot of `kind` is made of, as it's drawn, about its middle: a bullet's streak trails behind it.
  const shotMade = (kind: ShotKind): Object3D => {
    const group = new Group();

    if (kind === 'arrow') {
      const head = new Mesh(arrowHeadShape, iron);

      head.position.y = 0.04;
      group.add(new Mesh(shaftShape, wood), head);
    } else if (kind === 'bullet') {
      const streak = new Mesh(streakShape, streakGlow);

      streak.position.y = -0.045;
      group.add(streak);
    } else if (kind === 'shell') {
      group.add(new Mesh(shellShape, iron));
    } else if (kind === 'bomb') {
      group.add(new Mesh(bombShape, iron));
    } else if (kind === 'stone') {
      group.add(new Mesh(stoneShape, stone));
    } else {
      const alight = new Mesh(flameShape, flame);

      alight.position.y = 0.02;
      group.add(new Mesh(bottleShape, bottleGlass), alight);
    }

    return group;
  };

  // A marker's original, made from what it marks: casting shadows on the land, as the models will. A walker's drawn to
  //  fly (`flying`).
  const markerOf = (
    marker: TileMarker,
    flying = false,
    rigged = false
  ): Object3D => {
    const original = drawMarker(kit, marker, flying, rigged);

    // But for the room a city's buildings take (`MarkerKit#cityRoom`), of which nothing is drawn.
    original.traverse((object) => {
      object.castShadow =
        object instanceof Mesh && object.material !== kit.cityRoom;
    });

    return original;
  };

  // Every city's size and name it has had would be kept otherwise.
  const sweep = (): void => {
    if (kit.sweepDue) {
      kit.sweep([
        ...[...markers.values(), ...walkers.values()].flatMap(({ original }) =>
          original === undefined ? [] : [original]
        ),
        ...[...markers.values()].flatMap(({ idling }) =>
          idling === undefined ? [] : [idling.original]
        ),
      ]);
    }
  };

  // The rigged copy the unit `marker` marks idles with: its model's, where that has an idle clip.
  const idleRig = (marker: TileMarker): LoadedRig | null => {
    const model = marker.unit?.model,
      rig = model === undefined ? null : kit.rigOf(model);

    return rig !== null && rig.clips.has('idle') ? rig : null;
  };

  // A marker drawn idling, with its rig's copy, where it has one, made from its own original; or, for none, standing.
  const drawIdling = (
    placed: Marked,
    rig: LoadedRig | null,
    phase: number
  ): void => {
    const standing = placed.original!;

    if (rig === null) {
      placed.idling = undefined;
      placed.make = (): Object3D => standing.clone();

      return;
    }

    const original = markerOf(placed.marker, false, true);

    // Its figures shown or hidden as the standing ones are, mid-blink (`showFigures`).
    blinkAs(standing, original);

    placed.idling = { rig, original, phase };
    placed.make = copyOf(original, true);
  };

  // A marker's copies made afresh, as it's drawn now, its old ones let go of, with their skeletons.
  const redraw = (placed: Marked): void => {
    placed.drawn.forEach((drawn) => {
      markersGroup.remove(drawn);
      letGoOfSkeletons(drawn);
    });
    placed.drawn = copiesOf(placed, markersGroup, markerCopies);
  };

  // An idling marker's figures posed as its idle clip has them `seconds` in, by the clock, its own way into it.
  const poseIdling = (placed: Marked, seconds: number): void => {
    const { idling } = placed;

    if (idling !== undefined) {
      placed.drawn.forEach((drawn) =>
        poseFigures(drawn, idling.rig, 'idle', seconds + idling.phase, playing)
      );
    }
  };

  // A beast idling (`Beast`) drawn with its model's rigged copy, standing where its model's drawn and as big, as its
  //  copy's figure stands as the model does where its clip starts: or, where its rigged copy isn't had, none.
  const beastFigure = (key: string, beast: Beast): Object3D | null => {
    const rigged = specialRigs.get(beast.id);

    if (rigged === undefined) {
      return null;
    }

    const holder = new Group(),
      figure = cloneSkinned(rigged.rig.scene);
    let index = 0;

    holder.name = BEAST_IDLER;
    holder.userData.key = key;
    holder.matrixAutoUpdate = false;
    holder.matrix.fromArray(beast.matrix);
    figure.name = RIG_FIGURE;
    figure.traverse((object) => {
      const mesh = object as Mesh;

      if (mesh.isMesh) {
        mesh.material = rigged.materials[index++]!;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        // After the sea, as its model's drawn (`AFLOAT_ORDER`): on each mesh, as a group's order sorts it before all.
        if (rigged.afloat) {
          mesh.renderOrder = AFLOAT_ORDER;
        }
      }
    });
    holder.add(figure);

    return holder;
  };

  // A beast drawn with its model among its chunk's, or not, where its rigged copy's drawn in its place: at every copy
  //  of the chunk, as they share its model's matrices.
  const showBeast = (beast: Beast, shown: boolean): void => {
    (beast.matrices.array as Float32Array).set(
      shown ? beast.matrix : new Float32Array(16),
      beast.index * 16
    );
    beast.matrices.needsUpdate = true;
  };

  // Those of `beasts` idling drawn in `drawn`, a copy of the chunk that lays them, each in its model's place.
  const dressBeasts = (
    beasts: ReadonlyMap<string, Beast>,
    drawn: Object3D
  ): void =>
    beastIdlers.forEach((_, key) => {
      const beast = beasts.get(key),
        figure = beast === undefined ? null : beastFigure(key, beast);

      if (figure !== null) {
        drawn.add(figure);
      }
    });

  // The figures a beast idles with, in each of its chunk's copies.
  const beastFigures = (key: string): Object3D[] => {
    const chunk = beastIdlers.get(key)?.chunk;

    return (
      chunk === undefined ? [] : overlays.get(chunk)?.drawn ?? []
    ).flatMap((drawn) =>
      drawn.children.filter(
        (child) => child.name === BEAST_IDLER && child.userData.key === key
      )
    );
  };

  // A beast idling standing again, drawn with its model, its rigged copy's figures let go of.
  const standBeast = (key: string): void => {
    const idler = beastIdlers.get(key),
      beast =
        idler === undefined
          ? undefined
          : overlays.get(idler.chunk)?.beasts.get(key);

    beastFigures(key).forEach((figure) => {
      figure.removeFromParent();
      letGoOfSkeletons(figure);
    });

    if (beast !== undefined) {
      showBeast(beast, true);
    }

    beastIdlers.delete(key);
  };

  // The beasts idling posed as their clips have them `seconds` in, by the clock, each from when it began, after its
  //  own while standing (`BEAST_STAGGER`).
  const poseBeasts = (seconds: number): void =>
    beastIdlers.forEach(({ chunk, start }, key) => {
      const beast = overlays.get(chunk)?.beasts.get(key),
        rig = beast === undefined ? undefined : specialRigs.get(beast.id)?.rig;

      if (rig !== undefined) {
        beastFigures(key).forEach((figure) =>
          poseFigures(
            figure,
            rig,
            'idle',
            Math.max(
              0,
              seconds - start - (idlePhase(key) / IDLE_SPREAD) * BEAST_STAGGER
            ),
            playing
          )
        );
      }
    });

  // A wake's foam (`Stage#wake`), or a swimming shoal's (`swim`): drawn at every copy of the world, laid again as its
  //  shape changes, gone with `at` null.
  const drawWake = (
    id: string,
    at: readonly [number, number, number] | null,
    shape: FoamShape = { corners: [], looks: [] }
  ): void => {
    const old = wakes.get(id);

    if (at === null) {
      old?.drawn.forEach((drawn) => markersGroup.remove(drawn));
      old?.shape.dispose();
      wakes.delete(id);

      return;
    }

    const made = new BufferGeometry();

    made.setAttribute(
      'position',
      new BufferAttribute(Float32Array.from(shape.corners), 3)
    );
    made.setAttribute(
      'foamLook',
      new BufferAttribute(Float32Array.from(shape.looks), 2)
    );

    const wake = old ?? {
      at,
      shape: made,
      make: (): Object3D => {
        const mesh = new Mesh(wake.shape, foam);

        // Over the sea, and what swims in it, as it's seen through.
        mesh.renderOrder = FOAM_ORDER;

        return mesh;
      },
      drawn: [],
    };

    if (old === undefined) {
      wake.drawn = copiesOf(wake, markersGroup, markerCopies);
      wakes.set(id, wake);
    } else {
      old.shape.dispose();
      old.shape = made;
      old.drawn.forEach((drawn) => {
        (drawn as Mesh).geometry = made;
      });
    }

    wake.at = at;
    wake.drawn.forEach((drawn, copy) => {
      const [offsetU, offsetV] = markerCopies[copy] ?? [0, 0];

      drawn.position.set(at[0] + offsetU, at[1], at[2] + offsetV);
    });
  };

  // A fish's splash (`SwimmerLaid#splash`) in its chunk's overlay taken away, while it swims, each of its points where
  //  its first is, so it's nothing: what it was, to put back; nothing for a fish with none.
  const hideSplash = (
    geometry: BufferGeometry,
    [first, count]: readonly [number, number]
  ): Float32Array | null => {
    if (count === 0) {
      return null;
    }

    const position = geometry.getAttribute('position') as BufferAttribute;

    // Its own copy of its points, the first time a splash is taken away from it: the land keeps what it laid, to give
    //  again as it was. As long as it was, so only what changes is sent again.
    if (geometry.userData[OWN_POINTS] !== true) {
      position.array = (position.array as Float32Array).slice();
      geometry.userData[OWN_POINTS] = true;
    }

    const points = position.array as Float32Array,
      kept = points.slice(first * 3, (first + count) * 3);

    for (let point = 1; point < count; point++) {
      points.set(kept.subarray(0, 3), (first + point) * 3);
    }

    position.addUpdateRange(first * 3, count * 3);
    position.needsUpdate = true;

    return kept;
  };

  // A fish's splash put back as it was (`hideSplash`).
  const showSplash = (
    geometry: BufferGeometry,
    [first]: readonly [number, number],
    kept: Float32Array | null
  ): void => {
    if (kept === null) {
      return;
    }

    const position = geometry.getAttribute('position') as BufferAttribute;

    (position.array as Float32Array).set(kept, first * 3);
    position.addUpdateRange(first * 3, kept.length);
    position.needsUpdate = true;
  };

  // A fish (`Beast`) posed as it swims (`swimPose`), `seconds` after it began, in its chunk, whose corner is `corner`:
  //  its matrix among its model's, as its plant's is laid (`plantMatrix`), so it's as laid where it begins.
  const poseFish = (
    beast: Beast,
    { swimmer, scale }: SwimmerLaid,
    [cu, cv]: readonly [number, number],
    seconds: number
  ): void => {
    const { at, facing, raised } = swimPose(swimmer, seconds);

    plantMatrix(
      [at[0] - cu, at[1], at[2] - cv],
      facing,
      raised,
      scale,
      beast.matrices.array as Float32Array,
      beast.index * 16
    );
    beast.matrices.needsUpdate = true;
  };

  // The foam of the fish swimming (`swimTrails`, `swimRings`), `seconds` in by the clock, as one wake from the first's
  //  place, at the sea's surface; or none, with none swimming.
  const swimmersFoam = (seconds: number): void => {
    const corners: number[] = [],
      looks: number[] = [];
    let origin: readonly [number, number, number] | undefined;

    swimming.forEach(({ chunk, start }, fish) => {
      const laid = overlays.get(chunk)?.swimmers.get(fish);

      if (laid === undefined) {
        return;
      }

      const { swimmer } = laid,
        // At the sea's surface, as ships' wakes are, whichever's first.
        [ou, , ov] = (origin ??= [swimmer.home[0], 0, swimmer.home[2]]),
        place = (shape: FoamShape, [u, v]: readonly [number, number]) => {
          for (let k = 0; k < shape.corners.length; k += 3) {
            corners.push(
              shape.corners[k]! + u - ou,
              shape.corners[k + 1]!,
              shape.corners[k + 2]! + v - ov
            );
          }

          looks.push(...shape.looks);
        };

      swimTrails(swimmer, seconds - start).forEach((run) =>
        place(wakeShape(run, SWIM_FOAM), run[0]!.at)
      );
      swimRings(swimmer, seconds - start).forEach(({ at, age }) =>
        place(ringShape(age), at)
      );
    });

    drawWake(
      SWIMMERS_FOAM,
      origin === undefined || corners.length === 0 ? null : origin,
      { corners, looks }
    );
  };

  // How low and high the land laid now goes, for the sun's shadows to be drawn over what's seen of it: sea level both,
  //  with none laid.
  const landHeights = (): [number, number] =>
    heightsOf([...chunks.values()].map(({ geometry }) => geometry));
  // How far from what's seen a piece of the land can be and still shade it (`shadeReach`): any way off, until the
  //  camera's first placed.
  let shadeBy = Infinity;

  // The page's pixels a world unit is across where the camera looks, as last placed.
  let pixelsPerUnit = Infinity;

  // A chunk's land drawn with all its triangles, or, small enough on the screen, with its coarse ones (`coarseSeen`).
  const detailOf = (geometry: BufferGeometry): void => {
    const { fine, cell } = geometry.userData[DETAIL] as Detail,
      all = geometry.index?.count ?? 0;

    if (cell !== null && coarseSeen(cell, pixelsPerUnit)) {
      geometry.setDrawRange(fine, all - fine);
    } else {
      geometry.setDrawRange(0, fine);
    }
  };

  // The camera placed for `orbit`, and what follows it: the sun, the haze, the sea and the cloud, how fine the land's
  //  drawn, and how the yields' icons lean. Whichever of the cameras it's for.
  const aim = (
    orbit: Orbit,
    height: number,
    seen: { u: number | null; v: number | null }
  ): void => {
    const [u, v] = orbit.focus,
      heights = landHeights(),
      { near, far } = aimCameras(camera, sun, orbit, height, seen, heights);

    shadeBy = shadeReach(heights[0], heights[1] + STANDS_OVER, SUN_FROM);

    // The land drawn coarser from far off, every chunk alike, so their edges meet.
    const perUnit =
      viewHeight /
      (2 * Math.tan((camera.fov * Math.PI) / 180 / 2)) /
      orbit.distance;

    if (perUnit !== pixelsPerUnit) {
      pixelsPerUnit = perUnit;
      chunks.forEach(({ geometry }) => detailOf(geometry));
    }

    fog.near = near;
    fog.far = far;

    // The sea's surface under the camera, as far as it sees.
    water.follow(
      u,
      v,
      far * 2.2,
      sun.position.clone().sub(sun.target.position)
    );
    clouds.follow(u, v, far * 2.2);

    // The yields' icons are smaller, the lower the camera looks, so they still fit their squares.
    yields.lean(orbit.pitch);
    asides.forEach((aside) => aside.yields.lean(orbit.pitch));
  };

  // The map's own camera, as last placed (`view`), to go back to once an aside's drawn.
  let mapView: Parameters<typeof aim> | null = null;

  const view = (
    orbit: Orbit,
    height: number,
    seen: { u: number | null; v: number | null } = period,
    others: readonly Orbit[] = []
  ): void => {
    const sight = sightOfAll([orbit, ...others], seen);

    mapView = [orbit, height, seen];
    aim(orbit, height, seen);

    // Stopped at the poles: none of the world past them, as the 2D map shows nothing past its locked edges, but the
    //  cloud that covers what's never been seen, carried on past them (#2483), with the sea under its edge.
    water.pastThePoles(seen.v !== null);
    clouds.pastThePoles(seen.v !== null);
    overlayMaterial.clippingPlanes =
      seen.u === null
        ? seen.v === null
          ? edges
          : sides
        : seen.v === null
        ? poles
        : null;
    hazeMaterial.clippingPlanes = overlayMaterial.clippingPlanes;
    glowing.clippingPlanes = overlayMaterial.clippingPlanes;
    smoking.clippingPlanes = overlayMaterial.clippingPlanes;
    burning.clippingPlanes = overlayMaterial.clippingPlanes;
    burningDepth.clippingPlanes = overlayMaterial.clippingPlanes;
    // Rivers' water too, so a course across the poles' water stops at them.
    riverWater.clippingPlanes = overlayMaterial.clippingPlanes;
    highlightMaterial.clippingPlanes = overlayMaterial.clippingPlanes;
    namesMaterial.clippingPlanes = overlayMaterial.clippingPlanes;
    namesThroughMaterial.clippingPlanes = overlayMaterial.clippingPlanes;
    raisedNamesMaterial.clippingPlanes = overlayMaterial.clippingPlanes;
    raisedNamesThroughMaterial.clippingPlanes = overlayMaterial.clippingPlanes;
    battleThroughMaterial.clippingPlanes = overlayMaterial.clippingPlanes;
    lines.clippingPlanes = overlayMaterial.clippingPlanes;
    plantModels.forEach(({ parts }) =>
      parts.forEach(({ material }) => {
        material.clippingPlanes = overlayMaterial.clippingPlanes;
      })
    );
    // And the beasts idling in their models' place, so none's cut away, nor drawn past the poles, as its model isn't.
    specialRigs.forEach(({ materials }) =>
      materials.forEach((material) => {
        material.clippingPlanes = overlayMaterial.clippingPlanes;
      })
    );
    stopped = seen.v === null;

    // The copies of the world the haze doesn't hide: when they change, every chunk is drawn at the new ones. And the
    //  markers', nearer.
    const inSight = sight.land,
      // What's laid past the poles is drawn round the world too when they're stopped at.
      key = `${inSight.join(';')}${stopped ? ' stopped' : ''}`,
      markersInSight = sight.markers,
      markersKey = markersInSight.join(';');

    if (key !== copiesKey) {
      copies = inSight;
      copiesKey = key;
      // Each kept where it's still wanted (`copiesKept`), and made only where it's new.
      chunks.forEach((chunk) => {
        chunk.drawn = copiesKept(chunk, land, chunk.drawn);
      });
      overlays.forEach((overlay) => {
        // A copy's plants are let go of with it, but not their matrices' buffer, which the copies kept still draw
        //  from (`letGoOfPlantsAlone`): that goes when what's laid there is laid again, or the stage goes.
        overlay.drawn = copiesKept(
          overlay,
          land,
          overlay.drawn,
          overlayCopies(copies, overlay.span, extent, period.v, stopped),
          letGoOfPlantsAlone
        );
      });
      // Its beasts idling, those made afresh with the new copies too, posed as they were last.
      poseBeasts(beastSeconds);

      if (yieldsPlaced !== null) {
        yieldsPlaced.drawn = copiesKept(
          yieldsPlaced,
          yieldsGroup,
          yieldsPlaced.drawn
        );
      }

      [highlightPlaced, workedPlaced, bordersPlaced, namesPlaced].forEach(
        (placed) => {
          if (placed !== null) {
            placed.drawn = copiesKept(placed, highlightGroup, placed.drawn);
          }
        }
      );

      battleLightsPlaced.forEach((placed) => {
        placed.drawn = copiesKept(placed, highlightGroup, placed.drawn);
      });

      asides.forEach(({ group, placed }) =>
        placed.forEach((each) => {
          each.drawn = copiesKept(each, group, each.drawn);
        })
      );
    }

    if (markersKey !== markerCopiesKey) {
      markerCopies = markersInSight;
      markerCopiesKey = markersKey;

      const ordered = new Set<Object3D>();

      [
        ...markers.values(),
        ...walkers.values(),
        ...puffs.values(),
        ...wakes.values(),
        ...shots.values(),
      ].forEach((marker) => {
        // Each kept where it's still wanted (`copiesKept`), as it is, and made only where it's new.
        marker.drawn = copiesKept(
          marker,
          markersGroup,
          marker.drawn,
          markerCopies
        );
        marker.drawn.forEach((drawn) => ordered.add(drawn));
      });
      // In the order they'd be in all made afresh, after whatever else is there: where badges overlap, the later's
      //  over the earlier, and which that is mustn't turn on which copies were kept.
      markersGroup.children = [
        ...markersGroup.children.filter((child) => !ordered.has(child)),
        ...ordered,
      ];
      walkers.forEach(pose);
      // Posed as they were, mid-stride, not standing for a frame; and those idling, as they were last posed.
      walkers.forEach(({ drawn, rig, posed }) => {
        if (rig !== null && posed !== null) {
          drawn.forEach((copy) =>
            poseFigures(
              copy,
              rig,
              posed.role,
              posed.seconds,
              playing,
              posed.before,
              posed.under
            )
          );
        }
      });
      idlers.forEach((key) => {
        const placed = markers.get(key);

        if (placed !== undefined) {
          poseIdling(placed, idleSeconds);
        }
      });
      puffs.forEach(({ material, through, size, flashes }) =>
        shapePuff(material, through, size, flashes)
      );
      shots.forEach(tumble);
      // The copies made afresh are from the kit's materials: those faded, faded again, with those kept.
      walkers.forEach((walker) => {
        if (walker.opacity < 1) {
          fade(walker.drawn, walker.opacity, walker.faded);
        }
      });
      markers.forEach((marker) => {
        if (marker.faded !== undefined && (marker.opacity ?? 1) < 1) {
          fade(unitParts(marker.drawn), marker.opacity ?? 1, marker.faded);
        }
      });
    }
  };

  // A set's plants, each model's at each copy of each chunk drawn fewer when they're small on the screen (`plantsKept`),
  //  by how deep into the view the nearest of them is, the same share for each of the model's parts, as they share its
  //  matrices.
  const reach = new Sphere(),
    offset = new Vector3(),
    forward = new Vector3(),
    shares = new Map<InstancedBufferAttribute, number>(),
    thinCopy = (copy: Object3D, focal: number): void => {
      shares.clear();
      copy.children.forEach((child) => {
        const all = child.userData[ALL_PLANTS] as number | undefined,
          mesh = child as InstancedMesh;

        if (all === undefined || mesh.boundingSphere === null) {
          return;
        }

        let share = shares.get(mesh.instanceMatrix);

        if (share === undefined) {
          reach.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld);
          // How deep into the view the nearest of them is, along the way the camera looks.
          share = plantsKept(
            Math.max(
              0,
              offset.subVectors(reach.center, camera.position).dot(forward) -
                reach.radius
            ),
            focal
          );
          shares.set(mesh.instanceMatrix, share);
        }

        // Never fewer than the fewest they're thinned to by distance: from far off they're the wood's colour.
        mesh.count = Math.ceil(
          all * Math.max(PLANTS_THIN_LEAST, share * plantShare)
        );
      });
    };
  // Whether any plants that sway in the wind, or a glow or flames, were in sight when last drawn (`swaysInSight`).
  let swaySeen = false;

  // The share of a set's plants drawn at the most, whether the sun's shadows are drawn, and whether the plants sway
  //  (`Stage#quality`).
  let plantShare = 1,
    shadows = true,
    windy = true;

  // The page's pixels a thing one unit tall stands, one unit deep into the view, as last drawn.
  let focal = 0;

  const inSight = new Frustum(),
    seenFrom = new Matrix4(),
    // Whether any of a copy's plants that sway, or its ruin's glow or its city's flames, which reach further than the
    //  land they're laid on might, are in sight. With no wind (`windy`) the plants are still, so only the glow and the
    //  flames are looked for: no frame's drawn for a wood that doesn't move.
    swaysInSight = (copy: Object3D): boolean => {
      const spheres = [
        ...(windy
          ? [
              (copy as Mesh).geometry?.boundingSphere ?? null,
              ...copy.children
                .filter(
                  (child) =>
                    ((child as InstancedMesh).material as Material | undefined)
                      ?.userData?.[SWAYS] === true
                )
                .map((child) => (child as InstancedMesh).boundingSphere),
            ]
          : []),
        ...copy.children
          .filter(
            (child) =>
              (child as Mesh).material === glowing ||
              (child as Mesh).material === burning ||
              (child as Mesh).material === smoking
          )
          .map((child) => (child as Mesh).geometry.boundingSphere),
      ];

      return spheres.some((sphere) => {
        if (sphere === null || sphere.radius <= 0) {
          return false;
        }

        return inSight.intersectsSphere(
          reach.copy(sphere).applyMatrix4(copy.matrixWorld)
        );
      });
    },
    // How deep into the view a point is, along the way the camera looks (`forward`, as `thinPlants` leaves it).
    depthOf = (at: Vector3): number =>
      offset.subVectors(at, camera.position).dot(forward),
    thinPlants = (): void => {
      camera.getWorldDirection(forward);
      inSight.setFromProjectionMatrix(
        seenFrom.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse
        )
      );

      // The page's pixels a thing one unit tall stands, one unit deep into the view.
      focal = viewHeight / (2 * Math.tan((camera.fov * Math.PI) / 180 / 2));

      swaySeen = false;
      overlays.forEach(({ drawn }) => {
        for (const copy of drawn) {
          thinCopy(copy, focal);
          swaySeen ||= copy.userData[SWAYS] === true && swaysInSight(copy);
        }
      });
    };

  // The land and what's laid on it are drawn, and cast shadows, only where they're seen or could shade something
  //  seen. Every chunk has a copy at each of the world's copies in sight, most of them nowhere near the view, and
  //  three.js walks each one's pieces every frame, for the screen and again for the sun's shadows, whose box, fitted
  //  round what the camera sees, takes in several times the land that's on the screen far out. So a copy all too far
  //  off isn't shown, which three.js skips whole; and of one that is, each piece casts a shadow only if it's near
  //  enough itself. After `thinPlants`, which works out what's in sight.
  const shading = new Frustum(),
    piece = new Sphere(),
    at = new Vector3(),
    boxed = new Box3(),
    sphereOf = (drawn: Object3D): Sphere | null =>
      (drawn as InstancedMesh).boundingSphere ??
      (drawn as Mesh).geometry?.boundingSphere ??
      null,
    // Round a copy and all that's on it, where it stands, worked out once: it doesn't move. With room for what moves
    //  on it (`COPY_SLACK`).
    boundsOf = (copy: Object3D): Sphere => {
      let bounds = copy.userData[BOUNDS] as Sphere | undefined;

      if (bounds === undefined) {
        bounds = new Sphere();
        bounds.makeEmpty();

        for (const each of [copy, ...copy.children]) {
          const sphere = sphereOf(each);

          if (sphere !== null) {
            bounds.union(piece.copy(sphere).applyMatrix4(each.matrixWorld));
          } else if (!boxed.setFromObject(each).isEmpty()) {
            bounds.union(boxed.getBoundingSphere(piece));
          }
        }

        bounds.radius += COPY_SLACK;
        copy.userData[BOUNDS] = bounds;
      }

      return bounds;
    },
    shadeOne = (drawn: Object3D): void => {
      if (drawn.userData[CASTS] !== true) {
        return;
      }

      const sphere = sphereOf(drawn);

      if (sphere === null) {
        drawn.castShadow = true;

        return;
      }

      piece.copy(sphere).applyMatrix4(drawn.matrixWorld);
      // What's laid as instances, a copy's plants and the like, casts nothing once the nearest of it is small on the
      //  screen (`shadowSeen`), by how tall the tallest stands: a Wonder's model goes on casting from a little further
      //  off than a wood does.
      const tall = drawn.userData[TALL] as number | undefined,
        depth = depthOf(piece.center) - piece.radius;

      drawn.castShadow =
        shading.intersectsSphere(piece) &&
        (tall === undefined || shadowSeen(depth, focal, tall));

      // A special's models, its beasts or its fish, its rocks or its derrick, and a pond's ducks, aren't drawn at all
      //  once the nearest is smaller still (`modelSeen`). A wood's plants are, thinned (`thinPlants`): they're the
      //  wood's colour from far off. And a Wonder's model is, as its city's buildings round it are.
      if (tall !== undefined && drawn.userData[SPECK] === true) {
        drawn.visible = modelSeen(depth, focal, tall);
      }
    },
    shadeCopy = (copy: Object3D): void => {
      const bounds = boundsOf(copy);

      copy.visible = bounds.isEmpty() || shading.intersectsSphere(bounds);

      if (copy.visible) {
        shadeOne(copy);
        copy.children.forEach(shadeOne);
      }
    },
    // A unit's or a city's copy, by where it stands, with room for all of it (`MARKER_REACH`): shown only where it's
    //  seen or could shade something seen, so none of what's on it is gathered to draw (`gatherCopies`), or walked by
    //  three.js, where it isn't. A copy's own `visible` is no one else's: what blinks or flashes is a part of it.
    //  What's over it, its badge and its flag's labels, is as big on the screen however far off, so reaches further
    //  across the world the further it is (`MARKER_SHARE`).
    shadeMarker = (copy: Object3D): void => {
      piece.center.setFromMatrixPosition(copy.matrixWorld);
      piece.radius =
        MARKER_REACH +
        MARKER_SHARE *
          2 *
          Math.tan((camera.fov * Math.PI) / 180 / 2) *
          piece.center.distanceTo(camera.position);
      copy.visible = shading.intersectsSphere(piece);
      // Whether any of its models could be big enough on the screen to be drawn (`modelSeen`), by the nearest any
      //  could be: where none could, they aren't gathered at all, only what's over them (`gatherCopies`).
      copy.userData[MODELS] = modelSeen(
        depthOf(piece.center) - MARKER_REACH,
        focal
      );
    },
    // Whether a marker's mesh casts its shadow now: not once it's small on the screen (`shadowSeen`).
    castsNow = (mesh: Mesh): boolean =>
      shadows &&
      mesh.castShadow &&
      shadowSeen(depthOf(at.setFromMatrixPosition(mesh.matrixWorld)), focal),
    // The markers' meshes big enough on the screen to be drawn (`modelSeen`), of those gathered.
    seenNow: Mesh[] = [],
    modelsSeen = (meshes: readonly Mesh[]): Mesh[] => {
      seenNow.length = 0;
      meshes.forEach((mesh) => {
        if (
          modelSeen(depthOf(at.setFromMatrixPosition(mesh.matrixWorld)), focal)
        ) {
          seenNow.push(mesh);
        }
      });

      return seenNow;
    },
    // Where each marker that moves is now. One standing where it's drawn isn't asked: it's placed as it's made
    //  (`copiesOf`) and never moves after, and far out, where every unit and city of a late game is in the view at once,
    //  asking each part of each of them was a quarter of a frame. Those that do move are the ones walking, the wakes,
    //  smoke and shots, and the ones standing that are posed by an idle clip.
    placeMarkers = (): void => {
      const place = ({ drawn }: { drawn: readonly Object3D[] }): void =>
        drawn.forEach((copy) => copy.updateMatrixWorld());

      markersGroup.updateWorldMatrix(false, false);
      walkers.forEach(place);
      wakes.forEach(place);
      puffs.forEach(place);
      shots.forEach(place);
      idlers.forEach((key) => {
        const placed = markers.get(key);

        if (placed !== undefined) {
          place(placed);
        }
      });
    },
    // Where everything is now: all of it asked, but the markers (`placeMarkers`). Each of the scene's own children
    //  places itself (`matrixAutoUpdate`): one that didn't would have to be placed by hand.
    placeAll = (): void => {
      scene.updateWorldMatrix(false, false);
      scene.children.forEach((child) => {
        if (child === markersGroup) {
          placeMarkers();
        } else {
          child.updateMatrixWorld();
        }
      });
    },
    shadeLand = (): void => {
      // With no shadows drawn, nothing out of sight is kept to shade what's in it.
      widenedBy(inSight, shadows ? shadeBy : 0, shading);
      chunks.forEach(({ drawn }) => drawn.forEach(shadeCopy));
      overlays.forEach(({ drawn }) => drawn.forEach(shadeCopy));
      markers.forEach(({ drawn }) => drawn.forEach(shadeMarker));
      walkers.forEach(({ drawn }) => drawn.forEach(shadeMarker));
    };

  // The scene drawn through the camera as it's placed now.
  const drawScene = (): void => {
    // Where everything is now, once, here rather than as three.js draws (`matrixWorldAutoUpdate`): the plants are
    //  thinned and the badges gathered by it. And where the camera is, which three.js works out itself as well.
    placeAll();
    camera.updateMatrixWorld();
    thinPlants();
    shadeLand();
    // What the markers draw together, gathered at once: their badges, and their meshes as instances, as the camera
    //  sees them and the sun's shadows fall.
    const drawn = gatherCopies(
      markersGroup,
      (copy) => copy.userData[MODELS] !== false
    );

    if (backdrop) {
      // No flags, health bars or cities' names on a picture.
      drawn.sprites.forEach((sprite) => sprite.layers.disableAll());
      badges.mesh.visible = false;
    } else {
      badges.draw(drawn.sprites, camera);
    }
    instances.draw(
      modelsSeen(drawn.meshes),
      camera,
      sun.shadow.camera,
      undefined,
      castsNow
    );
    renderer.render(scene, camera);
  };

  // A band of squares lit for a city (`setWorked`), as one, from the world's origin, as its points are, drawn as a
  //  battle's square is.
  const workedBand = (
    mesh: HighlightMesh
  ): Placed & { geometry: BufferGeometry } => {
    const geometry = new BufferGeometry();

    geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
    geometry.setAttribute(
      'color',
      new BufferAttribute(
        litColours(mesh.brightness, WORKED_TONES, WORKED_LIGHT),
        4
      )
    );
    geometry.setIndex(new BufferAttribute(mesh.indices, 1));
    geometry.computeBoundingSphere();

    return {
      geometry,
      at: [0, 0, 0],
      make: () => {
        const band = new Mesh(geometry, highlightMaterial),
          through = new Mesh(geometry, battleThroughMaterial);

        band.renderOrder = HIGHLIGHT_ORDER;
        through.renderOrder = HIGHLIGHT_ORDER;
        band.add(through);

        return band;
      },
      drawn: [],
    };
  };

  // What an aside shows taken away, its own yields' icons kept, to be shown again.
  const clearAside = (aside: Aside): void => {
    aside.group.clear();
    aside.worked?.dispose();
    aside.worked = null;
    aside.placed = [];
  };

  const letGoOfAside = (id: string): void => {
    const aside = asides.get(id);

    if (aside === undefined) {
      return;
    }

    clearAside(aside);
    aside.yields.dispose();
    scene.remove(aside.group);
    asides.delete(id);
  };

  return {
    render: drawScene,
    setAside: (id, shows): void => {
      if (shows === null) {
        letGoOfAside(id);

        return;
      }

      let aside = asides.get(id);

      if (aside === undefined) {
        aside = {
          group: new Group(),
          yields: new YieldIcons(
            yieldIcon ?? ((): null => null),
            yieldDrawing ?? ((): null => null)
          ),
          worked: null,
          placed: [],
        };
        aside.group.visible = false;
        scene.add(aside.group);
        asides.set(id, aside);
      }

      clearAside(aside);

      const { group, yields: icons } = aside;

      if (shows.worked !== null && shows.worked.indices.length > 0) {
        const band = workedBand(shows.worked);

        aside.worked = band.geometry;
        aside.placed.push(band);
      }

      if (icons.set(shows.yields) !== null) {
        aside.placed.push({
          at: [0, 0, 0],
          make: () => icons.make(),
          drawn: [],
        });
      }

      aside.placed.forEach((placed) => {
        placed.drawn = copiesOf(placed, group);
      });
    },
    drawAside: (id, orbit, height, [width, down], to): void => {
      const on = to.getContext('2d');

      if (on === null || mapView === null || !(width > 0) || !(down > 0)) {
        return;
      }

      // As sharp as the map is, or less where it's bigger than the map's canvas, which it's drawn on first.
      const ratio = Math.min(
          renderer.getPixelRatio(),
          canvas.width / width,
          canvas.height / down
        ),
        // Whole pixels that three.js gives back as they are, once taken in the page's pixels: it rounds a viewport
        //  down when it's set again, as it is after the shadows are drawn, which would leave a line at the edge undrawn.
        pixels = [width, down].map((side) => {
          let whole = Math.max(1, Math.floor(side * ratio));

          while (
            whole > 1 &&
            Math.floor(
              (whole / renderer.getPixelRatio()) * renderer.getPixelRatio()
            ) !== whole
          ) {
            whole--;
          }

          return whole;
        }) as [number, number],
        [across, tall] = pixels,
        // three.js takes these in the page's pixels, and makes them the canvas's.
        box = pixels.map((side) => side / renderer.getPixelRatio()) as [
          number,
          number
        ],
        map = {
          aspect: camera.aspect,
          viewHeight,
          size: renderer.getSize(new Vector2()),
        },
        own = asides.get(id)?.group,
        // The map's own lit squares and yields, not shown here.
        hidden = [
          yieldsGroup,
          ...(highlightPlaced?.drawn ?? []),
          ...(workedPlaced?.drawn ?? []),
        ].filter(({ visible }) => visible);

      viewHeight = down;
      camera.aspect = width / down;
      badges.scaled(map.viewHeight / down);
      hidden.forEach((drawn) => (drawn.visible = false));

      if (own !== undefined) {
        own.visible = true;
      }

      renderer.setViewport(0, 0, ...box);
      renderer.setScissor(0, 0, ...box);
      renderer.setScissorTest(true);

      try {
        aim(orbit, height, mapView[2]);
        drawScene();

        if (to.width !== across || to.height !== tall) {
          to.width = across;
          to.height = tall;
        }

        // At once, while it's still there: the canvas isn't kept from one frame to the next.
        on.drawImage(
          canvas,
          0,
          canvas.height - tall,
          across,
          tall,
          0,
          0,
          across,
          tall
        );
      } finally {
        // The map's own again, as it was.
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, map.size.x, map.size.y);

        if (own !== undefined) {
          own.visible = false;
        }

        hidden.forEach((drawn) => (drawn.visible = true));
        badges.scaled(1);
        viewHeight = map.viewHeight;
        camera.aspect = map.aspect;
        aim(...mapView);
      }
    },
    clearCloud: (now, seconds): boolean => water.clear(now, seconds),
    quality: ({ shadowMap, plants, wind }): void => {
      plantShare = plants;
      windy = wind;
      shadows = shadowMap > 0;
      sun.castShadow = shadows;

      if (shadows) {
        sun.shadow.mapSize.set(shadowMap, shadowMap);
      }

      // The map let go of where it's no longer drawn into, or is another size now: three.js makes one as it next
      //  draws shadows.
      if (sun.shadow.map !== null && sun.shadow.map.width !== shadowMap) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    },
    showGrid: (shown): void => {
      lines.visible = shown;
    },
    colours: (colours): void => {
      renderer.toneMapping = TONES[colours];
    },
    resize: (width, height, pixelRatio): void => {
      viewHeight = height;
      renderer.setPixelRatio(pixelRatio);
      // The canvas's own size only: the page's stylesheet sizes its box.
      renderer.setSize(width, height, false);
      camera.aspect = height > 0 ? width / height : 1;
      camera.updateProjectionMatrix();
    },
    setChunk: (i, j, mesh): void => {
      const key = `${i},${j}`,
        geometry = new BufferGeometry();

      geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
      geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
      geometry.setAttribute('color', new BufferAttribute(mesh.colours, 3));
      // How much of each surface the ground is, from 0 to 1.
      geometry.setAttribute(
        'surfacesA',
        new BufferAttribute(mesh.surfacesA, 4, true)
      );
      geometry.setAttribute(
        'surfacesB',
        new BufferAttribute(mesh.surfacesB, 4, true)
      );
      // How much of what the ground's blended from is water, for wet ground at the waterline.
      geometry.setAttribute('shore', new BufferAttribute(mesh.shore, 1, true));
      // Which points are on squares never seen, where the grid's lines aren't drawn.
      geometry.setAttribute('unseen', new BufferAttribute(mesh.unseen, 1));
      // Its triangles, and after them those it's drawn with from far off (`detailOf`), in the one buffer.
      const indices = new Uint32Array(
        mesh.indices.length + (mesh.coarse?.indices.length ?? 0)
      );

      indices.set(mesh.indices);
      indices.set(mesh.coarse?.indices ?? [], mesh.indices.length);
      geometry.setIndex(new BufferAttribute(indices, 1));
      geometry.userData[DETAIL] = {
        fine: mesh.indices.length,
        cell: mesh.coarse?.cell ?? null,
      } satisfies Detail;
      detailOf(geometry);
      geometry.computeBoundingSphere();

      const old = chunks.get(key);

      if (old !== undefined) {
        old.drawn.forEach((drawn) => land.remove(drawn));
        old.geometry.dispose();
        old.river?.dispose();
      }

      // Its rivers' water, with the land.
      let river: BufferGeometry | null = null;

      if (mesh.river !== null) {
        river = new BufferGeometry();
        river.setAttribute(
          'position',
          new BufferAttribute(mesh.river.positions, 3)
        );
        river.setIndex(new BufferAttribute(mesh.river.indices, 1));

        // How white its water is at each point (`riverMaterial.ts`).
        river.setAttribute('foam', new BufferAttribute(mesh.river.foam, 1));
        // How far into the water each is, from its bank to its middle, and how much it's the sea's, at a mouth.
        river.setAttribute('deep', new BufferAttribute(mesh.river.deep, 1));
        river.setAttribute('toSea', new BufferAttribute(mesh.river.toSea, 1));
        // How high the land under each is, where the sea's surface is drawn over it.
        river.setAttribute('land', new BufferAttribute(mesh.river.land, 1));
        river.setAttribute('flow', new BufferAttribute(mesh.river.flow, 2));
        river.computeVertexNormals();
        river.computeBoundingSphere();
      }

      const chunk: Placed & {
        geometry: BufferGeometry;
        river: BufferGeometry | null;
      } = {
        geometry,
        river,
        at: [mesh.u, 0, mesh.v],
        make: () => {
          const drawn = new Mesh(geometry, material),
            gridLines = new Mesh(geometry, lines);

          // Flat land, as what's never been seen far from any that has is, has nothing to shade: it's left out of
          //  the sun's shadow map, which every such chunk the sun's box takes in would otherwise be drawn into again.
          drawn.castShadow = !mesh.flat;
          drawn.userData[CASTS] = !mesh.flat;
          drawn.receiveShadow = true;
          // After the sea and before the square under the pointer's light (`GRID_ORDER`), as each is seen through.
          gridLines.renderOrder = GRID_ORDER;
          drawn.add(gridLines);

          if (river !== null) {
            const water = new Mesh(river, riverWater);

            water.receiveShadow = true;
            drawn.add(water);
          }

          return drawn;
        },
        drawn: [],
      };

      chunk.drawn = copiesOf(chunk, land);
      chunks.set(key, chunk);
      water.setChunk(mesh);
    },
    setOverlay: (i, j, mesh): void => {
      const key = `${i},${j}`,
        old = overlays.get(key);

      if (old !== undefined) {
        old.drawn.forEach((drawn) => {
          letGoOfPlants(drawn);
          letGoOfSkeletons(drawn);
          land.remove(drawn);
        });
        old.geometry.dispose();
        old.haze?.dispose();
        old.glow?.dispose();
        old.smoke?.dispose();
        old.fire?.dispose();
        old.water?.dispose();
        old.beasts.forEach((_, beast) => {
          if (beastsAt.get(beast) === key) {
            beastsAt.delete(beast);
          }
        });
        overlays.delete(key);
      }

      if (mesh === null) {
        [...beastIdlers]
          .filter(([, { chunk }]) => chunk === key)
          .forEach(([beast]) => beastIdlers.delete(beast));
        [...swimming]
          .filter(([, { chunk }]) => chunk === key)
          .forEach(([fish]) => swimming.delete(fish));

        return;
      }

      const geometry = new BufferGeometry();

      // As the card's given them (`overlay/packed.ts`): a point's way and colour in less, and in one four numbers
      //  whichever it has of which way a field's rows run, for its texture, where its plant stands, for it to sway in
      //  the wind, and where it is on a building's walls or roof, for their detail (#1573).
      const given = giveOverlay(geometry, mesh);

      geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));

      // Whether any of its plants sway, laid in it or drawn by a set's models, or it has a ruin's glow (`glow.ts`) or
      //  smoke or flames (`plume.ts`), which are still where they are: either way, it's drawn again while it's in
      //  sight (but for its plants alone with no wind, `swaysInSight`).
      const sways =
        mesh.glow.positions.length > 0 ||
        mesh.fire.positions.length > 0 ||
        mesh.smoke.positions.length > 0 ||
        swaying(given);

      geometry.computeBoundingSphere();
      geometry.computeBoundingBox();

      // Its haze, smog over pollution, and its smoke, where it has any: each its own geometry, drawn see-through with
      //  its own material.
      const seeThrough = ({
          positions,
          colours,
        }: OverlayMesh['haze']): BufferGeometry | null => {
          if (positions.length === 0) {
            return null;
          }

          const made = new BufferGeometry();

          made.setAttribute('position', new BufferAttribute(positions, 3));
          made.setAttribute('color', new BufferAttribute(colours, 4));
          made.computeBoundingSphere();
          made.computeBoundingBox();

          return made;
        },
        haze = seeThrough(mesh.haze),
        glow = seeThrough(mesh.glow),
        rising = seeThrough(mesh.smoke),
        flames = seeThrough(mesh.fire);

      // The flames and the smoke reach as far as they rise past where they're laid, their feet (`plume.ts`), so a
      //  plume at the edge of the view isn't dropped as out of sight.
      (
        [
          [flames, fireReach(mesh.fire.colours)],
          [rising, plumeReach(mesh.smoke.colours)],
        ] as const
      ).forEach(([made, reach]) => {
        if (made !== null) {
          made.boundingSphere!.radius += reach;
          made.boundingBox!.expandByScalar(reach);
        }
      });

      // Its plants, as a set's models draw them: each model's, where it's had, every plant's matrix in one buffer every
      //  copy of the world shares, standing on the land as tall as it's laid and turned its way.
      const plants: {
          id: string;
          model: PlantModel;
          matrices: InstancedBufferAttribute;
          // How far each of its parts reaches, the same at every copy of the world, worked out once.
          spheres: Sphere[];
          // How tall the tallest of them laid stands, in world units.
          tall: number;
        }[] = [],
        plantsBox = new Box3(),
        at = new Vector3();

      Object.entries(mesh.plants).forEach(([id, laid]) => {
        const model = plantModels.get(id);

        if (model === undefined) {
          return;
        }

        // By their rank, so the first few drawn of them, small on the screen, are an even scatter (`plantsKept`).
        const matrices = plantMatrices(laid, PLANT_NUMBERS, model.height);

        for (let n = 0; n < laid.length / PLANT_NUMBERS; n++) {
          plantsBox.expandByPoint(
            at.set(
              laid[n * PLANT_NUMBERS]!,
              laid[n * PLANT_NUMBERS + 1]!,
              laid[n * PLANT_NUMBERS + 2]!
            )
          );
        }

        const shared = new InstancedBufferAttribute(matrices, 16);
        let tall = 0;

        // From the lowest of it, where that's under its origin: a Wonder's model is seated on its lowest.
        model.parts.forEach(({ geometry: part }) => {
          if (part.boundingBox === null) {
            part.computeBoundingBox();
          }

          tall = Math.max(
            tall,
            part.boundingBox!.max.y - Math.min(part.boundingBox!.min.y, 0)
          );
        });
        tall *= tallestOf(matrices);

        plants.push({
          id,
          model,
          matrices: shared,
          tall,
          spheres: model.parts.map(({ geometry: part, material }) => {
            const measured = new InstancedMesh(part, material, 0);

            measured.instanceMatrix = shared;
            measured.count = shared.count;
            measured.computeBoundingSphere();

            // Its fish that swim reach further than they're laid (`SWIM_REACH`).
            if (mesh.swimmers[id] !== undefined) {
              measured.boundingSphere!.radius += SWIM_REACH;
            }

            return measured.boundingSphere!;
          }),
        });
      });

      // The beasts on its specials, each by where it stands, so one idling idles on however often the chunk's
      //  laid again while it stands there: drawn with its rigged copy in its model's place at once, or, gone, no
      //  longer idling.
      const beasts = new Map<string, Beast>();

      plants.forEach(({ id, model, matrices }) => {
        if (model.thinned) {
          return;
        }

        beastsLaid(id, matrices.array as Float32Array, [
          mesh.u,
          mesh.v,
        ]).forEach(({ at, index }, beast) => {
          beasts.set(beast, {
            id,
            at,
            matrices,
            index,
            matrix: (matrices.array as Float32Array).slice(
              index * 16,
              index * 16 + 16
            ),
          });
          beastsAt.set(beast, key);
        });
      });
      [...beastIdlers].forEach(([beast, idler]) => {
        if (idler.chunk !== key) {
          return;
        }

        if (beasts.has(beast)) {
          showBeast(beasts.get(beast)!, false);
        } else {
          beastIdlers.delete(beast);
        }
      });

      // Its fish that swim, by their keys, as its beasts are (`SWIMMER_NUMBERS`): those swimming go on, posed at once,
      //  their splashes taken away from what's laid again; or, gone, stop.
      const swimmers = new Map<string, SwimmerLaid>();

      Object.entries(mesh.swimmers).forEach(([id, laid]) => {
        for (let n = 0; n < laid.length / SWIMMER_NUMBERS; n++) {
          const { swimmer, splash } = swimmerFrom(laid, n, [mesh.u, mesh.v]),
            [u, , v] = swimmer.home,
            fish = `${id} ${u.toFixed(3)},${v.toFixed(3)}`,
            beast = beasts.get(fish);

          if (beast !== undefined) {
            swimmers.set(fish, {
              swimmer,
              splash,
              scale: Math.hypot(
                beast.matrix[0]!,
                beast.matrix[1]!,
                beast.matrix[2]!
              ),
            });
          }
        }
      });
      [...swimming].forEach(([fish, swimmer]) => {
        const laid = swimmers.get(fish);

        if (swimmer.chunk !== key) {
          return;
        }

        if (laid === undefined) {
          swimming.delete(fish);
        } else {
          swimmer.kept = hideSplash(geometry, laid.splash);
          poseFish(
            beasts.get(fish)!,
            laid,
            [mesh.u, mesh.v],
            swimSeconds - swimmer.start
          );
        }
      });

      // Its water, a field's ditches and the channel feeding them, drawn as the rivers' is (`riverMaterial.ts`).
      let ditches: BufferGeometry | null = null;

      if (mesh.water !== null) {
        ditches = new BufferGeometry();
        ditches.setAttribute(
          'position',
          new BufferAttribute(mesh.water.positions, 3)
        );
        ditches.setIndex(new BufferAttribute(mesh.water.indices, 1));
        ditches.setAttribute('foam', new BufferAttribute(mesh.water.foam, 1));
        ditches.setAttribute('deep', new BufferAttribute(mesh.water.deep, 1));
        ditches.setAttribute('toSea', new BufferAttribute(mesh.water.toSea, 1));
        ditches.setAttribute('land', new BufferAttribute(mesh.water.land, 1));
        ditches.setAttribute('flow', new BufferAttribute(mesh.water.flow, 2));
        ditches.computeVertexNormals();
        ditches.computeBoundingSphere();
        ditches.computeBoundingBox();
      }

      // What's laid, its haze, its smoke, its water and its plants together: one may be all there is, as pollution
      //  alone.
      const box = new Box3();

      [
        geometry.boundingBox,
        haze?.boundingBox,
        glow?.boundingBox,
        rising?.boundingBox,
        flames?.boundingBox,
        ditches?.boundingBox,
        plantsBox,
      ].forEach((each) => {
        if (each !== undefined && each !== null && !each.isEmpty()) {
          box.union(each);
        }
      });

      const overlay: Placed & {
        geometry: BufferGeometry;
        haze: BufferGeometry | null;
        glow: BufferGeometry | null;
        smoke: BufferGeometry | null;
        fire: BufferGeometry | null;
        water: BufferGeometry | null;
        span: [number, number];
        beasts: Map<string, Beast>;
        swimmers: Map<string, SwimmerLaid>;
        again: () => void;
      } = {
        geometry,
        haze,
        glow,
        smoke: rising,
        fire: flames,
        water: ditches,
        beasts,
        swimmers,
        again: () => void giveOverlay(geometry, mesh),
        // How far down the ground it reaches, from its top to its bottom.
        span: [mesh.v + box.min.z, mesh.v + box.max.z],
        at: [mesh.u, 0, mesh.v],
        make: () => {
          const drawn = new Mesh(geometry, overlayMaterial);

          drawn.userData[SWAYS] =
            sways ||
            plants.some(({ model }) =>
              model.parts.some(({ material }) => material.userData[SWAYS])
            );

          // Its specials, huts and mines cast shadows; what's laid flat takes the land's.
          drawn.castShadow = true;
          drawn.userData[CASTS] = true;
          drawn.receiveShadow = true;

          if (ditches !== null) {
            const flowing = new Mesh(ditches, riverWater);

            flowing.receiveShadow = true;
            drawn.add(flowing);
          }

          if (haze !== null) {
            const smog = new Mesh(haze, hazeMaterial);

            // After the sea and before the cloud (`SMOG_ORDER`): drawn before the sea, smog over the land where
            //  the sea's behind it would be painted over, cut along the shore.
            smog.renderOrder = SMOG_ORDER;
            drawn.add(smog);
          }

          // With the smog, adding its light to the land and what's on it.
          if (glow !== null) {
            const light = new Mesh(glow, glowing);

            light.renderOrder = SMOG_ORDER;
            drawn.add(light);
          }

          // A rioting city's flames: they cast no shadow and take none. Drawn before the cloud, then their solid
          //  cores' depth, so the cloud and smoke behind them are hidden by them, as what's in front still veils them;
          //  their own tongues each other's, brightening, as nothing of them is in the depth yet.
          if (flames !== null) {
            const burnt = new Mesh(flames, burning),
              cores = new Mesh(flames, burningDepth);

            burnt.renderOrder = FIRE_ORDER;
            cores.renderOrder = FIRE_DEPTH_ORDER;
            drawn.add(burnt, cores);
          }

          // After the cloud, which would paint over its tops, and before what stands over units.
          if (rising !== null) {
            const smoke = new Mesh(rising, smoking);

            smoke.renderOrder = SMOKE_ORDER;
            drawn.add(smoke);
          }

          // Its plants, each model's part drawn once for all of them, casting shadows cut out as its leaves are.
          plants.forEach(({ model, matrices, spheres, tall }) =>
            model.parts.forEach(({ geometry: part, material }, index) => {
              // Made empty, to take the shared matrices rather than make its own.
              const grown = new InstancedMesh(part, material, 0);

              grown.instanceMatrix = matrices;
              grown.count = matrices.count;
              grown.boundingSphere = spheres[index]!;
              // Thinned as it's drawn, by how small it is on the screen (`thinPlants`): plants, not specials.
              if (model.thinned) {
                grown.userData[ALL_PLANTS] = matrices.count;
              }
              grown.castShadow = true;
              grown.userData[CASTS] = true;
              grown.userData[TALL] = tall;
              grown.userData[SPECK] = !model.thinned && model.stays !== true;
              grown.receiveShadow = true;
              // After the sea, so it doesn't hide what swims in it (`AFLOAT_ORDER`).
              if (model.afloat) {
                grown.renderOrder = AFLOAT_ORDER;
              }
              drawn.add(grown);
            })
          );
          // Its beasts idling, in their models' place.
          dressBeasts(beasts, drawn);

          return drawn;
        },
        drawn: [],
      };

      overlay.drawn = overlayCopiesOf(overlay);
      overlays.set(key, overlay);
    },
    unitAt: (ndc, within): string | null => {
      // Each copy's matrices are brought up to date as it's made (`copiesOf`), and a walker's as it's drawn, so asking
      //  on each move of the pointer costs no walk of the whole scene.
      camera.updateMatrixWorld();

      return unitUnder(
        [...markers].map(([key, { drawn }]) => [key, drawn] as const),
        camera,
        ndc,
        within
      );
    },
    showFigures: (key, shown): void => {
      const marked = markers.get(key);

      if (marked === undefined) {
        return;
      }

      // Its copies, and what they're copied from, so a copy made afresh blinks with them.
      [marked.original, marked.idling?.original, ...marked.drawn].forEach(
        (each) => blinkFigures(each, shown)
      );
    },
    setMarker: (key, at, marker): void => {
      // Its geometries and materials are the kit's, shared by every marker, and let go by the kit's sweep: those it
      //  faded with are its own, and the skeletons it idled with.
      const old = markers.get(key);

      old?.drawn.forEach((drawn) => {
        markersGroup.remove(drawn);
        letGoOfSkeletons(drawn);
      });

      if (old?.idling !== undefined) {
        letGoOfSkeletons(old.idling.original);
      }

      if (old?.faded !== undefined) {
        unfade(old.faded);
      }

      markers.delete(key);
      idlers.delete(key);

      if (marker === null) {
        return;
      }

      const original = markerOf(marker),
        placed: Marked = {
          at,
          marker,
          make: () => original.clone(),
          drawn: [],
          original,
        };

      // Idling, it idles on, as far into its clip as it was, where what it marks now can: not standing for a frame.
      if (old?.idling !== undefined) {
        drawIdling(placed, idleRig(marker), old.idling.phase);
      }

      placed.drawn = copiesOf(placed, markersGroup, markerCopies);
      markers.set(key, placed);

      if (placed.idling !== undefined) {
        idlers.add(key);
        poseIdling(placed, idleSeconds);
      }

      sweep();
    },
    swimmers: (): Map<string, [number, number]> => {
      const fish = new Map<string, [number, number]>();

      overlays.forEach(({ swimmers }) =>
        swimmers.forEach(({ swimmer: { home } }, key) =>
          fish.set(key, [home[0], home[2]])
        )
      );

      return fish;
    },
    swim: (keys, seconds): boolean => {
      const laidOf = (fish: string, chunk: string | undefined) => {
        const overlay = chunk === undefined ? undefined : overlays.get(chunk);

        return {
          overlay,
          beast: overlay?.beasts.get(fish),
          laid: overlay?.swimmers.get(fish),
        };
      };

      swimSeconds = seconds;

      // Those no longer asked stop where they're laid, their splashes back.
      [...swimming].forEach(([fish, { chunk, kept }]) => {
        if (keys.has(fish)) {
          return;
        }

        const { overlay, beast, laid } = laidOf(fish, chunk);

        if (beast !== undefined) {
          showBeast(beast, true);
        }

        if (overlay !== undefined && laid !== undefined) {
          showSplash(overlay.geometry, laid.splash, kept);
        }

        swimming.delete(fish);
      });

      // Those asked begin, from where they're laid, their splashes taken away.
      keys.forEach((fish) => {
        const chunk = beastsAt.get(fish),
          { overlay, laid } = laidOf(fish, chunk);

        if (
          !swimming.has(fish) &&
          chunk !== undefined &&
          overlay !== undefined &&
          laid !== undefined
        ) {
          swimming.set(fish, {
            chunk,
            start: seconds,
            kept: hideSplash(overlay.geometry, laid.splash),
          });
        }
      });

      swimming.forEach(({ chunk, start }, fish) => {
        const { overlay, beast, laid } = laidOf(fish, chunk);

        if (
          overlay !== undefined &&
          beast !== undefined &&
          laid !== undefined
        ) {
          poseFish(
            beast,
            laid,
            [overlay.at[0], overlay.at[2]],
            seconds - start
          );
        }
      });
      swimmersFoam(seconds);

      return swimming.size > 0;
    },
    idleBeasts: (): Map<string, [number, number]> => {
      const beasts = new Map<string, [number, number]>();

      // Those that swim, swim (`swim`), rather than idle.
      overlays.forEach((overlay) =>
        overlay.beasts.forEach((beast, key) => {
          if (
            !overlay.swimmers.has(key) &&
            specialRigs.get(beast.id)?.rig.clips.has('idle') === true
          ) {
            beasts.set(key, beast.at);
          }
        })
      );

      return beasts;
    },
    flowRivers: (seconds, moving): void => {
      flowRivers(riverWater, seconds, moving);
    },
    moveSea: (seconds, moving): void => {
      water.move(seconds, moving);
    },
    blowPlants: (seconds, moving): void => {
      blow(wind, seconds, moving, windy);
    },
    plantsInSight: (): boolean => swaySeen,
    idleSpecials: (keys, seconds): boolean => {
      const beastOf = (key: string): Beast | undefined => {
          const chunk = beastsAt.get(key);

          return chunk === undefined
            ? undefined
            : overlays.get(chunk)?.beasts.get(key);
        },
        { stand, start, waiting } = idleChanges(
          keys,
          new Set(beastIdlers.keys()),
          (key) => {
            const beast = beastOf(key);

            return (
              beast !== undefined &&
              specialRigs.get(beast.id)?.rig.clips.has('idle') === true
            );
          },
          () => false
        );

      beastSeconds = seconds;
      stand.forEach(standBeast);
      start.forEach((key) => {
        const beast = beastOf(key)!,
          chunk = beastsAt.get(key)!;

        beastIdlers.set(key, { chunk, start: seconds });
        showBeast(beast, false);
        overlays.get(chunk)!.drawn.forEach((drawn) => {
          const figure = beastFigure(key, beast);

          if (figure !== null) {
            drawn.add(figure);
          }
        });
      });
      poseBeasts(seconds);

      return beastIdlers.size > 0 || waiting;
    },
    idle: (keys, seconds): boolean => {
      const { stand, start, waiting } = idleChanges(
        keys,
        idlers,
        (key) => {
          const placed = markers.get(key);

          return placed !== undefined && idleRig(placed.marker) !== null;
        },
        (key) => (markers.get(key)?.opacity ?? 1) < 1
      );

      idleSeconds = seconds;
      stand.forEach((key) => {
        const placed = markers.get(key)!;

        letGoOfSkeletons(placed.idling!.original);
        drawIdling(placed, null, 0);
        redraw(placed);
        idlers.delete(key);
      });
      start.forEach((key) => {
        const placed = markers.get(key)!;

        drawIdling(placed, idleRig(placed.marker), idlePhase(key));
        redraw(placed);
        idlers.add(key);
      });
      idlers.forEach((key) => poseIdling(markers.get(key)!, seconds));

      return idlers.size > 0 || waiting;
    },
    setWalker: (id, marker): void => {
      const old = walkers.get(id);

      old?.drawn.forEach((drawn) => {
        markersGroup.remove(drawn);
        letGoOfSkeletons(drawn);
      });

      if (old?.original !== undefined) {
        letGoOfSkeletons(old.original);
      }

      if (old !== undefined) {
        unfade(old.faded);
      }

      walkers.delete(id);

      if (marker === null) {
        return;
      }

      // Drawn with its model's rigged copy, where it has one, to play its clips: each copy with a skeleton of its own.
      const model = marker.unit?.model,
        rig = model === undefined ? null : kit.rigOf(model),
        original = markerOf(marker, true, rig !== null),
        walker: Walking = {
          at: old?.at ?? [0, 0, 0],
          facing: old?.facing ?? marker.unit?.facing ?? 0,
          aloft: old?.aloft ?? [0, 0, 0],
          opacity: 1,
          faded: new Map(),
          make: copyOf(original, rig !== null),
          drawn: [],
          original,
          rig,
          posed: null,
        };

      walker.drawn = copiesOf(walker, markersGroup, markerCopies);
      pose(walker);
      walkers.set(id, walker);
      sweep();
    },
    placeWalker: (id, at, facing, aloft = 0): void => {
      const walker = walkers.get(id);

      if (walker === undefined) {
        return;
      }

      walker.at = at;
      walker.facing = facing;
      walker.aloft = typeof aloft === 'number' ? [0, aloft, 0] : aloft;
      walker.drawn.forEach((drawn, copy) => {
        const [offsetU, offsetV] = markerCopies[copy] ?? [0, 0];

        drawn.position.set(at[0] + offsetU, at[1], at[2] + offsetV);
      });
      pose(walker);
    },
    poseWalker: (id, role, seconds, before, under): void => {
      const walker = walkers.get(id);

      if (walker === undefined || walker.rig === null) {
        return;
      }

      walker.posed = { role, seconds, before, under };
      walker.drawn.forEach((drawn) =>
        poseFigures(drawn, walker.rig!, role, seconds, playing, before, under)
      );
    },
    rigFacts: (marker): RigFacts | null => {
      const { unit } = marker,
        rig = unit?.model === undefined ? null : kit.rigOf(unit.model);

      return unit === null || rig === null
        ? null
        : rigFacts(rig, markerFigures(unit));
    },
    jointAt: (id, figure, joint): [number, number, number] | null => {
      const walker = walkers.get(id);

      return walker === undefined || walker.rig === null
        ? null
        : jointOf(walker.drawn[0], figure, joint, markerCopies[0] ?? [0, 0]);
    },
    muzzleAt: (id, index): [number, number, number] | null =>
      muzzleOf(walkers.get(id)?.drawn[0], index, markerCopies[0] ?? [0, 0]),
    shot: (
      id,
      at,
      through = 0,
      kind = 'bottle',
      heading = [0, -1, 0]
    ): void => {
      const old = shots.get(id);

      if (at === null) {
        old?.drawn.forEach((drawn) => markersGroup.remove(drawn));
        shots.delete(id);

        return;
      }

      const shot = old ?? {
        at,
        kind,
        through,
        heading,
        make: (): Object3D => shotMade(kind),
        drawn: [],
      };

      if (old === undefined) {
        shot.drawn = copiesOf(shot, markersGroup, markerCopies);
        shots.set(id, shot);
      }

      shot.at = at;
      shot.through = through;
      shot.heading = heading;
      shot.drawn.forEach((drawn, copy) => {
        const [offsetU, offsetV] = markerCopies[copy] ?? [0, 0];

        drawn.position.set(at[0] + offsetU, at[1], at[2] + offsetV);
      });
      tumble(shot);
    },
    fadeMarker: (key, opacity): void => {
      const marker = markers.get(key),
        solid = Math.min(1, Math.max(0, opacity));

      if (marker === undefined || solid === (marker.opacity ?? 1)) {
        return;
      }

      marker.opacity = solid;
      marker.faded ??= new Map();

      // Solid again: drawn with the kit's materials, as every other marker is, its own let go of.
      if (solid === 1) {
        unfaded(unitParts(marker.drawn), marker.faded);

        return;
      }

      fade(unitParts(marker.drawn), solid, marker.faded);
    },
    wake: drawWake,
    puff: (id, at, through = 0, size = 1, flashes = false): void => {
      const old = puffs.get(id);

      if (at === null) {
        old?.drawn.forEach((drawn) => markersGroup.remove(drawn));
        puffs.delete(id);

        if (old !== undefined) {
          smokePuffs.give(old.material);
        }

        return;
      }

      // By its whole id, so a shot's smoke where it left and its puff where it landed don't look the same.
      const seed = seedOf(id),
        material = old?.material ?? smokePuffs.take(),
        puff = old ?? {
          at,
          through,
          seed,
          size,
          flashes,
          material,
          make: (): Object3D => smokePuffs.mesh(material, seed),
          drawn: [],
        };

      if (old === undefined) {
        puff.drawn = copiesOf(puff, markersGroup, markerCopies);
        puffs.set(id, puff);
      }

      puff.at = at;
      puff.through = through;
      puff.drawn.forEach((drawn, copy) => {
        const [offsetU, offsetV] = markerCopies[copy] ?? [0, 0];

        drawn.position.set(at[0] + offsetU, at[1], at[2] + offsetV);
      });
      shapePuff(puff.material, through, puff.size, puff.flashes);
    },
    fadeWalker: (id, opacity): void => {
      const walker = walkers.get(id),
        solid = Math.min(1, Math.max(0, opacity));

      if (walker === undefined || solid === walker.opacity) {
        return;
      }

      walker.opacity = solid;
      fade(walker.drawn, solid, walker.faded);
    },
    setYields: (mesh): void => {
      yieldsPlaced?.drawn.forEach((drawn) => yieldsGroup.remove(drawn));
      yieldsPlaced = null;

      if (yields.set(mesh) === null) {
        return;
      }

      // The whole world's, from its origin.
      yieldsPlaced = { at: [0, 0, 0], make: () => yields.make(), drawn: [] };
      yieldsPlaced.drawn = copiesOf(yieldsPlaced, yieldsGroup);
    },
    setHighlight: (mesh): void => {
      highlightPlaced?.drawn.forEach((drawn) => highlightGroup.remove(drawn));
      highlightPlaced?.geometry.dispose();
      highlightPlaced = null;

      if (mesh === null || mesh.indices.length === 0) {
        return;
      }

      const geometry = new BufferGeometry(),
        colours = new Float32Array(mesh.brightness.length * 4);

      mesh.brightness.forEach((bright, at) => {
        colours.set(
          [HIGHLIGHT_LIGHT.r, HIGHLIGHT_LIGHT.g, HIGHLIGHT_LIGHT.b, bright],
          at * 4
        );
      });
      geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
      geometry.setAttribute('color', new BufferAttribute(colours, 4));
      geometry.setIndex(new BufferAttribute(mesh.indices, 1));
      geometry.computeBoundingSphere();

      // From the world's origin, as its points are.
      highlightPlaced = {
        geometry,
        at: [0, 0, 0],
        make: () => {
          const lit = new Mesh(geometry, highlightMaterial);

          // After the sea and before smog and the cloud (`HIGHLIGHT_ORDER`), as each is seen through: drawn before
          //  the sea, the sea would be painted over it at sea and over drowned coasts.
          lit.renderOrder = HIGHLIGHT_ORDER;

          return lit;
        },
        drawn: [],
      };
      highlightPlaced.drawn = copiesOf(highlightPlaced, highlightGroup);
    },
    setWorked: (mesh): void => {
      workedPlaced?.drawn.forEach((drawn) => highlightGroup.remove(drawn));
      workedPlaced?.geometry.dispose();
      workedPlaced = null;

      if (mesh === null || mesh.indices.length === 0) {
        return;
      }

      workedPlaced = workedBand(mesh);
      workedPlaced.drawn = copiesOf(workedPlaced, highlightGroup);
    },
    setBorders: (mesh): void => {
      bordersPlaced?.drawn.forEach((drawn) => highlightGroup.remove(drawn));
      bordersPlaced?.geometry.dispose();
      bordersPlaced = null;

      if (mesh === null || mesh.indices.length === 0) {
        return;
      }

      const geometry = new BufferGeometry();

      geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
      geometry.setAttribute('color', new BufferAttribute(mesh.colours, 4));
      geometry.setIndex(new BufferAttribute(mesh.indices, 1));
      geometry.computeBoundingSphere();

      // From the world's origin, as its points are, with the pointer's material, under its light (`BORDER_ORDER`).
      bordersPlaced = {
        geometry,
        at: [0, 0, 0],
        make: () => {
          const band = new Mesh(geometry, highlightMaterial);

          band.renderOrder = BORDER_ORDER;

          return band;
        },
        drawn: [],
      };
      bordersPlaced.drawn = copiesOf(bordersPlaced, highlightGroup);
    },
    setNames: (mesh): void => {
      namesPlaced?.drawn.forEach((drawn) => highlightGroup.remove(drawn));
      namesPlaced?.geometry.dispose();
      namesPlaced = null;

      if (mesh === null || mesh.indices.length === 0) {
        return;
      }

      // The sheet drawn again only for letters it hasn't, in another order.
      const sheetFor = mesh.glyphs.join('\n');

      if (sheetFor !== namesSheetFor) {
        const sheet = nameSheet(
          mesh.glyphs,
          renderer.capabilities.getMaxAnisotropy()
        );

        namesMaterial.map?.dispose();
        [
          namesMaterial,
          namesThroughMaterial,
          raisedNamesMaterial,
          raisedNamesThroughMaterial,
        ].forEach((material) => {
          material.map = sheet;
          material.needsUpdate = true;
        });
        namesSheetFor = sheetFor;
      }

      // No sheet could be made (a page that can't draw one): no names, rather than each letter's piece all white.
      if (namesMaterial.map === null) {
        return;
      }

      const geometry = new BufferGeometry();

      geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
      geometry.setAttribute(
        'uv',
        new BufferAttribute(sheetUvs(mesh, sheetCells(mesh.glyphs.length)), 2)
      );
      geometry.setIndex(new BufferAttribute(mesh.indices, 1));
      // Those lying on the land, then those raised over it, each drawn its own way.
      geometry.addGroup(0, mesh.raisedFrom, 0);
      geometry.addGroup(
        mesh.raisedFrom,
        mesh.indices.length - mesh.raisedFrom,
        1
      );
      geometry.computeBoundingSphere();

      // From the world's origin, as its points are, over the borders and under the pointer's light (`NAME_ORDER`).
      namesPlaced = {
        geometry,
        at: [0, 0, 0],
        make: () => {
          const names = new Mesh(geometry, [
              namesMaterial,
              raisedNamesMaterial,
            ]),
            // And fainter where anything nearer hides it.
            through = new Mesh(geometry, [
              namesThroughMaterial,
              raisedNamesThroughMaterial,
            ]);

          names.renderOrder = NAME_ORDER;
          through.renderOrder = NAME_ORDER;
          names.add(through);

          return names;
        },
        drawn: [],
      };
      namesPlaced.drawn = copiesOf(namesPlaced, highlightGroup);
    },
    lightBattle: (key, mesh, strength): void => {
      const placed = battleLightsPlaced.get(key);

      if (mesh === null || mesh.indices.length === 0) {
        placed?.drawn.forEach((drawn) => highlightGroup.remove(drawn));
        placed?.geometry.dispose();
        battleLightsPlaced.delete(key);

        return;
      }

      // Lit already: only as bright as it is now, each point's light its band's at that point times it.
      if (placed !== undefined) {
        if (placed.strength !== strength) {
          const colours = placed.geometry.getAttribute(
            'color'
          ) as BufferAttribute;

          litColours(
            placed.brightness,
            BATTLE_LIGHT_TONES,
            strength,
            colours.array as Float32Array
          );
          colours.needsUpdate = true;
          placed.strength = strength;
        }

        return;
      }

      const geometry = new BufferGeometry(),
        colours = litColours(mesh.brightness, BATTLE_LIGHT_TONES, strength);

      geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
      geometry.setAttribute('color', new BufferAttribute(colours, 4));
      geometry.setIndex(new BufferAttribute(mesh.indices, 1));
      geometry.computeBoundingSphere();

      // From the world's origin, as its points are, drawn as the pointer's square is, with its material.
      const lit: Placed & {
        geometry: BufferGeometry;
        brightness: Float32Array;
        strength: number;
      } = {
        geometry,
        brightness: mesh.brightness,
        strength,
        at: [0, 0, 0],
        make: () => {
          const band = new Mesh(geometry, highlightMaterial),
            // And fainter where anything nearer hides it.
            through = new Mesh(geometry, battleThroughMaterial);

          band.renderOrder = HIGHLIGHT_ORDER;
          through.renderOrder = HIGHLIGHT_ORDER;
          band.add(through);

          return band;
        },
        drawn: [],
      };

      lit.drawn = copiesOf(lit, highlightGroup);
      battleLightsPlaced.set(key, lit);
    },
    view,
    loadModels: async (
      url,
      loaded,
      grown,
      specialised,
      wondered,
      ponded,
      improved,
      naturalised,
      built
    ): Promise<void> => {
      // A model laid by its box, a Wonder's or a plugin's tile improvement's or city building's: drawn where an overlay lays it, as a
      //  special's model is, however small it is on the screen, as a city's buildings are; told of with its box.
      const boxed = (
        id: string,
        model: LoadedModel,
        told: (key: string, box: Pick<WonderModel, 'min' | 'max'>) => void
      ): void => {
        if (disposed) {
          model.parts.forEach(({ geometry, map }) => {
            geometry.dispose();
            map?.dispose();
          });

          return;
        }

        const key = modelKey(url, id),
          made = { ...specialModelOf(model).made, stays: true },
          box = new Box3();

        model.parts.forEach(({ geometry }) => {
          geometry.computeBoundingBox();
          box.union(geometry.boundingBox!);
        });
        plantModels.set(key, made);
        told(key, {
          min: [box.min.x, box.min.y, box.min.z],
          max: [box.max.x, box.max.y, box.max.z],
        });
      };

      await loadModels(
        url,
        (id, model, types) => {
          // Taken down meanwhile: let go of it.
          if (disposed) {
            model.parts.forEach(({ geometry, map }) => {
              geometry.dispose();
              map?.dispose();
            });

            return;
          }

          // Two sets may each name a model the same.
          const key = modelKey(url, id);

          kit.addModel(key, model);
          loaded(key, types);
        },
        (id, error) =>
          console.warn(`The 3D map's model ${modelKey(url, id)}:`, error),
        // Its rigged copy, drawn for what walks, fights and idles (plan 2.2): the view's told again, as what stands
        //  near the camera may idle now.
        (id, rig, types) => {
          const key = modelKey(url, id);

          if (disposed) {
            return;
          }

          // A special's beasts' (`idleSpecials`), drawn as its model's parts are, bounded as far as its clips take it
          //  (`boundClips`, as a unit's is by the kit), so none's measured afresh as it's first drawn. The view lays
          //  the land again once the set's tried, so those near the camera may idle then.
          if (plantModels.get(key)?.thinned === false) {
            const materials: MeshStandardMaterial[] = [],
              // A whale's, idling, seen through the water as its model is.
              afloat = plantModels.get(key)?.afloat === true;

            // A unit's too, it's bounded as the kit takes it.
            if (types.length === 0) {
              boundClips(rig);
            }

            rig.scene.traverse((object) => {
              const mesh = object as Mesh,
                material = mesh.isMesh ? plantMaterialOf(rigPart(mesh)) : null;

              if (material !== null) {
                materials.push(
                  afloat
                    ? afloatMaterial(material, SHALLOW, afloatLakes)
                    : material
                );
              }
            });
            specialRigs.set(key, { rig, materials, afloat });
          }

          if (types.length === 0) {
            return;
          }

          kit.addRig(key, rig);

          if (kit.rigOf(key) === rig) {
            loaded(key, types);
          }
        },
        // A model drawing plants: drawn wherever an overlay's plants name it, once the view's told and they're laid.
        (id, model, plants) => {
          if (disposed) {
            model.parts.forEach(({ geometry, map }) => {
              geometry.dispose();
              map?.dispose();
            });

            return;
          }

          // Swaying in the wind, unless every plant it draws is too stiff to (`STILL_PLANTS`): one model a set names
          //  for both a rock and a tree sways as the tree, rocks too, as it's drawn with one material.
          const key = modelKey(url, id),
            made = plantModelOf(model, !plants.every(isStill));

          plantModels.set(key, made);
          grown?.(key, plants, made.reach);
        },
        // A model drawing specials: drawn wherever an overlay's specials name it, as a plant's model is.
        (id, model, specials, herds) => {
          if (disposed) {
            model.parts.forEach(({ geometry, map }) => {
              geometry.dispose();
              map?.dispose();
            });

            return;
          }

          const key = modelKey(url, id),
            { made, size } = specialModelOf(model);

          // Fish or whales: drawn after the sea, seen through the water under its surface.
          if (afloatSpecials(specials)) {
            made.afloat = true;
            made.parts = made.parts.map((part) => ({
              ...part,
              material: afloatMaterial(part.material, SHALLOW, afloatLakes),
            }));
          }

          plantModels.set(key, made);
          specialised?.(
            key,
            specials,
            size,
            herds.map((herd) => herd.map((each) => modelKey(url, each)))
          );
        },
        // A model drawing a Wonder: drawn where an overlay lays it, as a special's model is, with its box.
        (id, model, wonders) =>
          boxed(id, model, (key, box) => wondered?.(key, wonders, box)),
        // A model drawing what lives on a pond (a duck): drawn where an overlay lays it, as a special's model is.
        (id, model, kinds) => {
          if (disposed) {
            model.parts.forEach(({ geometry, map }) => {
              geometry.dispose();
              map?.dispose();
            });

            return;
          }

          const key = modelKey(url, id),
            { made, size } = specialModelOf(model);

          plantModels.set(key, made);
          ponded?.(key, kinds, size);
        },
        // A model drawing a game's plugin's tile improvement: as a Wonder's.
        (id, model, improvements) =>
          boxed(id, model, (key, box) => improved?.(key, improvements, box)),
        // A model drawing a game's plugin's natural wonder: as a Wonder's.
        (id, model, naturalWonders) =>
          boxed(id, model, (key, box) =>
            naturalised?.(key, naturalWonders, box)
          ),
        // A model drawing a game's plugin's city building: as a Wonder's.
        (id, model, buildings) =>
          boxed(id, model, (key, box) => built?.(key, buildings, box))
      );
    },
    stats: (): StageStats => {
      const now = performance.now();

      // The whole scene is walked for it, so not at every frame.
      if (memory === null || now - memoryAt >= MEMORY_EVERY) {
        const context = renderer.getContext(),
          size = renderer.getDrawingBufferSize(new Vector2());

        memoryAt = now;
        memory = memoryOf(scene, {
          width: size.x,
          height: size.y,
          samples: context.getParameter(context.SAMPLES) as number,
          shadowMap: sun.shadow.map === null ? 0 : sun.shadow.map.width,
        });
      }

      return {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        memory,
      };
    },
    setUnitBases: (shown: boolean): void => {
      kit.bases = shown;
    },
    dispose: (): void => {
      disposed = true;
      canvas.removeEventListener('webglcontextrestored', restored);
      [...asides.keys()].forEach(letGoOfAside);
      chunks.forEach(({ geometry, river }) => {
        geometry.dispose();
        river?.dispose();
      });
      chunks.clear();
      overlays.forEach(
        ({ geometry, haze, glow, smoke, fire, water, drawn }) => {
          drawn.forEach(letGoOfPlants);
          drawn.forEach(letGoOfSkeletons);
          geometry.dispose();
          haze?.dispose();
          glow?.dispose();
          smoke?.dispose();
          fire?.dispose();
          water?.dispose();
        }
      );
      overlays.clear();
      beastsAt.clear();
      beastIdlers.clear();
      swimming.clear();
      specialRigs.forEach(({ rig, materials }) => {
        rig.scene.traverse((object) => {
          const mesh = object as Mesh;

          if (mesh.isMesh) {
            mesh.geometry.dispose();
            [mesh.material]
              .flat()
              .forEach((material: Material & { map?: Texture | null }) => {
                material.map?.dispose();
                material.dispose();
              });
          }
        });
        materials.forEach((material) => material.dispose());
      });
      specialRigs.clear();
      overlayMaterial.dispose();
      fieldGrain.dispose();
      hazeMaterial.dispose();
      glowing.dispose();
      smoking.dispose();
      burning.dispose();
      burningDepth.dispose();
      noise.dispose();
      plantModels.forEach(({ parts }) =>
        parts.forEach(({ geometry, material }) => {
          geometry.dispose();
          material.map?.dispose();
          material.dispose();
        })
      );
      plantModels.clear();
      markers.forEach(({ faded, drawn, idling }) => {
        if (faded !== undefined) {
          unfade(faded);
        }

        [...drawn, ...(idling === undefined ? [] : [idling.original])].forEach(
          letGoOfSkeletons
        );
      });
      markers.clear();
      idlers.clear();
      walkers.forEach(({ faded, drawn, original }) => {
        unfade(faded);
        [...drawn, ...(original === undefined ? [] : [original])].forEach(
          letGoOfSkeletons
        );
      });
      walkers.clear();
      puffs.clear();
      smokePuffs.dispose();
      wakes.forEach(({ shape }) => shape.dispose());
      wakes.clear();
      foam.dispose();
      shots.clear();
      bottleShape.dispose();
      bottleGlass.dispose();
      flameShape.dispose();
      flame.dispose();
      shaftShape.dispose();
      arrowHeadShape.dispose();
      wood.dispose();
      streakShape.dispose();
      streakGlow.dispose();
      shellShape.dispose();
      bombShape.dispose();
      iron.dispose();
      stoneShape.dispose();
      stone.dispose();
      kit.dispose();
      badges.dispose();
      instances.dispose();
      yields.dispose();
      water.dispose();
      clouds.dispose();
      material.dispose();
      riverWater.dispose();
      highlightPlaced?.geometry.dispose();
      workedPlaced?.geometry.dispose();
      bordersPlaced?.geometry.dispose();
      namesPlaced?.geometry.dispose();
      namesMaterial.map?.dispose();
      namesMaterial.dispose();
      namesThroughMaterial.dispose();
      raisedNamesMaterial.dispose();
      raisedNamesThroughMaterial.dispose();
      battleLightsPlaced.forEach(({ geometry }) => geometry.dispose());
      highlightMaterial.dispose();
      battleThroughMaterial.dispose();
      lines.dispose();
      detail.dispose();
      renderer.dispose();
    },
  };
};

export default createStage;
