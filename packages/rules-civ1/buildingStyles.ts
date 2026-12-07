import {
  American,
  Aztec,
  Babylonian,
  Chinese,
  Egyptian,
  English,
  French,
  German,
  Greek,
  Indian,
  Mongol,
  Roman,
  Russian,
  Zulu,
} from '@civ-clone/civ1-civilization/Civilizations';
import {
  AttributeRegistry,
  instance as attributeRegistryInstance,
} from '@civ-clone/core-civilization/AttributeRegistry';
import {
  Australian,
  Brazilian,
  Chukchi,
  Ethiopian,
  Inca,
  Indonesian,
  Japanese,
  Khmer,
  Kongo,
  Malian,
  Sioux,
  Viking,
} from '@civ-clone/civ1-world-civilizations/Civilizations';
import Attribute from '@civ-clone/core-civilization/Attribute';
import type { BuildingStyle } from '@civ-clone/ui-worker-client/workerRules';
import type Civilization from '@civ-clone/core-civilization/Civilization';

/**
 * The tradition each civilization's buildings are built in, for the 3D map (`BuildingStyle`). Civ1's fourteen as Civ2
 *  draws the same tribes (its `cityStyle`, RULES.TXT's @LEADERS); the rest of the world's by where they are.
 */
export const buildingStyles: readonly [typeof Civilization, BuildingStyle][] = [
  [Aztec, 'earthen'],
  [Babylonian, 'earthen'],
  [Egyptian, 'earthen'],
  [Mongol, 'earthen'],
  [Zulu, 'earthen'],
  [American, 'stone'],
  [Greek, 'stone'],
  [Roman, 'stone'],
  [Chinese, 'eastern'],
  [Indian, 'eastern'],
  [English, 'timber'],
  [French, 'timber'],
  [German, 'timber'],
  [Russian, 'timber'],
  // The rest of the world's (`civ1-world-civilizations`): as Civ2 draws those it has (Japanese, Viking, Sioux), the
  //  others by where they are.
  [Ethiopian, 'earthen'],
  [Inca, 'earthen'],
  [Kongo, 'earthen'],
  [Malian, 'earthen'],
  [Sioux, 'earthen'],
  [Brazilian, 'stone'],
  [Indonesian, 'eastern'],
  [Japanese, 'eastern'],
  [Khmer, 'eastern'],
  [Australian, 'timber'],
  [Chukchi, 'timber'],
  [Viking, 'timber'],
];

/** Gives each civilization its `buildingStyle` attribute, which the 3D map reads with its other attributes. */
export const registerBuildingStyles = (
  attributeRegistry: AttributeRegistry = attributeRegistryInstance
): void =>
  buildingStyles.forEach(([CivilizationType, style]) =>
    attributeRegistry.register(
      new Attribute(CivilizationType, 'buildingStyle', style)
    )
  );

export default registerBuildingStyles;
