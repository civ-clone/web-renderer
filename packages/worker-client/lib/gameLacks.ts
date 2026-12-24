// What this game has none of, of the things a game usually has (#2353), for the page to leave out what is only about
//  them: read from the game's own lists, so nothing here knows which rules or scenario it is.

import Game from '@civ-clone/core-game/Game';
import Wonder from '@civ-clone/core-wonder/Wonder';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { inThisGame } from './requirements';

export const gameLacks = (game: Game = defaultGame): string[] => {
  const { has } = inThisGame(game),
    buildable = (game.availableCityBuildItems.entries() as unknown[]).filter(
      (Item): Item is Function => typeof Item === 'function' && has(Item)
    );

  return [
    // No Wonder a city can build: there are no Wonders of the World to tell of.
    ...(buildable.some((Item) => Item.prototype instanceof Wonder)
      ? []
      : ['wonders']),
  ];
};

export default gameLacks;
