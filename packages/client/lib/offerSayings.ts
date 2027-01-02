import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import type { PutOffer } from './offerText';

// What a computer player's leader comes to the player with of its own accord, in a game whose rules have them do so: an
//  offer as another person's is (#1835), but with words of its own, and put to them as their turn starts.

/** What's said of one: as text, not HTML. */
export type OfferSaying = {
  /** Over the window it's asked in: "A visit from the Aztecs". */
  heading: string;
  /** In a few words, for the button that answers it: "The Aztecs demand 50 gold". */
  title: string;
  text: string[];
  accept: string;
  decline: string;
};

export const offerSayings = new Registry<
  (offer: PutOffer) => OfferSaying | null
>('words for an offer', (words, name): void => {
  if (typeof words !== 'function') {
    throw new TypeError(`${name} must be a function of an offer.`);
  }
});

/** Has a game word the offers its rules say something of (`WorkerRules.offerSaid`). Gone when the game is left. */
export const registerOfferSaying = (
  scope: GameScope,
  name: string,
  words: (offer: PutOffer) => OfferSaying | null
): void => {
  scope.register(offerSayings, name, words);
};

/** What's said of `offer`, or `null` for one that's only what's on it. */
export const sayingOf = (offer: PutOffer): OfferSaying | null => {
  if (offer.said === undefined || offer.said === null) {
    return null;
  }

  for (const [name, words] of offerSayings.entries()) {
    try {
      const saying = words(offer);

      if (saying !== null) {
        return saying;
      }
    } catch (error) {
      console.error(`${name} couldn't word an offer:`, error);
    }
  }

  return null;
};

export default offerSayings;
