import { Player } from '@civ-clone/ui-protocol/types';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

// Gold a player gains or pays each turn outside their cities (#2133), which a game's plugin adds: what their agreements
//  with other players come to, say. It's counted with the cities' wherever the empire's gold each turn is shown.

/** What it's called, in the player's language, and how much it comes to each turn: less than 0 where it's paid. */
export type PlayerGoldFigure = { label: string; perTurn: number };

/** What a player has of it, or nothing where there's none to speak of. */
export type PlayerGold = (player: Player) => PlayerGoldFigure | null;

export const playerGold = new Registry<PlayerGold>(
  "player's gold",
  (figure, id): void => {
    if (typeof figure !== 'function') {
      throw new TypeError(`${id} must be a function.`);
    }
  }
);

/** Each that `player` has, in the order they were registered. One that fails is logged and left out. */
export const playerGoldFigures = (player: Player): PlayerGoldFigure[] =>
  playerGold.entries().flatMap(([id, figure]) => {
    try {
      const found = figure(player);

      if (found === null) {
        return [];
      }

      if (typeof found.label !== 'string' || !Number.isFinite(found.perTurn)) {
        throw new TypeError('It must have a label and an amount.');
      }

      return [found];
    } catch (error) {
      console.error(`The player's gold '${id}' couldn't be counted:`, error);

      return [];
    }
  });

export default playerGold;
