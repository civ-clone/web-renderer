// What people may offer each other (#1835), as the page asks for it and is told of it: by the name of the kind of term,
//  and whether one may be offered is the rules' to say (`MayOffer`, `TermAvailable`).

import Deal from '@civ-clone/core-deal/Deal';
import Offer from '@civ-clone/base-diplomacy/Offer';
import { OfferKinds } from '@civ-clone/ui-protocol/reports';
import PeaceTerm from '@civ-clone/base-deal-term-peace/PeaceTerm';
import Player from '@civ-clone/core-player/Player';
import { RelationRegistries } from '../workerRules';
import { TermType } from '@civ-clone/core-deal/Term';
import { checkSide } from '@civ-clone/core-deal/settle';
import {
  contributedBreaks,
  contributedDealTold,
  offersDeals,
} from '../contributions';
import { kindsOf } from './AnswerOffer';
import {
  mayOffer,
  offersPutTo,
  standingOffer,
} from '@civ-clone/base-diplomacy/lib/offers';

// The treaties that can be offered as they are, both signing.
const treaties: TermType[] = [PeaceTerm];

/** The deal that offers `other` a treaty of the kind called `kind`, or `null` if there is none that can be offered. */
export const treatyOffered = (
  player: Player,
  other: Player,
  kind: unknown
): Deal | null => {
  const Treaty = treaties.find(({ name }) => name === kind);

  return Treaty === undefined
    ? null
    : new Deal(
        player,
        other,
        new Treaty(player, other),
        new Treaty(other, player)
      );
};

const described = (offer: Offer | null, player: Player): OfferKinds['made'] => {
  if (offer === null) {
    return null;
  }

  const deal = contributedDealTold(offer, player);

  return {
    id: offer.id(),
    kinds: kindsOf(offer),
    ...(deal === null ? {} : { deal }),
  };
};

/** What `player` may offer `other` now, and what stands between them either way, or `null` where they can offer nothing. */
export const offersTo = (
  player: Player,
  other: Player,
  { interactionRegistry, ruleRegistry, turn }: RelationRegistries,
  // Whether it's the player's turn: orders are only heard on it.
  canSend: boolean
): OfferKinds | null => {
  if (!mayOffer({ ruleRegistry }, player, other)) {
    return null;
  }

  const may = !canSend
      ? []
      : treaties
          .filter((Treaty) => {
            const deal = treatyOffered(player, other, Treaty.name)!;

            return (
              checkSide(
                deal,
                player,
                ruleRegistry,
                new Offer(deal, ruleRegistry, turn)
              ) === null
            );
          })
          .map(({ name }) => name),
    breaks = may
      .map((kind): [string, string[]] => [
        kind,
        contributedBreaks(treatyOffered(player, other, kind)!, player),
      ])
      .filter(([, broken]) => broken.length > 0);

  return {
    may,
    ...(breaks.length === 0 ? {} : { breaks: Object.fromEntries(breaks) }),
    ...(canSend && offersDeals() ? { deals: true } : {}),
    made: described(
      standingOffer({ interactionRegistry }, player, other),
      player
    ),
    put: described(
      offersPutTo({ interactionRegistry }, player).find(
        (offer) => offer.by() === other
      ) ?? null,
      player
    ),
  };
};
