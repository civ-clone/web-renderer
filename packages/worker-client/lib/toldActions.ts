// The player's actions as the page is to have them: without those only a window gives, which asks for what there is as
//  it's opened (`WorkerRules.untoldActions`), and without a revolution that would leave nothing to choose.

import {
  playerWithoutIdleRevolution,
  withoutIdleRevolution,
} from './revolutionChoice';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import { currentWorkerRules } from '../workerRules';
import playerStandIn from './playerStandIn';

const withoutUntold = (actions: PlayerAction[]): PlayerAction[] => {
  const untold = currentWorkerRules()?.untoldActions ?? [];

  return untold.length === 0
    ? actions
    : actions.filter(
        (action) => !untold.some((Action) => action instanceof Action)
      );
};

export const toldActions = (player: Player): PlayerAction[] =>
  withoutUntold(withoutIdleRevolution(player.actions(), player));

/** `player` as the page is first sent it, whole and with its actions, as every later list of them is. */
export const playerAsTold = (player: Player): Player =>
  (currentWorkerRules()?.untoldActions ?? []).length === 0
    ? playerWithoutIdleRevolution(player)
    : playerStandIn(player, {
        replace: {
          actions: () => toldActions(player),
          mandatoryActions: () =>
            withoutUntold(
              withoutIdleRevolution(player.mandatoryActions(), player)
            ),
        },
      });

export default toldActions;
