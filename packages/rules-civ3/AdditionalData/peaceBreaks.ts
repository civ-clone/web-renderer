import Accept from '@civ-clone/core-diplomacy/Proposal/Accept';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import JoinWar from '@civ-clone/library-diplomacy/Proposals/JoinWar';
import JoinWarWithGift from '@civ-clone/library-diplomacy/Proposals/JoinWarWithGift';
import OfferPeace from '@civ-clone/library-diplomacy/Proposals/OfferPeace';
import OfferPeaceWithGift from '@civ-clone/library-diplomacy/Proposals/OfferPeaceWithGift';
import { agreements } from '@civ-clone/core-agreement/Agreement';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import desertedBy from '@civ-clone/civ3/diplomacy/lib/desertedBy';

// What a leader puts that is peace with them too, if it's agreed to.
const MAKE_PEACE = [JoinWar, JoinWarWithGift, OfferPeace, OfferPeaceWithGift];

/**
 * Whom whoever agrees to a leader's peace breaks an agreement with by it, by civilization, for their answer to say. That's
 *  the one a call for help is against, too, where anything is agreed with them: going to war on them ends it.
 */
export const peaceBreaks = (): AdditionalData =>
  new AdditionalData(Accept, 'breaks', (answer: Accept): string[] => {
    const proposal = answer.proposal(),
      us = answer.by();

    if (!MAKE_PEACE.some((Peace) => proposal instanceof Peace)) {
      return [];
    }

    const broken = new Set(desertedBy(defaultGame, us, proposal.by()));

    if (
      proposal instanceof JoinWar &&
      defaultGame.extension(agreements).getByPlayers(us, proposal.against())
        .length > 0
    ) {
      broken.add(proposal.against());
    }

    return [...broken].map(
      (player) => player.civilization().sourceClass().name
    );
  });

export default peaceBreaks;
