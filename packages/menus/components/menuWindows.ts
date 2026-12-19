import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// What the Game menu opens that isn't of the game itself (#2237): the interface's `menuWindows` slot. An interface's title
//  screen opens its own.

export interface MenuWindows {
  /** The options, with the map for what takes effect there as it's chosen. */
  options(portal: MapPortal): void;
  /** The saves to load one of, or a file where there are none. */
  loadGame(transport: Transport): void;
  howToPlay(): void;
}

export const menuWindows = defineSlot<MenuWindows>('menuWindows');

export default menuWindows;
