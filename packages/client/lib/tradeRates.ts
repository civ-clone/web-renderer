import { OpenedTradeRates, gameWindows } from './gameWindows';
import { Player, PlayerTradeRates } from '@civ-clone/ui-protocol/types';
import TradeRatesGate from '../game/TradeRatesGate';
import TradeRatesModel from '../game/TradeRatesModel';
import Transport from '../Transport';
import { closesWithGame } from '@civ-clone/ui-platform/lib/opened';

// Setting the trade rates (#2237), for the button, the top bar and the `+` and `-` keys alike (#662): one at a time, drawn
//  by the interface's `gameWindows` slot.

// The key the button's tooltip shows. `-` opens them too (#662).
export const tradeRatesKey = '+';

// The game's, which decides when rates can be sent (#2177): `provideTradeRates`.
let gate: TradeRatesGate = new TradeRatesGate();

let open: {
    // The game's it was opened for.
    gate: TradeRatesGate;
    model: TradeRatesModel;
    opened: OpenedTradeRates;
  } | null = null,
  // The player as the top bar last drew them, for the figures when it opens from a key or a button.
  latestPlayer: Player | null = null;

// The one open, if it's still there: one taken away without being closed (a game torn down, say) is let go of.
const stillOpen = (): typeof open => {
  if (open !== null && !open.opened.shown()) {
    open.model.abandon();
    open = null;
  }

  return open;
};

/**
 * Brings the trade rates, where they're open, up to date with the player's rates and cities as the engine now sends
 *  them: the gold, research and disorder its rates give (#1058), and a change of government's maximums and what
 *  Fundamentalism limits (M2d). The top bar calls it each time it's drawn, so the player is kept for the next time too.
 */
export const refreshTradeRates = (
  tradeRates: PlayerTradeRates,
  player: Player | null = null
): void => {
  if (player !== null) {
    latestPlayer = player;
  }

  stillOpen()?.model.refresh(tradeRates, latestPlayer);
};

/**
 * Opens them for the game whose rates `provided` looks after, until what's returned is called, as that game goes: what's
 *  open then closes without sending, and nothing it held carries over (#1058).
 */
export const provideTradeRates = (provided: TradeRatesGate): (() => void) => {
  gate = provided;

  return (): void => {
    provided.dispose();

    if (open?.gate === provided) {
      const { model, opened } = open;

      open = null;
      model.abandon();
      opened.close();
    }

    // Another game's by now: the next is for that one.
    if (gate === provided) {
      latestPlayer = null;
      gate = new TradeRatesGate();
    }
  };
};

/** Opens the player's `tradeRates` to be set, or brings what's open already back to them. */
export const openTradeRates = (
  tradeRates: PlayerTradeRates,
  transport: Transport,
  player: Player | null = latestPlayer
): OpenedTradeRates => {
  const current = stillOpen();

  if (current !== null) {
    current.model.refresh(tradeRates, player ?? latestPlayer);
    current.opened.focus();

    return current.opened;
  }

  const model = new TradeRatesModel(tradeRates, player, gate, transport);

  let opened: OpenedTradeRates;

  try {
    opened = closesWithGame(gameWindows.current().tradeRates(model));
  } catch (error) {
    // Nothing's there to close, and let go of it.
    model.abandon();

    throw error;
  }

  opened.on('close', () => {
    if (open?.opened === opened) {
      open = null;
    }

    model.closed();
  });

  open = { gate, model, opened };
  model.opened(opened);

  return opened;
};
