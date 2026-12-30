import { StoryStyle, storyStyles } from './stories';

/**
 * How a UI package has its campaigns told: the default export of its `campaigns` part (`civ-clone.ui.campaigns`), a
 *  story style or several. Unlike a page part's they are there from the start, as a campaign is chosen before there is a
 *  game. Its topics are `campaign/<id>` (the campaign), and `campaign/<id>/<chapter>/briefing`, `/won` and `/lost`.
 */
export type CampaignLooks = StoryStyle | StoryStyle[];

/**
 * Takes in each UI package's looks for its campaigns, by the package's name, for as long as the page is open. One that
 *  isn't a style is said, and the rest are taken.
 */
export const useCampaignLooks = (looks: {
  [name: string]: CampaignLooks;
}): void =>
  Object.entries(looks).forEach(([name, given]) =>
    [given].flat().forEach((style, index) => {
      try {
        // No name a page part would give one of its own, which would be refused.
        storyStyles.register(`campaign:${name}:${index}`, style);
      } catch (error) {
        console.error(`${name}'s campaign can't be told its own way:`, error);
      }
    })
  );

export default useCampaignLooks;
