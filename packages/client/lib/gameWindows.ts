import type { KnownCity } from './findCity';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import type { ShownEnding } from './gameOver';
import type { ShownSpaceship } from './spaceship';
import type TradeRatesModel from '../game/TradeRatesModel';
import { Tile } from '@civ-clone/ui-protocol/types';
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

/** Find City as it's been opened: used again while it's open. */
export interface OpenedFindCity extends Opened {
  /** Brings it back to the player, to type in. */
  focus(): void;
}

export interface GameWindows {
  /** Setting the trade rates, drawn again as `model` says. */
  tradeRates(model: TradeRatesModel): OpenedTradeRates;
  spaceship(ship: ShownSpaceship): Opened;
  /** How the game ended: it can't be closed but by what it offers. */
  gameOver(ending: ShownEnding): Opened;
  /** Asks which of `cities`, in this order, to `show`, and closes as it does. */
  findCity(cities: KnownCity[], show: (tile: Tile) => void): OpenedFindCity;
}

export const gameWindows = defineSlot<GameWindows>('gameWindows');
