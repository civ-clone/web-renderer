import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { ShownSpaceship } from './spaceship';
import type TradeRatesModel from '../game/TradeRatesModel';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// What a game opens of its own besides its reports and choices (#2237), each given what it shows and what can be done
//  there as data: the interface's `gameWindows` slot, which each interface in `interfaces/` fills.

/** The trade rates as they've been opened: used again while they're open. */
export interface OpenedTradeRates extends Opened {
  /** Brings it back to the player. */
  focus(): void;
  /** Whether it's still there: one taken away without being closed no longer holds the turn. */
  shown(): boolean;
}

export interface GameWindows {
  /** Setting the trade rates, drawn again as `model` says. */
  tradeRates(model: TradeRatesModel): OpenedTradeRates;
  spaceship(ship: ShownSpaceship): Opened;
}

export const gameWindows = defineSlot<GameWindows>('gameWindows');
