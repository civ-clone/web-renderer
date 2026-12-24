// What this game has none of, of the things a game usually has (#2353), for the page to leave out what is only about
//  them: read from the game's own lists, so nothing here knows which rules or scenario it is.

import Game from '@civ-clone/core-game/Game';
import Wonder from '@civ-clone/core-wonder/Wonder';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { inThisGame } from './requirements';
import { revolutionTerms } from '@civ-clone/base-government-change/lib/terms';

export const gameLacks = (game: Game = defaultGame): string[] => {
  const { has } = inThisGame(game),
    buildable = (game.availableCityBuildItems.entries() as unknown[]).filter(
      (Item): Item is Function => typeof Item === 'function' && has(Item)
    );

  // The governments to rule by, but for the one between two of them (Anarchy), which nobody chooses.
  const Interim = revolutionTerms(game.rules)?.Interim,
    governments = (game.availableGovernments.entries() as unknown[]).filter(
      (Item): Item is Function =>
        typeof Item === 'function' &&
        has(Item) &&
        Item !== Interim &&
        !(Interim !== undefined && Item.prototype instanceof Interim)
    );

  return [
    // One government, or none: there is nothing to change to, so nothing for a revolution to do.
    ...(governments.length > 1 ? [] : ['governments']),
    // No Wonder a city can build: there are no Wonders of the World to tell of.
    ...(buildable.some((Item) => Item.prototype instanceof Wonder)
      ? []
      : ['wonders']),
  ];
};

export default gameLacks;
