import { Player, PlayerAction, Unit } from '@civ-clone/ui-protocol/types';
import GameState from './GameState';

// What follows each update of the game's data (#2176), drawing nothing: the game's parts are brought up to date with it
//  in the order they depend on each other, and the page is told where it has a part in that.
//
// All of it runs at once, on every patch in the player's turn, in one listener. What the keys and clicks read (the
//  active unit, the units waiting, where the active unit is on the map) must be right by the next one: putting any of
//  it off a frame (tried 2026-07-02) broke moving a unit several tiles in a row. Only the redraw waits for the frame.

/** What a UI does as the data is updated. */
export type GameUpdatesPage = {
  /** A game being watched has come to its next turn (#607): the news of the turn before last can go. */
  watchedTurn(): void;
  /**
   * Draws the tiles the data has been given to draw since the last update (`GameStateTiles#queueTile`), which only now
   *  can be looked up as they are: queued before, the data was still being rebuilt. Before a unit on one is made active.
   */
  takeUpTiles(): void;
  /** The game as it is now, with the unit waiting for orders, if there is one: for the help as it's played (#1295). */
  updated(player: Player, active: Unit | null, turn: number): void;
};

export type GameUpdatesPorts = {
  state: Pick<GameState, 'data' | 'onUpdated' | 'update' | 'waiting'>;
  /** The unit waiting for orders, and the keys kept for it. */
  units: {
    active(): Unit | null;
    /** Plays the keys kept while the unit's orders were on their way. */
    drain(): void;
    next(actions: PlayerAction[], waiting: boolean): void;
  };
  /** The player's actions raised since they last ended a turn (#2088). */
  raisedActions: {
    update(actions: PlayerAction[], turn: number, waiting: boolean): void;
  };
  endTurn: { check(): void };
  render: { schedule(): void };
  page: GameUpdatesPage;
  /** The turn the data is on. */
  turn(): number;
  /** Whether the game is watched rather than played (#607). */
  observing: boolean;
};

export class GameUpdates {
  #ports: GameUpdatesPorts;
  #turnShown: number = 0;

  constructor(ports: GameUpdatesPorts) {
    this.#ports = ports;
  }

  /** Follows the data from now on, starting with it as it is. Returns what stops it. */
  start(): () => void {
    const { state, turn } = this.#ports;

    this.#turnShown = turn();

    const stop = state.onUpdated((): void => this.#updated());

    // Not a full rebuild: nothing has changed since the data was built from the map as it arrived, so there's nothing
    //  to fill in. The rest (the turn, the prune check, the actions) still runs.
    state.update();

    return stop;
  }

  #updated(): void {
    const {
        endTurn,
        observing,
        page,
        raisedActions,
        render,
        state,
        turn,
        units,
      } = this.#ports,
      { player } = state.data(),
      waiting = state.waiting(),
      now = turn();

    // A watcher's notices are the turn's, as a player's are, but no End Turn clears them (#607): a new turn in the data
    //  does, before the redraw that would show them, and the last turn's stay while the game is paused between turns.
    if (observing && now !== this.#turnShown) {
      this.#turnShown = now;

      page.watchedTurn();
    }

    page.takeUpTiles();
    units.next(player.actions, waiting);
    raisedActions.update(player.actions, now, waiting);
    render.schedule();
    page.updated(player, units.active(), now);

    // Those kept behind a move or another order wait for its `actionHandled` instead (#326, #543).
    units.drain();
    endTurn.check();
  }
}

export default GameUpdates;
