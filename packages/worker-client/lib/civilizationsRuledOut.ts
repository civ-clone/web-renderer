import {
  MapToPlay,
  civilizationAllowed,
} from '@civ-clone/core-world-generator/Rules/CivilizationAllowed';
import {
  RuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import type {
  CivilizationsRuledOutQuery,
  SetupMap,
} from '@civ-clone/ui-protocol/Requests/CivilizationsRuledOut';
import {
  CivilizationRegistry,
  instance as civilizationRegistryInstance,
} from '@civ-clone/core-civilization/CivilizationRegistry';
import Civilization from '@civ-clone/core-civilization/Civilization';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

/**
 * The map a game set up with `map` is played on, as the rules are asked about it before the world is built
 *  (`CivilizationAllowed`): the Earth is the generator both Earths, Civilization's and Civilization II's, call `'earth'`
 *  (`World#generatorId()`), and a random map's generator has no id.
 */
export const mapToPlayFor = (map: SetupMap): MapToPlay => ({
  topologyId: map.topologyId,
  generatorId: map.earth ? 'earth' : null,
  width: map.width,
  height: map.height,
});

/**
 * For each seat, the class names of the civilizations still to be chosen that the rules (`CivilizationAllowed`) don't
 *  let play on the map beside the other seats' choices (#2298). A seat's own choice is among them where it can't play
 *  beside the others. Names that aren't civilizations of the game's are passed over.
 */
export const civilizationsRuledOut = (
  { map, seats }: CivilizationsRuledOutQuery,
  civilizationRegistry: Pick<
    CivilizationRegistry,
    'entries'
  > = civilizationRegistryInstance,
  ruleRegistry: RuleRegistry = ruleRegistryInstance
): string[][] => {
  const civilizations =
      civilizationRegistry.entries() as (typeof Civilization)[],
    byName = new Map(
      civilizations.map((CivilizationType) => [
        typeNameOf(CivilizationType),
        CivilizationType,
      ])
    ),
    chosen = seats.map((name) =>
      name === null ? null : byName.get(name) ?? null
    ),
    asked = mapToPlayFor(map);

  return chosen.map((own, index) => {
    const others = chosen.filter(
      (CivilizationType, otherIndex): CivilizationType is typeof Civilization =>
        otherIndex !== index && CivilizationType !== null
    );

    if (others.length === 0) {
      return [];
    }

    return civilizations
      .filter(
        (CivilizationType) =>
          !others.includes(CivilizationType) &&
          !civilizationAllowed(CivilizationType, others, asked, ruleRegistry)
      )
      .map((CivilizationType) => typeNameOf(CivilizationType));
  });
};

export default civilizationsRuledOut;
