// The units of this game that found cities (#2353), for the page's help to name: read from what a city can build and
//  the units' traits, so nothing here knows which rules or scenario it is.

import FoundsCities from '@civ-clone/base-unit-trait-founds-cities/FoundsCities';
import Game from '@civ-clone/core-game/Game';
import Unit from '@civ-clone/core-unit/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { hasTrait } from '@civ-clone/core-unit/traits';
import { inThisGame } from './requirements';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

export const cityFounders = (game: Game = defaultGame): string[] => {
  const { has } = inThisGame(game);

  return (game.availableCityBuildItems.entries() as unknown[])
    .filter(
      (Item): Item is typeof Unit =>
        typeof Item === 'function' &&
        Item.prototype instanceof Unit &&
        has(Item) &&
        hasTrait(Item as typeof Unit, FoundsCities, game.rules)
    )
    .map((Item) => typeNameOf(Item));
};

export default cityFounders;
