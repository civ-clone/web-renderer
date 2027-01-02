// Whether a revolution would leave a player anything to choose (#2353), for a scenario's game, where there may be
//  nothing: a scenario that starts its powers as Despots, with Monarchy still to learn, has only Despotism to come
//  back to, so a revolution there is a spell of Anarchy for nothing. Read from the game's own governments and the
//  rule set's revolution, so nothing here knows which rules or scenario it is.
//
// Only a scenario's game is read this way. A game of Civilization offers a revolution from its first turn, as it
//  always has.

import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { isScenarioGame } from './scenarioGame';
import { governmentOf } from './governmentOf';
import playerStandIn from './playerStandIn';
import { revolutionTerms } from '@civ-clone/base-government-change/lib/terms';

/**
 * Whether `player` could change to a government now: one open to them that isn't the one they have, nor the one
 *  between two (Anarchy), which nobody chooses.
 */
export const hasGovernmentToChoose = (
  player: Player,
  game: Game = defaultGame
): boolean => {
  const Interim = revolutionTerms(game.rules)?.Interim,
    government = governmentOf(player, game.playerGovernments);

  return (government?.available() ?? []).some(
    (Available) =>
      !government!.is(Available) &&
      Available !== Interim &&
      !(Interim !== undefined && Available.prototype instanceof Interim)
  );
};

// Whether `action` is the one that starts a revolution, by its class's name or that of one it is made from, as the
//  page knows it: this package has no class of its own for it.
const startsRevolution = (action: PlayerAction): boolean => {
  for (
    let Class: unknown = action.constructor;
    typeof Class === 'function';
    Class = Object.getPrototypeOf(Class)
  ) {
    if (Class.name === 'Revolution') {
      return true;
    }
  }

  return false;
};

/**
 * `actions` as the page is to have them: in a scenario's game, without a revolution that would leave `player`
 *  nothing to choose. Where that can't be told, they are as they were.
 */
export const withoutIdleRevolution = (
  actions: PlayerAction[],
  player: Player,
  game: Game = defaultGame,
  scenario: boolean = isScenarioGame()
): PlayerAction[] => {
  if (!scenario || !actions.some(startsRevolution)) {
    return actions;
  }

  try {
    return hasGovernmentToChoose(player, game)
      ? actions
      : actions.filter((action) => !startsRevolution(action));
  } catch (error) {
    console.error(error);

    return actions;
  }
};

/**
 * `player` as the page is first sent it, whole and with its actions: in a scenario's game, a stand-in whose actions
 *  are without a revolution that would leave nothing to choose, as every later list of them is. Any other game's
 *  player goes as it is.
 */
export const playerWithoutIdleRevolution = (
  player: Player,
  game: Game = defaultGame,
  scenario: boolean = isScenarioGame()
): Player =>
  scenario
    ? playerStandIn(player, {
        replace: {
          actions: () =>
            withoutIdleRevolution(player.actions(), player, game, scenario),
          mandatoryActions: () =>
            withoutIdleRevolution(
              player.mandatoryActions(),
              player,
              game,
              scenario
            ),
        },
      })
    : player;

export default withoutIdleRevolution;
