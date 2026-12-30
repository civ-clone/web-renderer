import {
  CampaignPlace,
  campaignText,
  chapterAfter,
  chapterText,
  findChapter,
  goToCampaign,
  inParagraphs,
  keepChapterWon,
} from './campaigns';
import { GameOverDetails } from '@civ-clone/ui-protocol/reports';
import { enterHallOfFame, hallOfFameEntry } from './hallOfFame';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { returnToMainMenu } from './mainMenu';
import { tell } from './messages';

/**
 * Says how a campaign's chapter ended, in the campaign's own words, in place of how a game ended: won, where the person
 *  here won the game, which is kept, with the way on to the next; or lost, with the way to try again. Either way there
 *  is the campaign to go back to. `leaving` is called before the page leaves the game.
 *
 * Null, with nothing opened, for a game that is no chapter of a campaign there is here (`setCampaigns`), and for an
 *  ending that isn't the game's own: the others' game going on or ending after ours has, or a defeat in a game kept
 *  playing after it was over.
 */
export const openChapterEnding = (
  details: GameOverDetails,
  { leaving }: { leaving: () => void }
): Opened | null => {
  const found = findChapter(details.campaign?.id, details.campaign?.chapter),
    won = details.winner?.you === true;

  if (
    found === null ||
    details.goesOn === true ||
    details.afterYours === true ||
    (details.scoringComplete && !won)
  ) {
    return null;
  }

  const { campaign, chapter } = found,
    next = won ? chapterAfter(campaign, chapter) : null,
    finished = won && next === null,
    name = campaignText(campaign, 'name'),
    said = inParagraphs(chapterText(campaign, chapter, won ? 'won' : 'lost')),
    goTo = (place: CampaignPlace) => (): void => {
      leaving();
      goToCampaign(place);
      returnToMainMenu();
    };

  if (won) {
    keepChapterWon(campaign, chapter);
  }

  // Its score is as good as any other game's.
  const entry = hallOfFameEntry(details, Date.now());

  if (entry !== null) {
    enterHallOfFame(entry);
  }

  return tell({
    title: chapterText(campaign, chapter, 'title'),
    text: [
      ...(said.length > 0
        ? said
        : [plainText(won ? 'Campaigns.won-body' : 'Campaigns.lost-body')]),
      ...(finished
        ? [plainText('Campaigns.finished', { campaign: name })]
        : []),
    ],
    // Read before it's left, and there is no game behind it to go back to.
    mustAnswer: true,
    modal: true,
    // Each by choosing it: a key pressed for the turn that ended the game mustn't leave this unread.
    answers: [
      ...(finished
        ? []
        : [
            {
              label: plainText(
                won ? 'Campaigns.next-chapter' : 'Campaigns.try-again'
              ),
              does: goTo({
                id: campaign.id,
                chapter: (next ?? chapter).id,
              }),
              onlyChosen: true,
            },
          ]),
      {
        label: plainText('Campaigns.campaign'),
        does: goTo({ id: campaign.id }),
        onlyChosen: true,
      },
    ],
    story: {
      topic: `campaign/${campaign.id}/${chapter.id}/${won ? 'won' : 'lost'}`,
      kicker: plainText(won ? 'Campaigns.won' : 'Campaigns.lost'),
      ...(details.score === null
        ? {}
        : {
            facts: [
              {
                label: plainText('Campaigns.score'),
                value: details.score.total.toLocaleString(),
              },
            ],
          }),
    },
  });
};

export default openChapterEnding;
