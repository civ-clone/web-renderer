// The map as this page's own parts hold it: the game's (`GameMap` in `ui-client`), and a city's screen's view of it.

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
 * A city's screen's own view of its city on the map (#2273): the map draws the city in an element of the screen, with a
 *  camera that's the screen's alone, rather than the screen drawing a map of its own.
 */
export type CityOnMap = {
  /**
   * Draws `city` and the squares it may work in `opening`, an element of the screen with nothing else behind its
   *  squares, the squares it works lit, and keeps `squares`' buttons over their squares there. Again for each time the
   *  screen is drawn, and for another city as the screen steps to it. Whether the map does: where it doesn't, the
   *  screen draws its own map. As many screens may have one as are open.
   */
  show(
    city: CityData,
    opening: HTMLElement,
    squares: readonly CitySquare[]
  ): boolean;
  /** The screen has closed. */
  release(): void;
};

export interface MapPortal extends GameMap {
  /**
   * For a city's screen to show its city on the map (`CityOnMap`), where the map can draw a view of its own for one:
   *  the 3D map does, and the 2D map doesn't, so its city screens draw the city's map themselves.
   */
  cityView?(): CityOnMap;
}

export default MapPortal;
