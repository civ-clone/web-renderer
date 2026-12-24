// What this game has none of, of the things a game usually has (#2353), for the page to leave out what is only about
//  them: read from the game's own lists, so nothing here knows which rules or scenario it is.

import Game from '@civ-clone/core-game/Game';
import Part from '@civ-clone/core-spaceship/Part';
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

  // Whether `Item` is a class called `name`, or one made from it: for a kind this package has no class of its own for.
  const named = (Item: unknown, name: string): boolean => {
    for (
      let Class = Item;
      typeof Class === 'function';
      Class = Object.getPrototypeOf(Class)
    ) {
      if (Class.name === name) {
        return true;
      }
    }

    return false;
  };

  return (
    [
      // No advance that can be learnt again and again: there is no Future Technology to count.
      ...((game.advances.entries() as unknown[]).some(
        (Item) => (Item as { repeatable?: boolean }).repeatable === true
      )
        ? []
        : ['future-technology']),
      // One government, or none: there is nothing to change to, so nothing for a revolution to do.
      ...(governments.length > 1 ? [] : ['governments']),
      // No Wonder a city can build: there are no Wonders of the World to tell of.
      ...(buildable.some((Item) => Item.prototype instanceof Wonder)
        ? []
        : ['wonders']),
    ]
      // No Pollution among what can stand on a tile: nothing is ever polluted.
      .concat(
        (game.availableTileImprovements.entries() as unknown[]).some((Item) =>
          named(Item, 'Pollution')
        )
          ? []
          : ['pollution']
      )
      // No part of a spaceship a city can build: nobody has a spaceship.
      .concat(
        buildable.some((Item) => Item.prototype instanceof Part)
          ? []
          : ['spaceship']
      )
      // No Temple a city can build: the help has none to send a city in disorder to.
      .concat(buildable.some((Item) => named(Item, 'Temple')) ? [] : ['temple'])
      .sort()
  );
};

/**
 * What `list` says, or nothing where it can't say: both of these are asked as every game starts, only to leave out
 *  or name a little, so a list that can't be read (rules that keep something another way) costs the game that and no
 *  more, rather than a failed request put before the player at every start.
 */
export const listOrNone = (list: () => string[]): string[] => {
  try {
    return list();
  } catch (error) {
    console.error(error);

    return [];
  }
};

export default gameLacks;
