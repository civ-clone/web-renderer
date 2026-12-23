import { PlayerAction } from '@civ-clone/ui-protocol/types';
import { actionKey } from './nextTurnQueue';
import playerActions from './playerActions';

// The player's actions raised since they last ended a turn (#2088), rather than kept from it: what their own orders have
//  brought up, or a rival's turn has, such as a promotion for a unit that has just won a battle. `GameUpdates` tells it
//  of every update, and `EndTurnFlow` asks it as it looks whether to end the turn by itself.

// How many `action` stands for, as its placement counts them (`holdsAutoEndTurn`): one, unless it says.
export const countOf = (action: PlayerAction): number => {
  const holds = playerActions.get(action._)?.holdsAutoEndTurn;

  if (typeof holds !== 'function') {
    return 1;
  }

  try {
    return holds(action);
  } catch (error) {
    console.error(`${action._} couldn't be counted:`, error);

    return 1;
  }
};

export class RaisedActions {
  // How many each on offer as the player's last turn ended stood for, by what it's about (`actionKey`). One
  //  that goes and comes back, or stands for more than it did, is raised again, and stays so until it has all been taken.
  #kept = new Map<string, number>();
  // Those on offer at the last update in the player's turn: `null` before the first, whose own are all taken as kept,
  //  as nothing says which are new (a loaded game's, say).
  #last: Map<string, number> | null = null;
  #turn: number | null = null;

  /** The player's actions as they are now, in `turn`, which is the player's unless `waiting` for it. */
  update(actions: PlayerAction[], turn: number, waiting: boolean): void {
    if (waiting) {
      return;
    }

    const now = new Map(
      actions.map((action) => [actionKey(action), countOf(action)])
    );

    if (turn !== this.#turn) {
      this.#kept = this.#last ?? now;
      this.#turn = turn;
    }

    this.#kept = new Map(
      [...this.#kept].flatMap(([key, count]) => {
        const still = now.get(key);

        return still === undefined || still > count ? [] : [[key, still]];
      })
    );
    this.#last = now;
  }

  /** Whether `action`, one of those last given, was raised since the player last ended a turn. */
  has(action: PlayerAction): boolean {
    const key = actionKey(action);

    return this.#last?.has(key) === true && !this.#kept.has(key);
  }
}

export default RaisedActions;
