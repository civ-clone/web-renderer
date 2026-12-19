import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import type { PutOffer } from './offerText';
import Transport from '../Transport';

// Whole deals between two people (#2133), which a game's plugin puts together in a window of its own and has sent as any
//  other offer is (#1835). The page has the rest: where one is started from, answered, withdrawn and told of.

/** What the plugin's window is given. Whatever it does, once, the window is its own to close. */
export type OfferDealContext = {
  /** Who it's with, by their civilization's class. */
  civilization: string;
  /** Theirs, to be answered, or null where the player is starting one, or changing their own. */
  offer: PutOffer | null;
  transport: Transport;
  /**
   * Sends what is `put`, as the plugin's worker part reads it (`Contribution.offers`). Theirs, if there is one, is declined
   *  once this has been sent. Nothing is heard out of turn, so ask the worker part first (`isOnTurn`).
   */
  send: (put: unknown) => void;
  /** Accepts or declines theirs. */
  answer: (accept: boolean) => void;
};

export type OfferDeals = {
  /** What's on a deal, as its sender gives it, to go in a sentence: "50 gold for Bronze Working". As text, not HTML. */
  words: (deal: unknown) => string;
  open: (context: OfferDealContext) => Opened;
};

export const offerDeals = new Registry<OfferDeals>(
  'offered deals',
  ({ open, words }, name): void => {
    if (typeof open !== 'function' || typeof words !== 'function') {
      throw new TypeError(
        `${name} must have a window for a deal, and words for what is on one.`
      );
    }

    if (offerDeals.entries().length > 0) {
      throw new TypeError(`${name} can't have deals offered: another does.`);
    }
  }
);

/** Has a game's plugin put together the deals people offer each other. Gone when the game is left. */
export const registerOfferDeals = (
  scope: GameScope,
  name: string,
  deals: OfferDeals
): void => {
  scope.register(offerDeals, name, deals);
};

export default offerDeals;
