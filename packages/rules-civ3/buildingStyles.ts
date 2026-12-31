import {
  American,
  Arabian,
  Aztec,
  Babylonian,
  Byzantine,
  Carthaginian,
  Celtic,
  Chinese,
  Dutch,
  Egyptian,
  English,
  French,
  German,
  Greek,
  Hittite,
  Inca,
  Indian,
  Iroquois,
  Japanese,
  Korean,
  Mayan,
  Mongol,
  Ottoman,
  Persian,
  Portuguese,
  Roman,
  Russian,
  Spanish,
  Sumerian,
  Viking,
  Zulu,
} from '@civ-clone/civ3/civilization/Civilizations';
import {
  AttributeRegistry,
  instance as attributeRegistryInstance,
} from '@civ-clone/core-civilization/AttributeRegistry';
import Attribute from '@civ-clone/core-civilization/Attribute';
import type { BuildingStyle } from '@civ-clone/ui-worker-client/workerRules';
import type Civilization from '@civ-clone/core-civilization/Civilization';

/**
 * The tradition each civilization's buildings are built in, for the 3D map (`BuildingStyle`). The civilizations of the
 *  other games keep the style they have there.
 */
export const buildingStyles: readonly [typeof Civilization, BuildingStyle][] = [
  [Aztec, 'earthen'],
  [Babylonian, 'earthen'],
  [Celtic, 'earthen'],
  [Egyptian, 'earthen'],
  [Hittite, 'earthen'],
  [Inca, 'earthen'],
  [Iroquois, 'earthen'],
  [Mayan, 'earthen'],
  [Mongol, 'earthen'],
  [Persian, 'earthen'],
  [Sumerian, 'earthen'],
  [Zulu, 'earthen'],
  [American, 'stone'],
  [Arabian, 'stone'],
  [Byzantine, 'stone'],
  [Carthaginian, 'stone'],
  [Greek, 'stone'],
  [Ottoman, 'stone'],
  [Portuguese, 'stone'],
  [Roman, 'stone'],
  [Chinese, 'eastern'],
  [Indian, 'eastern'],
  [Japanese, 'eastern'],
  [Korean, 'eastern'],
  [Dutch, 'timber'],
  [English, 'timber'],
  [French, 'timber'],
  [German, 'timber'],
  [Russian, 'timber'],
  [Spanish, 'timber'],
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
