import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import { Anarchy } from '@civ-clone/civ1-government/Governments';
import City from '@civ-clone/core-city/City';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import governedBy from '@civ-clone/base-government-change/lib/governedBy';

/**
 * `true` when none of `city`'s gold reaches the treasury, nor is its upkeep paid, though its yields show both: under
 *  Anarchy, as civ1-treasury's rule has it. `undefined` otherwise, so most cities send nothing. Civ2's taxes go on being
 *  collected.
 */
export const addsNoGold = (city: City): true | undefined =>
  governedBy(city.player(), [Anarchy], defaultGame.playerGovernments)
    ? true
    : undefined;

export const uncollectedGoldData = (): AdditionalData =>
  new AdditionalData(City, 'addsNoGold', addsNoGold);

export default uncollectedGoldData;
