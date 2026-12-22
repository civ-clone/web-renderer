// City states (#2299), as this game's plugins have them (base-city-state): the civilizations a game can only have as one,
//  the draw for a seat that leaves its city state to chance, and the mark on a city state's civilization that every page
//  draws it by.

import {
  MapToPlay,
  allowedCivilizations,
} from '@civ-clone/core-world-generator/Rules/CivilizationAllowed';
import Civilization from '@civ-clone/core-civilization/Civilization';
import { Game } from '@civ-clone/core-game';
import { cityStateCivilizations } from '@civ-clone/base-city-state/CityState';
import { cityStateAttribute } from '@civ-clone/ui-protocol/lib/cityState';
import { isCityState } from '@civ-clone/base-city-state/cityStateOf';

/** The civilizations `game` can only have as city states. None, where its plugins have no city states. */
export const cityStateTypes = (
  game: Pick<Game, 'extension'>
): (typeof Civilization)[] => [
  ...(game
    .extension(cityStateCivilizations)
    .entries() as (typeof Civilization)[]),
];

/**
 * A city state for a seat that leaves it to chance: one of the game's own that the rules let play on `map` beside those
 *  `chosen`, or, with none of those left, any of its civilizations they do. Null with nothing left to draw.
 */
export const drawCityState = (
  game: Pick<Game, 'civilizations' | 'extension' | 'rules'>,
  chosen: readonly (typeof Civilization)[],
  map: MapToPlay,
  random: () => number
): typeof Civilization | null => {
  const allowed = (types: (typeof Civilization)[]): (typeof Civilization)[] =>
    allowedCivilizations(
      types.filter((CivilizationType) => !chosen.includes(CivilizationType)),
      chosen,
      map,
      game.rules
    );

  let left = allowed(cityStateTypes(game));

  if (left.length === 0) {
    left = allowed(game.civilizations.entries() as (typeof Civilization)[]);
  }

  return left[Math.floor(random() * left.length)] ?? null;
};

/**
 * Marks each city state's civilization, for the pages to tell it by. The mark isn't saved, as the game's list of them
 *  is, so a loaded game's are marked again.
 */
export const markCityStates = (
  game: Pick<Game, 'extension' | 'players'>
): void =>
  game.players
    .entries()
    .filter((player) => isCityState(game as Game, player))
    .forEach((player) => {
      const civilization = player.civilization();

      if (
        !civilization
          .attributes()
          .some((attribute) => attribute.name() === cityStateAttribute)
      ) {
        civilization.setAttribute(cityStateAttribute, true);
      }
    });
