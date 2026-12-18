import { Tile, Unit } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// The interface's `mapMenus` slot (#860): the unit's menu, which a long press on the map opens. The classic interface has
//  a popup; the modern one its own menu (#808), which a right-click on the map opens too.

export interface MapMenus {
  /**
   * Opens the menu of what `unit` can do to `tile` at `x`, `y` in the viewport, for `launcher` (the map). `pressed` when
   *  the press that opened it is still held.
   */
  unitMenu(
    launcher: object,
    x: number,
    y: number,
    unit: Unit,
    tile: Tile,
    transport: Transport,
    pressed: boolean
  ): void;
  /** Whether a right-click on the map opens the unit's menu at once, in place of the browser's own. */
  unitMenuOnRightClick: boolean;
  /** Whether one of the interface's menus is open over the map, which then shows no tooltip. */
  isOpen(): boolean;
}

export const mapMenus = defineSlot<MapMenus>('mapMenus');

export default mapMenus;
