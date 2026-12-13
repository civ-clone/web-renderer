import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { Unit as UnitData } from '@civ-clone/ui-protocol/types';
import { openUnitSelection } from './choices';

/**
 * Shows one of the player's units on the map, from a list of them elsewhere: a city's supported units (#2003), or the
 *  Military report's units (#1074). It's brought into view, and made the active unit only where it can still move this
 *  turn: woken first, as a click on it on the map does, if it's sleeping or fortified (#482). One with no moves left is
 *  only looked at. Moves left is the worker client's own test of a unit that can still act (`ActionsState`), as the
 *  engine's list of them (the player's `ActiveUnit`/`InactiveUnit` actions) doesn't reach the page's windows.
 */
export const showUnit = (
  unit: UnitData,
  portal: Pick<MapPortal, 'emit' | 'setCenter'>,
  transport: Transport
): void => {
  portal.setCenter(unit.tile.x, unit.tile.y);

  if (unit.moves.value > 0) {
    openUnitSelection([unit], transport, (chosen) =>
      portal.emit('activate-unit', chosen)
    );
  }
};

export default showUnit;
