import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Advance from '@civ-clone/core-science/Advance';
import { Anarchy } from '@civ-clone/civ2-government/Governments';
import City from '@civ-clone/core-city/City';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import { Research } from '@civ-clone/civ2-science/Yields';
import governedBy from '@civ-clone/base-government-change/lib/governedBy';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { reduceYields } from '@civ-clone/core-yield/lib/reduceYields';
import { researchMultiplier } from '@civ-clone/civ2-science/lib/researchMultiplier';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';

// What the research estimates need of civ2-science beyond the yields (#2440), as its own rule asks, so they can't drift
//  from it: what its `ResearchMultiplier` rules add (a person's research on Chieftain counts twice toward an advance
//  someone has already discovered), and which cities add nothing.

// The advances a player's estimates are for: the one being researched, or those offered while they choose, as the
//  research costs are (`researchCosts`).
const estimated = (playerResearch: PlayerResearch): (typeof Advance)[] => {
  const researching = playerResearch.researching();

  return researching === null ? playerResearch.offered() : [researching];
};

const multiplied = (
  playerResearch: PlayerResearch,
  AdvanceType: typeof Advance
): number =>
  researchMultiplier(ruleRegistryInstance, playerResearch, AdvanceType);

/**
 * `true` when `city` adds no research this turn, though its yields show some: under Anarchy, which civ2-science's
 *  research rule skips (`city/process-yield/add-research`), so the research estimates leave it out (#1767). A city in
 *  disorder adds its research, as in Civ2. `undefined` otherwise, so most cities send nothing.
 */
export const addsNoResearch = (city: City): true | undefined =>
  governedBy(city.player(), [Anarchy], playerGovernmentRegistryInstance)
    ? true
    : undefined;

/** The research `city` adds beyond its yields toward the advances in `extraResearchFor`, `undefined` for none. */
export const extraResearch = (city: City): number | undefined => {
  if (addsNoResearch(city)) {
    return undefined;
  }

  const playerResearch = playerResearchRegistryInstance.getByPlayer(
      city.player()
    ),
    most = Math.max(
      1,
      ...estimated(playerResearch).map((AdvanceType) =>
        multiplied(playerResearch, AdvanceType)
      )
    );

  if (most === 1) {
    return undefined;
  }

  const [research = 0] = reduceYields(city.yields(), Research),
    extra = research * (most - 1);

  return extra > 0 ? extra : undefined;
};

/** Which advances, by name, `playerResearch`'s cities' `extraResearch` counts toward, `undefined` when none. */
export const extraResearchFor = (
  playerResearch: PlayerResearch
): string[] | undefined => {
  const advances = estimated(playerResearch).filter(
    (AdvanceType) => multiplied(playerResearch, AdvanceType) > 1
  );

  return advances.length > 0
    ? advances.map((AdvanceType): string => AdvanceType.name)
    : undefined;
};

export const extraResearchData = (): AdditionalData[] => [
  new AdditionalData(City, 'extraResearch', extraResearch),
  new AdditionalData(City, 'addsNoResearch', addsNoResearch),
  new AdditionalData(PlayerResearch, 'extraResearchFor', extraResearchFor),
];

export default extraResearchData;
