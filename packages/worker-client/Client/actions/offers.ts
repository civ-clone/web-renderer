// Offers to another person (#1835), sent, withdrawn and answered as the page asks: each checked here, as the page may be
//  somewhere else (#162), and done as soon as it's asked, with nothing waiting on the other player.

import {
  OfferRefused,
  answerOffer,
  makeOffer,
  offersOf,
  withdrawOffer,
} from '@civ-clone/base-diplomacy/lib/offers';
import { ActionContext, ActionHandler } from './ActionContext';
import AnswerOffer, { kindsOf } from '../../lib/AnswerOffer';
import { InteractionRegistry } from '@civ-clone/core-diplomacy/InteractionRegistry';
import Notification from '@civ-clone/ui-protocol/Notification';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Turn from '@civ-clone/core-turn-based-game/Turn';
import { contributedDeal, contributedDealTold } from '../../contributions';
import { talksWith } from './talks';
import { treatyOffered } from '../../lib/offers';

const dependenciesOf = (ctx: ActionContext) => ({
  interactionRegistry: ctx.interactions as InteractionRegistry,
  ruleRegistry: ctx.rules as RuleRegistry,
  turn: ctx.turn as Turn,
});

/**
 * Offers the civilization the page names a treaty of the kind it names, or the deal a plugin makes of what it `put`. Never
 *  ends the turn.
 */
export const handleMakeOffer = async (
  ctx: ActionContext,
  {
    civilization,
    kind,
    put,
  }: { civilization?: unknown; kind?: unknown; put?: unknown }
): Promise<boolean> => {
  const other = talksWith(ctx, civilization),
    deal =
      other === null
        ? null
        : put === undefined
        ? treatyOffered(ctx.player(), other, kind)
        : contributedDeal(put, ctx.player(), other);

  if (other === null || deal === null) {
    console.warn(
      `${
        put === undefined ? String(kind) : 'A deal'
      } can't be offered to ${String(civilization)}`
    );

    return false;
  }

  if (makeOffer(dependenciesOf(ctx), deal) instanceof OfferRefused) {
    // What the page was shown has changed since: said, rather than nothing happening.
    ctx.notifier.notify(new Notification('Offers.refused', { player: other }));
  }

  return false;
};

/** Takes back an offer of the player's own that still stands. One that doesn't is left as it is. */
export const handleWithdrawOffer = async (
  ctx: ActionContext,
  { id }: { id?: unknown }
): Promise<boolean> => {
  const offer = offersOf(dependenciesOf(ctx), ctx.player()).find(
    (offer) =>
      offer.id() === id && offer.by() === ctx.player() && offer.isStanding()
  );

  if (offer !== undefined) {
    withdrawOffer(dependenciesOf(ctx), offer);
  }

  return false;
};

/** Accepts or declines an offer put to the player: accepted only for a plain `true`, declined only for a plain `false`. */
export const handleAnswerOffer: ActionHandler<AnswerOffer> = async (
  ctx,
  { accept },
  playerAction
) => {
  if (typeof accept !== 'boolean') {
    console.warn('An offer is answered with true or false.');

    return false;
  }

  const offer = playerAction.value().offer(),
    outcome = await answerOffer(dependenciesOf(ctx), offer, accept);

  // What they asked for needs no telling. It's otherwise where the deal can no longer be made, or their Senate has them
  //  accept, whatever they say.
  if (accept ? outcome === 'lapsed' : outcome === 'accepted') {
    ctx.notifier.notify(
      new Notification(accept ? 'Offers.too-late' : 'Offers.bound', {
        player: offer.by(),
        deal: contributedDealTold(offer, ctx.player()),
        kinds: kindsOf(offer),
      })
    );
  }

  return false;
};
