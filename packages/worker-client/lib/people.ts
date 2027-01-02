// The players people play, as the rules need to know them (#1835): which seats are
//  people's, and which of those the computer is minding while their player is away. Only the worker knows either, so it
//  tells the rules, with rules of its own.

import AIClient from '@civ-clone/core-ai-client/AIClient';
import Action from '@civ-clone/core-player/Rules/Action';
import { ClientRegistry } from '@civ-clone/core-client/ClientRegistry';
import Criterion from '@civ-clone/core-rule/Criterion';
import Effect from '@civ-clone/core-rule/Effect';
import { InteractionRegistry } from '@civ-clone/core-diplomacy/InteractionRegistry';
import MayNegotiate from '@civ-clone/library-diplomacy/Rules/Player/MayNegotiate';
import MayOffer from '@civ-clone/base-diplomacy/Rules/MayOffer';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import { currentWorkerRules } from '../workerRules';
import { offersPutTo } from '@civ-clone/base-diplomacy/lib/offers';
import AnswerOffer, { putTo } from './AnswerOffer';

const minded: WeakSet<Player> = new WeakSet();

/** Says whether the computer is minding `player`'s seat: its player has gone, and may be back. */
export const setMinded = (player: Player, away: boolean): void => {
  if (away) {
    minded.add(player);
  } else {
    minded.delete(player);
  }
};

/** Whether the computer is minding `player`'s seat. Not so of one whose player has it play their turns. */
export const isMinded = (player: Player): boolean => minded.has(player);

/** Whether `player`'s seat is a person's, whoever is playing it just now. One with no client is nobody's. */
export const isPersonsSeat = (
  player: Player,
  clients: Pick<ClientRegistry, 'getBy'>
): boolean => {
  const [client] = clients.getBy('player', player);

  return client !== undefined && !(client instanceof AIClient);
};

const prefix = 'web-renderer:people',
  inGame = `${prefix}/may-offer`;

/**
 * Has `rules` go by which seats are people's, once however often it's called. For every game, with one person or more: the
 *  rule sets would let anybody who has met another make them an offer.
 *
 * - Only people are sent offers: by each other, and by a computer player whose rules have it come to them (Civ4's).
 * - No meeting between two people's seats, as a meeting is a computer player's script, nor one with a seat the computer is
 *   minding, as it makes no agreement for its player.
 * - Each offer put to a player is theirs to answer, among their actions.
 */
export const registerPeopleRules = ({
  clients,
  interactions,
  rules,
}: {
  clients: Pick<ClientRegistry, 'getBy'>;
  interactions: InteractionRegistry;
  rules: RuleRegistry;
}): void => {
  if (rules.getById(inGame) !== null) {
    return;
  }

  const isPersons = (player: Player): boolean => isPersonsSeat(player, clients),
    // A computer player's leader comes to a person only where the rules have them do so, and to nobody whose seat the
    //  computer is minding, as there's nobody there to answer.
    isHeard = (player: Player, other: Player): boolean =>
      isPersons(other) &&
      (isPersons(player) ||
        (currentWorkerRules()?.offerSaid !== undefined && !isMinded(other))),
    bothPeoples = (player: Player, other: Player): boolean =>
      isPersonsSeat(player, clients) && isPersonsSeat(other, clients);

  rules.register(
    new MayOffer(inGame, new Effect(isHeard)),
    new MayNegotiate(
      `${prefix}/may-negotiate`,
      new Criterion(
        (player: Player, other: Player): boolean =>
          isMinded(player) || isMinded(other) || bothPeoples(player, other)
      ),
      new Effect((): boolean => false)
    ),
    new Action(
      `${prefix}/answer-offer`,
      new Effect((player: Player): PlayerAction[] =>
        offersPutTo({ interactionRegistry: interactions }, player).map(
          (offer) => new AnswerOffer(player, putTo(offer))
        )
      )
    )
  );
};

export default registerPeopleRules;
