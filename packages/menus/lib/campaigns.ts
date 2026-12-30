import { CampaignDescription } from '@civ-clone/ui-protocol/lib/campaign';
import { installedCampaigns } from '@civ-clone/ui-client/lib/campaigns';
import { playableScenarios } from './scenarios';

/**
 * The campaigns this page can play: those whose every chapter's scenario it can draw. The main menu offers Campaigns
 *  while there is one.
 */
export const playableCampaigns = (
  tilesets?: string[]
): CampaignDescription[] => {
  const sets = playableScenarios(tilesets).map(({ id }) => id);

  return installedCampaigns().filter(({ chapters }) =>
    chapters.every(({ set }) => sets.includes(set))
  );
};

export default playableCampaigns;
