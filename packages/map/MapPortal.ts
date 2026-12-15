// The map as the rest of the game holds it (docs/3d-renderer.md §2.1): the HUD, the reports, the unit panel, the city
//  list, the game menu, the cheats, the city openers and the city screen. Whichever map the game shows answers it: the
//  2D map's portal (`Portal`), or the 3D view.
//
// What only the 2D map has (its layers, its canvas, building tiles into it) isn't here: the 2D view keeps those, and
//  what the game itself asks of its map is `MapRenderer`'s.

import {
  City as CityData,
  Coordinate,
  Unit,
} from '@civ-clone/ui-protocol/types';
import { Size } from './lib/projection';
import Transport from '@civ-clone/ui-client/Transport';

/** How a city opens from the map: which do, and opening one (`lib/cityOpeners.ts` has the game's). */
export type CityOpener = {
  // Whether `city` is one that opens: the map's click moves on to the square's units otherwise.
  opens(city: CityData, portal: MapPortal): boolean;
  open(city: CityData, portal: MapPortal): void;
};

/**
 * One of a city's tiles on its screen: where it is on the world, and the button that works it there; and, where the
 *  screen shows tiles beyond the city's own or a plugin marks one (#1976), how dark the map's to shade it
 *  (`zoneShadeOf`).
 */
export type CitySquare = {
  x: number;
  y: number;
  button: HTMLElement;
  shade?: number;
};

/**
 * A city's screen opened onto the map (#1444): the map shows the screen's city through an opening in it, rather than
 *  the screen drawing a map of its own.
 */
export type CityOnMap = {
  /**
   * Brings `city` and the squares it may work into view in `opening`, an element of the screen the map shows through,
   *  lights the squares it works, and keeps `squares`' buttons over their squares as they're drawn. Again for each
   *  time the screen is drawn, and for another city as the screen steps to it. Whether the map does: not while
   *  another screen is opened onto it, when the screen draws its own map.
   */
  show(city: CityData, opening: HTMLElement, squares: CitySquare[]): boolean;
  /** The screen has closed: the map goes back to where it was, or to wherever it's been asked to look since. */
  release(): void;
};

/** What others hear from the map, or tell it. */
export type MapPortalEvents = {
  // A unit chosen to act: on the map, or in a city screen's units (`activate-unit` is emitted on the game's portal). With
  //  `order`, the name of one of its orders, given it as its button would once its orders are in: a notice's (`Notice`).
  ['activate-unit']: [unit: Unit, order?: string];
  // A square clicked, by its co-ordinates (the cheats listen).
  ['tile-clicked']: [number, number];
};

/**
 * The map, as the rest of the game holds it. Its events are only `MapPortalEvents`: the 2D portal has others of its own,
 *  which a 3D view needn't raise.
 */
export interface MapPortal {
  /** The square in the middle of the view. */
  center(): Coordinate;
  emit<K extends keyof MapPortalEvents>(
    event: K,
    ...args: MapPortalEvents[K]
  ): void;
  /**
   * For a city's screen to open onto the map (`CityOnMap`), where the map can show a city through one: the 3D map
   *  does, and the 2D map doesn't, so its city screens draw the city's map themselves.
   */
  holdCity?(): CityOnMap;
  /** Whether the square is in view, `margin` squares in from the edges, and not under what floats over the map. */
  isVisible(x: number, y: number, margin?: number): boolean;
  /** Whether the view stops at the top and bottom rows rather than wrapping over the poles. */
  lockVerticalEdges(): boolean;
  /** The map art's tile, across and down, before the scale: the city screen sizes its map from it. */
  nativeTileSize(): Size;
  off<K extends keyof MapPortalEvents>(
    event: K,
    handler: (...args: MapPortalEvents[K]) => void
  ): void;
  on<K extends keyof MapPortalEvents>(
    event: K,
    handler: (...args: MapPortalEvents[K]) => void
  ): void;
  once<K extends keyof MapPortalEvents>(
    event: K,
    handler: (...args: MapPortalEvents[K]) => void
  ): void;
  /** Opens `city`'s screen if it's one that opens from here, and says whether it did. */
  openCity(city: CityData): boolean;
  /** The player whose map this is, or none for a watcher's. */
  playerId(): string | null;
  /** Draws what has changed. */
  render(): void;
  /** The whole scale the map art is drawn at. */
  scale(): number;
  /** Moves the view to have the square in the middle. */
  setCenter(x: number, y: number): void;
  setLockVerticalEdges(lock: boolean): void;
  setZoom(zoom: number, anchor?: Coordinate): void;
  transport(): Transport;
  /** The zoom the map is shown at, which may be between whole scales. */
  zoom(): number;
}

export default MapPortal;
