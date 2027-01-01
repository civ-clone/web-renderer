import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Unit from '@civ-clone/core-unit/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { nationOf } from '@civ-clone/civ3/unit/lib/nationOf';

/**
 * The civilization a unit taken from another player came from, by its class name (`French`), as it still works and
 *  joins a city as one of theirs. `null` for a player's own.
 */
export const nationality = (): AdditionalData =>
  new AdditionalData(Unit, 'nationality', (unit: Unit): string | null => {
    const nation = nationOf(unit, defaultGame);

    return nation === unit.player()
      ? null
      : nation.civilization().sourceClass().name;
  });

export default nationality;
