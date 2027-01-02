import DataObject from '@civ-clone/core-data-object/DataObject';
import type { Keyed } from '../Client/refs';
import Offer from '@civ-clone/base-diplomacy/Offer';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import Term from '@civ-clone/core-deal/Term';
import { contributedDealTold, plainData } from '../contributions';
import { currentWorkerRules } from '../workerRules';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

/** The kinds of term `offer` has, by name, each once: a treaty is signed by both, and is one thing offered. */
export const kindsOf = (offer: Offer): string[] => [
  ...new Set(
    offer
      .deal()
      .terms()
      .map((term: Term) => typeNameOf(term.sourceClass()))
  ),
];

// Those the rules have failed to say anything of, which is reported once each.
const unsaid: WeakSet<Offer> = new WeakSet();

/**
 * An offer as the player it's put to is sent it: who it's from and what it names, and nothing else of either. It has the
 *  offer's own id, for the answer to name.
 */
export class PutOffer extends DataObject implements Keyed {
  #offer: Offer;

  constructor(offer: Offer) {
    super();

    this.#offer = offer;
    this.addKey('civilization', 'deal', 'kinds');

    if (this.said() !== null) {
      this.addKey('said');
    }
  }

  override id(): string {
    return this.#offer.id();
  }

  actionKey(): string {
    const said = this.said();

    return [
      this.id(),
      JSON.stringify(this.deal()),
      ...(said === null ? [] : [JSON.stringify(said)]),
    ].join(' ');
  }

  civilization(): string {
    return typeNameOf(this.#offer.by().civilization().sourceClass());
  }

  /** What a plugin says is on it, where it's more than a treaty (`Contribution.offers`). */
  deal() {
    return contributedDealTold(this.#offer, this.#offer.to());
  }

  kinds(): string[] {
    return kindsOf(this.#offer);
  }

  /** What the rules say of it besides (`WorkerRules.offerSaid`): sent only where there's something. */
  said() {
    try {
      return plainData(currentWorkerRules()?.offerSaid?.(this.#offer) ?? null);
    } catch (error) {
      if (!unsaid.has(this.#offer)) {
        unsaid.add(this.#offer);
        console.error("The rules couldn't say why an offer was made:", error);
      }

      return null;
    }
  }

  offer(): Offer {
    return this.#offer;
  }
}

const put: WeakMap<Offer, PutOffer> = new WeakMap();

/** The same one each time it's asked for, so the player's actions are the same until something changes. */
export const putTo = (offer: Offer): PutOffer => {
  if (!put.has(offer)) {
    put.set(offer, new PutOffer(offer));
  }

  return put.get(offer)!;
};

/** Accepting or declining an offer put to the player (#1835). It doesn't hold up the turn: left alone, it lapses. */
export class AnswerOffer extends PlayerAction<PutOffer> {}

export default AnswerOffer;
