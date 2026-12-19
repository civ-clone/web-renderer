// Offers between people (#1835), as the player's turns go round: those sent to them are put to them as their turn starts,
//  and lapse as it ends if they haven't been answered; and what became of those they sent is told to them at the start of
//  the next turn they play themselves. Nothing here is asked with a prompt, or waited for.
//
// An offer is the game's (`base-diplomacy`'s `lib/offers`), so a save has it, and a page that comes back is sent it.

import Offer from '@civ-clone/base-diplomacy/Offer';
import Notification from '@civ-clone/ui-protocol/Notification';
import Player from '@civ-clone/core-player/Player';
import {
  endTurn,
  offersOf,
  startTurn,
  takeNews,
} from '@civ-clone/base-diplomacy/lib/offers';
import { ClientContext } from './ClientContext';
import { InteractionRegistry } from '@civ-clone/core-diplomacy/InteractionRegistry';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Turn from '@civ-clone/core-turn-based-game/Turn';
import { contributedDealTold } from '../contributions';
import { isMinded } from '../lib/people';
import { kindsOf } from '../lib/AnswerOffer';

export type OffersContext = Pick<
  ClientContext,
  // Whether the computer is playing the turns, read as each starts.
  'player' | 'automation' | 'notifier' | 'interactions' | 'rules' | 'turn'
>;

export class Offers {
  // Those the rules accepted for the player on turns the computer played for them, told at the next they play themselves.
  #bound: Offer[] = [];
  #context: OffersContext;

  constructor(context: OffersContext) {
    this.#context = context;
  }

  #dependencies() {
    return {
      interactionRegistry: this.#context.interactions as InteractionRegistry,
      ruleRegistry: this.#context.rules as RuleRegistry,
      turn: this.#context.turn as Turn,
    };
  }

  /**
   * `turn` played, with what's done before and after it: at once, as it would be without this, where nobody has offered
   *  the player anything or been offered anything by them. A fault here is reported, and the turn goes on.
   */
  aroundTurn<T>(turn: () => Promise<T>): Promise<T> {
    const player = this.#context.player();

    if (
      this.#bound.length === 0 &&
      offersOf(this.#dependencies(), player).length === 0
    ) {
      return turn();
    }

    return this.#start(player)
      .catch((error) => console.error(error))
      .then(turn)
      .finally((): void => {
        try {
          endTurn(this.#dependencies(), player);
        } catch (error) {
          console.error(error);
        }
      });
  }

  async #start(player: Player): Promise<void> {
    const dependencies = this.#dependencies(),
      waiting = offersOf(dependencies, player).filter(
        (offer) => offer.to() === player && offer.isStanding()
      );

    this.#bound.push(
      ...(await startTurn(dependencies, player, {
        isPlayed: !isMinded(player),
      }).catch((error): Offer[] => {
        // What was accepted for them all the same still has to be told.
        console.error(error);

        return waiting.filter((offer) => !offer.isStanding());
      }))
    );

    // Read after, as answering takes a moment in which they may have gone.
    if (this.#context.automation.enabled) {
      return;
    }

    this.#bound
      .splice(0)
      .forEach((offer) =>
        this.#tell(
          offer.outcome() === 'accepted' ? 'bound' : 'bound-lapsed',
          offer,
          offer.by()
        )
      );
    takeNews(dependencies, player).forEach((offer) =>
      this.#tell(offer.outcome()!, offer, offer.to())
    );
  }

  #tell(what: string, offer: Offer, other: Player): void {
    this.#context.notifier.notify(
      new Notification(
        `Offers.${what}`,
        {
          player: other,
          deal: contributedDealTold(offer, this.#context.player()),
          kinds: kindsOf(offer),
        },
        true
      )
    );
  }
}

export default Offers;
