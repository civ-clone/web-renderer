import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import collectsGold from '@civ-clone/civ1-treasury/lib/collects';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/**
 * `true` when none of `city`'s gold reaches the treasury, nor is its upkeep paid, though its yields show both, as
 *  civ1-treasury has it (`collectsGold`: not under Anarchy). `undefined` otherwise, so most cities send nothing. Civ2's
 *  taxes go on being collected.
 */
export const addsNoGold = (city: City): true | undefined =>
  collectsGold(city.player(), defaultGame.playerGovernments) ? undefined : true;

export const uncollectedGoldData = (): AdditionalData =>
  new AdditionalData(City, 'addsNoGold', addsNoGold);

export default uncollectedGoldData;
