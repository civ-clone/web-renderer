// What diplomats and spies can be sent to do (Civilization III's `espionage`): what the player's window is told, and what
//  it asks for.

import {
  Agent,
  Caution,
  MissionName,
  cautions,
  missionEntry,
  missionTable,
} from '@civ-clone/civ3/espionage/lib/missions';
import sendAgent, {
  MissionOutcome,
  agentAgainst,
  chanceOfSuccess,
  citiesFor,
} from '@civ-clone/civ3/espionage/lib/orders';
import {
  Notification,
  NotificationContext,
} from '@civ-clone/ui-worker-client/workerRules';
import { ActionHandler } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import { Gold } from '@civ-clone/civ3/city/Yields';
import Player from '@civ-clone/core-player/Player';
import SendAgent from '@civ-clone/civ3/espionage/PlayerActions/SendAgent';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import missionPrice from '@civ-clone/civ3/espionage/lib/price';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { watchFor } from '@civ-clone/civ3/espionage/lib/agents';

/** One way a mission can be done: how carefully, for how much, and its chance in percent, where that's known. */
export type ToldOption = {
  caution: Caution;
  gold: number;
  chance: number | null;
};

export type ToldMission = {
  name: MissionName;
  /** The city it's done in, where that's picked. The rest are done in the capital, which the player may not have seen. */
  city: { id: string; name: string; civilization: string } | null;
  options: ToldOption[];
};

/** Another civilization, as the player's agents see it. */
export type ToldRival = {
  id: string;
  civilization: string;
  agent: Agent | null;
  /** Whether they're looking out for another spy of the player's. */
  isWatching: boolean;
  missions: ToldMission[];
};

export type ToldAgents = {
  rivals: ToldRival[];
  gold: number;
  /** Whether an order of theirs would be heard now. */
  isOnTurn: boolean;
};

/** Everybody `player` can have something done against, and what, as the rules have it now. */
export const agentsTold = (player: Player, isOnTurn: boolean): ToldAgents => ({
  gold: defaultGame.playerTreasuries.getByPlayerAndType(player, Gold).value(),
  isOnTurn,
  rivals: rivalsTold(player),
});

const rivalsTold = (player: Player): ToldRival[] =>
  player
    .actions()
    .filter((action) => action instanceof SendAgent)
    .map((action): ToldRival => {
      const rival = action.value() as Player;

      return {
        id: rival.id(),
        civilization: typeNameOf(rival.civilization().sourceClass()),
        agent: agentAgainst(player, rival, defaultGame),
        isWatching: watchFor(player, rival, defaultGame) !== null,
        missions: missionTable.flatMap((mission) =>
          citiesFor(mission, player, rival, defaultGame).map((city) => ({
            name: mission.name,
            city: mission.inCity
              ? {
                  id: city.id(),
                  name: city.name(),
                  civilization: typeNameOf(
                    city.originalPlayer().civilization().sourceClass()
                  ),
                }
              : null,
            options: (mission.risky ? cautions : cautions.slice(0, 1)).map(
              (caution) => ({
                caution,
                gold: missionPrice(mission, city, player, caution, defaultGame),
                chance: chanceOfSuccess(
                  mission,
                  player,
                  rival,
                  caution,
                  defaultGame
                ),
              })
            ),
          }))
        ),
      };
    });

/** The rules check all of it again, as the page may be anybody's. */
export const handleSendAgent: ActionHandler<SendAgent> = async (
  ctx,
  action,
  playerAction
) => {
  const player = ctx.player(),
    rival = playerAction.value() as Player,
    mission = missionEntry(action.mission),
    city =
      mission &&
      citiesFor(mission, player, rival, defaultGame).find(
        (city) => !mission.inCity || city.id() === action.city
      );

  // Nobody pays more than they were told it costs.
  if (
    !mission ||
    !city ||
    !cautions.includes(action.caution) ||
    !(
      missionPrice(mission, city, player, action.caution, defaultGame) <=
      action.gold
    )
  ) {
    defaultGame.engine.emit('player:agent-not-sent', player, rival);

    return false;
  }

  // Gold, advances and who they have an embassy with may all have changed: what has is sent.
  const before = ctx.patches.playerState(true),
    outcome = sendAgent(
      player,
      mission.name,
      city,
      action.caution,
      defaultGame
    );

  ctx.patches.playerStateChanged(before, true);

  if (outcome === null) {
    defaultGame.engine.emit('player:agent-not-sent', player, rival);
  }

  // What the unit they have in hand can bombard changes with the units its player now knows of.
  if (outcome?.mission === 'steal-plans' && outcome.succeeded) {
    ctx.patches.unit(ctx.actions.unitWithActions);
  }

  // Opened for them as a Diplomat's investigation is.
  if (outcome?.mission === 'investigate' && outcome.succeeded) {
    defaultGame.engine.emit('city:investigated', city, ctx.player());
  }

  return false;
};

/** That an order came to nothing, and cost nothing, as things had changed since it could be given. */
export const agentNotSentNotice = (
  ctx: NotificationContext,
  player: Player,
  rival: Player
): Notification | null =>
  ctx.view.owns(player)
    ? new Notification('Civ3.agent.ours.not-sent', { rival }, true)
    : null;

/** How a mission went, to whoever sent the agent, and to whoever it was sent against where they know of it. */
export const agentNotice = (
  ctx: NotificationContext,
  player: Player,
  rival: Player,
  { advance, caught, city, mission, succeeded }: MissionOutcome
): Notification | null => {
  if (ctx.view.owns(player)) {
    // The city opens instead, and one that comes over says so itself.
    return mission === 'investigate' || (mission === 'propaganda' && succeeded)
      ? null
      : new Notification(
          `Civ3.agent.ours.${
            caught
              ? mission === 'plant-spy'
                ? 'plant-spy-caught'
                : 'caught'
              : succeeded
              ? mission
              : mission === 'expose-spy' || mission === 'propaganda'
              ? `${mission}-failed`
              : 'failed'
          }`,
          {
            // A capital they may not have seen isn't theirs to know of.
            ...(missionEntry(mission)?.inCity ? { city } : {}),
            rival,
            ...(advance === undefined
              ? {}
              : { advance: { _: typeNameOf(advance) } }),
          },
          !caught
        );
  }

  if (!ctx.view.owns(rival)) {
    return null;
  }

  // A city that goes over says so itself.
  return caught
    ? new Notification('Civ3.agent.theirs.caught', { city, rival: player })
    : succeeded && (mission === 'embassy' || mission === 'expose-spy')
    ? new Notification(
        `Civ3.agent.theirs.${mission}`,
        { city, rival: player },
        true
      )
    : null;
};
