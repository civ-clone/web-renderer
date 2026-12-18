// When the trade rates can be changed, and what happens to a change made when they can't (#2177), drawing nothing.
//
// The rates are tried out live (#1058), so they have to keep their place among the other orders. The turn isn't ended
//  for the player while they're being edited, or while rates sent haven't been answered, as the cities' figures are
//  from before them. Rates sent while the game waits are lost, and so are those sent behind an End Turn that ends the
//  turn (#1169). So the editor, whatever the UI draws it as, holds its changes until it's told it can go on:
//
//   const rates = gate.takeHeld() ?? gate.inFlight() ?? theEngines;  // what it starts from, and Cancel puts back
//   gate.open(editor);                  // it's shown
//   if (gate.status() === 'ready') {    // a change: sent...
//     gate.sent(rates);                 // ...and counted, until it's answered
//     transport.send(...);
//   }
//   gate.closed(editor, rates, send);   // it's gone: `rates` are sent now, once they can be, or not at all
//
// An editor that waits a moment before it sends a change sends it at once when End Turn is about to go, so that it goes
//  ahead of it: the core says when it's about to end the turn itself (`GameCorePage.beforeEndTurn`), and the UI knows when
//  the player has asked to.

/** Each rate and what it's set to. */
export type Rates = [string, number][];

/**
 * Whether rates can be sent: `waiting` while the game takes no orders, or has gone, and `ending-turn` while End Turn is
 *  on its way and not yet answered.
 */
export type TradeRatesStatus = 'ready' | 'waiting' | 'ending-turn';

/** Something the player is trying the rates out in. */
export type TradeRatesEditor = {
  /** Whether it's still there: one taken off the page without being closed no longer holds the turn. */
  shown(): boolean;
  /** `status` may have changed: shows whether the rates can be changed. */
  statusChanged(): void;
  /** Rates can be sent again: sends what it holds. */
  resume(): void;
  /** The turn the rates were for has ended: closes with them kept, as there's nothing to put back. */
  turnEnded(): void;
};

// Rates an editor left as it closed, to be sent once the hand-over it was closed during fails, or once End Turn is
//  refused.
type Held = {
  rates: Rates;
  send(rates: Rates): void;
};

export class TradeRatesGate {
  // The wait is the game being carried over to a new page, rather than the turn changing hands.
  #carryingOver: boolean = false;
  #disposed: boolean = false;
  #editor: TradeRatesEditor | null = null;
  #endingTurn: boolean = false;
  #held: Held | null = null;
  // The rates last sent, by any editor.
  #inFlight: Rates | null = null;
  #released: () => void;
  // Rates sent that the game hasn't answered yet.
  #unanswered: number = 0;
  #waiting: boolean = false;

  /** `released` is called after an editor has closed: the turn it held may be ended now. */
  constructor(released: () => void = (): void => {}) {
    this.#released = released;
  }

  // For the editor.

  status(): TradeRatesStatus {
    return this.#waiting
      ? 'waiting'
      : this.#endingTurn
      ? 'ending-turn'
      : 'ready';
  }

  /**
   * The rates an earlier editor left to be sent, if any. They're the caller's to send from here: left queued too, they'd
   *  go behind its back (#1169).
   */
  takeHeld(): Rates | null {
    const rates = this.#held?.rates ?? null;

    this.#held = null;

    return rates;
  }

  /**
   * The rates last sent, if any are still to be answered: an editor opened now starts from them, as the engine's own are
   *  from before them.
   */
  inFlight(): Rates | null {
    return this.#unanswered > 0 ? this.#inFlight : null;
  }

  /** `editor` is shown, in place of any other. */
  open(editor: TradeRatesEditor): void {
    this.#editor = editor;
  }

  /** `rates` are being sent. */
  sent(rates: Rates): void {
    this.#unanswered++;
    this.#inFlight = rates;
  }

  /** `editor` was taken off the page rather than closed: it sends nothing, and is told nothing more. */
  abandoned(editor: TradeRatesEditor): void {
    if (this.#editor === editor) {
      this.#editor = null;
    }
  }

  /**
   * `editor` has closed, leaving `rates` to be sent, or null for none. `send` sends them, and counts them (`sent`): now,
   *  or once End Turn is refused or a hand-over fails. Never if the turn has ended, or ends first, or if it was no longer
   *  the gate's editor as it closed: `abandoned`, or with another opened in its place, whose rates they'd undo.
   */
  closed(
    editor: TradeRatesEditor,
    rates: Rates | null,
    send: (rates: Rates) => void
  ): void {
    const superseded = this.#editor !== editor;

    this.abandoned(editor);

    if (rates !== null && !superseded) {
      if (this.status() === 'ready') {
        send(rates);
      } else if (this.#carryingOver || this.#endingTurn) {
        this.#held = { rates, send };
      }
    }

    // Once whatever closed it is done: the turn is looked at again at once if nothing is outstanding, or once the last of
    //  the rates sent is answered, when the cities are as they now are (`settling`).
    queueMicrotask(() => {
      if (!this.#disposed) {
        this.#released();
      }
    });
  }

  // For the game (`GameCore`).

  /** Whether the rates are being edited. */
  editing(): boolean {
    return this.#editor?.shown() ?? false;
  }

  /**
   * Whether the rates are still being settled: an editor is open, or rates sent haven't been answered. The turn isn't
   *  ended for the player until they are (#1058).
   */
  settling(): boolean {
    return this.editing() || this.#unanswered > 0;
  }

  /** The game has answered an `AdjustTradeRates`: whether that was the last one outstanding. */
  answered(): boolean {
    this.#unanswered = Math.max(0, this.#unanswered - 1);

    return this.#unanswered === 0;
  }

  /**
   * End Turn has been sent (`true`), or refused (`false`), as it is while talks are open (#491): the turn goes on, and
   *  what was held is sent. One that's accepted is told by `setWaiting`.
   */
  endingTurn(ending: boolean): void {
    if (this.#disposed) {
      return;
    }

    this.#endingTurn = ending;
    this.#editor?.statusChanged();

    if (!ending) {
      this.#goOn();
    }
  }

  /**
   * The game stops or starts taking orders. With `turnChanging`, the turn has changed hands: rates sent before it are
   *  answered or never will be, and what was held went with it. Without, it's being carried over to a new page, or handed
   *  back, and what was held is still to be sent.
   */
  setWaiting(waiting: boolean, turnChanging: boolean): void {
    if (this.#disposed) {
      return;
    }

    // All of it before the editor is told, which may close as it is, and read it.
    this.#waiting = waiting;
    this.#carryingOver = waiting && !turnChanging;

    if (turnChanging) {
      this.#unanswered = 0;
      this.#inFlight = null;
      this.#endingTurn = false;
      this.#held = null;
    }

    this.#editor?.statusChanged();

    if (waiting) {
      if (turnChanging) {
        this.#editor?.turnEnded();
      }

      return;
    }

    this.#goOn();
  }

  /** The game has gone: nothing more is sent, whatever closes after it. */
  dispose(): void {
    this.#disposed = true;
    this.#editor = null;
    this.#held = null;
    this.#inFlight = null;
    this.#unanswered = 0;
    this.#carryingOver = false;
    this.#endingTurn = false;
    this.#waiting = true;
  }

  // Nothing yet, if only one of the two things in the way has gone: an End Turn sent during a hand-over, say.
  #goOn(): void {
    if (this.status() !== 'ready') {
      return;
    }

    const held = this.#held;

    this.#held = null;

    if (held !== null) {
      held.send(held.rates);
    }

    this.#editor?.resume();
  }
}

export default TradeRatesGate;
