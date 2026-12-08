import {
  addsResearch,
  doublesResearchToward,
  researchCountedTwice,
} from '@civ-clone/civ1-science/Rules/City/process-yield';
import Advance from '@civ-clone/core-science/Advance';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import { Research } from '@civ-clone/civ1-science/Yields';
import { reduceYields } from '@civ-clone/core-yield/lib/reduceYields';
import { instance as gameDifficultyRegistryInstance } from '@civ-clone/core-difficulty/GameDifficultyRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import isHuman from '@civ-clone/civ1-difficulty/isHuman';
import { levelOf } from '@civ-clone/civ1-difficulty/level';

// On Chieftain, a person's research counts twice toward an advance another civilization already knows (#174). The
//  research estimates count it too: each city says how much more it adds there, and the player's research which
//  advances that is toward. Both are checked as civ1-science's rule checks them, so the estimates can't drift from it.

const chieftainPerson = (of: City | PlayerResearch): boolean =>
  levelOf(gameDifficultyRegistryInstance) === 0 &&
  isHuman(of.player(), clientRegistryInstance);

/**
 * The research `city` adds a second time toward an advance it counts twice toward, `undefined` when there's none: only
 *  a person's cities on Chieftain, and not while in disorder or under Anarchy, when it adds no research at all.
 */
export const extraResearch = (city: City): number | undefined => {
  if (!chieftainPerson(city)) {
    return undefined;
  }

  const cityYields = city.yields();

  if (!addsResearch(city, cityYields)) {
    return undefined;
  }

  // One total, as the turn's research is processed (base-player's `processCityYields`).
  const [research = 0] = reduceYields(cityYields, Research),
    extra = researchCountedTwice(research, cityYields);

  return extra > 0 ? extra : undefined;
};

/**
 * `true` when `city` adds no research this turn, though its yields show some: in disorder, or under Anarchy
 *  (civ1-science's research rule skips it, and nothing takes the Research out of the yields the page is sent, #1680).
 *  `undefined` otherwise, so most cities send nothing.
 */
export const addsNoResearch = (city: City): true | undefined =>
  addsResearch(city, city.yields()) ? undefined : true;

/**
 * Which advances, by name, `playerResearch`'s cities' `extraResearch` counts toward, `undefined` when none: the one being
 *  researched, or those offered while it's choosing, as the research costs are (`researchCosts`).
 */
export const extraResearchFor = (
  playerResearch: PlayerResearch
): string[] | undefined => {
  if (!chieftainPerson(playerResearch)) {
    return undefined;
  }

  const researching = playerResearch.researching(),
    advances = (
      researching === null ? playerResearch.offered() : [researching]
    ).filter((AdvanceType: typeof Advance): boolean =>
      doublesResearchToward(playerResearch, AdvanceType)
    );

  return advances.length > 0
    ? advances.map((AdvanceType: typeof Advance): string => AdvanceType.name)
    : undefined;
};

export const extraResearchData = (): AdditionalData[] => [
  new AdditionalData(City, 'extraResearch', extraResearch),
  new AdditionalData(City, 'addsNoResearch', addsNoResearch),
  new AdditionalData(PlayerResearch, 'extraResearchFor', extraResearchFor),
];

export default extraResearchData;
