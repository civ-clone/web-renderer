import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import type { PeopleOrders } from '@civ-clone/ui-protocol/peopleOrders';
import { ConstructBuilding } from '@civ-clone/civ4/great-people/Actions/ConstructBuilding';
import Spaceship from '@civ-clone/core-spaceship/Spaceship';
import SpreadReligion from '@civ-clone/core-religion/SpreadReligion';
import { LeadUnit } from '@civ-clone/civ4/great-people/Actions/LeadUnit';
import {
  cultureOf,
  nextLevelAt,
  shareOf,
  unrestIn,
} from '@civ-clone/civ4/culture/lib/cityCulture';
import { flightTurns, turnsLeft } from '@civ-clone/civ4/projects/lib/ship';
import { hasMet } from '@civ-clone/civ4/diplomacy/lib/hasMet';
import { canDraft } from '@civ-clone/civ4/civics/lib/draft';
import { citizensToHurry } from '@civ-clone/civ4/civics/lib/hurry';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { strikeTargets } from '@civ-clone/civ4/nuclear/lib/weapons';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/** What a city's people can be ordered to do now, for its own player's city screen. */
export const peopleOrdersOf = (city: City): PeopleOrders | null => {
  if (city.destroyed()) {
    return null;
  }

  const UnitType = canDraft(city, defaultGame);

  return {
    hurry: citizensToHurry(city, defaultGame),
    draft: UnitType === null ? null : { _: UnitType.name },
  };
};

/** What a city has gathered of culture, when its borders grow, and what those its owner has met have of it. */
export const heritageOf = (city: City) => {
  if (city.destroyed()) {
    return null;
  }

  const player = city.player();

  return {
    gathered: Math.floor(cultureOf(city, defaultGame)),
    next: nextLevelAt(city, defaultGame),
    foreigners: [],
    shares: defaultGame.players
      .entries()
      .filter((other) => other !== player && hasMet(player, other, defaultGame))
      .map((other) => ({
        player: other,
        percent: shareOf(city, other, defaultGame),
      }))
      .filter(({ percent }) => percent > 0),
    unrest: unrestIn(city, defaultGame),
  };
};

/** What there is to choose between for an order that a unit may have for more than one of something. */
const choices = (): AdditionalData[] => [
  new AdditionalData(
    ConstructBuilding,
    'targets',
    (action: ConstructBuilding) =>
      action.choices().map((building) => building.name)
  ),
  new AdditionalData(LeadUnit, 'targets', (action: LeadUnit) =>
    action.choices().map((unit) => unit.id())
  ),
  // Its button says which.
  new AdditionalData(SpreadReligion, 'religion', (action: SpreadReligion) =>
    typeNameOf(action.religion().religion())
  ),
];

/** A ship's flight, in turns. */
export const flightOf = (
  spaceship: Spaceship
): { turns: number; left: number | null } => ({
  turns: flightTurns(spaceship),
  left: turnsLeft(spaceship, defaultGame),
});

/** Where a unit can be sent that isn't beside it, by the order's name, or `null` for one with nowhere to be. */
export const actionTargetsOf = (
  unit: Unit
): { [action: string]: Tile[] } | null => {
  const targets =
    unit.destroyed() || unit.moves().value() <= 0
      ? []
      : strikeTargets(unit, defaultGame);

  return targets.length === 0 ? null : { NuclearAttack: targets };
};

export const additionalData = (): AdditionalData[] => [
  ...choices(),
  new AdditionalData(City, 'heritage', heritageOf),
  new AdditionalData(City, 'peopleOrders', peopleOrdersOf),
  new AdditionalData(Spaceship, 'flight', flightOf),
  new AdditionalData(Unit, 'actionTargets', actionTargetsOf),
];

export default additionalData;
