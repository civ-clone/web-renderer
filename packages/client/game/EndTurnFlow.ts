import { Player } from '@civ-clone/ui-protocol/types';
import { TransportHandledAction } from '@civ-clone/ui-protocol/Transport';
import shouldAutoEndTurn, { AutoEndTurnOptions } from '../lib/autoEndTurn';

// Whether the turn is ended for the player, and whether an End Turn is already on its way (#2176), drawing nothing.
//
// An End Turn on its way, sent by hand or by auto end of turn, is noted until the worker answers it. The patch that
//  answers it comes before `turnEnded`, and still has End Turn as the only thing left, so without this auto end of turn
//  would send a second one, which could end the next turn before it started (#151). A new turn clears it too: an End
//  Turn sent before the turn was handed over is never answered, as the worker wasn't listening.
//
// Nor is the turn ended for the player before one has been handed over: a loaded game can be sent while another player's
//  turn goes on (#2266), and an End Turn sent as it arrives, the player having nothing left to do, could reach the worker
//  once the next turn had started, and end it unseen.
//
// The trade rates take part: the turn isn't ended while they're being tried out or their answer is on its way, as
//  moving them can clear the disorder that held the turn, and the figures until the answer are from before them
//  (#1058); and they wait for End Turn's answer before sending what they hold (#1169).

type PlayerAction = Player['actions'][number];

/** What the end of the turn needs of the trade rates. */
export type EndTurnTradeRates = {
  /** Whether the rates are still being tried out, or an answer to them is on its way. */
  settling(): boolean;
  /** The game has answered an `AdjustTradeRates`: whether that was the last one outstanding. */
  answered(): boolean;
  /** Whether End Turn is on its way, for the rates to hold what they'd send until it's answered. */
  endingTurn(ending: boolean): void;
};

export type EndTurnFlowPorts = {
  /** The player as the data has them now. */
  player(): Pick<Player, 'actions' | 'mandatoryActions'>;
  /** The turn the data is on. */
  turn(): number;
  /** Whether the game is waiting for the other civilizations. */
  waiting(): boolean;
  options: AutoEndTurnOptions;
  /** Whether the player has dismissed this action's notification this turn (#416). */
  dismissed(action: PlayerAction, turn: number): boolean;
  /** Whether this action has been raised since the player last ended a turn (#2088). */
  raised(action: PlayerAction): boolean;
  tradeRates: EndTurnTradeRates;
  /**
   * Whether only the player ends this game's turns, whatever the option says. A game that doesn't say leaves it to the
   *  option.
   */
  byHand?(): boolean;
  /**
   * Sends End Turn for auto end of turn. Not the player's own End Turn: a turn nobody played should not clear the
   *  notices waiting to be read. But whatever is open settles first, as it does for the player's.
   */
  sendEndTurn(): void;
};

export class EndTurnFlow {
  #disposed: boolean = false;
  // Whether any turn has been handed over yet.
  #handedOver: boolean = false;
  #ports: EndTurnFlowPorts;
  #sent: boolean = false;

  constructor(ports: EndTurnFlowPorts) {
    this.#ports = ports;
  }

  /** Whether an End Turn is on its way, not yet answered. */
  pending(): boolean {
    return this.#sent;
  }

  /** The player has ended their turn themselves. */
  sentByHand(): void {
    this.#sent = true;
    this.#ports.tradeRates.endingTurn(true);
  }

  /** Ends the turn if there's nothing left to do: after each update, and as anything holding it lets go. */
  check(): void {
    const ports = this.#ports;

    if (
      this.#disposed ||
      !this.#handedOver ||
      this.#sent ||
      ports.byHand?.() ||
      ports.tradeRates.settling() ||
      !shouldAutoEndTurn(
        ports.player(),
        ports.options,
        ports.waiting(),
        (action) => ports.dismissed(action, ports.turn()),
        (action) => ports.raised(action)
      )
    ) {
      return;
    }

    this.#sent = true;

    ports.sendEndTurn();
    ports.tradeRates.endingTurn(true);
  }

  /** The worker has answered an action. */
  answered(action: TransportHandledAction): void {
    const { tradeRates } = this.#ports;

    // Answered: the turn ends (`turnEnded` follows at once), or it goes on, as when talks are open (#491), and End Turn
    //  may be sent again.
    if (action.name === 'EndTurn') {
      this.#sent = false;

      // Refused, the trade rates send what they held. Accepted, `turnEnded` follows at once, and what they held is
      //  dropped with the turn rather than sent after it (#1169).
      if (action.turnEnded !== true) {
        tradeRates.endingTurn(false);
      }
    }

    // The last trade rates answered, their patch already in: the turn may be ended on the figures they give (#1058).
    if (
      action.name === 'AdjustTradeRates' &&
      tradeRates.answered() &&
      !tradeRates.settling()
    ) {
      this.check();
    }
  }

  /** The next turn has been handed over: an End Turn sent before it is never answered. */
  turnStarted(): void {
    this.#handedOver = true;
    this.#sent = false;
  }

  /** The game has gone: nothing more is sent. */
  dispose(): void {
    this.#disposed = true;
  }
}

export default EndTurnFlow;
