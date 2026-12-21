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
import Attribute from '@civ-clone/core-civilization/Attribute';
import type { BuildingStyle } from '@civ-clone/ui-worker-client/workerRules';
import type Civilization from '@civ-clone/core-civilization/Civilization';

/**
 * The tradition each civilization's buildings are built in, for the 3D map (`BuildingStyle`). Civ1's fourteen as Civ2
 *  draws the same tribes (its `cityStyle`, RULES.TXT's @LEADERS). The Civilizations add-on's (#2298) gives its own
 *  theirs (`ui-civilizations`).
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
