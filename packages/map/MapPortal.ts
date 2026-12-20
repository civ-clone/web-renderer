// The map as this page's own parts hold it: the game's (`GameMap` in `ui-client`), and a city's screen opened onto it.

import { City as CityData } from '@civ-clone/ui-protocol/types';
import GameMap from '@civ-clone/ui-client/lib/GameMap';

export type {
  CityOpener,
  MapPortalEvents,
} from '@civ-clone/ui-client/lib/GameMap';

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
   *  time the screen is drawn, and for another city as the screen steps to it. Whether the map does: where it
   *  doesn't, the screen draws its own map. The screen opened last is the one shown, and those opened before it are
   *  shown again in turn as it closes (#2270).
   */
  show(city: CityData, opening: HTMLElement, squares: CitySquare[]): boolean;
  /** The screen has closed: the map goes back to where it was, or to wherever it's been asked to look since. */
  release(): void;
};

export interface MapPortal extends GameMap {
  /**
   * For a city's screen to open onto the map (`CityOnMap`), where the map can show a city through one: the 3D map
   *  does, and the 2D map doesn't, so its city screens draw the city's map themselves.
   */
  holdCity?(): CityOnMap;
}

export default MapPortal;
