// City states (#2299), as this game's plugins have them (base-city-state): the civilizations a game can only have as one,
//  the draw for a seat that leaves its city state to chance, and the mark on a city state's civilization that every page
//  draws it by.

import {
  MapToPlay,
  allowedCivilizations,
} from '@civ-clone/core-world-generator/Rules/CivilizationAllowed';
import {
  CityStateTypeClass,
  cityStateTypes as influenceTypes,
} from '@civ-clone/base-city-state-influence/CityStateType';
import { RANDOM, Seat } from '@civ-clone/ui-protocol/lib/seats';
import Civilization from '@civ-clone/core-civilization/Civilization';
import { Game } from '@civ-clone/core-game';
import { cityStateCivilizations } from '@civ-clone/base-city-state/CityState';
import { cityStateAttribute } from '@civ-clone/ui-protocol/lib/cityState';
import { isCityState } from '@civ-clone/base-city-state/cityStateOf';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

/** The civilizations `game` can only have as city states. None, where its plugins have no city states. */
export const cityStateTypes = (
  game: Pick<Game, 'extension'>
): (typeof Civilization)[] => [
  ...(game
    .extension(cityStateCivilizations)
    .entries() as (typeof Civilization)[]),
];

/**
 * The types a city state can be in `game`, each of which gives its friends something else (base-city-state-influence).
 *  None, where its plugins have no city states.
 */
const typesOfCityState = (
  game: Pick<Game, 'extension'>
): CityStateTypeClass[] => game.extension(influenceTypes).entries();

/** Those, by class name, for a page to choose from. */
export const cityStateTypeNames = (game: Pick<Game, 'extension'>): string[] =>
  typesOfCityState(game).map((CityStateType) => typeNameOf(CityStateType));

/** The type `seat` chose for its city state, or null when it's left to be dealt one. Throws for one the game hasn't. */
export const chosenCityStateType = (
  game: Pick<Game, 'extension'>,
  { cityStateType = RANDOM }: Seat
): CityStateTypeClass | null => {
  if (cityStateType === RANDOM) {
    return null;
  }

  const chosen = typesOfCityState(game).find(
    (CityStateType) => typeNameOf(CityStateType) === cityStateType
  );

  if (chosen === undefined) {
    throw new TypeError(
      `There is no type of city state called '${cityStateType}' to choose.`
    );
  }

  return chosen;
};

// How many times the players yet to choose are seated at random beside a city state, all of which have to succeed.
const TRIALS = 3;

/**
 * A city state for a seat that leaves it to chance: one of the game's own that the rules let play on `map` beside those
 *  `chosen`, or, with none of those left, any of its civilizations they do. It leaves room for `waiting` players yet to
 *  choose a civilization: on an Earth, one can keep several of its neighbours off the map. Null with none to draw.
 */
export const drawCityState = (
  game: Pick<Game, 'civilizations' | 'extension' | 'rules'>,
  chosen: readonly (typeof Civilization)[],
  map: MapToPlay,
  random: () => number,
  waiting: number = 0
): typeof Civilization | null => {
  const allowed = (
      types: (typeof Civilization)[],
      beside: readonly (typeof Civilization)[]
    ): (typeof Civilization)[] =>
      allowedCivilizations(
        types.filter((CivilizationType) => !beside.includes(CivilizationType)),
        beside,
        map,
        game.rules
      ),
    pick = <T>(from: T[]): T => from[Math.floor(random() * from.length)]!,
    civilizations = game.civilizations.entries() as (typeof Civilization)[],
    // Whether the players yet to choose all find a civilization beside `beside`, chosen one after another at random.
    seatsThem = (beside: (typeof Civilization)[]): boolean => {
      const all = [...beside];
      let left = allowed(civilizations, all);

      for (let player = 0; player < waiting; player++) {
        if (left.length === 0) {
          return false;
        }

        all.push(pick(left));
        left = allowed(left, all);
      }

      return true;
    };

  for (const types of [cityStateTypes(game), civilizations]) {
    const left = allowed(types, chosen);

    while (left.length > 0) {
      const drawn = pick(left);

      if (
        new Array(TRIALS).fill(0).every(() => seatsThem([...chosen, drawn]))
      ) {
        return drawn;
      }

      left.splice(left.indexOf(drawn), 1);
    }
  }

  return null;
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
