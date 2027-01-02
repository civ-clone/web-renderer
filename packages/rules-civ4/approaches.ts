// What a leader's come to the person with, as their page is told it: why, and what's asked and given, for it to word.

import AdoptCivicTerm from '@civ-clone/civ4/approaches/terms/AdoptCivicTerm';
import AdvanceTerm from '@civ-clone/base-deal-term-advance/AdvanceTerm';
import Approach from '@civ-clone/civ4/approaches/Approach';
import type {
  ApproachItem,
  ApproachTold,
} from '@civ-clone/ui-protocol/approaches';
import ConvertTerm from '@civ-clone/civ4/approaches/terms/ConvertTerm';
import GoldTerm from '@civ-clone/base-deal-term-gold/GoldTerm';
import JoinWarTerm from '@civ-clone/civ4/approaches/terms/JoinWarTerm';
import Offer from '@civ-clone/base-diplomacy/Offer';
import Player from '@civ-clone/core-player/Player';
import StopTradingTerm from '@civ-clone/civ4/approaches/terms/StopTradingTerm';
import Term from '@civ-clone/core-deal/Term';
import { anarchyToAdopt } from '@civ-clone/civ4/civics/lib/revolution';
import { anarchyToConvert } from '@civ-clone/civ4/religion/lib/convert';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

const nationOf = (player: Player): string =>
  typeNameOf(player.civilization().sourceClass());

const itemOf = (term: Term): ApproachItem =>
  term instanceof AdvanceTerm
    ? { kind: 'advance', name: term.advance().name }
    : term instanceof GoldTerm
    ? { kind: 'gold', amount: term.amount() }
    : term instanceof AdoptCivicTerm
    ? {
        kind: 'civic',
        name: term.civic(),
        anarchy: anarchyToAdopt(term.from(), [term.civic()], defaultGame),
      }
    : term instanceof ConvertTerm
    ? {
        kind: 'religion',
        name: typeNameOf(term.religion().religion()),
        anarchy: anarchyToConvert(term.from(), defaultGame),
      }
    : term instanceof JoinWarTerm || term instanceof StopTradingTerm
    ? { kind: 'against', name: nationOf(term.against()) }
    : // A map, or open borders, which there's nothing more to say of.
      { kind: typeNameOf(term.sourceClass()) };

/** What the page is told of `offer` besides what's on it, or `null` for one that's no leader's own doing. */
export const approachTold = (offer: Offer): ApproachTold | null => {
  if (!(offer instanceof Approach)) {
    return null;
  }

  const from = (player: Player): ApproachItem[] =>
    offer.deal().terms(player).map(itemOf);

  return {
    why: offer.why(),
    gives: from(offer.by()),
    wants: from(offer.to()),
  };
};

export default approachTold;
