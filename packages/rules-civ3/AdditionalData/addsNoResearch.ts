import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import { addsResearch } from '@civ-clone/civ3/science/Rules/City/process-yield';

/**
 * `true` when `city` adds no research this turn, though its yields show some: in disorder, or under Anarchy.
 *  `undefined` otherwise, so most cities send nothing.
 */
export const addsNoResearch = (city: City): true | undefined =>
  addsResearch(city, city.yields()) ? undefined : true;

export const addsNoResearchData = (): AdditionalData =>
  new AdditionalData(City, 'addsNoResearch', addsNoResearch);

export default addsNoResearchData;
