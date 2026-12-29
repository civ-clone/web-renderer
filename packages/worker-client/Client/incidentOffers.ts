// A chance to answer an incident (M2d part 2, #1007), under rules that give one (Civ2's: an espionage incident under a
//  treaty, `WorkerRules.incidentOffer`): the victim is asked whether to go to war, or to end the alliance, letting it
//  pass first, as that changes nothing. While automation plays the player's turns, the offer is let pass, as no
//  computer player is ever made one.
//
// Asked once the move that made the incident is over, and only if the offer is still open then: a city incited at the
//  plain price makes the offer and a war straight after, which answers it. The rules keep one offer for each pair, so
//  a second incident while the first is being asked isn't asked again. The rules keep the offer until it is answered,
//  so those still open are asked at each hand-over too (`WorkerRules.incidentOffer.open`): one open when the game was
//  saved is asked after a load (#1084), or let pass at the start of a turn automation plays. A war or a treaty between
//  the two answers it, as the rules say.

import {
  ChoiceMeta,
  DataForChoiceMeta,
} from '@civ-clone/core-client/ChoiceMeta';
import Engine from '@civ-clone/core-engine/Engine';
import Player from '@civ-clone/core-player/Player';
import { ClientContext, Disposer } from './ClientContext';
import Talks from './Talks';
import { currentWorkerRules } from '../workerRules';

declare global {
  interface ChoiceMetaDataMap {
    // Whether to go to war over an incident.
    'diplomacy.incident-offer': boolean;
    // Whether to end an alliance over an incident.
    'diplomacy.incident-offer-alliance': boolean;
  }
}

type IncidentOfferKey =
  | 'diplomacy.incident-offer'
  | 'diplomacy.incident-offer-alliance';

export type IncidentOfferContext = Pick<
  ClientContext,
  'view' | 'automation' | 'patches'
> & {
  // The talks, whose hand-overs ask again the offers still open.
  talks: Pick<Talks, 'onHandOver'>;
  // The client's own `chooseFromList`, which asks the player.
  choose: (
    meta: ChoiceMeta<IncidentOfferKey>
  ) => Promise<DataForChoiceMeta<ChoiceMeta<IncidentOfferKey>>>;
};

export const registerIncidentOffers = (
  engine: Pick<Engine, 'on' | 'off'>,
  ctx: IncidentOfferContext
): Disposer => {
  const rules = currentWorkerRules()?.incidentOffer;

  if (!rules) {
    return () => {};
  }

  // The pairs being asked, by their players' ids.
  const asking = new Set<string>();

  const ask = ({
    perpetrator,
    victim,
    alliance,
  }: {
    perpetrator: Player;
    victim: Player;
    alliance: boolean;
  }): void => {
    const pair = `${perpetrator.id()} ${victim.id()}`;

    if (asking.has(pair)) {
      return;
    }

    asking.add(pair);

    // After the move that made it: whatever else the move does has been done by then.
    Promise.resolve()
      .then(async (): Promise<void> => {
        if (!rules.pending(perpetrator, victim)) {
          return;
        }

        // Or stands in for a player who is waited for (#2128), whose answer the one who moved would wait on.
        if (ctx.automation.answers) {
          rules.decline(perpetrator, victim);

          return;
        }

        const accepted = await ctx.choose(
          new ChoiceMeta(
            [false, true],
            alliance
              ? 'diplomacy.incident-offer-alliance'
              : 'diplomacy.incident-offer',
            { player: perpetrator } as any
          )
        );

        // Answered by the rules while it was being asked (a war, a treaty): nothing left to answer.
        if (!rules.pending(perpetrator, victim)) {
          return;
        }

        // They went while it was asked, and it was answered for them: let pass, whatever that answer was.
        if (accepted === true && !ctx.automation.answers) {
          rules.accept(perpetrator, victim);
        } else {
          rules.decline(perpetrator, victim);
        }

        ctx.patches.player();
        ctx.patches.flush();
      })
      .catch((error) => console.error(error))
      .finally(() => asking.delete(pair));
  };

  const listener = (...args: unknown[]): void => {
    const offer = rules.offer(...args);

    if (offer === null || !ctx.view.owns(offer.victim)) {
      return;
    }

    ask(offer);
  };

  engine.on(rules.event, listener);

  const handOvers = ctx.talks.onHandOver((player: Player): void =>
    (rules.open?.(player) ?? []).forEach(ask)
  );

  return (): void => {
    engine.off(rules.event, listener);
    handOvers();
  };
};

export default registerIncidentOffers;
