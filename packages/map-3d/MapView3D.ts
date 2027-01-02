// The 3D map (`MapRenderer`, docs/3d-renderer.md §2.1), chosen in Options (Map): it shows everything the 2D map does
//  (§11).
//
// It shows the land (slice 1.1), its relief and its terrain's colours, built a few chunks a frame from where the map is
//  centred, and again where tile patches change it. The camera (slice 1.2) orbits a point on the ground: centring the
//  map glides it there (at once the first time), the keys turn it and zoom it, the mouse, the wheel and touch move it,
//  and its distance is kept as the 2D map's zoom is. Cities and units are marked on the land (1.3), a click, a press
//  held and a right-click do what they do on the 2D map, and the minimap shows its own overview (1.5). Units walk from
//  square to square as the map's events say they've moved (2.3, `walks.ts`), and fight (2.4, `battles.ts`).
//
// Reaches beyond its canvas where the 2D map does: the `window` `resize` handler and an observer of the canvas's
//  parent, which size the canvas to it, and the minimap's canvas, which it draws its overview on.

import { drawnWorld } from './drawnWorld';
import { isSea, isSeen } from '@civ-clone/ui-client/lib/tileFacts';
import {
  City as CityData,
  Coordinate,
  Tile,
  Unit,
} from '@civ-clone/ui-protocol/types';
import TileQueue from '@civ-clone/ui-map/lib/TileQueue';
import { MapEvent, MapEventUnit } from '@civ-clone/ui-protocol/mapEvents';
import {
  CityBannerImage,
  MapView3DDeps,
  NamedLandmark,
  YieldDrawing,
} from '@civ-clone/ui-map/MapView3DFactory';
import MapPortal3D from './MapPortal3D';
import MapRenderer from '@civ-clone/ui-map/MapRenderer';
import type { MapHeading } from '@civ-clone/ui-client/lib/unitActionKeys';
import groundDirections from './layouts/directions';
import World from '@civ-clone/ui-client/lib/World';
import { SpecialSize, Stage, StageFactory, createStage } from './stage';
import type {
  PondModel,
  SpecialModels,
  WonderModel,
} from './overlay/overlayMesh';
import { ClipRole, ShotKind, drawnFirst } from './models/modelSet';
import { ClipUnder, RigFacts, STRIDE, idlePhase } from './markers/clips';
import {
  HIT_PUFF,
  MUZZLE_PUFF,
  SHOT_LOOKS,
  SHOT_TARGET,
  ShotTime,
  firesShots,
  landsAt,
  stickAt,
  shotAt,
  shotHeading,
  shotTimes,
  shotsFired,
} from './shots';
import Land from './Land';
import {
  FIELD_OF_VIEW,
  Orbit,
  TURN_STEP,
  between,
  clampOrbit,
  clearOf,
  defaultOrbit,
  eye,
  groundAt,
  lowestPitch,
  settled,
  sightFor,
  hazeAtLeast,
  toScreen,
  zoomed,
} from './camera/orbit';
import prefersReducedMotion from '@civ-clone/ui-map/lib/reducedMotion';
import { Quality } from '@civ-clone/ui-client/lib/map3dOptions';
import {
  MEASURING,
  QUALITY_LEVELS,
  Trial,
  framesPerSecond,
  nextTrial,
  pixelRatioFor,
} from './quality';
import { UnitMarkerMode } from '@civ-clone/ui-map/lib/unitMarkerMode';
import CameraInput from './camera/CameraInput';
import CityView from './CityView';
import markerFor, { MarkerWords, TileMarker } from './markers/markerFor';
import {
  IN_FRONT_OF_CITY,
  UNIT_SCALE,
  airborneMiddle,
} from './markers/drawMarker';
import standHeight from './markers/standHeight';
import {
  airborne,
  lookUpPluginUnits,
  spentStriking,
  unitFire,
  unitLook,
} from '@civ-clone/ui-models-builtin/units';
import { lookUpPluginLandmarks } from '@civ-clone/ui-models-builtin/landmarks';
import { lookUpMarkedSpecials } from './overlay/overlayFor';
import { lookUpPluginImprovements } from '@civ-clone/ui-models-builtin/improvements';
import { lookUpPluginNaturalWonders } from '@civ-clone/ui-models-builtin/naturalWonders';
import Walks, {
  CRUISE,
  OWN_PACE,
  RIVALS_PACE,
  WalkPoint,
  Walker,
  quicker,
} from './walks';
import Fades, { FADE } from './fades';
import Wakes, { wakeShape } from './wakes';
import { CLOUD_CLEARING } from './water';
import Battles, {
  BATTLE_PACE,
  Battle,
  Fighter,
  REACH,
  battleLength,
  clipPace,
  quickerBattle,
} from './battles';
import pickGround from './camera/pick';
import { WheelTurn } from '@civ-clone/ui-widgets/lib/mapGestures';
import highlightOf, { HighlightMesh } from './highlight';
import { mergedBands, workedSquares } from './workedSquares';
import { BorderBand, borderOf, mergedBorders } from './borders';
import {
  LaidName,
  NAMES,
  keptClearOf,
  lettersTall,
  nameKey,
  nameMesh,
  nameOn,
  readsBackwards,
  tileSpan,
} from './landmarkNames';
import { landmarkFont } from '@civ-clone/ui-client/lib/landmarkLabels';
import { Territories } from '@civ-clone/ui-map/lib/territory';
import { BattleLight, battleLight, lightAt, litAgain } from './battleLights';
import Minimap3D from './minimap/Minimap3D';
import {
  LaidYields,
  innerOf,
  laidMarks,
  laidYields,
  markName,
  yieldMesh,
} from './yields';
import { BannerSite, bannerPlaces, bannerShows } from './banners';
import idleSquares, {
  IDLE_DISTANCE,
  IDLE_DISTANCE_OUT,
  IDLE_FRAME,
  idlePoints,
} from './idling';
import { squareCity, squareYields } from '@civ-clone/ui-client/lib/yieldMap';

// How long, in ms, each frame may go on building the land's chunks while any wait. A chunk is built whole, once a frame
//  has begun one: one takes 17–25 ms, so a frame builds one, and more only where they're quicker.
const BUILD_BUDGET = 10;

// How many units' facings are kept, at most, but for those of units still drawn.
const FACINGS_KEPT = 4000;

// `delta` radians taken the short way round: between half a turn either way.
const shortTurn = (delta: number): number =>
  delta - Math.PI * 2 * Math.round(delta / (Math.PI * 2));

// How long the camera takes to glide to a square it's centred on, or to turn, in ms.
const GLIDE = 350;

// How far behind a unit's battles may fall before those under way are over at once, as the spec has the queue (§8.2),
//  or, where a battle takes longer, its fighters playing their clips, two of the longest: the new one, or one it's in.
const BATTLES_BEHIND = 2000;

// The most units that may start fading in or out as one batch of tiles is taken: past that, as when a turn's handed over
//  or a whole stretch of the map comes into sight, they come and go at once.
const FADES_AT_ONCE = 8;

// A unit as it's shown, kept: the page fills the objects it holds in place as patches come, so what a marker shows of it
//  is copied, its hit points and all.
const keptUnit = (unit: Unit): Unit => ({
  ...unit,
  ...(unit.hitPoints ? { hitPoints: { ...unit.hitPoints } } : {}),
  ...(unit.defence ? { defence: { ...unit.defence } } : {}),
  ...(unit.improvements ? { improvements: [...unit.improvements] } : {}),
});

// An object the page fills in place as patches come, copied a level down: its own values, and theirs.
const copied = <T extends object>(object: T): T =>
  Object.fromEntries(
    Object.entries(object).map(([name, value]) => [
      name,
      Array.isArray(value)
        ? [...value]
        : value !== null && typeof value === 'object'
        ? { ...value }
        : value,
    ])
  ) as T;

/**
 * A city as it's shown, kept, as `keptUnit` keeps a unit: what its marker and its banner show of it (its size, what it's
 *  building and how far, how it grows, what it yields), so a patch filling the page's objects in place leaves it as it
 *  was. Its players, whose objects reach round to the city itself, are shared.
 */
export const keptCity = (city: Tile['city']): Tile['city'] =>
  city
    ? {
        ...city,
        ...(city.growth ? { growth: copied(city.growth) } : {}),
        ...(city.build ? { build: copied(city.build) } : {}),
        ...(city.yields
          ? { yields: city.yields.map((each) => ({ ...each })) }
          : {}),
      }
    : city;

// How long the camera's distance stays the same before it's kept, in ms: a pinch or a zoom changes it every frame.
const KEEP_DISTANCE_AFTER = 500;

// How long after a frame drawn with the camera moving the landmarks' names are looked at again, ms: a gesture ends
//  with no frame of its own, and the names are laid for where the camera rests (`#settleNames`).
const NAMES_SETTLE_AFTER = 200;

// How near, in tiles, what the camera looks at is to where it's sent for it to be there already.
const SAME_PLACE = 0.001;

// How much of the way to the land's height under the focus the camera rises or falls each frame, so it doesn't jolt
//  over every hill as it moves.
const HEIGHT_EASE = 0.25;

// How long the mouse rests on a square before its tooltip opens, as on the 2D map.
const HOVER_DELAY = 400;

// How far past the land under a point on the screen a unit there may be and still be picked (`#tileAt`): the land's
//  picked as it's drawn, and found to within a hair, and a unit standing on it is barely in front of it. A unit behind
//  a hill or a mountain, hidden by it, is far further.
const LAND_SLACK = 0.05;

// How clear of the haze a city's banner is to take clicks and the mouse resting on it, from 1 short of the haze to 0
//  where it hides the land: one fainter lets them through to the land, faded as it is.
const BANNER_TAKES_POINTER = 0.5;

// How many of the land's points the banners' reading of it keeps (`#bannerGround`, #1662), before it forgets them and
//  reads again: more than the cities in sight need in a frame, some fifty points for one looked down on and a few
//  hundred for one far off and looked at low, and fewer than a large world seen over a long game, which it would
//  otherwise come to hold.
const BANNER_GROUND_MOST = 100000;

// What was on a square attacked as a battle there came (`MapView3D#fight`): its city and units, and whether the
//  battle's patch has been released for it since, the page's world as it is after the battle there.
type Before = {
  square: string;
  city: Tile['city'];
  units: Unit[];
  // The battle's own: when it came, by the tiles queued (`#queued`), whether the attacker won, and the defender.
  after: number;
  won: boolean;
  defender: string;
  patched: boolean;
};

// What a square's marked with, for telling which units come and go (`MapView3D#fadeChanged`): its units, kept as they
//  were drawn, as the page fills what it holds in place; the one shown on top, if any's shown; and whether it stood in
//  front of a city there.
type Marked = {
  units: Unit[];
  shown: string | null;
  ringed: boolean;
  inCity: boolean;
};

// What the mouse rests on (a square, or a city's banner, `key`, with its city's square): where the mouse is on the
//  page, the timer before its tooltip opens, and whether it has.
type Hover = {
  key: string;
  x: number;
  y: number;
  // Where the mouse is on the canvas, and on the page.
  canvasX: number;
  canvasY: number;
  clientX: number;
  clientY: number;
  timer: number | null;
  open: boolean;
};

// A square being chosen for a long-range order: which it takes, what's done with it, and the window saying what for.
type Picking = {
  accept: (tile: Tile) => boolean;
  onPick: (tile: Tile) => void;
  window: { close(): void } | null;
};

// The blink's tick where the page gives none: every half a second, as the 2D map's (`IntervalHandler`), returning what
//  stops it. None where there's no `setInterval`.
const everyHalfSecond = (tick: () => void): (() => void) => {
  if (typeof setInterval !== 'function') {
    return (): void => {};
  }

  const interval = setInterval(tick, 500);

  return (): void => clearInterval(interval);
};

// How often the view of a city whose screen is under another's (`CityView`) is drawn for what moves in it, at most, in
//  milliseconds: it may have changed in any frame the map draws, as a unit walks there, but it's not the one looked at.
const UNDER_FRAME = 500;

// A city as what a square yields it is read for (`squareYields`), or none.
type YieldsCity = Parameters<typeof squareYields>[1];

export class MapView3D implements MapRenderer {
  readonly portal: MapPortal3D;
  readonly world: World;

  #canvas: HTMLCanvasElement;
  // What floats over the map, and where it covers it, in the canvas's px from its corner (`measureCovered`).
  #coveredBy: HTMLElement[];
  #covered: { left: number; top: number; right: number; bottom: number }[] = [];
  #land: Land;
  #stage: Stage;
  // The `?debug=1` overlay: frame time, draw calls, triangles and chunks waiting (§12).
  #stats: HTMLElement | null = null;
  #frameTime = 0;
  // Where the map was centred when the chunks waiting were last put in order, as `u,v`.
  #focused = '';
  // The camera now, the one it's gliding to, if it is, and the height it looks at, following the land's.
  #orbit: Orbit;
  // A glide: where from and to, when it started, how far it turns, as asked, the way asked, and how much of the way
  //  the camera was last drawn, eased.
  #glide: {
    from: Orbit;
    to: Orbit;
    started: number | null;
    turn: number;
    drawn: number;
  } | null = null;
  #lookHeight: number | null = null;
  // The mouse, the wheel and touch moving the camera; and where its distance is kept, and what was kept last.
  #input: CameraInput;
  #distance: MapView3DDeps['cameraDistance'];
  #keptDistance: number;
  // The wait to keep a distance, and the distance it's waiting to keep.
  #keeping: ReturnType<typeof setTimeout> | null = null;
  #waitingToKeep: number | null = null;
  // Whether the camera stops at the poles, as it starts: the portal's after that, which the options can change.
  #lockAtStart: boolean;
  // Whether the camera has been centred on anything yet: the first time, it's put there at once.
  #centred = false;
  // What the camera was last put to look at, before a turn held it further from an edge of the world (`BEYOND_EDGE`):
  //  gone back to as it's turned back.
  #put: readonly [number, number] = [0, 0];
  // How big the canvas is on the page, as `#resize` last sized it: nothing before it has.
  #canvasSize = { width: 0, height: 0 };
  // What a square does when clicked or held, the page's; and a square being chosen for a long-range order, if one is.
  #squares: MapView3DDeps['squares'];
  // How the page words markers: cities' names, and busy units' letters.
  #words: MarkerWords;
  // Which way each unit faces, by its id: the way the map events last saw it move, or attack.
  #facings = new Map<string, number>();
  // The units walking from square to square (`walks.ts`), each walk drawn as a walker of its own, its units left off
  //  the squares they're on until it's over.
  #walks: Walks;
  // Each unit walking: as the page has it, to draw it from; and the squares marked without it since, to mark again with
  //  it once it's there.
  #walkingUnits = new Map<string, Unit>();
  #heldFor = new Map<string, Set<string>>();
  // Those of them a ship carries, as each one's last step said: a rival's isn't said to be aboard once it's in port,
  //  though it's still sailing in (#1966), and one that's left its ship may still be.
  #carried = new Set<string>();
  // What each walker was last drawn as.
  #walkersDrawn = new Map<string, string>();
  // How far each walker's gone, by its id, and where it was last drawn: its figures' legs keep up (`STRIDE`).
  #walked = new Map<string, { at: [number, number]; by: number }>();
  // Whether each walker's figures ease from or into idling, by its id, as decided once as its ease began, with the
  //  square they ease from or into: so a square idling only as it was, a little further out than one may start
  //  (`idleSquares`), doesn't switch them to standing mid-way, nor a camera moved meanwhile.
  #eases = new Map<string, { key: string; idles: boolean }>();
  // Walks over before the patch for their units' last step has come, as when meeting a leader holds the patches: each
  //  stands where it ended, its units still left off their squares, until it comes. By its id, with the units it has.
  #unpatched = new Map<string, Walker>();
  #unpatchedUnits = new Set<string>();
  // The squares of each walking unit's last step (`x,y`), and the last tile queued before it, until a tile for either of
  //  them queued since has come: that step's patch, as the worker sends both squares of every move the player's view
  //  knows, just after the step. Tiles queued before it, for the step before, say, are not.
  #awaiting = new Map<string, { squares: [string, string]; after: number }>();
  // How many tiles have been queued, and the count at each square's latest: queued, then released, until it's taken.
  #queued = 0;
  #queuedAt = new Map<string, number>();
  #releasedAt = new Map<string, number>();
  // Battles under way (`battles.ts`): each attacker drawn on its own, left off its square till its battle's over. The
  //  square attacked is shown as it was before each battle there, till its blow: what was on it then, by battle, in
  //  the order they came. Those that fell at a blow, drawn where they stood till they're gone; and units fallen whose
  //  patch hasn't come, left off.
  #battles = new Battles();
  // Battles' squares lit with motion reduced, rather than fought (`battleLights.ts`), by their squares (`x,y`): each's
  //  light, or none till its first frame, its band, when its battle was, and when another battle there was, lit
  //  already, to light it again from its next frame (`#placeLights`).
  #lights = new Map<
    string,
    {
      light: BattleLight | null;
      mesh: HighlightMesh;
      at: number;
      again: number | null;
    }
  >();
  // The squares lit for the city the mouse rests on, or its banner (`workedSquares.ts`, plan 3.5): its square (`x,y`),
  //  or none; the squares it
  //  works, by key, as last worked out, and those whose yields are shown (`#showYields`, `#placeWorked`); those drawn,
  //  by key, all but where a battle's lit, to lay them again only once that changes; and whether they're to be worked
  //  out again, as tiles have been taken since.
  #workedCity: string | null = null;
  #worked: ReadonlySet<string> = new Set();
  #workedYields: ReadonlySet<string> = new Set();
  #workedDrawn = '';
  // Who holds each square (#1975), read from the cities on the squares taken (`#takeTiles`), and the border band laid
  //  on each square that has one (`borders.ts`), by its key: none in a game without territory.
  #territories: Territories | null = null;
  #borderBands = new Map<string, BorderBand>();
  // The names of the map's landmarks, written along them on the ground (`landmarkNames.ts`, #2124): what says which
  //  (`MapView3DDeps.landmarkNames`); each landmark's name as it's laid, by its id, or nothing laid where the tiles
  //  seen of it can't hold it yet, with what it was laid for; the landmarks each tile is part of, by its key; the
  //  tiles cities stand on, once a name's been laid (`#cityKeys`); those to lay again whatever they were laid for;
  //  and how wide each letter is, for one a unit tall. None in a game whose map has no landmarks.
  #landmarkNames: () => readonly NamedLandmark[] = () => [];
  #stopLandmarkNames: () => void = (): void => {};
  #names = new Map<string, { key: string; laid: LaidName | null }>();
  #namedTiles = new Map<string, string[]>();
  #nameCities: Set<string> | null = null;
  #namesStale = new Set<string>();
  // Those of them the land has moved under (`#namesChanged`): how high it is under each is read again. Another laid
  //  again, as the camera's turned or a city's been founded by it, keeps what it found (`LaidName.relief`), so it
  //  stays raised over its range or lying on the land as it was, as high as it was.
  #namesReshaped = new Set<string>();
  // And those a city has come or gone beside, which may be pushed along by it (`NameSetting.moved`).
  #namesMoved = new Set<string>();
  #namesLaid = false;
  // Whose landmarks they are, as the page says; the camera as the names were last checked against it, once it had
  //  come to rest (`#namesSettled`); and which names the stage was last given, those that can be read from there.
  #landmarksWhose: () => string = () => '';
  #namesWhose = '';
  #namesDue: ReturnType<typeof setTimeout> | null = null;
  #namesViewed = '';
  #namesDrawn = '';
  #letterWidths = new Map<string, number>();
  #letterMeasure: CanvasRenderingContext2D | null | undefined = undefined;
  #workedStale = false;
  // The views of cities their open screens have (`CityView`, #2273), the last opened last; those whose lit squares and
  //  yields are laid as they are now (`#layAsides`); and the number the next is known by.
  #cityViews: CityView[] = [];
  #asidesLaid = new Set<string>();
  #nextAside = 1;
  // The frame asked for a city view that's owed one (`#drawAsides`), till it's asked for; and whether the frame asked
  //  for is for them alone.
  #viewsDue: ReturnType<typeof setTimeout> | null = null;
  #forViews = false;
  // Units arriving or leaving with no move (`fades.ts`): the units each square's marked with, and the square each unit's
  //  marked on, to tell, as tiles are taken, which have come and which have gone; those fading out, drawn where they
  //  stood as they were; and those fading in, by the square they're marked on. Not till the view's drawn once.
  #fades = new Fades();
  // The wakes ships walking leave, by their walk's id (`wakes.ts`).
  #wakes = new Wakes();
  #squareUnits = new Map<string, Marked>();
  #unitSquare = new Map<string, string>();
  #fadingOut = new Map<
    string,
    {
      units: Unit[];
      // The one shown on top, ringed as it was, or nothing.
      shown: string | null;
      at: WalkPoint;
      facing: number;
    }
  >();
  #fadingIn = new Map<string, { key: string; unit: string }>();
  #settled = false;
  // What each square released since tiles were last taken was marked with as it was first released, and every unit
  //  marked anywhere then: what tiles taken are told against, as the game marks squares again (the active unit's, say)
  //  after it releases them, before the frame takes them.
  #releasedFrom = new Map<string, Marked>();
  #markedAtRelease: Set<string> | null = null;
  #before = new Map<string, Before>();
  #fallen = new Map<string, { units: Unit[]; defender: string }>();
  // The battles whose attackers have moved on from them, won (`#movedOn`): their parts over before the battles are.
  #attackersDone = new Set<string>();
  // The puffs of smoke drawn where losers fall, and where shots land, by id (`#puff`, `#placeShots`).
  #puffs = new Set<string>();
  // The shots of battles whose attackers shoot (`shots.ts`), by battle: when each of its figures' shots leaves, in its
  //  clip, which have, where they land, on the world's own copy, how many figures it has, and how quick its clip plays;
  //  and whether it fires them as it's drawn, with no clip, its figures then each that fires (`Fires`).
  #shotsOf = new Map<
    string,
    {
      times: ShotTime[];
      left: Set<number>;
      target: [number, number, number];
      figures: number;
      rate: number;
      drawn: boolean;
    }
  >();
  // The shots in flight, or landed and bursting, or with smoke where they left, by id: their battle, what they are,
  //  from where to where, when they leave and land, and how quick their battle's clips play.
  #flying = new Map<
    string,
    {
      battle: string;
      kind: ShotKind;
      from: [number, number, number];
      to: [number, number, number];
      leaves: number;
      lands: number;
      rate: number;
    }
  >();
  #gone = new Set<string>();
  // How the player chose units to move, and whether others' are shown walking.
  #walkOptions: MapView3DDeps['walks'];
  #backdrop: MapView3DDeps['backdrop'];
  // The unit whose ring is shown, and the square it's on as the map has it: the active unit, but while it walks on after
  //  the game's chosen another, its moves spent, the ring and the camera wait for it to get there (§8.2), so the next unit
  //  isn't shown picked while the last is still walking. Where the camera was asked to go meanwhile, the last asked for.
  #ringed: string | null = null;
  #ringedTile: Coordinate | null = null;
  #centreAfter: Coordinate | null = null;
  // The map pressed while they wait: the walk's over at once (`#hurry`), but the camera stays where the player's
  //  looking, as they may be about to move it.
  #pressed = (): void => {
    if (this.#holding()) {
      this.#centreAfter = null;
    }

    this.#hurry();
  };
  // A key pressed while they wait, as for the unit now active: the walk's over at once, so what it's for is shown where
  //  it is. Not a key typed in a field, a modifier alone, or a shortcut with Ctrl, Cmd or Alt.
  #keyed = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;

    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key) ||
      (target !== null &&
        (target.isContentEditable ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))
    ) {
      return;
    }

    this.#hurry();
  };
  #transport: MapView3DDeps['transport'];
  #picking: Picking | null = null;
  // The square the mouse rests on, waiting to show its tooltip or showing it, and whose tooltips they'd be; and whether
  //  an open one is to be shown again once the frame's banners are drawn: its square has changed, or the banners have
  //  been painted again, hidden or shown.
  #hover: Hover | null = null;
  #hoverChanged = false;
  // Where the mouse rests over the map, on the canvas, or nowhere: it's left the map, or a press or a glide began. The
  //  square under it is lit (`highlight.ts`): which, by its key, or none; whether its band's shown, as it isn't where a
  //  battle's lit (`#lights`); and whether the land under it has changed. Where a battle's light has gone with the
  //  pointer still on its square, the pointer's band stays away till the pointer moves, or the map moves another square
  //  under it (`#highlitHeld`), so it doesn't come on for a moment between one battle's light and the next's.
  #pointer: { x: number; y: number } | null = null;
  #highlit: string | null = null;
  #highlitShown = false;
  #highlitHeld: string | null = null;
  #highlightStale = false;
  // Where the camera was when the square under the mouse was last picked, to pick it again only once it's moved.
  #highlightView = '';
  // Whose map it is, asked each time: a watcher's change of view may have made it another's (#1239).
  #playerId: () => string;
  #endHover = (): void => {
    const hover = this.#hover;

    if (hover === null) {
      return;
    }

    if (hover.timer !== null) {
      window.clearTimeout(hover.timer);
    }

    this.#hover = null;
    document.removeEventListener('keydown', this.#endHover, true);
    this.#lightWorked(null);

    if (hover.open) {
      this.#squares.endTooltip(this.#canvas);
    }
  };
  // The minimap's overview, if there's a minimap, and whether the squares have changed since it was drawn.
  #minimap: Minimap3D | null = null;
  #minimapStale = true;
  // The squares marked now, by `x,y`, each with what it was marked with, so a square marked the same is left alone.
  #marked = new Map<string, string>();
  // The interface's banners, where it draws them (`MapView3DDeps['cityBanners']`): each city's painted alone, by its
  //  square, as it was when its square was last marked; the art, its scale and the density they were all last painted
  //  at; the canvas they're drawn on, over the map's; and what stops the theme or the fonts changing being told of.
  #cityBanners: NonNullable<MapView3DDeps['cityBanners']> | null;
  #banners = new Map<
    string,
    { signature: string; banner: CityBannerImage | null }
  >();
  // Whether any banner was drawn the last frame, so a canvas with none is left as it is; and whether one has failed
  //  to paint, which is said once.
  #bannersDrawn = false;
  #bannerFailed = false;
  #bannersPaintedFor = '';
  // Where each city with a banner stands on the land, by its square, worked out once: again only where the land under
  //  it changes.
  #bannerSites = new Map<string, BannerSite>();
  // The land as it's drawn, read for whether it hides a city from the camera, each of its points once, till it changes,
  //  or it's kept too many (`BANNER_GROUND_MOST`).
  #bannerGround: ReturnType<Land['surface']> | null = null;
  // How far the land hid each banner's city, kept for the camera and the land as they were (`#bannerHiddenFor`).
  #bannerHidden = new Map<string, number>();
  #bannerHiddenFor = '';
  // The banners' canvas's pixels to each of the page's, as it was last sized, or none before it was.
  #bannerRatio: number | null = null;
  // The banners drawn the last frame that take the pointer, in the order they were drawn: each city's square, and where
  //  its banner is on the canvas, in the page's px.
  #bannersShown: {
    key: string;
    left: number;
    top: number;
    right: number;
    bottom: number;
  }[] = [];
  #bannerCanvas: HTMLCanvasElement | null = null;
  #stopRestyled: () => void = (): void => {};
  // A frame asked for to draw in, if one is; and whether it's to draw what's changed (`#draw`), not only units idling
  //  or the blink.
  #frame: number | null = null;
  #wanted = false;
  // When the last frame drawn in a frame of the browser's began, by its clock; and the squares whose units were asked
  //  to idle in the last, while any did.
  #drawnAt = -Infinity;
  #idlers: ReadonlySet<string> = new Set();
  // The beasts drawn on specials by sets' models idling (`Stage#idleSpecials`), by their keys (`Stage#idleBeasts`), as
  //  they were chosen to idle in the last frame, while any did.
  #beastIdlers: ReadonlySet<string> = new Set();
  // The rivers flowing near the camera (`#flow`), by their keys (`Land#flowing`), as they were in the last frame.
  #flowers: ReadonlySet<string> = new Set();
  // The sea's squares near the camera (`#waves`), by their keys (`Land#seas`), as they were in the last frame.
  #waving: ReadonlySet<string> = new Set();
  // The squares whose fish swim (`Stage#swim`), as units' stacks idle (`idleSquares`), and those fish, by their keys
  //  (`Stage#swimmers`): a whole shoal at once, as they were chosen in the last frame, while any did.
  #swimSquares: ReadonlySet<string> = new Set();
  #swimmers: ReadonlySet<string> = new Set();
  // The squares marked with a unit, which may idle.
  #unitsMarked = new Set<string>();
  #tileQueue = new TileQueue();
  // The world's tiles, and how many, when its terrain was last read: replaced, it's read again.
  #worldTiles: Tile[] = [];
  #worldTileCount = 0;
  #activeUnit: Unit | null = null;
  #pendingTile: Coordinate | null = null;
  #unitsShown = true;
  // How big units are drawn: `UNIT_SCALE` times life size, times the size the player chose; and what stops a change to
  //  it being told.
  #unitSize: number;
  // The model each unit type is drawn with, by its type, from the sets of models (`MapView3DDeps['models']`), as each
  //  model's loaded, with the rank of the set it's from: the built-in set's figures for the rest.
  #models = new Map<string, { id: string; rank: number }>();
  #modelOf = (type: string): string | null =>
    this.#models.get(type)?.id ?? null;
  // The model each plant's drawn with, by the plant as a set names it (`conifer`, `Jungle:broadleaf`), from the sets of
  //  models as each model's loaded, with the rank of the set it's from: the built-in set's shapes for the rest.
  #plants = new Map<string, { id: string; rank: number }>();
  // How far each model drawing plants reaches round its origin, for each of its height, by its id: the room it takes.
  #plantReaches = new Map<string, number>();
  // The models each special's drawn with, by the special as a set names it (`Horse`, `Tundra:Game`), from the sets of
  //  models as each model's loaded, each by its id with how far it reaches, the order its herd's beasts take them in
  //  as its set names them, and the rank of the set they're from: the earliest set that draws it draws it, and the
  //  built-in set's beasts the rest.
  #specials = new Map<
    string,
    { rank: number; ids: Map<string, SpecialSize>; herd: readonly string[] }
  >();
  // The model each Wonder's drawn with, by the engine's name for it, from the sets of models as each model's loaded,
  //  with the rank of the set it's from: the earliest set that draws it draws it, and the built-in set's look the rest.
  #wonderModels = new Map<string, { rank: number; model: WonderModel }>();
  // The model each kind of pond life's drawn with (`duck`), from the sets of models as each model's loaded, with the
  //  rank of the set it's from: the earliest set that draws it draws it, and the built-in set's look the rest.
  #pondModels = new Map<string, { rank: number; model: PondModel }>();
  // The model each of a game's plugin's tile improvements is drawn with, by the engine's name for it, likewise: the
  //  earliest set that draws it draws it, and the look the plugin gives it the rest.
  #improvementModels = new Map<string, { rank: number; model: WonderModel }>();
  // The model each of a game's plugin's natural wonders is drawn with, by the engine's name for its feature, likewise.
  #naturalWonderModels = new Map<
    string,
    { rank: number; model: WonderModel }
  >();
  // The model each of a game's plugin's city buildings is drawn with, by the engine's name for it, likewise: the
  //  earliest set that draws it draws it, and the landmark the plugin has it drawn as the rest.
  #buildingModels = new Map<string, { rank: number; model: WonderModel }>();
  // Whether models have arrived since the squares were last marked: they're all marked again at the next frame, once
  //  however many arrived.
  #modelsArrived = false;
  #stopUnitSize: () => void = (): void => {};
  #stopUnitBases: () => void = (): void => {};
  #unitBases = true;
  #stopGrid: () => void = (): void => {};
  #stopTileIcons: () => void = (): void => {};
  // Whether a mark drawn as a special has its badge too.
  #tileIcons: () => boolean = () => false;
  // How much is drawn, as the player chose it (`quality.ts`), and no longer told of it changing in Options.
  #quality: () => Quality = (): Quality => 'high';
  #stopQuality: () => void = (): void => {};
  // No longer told of how the colours are drawn changing in Options.
  #stopColours: () => void = (): void => {};
  // The first game's timing of how fast the map draws (§9.4, `#measured`): what's told how much to draw from now on,
  //  or none once it has been, or where it's not wanted; the quality being drawn while it's timed, which is none
  //  until it begins, and which trial that is; the frames a second each trial so far drew at; and of the one being
  //  timed, when its drawing began, when its last frame did, how far apart its frames have come since it warmed up,
  //  and how many came late. And the quality the stage and the canvas were last told, and how many sets of models are
  //  still being fetched: nothing's timed until they're all in.
  #measure: ((quality: Quality) => void) | null = null;
  #trial: Quality | null = null;
  #trialAs: Trial = 'high';
  #trialLate = 0;
  #drawnQuality: Quality | null = null;
  #modelsLoading = 0;
  #timed: Partial<Record<Trial, number>> = {};
  #trialBegan = 0;
  #trialFrame = 0;
  #trialIntervals: number[] = [];
  #toggleGrid: () => void = (): void => {};
  // No longer told of how units move changing in Options, nor of less motion being asked for or no longer (#1340).
  #stopWalksChanged: () => void = (): void => {};
  #stopMotionChanged: () => void = (): void => {};
  // How the unit awaiting orders is marked, as the player chose it (`unitMarkerMode`), and in what colour, as the theme
  //  gives it, each read at each blink, and as they were last read; whether its figures are shown in the blink now; the
  //  square it's marked on; and what stops the blink.
  #markerMode: () => UnitMarkerMode = () => 'ring';
  #mode: UnitMarkerMode = 'ring';
  #ringColourOf: () => string | undefined = () => undefined;
  #ringColour: string | undefined = undefined;
  #blinkShown = true;
  #ringedKey: string | null = null;
  #stopBlink: () => void = (): void => {};
  #yieldsShown = false;
  // Whether the yields drawn are out of date (`#showYields`), and which are drawn: every square's (`all`), or those of
  //  the squares worked by the city the mouse rests on or whose screen is open, by key; or none (`null`).
  #yieldsStale = true;
  // Whether the stage has any of them, or any of the marks a game's plugins put on tiles (`tileMarks`), drawn with them;
  //  how each mark seen so far is drawn, by its name among the yields'; and what says a tile's.
  #yieldsPlaced = false;
  #markDrawings = new Map<string, YieldDrawing>();
  #marksOf: NonNullable<MapView3DDeps['tileMarks']> = () => null;
  #yieldsDrawn: string | null = null;
  // Each square's yields laid out, by `x,y`, or nothing where it yields nothing, and the yields they're of: kept until
  //  its land changes or it yields something else (its city's figures, which change with the city).
  #yieldsLaid = new Map<
    string,
    { of: readonly unknown[]; laid: LaidYields | null }
  >();
  // How wide a circle fits inside a square, in the world's units: what a square's yields are fitted in.
  #inner: number;
  // What stops the page telling of its art changing, which the yields' icons are drawn from.
  #stopArtChanged: () => void = (): void => {};
  // What takes back the page's lookups of the plugins' looks and marks, which are the models' own (#2142).
  #stopLookUps: (() => void)[] = [];
  #waiting = false;
  // The 2D art the city screen and windows draw with, as it was when last asked.
  #art: MapView3DDeps['art'];
  #artId: string;
  // The canvas's box and the screen's pixels per px it was last sized to, as `width×height@ratio`.
  #size = '';
  #resizeHandler = (): void => this.#resize();
  #resizeObserver: ResizeObserver | null = null;
  #disposed = false;

  constructor(deps: MapView3DDeps, stageFactory: StageFactory = createStage) {
    this.#canvas = deps.mapCanvas;
    this.#coveredBy = deps.coveredBy;
    this.#art = deps.art;
    this.#cityBanners = deps.cityBanners ?? null;
    this.#words = {
      cityName: deps.cityName,
      unitStatus: deps.unitStatus,
      unitMarks: deps.unitMarks,
    };
    this.#unitSize = UNIT_SCALE * (deps.unitSize?.get() ?? 1);
    this.#artId = deps.art.id();
    this.#stopLookUps = [
      lookUpPluginUnits(deps.unitLooks ?? ((): undefined => undefined)),
      lookUpPluginLandmarks(deps.landmarkLooks ?? ((): undefined => undefined)),
      lookUpPluginImprovements(
        deps.improvementLooks ?? ((): undefined => undefined)
      ),
      lookUpPluginNaturalWonders(
        deps.naturalWonderLooks ?? ((): undefined => undefined)
      ),
      lookUpMarkedSpecials((tile) =>
        (deps.tileMarks?.()?.(tile) ?? []).flatMap(({ special, sprite }) =>
          special === undefined
            ? []
            : [{ special, insteadOf: sprite?.insteadOf ?? [] }]
        )
      ),
    ];
    this.world = deps.world;
    // As the game played has its tiles drawn (`tileLooks` on the page).
    const drawn = drawnWorld(deps.world, deps.drawnTile ?? ((tile) => tile));

    this.#land = new Land(drawn);
    // A city attacked is laid as it was till the blow, as its marker shows it (`#before`): the first battle there's.
    this.#land.keepCities((x, y) => {
      const square = `${x},${y}`;

      for (const before of this.#before.values()) {
        if (before.square === square) {
          return before.city;
        }
      }

      return undefined;
    });
    this.#walks = new Walks(this.#land.layout.period());
    this.#walkOptions = deps.walks;
    this.#backdrop = deps.backdrop;
    hazeAtLeast(deps.backdrop?.haze ?? 0);
    this.#inner = innerOf(this.#land.layout, deps.world.topology());
    // Read just now, by the land.
    this.#worldTiles = deps.world.tiles();
    this.#worldTileCount = this.#worldTiles.length;
    this.#distance = deps.cameraDistance;
    this.#lockAtStart = deps.lockVerticalEdges;

    const kept = deps.cameraDistance.get();

    // The distance the player last chose, kept within the camera's range; and kept as it is, so it's saved again only
    //  once the player changes it.
    this.#orbit = this.#settle({
      ...defaultOrbit(this.#land.layout.centre(0, 0)),
      ...(kept === null ? {} : { distance: kept }),
    });
    this.#put = this.#orbit.focus;
    this.#keptDistance = this.#orbit.distance;
    this.portal = new MapPortal3D(deps, {
      centre: () => this.#centreSquare(),
      centreOn: (x, y) => this.#centreSoon(x, y),
      cityView: () => this.#openCityView(),
      // Drawn again, and the camera settled again: stopping at the poles, or not, changes how far round the world
      //  repeats, and so how far down it looks drawn back (`lowestPitch`).
      changed: () => {
        this.#orbit = this.#settle(this.#stood());
        this.#draw();
      },
      visible: (x, y, margin) => this.#visible(x, y, margin),
    });

    this.#stage = stageFactory(deps.mapCanvas, {
      period: this.#land.layout.period(),
      ground: this.#land.ground(),
      grid: this.#land.layout.topologyId,
      backdrop: deps.backdrop,
      yieldIcon: deps.yieldIcon,
      // The marks are drawn as the yields are, each by its own name.
      yieldDrawing: (name) =>
        this.#markDrawings.get(name) ?? deps.yieldDrawing?.(name) ?? null,
    });

    // Before any marker's made.
    // A backdrop's units have none.
    this.#unitBases =
      deps.backdrop === undefined && (deps.unitBases?.get() ?? true);
    this.#stage.setUnitBases?.(this.#unitBases);

    // After the stage: one that can't be made leaves no minimap behind it.
    if (deps.minimapCanvas !== null) {
      this.#minimap = new Minimap3D(
        deps.minimapCanvas,
        this.#land.layout,
        drawn,
        this.#land.extentV(),
        (u, v) => {
          // Somewhere the player chose: not where the camera was to go once the ring's moved on.
          this.#centreAfter = null;
          // Settled, so a glide to a point by an edge ends where the camera stops, not short of its time; and for the
          //  land there, not the land the camera's over now, which may be higher and keep it further from the edge.
          this.#moveTo(
            this.#settleThere({
              ...(this.#glide?.to ?? this.#orbit),
              focus: [u, v],
            }),
            undefined,
            true
          );
        }
      );
    }

    if (deps.debug && deps.mapCanvas.parentElement) {
      this.#stats = this.#statsOverlay(deps.mapCanvas.parentElement);
      // For the console, as `?debug=1` tooling is.
      (window as unknown as { civMap3DView?: MapView3D }).civMap3DView = this;
    }

    // Over the map, after its canvas so it's drawn over it, as the stats are; clicks go through it to the map.
    if (this.#cityBanners !== null && deps.mapCanvas.parentElement) {
      const banners = document.createElement('canvas');

      banners.className = 'map3d-banners';
      banners.setAttribute('aria-hidden', 'true');
      Object.assign(banners.style, {
        left: '0',
        pointerEvents: 'none',
        position: 'absolute',
        top: '0',
      });
      deps.mapCanvas.after(banners);
      this.#bannerCanvas = banners;
    } else {
      // Nowhere to draw them: the cities named over them, as before.
      this.#cityBanners = null;
    }

    this.#bannersPaintedFor = this.#bannersFor();
    // The grid's lines, where the player's asked for them (§4.6): drawn over the land as it's built.
    this.#stage.showGrid?.(deps.grid?.get() ?? false);
    // Its colours drawn as the player's asked (§9.3), before its first frame.
    this.#stage.colours?.(deps.colours?.get() ?? 'neutral');
    // And as much drawn as the player's asked for (§9.4).
    this.#quality = (): Quality => this.#trial ?? deps.quality?.get() ?? 'high';
    this.#applyQuality();

    // Timed in its first game, where the page wants it: asked once, here, not at every frame.
    const measure = deps.quality?.measure;

    if (measure?.wanted()) {
      this.#measure = (quality: Quality): void => measure.done(quality);
    }

    this.#land.queueAll(...this.#focus());
    // How the unit awaiting orders is marked, and in what colour, as the page says now, before anything's marked.
    this.#marksOf = deps.tileMarks ?? this.#marksOf;
    this.#markerMode = deps.unitMarker ?? ((): UnitMarkerMode => 'ring');
    this.#mode = this.#markerMode();
    this.#ringColourOf = (): string | undefined =>
      deps.unitRing?.() || undefined;
    this.#ringColour = this.#ringColourOf();
    this.#markAll();

    this.portal.on('activate-unit', (unit, order) =>
      deps.activateUnit(unit, order)
    );

    this.#squares = deps.squares;
    this.#playerId =
      typeof deps.playerId === 'function'
        ? deps.playerId
        : (
            (id) => (): string =>
              id
          )(deps.playerId);
    this.#transport = deps.transport;
    this.#input = new CameraInput(
      deps.mapCanvas,
      {
        orbit: () => this.#orbit,
        lookHeight: () => this.#lookHeight ?? 0,
        setOrbit: (orbit) => this.setOrbit(orbit),
        turnTo: (orbit) => this.#turnTo(orbit),
        zoomTo: (orbit) => this.#zoomTo(orbit),
        settle: (orbit) => this.#settle(orbit),
      },
      {
        click: (x, y) => this.#clicked(x, y),
        menu: (x, y, clientX, clientY, pressed) =>
          this.#menu(x, y, clientX, clientY, pressed),
        menuOnRightClick: () => this.#squares.menuOnRightClick(),
        menuOpen: () => this.#squares.menuOpen(),
        hover: (at) => this.#hovered(at),
      }
    );

    window.addEventListener('resize', this.#resizeHandler);
    document.addEventListener('keydown', this.#keyed, true);
    deps.mapCanvas.addEventListener('pointerdown', this.#pressed, true);

    // Not everywhere the map is built has one (the tests' DOM doesn't).
    if (typeof ResizeObserver !== 'undefined' && deps.mapCanvas.parentElement) {
      this.#resizeObserver = new ResizeObserver(this.#resizeHandler);
      this.#resizeObserver.observe(deps.mapCanvas.parentElement);
    }

    this.#resize();
    // The land built from the start, wherever the map is centred: centring it on the square it's on already asks for
    //  nothing.
    this.#draw();

    // Last, once the map's made: one that can't be leaves nothing listening to Options. Each marker drawn again at the
    //  size chosen, as Options changes it.
    this.#stopUnitSize =
      deps.unitSize?.onChange((): void => {
        const size = UNIT_SCALE * (deps.unitSize?.get() ?? 1);

        if (size !== this.#unitSize && !this.#disposed) {
          this.#unitSize = size;
          this.#markAll();
          this.#draw();
        }
      }) ?? ((): void => {});
    // And with or without their bases.
    this.#stopUnitBases =
      deps.unitBases?.onChange((): void => {
        if (!this.#disposed) {
          this.#unitBases = deps.unitBases?.get() ?? true;
          this.#stage.setUnitBases?.(this.#unitBases);
          this.#markAll();
          this.#draw();
        }
      }) ?? ((): void => {});
    // And every mark's badge, or only those of the marks it draws no other way.
    this.#tileIcons = (): boolean => deps.tileIcons?.get() ?? false;
    this.#stopTileIcons =
      deps.tileIcons?.onChange((): void => {
        if (!this.#disposed) {
          this.#yieldsStale = true;
          this.#draw();
        }
      }) ?? ((): void => {});
    // And the names of the map's landmarks, as one is found, more of one is seen, or the player hides or shows them.
    this.#landmarkNames = (): readonly NamedLandmark[] =>
      deps.landmarkNames?.get() ?? [];
    this.#landmarksWhose = (): string => deps.landmarkNames?.whose?.() ?? '';
    this.#stopLandmarkNames =
      deps.landmarkNames?.onChange((): void => {
        if (!this.#disposed) {
          this.#layNames();
          this.#draw();
        }
      }) ?? ((): void => {});
    // And the grid's lines shown or hidden, as Options changes them, or `g` does through it.
    this.#toggleGrid = (): void => deps.grid?.toggle?.();
    this.#stopGrid =
      deps.grid?.onChange((): void => {
        if (!this.#disposed) {
          this.#stage.showGrid?.(deps.grid?.get() ?? false);
          this.#draw();
        }
      }) ?? ((): void => {});
    // Its colours drawn as Options changes them (§9.3).
    this.#stopColours =
      deps.colours?.onChange((): void => {
        if (!this.#disposed) {
          this.#stage.colours?.(deps.colours?.get() ?? 'neutral');
          this.#draw();
        }
      }) ?? ((): void => {});
    // And as much drawn as Options asks for now: the canvas sized again, as its pixels may have changed.
    this.#stopQuality =
      deps.quality?.onChange((): void => {
        if (!this.#disposed) {
          // The player's own choice now: nothing's timed, and none's drawn in its place.
          this.#measure = null;
          this.#trial = null;
          this.#drawQuality();
          this.#draw();
        }
      }) ?? ((): void => {});
    // Drawn again as units' moves are turned back on in Options, or less motion is no longer asked for (#1340): a frame
    //  with nothing else changed, from which the units near the camera idle again, as nothing else would start them
    //  till the camera moved or a unit walked. Turned off, the frame under way stops them anyway.
    const again = (): void => {
      if (!this.#disposed) {
        this.#draw();
      }
    };

    this.#stopWalksChanged = deps.walks?.onChange?.(again) ?? ((): void => {});

    const motion =
      typeof window === 'undefined'
        ? undefined
        : window.matchMedia?.('(prefers-reduced-motion: reduce)');

    if (typeof motion?.addEventListener === 'function') {
      motion.addEventListener('change', again);
      this.#stopMotionChanged = (): void =>
        motion.removeEventListener('change', again);
    }

    // The unit awaiting orders blinking where it does, every half a second as the 2D map's blinks, and marked again as
    //  the player chooses: a choice in Options takes at the next tick.
    this.#stopBlink = (deps.blinkEvery ?? everyHalfSecond)(() => this.#blink());
    // And the yields' icons drawn again from the page's art when it changes, and the banners painted again with it.
    this.#stopArtChanged =
      deps.artChanged?.((): void => {
        if (!this.#disposed) {
          this.#yieldsStale = true;
          this.#paintBannersAgain();
        }
      }) ?? ((): void => {});
    // As they are with the theme, or the fonts loaded, they're painted with.
    this.#stopRestyled =
      this.#cityBanners?.restyled((): void => {
        if (!this.#disposed) {
          this.#paintBannersAgain();
        }
      }) ?? ((): void => {});

    deps.models?.forEach(({ url }, rank) => this.#loadModels(url, rank));
  }

  // The set of models at `url`, `rank`th of the page's, loaded: each unit type its models draw marked again with its
  //  model as each arrives, unless an earlier set's (a lower rank's) already has, and each plant they draw laid again
  //  with its model, likewise. One that can't be had leaves what the type was drawn with, a later set's or the built-in
  //  set's figures, said once.
  #loadModels(url: string, rank: number): void {
    // Whether any plant it draws is drawn with its model.
    let grown = false;

    if (this.#stage.loadModels !== undefined) {
      this.#modelsLoading++;
    }

    this.#stage
      .loadModels?.(
        url,
        (id, types) => {
          if (this.#disposed) {
            return;
          }

          const taken = types.filter(
            (type) => (this.#models.get(type)?.rank ?? Infinity) >= rank
          );

          if (taken.length === 0) {
            return;
          }

          taken.forEach((type) => this.#models.set(type, { id, rank }));
          this.#modelsArrived = true;
          this.#draw();
        },
        (id, plants, reach) => {
          if (this.#disposed) {
            return;
          }

          this.#plantReaches.set(id, reach);
          plants
            .filter(
              (plant) => (this.#plants.get(plant)?.rank ?? Infinity) >= rank
            )
            .forEach((plant) => {
              this.#plants.set(plant, { id, rank });
              grown = true;
            });
        },
        (id, specials, size, herds) => {
          if (this.#disposed) {
            return;
          }

          specials.forEach((special, k) => {
            const drawn = this.#specials.get(special);

            // A herd's models, each as it arrives, from the same set; an earlier set's left as they are.
            if (drawn === undefined || drawn.rank > rank) {
              this.#specials.set(special, {
                rank,
                ids: new Map([[id, size]]),
                herd: herds[k] ?? [id],
              });
              grown = true;
            } else if (drawn.rank === rank) {
              drawn.ids.set(id, size);
              grown = true;
            }
          });
        },
        (id, wonders, box) => {
          if (this.#disposed) {
            return;
          }

          wonders
            .filter(
              (wonder) =>
                (this.#wonderModels.get(wonder)?.rank ?? Infinity) > rank
            )
            .forEach((wonder) => {
              this.#wonderModels.set(wonder, { rank, model: { id, ...box } });
              grown = true;
            });
        },
        (id, kinds, { along }) => {
          if (this.#disposed) {
            return;
          }

          kinds
            .filter(
              (kind) => (this.#pondModels.get(kind)?.rank ?? Infinity) > rank
            )
            .forEach((kind) => {
              this.#pondModels.set(kind, { rank, model: { id, along } });
              grown = true;
            });
        },
        (id, improvements, box) => {
          if (this.#disposed) {
            return;
          }

          improvements
            .filter(
              (improvement) =>
                (this.#improvementModels.get(improvement)?.rank ?? Infinity) >
                rank
            )
            .forEach((improvement) => {
              this.#improvementModels.set(improvement, {
                rank,
                model: { id, ...box },
              });
              grown = true;
            });
        },
        (id, naturalWonders, box) => {
          if (this.#disposed) {
            return;
          }

          naturalWonders
            .filter(
              (naturalWonder) =>
                (this.#naturalWonderModels.get(naturalWonder)?.rank ??
                  Infinity) > rank
            )
            .forEach((naturalWonder) => {
              this.#naturalWonderModels.set(naturalWonder, {
                rank,
                model: { id, ...box },
              });
              grown = true;
            });
        },
        (id, buildings, box) => {
          if (this.#disposed) {
            return;
          }

          buildings
            .filter(
              (building) =>
                (this.#buildingModels.get(building)?.rank ?? Infinity) > rank
            )
            .forEach((building) => {
              this.#buildingModels.set(building, {
                rank,
                model: { id, ...box },
              });
              grown = true;
            });
        }
      )
      // Laid again once for the set, once all its models have been tried, rather than for each as it arrives.
      .then(() => {
        if (grown && !this.#disposed) {
          this.#growPlants();
        }
      })
      .catch((error: unknown) =>
        console.warn("The 3D map's models couldn't be loaded:", error)
      )
      // All in, or none to come: a frame, from which the first game's timing may begin (`#measured`).
      .then(() => {
        this.#modelsLoading--;
        this.#draw();
      });
  }

  // Every plant and special a set's models draw laid again with them: a kind on a terrain of its own with its own
  //  model, but only where no earlier set draws the kind, so the earliest set draws it, as with units; and a feature on
  //  a terrain of its own likewise. A herd's beasts take a special's models in turn, in the order its set names them,
  //  of those that arrived, each spaced as far as the biggest reaches.
  #growPlants(): void {
    const plants = new Map<string, string>(),
      specials = new Map<string, SpecialModels>();

    drawnFirst(this.#plants).forEach((plant) =>
      plants.set(plant, this.#plants.get(plant)!.id)
    );
    drawnFirst(this.#specials).forEach((special) => {
      const { ids: arrived, herd } = this.#specials.get(special)!,
        ids = herd.filter((id) => arrived.has(id)),
        sizes = [...arrived.values()];

      // None of its herd's models known by the ids its herd names: the built-in set's beasts, rather than none.
      if (ids.length === 0) {
        return;
      }

      specials.set(special, {
        ids,
        across: Math.max(...sizes.map(({ across }) => across)),
        along: Math.max(...sizes.map(({ along }) => along)),
        tall: Math.max(...sizes.map(({ tall }) => tall)),
      });
    });

    this.#land.growWith(
      plants,
      ...this.#focus(),
      this.#plantReaches,
      specials,
      new Map(
        [...this.#wonderModels].map(([wonder, { model }]) => [wonder, model])
      ),
      new Map([...this.#pondModels].map(([kind, { model }]) => [kind, model])),
      new Map(
        [...this.#improvementModels].map(([improvement, { model }]) => [
          improvement,
          model,
        ])
      ),
      new Map(
        [...this.#naturalWonderModels].map(([naturalWonder, { model }]) => [
          naturalWonder,
          model,
        ])
      ),
      new Map(
        [...this.#buildingModels].map(([building, { model }]) => [
          building,
          model,
        ])
      )
    );
    this.#draw();
  }

  /** The land, for the `?debug=1` console. */
  land(): Land {
    return this.#land;
  }

  /** The camera now, for the `?debug=1` console and the tests. */
  orbit(): Orbit {
    return this.#orbit;
  }

  /**
   * Whether the camera's on its way somewhere: gliding to a square, or being dragged, pinched or flicked. The debug page
   *  follows it once it's still.
   */
  moving(): boolean {
    return this.#glide !== null || this.#input.moving();
  }

  /** The camera put where it's asked, at once, for the `?debug=1` console. */
  setOrbit(orbit: Orbit): void {
    const [u, v] = this.#orbit.focus;

    // Brought nearer or turned where it is.
    if (orbit.focus[0] === u && orbit.focus[1] === v) {
      this.#turnTo(orbit);

      return;
    }

    this.#endHover();
    this.#glide = null;
    this.#orbit = this.#settle(orbit);
    this.#put = this.#orbit.focus;
    this.#draw();
  }

  // The camera turned, tilted or brought nearer at once, looking at what it was put to look at (`#put`), wherever an
  //  edge of the world has held it since.
  #turnTo(orbit: Orbit): void {
    this.#endHover();
    this.#glide = null;
    this.#orbit = this.#settle({ ...orbit, focus: this.#put });
    this.#draw();
  }

  /** The unit active now, and where it's drawn while its move is answered. */
  activeUnit(): { unit: Unit | null; pendingTile: Coordinate | null } {
    return { unit: this.#activeUnit, pendingTile: this.#pendingTile };
  }

  centre(tile: Tile): void {
    this.portal.setCenter(tile.x, tile.y);
  }

  /**
   * Turns the view `steps` eighths of a turn: clockwise seen from above, or the other way for fewer than none. Pressed
   *  again before it's done, it turns on the same way, however far: never back the short way round.
   */
  turnBy(steps: number): void {
    const target = this.#goingTo();

    this.#moveTo(
      { ...target, yaw: target.yaw + steps * TURN_STEP },
      this.#turnLeft() + steps * TURN_STEP
    );
  }

  /**
   * How the camera's turned, for the keys that move a unit: the way it's turning to, mid-turn, and the way each of the
   *  grid's directions points on the ground, from a square to its neighbour, as the land's laid out.
   */
  heading(): MapHeading {
    return {
      turn: (this.#glide?.to ?? this.#orbit).yaw,
      directions: groundDirections(this.#land.layout, this.world.topology()),
    };
  }

  /** Turns the view to look north, the short way round from where it faces now. */
  faceNorth(): void {
    this.#moveTo({ ...this.#goingTo(), yaw: 0 }, shortTurn(-this.#orbit.yaw));
  }

  // Where the camera's on its way to; or where it is, looking at what it was put to look at (`#put`), for a turn.
  #goingTo(): Orbit {
    return this.#glide?.to ?? this.#stood();
  }

  // The camera now, looking at what it was put to look at, where it's still: for how far it's held off that to change,
  //  and it to go back as far as it may at once, not on the next turn.
  #stood(): Orbit {
    return this.#glide === null
      ? { ...this.#orbit, focus: this.#put }
      : this.#orbit;
  }

  // What's still to turn of the glide under way, the way it was asked, from the camera as it was last drawn, which a
  //  new glide starts from: none without one. Not from the yaw drawn, which is kept within a turn.
  #turnLeft(): number {
    const glide = this.#glide;

    return glide === null ? 0 : glide.turn * (1 - glide.drawn);
  }

  /** Nothing to flip yet: the stress runner's view modes are the 2D map's layers. */
  debugViewModes(): (() => void)[] {
    return [];
  }

  // The blink's tick: the way the unit awaiting orders is marked read again, and its colour, and all marked again where
  //  either's changed (a ring comes or goes, or takes the colour, and it's shown); otherwise, where it blinks, its
  //  figures shown or hidden in turn.
  #blink(): void {
    if (this.#disposed) {
      return;
    }

    const mode = this.#markerMode(),
      colour = this.#ringColourOf();

    if (mode !== this.#mode || colour !== this.#ringColour) {
      this.#mode = mode;
      this.#ringColour = colour;
      this.#blinkShown = true;

      if (this.#ringedKey !== null) {
        this.#stage.showFigures?.(this.#ringedKey, true);
      }

      this.#markAll();
      this.#draw();

      return;
    }

    if (mode === 'ring' || this.#ringedKey === null) {
      return;
    }

    this.#blinkShown = !this.#blinkShown;
    this.#stage.showFigures?.(this.#ringedKey, this.#blinkShown);
    // The minimap's marker in step with it (`#showMinimap`), which a frame that draws only what idles wouldn't place.
    this.#showMinimap();

    // Only drawn again, as nothing else has changed: the next frame that draws only what idles, or at once where there
    //  are no frames.
    if (typeof requestAnimationFrame === 'function') {
      this.#ask();
    } else {
      this.#draw();
    }
  }

  dispose(): void {
    this.#keepDistance(true);

    if (this.#namesDue !== null) {
      clearTimeout(this.#namesDue);
      this.#namesDue = null;
    }
    this.#disposed = true;
    this.#stopBlink();
    this.#walks.endAll(0);
    this.#battles.endAll(0);
    this.#fades.endAll();
    this.#fadingOut.clear();
    this.#fadingIn.clear();
    this.#releasedFrom.clear();
    this.#markedAtRelease = null;
    this.#squareUnits.clear();
    this.#unitSquare.clear();
    this.#before.clear();
    this.#fallen.clear();
    this.#attackersDone.clear();
    this.#shotsOf.clear();
    this.#flying.clear();
    this.#gone.clear();
    this.#unpatched.clear();
    this.#unpatchedUnits.clear();
    this.#awaiting.clear();
    document.removeEventListener('keydown', this.#keyed, true);
    this.#canvas.removeEventListener('pointerdown', this.#pressed, true);

    this.#stopUnitSize();
    this.#stopUnitBases();
    this.#stopGrid();
    this.#stopTileIcons();
    this.#stopLandmarkNames();
    this.#stopQuality();
    this.#stopColours();
    this.#stopWalksChanged();
    this.#stopMotionChanged();
    this.#stopArtChanged();
    this.#stopRestyled();
    this.#stopLookUps.forEach((stop) => stop());
    this.#bannerCanvas?.remove();
    this.#banners.clear();
    this.#bannerSites.clear();
    this.#bannerGround = null;
    this.#bannerHidden.clear();
    this.#endHover();
    [...this.#cityViews].forEach((view) => view.release());
    this.#input.dispose();
    this.#minimap?.dispose();
    window.removeEventListener('resize', this.#resizeHandler);
    this.#resizeObserver?.disconnect();

    if (this.#viewsDue !== null) {
      clearTimeout(this.#viewsDue);
      this.#viewsDue = null;
    }

    if (this.#frame !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.#frame);
    }

    this.#frame = null;
    this.#stats?.remove();
    this.#stage.dispose();

    const page = window as unknown as { civMap3DView?: MapView3D };

    // Not kept for the console once taken down, with its land and world.
    if (page.civMap3DView === this) {
      delete page.civMap3DView;
    }
  }

  /** Gives up choosing a square, if one is being chosen: its window goes, and a click is a click again. */
  endPicking(): void {
    const picking = this.#picking;

    if (picking === null) {
      return;
    }

    this.#picking = null;
    this.#canvas.classList.remove('picking-tile');
    picking.window?.close();
  }

  /** The tiles released so far are taken, the land they change queued to be built again, and the map drawn. */
  flush(): void {
    this.#takeTiles();
    this.#draw();
  }

  /**
   * A unit moved, or fought: it faces the way it went, or the way it attacked, and a defender faces its attacker. One
   *  that moved walks there, from where it was drawn.
   */
  mapEvent(event: MapEvent): void {
    if (event.kind === 'moved') {
      this.#walk(event.unit, event.from, event.to, event.carried === true);
      this.#face(event.unit.id, event.from, event.to);

      return;
    }

    this.#face(event.attacker.id, event.attacker.tile, event.defender.tile);
    this.#face(event.defender.id, event.defender.tile, event.attacker.tile);
    this.#fight(event);
  }

  // A battle: the attacker lunges to the edge between the two squares, and goes back, or fades away there if it lost;
  //  the loser fades away where it stood (`battles.ts`). Where they're drawn with rigged copies, it's paced for their
  //  clips (`clipPace`): one that shoots stands to, and the loser falls, then fades. Till the blow, the square attacked
  //  is shown as it was before.
  //  Not where there are no frames, or the player has asked for less motion, or for units to move at once; nor
  //  between other players with their moves not shown, nor off the screen; nor one whose defender the page doesn't
  //  have where it fought: those show how it went at once. With less motion asked for, but for that one it would be
  //  fought, the square attacked is lit once instead (`#lightBattle`). The attacker walking there, it's fought once
  //  it's there, as a rival's step and attack come together; one waiting for its patch there fights from where it
  //  stands; one the page doesn't have there yet, out of the dark, is drawn once it has. A unit's battles too far
  //  behind are over at once.
  #fight({
    attacker,
    defender,
    winner,
  }: Extract<MapEvent, { kind: 'battle' }>): void {
    const speed = this.#walkOptions?.speed() ?? 'normal',
      now = performance.now();

    if (
      typeof requestAnimationFrame !== 'function' ||
      speed === 'off' ||
      (attacker.player !== this.#playerId() &&
        defender.player !== this.#playerId() &&
        !(this.#walkOptions?.rivals() ?? true)) ||
      (!this.#visible(attacker.tile.x, attacker.tile.y, -0.5) &&
        !this.#visible(defender.tile.x, defender.tile.y, -0.5))
    ) {
      return;
    }

    // As the page has it there now: walking there, or waiting for its patch, it's drawn as it's held already, and
    //  marked there once the page has it (`#mark`).
    const attackerUnit = this.world
        .get(attacker.tile.x, attacker.tile.y)
        .units.find(({ id }) => id === attacker.id),
      defenderSquare = `${defender.tile.x},${defender.tile.y}`,
      tile = this.world.get(defender.tile.x, defender.tile.y),
      // A battle there before this one whose patch the page's world hasn't taken yet, as when a rival's attacks come
      //  together: this one's fought on what that one left, its loser gone.
      earlier = [...this.#before.values()]
        .filter(({ square, patched }) => square === defenderSquare && !patched)
        .at(-1),
      // What's on the square attacked, as the page has it before the battle's patch, kept, but those fallen already whose
      //  patch hasn't come: those drawn elsewhere, as one lunging in a battle of its own, aren't drawn there till they're
      //  back (`#mark`).
      before =
        earlier === undefined
          ? tile.units.filter(({ id }) => !this.#gone.has(id)).map(keptUnit)
          : earlier.units.filter(
              ({ id }) => !(earlier.won && id === earlier.defender)
            );

    if (
      this.#gone.has(attacker.id) ||
      !before.some(({ id }) => id === defender.id)
    ) {
      return;
    }

    // With less motion asked for, lit rather than fought, where the square attacked is on the screen.
    if (prefersReducedMotion()) {
      if (this.#visible(defender.tile.x, defender.tile.y, -0.5)) {
        this.#lightBattle(defender.tile, now);
      }

      return;
    }

    // Paced for the clips its fighters play, where they're drawn with rigged copies: the attacker as it's drawn, and
    //  the loser as it stood.
    const facts = (unit: Unit | undefined): RigFacts | null => {
        const marker = unit === undefined ? null : this.#unitsMarker([unit]);

        return marker === null ? null : this.#stage.rigFacts?.(marker) ?? null;
      },
      attackerShown = attackerUnit ?? this.#walkingUnits.get(attacker.id),
      attackerFacts = facts(attackerShown),
      // With no clip of its own to fight with, what it fires as it's drawn, where it does, as a cannon, a warship, a
      //  catapult, archers, soldiers with muskets or rifles, or an aircraft do (`unitFire`). One the page doesn't have
      //  yet, out of the dark, as the battle says it is.
      look =
        attackerShown === undefined
          ? unitLook(attacker.type)
          : unitLook(attackerShown._, attackerShown.__ ?? []),
      fires = firesShots(unitFire(look)),
      paced = clipPace(
        BATTLE_PACE,
        attackerFacts,
        winner === 'attacker'
          ? facts(before.find(({ id }) => id === defender.id))
          : attackerFacts,
        fires
      ),
      pace = speed === 'fast' ? quickerBattle(paced) : paced,
      busy = this.#battles.busyUntil([attacker.id, defender.id]),
      longest = Math.max(
        battleLength(pace),
        this.#battles.longest([attacker.id, defender.id])
      );

    if (busy !== null && busy - now > Math.max(BATTLES_BEHIND, 2 * longest)) {
      // Not those moved on from, whose losers fall on.
      this.#battlesOver(
        this.#battles.endWhere(
          (battle) =>
            (battle.attacker === attacker.id ||
              battle.attacker === defender.id) &&
            !this.#battles.released(battle.id),
          now
        )
      );
    }

    // Standing where it walked to, waiting for its step's patch: it fights from there, and the battle's patch is the one
    //  it waits for now.
    this.#stepsOn(attacker.id);
    // Drawn on its own from now on, though a ship brought it there.
    this.#carried.delete(attacker.id);

    const [fromU, fromV] = this.#land.layout.centre(
        attacker.tile.x,
        attacker.tile.y
      ),
      [toU, toV] = this.#land.layout.centre(defender.tile.x, defender.tile.y),
      { u: periodU, v: periodV } = this.#land.layout.period(),
      short = (delta: number, period: number | null): number =>
        period === null ? delta : delta - period * Math.round(delta / period),
      du = short(toU - fromU, periodU),
      dv = short(toV - fromV, periodV),
      attackerSquare = `${attacker.tile.x},${attacker.tile.y}`,
      // The defender as it's drawn there, which may be in the air.
      defenderShown = before.find(({ id }) => id === defender.id),
      defenderFlies =
        defenderShown !== undefined &&
        airborne(unitLook(defenderShown._, defenderShown.__ ?? [])),
      from = this.#standing(attacker.tile),
      fallsAt = this.#standing(defender.tile),
      battle = this.#battles.add(
        {
          attacker: attacker.id,
          defender: defender.id,
          attackerSquare: attacker.tile,
          defenderSquare: defender.tile,
          won: winner === 'attacker',
          from,
          edge: [fromU + du * REACH, fromV + dv * REACH],
          fallsAt,
          // Flying over what it attacks, as a bomber does: over the defender's square, won or lost, the short way round
          //  the world.
          ...(pace.flight === undefined
            ? {}
            : {
                over: [
                  from.at[0] + short(fallsAt.at[0] - from.at[0], periodU),
                  from.at[1] + short(fallsAt.at[1] - from.at[1], periodV),
                ] as const,
              }),
          facing: this.#facings.get(attacker.id) ?? Math.atan2(du, dv),
          defenderFacing:
            this.#facings.get(defender.id) ?? Math.atan2(-du, -dv),
          flies: { attacker: airborne(look), defender: defenderFlies },
          spent: spentStriking(look),
        },
        now,
        pace,
        // Walking there: once it's there.
        this.#walks.endsAt(attacker.id) ?? now
      );

    // Its attacker's shots, where it shoots, each landing on the square attacked, by the loser's feet, or, at an
    //  aircraft, at its body's middle (`airborneMiddle`): its clip's, or, with none, what it fires as it's drawn.
    const shooter = pace.clips?.fight ? attackerFacts : fires,
      shots = pace.clips?.fight
        ? attackerFacts?.clips.fight?.shots ?? []
        : fires?.shots ?? [];

    if (pace.clips?.shots && shooter !== null && shots.length > 0) {
      this.#shotsOf.set(battle.id, {
        // Lost, falling at the blow, only those its figures fire before they fall.
        times: shotsFired(
          shotTimes(shots, shooter.figures, shooter.stagger),
          winner !== 'attacker' && pace.clips.die
            ? (pace.reach / 1000) * pace.clips.rate
            : null
        ),
        left: new Set(),
        target: this.#onLand(
          battle.fallsAt.at,
          battle.fallsAt.lift +
            (defenderFlies
              ? airborneMiddle(this.#unitSize, this.#unitBases)
              : SHOT_TARGET)
        ),
        figures: shooter.figures,
        rate: pace.clips.rate,
        drawn: !pace.clips.fight,
      });
    }

    this.#before.set(battle.id, {
      square: defenderSquare,
      city: earlier?.city ?? keptCity(tile.city),
      units: before,
      after: this.#queued,
      won: winner === 'attacker',
      defender: defender.id,
      patched: false,
    });
    // Its city laid as it's kept, with its Wonders and the roads it's a hub of, where the world's dropped it already:
    //  where it hasn't, nothing's laid again.
    this.#landChangedAt(defender.tile.x, defender.tile.y);
    // Drawn as the page has it; out of the dark, once it has it there (`#mark`).
    if (attackerUnit !== undefined) {
      this.#walkingUnits.set(attacker.id, attackerUnit);
    }

    // Each waits for the battle's patch: the loser's gone from it, and the winner's as it came out.
    [attacker.id, defender.id].forEach((unit) =>
      this.#awaiting.set(unit, {
        squares: [attackerSquare, defenderSquare],
        after: this.#queued,
      })
    );
    this.#mark(attacker.tile.x, attacker.tile.y);
    this.#mark(defender.tile.x, defender.tile.y);
    this.#draw();
  }

  // The unit `unit` steps from the square `from` to `to`: it walks there (`walks.ts`), drawn on its own, and is left off
  //  the squares it's on till it's there, at the pace the player chose, twice as quick for other players' units. Not
  //  where there are no frames to walk it over, or the player has asked for less motion, or for units to move at once;
  //  nor a rival's off the screen, or with others' units' moves not shown, unless it's walking already; nor one the
  //  page doesn't have where it set off from, as one stepping out of the dark: those are drawn where the patch puts
  //  them, at once.
  #walk(
    unit: MapEventUnit,
    from: Coordinate,
    to: Coordinate,
    carried: boolean
  ): void {
    const speed = this.#walkOptions?.speed() ?? 'normal';

    // The unit ringed: where it is now, as the map has it, walked or not.
    if (unit.id === this.#ringed) {
      this.#ringedTile = to;
    }

    if (
      typeof requestAnimationFrame !== 'function' ||
      prefersReducedMotion() ||
      speed === 'off'
    ) {
      return;
    }

    // Another player's unit stepping on from its battle, as one taking the square it emptied: on its new square once its
    //  battle's over, as the step's patch has it, rather than the battle unseen.
    if (unit.player !== this.#playerId() && this.#battles.attacking(unit.id)) {
      this.#awaiting.set(unit.id, {
        squares: [`${from.x},${from.y}`, `${to.x},${to.y}`],
        after: this.#queued,
      });

      return;
    }

    // In a battle: it's over at once, and the unit steps from where it is; or, its blow fallen, the unit steps on from
    //  it, and the loser falls as it would (`Battles#moveOn`).
    this.#movedOn(this.#battles.moveOn(unit.id, performance.now()));

    const walking = this.#walks.walking(unit.id),
      seen =
        this.world.get(from.x, from.y).units.find(({ id }) => id === unit.id) ??
        (this.#leftOff(unit.id) ? this.#walkingUnits.get(unit.id) : undefined),
      own = unit.player === this.#playerId();

    if (
      seen === undefined ||
      (!own &&
        !walking &&
        (!(this.#walkOptions?.rivals() ?? true) ||
          (!this.#visible(from.x, from.y, -0.5) &&
            !this.#visible(to.x, to.y, -0.5))))
    ) {
      return;
    }

    const pace = this.#backdrop?.walk ?? (own ? OWN_PACE : RIVALS_PACE);

    this.#walkingUnits.set(unit.id, seen);

    if (carried) {
      this.#carried.add(unit.id);
    } else {
      this.#carried.delete(unit.id);
    }

    this.#awaiting.set(unit.id, {
      squares: [`${from.x},${from.y}`, `${to.x},${to.y}`],
      after: this.#queued,
    });
    this.#stepsOn(unit.id);

    // Drawn in the air, it flies an arc, straight; on the ground, along the road between them, as it bends, where one's
    //  drawn.
    const flies = airborne(unitLook(seen._, seen.__ ?? [])),
      via = flies
        ? undefined
        : this.#land.roadPath(from.x, from.y, to.x, to.y)?.slice(1, -1),
      // Where the routes there meet, off its middle: passing through along them, it goes by there.
      junction = flies ? {} : this.#junction(to);

    this.#walks.step(
      unit.id,
      from,
      to,
      this.#standing(from),
      {
        ...this.#standing(to),
        ...(via === undefined ? {} : { via }),
        ...junction,
      },
      performance.now(),
      speed === 'fast' ? quicker(pace) : pace,
      flies
    );
    // Off the square it set off from, now: `#face` marks it again.
    this.#draw();
  }

  // Where a unit stands on the square (`x`, `y`) as it's marked, on the land as it's drawn: at its middle, or in front
  //  of its city's buildings, whose marker's shown or hidden (`t`): where they stand, with the towns hidden too. As a
  //  point to walk from or to, with how far above the land there that is, and the square's middle, which it faces
  //  between, as a unit standing does.
  #standing(
    { x, y }: Coordinate,
    inCity: boolean = Boolean(this.world.get(x, y).city)
  ): WalkPoint {
    const [u, v] = this.#land.layout.centre(x, y),
      stands = this.#standsOn(x, y),
      at: [number, number] = [u, v + (inCity ? IN_FRONT_OF_CITY : 0)];

    return {
      at,
      lift: stands - Math.max(0, this.#land.surfaceAt(...at)),
      middle: [u, v],
      // And over its middle, for a walk that passes through it.
      middleLift: stands - Math.max(0, this.#land.surfaceAt(u, v)),
    };
  }

  // Where the roads and railroads on the square at (`x`, `y`) meet, off its middle, beside a mountain's peak, for a
  //  walk that passes through it along them (`SquareOverlay#junction`), and how far over the land there a unit stands,
  //  as over its middle (`#standing`). Nothing where they meet at its middle.
  #junction({
    x,
    y,
  }: Coordinate): Pick<WalkPoint, 'junction' | 'junctionLift'> {
    const junction = this.#land.junctionAt(x, y);

    if (junction === null) {
      return {};
    }

    const [u, v] = this.#land.layout.centre(x, y),
      ju = u + junction[0],
      jv = v + junction[1];

    return {
      junction,
      junctionLift:
        standHeight(this.#land.surface(), ju, jv) -
        Math.max(0, this.#land.surfaceAt(ju, jv)),
    };
  }

  // How high what's marked on the square at (`x`, `y`) stands: over the highest of the land under a unit's stand
  //  (`standHeight`). At sea, on the water at the middle, as a ship has no stand: lifted by a shore its stand would
  //  reach, it would float over the water.
  #standsOn(x: number, y: number): number {
    const [u, v] = this.#land.layout.centre(x, y);

    return isSea(this.world.get(x, y))
      ? Math.max(0, this.#land.surfaceAt(u, v))
      : standHeight(this.#land.surface(), u, v);
  }

  // A unit waiting for its patch steps on: it walks on from where it stands, and the walk that waited goes on waiting
  //  without it, or is taken away, left with no one.
  #stepsOn(unit: string): void {
    if (!this.#unpatchedUnits.delete(unit)) {
      return;
    }

    this.#unpatched.forEach((walker, id) => {
      const units = walker.units.filter((other) => other !== unit);

      if (units.length === walker.units.length) {
        return;
      }

      if (units.length === 0) {
        this.#unpatched.delete(id);
        this.#takeAway(id);

        return;
      }

      this.#unpatched.set(id, { ...walker, units });
    });
  }

  // Whether a unit's left off the squares it's on: walking, or waiting for its patch; attacking, or fallen in battle and
  //  waiting for the patch that takes it off.
  #leftOff(unit: string): boolean {
    return (
      this.#walks.walking(unit) ||
      this.#unpatchedUnits.has(unit) ||
      this.#battles.attacking(unit) ||
      this.#gone.has(unit)
    );
  }

  // The walkers where they are at `now`, each drawn as its units are now (active, shown or hidden, their size); those
  //  that are there, or given up, taken away, and the squares their units were left off marked again, with them. By
  //  the clock: with no frames for a while, as in a tab out of sight, the first frame drawn again ends those that are
  //  over.
  #placeWalkers(now: number): void {
    this.#walks.dropped().forEach((id) => this.#takeAway(id));
    // Those waiting for their patch, as their units are now: hidden, ringed, their size.
    this.#unpatched.forEach((walker) => this.#drawWalker(walker));

    if (this.#walks.size() === 0) {
      return;
    }

    // Less motion asked for mid-walk, or units to move at once: every walk's over now.
    if (
      prefersReducedMotion() ||
      (this.#walkOptions?.speed() ?? 'normal') === 'off'
    ) {
      this.#walksEnded(this.#walks.endAll(now));

      return;
    }

    const { going, ended } = this.#walks.at(now);

    this.#walksEnded(ended);
    going.forEach((walker) => {
      const marker = this.#drawWalker(walker, true, now);

      // Drawn sailing, a ship among its units, on top or carrying the one that is: its wake laid behind it.
      if (
        marker !== null &&
        walker.units.some((id) => {
          const unit = this.#walkingUnits.get(id);

          return (
            unit !== undefined &&
            unitLook(unit._, unit.__ ?? []).shape === 'ship'
          );
        })
      ) {
        this.#wakes.trail(walker.id, walker.at, now);
      }
    });
  }

  // The wakes ships leave (`wakes.ts`), as they are at `now`: those of ships sailing followed, as `#placeWalkers` has
  //  just laid them, the rest thinning away and taken off once they're gone. With less motion asked for, or units to
  //  move at once, they're gone at once.
  #placeWakes(now: number): void {
    if (this.#wakes.size() === 0) {
      return;
    }

    if (
      prefersReducedMotion() ||
      (this.#walkOptions?.speed() ?? 'normal') === 'off'
    ) {
      this.#wakes.endAll().forEach((id) => this.#stage.wake(id, null));

      return;
    }

    const { going, gone } = this.#wakes.at(now);

    gone.forEach((id) => this.#stage.wake(id, null));
    going.forEach(({ id, points }) => {
      const [newest] = points;

      if (newest === undefined) {
        this.#stage.wake(id, null);

        return;
      }

      // On the sea, wherever the ship is: one coming into port doesn't lift its wake off the water behind it, and the
      //  land hides what lies over it.
      const [u, v] = this.#wrapped(newest.at);

      this.#stage.wake(id, [u, 0, v], wakeShape(points));
    });
  }

  // A walker drawn as its units are now, where it is, at `now`: what it's drawn as. Going, its figures walk, where
  //  they're drawn with a rigged copy (plan 2.2), their legs keeping up with how far it's gone (`STRIDE`), from the
  //  start of their walk as it sets off, and easing from how they idled on the square they left as they get going, and
  //  into how they'll idle on the one they come to as they stop, or from and to standing where it doesn't idle;
  //  waiting where it's come, they stand.
  #drawWalker(
    walker: Walker,
    going = false,
    now = performance.now()
  ): TileMarker | null {
    const marker = this.#walkerMarker(walker.units);
    let clip: { role: ClipRole; seconds: number; under?: ClipUnder } | null =
      null;

    if (going) {
      const last = this.#walked.get(walker.id),
        // Where it is goes on round the world, not back over its seam (`walks.ts`), so every step's walked.
        by =
          (last?.by ?? 0) +
          (last === undefined
            ? 0
            : Math.hypot(walker.at[0] - last.at[0], walker.at[1] - last.at[1]));

      this.#walked.set(walker.id, { at: [walker.at[0], walker.at[1]], by });

      const { stance, stride } = walker,
        key = `${stance.x},${stance.y}`,
        eased = this.#eases.get(walker.id),
        idles =
          stride >= 1
            ? false
            : eased?.key === key
            ? eased.idles
            : this.#idlesAt(stance);

      if (stride >= 1) {
        this.#eases.delete(walker.id);
      } else {
        this.#eases.set(walker.id, { key, idles });
      }

      clip = {
        role: 'move',
        seconds: by / STRIDE,
        // Short of its stride, under its walk as far as it's short, its idle clip, by the clock and the way into it the
        //  square idles by (`Stage#idle`), so it's marked there again posed as it was; or, where the square doesn't
        //  idle, as decided as it began to ease (`#eases`), standing as the model does, as it's drawn there.
        ...(stride < 1
          ? {
              under: {
                role: idles ? 'idle' : null,
                seconds: now / 1000 + idlePhase(key),
                weight: 1 - stride,
              },
            }
          : {}),
      };
    }

    this.#drawFigure(walker, marker, 1, clip);

    return marker;
  }

  // Something walking or fighting (`id`) drawn as `marker`, where it is, `opacity` solid; an aircraft flying, `aloft`
  //  over its stand, or, flying over what it attacks, that far from it each way (`u`, height, `v`); its figures posed
  //  as `clip` has them, with what it has under it, where they're drawn with a rigged copy, or standing.
  #drawFigure(
    {
      id,
      at,
      lift,
      facing,
      aloft = 0,
    }: Pick<Walker, 'id' | 'at' | 'lift' | 'facing'> & {
      aloft?: number | readonly [number, number, number];
    },
    marker: TileMarker | null,
    opacity = 1,
    clip: (Fighter['clip'] & { under?: ClipUnder }) | null = null
  ): void {
    const signature =
      marker === null ? null : JSON.stringify([marker, this.#unitBases]);

    if (signature !== (this.#walkersDrawn.get(id) ?? null)) {
      this.#stage.setWalker(id, marker);

      if (signature === null) {
        this.#walkersDrawn.delete(id);
      } else {
        this.#walkersDrawn.set(id, signature);
      }
    }

    if (marker === null) {
      return;
    }

    this.#stage.placeWalker(id, this.#onLand(at, lift), facing, aloft);
    this.#stage.fadeWalker(id, opacity);
    this.#stage.poseWalker?.(
      id,
      clip?.role ?? null,
      clip?.seconds ?? 0,
      clip?.before,
      clip?.under
    );
  }

  // Where the point `at` on the ground is on the world's own copy.
  #wrapped(at: readonly [number, number]): [number, number] {
    const { u: periodU, v: periodV } = this.#land.layout.period(),
      within = (value: number, period: number | null): number =>
        period === null ? value : ((value % period) + period) % period;

    return [within(at[0], periodU), within(at[1], periodV)];
  }

  // Where the point `at` on the ground is, `lift` over the land there (the sea, where it's under the sea), on the world's
  //  own copy: as the stage places what walks, fights and puffs.
  #onLand(
    at: readonly [number, number],
    lift: number
  ): [number, number, number] {
    const [u, v] = this.#wrapped(at);

    return [u, Math.max(0, this.#land.surfaceAt(u, v)) + lift, v];
  }

  // The walker `id` taken off the stage, if it's drawn.
  #takeAway(id: string): void {
    this.#walked.delete(id);
    this.#eases.delete(id);

    if (this.#walkersDrawn.delete(id)) {
      this.#stage.setWalker(id, null);
    }
  }

  // What a walker's drawn as: its units alone, as a square's marked, the one on top the one ringed or the best
  //  defender; their figures turned as it goes, not as they last went. Nothing with its units hidden (`t`), unless
  //  the one ringed is among them; nor for one of only what a ship carries, whose steps came too long after the ship's
  //  to ride along with it (`RIDE`), as the ship's drawn on its own walk (#2379).
  #walkerMarker(ids: readonly string[]): TileMarker | null {
    if (ids.every((id) => this.#carried.has(id) && id !== this.#ringed)) {
      return null;
    }

    const units = ids.flatMap((id) => {
      const unit = this.#walkingUnits.get(id);

      if (unit === undefined) {
        return [];
      }

      // Aboard until it's there, whatever its patch says of it since.
      return !unit.aboard && this.#carried.has(id)
        ? [{ ...unit, aboard: true as const }]
        : [unit];
    });

    // The ship, not what it carries, wherever it's going: sailing into port or out of it as at sea (#1966). Whoever walks
    //  with nobody aboard anything is marked as ever.
    return this.#unitsMarker(units, this.#ringed, true);
  }

  // What units on their own are drawn as, as a tile's are marked, with no city: always one of them, as one aboard a
  //  ship that's drawn without it, an aircraft taking off or attacking say, isn't seen as its cargo.
  #unitsMarker(
    units: Unit[],
    ringed: string | null = this.#ringed,
    // At sea where they are, or are going, so a ship's drawn rather than what it carries (#1962).
    atSea: boolean = isSea(units[0]?.tile ?? {}),
    // The one on top, whichever's ringed or the best defender: by default, as a tile has them.
    onTop: string | null = null
  ): TileMarker | null {
    return this.#ringedAsChosen(
      markerFor(
        {
          city: null,
          units,
          isWater: atSea && units.some(({ aboard }) => !aboard),
        },
        ringed,
        this.#unitsShown,
        this.#words,
        () => 0,
        this.#unitSize,
        this.#modelOf,
        onTop
      )
    );
  }

  // `marker`, with the unit awaiting orders on it ringed where the player marks it with a ring, and in the theme's
  //  colour: walking, fighting or on its square.
  #ringedAsChosen(marker: TileMarker | null): TileMarker | null {
    if (marker?.unit?.active !== true) {
      return marker;
    }

    return {
      ...marker,
      unit: {
        ...marker.unit,
        ring: this.#mode !== 'blink',
        ...(this.#ringColour === undefined
          ? {}
          : { ringColour: this.#ringColour }),
      },
    };
  }

  // Whether any of a walker's units is waiting for the patch for its last step, as when meeting a leader holds it.
  #awaitsPatch({ units }: Walker): boolean {
    return units.some((unit) => this.#awaiting.has(unit));
  }

  // Walkers that are there, or stopped: those whose patch hasn't come stand where they ended till it does; the rest are
  //  taken away, and the squares their units were left off marked again with them, unless they walk on.
  #walksEnded(ended: Walker[]): void {
    const squares = new Set<string>();

    ended.forEach((walker) => {
      // Those attacking from where they walked to are drawn fighting from now on.
      const waiting = {
        ...walker,
        units: walker.units.filter((unit) => !this.#battles.attacking(unit)),
      };

      if (waiting.units.length > 0 && this.#awaitsPatch(waiting)) {
        this.#unpatched.set(waiting.id, waiting);
        waiting.units.forEach((unit) => this.#unpatchedUnits.add(unit));
        this.#drawWalker(waiting);

        return;
      }

      this.#takeAway(walker.id);
      walker.units.forEach((unit) => this.#unpatchedUnits.delete(unit));
      this.#release(walker.units, squares);
    });

    this.#released(squares);
  }

  // `units` are back on the squares they were left off, those `squares` are added to, to be marked again, unless they're
  //  still left off: walking on, or fighting. Those fallen are let go of, their squares marked again without them.
  #release(units: readonly string[], squares: Set<string>): void {
    units.forEach((unit) => {
      if (this.#leftOff(unit) && !this.#gone.has(unit)) {
        return;
      }

      this.#heldFor.get(unit)?.forEach((key) => squares.add(key));
      this.#heldFor.delete(unit);
      this.#walkingUnits.delete(unit);
      this.#carried.delete(unit);
    });
  }

  // `squares` marked again, units walking or fighting back on them: and the unit ringed there, or waiting for its patch,
  //  as the game is, the ring and the camera go where the game has them.
  #released(squares: Set<string>): void {
    const ringed = this.#ringed;

    if (
      ringed !== null &&
      ringed !== (this.#activeUnit?.id ?? null) &&
      !this.#walks.walking(ringed) &&
      !this.#battles.holds(ringed)
    ) {
      this.#caughtUp(squares);
    }

    squares.forEach((key) => {
      const [x, y] = key.split(',').map(Number) as [number, number];

      this.#mark(x, y);
    });
  }

  // The battles under way at `now`: the blows that have fallen since, those that are over, and what's drawn of each,
  //  as `#placeWalkers` has walks. Less motion asked for mid-battle, or units to move at once: every battle's over now.
  #placeBattles(now: number): void {
    const puffed = new Set<string>();

    if (this.#battles.size() === 0) {
      this.#puffsOver(puffed);

      return;
    }

    if (
      prefersReducedMotion() ||
      (this.#walkOptions?.speed() ?? 'normal') === 'off'
    ) {
      this.#battlesOver(this.#battles.endAll(now));
      this.#puffsOver(puffed);

      return;
    }

    const { going, struck, ended } = this.#battles.at(now);

    struck.forEach((battle) => this.#blow(battle, true));
    going.forEach((fighter) => {
      // Walking there yet, it's drawn walking.
      if (!fighter.fallen && this.#walks.walking(fighter.unit)) {
        this.#takeAway(fighter.id);

        return;
      }

      if (this.#drawFighter(fighter)) {
        puffed.add(this.#puff(fighter));
      }
    });
    this.#placeShots(now, going, puffed);
    this.#battlesEnded(ended);
    this.#puffsOver(puffed);
  }

  // The shots of the battles under way at `now` (`shots.ts`): each figure's leaving the node its clip names as the
  //  attacker's clip comes to it, where the figure's drawn now, or, fired as it's drawn, where what's drawn says, as
  //  the battle's clock comes to it (`Stage#muzzleAt`), or where the attacker is, and flying to the square
  //  attacked as its kind flies (`SHOT_LOOKS`), pointing the way it goes; one from a muzzle leaving smoke there, with a
  //  flash (`MUZZLE_PUFF`); each landed bursting in a puff of smoke there (`HIT_PUFF`), a shell's with a flash. Each
  //  puff's as quick as the battle's clips, added to `puffed`, then gone. Its attacker not drawn, as with units hidden
  //  (`t`), none is.
  #placeShots(now: number, going: Fighter[], puffed: Set<string>): void {
    // By the battle's clock (`fought`), not the clip its figures play: an attacker that's lost falls at the blow, its
    //  last figures' shots, quick ones landing before they've all left, still to leave (those it fires before it falls:
    //  `shotsFired`).
    going.forEach((fighter) => {
      const { id, battle, fallen, fought } = fighter,
        plan = this.#shotsOf.get(battle);

      // Not drawn yet, as one out of the dark the page doesn't have, its shots wait till it is.
      if (
        plan === undefined ||
        fallen ||
        fought === undefined ||
        !this.#walkersDrawn.has(id)
      ) {
        return;
      }

      plan.times.forEach((time, index) => {
        if (plan.left.has(index) || fought < time.leaves) {
          return;
        }

        const from =
            (plan.drawn
              ? this.#stage.muzzleAt?.(id, time.figure)
              : this.#stage.jointAt?.(id, time.figure, time.joint)) ??
            this.#flownTo(fighter, SHOT_TARGET),
          // Its target's copy nearest where it leaves, over the world's seam or not.
          { u: periodU, v: periodV } = this.#land.layout.period(),
          near = (value: number, to: number, period: number | null) =>
            period === null
              ? value
              : value + period * Math.round((to - value) / period),
          target: [number, number, number] = [
            near(plan.target[0], from[0], periodU),
            plan.target[1],
            near(plan.target[2], from[2], periodV),
          ],
          // As its clip came to it, though the frame's later.
          leaves = now - ((fought - time.leaves) * 1000) / plan.rate;

        plan.left.add(index);
        this.#flying.set(`${battle}-shot-${index}`, {
          battle,
          kind: time.kind,
          from,
          to:
            time.kind === 'bomb'
              ? stickAt(
                  from,
                  landsAt(from, target, time.figure, plan.figures),
                  time.shot,
                  plan.times.filter(({ figure }) => figure === time.figure)
                    .length
                )
              : landsAt(from, target, time.figure, plan.figures),
          leaves,
          lands: leaves + SHOT_LOOKS[time.kind].flight / plan.rate,
          rate: plan.rate,
        });
      });
    });

    this.#flying.forEach(
      ({ battle, kind, from, to, leaves, lands, rate }, id) => {
        const look = SHOT_LOOKS[kind],
          muzzle = `${id}-muzzle`,
          hit = `${id}-hit`;

        // Its puffs, not drawn this frame, are taken away with the rest (`#puffsOver`). One in flight lands as its
        //  attacker moves on from its battle, but with units hidden (`t`).
        if (
          !this.#walkersDrawn.has(battle) &&
          !(this.#battles.released(battle) && this.#unitsShown)
        ) {
          this.#stage.shot?.(id, null);
          this.#flying.delete(id);

          return;
        }

        // The smoke where it left a muzzle, with its flash, from when it left: seen though it lands in the same frame.
        const leaving =
            look.muzzle > 0 && ((now - leaves) * rate) / MUZZLE_PUFF,
          // Its puff where it lands, from when it landed: a shell's bursts, with a flash.
          landed = now < lands ? false : ((now - lands) * rate) / HIT_PUFF;

        if (leaving !== false && leaving < 1) {
          this.#puffs.add(muzzle);
          this.#stage.puff(muzzle, from, leaving, look.muzzle, true);
          puffed.add(muzzle);
        }

        if (landed === false) {
          const through = (now - leaves) / (lands - leaves);

          this.#stage.shot?.(
            id,
            shotAt(from, to, through, look.arc),
            through,
            kind,
            shotHeading(from, to, through, look.arc)
          );

          return;
        }

        this.#stage.shot?.(id, null);

        if (landed < 1) {
          this.#puffs.add(hit);
          this.#stage.puff(hit, to, landed, look.hit, look.burst);
          puffed.add(hit);
        }

        if (landed >= 1 && (leaving === false || leaving >= 1)) {
          this.#flying.delete(id);
        }
      }
    );
  }

  // The shots of `battle`, over: those in flight taken away, and those bursting gone with their puffs.
  #shotsOver(battle: string): void {
    this.#shotsOf.delete(battle);
    this.#flying.forEach((shot, id) => {
      if (shot.battle === battle) {
        this.#stage.shot?.(id, null);
        this.#stage.puff(`${id}-hit`, null);
        this.#puffs.delete(`${id}-hit`);
        this.#stage.puff(`${id}-muzzle`, null);
        this.#puffs.delete(`${id}-muzzle`);
        this.#flying.delete(id);
      }
    });
  }

  // A puff of smoke where the loser `fighter` falls (`billows.ts`), as far through as it's faded: its id.
  #puff(fighter: Fighter): string {
    const { battle, opacity, flies } = fighter,
      id = `${battle}-puff`;

    this.#puffs.add(id);
    // An aircraft's where it's drawn, in the air.
    this.#stage.puff(
      id,
      this.#flownTo(
        fighter,
        flies ? airborneMiddle(this.#unitSize, this.#unitBases) : 0
      ),
      1 - opacity
    );

    return id;
  }

  // Where `fighter` is drawn, `over` that: where its stand is, or, flying over what it attacks, where it's flown to,
  //  as high over the land under its stand as it's flown up from it (`#overheadAloft`).
  #flownTo(fighter: Fighter, over: number): [number, number, number] {
    const { at, lift } = fighter,
      [du, up, dv] = this.#overheadAloft(fighter),
      [u, , v] = this.#onLand([at[0] + du, at[1] + dv], 0);

    return [u, this.#onLand(at, lift + up + over)[1], v];
  }

  // How far `fighter`'s aircraft has flown from its stand, flying over what it attacks (`flyOver.ts`), each way (`u`,
  //  height, `v`): as high over its stand as its climb has it, and as much higher again as the land under it is higher
  //  than the land under its stand, so it never flies into a hill or mountain it passes over. None for any other.
  #overheadAloft({ at, overhead }: Fighter): [number, number, number] {
    if (overhead === undefined) {
      return [0, 0, 0];
    }

    const [du, dv] = overhead.offset,
      under = this.#onLand([at[0] + du, at[1] + dv], 0)[1],
      standing = this.#onLand(at, 0)[1];

    return [du, overhead.climb * CRUISE + Math.max(0, under - standing), dv];
  }

  // The puffs of smoke not in `puffed`, drawn this frame, taken away: their battles over, or their loser no longer
  //  drawn, as with units hidden.
  #puffsOver(puffed: ReadonlySet<string>): void {
    this.#puffs.forEach((id) => {
      if (!puffed.has(id)) {
        this.#puffs.delete(id);
        this.#stage.puff(id, null);
      }
    });
  }

  // Battles over at once, as `Battles#endWhere` has them: their blows fall now, with nothing left to fade; but for one
  //  only told its blow, going on, whose loser falls as it would.
  #battlesOver({ struck, ended }: { struck: Battle[]; ended: Battle[] }): void {
    struck.forEach((battle) => this.#blow(battle, !ended.includes(battle)));
    this.#battlesEnded(ended);
  }

  // A unit moved on from its battles (`Battles#moveOn`): those over at once, over; those it won attacking going on for
  //  their losers, it drawn no more there, its square marked again unless it's walked on (`#attackerDone`); and the ring
  //  free to go on, where it waited for one of them.
  #movedOn({
    struck,
    ended,
    released,
  }: {
    struck: Battle[];
    ended: Battle[];
    released: Battle[];
  }): void {
    const squares = new Set<string>();

    this.#battlesOver({ struck, ended });
    released.forEach((battle) => {
      if (battle.won) {
        this.#attackersDone.add(battle.id);
        this.#attackerDone(battle, squares);
      }
    });
    this.#released(squares);
  }

  // The blow falls in `battle`: the square attacked is shown as it is after it, or as it was before the next battle
  //  there; what fell, drawn where it stood to fade away, if it's `shown`; and the loser left off till its patch comes,
  //  if it hasn't.
  #blow(battle: Battle, shown: boolean): void {
    const { square, units } = this.#before.get(battle.id) ?? {
        square: '',
        units: [],
      },
      { x, y } = battle.defenderSquare,
      next = [...this.#before.entries()].find(
        ([id, before]) => id !== battle.id && before.square === square
      )?.[1],
      after = new Set(
        (next?.units ?? this.world.get(x, y).units).map(({ id }) => id)
      ),
      loser = battle.won ? battle.defender : battle.attacker,
      fell = units.filter(
        ({ id }) =>
          (battle.won && id === battle.defender) ||
          (!after.has(id) && !this.#leftOff(id))
      );

    this.#before.delete(battle.id);
    // Its city laid as it is now, or as the next battle there kept it.
    this.#landChangedAt(x, y);

    if (this.#awaiting.has(loser)) {
      this.#gone.add(loser);
    }

    if (shown && battle.won && fell.length > 0) {
      this.#fallen.set(battle.id, { units: fell, defender: battle.defender });
    }

    this.#mark(x, y);
  }

  // What the square `key` is marked with now, for telling which units come and go (`#fadeChanged`): `units`, kept as
  //  they are, the one shown on top, whether it's ringed, and whether it stands in front of a city. One fading out marked
  //  again, come back, say, is over: it's drawn here.
  #drawnOn(
    key: string,
    units: Unit[],
    { shown, ringed, inCity }: Omit<Marked, 'units'>
  ): void {
    (this.#squareUnits.get(key)?.units ?? []).forEach(({ id }) => {
      if (this.#unitSquare.get(id) === key) {
        this.#unitSquare.delete(id);
      }
    });

    if (units.length === 0) {
      this.#squareUnits.delete(key);
    } else {
      this.#squareUnits.set(key, {
        units: units.map(keptUnit),
        shown,
        ringed,
        inCity,
      });
    }

    units.forEach(({ id }) => this.#unitSquare.set(id, key));

    if (this.#fadingOut.size > 0) {
      const back = [...this.#fadingOut.entries()]
        .filter(([, out]) =>
          out.units.some((unit) => units.some(({ id }) => id === unit.id))
        )
        .map(([id]) => id);

      back.forEach((id) => this.#fades.end(id));
      this.#fadesOver(back);
    }
  }

  // Whether units coming and going fade: with frames, motion not asked against, and walks not chosen to be at once.
  //  With units hidden (`t`), none's shown, so none does.
  #fadesShown(): boolean {
    return (
      typeof requestAnimationFrame === 'function' &&
      !prefersReducedMotion() &&
      (this.#walkOptions?.speed() ?? 'normal') !== 'off'
    );
  }

  // Whether the unit `id` is drawn anywhere: marked on a square, or walking or fighting, or waiting for its patch, as a
  //  loser fallen in battle does. Those fading where they fell were taken off their square at the blow, not as tiles
  //  were taken, so never count as gone.
  #drawnAnywhere(id: string): boolean {
    return this.#unitSquare.has(id) || this.#leftOff(id);
  }

  // Tiles taken: the unit shown on a released square, `before`, that isn't drawn anywhere now fades out where it stood,
  //  with those gone with it, as one disbanded or lost, or gone out of sight, does; a unit beneath it going goes unseen.
  //  On a square that showed none, the unit on top now, if it wasn't marked anywhere (`markedBefore`), nor drawn walking
  //  or fighting, fades in, as one built or come into sight does; one shown over another comes at once. On the screen
  //  only, and a few at once: more, anywhere, as a turn handed over sends, come and go at once.
  #fadeChanged(
    before: ReadonlyMap<string, Marked>,
    markedBefore: ReadonlySet<string>
  ): void {
    const gone: [string, Marked, Unit[]][] = [],
      come: [string, string][] = [];

    before.forEach((was, key) => {
      const left = was.units.filter(({ id }) => !this.#drawnAnywhere(id)),
        top = this.#squareUnits.get(key)?.shown ?? null;

      if (was.shown !== null && left.some(({ id }) => id === was.shown)) {
        gone.push([key, was, left]);
      }

      if (was.units.length === 0 && top !== null && !markedBefore.has(top)) {
        come.push([key, top]);
      }
    });

    if (
      gone.length + come.length === 0 ||
      gone.length + come.length > FADES_AT_ONCE
    ) {
      return;
    }

    const onScreen = ([key]: [string, ...unknown[]]): boolean => {
      const [x, y] = key.split(',').map(Number) as [number, number];

      return this.#visible(x, y, 0);
    };

    const now = performance.now(),
      duration =
        (this.#walkOptions?.speed() ?? 'normal') === 'fast' ? FADE / 2 : FADE;

    gone.filter(onScreen).forEach(([key, was, units]) => {
      const [x, y] = key.split(',').map(Number) as [number, number];

      // As it was shown: where it stood, in front of a city it stood in front of, the one on top on top.
      this.#fadingOut.set(this.#fades.add('out', now, duration), {
        units: [
          ...units.filter(({ id }) => id === was.shown),
          ...units.filter(({ id }) => id !== was.shown),
        ],
        shown: was.ringed ? was.shown : null,
        at: this.#standing({ x, y }, was.inCity),
        facing: was.shown === null ? 0 : this.#facings.get(was.shown) ?? 0,
      });
    });
    come.filter(onScreen).forEach(([key, unit]) => {
      this.#fadingIn.set(this.#fades.add('in', now, duration), {
        key,
        unit,
      });
      this.#stage.fadeMarker(key, 0);
    });
    this.#draw();
  }

  // A battle's square, `at`, lit at `now` with less motion asked for (`battleLights.ts`), rather than fought: from the
  //  next frame drawn, so it comes up there however long the page is busy before it; lit already, lit for longer. Not
  //  a square the player hasn't seen, as the pointer's isn't.
  #lightBattle({ x, y }: Coordinate, now: number): void {
    const key = `${x},${y}`,
      lit = this.#lights.get(key);

    if (lit !== undefined) {
      // Waiting for its first frame still, it's lit as it would be, from this battle. Lit already, it's lit again from
      //  its next frame, as a light's first is, so it still comes up smoothly however long the page is busy first.
      if (lit.light === null) {
        lit.at = now;
      } else {
        lit.again = now;
      }
    } else if (isSeen(this.world.get(x, y))) {
      this.#lights.set(key, {
        light: null,
        mesh: highlightOf(this.#land.layout, this.#land.surface(), x, y),
        at: now,
        again: null,
      });
    }

    this.#draw();
  }

  // The battles' squares lit at `now` (`#lightBattle`), as bright as each is then, each lit from its first frame, and
  //  those gone no longer lit. One whose first frame comes too long after its battle (`BATTLES_BEHIND`), as one fought
  //  while the page was hidden, isn't lit at all, as a battle that far behind is over at once. The square under the
  //  pointer, lit for a battle or no longer, has its band taken away or laid again once the squares a city works are
  //  placed too (`#placeWorked`).
  #placeLights(now: number): void {
    this.#lights.forEach((lit, key) => {
      if (lit.light === null && now - lit.at > BATTLES_BEHIND) {
        this.#stage.lightBattle?.(key, null, 0);
        this.#lights.delete(key);

        return;
      }

      lit.light ??= battleLight(now);

      // Lit again by another battle since the last frame (`#lightBattle`), as from now (`litAgain`): gone meanwhile,
      //  afresh, as a light's first frame is; but not for a battle too far behind, as a first one isn't.
      if (lit.again !== null) {
        if (now - lit.again <= BATTLES_BEHIND) {
          lit.light = litAgain(lit.light, now) ?? battleLight(now);
        }

        lit.again = null;
      }

      const { mesh } = lit,
        strength = lightAt(lit.light, now);

      this.#stage.lightBattle?.(
        key,
        strength === null ? null : mesh,
        strength ?? 0
      );

      if (strength === null) {
        this.#lights.delete(key);

        // Held off only where the pointer's band would otherwise come back, not where it gives way to the squares a
        //  city works anyway, as then it'd stay off after they've gone.
        if (key === this.#highlit && !this.#worked.has(key)) {
          this.#highlitHeld = key;
        }
      }
    });
  }

  // Whether the pointer's band gives way on the square `key`: where a battle's lit, which marks it already, the two
  //  drawn alike, so either might be drawn over the other (#1458); where one's light has gone, till the pointer moves
  //  (`#highlitHeld`); and where the city the mouse rests on works the square, lit for it (`#placeWorked`).
  #bandGivesWay(key: string): boolean {
    return (
      this.#lights.has(key) ||
      key === this.#highlitHeld ||
      this.#worked.has(key)
    );
  }

  // The squares the city on `tile` works lit, as the mouse rests on it or its banner (`workedSquares.ts`), from the
  //  next frame; or none, for a square with no city, or none at all (`null`).
  #lightWorked(tile: Tile | null): void {
    const city = tile?.city ? `${tile.x},${tile.y}` : null;

    if (city === null && this.#workedCity === null) {
      return;
    }

    this.#workedCity = city;
    this.#workedStale = true;
    this.#draw();
  }

  // The squares lit for the city the mouse rests on (`#lightWorked`), worked out again where they're stale, and laid
  //  again where they, the land under them or the battles' squares lit among them have changed: none where a battle's
  //  lit (`#lights`), which comes first. Then, with the battles' squares placed too (`#placeLights`), the square under
  //  the pointer, where its band's to give way to either or no longer, has it taken away or laid again
  //  (`#bandGivesWay`, `#showHighlight`).
  #placeWorked(): void {
    const again = this.#workedStale;

    if (again) {
      const [x, y] = (this.#workedCity ?? '0,0').split(',').map(Number) as [
          number,
          number
        ],
        city = this.#workedCity === null ? null : this.world.get(x, y).city;

      this.#workedStale = false;
      this.#worked = new Set(
        city ? workedSquares(city, (u, v) => this.world.get(u, v)) : []
      );
      // Those whose yields are shown: the squares it works, those lit, and no others.
      this.#workedYields = this.#seenOf(this.#worked);
    }

    const drawn = [...this.#worked].filter((key) => !this.#lights.has(key)),
      signature = drawn.join(' ');

    if (
      this.#highlit !== null &&
      this.#bandGivesWay(this.#highlit) === this.#highlitShown
    ) {
      this.#highlightStale = true;
    }

    if (!again && signature === this.#workedDrawn) {
      return;
    }

    this.#workedDrawn = signature;
    this.#stage.setWorked?.(drawn.length === 0 ? null : this.#bandOn(drawn));
  }

  // Those of `keys` the player has seen: what one never seen yields a city isn't for the map to tell, as `y` doesn't.
  //  One seen while it's lit is told, as any tiles taken work these out again.
  #seenOf(keys: Iterable<string>): Set<string> {
    return new Set(
      [...keys].filter((key) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        return isSeen(this.world.get(x, y));
      })
    );
  }

  // The squares `keys` lit, as one band.
  #bandOn(keys: readonly string[]): HighlightMesh {
    return mergedBands(
      keys.map((key) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        return highlightOf(this.#land.layout, this.#land.surface(), x, y);
      })
    );
  }

  // The borders (`borders.ts`, #1975) laid again where they may have moved: on the squares whose owner changed and those
  //  beside them, across an edge or a corner, those taken that may have been seen or lost to sight since (one with no
  //  band, or one no longer seen), and those whose land changed, with those beside them (land further off moves too
  //  little to see). Not everywhere for a world replaced, as it is each time a square's newly seen: every square seen or
  //  lost to sight since is among those whose land changed, and laying them all again took most of a second late in a
  //  game. Then drawn, all as one. A game without territory goes no further than reading the cities on the squares
  //  taken.
  #bordersChanged(
    squares: readonly (readonly [number, number])[],
    reshaped: readonly (readonly [number, number])[]
  ): void {
    this.#territories ??= new Territories(this.world);

    const territories = this.#territories,
      changed = territories.update(squares.map(([x, y]) => ({ x, y })));

    if (!territories.any() && this.#borderBands.size === 0) {
      return;
    }

    const again = [
      ...territories.around(changed),
      ...squares
        .filter(
          ([x, y]) =>
            !this.#borderBands.has(`${x},${y}`) || !isSeen(this.world.get(x, y))
        )
        .map(([x, y]) => ({ x, y })),
      ...reshaped.map(([x, y]) => ({ x, y })),
    ];

    if (again.length === 0) {
      return;
    }

    const layout = this.#land.layout,
      ground = this.#land.surface(),
      topology = this.world.topology();

    let touched = false;

    // By the square as the world has it, wrapped into it, each once.
    new Map(
      again.map(({ x, y }) => {
        const tile = this.world.get(x, y);

        return [`${tile.x},${tile.y}`, tile] as const;
      })
    ).forEach((tile, key) => {
      const band = !isSeen(tile)
        ? null
        : borderOf(layout, ground, topology, territories, tile.x, tile.y);

      if (band === null) {
        touched = this.#borderBands.delete(key) || touched;

        return;
      }

      this.#borderBands.set(key, band);
      touched = true;
    });

    if (!touched) {
      return;
    }

    this.#stage.setBorders?.(
      this.#borderBands.size === 0
        ? null
        : mergedBorders([...this.#borderBands.values()])
    );
  }

  // How wide `letter` is, for one a unit tall, in the hand a name's written in (a water's slanted): measured once,
  //  on a canvas of its own. A page that can't measure (a test's) takes every letter for the same width.
  #letterWidth(letter: string, water: boolean): number {
    const key = `${water ? '~' : ''}${letter}`,
      known = this.#letterWidths.get(key);

    if (known !== undefined) {
      return known;
    }

    if (this.#letterMeasure === undefined) {
      try {
        this.#letterMeasure =
          document.createElement('canvas').getContext?.('2d') ?? null;
      } catch {
        this.#letterMeasure = null;
      }
    }

    let width = NaN;

    if (this.#letterMeasure) {
      this.#letterMeasure.font = landmarkFont(100, water);
      width = this.#letterMeasure.measureText(letter)?.width / 100;
    }

    const measured = Number.isFinite(width) && width > 0 ? width : 0.7;

    this.#letterWidths.set(key, measured);

    return measured;
  }

  // Where the cities stand, by their tiles' keys, for the names to keep clear of: read from the whole world the
  //  first time a name's laid, and from then on from the tiles released (`#namesChanged`). Never read in a game
  //  whose map has no landmarks.
  #cityKeys(): Set<string> {
    this.#nameCities ??= new Set(
      this.world
        .tiles()
        .filter((tile) => (tile.city ?? null) !== null)
        .map(({ x, y }) => `${x},${y}`)
    );

    return this.#nameCities;
  }

  // The names of the map's landmarks (`landmarkNames.ts`, #2124) laid where they've changed: a landmark's again only
  //  when other tiles of it are seen or its name changes (`nameKey`), or it's among those to lay again
  //  (`#namesStale`), one no longer shown taken away, and all of them let go when they're another player's. Then
  //  drawn, all as one (`#drawNames`); nothing's asked of the stage while none changes, nor ever in a game whose map
  //  has no landmarks.
  #layNames(): void {
    const landmarks = this.#landmarkNames(),
      whose = this.#landmarksWhose(),
      stale = this.#namesStale,
      reshaped = this.#namesReshaped,
      moved = this.#namesMoved;

    this.#namesStale = new Set();
    this.#namesReshaped = new Set();
    this.#namesMoved = new Set();
    this.#namesLaid = true;

    let touched = false;

    // Another player's: none of what was laid for the last one's tiles is theirs, nor are the cities they know of.
    if (whose !== this.#namesWhose) {
      this.#namesWhose = whose;
      this.#nameCities = null;
      touched = this.#names.size > 0;
      this.#names.clear();
    }

    if (landmarks.length === 0 && this.#names.size === 0 && !touched) {
      return;
    }

    const wanted = new Set(landmarks.map(({ id }) => id)),
      world = {
        width: this.world.width(),
        height: this.world.height(),
        wrapsX: this.world.wrapsX(),
        wrapsY: this.#period().v !== null,
      },
      // The way the camera looks once it's where it's going.
      yaw = (this.#glide?.to ?? this.#orbit).yaw;
    let ground: ReturnType<Land['surface']> | null = null,
      cities: { x: number; y: number }[] | null = null;

    [...this.#names.keys()].forEach((id) => {
      if (!wanted.has(id)) {
        this.#names.delete(id);
        touched = true;
      }
    });

    landmarks.forEach((landmark) => {
      const key = nameKey(landmark),
        had = this.#names.get(landmark.id);

      if (had !== undefined && had.key === key && !stale.has(landmark.id)) {
        return;
      }

      ground ??= this.#land.surface();
      cities ??= [...this.#cityKeys()].map((place) => {
        const [x, y] = place.split(',').map(Number) as [number, number];

        return { x, y };
      });
      this.#names.set(landmark.id, {
        key,
        laid: nameOn(
          this.#land.layout,
          ground,
          world,
          landmark,
          (letter, water) => this.#letterWidth(letter, water),
          {
            // Every city the map knows of: a name keeps clear of one beside its landmark as of one on it, as the
            //  2D map's does.
            cities,
            // Clear of the other names as they lie now, where it can be.
            others: [...this.#names].flatMap(([id, { laid }]) =>
              id === landmark.id || laid === null ? [] : keptClearOf(laid)
            ),
            yaw,
            // The land under it as it was last read, unless it's moved since or other tiles of it are seen.
            //  And as far clear as it was placed then, so it's placed by the rule it was.
            ...(had !== undefined &&
            had.key === key &&
            !reshaped.has(landmark.id) &&
            had.laid !== null
              ? {
                  relief: had.laid.relief,
                  apart: had.laid.apart,
                  moved: moved.has(landmark.id),
                }
              : {}),
          }
        ),
      });
      touched = true;
    });

    if (!touched) {
      return;
    }

    // Which landmarks each tile is part of, to tell what's to be laid again as the tiles change (`#namesChanged`).
    this.#namedTiles = new Map();
    landmarks.forEach(({ id, tiles }) =>
      tiles.forEach(({ x, y }) => {
        const key = `${x},${y}`,
          ids = this.#namedTiles.get(key);

        if (ids === undefined) {
          this.#namedTiles.set(key, [id]);
        } else {
          ids.push(id);
        }
      })
    );

    this.#drawNames(true);
  }

  // The names as they're laid given to the stage, all as one: those whose letters can be read from where the camera
  //  is (`NAMES.smallest`), as the 2D map leaves out a name too small to read. Only when they've been laid again
  //  (`laidAgain`) or which can be read has changed.
  #drawNames(laidAgain: boolean): void {
    const { distance } = this.#glide?.to ?? this.#orbit,
      height = this.#canvas.clientHeight,
      read = [...this.#names].flatMap(([id, { laid }]) =>
        laid !== null &&
        // A canvas with no size yet says nothing of how small they'd be.
        (!(height > 0) ||
          lettersTall(laid.placed.size, distance, height, FIELD_OF_VIEW) >=
            NAMES.smallest)
          ? [{ id, laid }]
          : []
      ),
      drawn = read.map(({ id }) => id).join('\n');

    // As they were, or none before and none now: nothing to say.
    if (
      (!laidAgain && drawn === this.#namesDrawn) ||
      (drawn === '' && this.#namesDrawn === '')
    ) {
      return;
    }

    this.#namesDrawn = drawn;
    this.#stage.setNames?.(
      read.length === 0 ? null : nameMesh(read.map(({ laid }) => laid))
    );
  }

  // The names read again once the camera's still (`#namesSettled`): now, if it is; otherwise a frame's asked for a
  //  little later, and again until it is, as a drag, a pinch or a flick ends with no frame of its own. Nothing in a
  //  game with no names laid.
  #settleNames(): void {
    if (this.#names.size === 0) {
      return;
    }

    if (!this.moving()) {
      if (this.#namesDue !== null) {
        clearTimeout(this.#namesDue);
        this.#namesDue = null;
      }

      this.#namesSettled();

      return;
    }

    this.#namesDue ??= setTimeout(() => {
      this.#namesDue = null;
      this.#draw();
    }, NAMES_SETTLE_AFTER);
  }

  // The camera's come to rest somewhere new: a name that reads upside down from where it looks now is laid again
  //  the other way along (`readsBackwards`), and those too small to read from this far off are left out, or put
  //  back (`#drawNames`). Asked each frame the camera's still, and nothing done unless it has turned or zoomed
  //  since; never while it moves.
  #namesSettled(): void {
    if (this.#names.size === 0) {
      return;
    }

    const { yaw, distance } = this.#orbit,
      viewed = `${yaw.toFixed(3)}|${distance.toFixed(3)}|${
        this.#canvas.clientHeight
      }`;

    if (viewed === this.#namesViewed) {
      return;
    }

    this.#namesViewed = viewed;
    this.#names.forEach(({ laid }, id) => {
      if (laid !== null && readsBackwards(laid.placed, yaw)) {
        this.#namesStale.add(id);
      }
    });

    if (this.#namesStale.size > 0) {
      this.#layNames();
    } else {
      this.#drawNames(false);
    }
  }

  // The names laid again (`#layNames`) where the tiles under them have changed: a landmark with a tile whose land has
  //  moved (`reshaped`), as its letters lie on the land, or one near whose name a city has been founded or lost
  //  (`squares`), as a name keeps clear of a city. And all of them, the first time. A game whose map has no landmarks
  //  goes no further than here.
  #namesChanged(
    squares: readonly (readonly [number, number])[],
    reshaped: readonly (readonly [number, number])[]
  ): void {
    if (this.#namedTiles.size > 0) {
      reshaped.forEach(([x, y]) => {
        const tile = this.world.get(x, y);

        this.#namedTiles.get(`${tile.x},${tile.y}`)?.forEach((id) => {
          this.#namesStale.add(id);
          this.#namesReshaped.add(id);
        });
      });
    }

    const cities = this.#nameCities;

    if (cities !== null) {
      const span = tileSpan(this.#land.layout),
        periodU = this.#period().u;

      squares.forEach(([x, y]) => {
        const tile = this.world.get(x, y),
          key = `${tile.x},${tile.y}`,
          has = (tile.city ?? null) !== null;

        if (has === cities.has(key)) {
          return;
        }

        if (has) {
          cities.add(key);
        } else {
          cities.delete(key);
        }

        // The names it's among: those of the landmarks its tile is part of, and those whose letters are near it.
        const [u, v] = this.#land.layout.centre(tile.x, tile.y);

        const beside = (id: string): void => {
          this.#namesStale.add(id);
          this.#namesMoved.add(id);
        };

        this.#namedTiles.get(key)?.forEach(beside);
        this.#names.forEach(({ laid }, id) => {
          if (laid === null) {
            return;
          }

          // As far off as a city can push it: a raised name keeps further clear of one.
          const { box, size } = laid.placed,
            reach = size + span * 1.5 + laid.apart;

          // Where it is, or a world further on, as a name across the seam is laid past the edge.
          if (
            (periodU === null ? [u] : [u, u + periodU]).some(
              (at) =>
                at >= box.x - reach &&
                at <= box.x + box.width + reach &&
                v >= box.y - reach &&
                v <= box.y + box.height + reach
            )
          ) {
            beside(id);
          }
        });
      });
    }

    if (this.#namesStale.size > 0 || !this.#namesLaid) {
      this.#layNames();
    }
  }

  // The fades under way at `now`: those fading out drawn where they stood, as solid as they are; those fading in, as
  //  solid as they are, while they're still the unit on top of their square; those over, solid or taken away. With
  //  less motion asked for, units to move at once, or units hidden, all are over at once.
  #placeFades(now: number): void {
    if (this.#fades.size() === 0) {
      return;
    }

    if (!this.#fadesShown()) {
      this.#fadesOver(this.#fades.endAll());

      return;
    }

    const { going, ended } = this.#fades.at(now),
      cut: string[] = [];

    going.forEach(({ id, opacity }) => {
      const out = this.#fadingOut.get(id),
        coming = this.#fadingIn.get(id);

      if (out !== undefined) {
        const marker = this.#unitsMarker(out.units, out.shown);

        // Units hidden (`t`): it's over, not drawn again once they're shown.
        if (marker === null) {
          this.#fades.end(id);
          cut.push(id);

          return;
        }

        this.#drawFigure(
          {
            id,
            at: [out.at.at[0], out.at.at[1]],
            lift: out.at.lift,
            facing: out.facing,
          },
          marker,
          opacity
        );

        return;
      }

      if (coming === undefined) {
        return;
      }

      // Another on top there now, or the unit gone, walking say: its fade's over.
      if ((this.#squareUnits.get(coming.key)?.shown ?? null) !== coming.unit) {
        this.#fades.end(id);
        cut.push(id);

        return;
      }

      this.#stage.fadeMarker(coming.key, opacity);
    });
    this.#fadesOver([...ended, ...cut]);
  }

  // The fades `ids` over: those fading out taken away, and those fading in solid.
  #fadesOver(ids: readonly string[]): void {
    ids.forEach((id) => {
      const coming = this.#fadingIn.get(id);

      if (this.#fadingOut.delete(id)) {
        this.#takeAway(id);
      }

      // Solid, unless another's fading in there now.
      if (coming !== undefined) {
        this.#fadingIn.delete(id);

        if (
          ![...this.#fadingIn.values()].some(({ key }) => key === coming.key)
        ) {
          this.#stage.fadeMarker(coming.key, 1);
        }
      }
    });
  }

  // What's drawn of a battle: the attacker, as the patch has it now, or what fell, as it was. Whether it's the loser,
  //  drawn fading, which a puff of smoke goes with.
  #drawFighter(fighter: Fighter): boolean {
    const fallen = this.#fallen.get(fighter.battle);

    if (fighter.fallen && fallen === undefined) {
      return false;
    }

    const marker = fighter.fallen
      ? // The unit that fought on top, as the fall's paced for it, though another there may be the best defender by its
        //  own defence alone, as a stack's drawn: the engine picks by the ground and the attacker too (#1344).
        this.#unitsMarker(
          fallen!.units,
          this.#ringed,
          undefined,
          fallen!.defender
        )
      : this.#walkerMarker([fighter.unit]);

    this.#drawFigure(
      { ...fighter, aloft: this.#overheadAloft(fighter) },
      marker,
      fighter.opacity,
      fighter.clip ?? null
    );

    // The loser, drawn fading: what fell where it stood, or the attacker at the edge, having lost; not one spent as it
    //  struck, as a missile is, which goes in the loser's.
    return (
      marker !== null &&
      (fighter.fallen || (fighter.opacity < 1 && !fighter.spent))
    );
  }

  // Battles that are over, taken away: each attacker back on its square, or, won and waiting for the battle's patch,
  //  standing where it stood till it comes; fallen, left off till it does.
  #battlesEnded(ended: Battle[]): void {
    if (ended.length === 0) {
      return;
    }

    const squares = new Set<string>();

    ended.forEach((battle) => {
      const { id } = battle;

      this.#shotsOver(id);
      this.#takeAway(`${id}-fallen`);
      this.#fallen.delete(id);

      if (this.#before.delete(id)) {
        this.#landChangedAt(battle.defenderSquare.x, battle.defenderSquare.y);
      }

      // Its attacker's part over already, as it moved on: what's drawn under its id now is the attacker's own.
      if (!this.#attackersDone.delete(id)) {
        this.#attackerDone(battle, squares);
      }
    });

    this.#released(squares);
  }

  // The attacker's part of `battle` over: drawn no more there, and back on the square it was left off, added to
  //  `squares`, unless it's walking on; or, waiting for the patch that has it where it fought from, drawn standing there
  //  till it comes (or let go of, lost). Once, as it moves on from it (`#movedOn`), or as the battle's over.
  #attackerDone(battle: Battle, squares: Set<string>): void {
    const { id, attacker, won, from, attackerSquare, facing } = battle;

    if (this.#awaiting.has(attacker) && !this.#leftOff(attacker)) {
      // Lost, or spent as it struck, as a missile is: gone, not drawn back where it stood.
      if (!won || battle.spent === true) {
        this.#gone.add(attacker);
      } else {
        const standing: Walker = {
          id,
          units: [attacker],
          at: [from.at[0], from.at[1]],
          lift: from.lift,
          aloft: 0,
          facing,
          from: attackerSquare,
          before: attackerSquare,
          to: attackerSquare,
          stride: 0,
          stance: attackerSquare,
        };

        this.#unpatched.set(id, standing);
        this.#unpatchedUnits.add(attacker);
        this.#drawWalker(standing);

        return;
      }
    }

    this.#takeAway(id);
    this.#release([attacker], squares);
  }

  // The unit ringed is there: the ring on the active unit, the squares it moves between added to `squares`, to be marked
  //  again, a walk waiting for its patch drawn again without it; and the camera where it was asked to go meanwhile.
  #caughtUp(squares: Set<string>): void {
    const active = this.#activeUnit;

    [this.#ringedTile, active?.tile].forEach((tile) => {
      if (tile) {
        squares.add(`${tile.x},${tile.y}`);
      }
    });
    this.#ringed = active?.id ?? null;
    this.#ringedTile = active?.tile ?? null;
    this.#unpatched.forEach((walker) => this.#drawWalker(walker));

    const after = this.#centreAfter;

    if (after !== null) {
      this.#centreAfter = null;
      this.#centreOn(after.x, after.y);
    }
  }

  // Whether the ring and the camera wait: the unit ringed walks on, and the game's chosen another.
  #holding(): boolean {
    const ringed = this.#ringed;

    return (
      ringed !== null &&
      ringed !== (this.#activeUnit?.id ?? null) &&
      (this.#walks.walking(ringed) || this.#battles.holds(ringed))
    );
  }

  // While they wait, the unit ringed's walk is over at once, and they go where the game has them.
  #hurry(): void {
    const ringed = this.#ringed;

    if (ringed === null || !this.#holding()) {
      return;
    }

    this.#walksEnded(
      this.#walks.endWhere((units) => units.includes(ringed), performance.now())
    );
    this.#movedOn(this.#battles.moveOn(ringed, performance.now(), true));
    this.#draw();
  }

  // Whether the game would still offer the unit ringed, as the map has it where it's walking to: active (one boarding a
  //  ship is asleep aboard, and isn't), with moves left, as the engine offers a unit. Another chosen while it would, the
  //  player's moved on.
  #ringedOffered(): boolean {
    const tile = this.#ringedTile,
      unit =
        tile === null
          ? undefined
          : this.world
              .get(tile.x, tile.y)
              .units.find(({ id }) => id === this.#ringed);

    return (
      unit !== undefined &&
      unit.active !== false &&
      (unit.moves?.value ?? 0) > 0
    );
  }

  // The camera to the square at (`x`, `y`): while the ring waits, once the unit ringed is there, so it doesn't leave it
  //  mid-walk; the active unit's own walk, or anyone else's, holds it for no one.
  #centreSoon(x: number, y: number): void {
    if (this.#holding()) {
      this.#centreAfter = { x, y };

      return;
    }

    this.#centreOn(x, y);
  }

  // Tiles have come, the squares `released` and when each was queued: the units whose last step's patch it is have it,
  //  and the walks that were waiting for it are over, wherever it's put their units.
  #patched(released: ReadonlyMap<string, number>): void {
    this.#awaiting.forEach(({ squares, after }, unit) => {
      if (squares.some((key) => (released.get(key) ?? 0) > after)) {
        this.#awaiting.delete(unit);
        this.#gone.delete(unit);
      }
    });

    if (this.#unpatched.size === 0) {
      return;
    }

    const over = [...this.#unpatched.values()].filter(
      (walker) => !this.#awaitsPatch(walker)
    );

    over.forEach((walker) => this.#unpatched.delete(walker.id));
    this.#walksEnded(over);
  }

  // The unit `id` faces from the square `from` towards `to`, the short way round the world, and is marked again.
  #face(id: string, from: Coordinate, to: Coordinate): void {
    const [fromU, fromV] = this.#land.layout.centre(from.x, from.y),
      [toU, toV] = this.#land.layout.centre(to.x, to.y),
      { u: periodU, v: periodV } = this.#land.layout.period(),
      short = (delta: number, period: number | null): number =>
        period === null ? delta : delta - period * Math.round(delta / period),
      du = short(toU - fromU, periodU),
      dv = short(toV - fromV, periodV);

    if (du === 0 && dv === 0) {
      return;
    }

    // Rounded, so a marker's drawn again only for a turn that shows. Past a few thousand, the longest unseen to move of
    //  those drawn nowhere let go: units die, and their ids aren't seen again, but one fortified for most of a game still
    //  faces the way it did.
    this.#facings.delete(id);
    this.#facings.set(id, Math.round(Math.atan2(du, dv) * 1000) / 1000);

    if (this.#facings.size > FACINGS_KEPT) {
      for (const kept of this.#facings.keys()) {
        if (kept !== id && !this.#drawnAnywhere(kept)) {
          this.#facings.delete(kept);

          break;
        }
      }
    }
    [from, to].forEach(({ x, y }) => this.#mark(x, y));
    this.#draw();
  }

  /**
   * Measures again what floats over the map (the sidebar's sections, #697), for the active unit to be kept out from
   *  under it: each cut to its container's box, as the sidebar scrolls what doesn't fit, and to the canvas's.
   */
  measureCovered(): void {
    const canvas = this.#canvas.getBoundingClientRect();

    this.#covered = this.#coveredBy
      .map((element) => {
        const box = element.getBoundingClientRect(),
          container = element.parentElement?.getBoundingClientRect() ?? box;

        return {
          left: Math.max(box.left, container.left, canvas.left) - canvas.left,
          top: Math.max(box.top, container.top, canvas.top) - canvas.top,
          right:
            Math.min(box.right, container.right, canvas.right) - canvas.left,
          bottom:
            Math.min(box.bottom, container.bottom, canvas.bottom) - canvas.top,
        };
      })
      .filter(({ left, top, right, bottom }) => right > left && bottom > top);
  }

  /**
   * Takes the next click on a square `accept` allows for `onPick` (a long-range order's target, M2b), instead of what a
   *  click does: a window says what for (`prompt`), and closing it, or Escape, gives up. A click on any other square
   *  does nothing. The map's cursor is a crosshair meanwhile, as on the 2D map. Choosing again gives up the last.
   */
  pickTile(
    accept: (tile: Tile) => boolean,
    onPick: (tile: Tile) => void,
    prompt: string
  ): void {
    this.endPicking();

    const picking: Picking = { accept, onPick, window: null };

    this.#picking = picking;
    this.#canvas.classList.add('picking-tile');
    picking.window = this.#squares.prompt(prompt, () => {
      if (this.#picking === picking) {
        this.#picking = null;
        this.#canvas.classList.remove('picking-tile');
      }
    });
  }

  /** Whether a square is being chosen for a long-range order. */
  picking(): boolean {
    return this.#picking !== null;
  }

  queueTile(tile: Tile): void {
    this.#queuedAt.set(this.#tileQueue.queue(tile), ++this.#queued);
  }

  /**
   * The units marked again, as a game's plugins' art has loaded or changed: they're drawn from looks, not from the 2D
   *  sprites (#1822), but what a plugin draws on their flags (`unitMarks`) may be from its art. Those that look the same
   *  are left as they are.
   */
  redrawSprites(): void {
    [...this.#unitsMarked].forEach((key) => {
      const [x, y] = key.split(',').map(Number) as [number, number];

      this.#mark(x, y);
    });
    this.#draw();
  }

  /**
   * The 3D map isn't drawn with the 2D art, but the unit panel and windows are, so another set chosen mid-game (#1118)
   *  is `redrawn`, for the game to draw them again with it.
   */
  redrawArt(): 'redrawn' | 'unchanged' {
    const id = this.#art.id();

    if (id === this.#artId) {
      return 'unchanged';
    }

    this.#artId = id;
    // The yields' icons are the map's pack's own, where it has them.
    this.#yieldsStale = true;

    return 'redrawn';
  }

  /** The world has the queued tiles now: they're taken on the next frame, if a flush doesn't take them first. */
  releaseTiles(): void {
    const fading = this.#settled && this.#fadesShown();

    if (
      fading &&
      this.#tileQueue.incoming() > 0 &&
      this.#markedAtRelease === null
    ) {
      // Marked on a square, or drawn walking or fighting.
      this.#markedAtRelease = new Set([
        ...this.#unitSquare.keys(),
        ...this.#walkingUnits.keys(),
      ]);
    }

    this.#tileQueue.release().forEach((key) => {
      const queuedAt = this.#queuedAt.get(key) ?? 0;

      if (fading && !this.#releasedFrom.has(key)) {
        this.#releasedFrom.set(
          key,
          this.#squareUnits.get(key) ?? {
            units: [],
            shown: null,
            ringed: false,
            inCity: false,
          }
        );
      }

      this.#releasedAt.set(key, queuedAt);
      // A battle's patch for the square attacked: the page's world has it now.
      this.#before.forEach((before) => {
        if (before.square === key && queuedAt > before.after) {
          before.patched = true;
        }
      });
    });
    this.#queuedAt.clear();

    if (this.#tileQueue.pending() > 0) {
      this.#draw();
    }
  }

  /** Marks `unit` as the one awaiting orders, and the one before as not. */
  setActiveUnit(unit: Unit | null, pendingTile?: Coordinate | null): void {
    const before = this.#activeUnit?.tile;

    this.#activeUnit = unit;
    this.#pendingTile = pendingTile ?? null;

    // Another chosen while the game would still offer the unit ringed (`w`, a click): the player's moved on from it, and
    //  its walk's over at once. Its moves spent, or asleep aboard a ship, the game's chosen the next: the ring waits for
    //  it to get there.
    if (this.#holding() && this.#ringedOffered()) {
      this.#hurry();
    }

    if (this.#holding()) {
      this.#draw();

      return;
    }

    // Not waiting, or no longer: where the camera was to go once the ring moved on is for no one now.
    this.#centreAfter = null;

    const ringedTile = this.#ringedTile;

    this.#ringed = unit?.id ?? null;
    this.#ringedTile = unit?.tile ?? null;

    [before, ringedTile, unit?.tile].forEach((tile) => {
      if (tile) {
        this.#mark(tile.x, tile.y);
      }
    });
    this.#draw();
  }

  /** A unit stays where it stands until its step is made, when it walks there: nothing to show of one that may not be. */
  attemptMove(unit: Unit, to: Coordinate): void {
    void unit;
    void to;
  }

  attemptAnswered(made: boolean): void {
    void made;
  }

  /** While the other players move, no tooltip opens, and any open one goes, as on the 2D map. */
  setWaiting(waiting: boolean): void {
    this.#waiting = waiting;

    if (waiting) {
      this.#endHover();
    }
  }

  /**
   * Brings the units and towns back if they were hidden (`t`), as the 2D map does for a unit to give orders to. The
   *  squares it changed are drawn with the units (slice 2.1).
   */
  showActiveUnit(changed: Tile[]): void {
    void changed;

    if (!this.#unitsShown) {
      this.#unitsShown = true;
      this.#land.showTowns(true, ...this.#focus());
      this.#markAll();
      this.#draw();
    }
  }

  /** Whether the units, the yields, and waiting for the next turn are shown, as asked. */
  shown(): { units: boolean; yields: boolean; waiting: boolean } {
    return {
      units: this.#unitsShown,
      yields: this.#yieldsShown,
      waiting: this.#waiting,
    };
  }

  tilesPending(): number {
    return this.#tileQueue.pending();
  }

  /**
   * Hides the units, the unit awaiting orders and its ring with them (#1375), and the cities, their walls, names and
   *  towns, or shows them again (`t`), so the land shows as it is; the unit awaiting orders blinks or is ringed as
   *  before once they're back. The towns are laid with the land, so it's laid again without them, or with them.
   */
  toggleUnits(): void {
    this.#unitsShown = !this.#unitsShown;
    this.#land.showTowns(this.#unitsShown, ...this.#focus());
    this.#markAll();
    // The banners hidden or shown: an open tooltip over one goes, or one over the land may be over one now.
    this.#hoverChanged = true;
    this.#draw();
  }

  /**
   * Shows or hides the grid's lines (`g`): the player's choice in Options changed to the other, so the lines follow
   *  as they do when it's changed there, and the choice is kept.
   */
  toggleGrid(): void {
    if (!this.#disposed) {
      this.#toggleGrid();
    }
  }

  /** Shows or hides what each square yields (`y`), over the squares in the world. */
  toggleYields(): void {
    this.#yieldsShown = !this.#yieldsShown;
    this.#yieldsStale = true;
    // The banners may give way to them, or come back.
    this.#hoverChanged = true;
    this.#draw();
  }

  /** Brings the camera `steps` nearer, or further away for fewer than none, about the point it looks at. */
  zoomBy(steps: number): void {
    this.#zoomTo(zoomed(this.#orbit, steps));
  }

  // The camera put at `orbit`, nearer or further: a glide under way carries on from there at that distance rather than
  //  easing back to the old one, both its ends moved over the ground by as much as the camera is, so what's under the
  //  pointer stays under it.
  #zoomTo(orbit: Orbit): void {
    const glide = this.#glide;

    if (glide === null) {
      this.setOrbit(orbit);

      return;
    }

    const [u, v] = this.#orbit.focus,
      period = this.#period(),
      // From where the glide has it down the world, or across it, not where a pole or a side of the world holds the
      //  camera, so the next frame draws it where it's put now.
      glided = (axis: 0 | 1, held: number, stops: boolean): number =>
        stops
          ? glide.from.focus[axis] +
            (glide.to.focus[axis] - glide.from.focus[axis]) * glide.drawn
          : held,
      byU = orbit.focus[0] - glided(0, u, period.u === null),
      byV = orbit.focus[1] - glided(1, v, period.v === null),
      // Looking down as far as the camera does at that distance; but not kept within the world's edges, as the camera
      //  is each frame: one end held there and not the other would shift what's between them.
      zoomedEnd = (end: Orbit): Orbit => ({
        ...this.#settle({ ...end, distance: orbit.distance }),
        focus: [end.focus[0] + byU, end.focus[1] + byV],
      });

    this.#endHover();
    glide.from = zoomedEnd(glide.from);
    glide.to = zoomedEnd(glide.to);
    this.#orbit = this.#settle(orbit);
    this.#put = this.#orbit.focus;
    this.#draw();
  }

  // Whether the square at (`x`, `y`) is on the screen: its middle, at its copy nearest the camera, `margin` squares and
  //  half a square in from the screen's edges, as big as a square is there, and not under what floats over the map.
  //  Mid-glide, where the camera's going: the game asks so as to know whether to move it there again.
  #visible(x: number, y: number, margin: number): boolean {
    const width = this.#canvas.clientWidth,
      height = this.#canvas.clientHeight;

    // Not laid out yet: nothing can be seen.
    if (width <= 0 || height <= 0) {
      return false;
    }

    // As the camera will look: where it's gliding to, held at the poles as it will be, or where it's to go once the
    //  ring's moved on.
    const after = this.#centreAfter,
      going = this.#glide === null ? this.#orbit : this.#settle(this.#glide.to),
      orbit: Orbit =
        after === null
          ? going
          : this.#settle({
              ...going,
              focus: this.#land.layout.centre(after.x, after.y),
            }),
      [u, v] = this.#land.layout.centre(x, y),
      { u: periodU, v: periodV } = this.#period(),
      [focusU, focusV] = orbit.focus,
      nearest = (value: number, focus: number, period: number | null) =>
        period === null
          ? value
          : value + period * Math.round((focus - value) / period),
      at: [number, number, number] = [
        nearest(u, focusU, periodU),
        Math.max(0, this.#land.heightAt(u, v)),
        nearest(v, focusV, periodV),
      ],
      aspect = width / height,
      look = this.#lookHeight ?? 0,
      middle = toScreen(orbit, look, at, aspect),
      // A square's width there, along the screen.
      beside = toScreen(
        orbit,
        look,
        [at[0] + Math.cos(orbit.yaw), at[1], at[2] + Math.sin(orbit.yaw)],
        aspect
      );

    if (middle === null || beside === null) {
      return false;
    }

    const px = ((middle[0] + 1) / 2) * width,
      py = ((1 - middle[1]) / 2) * height,
      square = Math.abs(beside[0] - middle[0]) * (width / 2),
      inset = (margin + 0.5) * square;

    return (
      px >= inset &&
      px <= width - inset &&
      py >= inset &&
      py <= height - inset &&
      !this.#covered.some(
        ({ left, top, right, bottom }) =>
          px >= left - square / 2 &&
          px <= right + square / 2 &&
          py >= top - square / 2 &&
          py <= bottom + square / 2
      )
    );
  }

  // The square under (`x`, `y`) in the canvas's px: what's shown there, on the world. A unit's figures first, as they
  //  stand over the ground of the square behind, twice life size, or flying; then the land or the water over it.
  //  Nothing above the horizon, or past a pole the world doesn't wrap over.
  #tileAt(x: number, y: number): Tile | null {
    const width = this.#canvas.clientWidth,
      height = this.#canvas.clientHeight;

    if (width <= 0 || height <= 0) {
      return null;
    }

    // The land as it's drawn, its points read once each, as units stand on it and a unit's hidden by it.
    const heights = new Map<number, number>(),
      drawn = (u: number, v: number): number =>
        this.#land.surfaceAt(u, v, heights),
      ndc: [number, number] = [(x / width) * 2 - 1, 1 - (y / height) * 2],
      ground = pickGround(
        this.#orbit,
        this.#lookHeight ?? 0,
        ndc,
        width / height,
        drawn
      ),
      // A unit's drawn there only where it's nearer than the land: one behind a mountain is hidden by it.
      [eyeU, eyeHeight, eyeV] = eye(this.#orbit, this.#lookHeight ?? 0),
      within =
        ground === null
          ? Infinity
          : Math.hypot(
              ground[0] - eyeU,
              Math.max(0, drawn(...ground)) - eyeHeight,
              ground[1] - eyeV
            ) + LAND_SLACK,
      unit = this.#stage.unitAt?.(ndc, within) ?? null;

    if (unit !== null) {
      const [unitX, unitY] = unit.split(',').map(Number) as [number, number];

      return this.world.get(unitX, unitY);
    }

    if (ground === null) {
      return null;
    }

    const [tileX, tileY] = this.#land.layout.tileAt(...ground),
      worldWidth = this.world.width(),
      worldHeight = this.world.height(),
      period = this.#period();

    // Past an edge of the world, where it has one: no tile.
    if (
      (period.v === null && (tileY < 0 || tileY >= worldHeight)) ||
      (period.u === null && (tileX < 0 || tileX >= worldWidth))
    ) {
      return null;
    }

    return this.world.get(
      ((tileX % worldWidth) + worldWidth) % worldWidth,
      ((tileY % worldHeight) + worldHeight) % worldHeight
    );
  }

  // The city whose banner is under (`x`, `y`) in the canvas's px, as the banners were last drawn, and where its banner
  //  is: of banners that overlap, the one on top. Not one whose city has gone since, which lets it through to any
  //  beneath.
  #bannerAt(
    x: number,
    y: number
  ): { tile: Tile; box: { left: number; top: number; bottom: number } } | null {
    for (let index = this.#bannersShown.length - 1; index >= 0; index--) {
      const { key, left, top, right, bottom } = this.#bannersShown[index]!;

      if (x >= left && x < right && y >= top && y < bottom) {
        const [tileX, tileY] = key.split(',').map(Number) as [number, number],
          tile = this.world.get(tileX, tileY);

        if (tile?.city) {
          return { tile, box: { left, top, bottom } };
        }
      }
    }

    return null;
  }

  // A click on the map: for the square being chosen, if one is, or else what a click does, as on the 2D map, with the
  //  city whose banner it's on, if it's on one.
  #clicked(x: number, y: number): void {
    const tile = this.#tileAt(x, y);

    if (tile !== null) {
      this.portal.emit('tile-clicked', tile.x, tile.y);
    }

    const picking = this.#picking;

    if (picking !== null) {
      if (tile !== null && picking.accept(tile)) {
        this.endPicking();
        picking.onPick(tile);
      }

      return;
    }

    // A city's banner hangs past its square, over the land below it, as on the 2D map (#747).
    const bannerCity = this.#bannerAt(x, y)?.tile.city ?? null;

    if (tile !== null || bannerCity !== null) {
      this.#squares.click(this.portal, tile, bannerCity);
    }
  }

  // A press held, or a right-click: the active unit's menu for the square, if there is an active unit. Choosing a
  //  square ends, as the menu is another way to give the unit orders.
  #menu(
    x: number,
    y: number,
    clientX: number,
    clientY: number,
    pressed: boolean
  ): boolean {
    const unit = this.#activeUnit,
      tile = this.#tileAt(x, y);

    if (unit === null || tile === null) {
      return false;
    }

    this.endPicking();
    this.#squares.menu(
      this.portal,
      clientX,
      clientY,
      unit,
      tile,
      this.#transport,
      pressed
    );

    return true;
  }

  // What has a tooltip under (`x`, `y`) in the canvas's px: a city's banner, about its city's square, or else the
  //  square. Over a banner, it opens over the banner, so moving off it onto the land is a new hover.
  #subjectAt(
    x: number,
    y: number
  ): {
    key: string;
    tile: Tile;
    box: { left: number; top: number; bottom: number } | null;
  } | null {
    const banner = this.#bannerAt(x, y);

    if (banner !== null) {
      return {
        key: `banner ${banner.tile.x},${banner.tile.y}`,
        ...banner,
      };
    }

    const tile = this.#tileAt(x, y);

    return tile === null
      ? null
      : { key: `${tile.x},${tile.y}`, tile, box: null };
  }

  // The mouse rests at a point on the canvas, or has left it (`null`): the tooltip for the city's banner or the square
  //  under it opens after a moment, if the interface has one for it. Not while the other players move, or over a menu.
  #hovered(
    at: { x: number; y: number; clientX: number; clientY: number } | null
  ): void {
    this.#pointer = at === null ? null : { x: at.x, y: at.y };
    this.#highlitHeld = null;

    // The square under it lit, at once: a frame drawn only where that's another square.
    if (this.#showHighlight()) {
      this.#draw();
    }

    const subject =
        at === null || this.#waiting || this.#squares.menuOpen()
          ? null
          : this.#subjectAt(at.x, at.y),
      current = this.#hover;

    if (subject === null || at === null) {
      this.#endHover();

      return;
    }

    const {
      key,
      tile: { x, y },
    } = subject;

    // Still the same square or banner: wait on, or leave it open.
    if (current !== null && current.key === key) {
      Object.assign(current, {
        canvasX: at.x,
        canvasY: at.y,
        clientX: at.clientX,
        clientY: at.clientY,
      });

      return;
    }

    this.#endHover();

    const hover: Hover = {
      key,
      x,
      y,
      canvasX: at.x,
      canvasY: at.y,
      clientX: at.clientX,
      clientY: at.clientY,
      timer: null,
      open: false,
    };

    hover.timer = window.setTimeout(() => {
      hover.timer = null;
      this.#showHover(hover);
    }, HOVER_DELAY);
    this.#hover = hover;

    // A key, while it waits or once it's open: it may move the map, or open a window over it.
    document.addEventListener('keydown', this.#endHover, true);
  }

  // The tooltip for the banner or the square the mouse rests on, as it is now, over the banner, or the mouse: or none,
  //  if a window has opened over the map since, or what's under the mouse is something else now, or it has nothing to
  //  say any more.
  #showHover(hover: Hover): void {
    const over =
        typeof document.elementFromPoint !== 'function' ||
        document.elementFromPoint(hover.clientX, hover.clientY) ===
          this.#canvas,
      under = over ? this.#subjectAt(hover.canvasX, hover.canvasY) : null;

    if (under === null || under.key !== hover.key) {
      this.#endHover();

      return;
    }

    // The squares its city works lit, where it's a city's square or banner, whether or not there's a tooltip for it.
    this.#lightWorked(under.tile);

    const canvas =
        under.box === null ? null : this.#canvas.getBoundingClientRect(),
      opened = this.#squares.tooltip(
        this.#canvas,
        under.tile,
        this.#playerId(),
        canvas === null || under.box === null
          ? {
              left: hover.clientX - 10,
              top: hover.clientY - 10,
              bottom: hover.clientY + 10,
            }
          : {
              left: canvas.left + under.box.left,
              top: canvas.top + under.box.top,
              bottom: canvas.top + under.box.bottom,
            },
        this.world
      );

    // Open before, with nothing to say now: it goes.
    if (!opened && hover.open) {
      this.#squares.endTooltip(this.#canvas);
    }

    hover.open = opened;
  }

  // The point on the ground the camera looks at.
  #focus(): [number, number] {
    return [...this.#orbit.focus];
  }

  // The square the camera looks at, on the world: past a pole the camera stops at, the row at that pole, not the far
  //  one's, and past a side of a world that doesn't go round, the column at that side.
  #centreSquare(): Coordinate {
    const [x, y] = this.#land.layout.tileAt(...this.#orbit.focus),
      period = this.#period(),
      on = (at: number, size: number, stops: boolean): number =>
        stops
          ? Math.min(size - 1, Math.max(0, at))
          : ((at % size) + size) % size;

    return {
      x: on(x, this.world.width(), period.u === null),
      y: on(y, this.world.height(), period.v === null),
    };
  }

  // Glides the camera to look at the middle of the square at (`x`, `y`), unless it's there already.
  #centreOn(x: number, y: number): void {
    const first = !this.#centred,
      going = this.#glide?.to ?? this.#orbit,
      // As near the tile's middle as the camera comes: a tile by an edge of the world that doesn't go round is kept
      //  off the middle of the screen (`BEYOND_EDGE`), and the glide ends where the camera will stop.
      [u, v] = this.#settle({
        ...going,
        focus: this.#land.layout.centre(x, y),
      }).focus;

    this.#centred = true;

    const target: Orbit = { ...going, focus: [u, v] },
      // Where it stops, sent there, and where it stops as it is: the land it's held clear of (`clearOf`) can differ
      //  between a tile's own middle and as near it as the camera comes, and so where that has it.
      [endU, endV] = this.#settle(target).focus,
      [toU, toV] = this.#settle(going).focus;

    if (Math.hypot(endU - toU, endV - toV) < SAME_PLACE) {
      // It's what the camera's put to look at all the same, to be gone nearer to as it's turned or brought nearer.
      if (this.#glide === null) {
        this.#put = this.#land.layout.centre(x, y);
      }

      return;
    }

    // The first time, as a game starts or loads: there at once.
    if (first) {
      this.setOrbit(target);

      return;
    }

    this.#go(target);
  }

  // The camera to `target`: gliding, or, anywhere further than the camera sees round its focus, there at once, rather
  //  than gliding over the world.
  #go(target: Orbit): void {
    const { u: periodU, v: periodV } = this.#period(),
      short = (delta: number, period: number | null): number =>
        period === null ? delta : delta - period * Math.round(delta / period),
      [fromU, fromV] = this.#orbit.focus,
      [u, v] = target.focus,
      away = Math.hypot(short(u - fromU, periodU), short(v - fromV, periodV));

    if (away > this.#orbit.distance * 1.5) {
      this.setOrbit(target);

      return;
    }

    this.#moveTo(target);
  }

  // A city's screen's own view of its city (`CityView`, #2273), as it opens.
  #openCityView(): CityView {
    const view: CityView = new CityView(`city-${this.#nextAside++}`, {
      open: () => !this.#disposed,
      changed: () => {
        this.#asidesLaid.delete(view.id);
        this.#draw();
      },
      moved: () => this.#draw(),
      closed: () => {
        this.#cityViews = this.#cityViews.filter((other) => other !== view);
        this.#asidesLaid.delete(view.id);
        this.#stage.setAside?.(view.id, null);
        this.#draw();
      },
      orbit: () => this.#orbit,
      heightAt: (u, v) => Math.max(0, this.#land.heightAt(u, v)),
      corners: (x, y, cityX, cityY) => this.#cornersNear(x, y, cityX, cityY),
    });

    this.#cityViews.push(view);

    return view;
  }

  // What each city view shown (`views`) has of its own laid on the stage where it's out of date: the squares its city
  //  works lit, what each yields it, as the city screen says, and the marks a game's plugins put on tiles.
  #layAsides(views: readonly CityView[]): void {
    const stale = views.filter(({ id }) => !this.#asidesLaid.has(id));

    if (stale.length === 0 || this.#stage.setAside === undefined) {
      return;
    }

    const marks = this.#laidMarks();

    stale.forEach((view) => {
      const [x, y] = view.square(),
        city = this.world.get(x, y).city ?? null,
        worked =
          city === null
            ? []
            : workedSquares(city, (u, v) => this.world.get(u, v)),
        yields = [...this.#yieldsOn(this.#seenOf(worked), city), ...marks];

      this.#asidesLaid.add(view.id);
      this.#stage.setAside!(view.id, {
        worked: worked.length === 0 ? null : this.#bandOn(worked),
        yields: yields.length === 0 ? null : yieldMesh(yields),
      });
    });
  }

  // The city views drawn, before the map is, which is drawn over them (`Stage#drawAside`): each that's changed, and
  //  what moves in the last opened, as often as what idles is drawn and no more, however often the map is as it moves.
  //  One under another keeps what was last drawn of it. Whether the last is still to be, in a frame to come, for what
  //  may have changed in this one.
  #drawAsides(views: readonly CityView[], now: number): void {
    // Whether this frame drew anything but what's owed to the views, so those passed over owe it a drawing.
    const changed = !this.#forViews;
    let owed = Infinity;

    this.#forViews = false;
    views.forEach((view, index) => {
      const every = index === views.length - 1 ? IDLE_FRAME : UNDER_FRAME,
        // A frame that's begun a little before the time it was asked for still draws what's owed then.
        paid = !changed && (view.owedAt(every) ?? Infinity) <= now + IDLE_FRAME;

      if (paid || view.due(now, every)) {
        view.drawn(now, (...drawing) =>
          this.#stage.drawAside?.(view.id, ...drawing)
        );

        return;
      }

      if (changed) {
        view.owe();
      }

      owed = Math.min(owed, view.owedAt(every) ?? Infinity);
    });

    // A frame when the first's due, asked for alone, so it's not owed again: what's drawn then changes nothing else.
    if (owed < Infinity && this.#viewsDue === null) {
      this.#viewsDue = setTimeout(() => {
        this.#viewsDue = null;
        this.#forViews = this.#frame === null;
        this.#ask();
      }, Math.max(0, owed - now));
    }
  }

  // The corners of the square at (`x`, `y`) in the scene, on the land as high as it is there: the copy of it nearest
  //  the city at (`cityX`, `cityY`), across a wrap where it's one of the city's from the far side of the world.
  #cornersNear(
    x: number,
    y: number,
    cityX: number,
    cityY: number
  ): [number, number, number][] {
    const { layout } = this.#land,
      { u: periodU, v: periodV } = this.#period(),
      nearest = (value: number, to: number, period: number | null): number =>
        period === null ? 0 : period * Math.round((to - value) / period),
      [cityU, cityV] = layout.centre(cityX, cityY),
      [u, v] = layout.centre(x, y),
      [byU, byV] = [nearest(u, cityU, periodU), nearest(v, cityV, periodV)];

    return layout
      .outline(x, y)
      .map(([cornerU, cornerV]): [number, number, number] => [
        cornerU + byU,
        Math.max(0, this.#land.heightAt(cornerU, cornerV)),
        cornerV + byV,
      ]);
  }

  // The camera kept on the world, round its period, or within its rows where it doesn't wrap over the poles or the
  //  player stops it at them, and far enough from them that no more than `BEYOND_EDGE` of the screen is past one
  //  (`settled`); its pitch and distance within their ranges; looking down at least as far as its
  //  distance needs on this world (`lowestPitch`), so drawn back, it doesn't see the world repeat to the horizon; and
  //  over the land under it (`clearOf`), so close in and tilted low it's not inside a mountain behind its focus.
  //  `over` is the height it looks at, where that's not the height it looks at now (`#settleThere`).
  #settle(orbit: Orbit, over?: number): Orbit {
    // A backdrop's camera is put where it's asked, never moved by hand.
    if (this.#backdrop !== undefined) {
      return orbit;
    }

    const kept = clampOrbit(orbit),
      period = this.#period(),
      { width, height } = this.#canvasSize,
      lowest = {
        ...kept,
        pitch: Math.max(kept.pitch, lowestPitch(kept.distance, period)),
      },
      [fu, fv] = lowest.focus,
      look =
        over ?? this.#lookHeight ?? Math.max(0, this.#land.heightAt(fu, fv));

    return settled(
      {
        ...lowest,
        pitch: clearOf(lowest, look, (u, v) =>
          Math.max(0, this.#land.heightAt(u, v))
        ),
      },
      period,
      this.#land.layout.extent(),
      // As wide as the canvas is for its height, or as wide as it's tall before it's laid out.
      width > 0 && height > 0 ? width / height : 1,
      look
    );
  }

  // The camera settled for somewhere it's to go, not where it is: by the height of the land it'll look at there, which
  //  is the land where it stops, so worked out for where it's asked to go and then for where that leaves it.
  #settleThere(orbit: Orbit): Orbit {
    const heightAt = ([u, v]: readonly [number, number]): number =>
        Math.max(0, this.#land.heightAt(u, v)),
      first = this.#settle(orbit, heightAt(orbit.focus));

    return this.#settle(orbit, heightAt(first.focus));
  }

  // How far along the world repeats as the camera goes round it: across, and down unless it doesn't wrap over the poles
  //  or the player stops the camera at them (`lockVerticalEdges`).
  #period(): { u: number | null; v: number | null } {
    const period = this.#land.layout.period(),
      // Before the portal's made, as the view starts, as it started.
      locked = this.portal?.lockVerticalEdges() ?? this.#lockAtStart;

    return locked ? { u: period.u, v: null } : period;
  }

  // The camera glides to `target`, turning by `turn` on the way (by default, what's left of a turn under way, then the
  //  short way to `target`'s yaw), or is put there at once where there are no frames to glide over, or the player has
  //  asked for less motion.
  #moveTo(
    target: Orbit,
    turn = this.#turnLeft() +
      shortTurn(target.yaw - (this.#glide?.to ?? this.#orbit).yaw),
    // Whether `target` is settled for the land there already (`#settleThere`), to be gone to as it is.
    there = false
  ): void {
    // The square under the mouse is about to move away.
    this.#endHover();

    if (typeof requestAnimationFrame !== 'function' || prefersReducedMotion()) {
      this.#glide = null;

      if (there) {
        // Looking at the land there at once, so it isn't kept from the edge by the height it looked at before.
        this.#lookHeight = Math.max(0, this.#land.heightAt(...target.focus));
      }

      this.#orbit = this.#settle(target);

      if (target.focus !== this.#put) {
        this.#put = this.#orbit.focus;
      }
    } else {
      this.#glide = {
        from: this.#orbit,
        to: target,
        started: null,
        turn,
        drawn: 0,
      };
    }

    this.#draw();
  }

  // A place on the ground kept on the world, but as near an edge as it is: a glide's end can be past one, moved there by
  //  the wheel (`#zoomTo`), and past a pole is by the other once the world goes round there.
  #onWorld([u, v]: readonly [number, number]): readonly [number, number] {
    const period = this.#period(),
      extent = this.#land.layout.extent(),
      on = (at: number, span: number | null, reach: number): number =>
        span === null
          ? Math.min(reach, Math.max(0, at))
          : ((at % span) + span) % span;

    return [on(u, period.u, extent.u), on(v, period.v, extent.v)];
  }

  // The camera this frame: part of the way along a glide, if there is one. Whether it's still moving.
  #moveCamera(now: number): boolean {
    const glide = this.#glide;

    if (glide === null) {
      return false;
    }

    glide.started ??= now;

    const t = Math.min(1, (now - glide.started) / GLIDE);

    glide.drawn = t * t * (3 - 2 * t);
    this.#orbit = this.#settle(
      between(glide.from, glide.to, t, this.#period(), glide.turn)
    );

    // A turn goes back to what it was put to look at; anything else is put where it has got to, and at its end where it
    //  was sent, though a turn on the way may have it held off that.
    if (glide.to.focus !== this.#put) {
      this.#put = t >= 1 ? this.#onWorld(glide.to.focus) : this.#orbit.focus;
    }

    if (t >= 1) {
      this.#glide = null;
    }

    return t < 1;
  }

  // The height the camera looks at: following the land's under the focus, no lower than the sea's surface, part of
  //  the way each frame where there are frames. Whether it's still moving.
  #followHeight(eased: boolean): boolean {
    const [u, v] = this.#orbit.focus,
      target = Math.max(0, this.#land.heightAt(u, v));

    if (!eased || this.#lookHeight === null || prefersReducedMotion()) {
      this.#lookHeight = target;

      return false;
    }

    this.#lookHeight += (target - this.#lookHeight) * HEIGHT_EASE;

    if (Math.abs(target - this.#lookHeight) < 0.002) {
      this.#lookHeight = target;

      return false;
    }

    return true;
  }

  // The tiles released: the land round any whose land changed queued to be built again, and each marked again. The
  //  world's terrain is read again even with none released when its tiles have been replaced, as a whole new world
  //  may have none, and every square marked before is marked again: not otherwise, as reading it all takes
  //  milliseconds.
  #takeTiles(): void {
    const squares = this.#tileQueue
        .take()
        .map(({ x, y }): [number, number] => [x, y]),
      tiles = this.world.tiles(),
      replaced =
        tiles !== this.#worldTiles || tiles.length !== this.#worldTileCount;

    this.#worldTiles = tiles;
    this.#worldTileCount = tiles.length;

    // The squares whose land changed, and those beside them, where their land meets: a range's ridge may rise or fall
    //  as far as that, under what stands there.
    const reshaped = this.#besides(
        this.#land.changed(squares, ...this.#focus(), replaced)
      ),
      released = new Set(squares.map(([x, y]) => `${x},${y}`)),
      // When each was queued, to tell a step's patch from those before it.
      queuedAt = new Map(
        [...released].map((key) => [key, this.#releasedAt.get(key) ?? 0])
      );

    this.#releasedAt.clear();

    // The square lit laid again where the land under it may have changed; and with none lit under the mouse, picked
    //  again, as the square under it may have been seen since.
    if (
      replaced ||
      (this.#pointer !== null &&
        this.#highlit === null &&
        squares.length > 0) ||
      reshaped.some(([x, y]) => `${x},${y}` === this.#highlit)
    ) {
      this.#highlightStale = true;
    }

    // What each released square was marked with, and every unit marked anywhere, as they were released, to tell which
    //  have come and gone.
    const before = this.#releasedFrom,
      markedBefore = this.#markedAtRelease;

    this.#releasedFrom = new Map();
    this.#markedAtRelease = null;
    // Drawn fading out, too, the unit shown on top (first): one come back, its fade cut as it's marked again, was drawn,
    //  so doesn't fade in. Those beneath it weren't.
    this.#fadingOut.forEach(({ units: [drawn] }) => {
      if (drawn !== undefined) {
        markedBefore?.add(drawn.id);
      }
    });

    squares.forEach(([x, y]) => this.#mark(x, y));
    // What stands on them, marked again on the land as it is now: only where something's marked, and not released. A
    //  world replaced has every square marked again, below.
    reshaped.forEach(([x, y]) => {
      const key = `${x},${y}`;

      if (!replaced && !released.has(key) && this.#marked.has(key)) {
        this.#mark(x, y);
      }
    });
    this.#yieldsChanged(squares, reshaped);
    this.#bordersChanged(squares, reshaped);
    this.#namesChanged(squares, reshaped);

    // Where the cities stand, worked out again where the land under them may have changed: a world sent again with a
    //  square newly seen says which, as for the yields.
    this.#bannersReshaped(reshaped);

    // The square an open tooltip is about has changed: it says what's there now, once the banners are drawn as they are
    //  now, so one over a banner moves with it, or goes if it's no longer under the mouse.
    const hover = this.#hover;

    if (
      hover !== null &&
      hover.open &&
      squares.some(([x, y]) => x === hover.x && y === hover.y)
    ) {
      this.#hoverChanged = true;
    }

    if (squares.length > 0 || replaced) {
      this.#minimapStale = true;
    }

    // Battles' squares lit where the land under them may have changed: their bands laid again on the land as it is now,
    //  as the pointer's is, lit on as they were from the next frame; those on a square no longer seen, no longer lit.
    const relaid = new Set(reshaped.map(([x, y]) => `${x},${y}`));

    // And those each city's screen's view lights, and shows the yields of; and the land under them, for its camera.
    if (replaced || squares.length > 0 || reshaped.length > 0) {
      this.#asidesLaid.clear();
      this.#cityViews.forEach((view) => view.stale());
    }

    // The squares lit for the city the mouse rests on worked out again where any tiles have come, as which it works,
    //  the land under them or the city itself may have changed.
    if (
      this.#workedCity !== null &&
      (replaced || squares.length > 0 || reshaped.length > 0)
    ) {
      this.#workedStale = true;
    }

    this.#lights.forEach((lit, key) => {
      if (!replaced && !relaid.has(key)) {
        return;
      }

      const [x, y] = key.split(',').map(Number) as [number, number];

      this.#stage.lightBattle?.(key, null, 0);

      if (!isSeen(this.world.get(x, y))) {
        this.#lights.delete(key);
      } else {
        lit.mesh = highlightOf(this.#land.layout, this.#land.surface(), x, y);
      }
    });

    if (replaced) {
      // Its tiles may yield something else, with none released: the identity of their yields says which.
      this.#yieldsStale = true;
      this.#marked.forEach((_, key) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        this.#mark(x, y);
      });
    }

    // A world replaced, most of it released at once, as an observer's change of view sends it: what comes and goes is a
    //  whole new view, not units arriving or leaving.
    if (
      markedBefore !== null &&
      this.#fadesShown() &&
      !(replaced && released.size * 2 >= tiles.length)
    ) {
      this.#fadeChanged(before, markedBefore);
    }

    // Walks that were waiting for their patch, over if it's come.
    if (squares.length > 0) {
      this.#patched(queuedAt);
    }
  }

  // What's on the square at (`x`, `y`), marked on the land at its middle, or nothing.
  #mark(x: number, y: number): void {
    const key = `${x},${y}`,
      tile = this.world.get(x, y),
      // Attacked, with the blow still to fall: shown as it was before the battle.
      attacked = this.#battles.awaitingBlow({ x, y }),
      shownBefore =
        attacked === null ? undefined : this.#before.get(attacked.id),
      // As it was, and any that have come since.
      units =
        shownBefore === undefined
          ? tile.units
          : [
              ...shownBefore.units,
              ...tile.units.filter(
                ({ id }) => !shownBefore.units.some((kept) => kept.id === id)
              ),
            ],
      // Units walking here, or waiting for their patch, or attacking from here, are drawn walking or fighting, not
      //  here, until they're there or back: marked again then. Those fallen are only left off.
      walking = tile.units.filter(
        ({ id }) => this.#leftOff(id) && !this.#gone.has(id)
      );

    // Each drawn walking as the patch has it now, hurt in a battle say.
    walking.forEach((unit) => {
      const held = this.#heldFor.get(unit.id) ?? new Set<string>();

      held.add(key);
      this.#heldFor.set(unit.id, held);
      this.#walkingUnits.set(unit.id, unit);
    });

    const drawn = units.filter(({ id }) => !this.#leftOff(id)),
      city = shownBefore === undefined ? tile.city : shownBefore.city,
      marked = this.#ringedAsChosen(
        markerFor(
          { city, units: drawn, isWater: isSea(tile) },
          this.#ringed,
          this.#unitsShown,
          this.#words,
          (unit) => this.#facings.get(unit.id) ?? 0,
          this.#unitSize,
          this.#modelOf
        )
      ),
      // With its banner hung below its square, a city's name isn't over it too.
      marker =
        marked?.city && this.#bannerOf(key, tile, city) !== null
          ? { ...marked, city: { ...marked.city, unnamed: true as const } }
          : marked;

    if (marker?.unit?.active === true) {
      this.#ringedKey = key;
    } else if (this.#ringedKey === key) {
      this.#ringedKey = null;
    }

    if (!city) {
      this.#banners.delete(key);
      this.#bannerSites.delete(key);
    }

    this.#drawnOn(key, drawn, {
      shown: marker?.unit?.id ?? null,
      ringed: marker?.unit?.active === true,
      inCity: (marker?.unit ?? null) !== null && marker?.inCity === true,
    });

    // On the land as it's drawn, as what's laid on it is, so a unit's stand stands over that, and over the highest of
    //  it under the stand (`#standsOn`), only where something's marked: every square's marked again at times, as when
    //  the towns are hidden (`t`), and most have nothing on them.
    const [u, v] = this.#land.layout.centre(x, y),
      at: [number, number, number] = [
        u,
        marker === null
          ? Math.max(0, this.#land.surfaceAt(u, v))
          : this.#standsOn(x, y),
        v,
      ],
      // With the units' bases, so a unit's drawn again where Options shows or hides them.
      signature =
        marker === null
          ? null
          : JSON.stringify([marker, at, marker.unit ? this.#unitBases : null]);

    const changed = signature !== (this.#marked.get(key) ?? null);

    if (changed) {
      this.#stage.setMarker(key, at, marker);
      this.#remember(key, signature);

      // Marked afresh, the unit awaiting orders is shown, and blinks from there.
      if (key === this.#ringedKey) {
        this.#blinkShown = true;
      }

      if (marker?.unit) {
        this.#unitsMarked.add(key);
      } else {
        this.#unitsMarked.delete(key);
      }
    }
  }

  // The banner for the city on the square `key` as it's shown (`city`, before a battle there, say): painted again only
  //  if what it says has changed (`key`, the page's), as the density changing paints them all again (`#bannersFor`); or
  //  nothing, where the interface draws none, or it couldn't be painted (a browser short of what the interface draws
  //  with), which leaves the city named over it, and is said once.
  #bannerOf(
    key: string,
    tile: Tile,
    city: Tile['city']
  ): CityBannerImage | null {
    if (this.#cityBanners === null || !city) {
      return null;
    }

    const density = this.#bannerDensity(),
      shown = { ...tile, city },
      kept = this.#banners.get(key);
    let signature = '!',
      banner: CityBannerImage | null = null;

    try {
      signature = String(this.#cityBanners.key(shown));

      if (kept?.signature === signature) {
        return kept.banner;
      }

      banner = this.#cityBanners.paint(shown, density);
    } catch (error) {
      if (!this.#bannerFailed) {
        this.#bannerFailed = true;
        console.error(error);
      }
    }

    this.#banners.set(key, { signature, banner });

    return banner;
  }

  // How many of the screen's pixels the banners have to each of the 2D map's: as big as the 2D map shows them, drawn at
  //  the whole scale at or above its zoom and shown at the zoom (`Portal#setZoom`), and as sharp as the screen.
  //  The screen's pixels as the banners' canvas was last sized for them, so the two agree till it's sized again.
  #bannerDensity(): number {
    return (
      (this.#bannerRatio ?? (window.devicePixelRatio || 1)) *
      (this.#art.zoom() / this.#art.scale())
    );
  }

  // Where the city on the square `key` stands on the land as it's drawn: its square's middle and its outline's corners.
  #bannerSiteOf(key: string): BannerSite {
    let site = this.#bannerSites.get(key);

    if (site === undefined) {
      const [x, y] = key.split(',').map(Number) as [number, number],
        [u, v] = this.#land.layout.centre(x, y),
        up = (pu: number, pv: number) =>
          Math.max(0, this.#land.surfaceAt(pu, pv));

      site = {
        key,
        centre: [u, up(u, v), v],
        outline: this.#land.layout
          .outline(x, y)
          .map(([ou, ov]) => [ou, up(ou, ov), ov] as const),
      };
      this.#bannerSites.set(key, site);
    }

    return site;
  }

  // What the banners are painted for: the art, its scale and the density, any of which changing paints them all again.
  #bannersFor(): string {
    return `${this.#art.id()} ${this.#art.scale()} ${this.#bannerDensity()}`;
  }

  // The banners painted again, as the theme, the fonts loaded, the art they're painted with or its size have changed:
  //  every city's square marked again, which paints them, and its name taken off or put back as one is painted or not.
  #paintBannersAgain(): void {
    this.#repaintBanners();
    this.#draw();
  }

  // As `#paintBannersAgain`, in a frame being drawn, which draws them next.
  #repaintBanners(): void {
    this.#bannersPaintedFor = this.#bannersFor();
    this.#banners.clear();
    this.#markAll();
    // Painted at another size: an open tooltip over one moves with it.
    this.#hoverChanged = true;
  }

  // The banners over the map, drawn after it each frame: each below its city's square as the camera sees it now, the
  //  lower on the screen over the higher. None with the units hidden (`t`), nor where they give way to the yields.
  #drawBanners(): void {
    const canvas = this.#bannerCanvas;

    if (canvas === null || this.#cityBanners === null) {
      return;
    }

    // Painted for other art, another size of it, or another screen (chosen mid-game, the zoom changed in Options, the
    //  window moved): all painted again first, whichever were painted since.
    if (this.#bannersFor() !== this.#bannersPaintedFor) {
      this.#repaintBanners();
    }

    const context = canvas.getContext('2d');

    // None to take the pointer till they're drawn again.
    this.#bannersShown = [];

    if (context === null) {
      return;
    }

    // Cleared of the last frame's, if it drew any.
    if (this.#bannersDrawn) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      this.#bannersDrawn = false;
    }

    if (
      !this.#unitsShown ||
      (this.#yieldsShown && this.#cityBanners.giveWayToYields)
    ) {
      return;
    }

    const width = this.#canvas.clientWidth,
      height = this.#canvas.clientHeight,
      ratio = canvas.width / Math.max(1, width),
      sites: BannerSite[] = [];

    if (width <= 0 || height <= 0) {
      return;
    }

    let widest = 0;

    this.#banners.forEach(({ banner }, key) => {
      if (banner === null) {
        return;
      }

      widest = Math.max(widest, banner.width / ratio);
      sites.push(this.#bannerSiteOf(key));
    });

    // A step down from the square, as on the 2D map.
    const gap = Math.round(this.#art.scale() * this.#bannerDensity()),
      ground = (this.#bannerGround ??= this.#land.surface(BANNER_GROUND_MOST)),
      look = this.#lookHeight ?? 0,
      { focus, yaw, pitch, distance } = this.#orbit,
      // Read again as the camera moves, or the land: changed (`#bannerGround` dropped), or built higher.
      hiddenFor = `${focus[0]} ${
        focus[1]
      } ${yaw} ${pitch} ${distance} ${look} ${this.#land.tallest()}`;

    if (hiddenFor !== this.#bannerHiddenFor) {
      this.#bannerHidden.clear();
      this.#bannerHiddenFor = hiddenFor;
    }

    bannerPlaces(sites, {
      orbit: this.#orbit,
      look,
      width,
      height,
      period: this.#period(),
      reach: widest,
      ground: {
        kept: this.#bannerHidden,
        at: (u, v) => Math.max(0, ground.at(u, v)),
        tallest: this.#land.tallest(),
        // Half the points' spacing, so a peak between two of them across the line isn't missed by much.
        step: Math.min(ground.spacingU, ground.spacingV) / 2,
      },
    }).forEach((place) => {
      const { key, x, y, clear } = place;
      const banner = this.#banners.get(key)?.banner;

      if (banner) {
        const left = Math.round(x * ratio - banner.centre),
          top = Math.round(y * ratio) + gap;

        // Faded into the haze as the land is, and further where the land hides its city: but still there to click.
        context.globalAlpha = bannerShows(place);
        context.drawImage(banner.image, left, top);
        this.#bannersDrawn = true;

        if (clear >= BANNER_TAKES_POINTER) {
          this.#bannersShown.push({
            key,
            left: left / ratio,
            top: top / ratio,
            right: (left + banner.width) / ratio,
            bottom: (top + banner.height) / ratio,
          });
        }
      }
    });
    context.globalAlpha = 1;
  }

  // The land told the square at (`x`, `y`) has changed, between releases, as a battle's begun or is over on it. The
  //  land reads the world's tiles as they are now, so where the world's changed and its release hasn't been taken yet
  //  (a coastal city gone, say, and the cut for its harbour with it, #1681), that may reshape the land here, and the
  //  release finds nothing left to say. What reads the land's heights then reads them again, as when a release
  //  reshapes it, in the frame under way or the next: where the cities' banners stand and what hides them, the
  //  yields, and the square lit (#1730).
  #landChangedAt(x: number, y: number): void {
    const reshaped = this.#besides(
      this.#land.changed([[x, y]], ...this.#focus())
    );

    if (reshaped.length === 0) {
      return;
    }

    if (reshaped.some(([rx, ry]) => `${rx},${ry}` === this.#highlit)) {
      this.#highlightStale = true;
    }

    this.#yieldsChanged([], reshaped);
    this.#bannersReshaped(reshaped);
    this.#bordersChanged([], reshaped);
    this.#namesChanged([], reshaped);
  }

  // Where the cities' banners stand, and the land they're hidden behind (`#bannerGround`), read again where the land's
  //  been reshaped.
  #bannersReshaped(reshaped: readonly (readonly [number, number])[]): void {
    if (reshaped.length === 0) {
      return;
    }

    reshaped.forEach(([x, y]) => this.#bannerSites.delete(`${x},${y}`));
    this.#bannerGround = null;
    this.#bannerHidden.clear();
  }

  // Squares that changed (`squares`), their yields laid out again; and those whose land may stand higher or lower
  //  (`reshaped`: those whose land changed, which a world replaced, by a square newly seen, say, may add to, and their
  //  neighbours). A tile replaced with yields of its own is told by them (`#showYields`).
  #yieldsChanged(
    squares: readonly (readonly [number, number])[],
    reshaped: readonly (readonly [number, number])[]
  ): void {
    if (squares.length === 0 && reshaped.length === 0) {
      return;
    }

    squares.forEach(([x, y]) => this.#yieldsLaid.delete(`${x},${y}`));
    reshaped.forEach(([x, y]) => this.#yieldsLaid.delete(`${x},${y}`));
    this.#yieldsStale = true;
  }

  // `squares`, and the squares beside each, once each.
  #besides(
    squares: readonly (readonly [number, number])[]
  ): [number, number][] {
    const topology = this.world.topology(),
      found = new Map<string, [number, number]>();

    squares.forEach(([x, y]) => {
      found.set(`${x},${y}`, [x, y]);
      topology.directions().forEach((direction) => {
        const next = topology.neighbour(x, y, direction);

        if (next !== null) {
          found.set(`${next[0]},${next[1]}`, next);
        }
      });
    });

    return [...found.values()];
  }

  // The square under the mouse lit (`highlight.ts`), over the land, unless it's never been seen or a menu's open over
  //  the map; or none, where the mouse isn't over it. Laid again only where it's another square, or the land under it
  //  has changed. In a frame (`framed`), picked again only where the camera's moved since. Says whether it's laid.
  #showHighlight(framed = false): boolean {
    const view = `${this.#orbit.focus.join(',')},${this.#orbit.distance},${
      this.#orbit.yaw
    },${this.#orbit.pitch},${this.#lookHeight ?? 0}`;

    if (framed && view === this.#highlightView && !this.#highlightStale) {
      return false;
    }

    // Kept only once the camera's placed for it: a unit's picked through the camera as it was last placed.
    if (framed) {
      this.#highlightView = view;
    }

    const pointer = this.#pointer,
      tile =
        pointer === null || this.#squares.menuOpen()
          ? null
          : this.#tileAt(pointer.x, pointer.y),
      lit = tile === null || !isSeen(tile) ? null : `${tile.x},${tile.y}`,
      // Not where a battle's lit or its light has gone till the pointer moves, nor on a square lit for the city the
      //  mouse rests on (`#bandGivesWay`).
      shown = lit !== null && !this.#bandGivesWay(lit);

    // The hold over the square whose light has gone lasts only as long as the pointer's over it: it's to bridge one
    //  light and the next there, not to keep the band off once the map's moved under a still mouse.
    if (lit !== this.#highlitHeld) {
      this.#highlitHeld = null;
    }

    if (
      lit === this.#highlit &&
      shown === this.#highlitShown &&
      !this.#highlightStale
    ) {
      return false;
    }

    this.#highlit = lit;
    this.#highlitShown = shown;
    this.#highlightStale = false;
    this.#stage.setHighlight(
      tile === null || !shown
        ? null
        : highlightOf(this.#land.layout, this.#land.surface(), tile.x, tile.y)
    );

    return true;
  }

  // What each square yields, drawn again on the stage if it's out of date or others are to be drawn: every square's,
  //  where they're shown (`y`), each what it yields the city on it or working it; otherwise those of the city the mouse
  //  rests on, the squares it works (`#placeWorked`), each what it yields that city, as the city screen shows them; or
  //  none, taken away.
  #showYields(): void {
    const only = this.#yieldsShown ? null : this.#workedYields,
      drawing =
        only === null ? 'all' : only.size === 0 ? null : [...only].join(' ');

    if (!this.#yieldsStale && this.#yieldsDrawn === drawing) {
      return;
    }

    // Last in the mesh, so over the yields, as on the 2D map.
    const marks = this.#laidMarks();

    this.#yieldsStale = false;
    this.#yieldsDrawn = drawing;

    if (drawing === null) {
      if (marks.length > 0) {
        this.#stage.setYields(yieldMesh(marks));
      } else if (this.#yieldsPlaced) {
        this.#stage.setYields(null);
      }

      this.#yieldsPlaced = marks.length > 0;

      return;
    }

    const [cityX, cityY] = (this.#workedCity ?? '0,0')
        .split(',')
        .map(Number) as [number, number],
      hovered =
        only === null || this.#workedCity === null
          ? null
          : this.world.get(cityX, cityY).city ?? null;

    const squares =
      only === null
        ? this.#laidOn(this.world.tiles(), squareCity)
        : this.#yieldsOn(only, hovered);

    this.#stage.setYields(yieldMesh([...squares, ...marks]));
    this.#yieldsPlaced = true;
  }

  // What each of the squares `keys` yields `city`, laid out.
  #yieldsOn(keys: Iterable<string>, city: YieldsCity): LaidYields[] {
    return this.#laidOn(
      [...keys].map((key) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        return this.world.get(x, y);
      }),
      () => city
    );
  }

  // What each of `tiles` yields the city `cityFor` says, laid out: kept from before where it yields the same.
  #laidOn(
    tiles: readonly Tile[],
    cityFor: (tile: Tile) => YieldsCity
  ): LaidYields[] {
    return tiles.flatMap((tile) => {
      const key = `${tile.x},${tile.y}`,
        yields = squareYields(tile, cityFor(tile));
      let kept = this.#yieldsLaid.get(key);

      if (kept === undefined || kept.of !== yields) {
        const [u, v] = this.#land.layout.centre(tile.x, tile.y);

        // On the land as it's drawn, as markers stand, and on the sea where it's lower.
        kept = {
          of: yields,
          laid:
            yields.length === 0
              ? null
              : laidYields(
                  {
                    at: [u, Math.max(0, this.#land.surfaceAt(u, v)), v],
                    yields,
                  },
                  this.#inner
                ),
        };
        this.#yieldsLaid.set(key, kept);
      }

      return kept.laid === null ? [] : [kept.laid];
    });
  }

  // The badges of what a game's plugins mark each tile with (`tileMarks`), laid out, whether or not the yields are
  //  shown: every mark's, or only those of the marks drawn as no special, as the player chose (`tileIcons`),
  //  under a city too, where no special is drawn (`overlayFor`).
  //  While none marks any, the tiles aren't gone through: any tile patched brings this here, the yields shown or not.
  #laidMarks(): LaidYields[] {
    const marksFor = this.#marksOf();

    if (marksFor === null) {
      return [];
    }

    const all = this.#tileIcons();

    return this.world.tiles().flatMap((tile) => {
      const looks = marksFor(tile).filter(
        ({ special }) => all || special === undefined
      );

      if (looks.length === 0) {
        return [];
      }

      looks.forEach(({ id, draw }) => {
        if (!this.#markDrawings.has(markName(id))) {
          this.#markDrawings.set(markName(id), { version: id, draw });
        }
      });

      const [u, v] = this.#land.layout.centre(tile.x, tile.y);

      return [
        laidMarks(
          [u, Math.max(0, this.#land.surfaceAt(u, v)), v],
          looks.map(({ id }) => id),
          this.#inner
        ),
      ];
    });
  }

  // What's marked on the square `key` now, to tell when it changes.
  #remember(key: string, signature: string | null): void {
    if (signature === null) {
      this.#marked.delete(key);
    } else {
      this.#marked.set(key, signature);
    }
  }

  // Every square the world has, and every one marked before or with a banner.
  #markAll(): void {
    const squares = new Set([...this.#marked.keys(), ...this.#banners.keys()]);

    this.world.tiles().forEach(({ x, y }) => squares.add(`${x},${y}`));
    squares.forEach((key) => {
      const [x, y] = key.split(',').map(Number) as [number, number];

      this.#mark(x, y);
    });
  }

  // A frame: the tiles released taken, as many chunks built as the budget allows (every one, where there are no
  //  frames to spread them over), the camera on the square the map is centred on, and the scene drawn. Another frame
  //  is asked for while chunks wait, and one only for units idling while they do. Drawn only for them, or for the
  //  blink's tick (`idleOnly`), nothing else has changed: what idles is posed, and the scene drawn.
  #frameDrawn(budget: number | null, idleOnly = false): void {
    const started = performance.now();

    if (idleOnly) {
      const idling = this.#idle(started, false);

      this.#drawAsides(this.#viewsShown(), started);
      this.#stage.render();
      this.#frameTime = performance.now() - started;
      this.#showStats();

      if (idling || this.#swaying()) {
        this.#ask();
      }

      return;
    }

    const moving = this.#moveCamera(started),
      [u, v] = this.#focus();

    // Whether models have come for this frame: more to draw than there was, so what's being timed is timed again.
    const arrived = this.#modelsArrived;

    if (arrived) {
      this.#modelsArrived = false;
      this.#markAll();
    }

    this.#takeTiles();
    this.#placeWalkers(started);
    this.#placeWakes(started);
    this.#placeBattles(started);
    this.#placeFades(started);
    this.#placeLights(started);
    this.#placeWorked();

    // Centred elsewhere since: the chunks nearest the new centre are built first.
    if (`${u},${v}` !== this.#focused) {
      this.#focused = `${u},${v}`;
      this.#land.refocus(u, v);
    }

    this.#land.build(this.#stage, budget);

    // The cloud over squares seen since their chunks were laid cleared as far as it has (§4.5): over half a second, or
    //  at once where there are no frames to clear it over or motion's reduced.
    const clearing =
      this.#stage.clearCloud?.(
        started / 1000,
        budget !== null && !prefersReducedMotion() ? CLOUD_CLEARING : 0
      ) ?? false;

    const rising = this.#followHeight(budget !== null);

    // Kept over the land again for the height it now looks at, as from a mountain down to the plain its eye may have
    //  come into the mountain behind it (`#settle`).
    this.#orbit = this.#settle(this.#orbit);

    // Out of date for another reason than the tiles, as art that's come or a mark drawn another way.
    if (this.#yieldsStale) {
      this.#asidesLaid.clear();
      this.#cityViews.forEach((view) => view.stale());
    }

    this.#showYields();

    const views = this.#viewsShown();

    this.#layAsides(views);
    this.#viewStage(views);
    // The square under a still mouse, which may be another as the map moves under it: once the camera's placed, as a
    //  unit's picked through it.
    this.#showHighlight(true);

    const idling = this.#idle(started, true);

    this.#drawAsides(views, started);

    // The landmarks' names, read again from where the camera's come to rest.
    this.#settleNames();

    this.#stage.render();
    this.#drawBanners();

    if (this.#hoverChanged) {
      this.#hoverChanged = false;

      if (this.#hover?.open) {
        this.#showHover(this.#hover);
      }
    }

    this.#showMinimap();
    this.#keepDistance();
    this.#frameTime = performance.now() - started;
    // Drawn once: units that come and go from now on fade.
    this.#settled = true;
    this.#showStats();

    // Timed while there are frames to time, and only frames with nothing being built or cleared, no models to come,
    //  and the camera still: what's drawn is then the same from one quality to the next.
    const measuring =
      budget !== null &&
      this.#measured(
        !arrived &&
          !clearing &&
          !moving &&
          !rising &&
          this.#modelsLoading === 0 &&
          this.#land.pending() === 0 &&
          this.#land.overlaysPending() === 0
      );

    if (
      measuring ||
      // Models just come, with the timing still to begin: a frame without them coming, for it to begin at.
      (arrived && this.#measure !== null) ||
      this.#land.pending() > 0 ||
      this.#land.overlaysPending() > 0 ||
      this.#walks.size() > 0 ||
      this.#battles.size() > 0 ||
      this.#fades.size() > 0 ||
      this.#wakes.size() > 0 ||
      this.#lights.size > 0 ||
      clearing ||
      moving ||
      rising
    ) {
      this.#draw();
    } else if (idling || this.#swaying()) {
      this.#ask();
    }
  }

  // The units idling (`Stage#idle`), and the beasts on specials (`Stage#idleSpecials`), posed as their clips have them
  //  `now`, by the page's clock: those near the camera, worked out again (`again`) where anything may have changed; or
  //  none, where they may not idle now. Says whether any idles, so another frame is to be drawn for them.
  #idle(now: number, again: boolean): boolean {
    // Both, every frame: either may be under way.
    const beasts = [
      this.#idleBeasts(now, again),
      this.#swim(now, again),
      this.#flow(now, again),
      this.#waves(now, again),
    ].some(Boolean);

    this.#sway(now);

    if (this.#stage.idle === undefined) {
      return beasts;
    }

    // Near the camera, as it looks now (`idling.ts`).
    if (again || !this.#mayIdle()) {
      this.#idlers = this.#mayIdle()
        ? idleSquares(
            this.#unitsMarked,
            this.#orbit,
            (x, y) => this.#land.layout.centre(x, y),
            this.#period(),
            this.#idlers,
            (x, y, margin) => this.#visible(x, y, margin)
          )
        : new Set();
    }

    const idling =
      this.#stage.idle(this.#idlers, now / 1000) && this.#mayIdle();

    // None idling: none goes on further next time (`idleSquares`), as one idling would.
    if (!idling) {
      this.#idlers = new Set();
    }

    return idling || beasts;
  }

  // The rivers' water flowing (`Stage#flowRivers`), while any river that flows is near the camera and in sight, as
  //  beasts idle (`idlePoints`), its courses' squares those looked for; still, where they may not idle now (less motion
  //  asked for). Says whether any flows, so another frame is to be drawn for it.
  #flow(now: number, again: boolean): boolean {
    if (this.#stage.flowRivers === undefined) {
      return false;
    }

    const moving = this.#mayIdle();

    if (again || !moving) {
      this.#flowers = moving
        ? idlePoints(
            this.#land.flowing(),
            this.#orbit,
            (u, v) => this.#land.layout.tileAt(u, v),
            this.#period(),
            this.#flowers,
            (x, y, margin) => this.#visible(x, y, margin)
          )
        : new Set();
    }

    this.#stage.flowRivers(now / 1000, moving);

    return this.#flowers.size > 0;
  }

  // The sea's waves and surf moving (`Stage#moveSea`), while any of the sea's near the camera and in sight, as rivers
  //  flow (`#flow`), its squares those looked for; still, where they may not idle now (less motion asked for). Says
  //  whether any moves, so another frame is to be drawn for it.
  #waves(now: number, again: boolean): boolean {
    if (this.#stage.moveSea === undefined) {
      return false;
    }

    const moving = this.#mayIdle();

    if (again || !moving) {
      this.#waving = moving
        ? idlePoints(
            this.#land.seas(),
            this.#orbit,
            (u, v) => this.#land.layout.tileAt(u, v),
            this.#period(),
            this.#waving,
            (x, y, margin) => this.#visible(x, y, margin)
          )
        : new Set();
    }

    this.#stage.moveSea(now / 1000, moving);

    return this.#waving.size > 0;
  }

  // The plants swaying in the wind (`Stage#blowPlants`), as it's blown by `now`; still, where they may not idle now
  //  (less motion asked for), or the camera's further out than they're swayed for (`#swaying`), so what's drawn then
  //  (a ruin's glow, at its brightest, say) isn't left as the last frame had it.
  #sway(now: number): void {
    this.#stage.blowPlants?.(
      now / 1000,
      this.#mayIdle() && this.#orbit.distance <= IDLE_DISTANCE
    );
  }

  // The stage told how much to draw: its shadows, its plants and whether they sway. The canvas's pixels are
  //  `#resize`'s.
  #applyQuality(): void {
    const quality = this.#quality(),
      { shadowMap, plants, wind } = QUALITY_LEVELS[quality];

    this.#drawnQuality = quality;
    this.#stage.quality?.({ shadowMap, plants, wind });
  }

  // As much drawn as is now asked for: the stage told, and the canvas sized again, as its pixels may have changed.
  #drawQuality(): void {
    this.#applyQuality();
    this.#size = '';
    this.#resize();
  }

  // `quality` drawn from this frame, to be timed as `trial`: from when it began, its first frames left out
  //  (`MEASURING.warmUp`). Timed again from here where it was already being timed, its late frames still counted.
  #time(quality: Quality, trial: Trial): void {
    if (this.#trial === null || trial !== this.#trialAs) {
      this.#trialLate = 0;
    }

    this.#trial = quality;
    this.#trialAs = trial;
    this.#trialBegan = this.#drawnAt;
    this.#trialFrame = this.#drawnAt;
    this.#trialIntervals = [];

    if (quality !== this.#drawnQuality) {
      this.#drawQuality();
    }
  }

  // The first game's timing (§9.4), a whole frame having just been drawn: whether the next is to be drawn for it.
  //
  // It begins at the first frame that's `quiet`, with nothing being built or cleared, no models to come and the camera
  //  still, and the page in sight. Each trial `nextTrial` asks for is drawn, every frame, for `MEASURING.warmUp` and
  //  then `MEASURING.timed`, and timed by how far apart the browser's frames began. A frame that isn't quiet has it
  //  timed again from there, and so does one that comes late (`MEASURING.late`), as the page may have been out of
  //  sight: but after `MEASURING.lateFrames` of them it's that slow, and timed as that, or a map drawing a frame every
  //  few seconds would be timed for ever. Done, the page is told how much to draw (`#measure`), which keeps it; until
  //  then what's drawn is nobody's choice and nothing's kept, so a map taken down first is timed again in the next
  //  game.
  #measured(quiet: boolean): boolean {
    if (this.#measure === null) {
      return false;
    }

    const now = this.#drawnAt,
      hidden = typeof document !== 'undefined' && document.hidden === true;

    if (this.#trial === null) {
      if (!quiet || hidden) {
        return false;
      }

      this.#timed = {};
      // Everything first, as `nextTrial` has it: nothing's chosen, where this is wanted.
      this.#time('high', 'high');

      return true;
    }

    const since = now - this.#trialFrame;

    if (!quiet || hidden) {
      this.#time(this.#trial, this.#trialAs);

      return true;
    }

    if (since > MEASURING.late) {
      if (++this.#trialLate < MEASURING.lateFrames) {
        this.#time(this.#trial, this.#trialAs);

        return true;
      }

      // As slow as that: timed by this frame alone.
      this.#trialIntervals = [since];
    } else {
      if (now - this.#trialBegan >= MEASURING.warmUp) {
        this.#trialIntervals.push(since);
      }

      this.#trialFrame = now;

      if (now - this.#trialBegan < MEASURING.warmUp + MEASURING.timed) {
        return true;
      }
    }

    this.#timed[this.#trialAs] = framesPerSecond(this.#trialIntervals);

    const next = nextTrial(this.#timed);

    if ('time' in next) {
      this.#time(next.time, next.as);

      return true;
    }

    const done = this.#measure;

    this.#measure = null;
    this.#trial = null;
    this.#timed = {};
    // Kept by what's told, whose telling of a change draws it; drawn here where there was none to tell of, as what
    //  was last timed may not be what's kept.
    done(next.keep);

    if (this.#drawnQuality !== this.#quality()) {
      this.#drawQuality();
    }

    this.#draw();

    return false;
  }

  // Whether another frame's to be drawn for the plants swaying in the wind, or a ruin's glow or a city's flames, which
  //  go on with no wind (§9.4), where the stage counts them alone: any in sight as the map was just drawn
  //  (`Stage#plantsInSight`, so plants first brought into sight by a frame go on swaying after it), with the camera as
  //  near as units idle (`IDLE_DISTANCE`), further out too small to be seen to; none, still.
  #swaying(): boolean {
    return (
      this.#mayIdle() &&
      this.#orbit.distance <= IDLE_DISTANCE &&
      (this.#stage.plantsInSight?.() ?? false)
    );
  }

  // The beasts on specials idling (`Stage#idleSpecials`), as units are (`#idle`): those near the camera, the nearest
  //  first (`idlePoints`). Says whether any idles.
  #idleBeasts(now: number, again: boolean): boolean {
    if (
      this.#stage.idleSpecials === undefined ||
      this.#stage.idleBeasts === undefined
    ) {
      return false;
    }

    // Drawn back too far for any to idle, the beasts aren't gathered (`idlePoints` would take none).
    const near =
      this.#orbit.distance <=
      (this.#beastIdlers.size > 0 ? IDLE_DISTANCE_OUT : IDLE_DISTANCE);

    if (again || !this.#mayIdle()) {
      this.#beastIdlers =
        this.#mayIdle() && near
          ? idlePoints(
              this.#stage.idleBeasts(),
              this.#orbit,
              (u, v) => this.#land.layout.tileAt(u, v),
              this.#period(),
              this.#beastIdlers,
              (x, y, margin) => this.#visible(x, y, margin)
            )
          : new Set();
    }

    const idling =
      this.#stage.idleSpecials(this.#beastIdlers, now / 1000) &&
      this.#mayIdle();

    if (!idling) {
      this.#beastIdlers = new Set();
    }

    return idling;
  }

  // The fish swimming (`Stage#swim`), as units idle (`#idle`): every one on the squares near the camera that have any
  //  (`idleSquares`), so a shoal swims as one. Says whether any swims.
  #swim(now: number, again: boolean): boolean {
    if (this.#stage.swim === undefined || this.#stage.swimmers === undefined) {
      return false;
    }

    if (again || !this.#mayIdle()) {
      const squares = new Map<string, string[]>();

      // Drawn back too far for any to swim, the fish aren't gathered (`idleSquares` would take none).
      if (
        this.#mayIdle() &&
        this.#orbit.distance <=
          (this.#swimmers.size > 0 ? IDLE_DISTANCE_OUT : IDLE_DISTANCE)
      ) {
        this.#stage.swimmers().forEach(([u, v], fish) => {
          const [x, y] = this.#land.layout.tileAt(u, v),
            square = `${x},${y}`;

          squares.set(square, [...(squares.get(square) ?? []), fish]);
        });
      }

      this.#swimSquares = idleSquares(
        squares.keys(),
        this.#orbit,
        (x, y) => this.#land.layout.centre(x, y),
        this.#period(),
        this.#swimSquares,
        (x, y, margin) => this.#visible(x, y, margin)
      );
      this.#swimmers = new Set(
        [...this.#swimSquares].flatMap((square) => squares.get(square) ?? [])
      );
    }

    const swimming =
      this.#stage.swim(this.#swimmers, now / 1000) && this.#mayIdle();

    if (!swimming) {
      this.#swimSquares = new Set();
      this.#swimmers = new Set();
    }

    return swimming;
  }

  // Whether the stack on `square` idles, or would, marked there now: units may idle, and it's as near the camera as
  //  those idling must be (`idleSquares`).
  #idlesAt({ x, y }: { x: number; y: number }): boolean {
    const key = `${x},${y}`;

    return (
      this.#stage.idle !== undefined &&
      this.#mayIdle() &&
      idleSquares(
        [key],
        this.#orbit,
        (x, y) => this.#land.layout.centre(x, y),
        this.#period(),
        this.#idlers,
        (x, y, margin) => this.#visible(x, y, margin)
      ).has(key)
    );
  }

  // Whether units may idle: not without frames to play their clips in, with motion reduced, nor with units' moves not
  //  shown.
  #mayIdle(): boolean {
    return (
      typeof requestAnimationFrame === 'function' &&
      !prefersReducedMotion() &&
      (this.#walkOptions?.speed() ?? 'normal') !== 'off'
    );
  }

  // The minimap: its overview drawn again if the squares have changed, and the ground the camera sees over it.
  #showMinimap(): void {
    const minimap = this.#minimap;

    if (minimap === null) {
      return;
    }

    if (this.#minimapStale) {
      this.#minimapStale = false;
      minimap.redraw();
    }

    // The unit ringed, as the map shows it: while it walks on, not yet the next.
    const active = this.#holding()
      ? this.#ringedTile
      : this.#activeUnit?.tile ?? null;

    // Its marker blinks in step with the unit, as the 2D map's does, so it's found on the minimap: there while the
    //  unit's figures are, and throughout where it's only ringed, or the units are hidden (`t`), when nothing blinks
    //  and the minimap, an overview whatever the map shows, marks it all the same (#804, #1375).
    const blinkedOut =
      this.#unitsShown &&
      this.#mode !== 'ring' &&
      this.#ringedKey !== null &&
      !this.#blinkShown;

    minimap.show(
      this.#patch(),
      active === null || blinkedOut ? null : { x: active.x, y: active.y }
    );
  }

  // The ground the camera sees, as the corners of the screen meet it, at the height it looks at: where a corner is
  //  above the horizon, as far as the haze lets it see along that edge.
  #patch(): [number, number][] | null {
    const width = this.#canvas.clientWidth,
      height = this.#canvas.clientHeight;

    if (width <= 0 || height <= 0) {
      return null;
    }

    const aspect = width / height,
      look = this.#lookHeight ?? 0,
      far = sightFor(this.#orbit.distance, this.#period()).far,
      [focusU, focusV] = this.#orbit.focus,
      corner = (x: number, y: number): [number, number] | null => {
        // Down the edge from the corner until it meets the ground.
        for (let along = y; along >= -1; along -= 0.05) {
          const ground = groundAt(this.#orbit, look, [x, along], aspect);

          if (ground !== null) {
            const reach = Math.hypot(ground[0] - focusU, ground[1] - focusV),
              cut = reach > far ? far / reach : 1;

            return [
              focusU + (ground[0] - focusU) * cut,
              focusV + (ground[1] - focusV) * cut,
            ];
          }
        }

        return null;
      },
      corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];

    return corners.every((point) => point !== null)
      ? (corners as [number, number][])
      : null;
  }

  // The camera's distance kept when it's changed, once it's stayed the same for a moment: not every frame of a pinch or
  //  a zoom. A glide puts nothing off, as none changes the distance: both its ends are at the camera's. Taken down, the
  //  distance it's at is kept at once.
  #keepDistance(now = false): void {
    const { distance } = this.#orbit,
      stop = (): void => {
        if (this.#keeping !== null) {
          clearTimeout(this.#keeping);
        }

        this.#keeping = null;
        this.#waitingToKeep = null;
      },
      keep = (): void => {
        stop();
        this.#keptDistance = distance;
        this.#distance.set(distance);
      };

    if (now) {
      stop();

      if (distance !== this.#keptDistance) {
        keep();
      }

      return;
    }

    if (distance === this.#keptDistance) {
      stop();

      return;
    }

    // Already waiting to keep this one: frames drawn meanwhile don't put it off.
    if (this.#keeping !== null && distance === this.#waitingToKeep) {
      return;
    }

    stop();
    this.#waitingToKeep = distance;
    this.#keeping = setTimeout(keep, KEEP_DISTANCE_AFTER);
  }

  // The city views there's room for on the page, each with its camera where it's to be.
  #viewsShown(): CityView[] {
    return this.#cityViews.filter((view) => view.placed());
  }

  // The stage's camera placed as the map's is now, with all that `views`' cameras see there for them too.
  #viewStage(views: readonly CityView[]): void {
    this.#stage.view(
      this.#orbit,
      this.#lookHeight ?? 0,
      this.#period(),
      views.map((view) => view.orbit())
    );
  }

  // Drawn on the next frame, once however often it's asked for in one.
  #draw(): void {
    // Taken down: nothing left to draw on.
    if (this.#disposed) {
      return;
    }

    if (typeof requestAnimationFrame !== 'function') {
      this.#frameDrawn(null);

      return;
    }

    this.#wanted = true;
    this.#ask();
  }

  // A frame asked for, if one isn't already: drawn whole if anything's asked for one by then (`#draw`), whenever it
  //  comes; otherwise only for units idling or the blink's tick, and only once `IDLE_FRAME` has passed since the last
  //  began, the frames between passed over.
  #ask(): void {
    if (this.#disposed || this.#frame !== null) {
      return;
    }

    // Timed by when the browser's frame began, as it gives it, so one whose callback starts a little late isn't passed
    //  over; or by the clock, where it doesn't.
    this.#frame = requestAnimationFrame((time?: number) => {
      const began = typeof time === 'number' ? time : performance.now();

      this.#frame = null;

      if (this.#wanted) {
        this.#wanted = false;
        this.#forViews = false;
        this.#drawnAt = began;
        this.#frameDrawn(BUILD_BUDGET);

        return;
      }

      if (began - this.#drawnAt < IDLE_FRAME) {
        this.#ask();

        return;
      }

      this.#drawnAt = began;
      this.#frameDrawn(BUILD_BUDGET, true);
    });
  }

  // Over the map's bottom left corner, after the canvas so it's drawn over it.
  #statsOverlay(parent: HTMLElement): HTMLElement {
    const overlay = document.createElement('pre');

    overlay.className = 'map3d-stats';
    overlay.setAttribute('aria-hidden', 'true');
    Object.assign(overlay.style, {
      background: 'var(--ui-overlay-bg, rgba(0, 0, 0, 0.6))',
      color: 'var(--ui-overlay-fg, #fff)',
      font: '12px/1.4 monospace',
      left: '0.5rem',
      margin: '0',
      padding: '0.25rem 0.5rem',
      pointerEvents: 'none',
      position: 'absolute',
      bottom: '0.5rem',
    });
    parent.append(overlay);

    return overlay;
  }

  #showStats(): void {
    if (this.#stats === null) {
      return;
    }

    const { drawCalls, triangles, geometries, memory } = this.#stage.stats(),
      megabytes = (bytes: number): number => Math.round(bytes / 1048576);

    this.#stats.textContent = [
      `frame ${this.#frameTime.toFixed(1)} ms`,
      `draw calls ${drawCalls}`,
      `triangles ${triangles.toLocaleString()}`,
      `geometries ${geometries}`,
      `GPU memory about ${megabytes(memory.total)} MB (meshes ${megabytes(
        memory.geometries
      )}, pictures ${megabytes(memory.textures)}, drawn into ${megabytes(
        memory.targets
      )})`,
      `chunks waiting ${this.#land.pending()}`,
    ].join('\n');
  }

  // Sized to its parent's box, only when that or the screen's pixels have changed: sizing a canvas clears it, even to
  //  the size it has (as `MapView2D#resize` says). Drawn at once, so a resize never shows a cleared canvas for a frame.
  //  A box with no size yet (a layout not settled) is left until it has one.
  #resize(): void {
    const parent = this.#canvas.parentElement,
      width = parent?.offsetWidth ?? 0,
      height = parent?.offsetHeight ?? 0,
      device = window.devicePixelRatio || 1,
      // As many of the canvas's pixels to each of the page's as the quality draws (§9.4).
      ratio = pixelRatioFor(this.#quality(), device),
      size = `${width}×${height}@${ratio}/${device}`;

    if (width === 0 || height === 0 || size === this.#size) {
      return;
    }

    this.#size = size;
    this.#canvasSize = { width, height };
    this.#stage.resize(width, height, ratio);
    // Kept as far from an edge of the world as the page's new shape asks (`edgeInset`), with no frame to do it.
    this.#orbit = this.#settle(this.#stood());
    // The camera aimed afresh for the page's new shape: the sun's shadows are drawn over what it sees, which changes.
    this.#viewStage(this.#viewsShown());

    // The banners' canvas over the map's, as big, in the screen's own pixels.
    if (this.#bannerCanvas !== null) {
      Object.assign(this.#bannerCanvas.style, {
        height: `${height}px`,
        left: `${this.#canvas.offsetLeft || 0}px`,
        top: `${this.#canvas.offsetTop || 0}px`,
        width: `${width}px`,
      });
      // The screen's, whatever the quality draws the map with: a banner's words are to be as sharp as the page's.
      this.#bannerCanvas.width = Math.round(width * device);
      this.#bannerCanvas.height = Math.round(height * device);
      this.#bannerRatio = device;
    }

    // What floats over the map sits elsewhere over it now.
    this.measureCovered();
    this.#stage.render();
    this.#drawBanners();
  }
}

export default MapView3D;
