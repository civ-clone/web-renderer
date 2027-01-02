import {
  CampaignChapter,
  CampaignDescription,
} from '@civ-clone/ui-protocol/lib/campaign';
import {
  MainMenuExtra,
  canOpenNewGame,
  mainMenuFinished,
  onNewGameWay,
} from '@civ-clone/ui-client/lib/mainMenu';
import {
  campaignText,
  chapterStates,
  chapterText,
  chaptersWon,
  inParagraphs,
  takeCampaignPlace,
} from '@civ-clone/ui-client/lib/campaigns';
import { civilizationName, leaderName } from '@civ-clone/ui-client/lib/names';
import { FinishedHandler } from './newGame';
import Transport from '@civ-clone/ui-client/Transport';
import { askScenarios, everyScenario } from '../lib/scenarios';
import { gameFailed } from '../lib/pluginSets';
import { openChoice } from '@civ-clone/ui-client/lib/choiceList';
import fetchStoryPictures from '@civ-clone/ui-client/lib/storyPictures';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { playScenario } from './scenarios';
import { playableCampaigns } from '../lib/campaigns';
import { t } from 'i18next';
import { tell } from '@civ-clone/ui-client/lib/messages';

// Campaigns, from the main menu: which campaign, then the campaign itself, its introduction and its chapters, those won,
//  the next and those still locked. A chapter's briefing comes next, then the difficulty level as for any scenario, and
//  its game starts, as the person the chapter is played as. How it ends is `client/lib/chapterEnding.ts`'s to say, which
//  has the menu open the campaign or a chapter again (`followCampaigns`). Not offered yet: the page adds it only where
//  its address asks (`campaignsAsked`).

/** A chapter's briefing: when and where it is, who it is played as, and what's to be done, before its game starts. */
export const openChapter = (
  transport: Transport,
  campaign: CampaignDescription,
  chapter: CampaignChapter,
  onFinished?: FinishedHandler
): void => {
  // Who it is played as, and that the scenario is here, are the worker's to say.
  askScenarios(transport)
    .then((answer) => {
      const choice = everyScenario(answer).find(({ id }) => id === chapter.set),
        seat = choice?.scenario.seats.find(
          ({ civilization }) => civilization === chapter.seat
        );

      if (choice === undefined || seat === undefined) {
        throw new Error(plainText('Campaigns.no-scenario'));
      }

      const name = civilizationName(seat.civilization),
        when = chapterText(campaign, chapter, 'when');

      tell({
        title: chapterText(campaign, chapter, 'title'),
        text: inParagraphs(chapterText(campaign, chapter, 'briefing')),
        modal: true,
        answers: [
          {
            label: plainText('Campaigns.play'),
            does: () =>
              playScenario(
                transport,
                answer,
                choice,
                chapter.seat,
                onFinished,
                { id: campaign.id, chapter: chapter.id }
              ),
          },
          {
            label: plainText('Campaigns.back'),
            cancel: true,
            does: () => openCampaign(transport, campaign, onFinished),
          },
        ],
        story: {
          topic: `campaign/${campaign.id}/${chapter.id}/briefing`,
          kicker: campaignText(campaign, 'name'),
          facts: [
            ...(when === ''
              ? []
              : [{ label: plainText('Campaigns.when'), value: when }]),
            {
              label: plainText('Campaigns.play-as'),
              value:
                seat.leader === undefined
                  ? name
                  : plainText('Scenarios.seat', {
                      civilization: name,
                      leader: leaderName(seat.leader),
                    }),
            },
          ],
        },
      });
    })
    // Not answered, the player has been told (#580); anything else is said.
    .catch(gameFailed);
};

// The pictures of the briefings there are to open from here, the next one's first.
const fetchBriefings = (campaign: CampaignDescription): void => {
  const topicOf = ({ chapter }: { chapter: CampaignChapter }): string =>
      `campaign/${campaign.id}/${chapter.id}/briefing`,
    states = chapterStates(campaign);

  fetchStoryPictures(
    states.filter(({ state }) => state === 'next').map(topicOf),
    { soon: true }
  );
  fetchStoryPictures(
    states.filter(({ state }) => state === 'done').map(topicOf)
  );
};

/** A campaign: what it's about, and its chapters, each to play or to play again but those still locked. */
export const openCampaign = (
  transport: Transport,
  campaign: CampaignDescription,
  onFinished?: FinishedHandler
): void => {
  const states = chapterStates(campaign),
    next = states.find(({ state }) => state === 'next')?.chapter,
    introduction = inParagraphs(campaignText(campaign, 'introduction'));

  fetchBriefings(campaign);

  tell({
    title: campaignText(campaign, 'name'),
    text:
      introduction.length > 0
        ? introduction
        : inParagraphs(campaignText(campaign, 'description')),
    modal: true,
    answers: [
      ...(next === undefined
        ? []
        : [
            {
              label: plainText('Campaigns.play-chapter', {
                chapter: chapterText(campaign, next, 'title'),
              }),
              does: () => openChapter(transport, campaign, next, onFinished),
            },
          ]),
      { label: t('Generic.close'), cancel: true },
    ],
    story: {
      topic: `campaign/${campaign.id}`,
      kicker: plainText('Campaigns.campaign'),
      choices: states.map(({ chapter, state }) => ({
        label: chapterText(campaign, chapter, 'title'),
        detail: chapterText(campaign, chapter, 'when'),
        state: state === 'next' ? 'open' : state,
        does: () => openChapter(transport, campaign, chapter, onFinished),
      })),
    },
  });
};

/** Campaigns: which there are to play, each with what it says of itself and how many of its chapters have been won. */
export const askCampaign = (
  transport: Transport,
  onFinished?: FinishedHandler
): void => {
  const campaigns = playableCampaigns();

  // None after all (a chapter's art gone since the menu was drawn): nothing to ask.
  if (campaigns.length === 0) {
    return;
  }

  campaigns.forEach((campaign) => {
    fetchStoryPictures([`campaign/${campaign.id}`], { soon: true });
    fetchBriefings(campaign);
  });

  openChoice(
    t('Campaigns.title'),
    campaigns.map((campaign) => {
      const name = campaignText(campaign, 'name'),
        description = campaignText(campaign, 'description');

      return {
        value: campaign.id,
        label: name,
        meta: description === '' ? null : description,
        facts: [
          {
            label: plainText('Campaigns.chapters-won'),
            value: plainText('Campaigns.progress', {
              won: chaptersWon(campaign).length,
              count: campaign.chapters.length,
            }),
          },
        ],
        primary: plainText('Campaigns.open', { campaign: name }),
      };
    }),
    (id) => {
      const campaign = campaigns.find((campaign) => campaign.id === id);

      if (campaign !== undefined) {
        openCampaign(transport, campaign, onFinished);
      }
    },
    {
      chosen: campaigns[0]!.id,
      modal: true,
      // A list of one is still shown, as a scenario's is: there is what it's about to read.
      autoChooseSingle: false,
      plainIntro: t('MandatorySelection.default-body'),
      plainLabel: ({ label, facts = [] }) =>
        plainText('Campaigns.line', {
          campaign: label,
          progress: facts[0]?.value ?? '',
        }),
    }
  );
};

/** Campaigns, as the main menu's item in either interface, with its key, while there is one to play here. */
export const campaignsMenuExtra = (
  transport: () => Transport
): MainMenuExtra => ({
  name: 'campaigns',
  label: () => t('Campaigns.menu'),
  hotkey: () => t('Campaigns.key'),
  shown: () => playableCampaigns().length > 0,
  action: (finished) => askCampaign(transport(), finished),
});

/**
 * Opens what a chapter's ending leads to, the next chapter, the same one again or the campaign, once the main menu is
 *  back to open it over. Returns what stops it.
 */
export const followCampaigns = (transport: () => Transport): (() => void) =>
  onNewGameWay((): void => {
    if (!canOpenNewGame()) {
      return;
    }

    const place = takeCampaignPlace(),
      campaign = playableCampaigns().find(({ id }) => id === place?.id),
      chapter = campaign?.chapters.find(({ id }) => id === place?.chapter);

    if (campaign === undefined) {
      return;
    }

    // Over the menu, which is being built.
    setTimeout((): void => {
      if (!canOpenNewGame()) {
        return;
      }

      if (chapter === undefined) {
        openCampaign(transport(), campaign, mainMenuFinished);
      } else {
        openChapter(transport(), campaign, chapter, mainMenuFinished);
      }
    }, 0);
  });

export default askCampaign;
