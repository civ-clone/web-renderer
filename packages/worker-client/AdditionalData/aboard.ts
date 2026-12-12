import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Unit from '@civ-clone/core-unit/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/**
 * The id of the ship (or other transport) a unit is aboard, `null` where it's aboard nothing, so the maps show the ship
 *  at sea rather than a stronger unit it carries (#1962). Cargo a ship has woken to unload is still aboard, though no
 *  longer `Stowed`, so its `busy` can't say.
 */
export const aboard = (
  transports: typeof defaultGame.transports = defaultGame.transports
): AdditionalData =>
  new AdditionalData(Unit, 'aboard', (unit: Unit): string | null => {
    if (!transports.hasUnit(unit)) {
      return null;
    }

    // On more than one manifest would be the engine's bug: say nothing, rather than break the whole patch.
    try {
      return transports.getByUnit(unit).transport().id();
    } catch {
      return null;
    }
  });

export default aboard;
