import Accept from '@civ-clone/core-diplomacy/Proposal/Accept';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import JoinWar from '@civ-clone/library-diplomacy/Proposals/JoinWar';
import JoinWarWithGift from '@civ-clone/library-diplomacy/Proposals/JoinWarWithGift';
import OfferPeace from '@civ-clone/library-diplomacy/Proposals/OfferPeace';
import OfferPeaceWithGift from '@civ-clone/library-diplomacy/Proposals/OfferPeaceWithGift';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import desertedBy from '@civ-clone/civ3/diplomacy/lib/desertedBy';

// What a leader puts that is peace with them too, if it's agreed to.
const MAKE_PEACE = [JoinWar, JoinWarWithGift, OfferPeace, OfferPeaceWithGift];

/** Whom whoever agrees to a leader's peace breaks an agreement with by it, by civilization, for their answer to say. */
export const peaceBreaks = (): AdditionalData =>
  new AdditionalData(Accept, 'breaks', (answer: Accept): string[] => {
    const proposal = answer.proposal();

    return MAKE_PEACE.some((Peace) => proposal instanceof Peace)
      ? desertedBy(defaultGame, answer.by(), proposal.by()).map(
          (player) => player.civilization().sourceClass().name
        )
      : [];
  });

export default peaceBreaks;
