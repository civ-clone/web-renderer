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
    const count = holds(action);

    // 0, or no number at all, stands for none (#2107).
    return typeof count === 'number' && count > 0 ? count : 0;
  } catch (error) {
    console.error(`${action._} couldn't be counted:`, error);

    return 1;
  }
};

/**
 * What a game carried over to a new page takes with it (#2107): `RaisedActions`'s kept, the turn they're of, and whose
 *  they are.
 */
export type CarriedRaised = {
  turn: number;
  kept: [string, number][];
  player: string;
};

const storageKey = 'civ-clone:raised-actions';

/**
 * Keeps `carried` for the page the reload brings, or, given null, drops what was kept. A browser that won't store it
 *  carries nothing: the loaded game takes all it finds as kept.
 */
export const storeCarriedRaised = (carried: CarriedRaised | null): void => {
  try {
    if (carried === null) {
      sessionStorage.removeItem(storageKey);

      return;
    }

    sessionStorage.setItem(storageKey, JSON.stringify(carried));
  } catch {
    // Nothing carried.
  }
};

/** What was kept for this page, taken: the next game started doesn't find it. */
export const takeCarriedRaised = (): CarriedRaised | null => {
  try {
    const stored = sessionStorage.getItem(storageKey);

    storeCarriedRaised(null);

    const carried = stored === null ? null : JSON.parse(stored);

    return typeof carried?.turn === 'number' &&
      typeof carried.player === 'string' &&
      Array.isArray(carried.kept)
      ? carried
      : null;
  } catch {
    return null;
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

    return (this.#last?.get(key) ?? 0) > 0 && !this.#kept.has(key);
  }

  /** What to carry over to a new page, or null before the player's first turn. */
  carried(): Omit<CarriedRaised, 'player'> | null {
    return this.#turn === null
      ? null
      : { turn: this.#turn, kept: [...this.#kept] };
  }

  /** Carries on from `carried`, before the first update: the game is the same one, in the same turn (#2107). */
  carryOn({ turn, kept }: Omit<CarriedRaised, 'player'>): void {
    this.#turn = turn;
    this.#kept = new Map(kept);
  }
}

export default RaisedActions;
