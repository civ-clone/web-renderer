// Why the game is taking no orders, if it isn't, and the game being carried over to a new page (#2176), drawing nothing.
//
// There are two causes, and they end differently. The turn has ended, and the other civilizations are moving: the next
//  turn ends that. Or the game is being saved to carry on in a new page (#1118), where anything done now would be lost:
//  the page going ends that, or the game being handed back, when it couldn't be saved or carried over after all.
//
// Each change is told in one order: the game's state, then the page, then the trade rates, which can close or send what
//  they held as they're told, and mustn't find the game still as it was.

/** Why no orders are taken: the other civilizations are moving, or the game is being carried over to a new page. */
export type WaitingCause = 'turn' | 'carrying-over';

export type GameWaitingPorts = {
  /** The game's data: whether it's waiting decides when its patches are rebuilt. */
  state: {
    waiting(): boolean;
    setWaiting(waiting: boolean): void;
    update(): void;
  };
  /** Shows why the game is waiting, or, given null, that it no longer is. */
  show(cause: WaitingCause | null): void;
  /**
   * Tells the trade rates, which can't be changed while the game waits (#1058): `turnChanging` where the turn changing
   *  hands is the cause, which drops what they held, as the hand-over doesn't.
   */
  tradeRates(waiting: boolean, turnChanging: boolean): void;
  /** Whether an End Turn is on its way, not yet answered. */
  endTurnPending(): boolean;
  /** Asks for the save that carries the game over. */
  saveToCarryOver(): void;
};

export class GameWaiting {
  #carryingOver: boolean = false;
  #disposed: boolean = false;
  #ports: GameWaitingPorts;

  constructor(ports: GameWaitingPorts) {
    this.#ports = ports;
  }

  #set(cause: WaitingCause | null, turnChanging: boolean): void {
    const { show, state, tradeRates } = this.#ports,
      waiting = cause !== null;

    state.setWaiting(waiting);
    show(cause);
    tradeRates(waiting, turnChanging);
  }

  /** The turn has ended: no orders are taken until the next is handed over. */
  turnEnded(): void {
    this.#set('turn', true);
    this.#ports.state.update();
  }

  /** The next turn is handed over. The caller updates the state, once it has told the rest of the page of the turn. */
  turnStarted(): void {
    this.#set(null, true);
  }

  /**
   * Starts carrying the game over to a new page: false, with nothing started, where it can't be now, as it's already
   *  being carried over, or the turn is ending or has ended.
   */
  carryOver(): boolean {
    const { endTurnPending, saveToCarryOver, state } = this.#ports;

    if (
      this.#disposed ||
      this.#carryingOver ||
      endTurnPending() ||
      state.waiting()
    ) {
      return false;
    }

    this.#carryingOver = true;

    this.#set('carrying-over', false);
    saveToCarryOver();

    return true;
  }

  /** The game couldn't be carried over: it goes on here as it was. Does nothing where it wasn't being. */
  carryOverFailed(): void {
    if (this.#disposed || !this.#carryingOver) {
      return;
    }

    this.#carryingOver = false;

    this.#set(null, false);
    this.#ports.state.update();
  }

  /** The game has gone: it isn't carried over, nor handed back. */
  dispose(): void {
    this.#disposed = true;
  }
}

export default GameWaiting;
