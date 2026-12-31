import {
  MAXIMUM_TURNS,
  MINIMUM_TURNS,
} from '@civ-clone/civ3/science/Rules/Research/time';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { researchTime } from '@civ-clone/civ3/science/ResearchTime';

/** The fewest and most turns the advance being researched can still take, or any the player chooses next. */
export const turnLimits = (
  research: PlayerResearch
): { least: number; most: number } => {
  const turns =
    research.researching() === null
      ? 0
      : defaultGame
          .extension(researchTime)
          .getByPlayer(research.player())
          .turns();

  return {
    least: Math.max(1, MINIMUM_TURNS - turns),
    most: Math.max(1, MAXIMUM_TURNS - turns),
  };
};

export const turnLimitsData = (): AdditionalData =>
  new AdditionalData(PlayerResearch, 'turnLimits', turnLimits);

export default turnLimitsData;
