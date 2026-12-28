import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import { Anarchy } from '@civ-clone/civ2-government/Governments';
import City from '@civ-clone/core-city/City';
import governedBy from '@civ-clone/base-government-change/lib/governedBy';
import inCivilDisorder from '@civ-clone/base-city-happiness/lib/civilDisorder';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';

/**
 * `true` when `city` adds no research this turn, though its yields show some: in disorder, or under Anarchy, which
 *  civ2-science's research rule skips (`city/process-yield/add-research`, asked here as it asks), so the research
 *  estimates leave it out (#1767). `undefined` otherwise, so most cities send nothing.
 */
export const addsNoResearch = (city: City): true | undefined =>
  governedBy(city.player(), [Anarchy], playerGovernmentRegistryInstance) ||
  inCivilDisorder(city, city.yields(), ruleRegistryInstance)
    ? true
    : undefined;

export const addsNoResearchData = (): AdditionalData =>
  new AdditionalData(City, 'addsNoResearch', addsNoResearch);

export default addsNoResearchData;
