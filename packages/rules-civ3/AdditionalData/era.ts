import {
  PlayerResearchRegistry,
  instance as playerResearchRegistryInstance,
} from '@civ-clone/core-science/PlayerResearchRegistry';
import { eraIndex, eras } from '@civ-clone/civ3/science/lib/era';
import {
  CultureGroup,
  civilizationEntry,
} from '@civ-clone/civ3/civilization/civilizationTable';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import type { Era } from '@civ-clone/ui-worker-client/workerRules';
import City from '@civ-clone/core-city/City';
import type Civilization from '@civ-clone/core-civilization/Civilization';
import Player from '@civ-clone/core-player/Player';

/** The era `player` is in, which the map draws their cities in (D9): Civ3 has four, so never classical or renaissance. */
export const era = (
  player: Player,
  playerResearchRegistry: PlayerResearchRegistry = playerResearchRegistryInstance
): Era => {
  try {
    return (
      eras[eraIndex(playerResearchRegistry.getByPlayer(player))] ?? 'ancient'
    );
  } catch {
    // A player with no research yet, as one is while it's added.
    return 'ancient';
  }
};

/** `era` for your own player: a rival's goes on its stand-in (`WorkerRules.era`). */
export const eraData = (): AdditionalData =>
  new AdditionalData(Player, 'era', (player: Player): Era => era(player));

/** What the map draws a city from: its owner's era, and which era's citizens it has. */
type CityStyle = {
  era: Era;
  people: Exclude<Era, 'medieval'>;
  culture?: CultureGroup;
  larger: boolean;
};

/** The culture `player`'s people are of, which their faces are drawn by: none for a civilization the game has no entry for. */
const cultureOf = (player: Player): CultureGroup | undefined =>
  player.civilization() === null
    ? undefined
    : civilizationEntry(
        player.civilization()!.sourceClass<typeof Civilization>()
      )?.cultureGroup;

/** The era a city's picture is of, its owner's: for a set of art with one for each (Civ3's). */
export const cityStyle = (city: City): CityStyle => {
  const now = era(city.player()),
    culture = cultureOf(city.player());

  return {
    era: now,
    // The citizens of the set that has them for each era, Civ2's, have no Middle Ages.
    people: now === 'medieval' ? 'renaissance' : now,
    ...(culture === undefined ? {} : { culture }),
    larger: false,
  };
};

/** `cityStyle` for one's own city: a rival's goes on its stand-in (`WorkerRules.cityStyle`). */
export const cityStyleData = (): AdditionalData =>
  new AdditionalData(City, 'style', cityStyle);

export default eraData;
