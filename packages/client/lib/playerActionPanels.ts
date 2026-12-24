import { PlayerAction } from '@civ-clone/ui-protocol/types';

import playerActions, { offeredInThisGame } from './playerActions';

// Which of the player's actions go to the primary panel (the end-turn area) and which to the secondary one, as the
//  player-action registry places them (#166), for `ScreenModel`.

const placementOf = (action: PlayerAction) =>
  playerActions.get(action._) ?? { panel: 'secondary' as const };

/**
 * Splits `actions` (the player's) and `notices` (`Notices#actions`) into the two panels. `primary` is in ascending
 *  priority, so `EndTurn` comes last; `secondary` keeps the player's order and never holds notices.
 */
export const partitionActions = (
  actions: (PlayerAction | null | undefined)[],
  // A notice's value is a `Notice` (`game/Notices.ts`), which no player action holds: the panels take it as one
  //  all the same, and what handles a notice reads its value back as a `Notice`.
  notices: PlayerAction<unknown>[],
  waiting: boolean
): { primary: PlayerAction[]; secondary: PlayerAction[] } => {
  // Still last turn's actions while waiting, and the worker isn't
  // listening for them: End Turn would come back, clickable.
  const players = waiting
      ? []
      : actions.filter(
          (action): action is PlayerAction =>
            // Not one about what this game has none of (#2353): a revolution, with one government to rule by.
            !!action && offeredInThisGame(action)
        ),
    primaryActionCandidates = [...players, ...(notices as PlayerAction[])]
      .sort(
        (a, b) =>
          (placementOf(a).priority ?? 0) - (placementOf(b).priority ?? 0)
      )
      .filter((action) => placementOf(action).panel === 'primary');

  return {
    primary: primaryActionCandidates,
    secondary: players.filter(
      (action) => placementOf(action).panel === 'secondary'
    ),
  };
};

export default partitionActions;
