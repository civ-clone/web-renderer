// A seat's choices as the worker meets them (#865), moved out of the protocol, which says only what a seat is: the
//  civilization and leader it chose, resolved to classes and given to its player when the game starts.

import {
  MapToPlay,
  allowedCivilizations,
} from '@civ-clone/core-world-generator/Rules/CivilizationAllowed';
import { RANDOM, Seat } from '@civ-clone/ui-protocol/lib/seats';
import Civilization from '@civ-clone/core-civilization/Civilization';
import { IConstructor } from '@civ-clone/core-registry/Registry';
import { Game } from '@civ-clone/core-game';
import Leader from '@civ-clone/core-civilization/Leader';
import LeaderScale from '@civ-clone/core-civilization/LeaderScale';
import Player from '@civ-clone/core-player/Player';
import {
  TraitPlaceRegistry,
  instance as traitPlaceRegistryInstance,
} from '@civ-clone/core-civilization/TraitPlaceRegistry';
import { cityStateTypes } from './cityStates';
import { personalities } from '@civ-clone/base-leader-personality/Personality';
import { registerPersonalities } from '@civ-clone/base-leader-personality/registerPersonalities';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

export type SeatGame = Pick<
  Game,
  | 'attributes'
  | 'cityNames'
  | 'civilizations'
  | 'classes'
  | 'extension'
  | 'leaders'
  | 'traits'
>;

/** The civilizations already chosen for a seat, shared across one game's seats so that no two choose the same. */
export type TakenCivilizations = Set<IConstructor<Civilization>>;

/** A seat's choices resolved to classes, checked before any player exists. */
export type SeatChoice = {
  CivilizationType: IConstructor<Civilization> | null;
  LeaderType: IConstructor<Leader> | null;
};

/**
 * Resolve the civilization, and the leader, a seat chose, or throw for a choice that can't be met: a name nothing
 * answers to, a leader without a civilization or of another one, or a civilization already chosen for a seat. `taken`
 * is shared across one game's seats. `random` or nothing leaves that choice to be drawn (`drawSeatChoice`), or to the
 * `world:built` rules, which keep whatever is set beforehand (civ1-player). A city state's seat can also have a
 * civilization that is only ever one (#2299); with none in the game, its plugins have no city states, and the seat is
 * refused.
 */
export const resolveSeatChoice = (
  seat: Seat,
  game: SeatGame,
  taken: TakenCivilizations = new Set()
): SeatChoice => {
  const civilizationName = seat.civilization ?? RANDOM,
    leaderName = seat.leader ?? RANDOM,
    cityStates = seat.cityState ? cityStateTypes(game as Game) : [];

  if (seat.cityState && cityStates.length === 0) {
    throw new TypeError('This game has no city states to seat.');
  }

  if (civilizationName === RANDOM) {
    if (leaderName !== RANDOM) {
      throw new TypeError(
        `A leader (${leaderName}) can only be chosen with a civilization.`
      );
    }

    return { CivilizationType: null, LeaderType: null };
  }

  const CivilizationType = [
    ...cityStates,
    ...game.civilizations.entries(),
  ].find((Available) => typeNameOf(Available) === civilizationName);

  if (!CivilizationType) {
    throw new TypeError(
      `There is no civilization called '${civilizationName}' to choose.`
    );
  }

  if (taken.has(CivilizationType)) {
    throw new TypeError(`'${civilizationName}' is chosen for two seats.`);
  }

  taken.add(CivilizationType);

  if (leaderName === RANDOM) {
    return { CivilizationType, LeaderType: null };
  }

  const LeaderType = game.leaders
    .getByCivilization(CivilizationType)
    .find((Available) => typeNameOf(Available) === leaderName);

  if (!LeaderType) {
    throw new TypeError(
      `${civilizationName} has no leader called '${leaderName}'.`
    );
  }

  return { CivilizationType, LeaderType };
};

/**
 * What a person's seat left to chance, drawn (#2350): the setup asked them already, so they aren't asked again as the game
 *  starts. A civilization the rules let play on `map` beside those `chosen` for the other seats, or, with none of those
 *  left, any other, as a player choosing one as the game starts is offered (base-player's `seatPlayers`); and one of
 *  its leaders. What the seat chose is kept.
 */
export const drawSeatChoice = (
  { CivilizationType, LeaderType }: SeatChoice,
  chosen: readonly (typeof Civilization)[],
  map: MapToPlay,
  game: Pick<Game, 'civilizations' | 'leaders' | 'rules'>,
  random: () => number
): SeatChoice => {
  // Only a real choice takes a random number: one with a single leader leaves the game's sequence as it was.
  const pick = <T>(from: T[]): T | null =>
      from[from.length > 1 ? Math.floor(random() * from.length) : 0] ?? null,
    draw = (): IConstructor<Civilization> | null => {
      const left = (
          game.civilizations.entries() as (typeof Civilization)[]
        ).filter((Available) => !chosen.includes(Available)),
        allowed = allowedCivilizations(left, chosen, map, game.rules);

      return pick(
        allowed.length > 0 ? allowed : left
      ) as IConstructor<Civilization> | null;
    },
    Drawn = CivilizationType ?? draw();

  return {
    CivilizationType: Drawn,
    LeaderType:
      LeaderType ??
      (Drawn === null ? null : pick(game.leaders.getByCivilization(Drawn))),
  };
};

/** Give `player` what its seat chose, as `resolveSeatChoice` resolved it. */
export const applySeatChoice = (
  player: Player,
  { CivilizationType, LeaderType }: SeatChoice,
  game: SeatGame
): void => {
  if (CivilizationType === null) {
    return;
  }

  const civilization = new CivilizationType(game.attributes, game.cityNames);

  player.setCivilization(civilization);

  if (LeaderType !== null) {
    civilization.setLeader(new LeaderType(game.traits));
  }
};

/** Where a seat's player is to stand, by scale. */
export type SeatPlaces = [typeof LeaderScale, number][];

/**
 * The places a seat was given of its own (civ-clone/web-renderer#2361), resolved to the scales they are on, or throw
 *  for a scale no trait here has a place on. Checked before any player exists, as its other choices are.
 */
export const resolveSeatPersonality = (
  seat: Seat,
  traitPlaceRegistry: TraitPlaceRegistry = traitPlaceRegistryInstance
): SeatPlaces => {
  const scales = [
    ...new Set(traitPlaceRegistry.entries().map((place) => place.scale())),
  ];

  return Object.entries(seat.personality ?? {}).map(
    ([name, value]): [typeof LeaderScale, number] => {
      const ScaleType = scales.find(
        (Available) => typeNameOf(Available) === name
      );

      if (!ScaleType) {
        throw new TypeError(
          `There is no '${name}' for a seat to stand on: there ${
            scales.length === 1 ? 'is' : 'are'
          } ${scales.map((Available) => typeNameOf(Available)).join(', ')}.`
        );
      }

      return [ScaleType, value];
    }
  );
};

/**
 * Give `player` the places its seat was given, as `resolveSeatPersonality` resolved them: it stands there whoever its
 *  leader is, and a save keeps it. A seat given none leaves the game holding nothing for its player.
 */
export const applySeatPersonality = (
  player: Player,
  places: SeatPlaces,
  game: SeatGame
): void => {
  if (places.length === 0) {
    return;
  }

  // For a save to name it, whichever rules are being played.
  registerPersonalities(game);

  const personality = game.extension(personalities).forPlayer(player);

  places.forEach(([ScaleType, value]) =>
    personality.setPlace(ScaleType, value)
  );
};
