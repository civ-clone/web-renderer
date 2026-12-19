import { EmpireTotals, empireTotals } from '../lib/empireTotals';
import { Player, PlayerTradeRates } from '@civ-clone/ui-protocol/types';
import TradeRatesGate, { Rates, TradeRatesEditor } from './TradeRatesGate';
import Transport from '../Transport';
import { onBeforeEndTurn } from '../lib/endTurn';

// The trade rates while they're being set, with no page in it (#2237): what they start from, when each change is sent, and
//  what closing leaves the game on. The rates are tried out as they're moved (#1058), after a moment's pause, so what's
//  shown of the empire is what they give as the engine counts it (#274). `TradeRatesGate` says when any can be sent.
//
// Whatever draws it shows `rates()`, and says what they're moved to (`move`), which has to come to 100: the others giving
//  way to the one moved is its own to do, as it knows which are locked. `keep` is OK; anything else that closes it puts
//  back the rates it opened with.

// How long the rates wait after the last move before they're sent, so dragging a slider doesn't ask every city for its
//  yields at every step.
export const tradeRatesDelay = 150;

/** A rate as it can be set: no higher than `max`. */
export type ShownRate = { rate: string; value: number; max: number };

/** Whether the rates can be moved: `waiting` while they can't, and `held` while a move waits for End Turn's answer, to
 *  go only if the turn goes on (#1183). */
export type TradeRatesState = 'ready' | 'waiting' | 'held';

/**
 * Why it's to be drawn again: what the rates can be (`maximums`), which are to be brought within them, and moved if that
 *  moves them; the rates themselves, as the engine set them; what they give, or what's limited; or whether they can be
 *  moved.
 */
export type TradeRatesChange = 'maximums' | 'rates' | 'figures' | 'state';

/** What shows it, as the model needs it. */
export type TradeRatesShown = {
  close(): void;
  /** Whether it's still there: one taken away without being closed sends nothing more. */
  shown(): boolean;
};

const asRates = ({ all }: PlayerTradeRates): Rates =>
    all.map((rate): [string, number] => [rate._, rate.value]),
  same = (a: Rates, b: Rates): boolean =>
    a.length === b.length &&
    a.every(([key, value]) =>
      b.some(([otherKey, other]) => otherKey === key && other === value)
    );

export class TradeRatesModel {
  // The empire as it was when this opened, to compare against.
  readonly #before: EmpireTotals | null;
  readonly #editor: TradeRatesEditor;
  readonly #gate: TradeRatesGate;
  readonly #stopSettling: () => void;
  readonly #transport: Transport;
  // The rates as they were last sent, for the caps.
  #current: PlayerTradeRates;
  // What the engine last said it holds. A send is skipped only when the rates match both this and what was last sent, so
  //  neither a send that never arrived nor a refresh that arrives before a later send's answer can leave the engine on
  //  rates that aren't shown. A send now and then that wasn't needed does no harm.
  #engine: Rates;
  #gone: boolean = false;
  #kept: boolean = false;
  #listener: (what: TradeRatesChange) => void = () => {};
  // What Cancel puts back.
  #opening: Rates;
  #pending: ReturnType<typeof setTimeout> | null = null;
  #player: Player | null;
  // The rates are being brought within new maximums: that isn't the player's to send.
  #refreshing: boolean = false;
  #sent: Rates;
  #shown: TradeRatesShown | null = null;
  #values: Rates;

  constructor(
    tradeRates: PlayerTradeRates,
    player: Player | null,
    gate: TradeRatesGate,
    transport: Transport
  ) {
    this.#gate = gate;
    this.#transport = transport;
    this.#current = tradeRates;
    this.#player = player;
    this.#before = player === null ? null : empireTotals(player);
    this.#engine = asRates(tradeRates);

    // Rates one closed during a wait left to be sent: this one takes them over, starting from them and sending them
    //  itself when the wait is over, so its own close, which replaces them, can't send rates behind its back (#1169).
    const queued = gate.takeHeld();

    // Those still to be sent, or those last sent if they're still to be answered.
    this.#opening = queued ?? gate.inFlight() ?? this.#engine;
    // Rates taken over haven't been sent: the engine still holds its own.
    this.#sent = queued === null ? this.#opening : this.#engine;
    // Within the maximums there are now, which can be lower than when these were set: what's shown can't be over them.
    this.#values = this.#opening.map(([rate, value]) => [
      rate,
      Math.min(value, tradeRates.maxRates?.[rate] ?? 100),
    ]);

    this.#editor = {
      shown: () => this.#shown?.shown() ?? false,
      statusChanged: () => {
        // A move not yet sent won't be taken now.
        if (gate.status() === 'waiting') {
          this.#clearPending();
        }

        this.#listener('state');
      },
      // Moves held while the game waited or the turn was ending are sent once it no longer is.
      resume: () => {
        if (gate.status() === 'ready' && !same(this.#values, this.#sent)) {
          this.#schedule();
        }
      },
      turnEnded: () => this.keep(),
    };

    // End Turn is being sent with this open: what's pending is sent now, ahead of it, which would otherwise leave it to
    //  arrive after the turn had gone. It stays open: if the turn ends, it closes with the rates kept, and if End Turn is
    //  refused, Cancel can still put back the rates it opened with (#1169).
    this.#stopSettling = onBeforeEndTurn(() => this.#flush());
  }

  /** Has `listener` told each time there's something to draw again. */
  onChange(listener: (what: TradeRatesChange) => void): void {
    this.#listener = listener;
  }

  /** The rates, in the rules' order. */
  rates(): ShownRate[] {
    return this.#values.map(([rate, value]) => ({
      rate,
      value,
      max: this.#current.maxRates?.[rate] ?? 100,
    }));
  }

  /** Each rate worth less than it's set to, under this government (Civ2's Fundamentalism and research), and how much. */
  limits(): [rate: string, limit: number][] {
    return Object.entries(this.#current.limitedRates ?? {});
  }

  /** What the rates give, and what they gave as this opened: `null` with no player to count it for. */
  figures(): { now: EmpireTotals; before: EmpireTotals | null } | null {
    return this.#player === null
      ? null
      : { now: empireTotals(this.#player), before: this.#before };
  }

  state(): TradeRatesState {
    const status = this.#gate.status();

    return status === 'waiting'
      ? 'waiting'
      : // Only rates that can be set, which those that can't come to 100 under their maximums can't.
      status === 'ending-turn' &&
        this.#sendable() &&
        !same(this.#values, this.#sent)
      ? 'held'
      : 'ready';
  }

  /** The rates are now `values`: sent once they've paused. */
  move(values: Rates): void {
    this.#values = values;

    if (!this.#refreshing && !this.#gone) {
      this.#schedule();
    }
  }

  /** Closes with the rates as they are, if they can be set. */
  keep(): void {
    this.#kept = true;
    this.#shown?.close();
  }

  // For what opens it (`openTradeRates`).

  /** It's shown, as `shown`. */
  opened(shown: TradeRatesShown): void {
    this.#shown = shown;
    this.#gate.open(this.#editor);
  }

  /** The player's rates and cities as the engine now sends them, and any new maximums of a change of government. */
  refresh(tradeRates: PlayerTradeRates, player: Player | null): void {
    this.#current = tradeRates;
    this.#engine = asRates(tradeRates);
    this.#player = player;
    this.#refreshing = true;

    try {
      this.#listener('maximums');

      // Rates the engine set itself (a change of government resetting them, say), with nothing of this one's on its way
      //  to it: they're taken, and Cancel puts them back rather than the ones they replaced (#1169).
      if (
        this.#gate.inFlight() === null &&
        this.#pending === null &&
        this.#gate.status() === 'ready' &&
        !same(this.#engine, this.#sent)
      ) {
        this.#values = this.#engine;
        this.#sent = this.#engine;
        this.#opening = this.#engine;
        this.#listener('rates');
      }
    } finally {
      this.#refreshing = false;
    }

    this.#listener('figures');
  }

  /** It has closed: the rates on screen if they're kept, and can be set; otherwise back to those it opened with, unless a
   *  new government's maximums leave them out of reach. */
  closed(): void {
    if (this.#gone) {
      return;
    }

    this.#letGo();

    const final = this.#kept
      ? this.#sendable()
        ? this.#values
        : null
      : this.#opening.every(
          ([rate, value]) => value <= (this.#current.maxRates?.[rate] ?? 100)
        )
      ? this.#opening
      : null;

    this.#gate.closed(this.#editor, final, (rates) => this.#send(rates));
  }

  /** It went without being closed, or its game has gone: nothing it held is sent. */
  abandon(): void {
    if (this.#gone) {
      return;
    }

    this.#letGo();
    this.#gate.abandoned(this.#editor);
  }

  #letGo(): void {
    this.#gone = true;
    this.#stopSettling();
    this.#clearPending();
  }

  #clearPending(): void {
    if (this.#pending !== null) {
      clearTimeout(this.#pending);
      this.#pending = null;
    }
  }

  // Rates over their maximums, or held by them so that they can't come to 100, can't be set: they're left as they were.
  #sendable(): boolean {
    const maxRates = this.#current.maxRates ?? {};

    return (
      Object.keys(maxRates).length === 0 ||
      (this.#values.every(
        ([rate, value]) => value <= (maxRates[rate] ?? 100)
      ) &&
        this.#values.reduce((total, [, value]) => total + value, 0) === 100)
    );
  }

  #schedule(): void {
    this.#clearPending();

    this.#pending = setTimeout(() => {
      this.#pending = null;

      // Taken away without being closed: what it held goes with it.
      if (!this.#editor.shown()) {
        this.abandon();

        return;
      }

      this.#flush();
    }, tradeRatesDelay);
  }

  #flush(): void {
    this.#clearPending();

    if (this.#sendable()) {
      this.#send(this.#values);
    }
  }

  #send(value: Rates): void {
    // The game takes no actions while waiting, or keeps none (a game being carried over), and drops those that follow an
    //  End Turn that ends the turn: nothing is sent.
    if (
      this.#gate.status() !== 'ready' ||
      (same(value, this.#sent) && same(value, this.#engine))
    ) {
      return;
    }

    this.#sent = value;
    this.#gate.sent(value);

    this.#transport.send('action', {
      name: 'AdjustTradeRates',
      id: this.#current.id,
      value,
    });
  }
}

export default TradeRatesModel;
