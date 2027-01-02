// How the page makes a 3D map (docs/3d-renderer.md §2.4): the 3D view is a script of its own, `dist/map3d.js`, fetched
//  the first time a game starts in 3D, so a player who keeps the 2D map never downloads three.js. Loaded, it puts its
//  factory on the page under `MAP3D_GLOBAL`.
//
// Everything with state (the world, the transport, the options it reads, the 2D art's sizes) comes in through
//  `MapView3DDeps`, made by the page's own bundle: the 3D script imports nothing that has state of its own, so no
//  registry or singleton is bundled twice.

import type { FlagMark } from '@civ-clone/ui-client/lib/unitMarks';
import { City, Tile, Unit } from '@civ-clone/ui-protocol/types';
import { CityOpener, MapPortal } from './MapPortal';
import MapRenderer from './MapRenderer';
import Transport from '@civ-clone/ui-client/Transport';
import type { TileMarkLook } from '@civ-clone/ui-client/lib/tileMarkLook';
import World from '@civ-clone/ui-client/lib/World';
import { UnitMarkerMode } from './lib/unitMarkerMode';
import type { PluginLandmarkLooks } from '@civ-clone/ui-models-builtin/landmarks';
import type { PluginImprovementLooks } from '@civ-clone/ui-models-builtin/improvements';
import type { PluginNaturalWonderLooks } from '@civ-clone/ui-models-builtin/naturalWonders';
import type { PluginUnitLooks } from '@civ-clone/ui-models-builtin/units';

/** Where the 3D script puts what it makes: `window.civMap3D`. */
export const MAP3D_GLOBAL = 'civMap3D';

/**
 * What a square of the map does when clicked, held or right-clicked, and the window that asks for one: the page's own
 *  (`@civ-clone/ui-game/lib/mapSquares`), so both maps open the same cities, units and menus.
 */
export type MapSquares = {
  // A click on `tile` (nothing, past a pole the camera stops at), held by `portal`, or on `bannerCity`'s banner, which
  //  hangs past its square over the land below it.
  click(portal: MapPortal, tile: Tile | null, bannerCity: City | null): void;
  // The window saying what a square is being chosen for: `closed` is told when it closes, however it does.
  prompt(prompt: string, closed: () => void): { close(): void };
  // The active unit's menu at (`x`, `y`) on the page, for `tile`: `pressed` for a press held, rather than a right-click.
  menu(
    launcher: object,
    x: number,
    y: number,
    unit: Unit,
    tile: Tile,
    transport: Transport,
    pressed: boolean
  ): void;
  // Whether a right-click opens the unit's menu, and whether a menu is open over the map.
  menuOnRightClick(): boolean;
  menuOpen(): boolean;
  // The tooltip for `tile`, or its city, over `box` on the page (the mouse's, or its city's banner's), where the
  //  interface shows one: whether it opened. `world` is the map's, for what a plugin asks of the square (#1992).
  tooltip(
    over: HTMLElement,
    tile: Tile,
    playerId: string,
    box: { left: number; top: number; bottom: number },
    world: World
  ): boolean;
  // Closes the tooltip open over `over`, if one is.
  endTooltip(over: HTMLElement): void;
};

/** A city's banner painted alone (`MapView3DDeps['cityBanners']`): its image, its size, and how far across it the
 *  middle of its city's square is. */
export type CityBannerImage = {
  image: CanvasImageSource;
  width: number;
  height: number;
  centre: number;
};

export type MapView3DDeps = {
  // What the game's plugins' units look like (#1822): the page's `unitLooks`, read as each unit is drawn. Left out,
  //  every unit the built-in table doesn't know is drawn by its kind.
  unitLooks?: PluginUnitLooks;
  // What the game's plugins' city buildings are drawn as among a city's houses: the page's `landmarkLooks`, read as
  //  each city is laid. Left out, only the built-in landmarks are drawn.
  landmarkLooks?: PluginLandmarkLooks;
  // What the game's plugins' tile improvements are drawn as on their squares: the page's `improvementLooks`, read as
  //  each square is laid. Left out, a plugin's improvement isn't drawn.
  improvementLooks?: PluginImprovementLooks;
  // What the game's plugins' natural wonders are drawn as, filling their squares: the page's `naturalWonderLooks`, read
  //  as each square is laid. Left out, a plugin's natural wonder is drawn as a special the map doesn't know.
  naturalWonderLooks?: PluginNaturalWonderLooks;
  // What each tile is drawn as, where the game's rules put its land together otherwise than the map does: the page's
  //  `tileLooks`, read as each tile is laid. Left out, each is drawn as it is.
  drawnTile?: (tile: Tile) => Tile;
  // A unit picked on the map, or in a city screen's units (the portal's `activate-unit`).
  activateUnit: (unit: Unit, order?: string) => void;
  // The 2D map art, read when asked, which the city screen still draws its map with (§2.1): which set it is, which
  //  changes when the player chooses other art mid-game (#1118), its whole scale and its zoom.
  art: {
    id(): string;
    scale(): number;
    zoom(): number;
  };
  // The camera's distance, kept as the 2D map's zoom is: what the player last chose, or nothing for the default.
  cameraDistance: {
    get(): number | null;
    set(distance: number): void;
  };
  // The interface's banners for cities, as the 2D map hangs them below each city's square (docs/3d-renderer.md §7.5),
  //  where it has them: one painted alone for `tile`'s city, laid out as the 2D map lays it at its art's scale
  //  (`art.scale()`), with `density` of its image's pixels to each of the 2D map's; or nothing where it draws none (the
  //  classic label, by the theme), which leaves the city's name standing over it. Whether they give way to the yields
  //  (`y`), as on the 2D map; and what tells of the theme or the fonts loaded changing, which they're painted with,
  //  returning what stops it.
  cityBanners?: {
    paint(tile: Tile, density: number): CityBannerImage | null;
    // What `tile`'s city's banner would say if painted now: the same for the same banner, so it's painted again only
    //  when this changes (or the theme, the fonts, the art or the density do).
    key(tile: Tile): string | null;
    giveWayToYields: boolean;
    restyled(changed: () => void): () => void;
  };
  // A city's name as the page's other maps and windows give it (the locale's, by its founder), or its own name.
  cityName?: (city: City) => string;
  // How a city opens from the map (`cityOpeners` in `ui-client`): the player's, or a watcher's.
  cityOpener: CityOpener;
  // The sets of models to draw units with (docs/3d-renderer.md §10), by their manifests' addresses, the first first:
  //  each unit type one has a model for is drawn with the first's that does once it's loaded (or a later's till then,
  //  or if the first's can't be had), and the rest with the built-in set's figures, as all are till one arrives.
  models?: readonly { url: string }[];
  // What floats over the map (the sidebar's sections, #697).
  coveredBy: HTMLElement[];
  // `?debug=1`: an overlay of what each frame costs (docs/3d-renderer.md §12).
  debug?: boolean;
  // Whether the view stops at the top and bottom rows rather than wrapping over the poles.
  lockVerticalEdges: boolean;
  // The canvas the map is drawn on, sized to its parent.
  mapCanvas: HTMLCanvasElement;
  // The minimap's canvas, which the 3D map draws an overview of its own on, or nothing where there's none.
  minimapCanvas: HTMLCanvasElement | null;
  // Whose map it is, or how to ask, where a watcher's change of view may make it another's (#1239): read at each
  //  move, battle and tooltip.
  playerId: string | (() => string);
  // What a square does when clicked, held or right-clicked.
  squares: MapSquares;
  transport: Transport;
  // How big units are drawn, as the player chose it (1 is as the map draws them, twice life size), and what tells of a
  //  change, returning what stops it. 1 where there's none.
  unitSize?: {
    get(): number;
    onChange(changed: () => void): () => void;
  };
  // Whether units stand on bases, as the player chose it, and what tells of a change, returning what stops it. They do
  //  where there's none.
  unitBases?: {
    get(): boolean;
    onChange(changed: () => void): () => void;
  };
  // Whether the grid's lines are drawn, as the player chose it, and what tells of a change, returning what stops it.
  //  None where there's none. `toggle` changes the player's choice to the other (`g`), which is told as any change
  //  is; where there's none, the key does nothing.
  grid?: {
    get(): boolean;
    onChange(changed: () => void): () => void;
    toggle?(): void;
  };
  // How the colours are drawn, as the player chose it (docs/3d-renderer.md §9.3), and what tells of a change,
  //  returning what stops it. As the art was made, where there's none.
  colours?: {
    get(): 'neutral' | 'filmic' | 'soft';
    onChange(changed: () => void): () => void;
  };
  // How much is drawn, as the player chose it (docs/3d-renderer.md §9.4), and what tells of a change, returning what
  //  stops it. Everything, where there's none.
  //  `measure` is for the first game: where it's `wanted`, the map times how fast it draws once it's all there, drawing
  //  less to see whether that's faster where it's slow, and says how much to draw from now on (`done`). It changes
  //  nothing itself: what's told keeps it, and tells the player. Never timed where there's none.
  quality?: {
    get(): 'low' | 'medium' | 'high';
    onChange(changed: () => void): () => void;
    measure?: {
      wanted(): boolean;
      done(quality: 'low' | 'medium' | 'high'): void;
    };
  };
  // How units move from square to square, as the player chose it: walking, walking quickly, or at once (`off`); and
  //  whether other players' units are shown walking. Read at each move; walking, and shown, where there's none. And
  //  told when either's changed in Options, where it can be, so units stood still may idle again at once (#1340).
  walks?: {
    speed(): 'normal' | 'fast' | 'off';
    rivals(): boolean;
    onChange?(changed: () => void): () => void;
  };
  // Drawn as a picture behind something else rather than to be played on (`menuWorld`): no stands under units nor
  //  ripples round ships, no flags, health bars or cities' names, smoke of particles where units fall and shots land,
  //  a camera tilted as low as asked, and units walking at `walk`'s pace.
  backdrop?: {
    walk: { step: number; ramp: number; most: number };
    // The least far off the haze hides everything, in tiles.
    haze: number;
  };
  // The letter for what a busy unit is doing, as the 2D map writes it over the unit (the locale's), or nothing.
  unitStatus?: (unit: Unit) => string | null;
  // What a game's plugins mark a unit with (`unitMarks`), in order, each said or drawn on its flag after the rest.
  //  Read as each unit is marked. Left out, none.
  unitMarks?: (unit: Unit) => readonly FlagMark[];
  // How the unit awaiting orders is marked, as the player chose it in Options or the theme says (`unitMarkerMode`): a
  //  blink, a ring, or both. Read at each blink, so a choice takes at the next; a ring where there's none.
  unitMarker?: () => UnitMarkerMode;
  // The colour the theme marks it in (`--ui-unit-ring`), its ring and the pointer over it, read at each blink too, so a
  //  theme chosen takes at the next: pale gold where there's none.
  unitRing?: () => string;
  // What ticks the blink, every half a second as the 2D map's does, returning what stops it: the window's interval
  //  where there's none.
  blinkEvery?: (tick: () => void) => () => void;
  // The player's world, made by the page, which tile patches are written to.
  world: World;
  // The icon for a yield (`Food`, `Production`, `Trade`), as the 2D map draws it over a square with `y`: the map's
  //  pack's own, or the interface's, or nothing where the art hasn't one. And what tells of the page's art changing
  //  (an import, or other art chosen), returning what stops it.
  yieldIcon?: (name: string) => CanvasImageSource | null;
  // A plugin's drawing of a yield in code (#1463), which stands in for its icon: `draw` draws it in a box one unit
  //  across, from its top left, and `version` says which drawing it is. Nothing for a yield with none. `artChanged`
  //  tells of these changing too.
  yieldDrawing?: (name: string) => YieldDrawing | null;
  // What says how a game's plugins mark a tile (`tileMarks`), in order, each drawn as a yield's drawing is, or `null`
  //  while none marks any, so the map needn't go through its tiles. Read for every
  //  tile as any changes. Left out, none.
  tileMarks?: () => ((tile: Tile) => readonly TileMarkLook[]) | null;
  // Whether a mark drawn as a special has its badge too, as the player chose it, and what tells of a change, returning
  //  what stops it. Not, where there's none.
  tileIcons?: {
    get(): boolean;
    onChange(changed: () => void): () => void;
  };
  // The names of the map's landmarks to write along them (#2124): each landmark the player has seen any of, with its
  //  name as it's read and the tiles seen of it; none while the player has them hidden, or in a game whose map has
  //  none. And what tells of either changing, returning what stops it. Left out, none.
  landmarkNames?: {
    get(): readonly NamedLandmark[];
    // Whose they are, the player's id: the names laid for one player's tiles are let go when it's another's.
    whose?(): string;
    onChange(changed: () => void): () => void;
  };
  artChanged?: (changed: () => void) => () => void;
};

/** A landmark whose name the 3D map writes along it (`MapView3DDeps.landmarkNames`). */
export type NamedLandmark = {
  id: string;
  kind: string;
  name: string;
  tiles: readonly { x: number; y: number }[];
};

/** A plugin's drawing of a yield in code (`MapView3DDeps.yieldDrawing`). */
export type YieldDrawing = {
  version: string;
  draw: (context: CanvasRenderingContext2D) => void;
};

export type CreateMapView3D = (deps: MapView3DDeps) => MapRenderer;

/** What `dist/map3d.js` puts on the page. */
export type Map3DScript = {
  createMapView3D: CreateMapView3D;
};
