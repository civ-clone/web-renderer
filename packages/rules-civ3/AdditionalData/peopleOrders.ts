import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import { canDraft } from '@civ-clone/civ3/city-orders/lib/draft';
import { canAbandon, canRaze } from '@civ-clone/civ3/city-orders/lib/raze';
import { citizensToHurry } from '@civ-clone/civ3/city-orders/lib/hurry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/**
 * What a city's people can be ordered to do now, for its own player's city screen: how many of them it takes to finish
 *  what it builds, and the unit one of them would be drafted as, each `null` where it can't be ordered. And whether the
 *  city can be razed, on the turn it was taken, or abandoned.
 */
export type PeopleOrders = {
  hurry: number | null;
  draft: { _: string } | null;
  raze: boolean;
  abandon: boolean;
};

export const peopleOrdersOf = (city: City): PeopleOrders | null => {
  if (city.destroyed()) {
    return null;
  }

  const UnitType = canDraft(city, defaultGame);

  return {
    hurry: citizensToHurry(city, defaultGame),
    draft: UnitType === null ? null : { _: UnitType.name },
    raze: canRaze(city, defaultGame),
    abandon: canAbandon(city, defaultGame),
  };
};

export const peopleOrders = (): AdditionalData =>
  new AdditionalData(City, 'peopleOrders', peopleOrdersOf);

export default peopleOrders;
