import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import type { PeopleOrders } from '@civ-clone/ui-protocol/peopleOrders';
import { canDraft } from '@civ-clone/civ4/civics/lib/draft';
import { citizensToHurry } from '@civ-clone/civ4/civics/lib/hurry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/** What a city's people can be ordered to do now, for its own player's city screen. */
export const peopleOrdersOf = (city: City): PeopleOrders | null => {
  if (city.destroyed()) {
    return null;
  }

  const UnitType = canDraft(city, defaultGame);

  return {
    hurry: citizensToHurry(city, defaultGame),
    draft: UnitType === null ? null : { _: UnitType.name },
  };
};

export const additionalData = (): AdditionalData[] => [
  new AdditionalData(City, 'peopleOrders', peopleOrdersOf),
];

export default additionalData;
