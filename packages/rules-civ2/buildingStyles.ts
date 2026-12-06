import {
  AttributeRegistry,
  instance as attributeRegistryInstance,
} from '@civ-clone/core-civilization/AttributeRegistry';
import Attribute from '@civ-clone/core-civilization/Attribute';
import type { BuildingStyle } from '@civ-clone/ui-worker-client/workerRules';
import leaderRows from '@civ-clone/civ2-civilization/data/leaders';

/** Civ2's four city styles (CITIES.GIF's rows, RULES.TXT's @LEADERS), as the 3D map's traditions (`BuildingStyle`). */
export const STYLES: readonly BuildingStyle[] = [
  'earthen',
  'stone',
  'eastern',
  'timber',
];

/** Gives each of Civ2's tribes its `buildingStyle` attribute, from its city style, for the 3D map. */
export const registerBuildingStyles = (
  attributeRegistry: AttributeRegistry = attributeRegistryInstance
): void =>
  leaderRows.forEach(({ Leader, cityStyle }) => {
    const style = STYLES[cityStyle];

    if (style !== undefined) {
      attributeRegistry.register(
        new Attribute(Leader.civilization(), 'buildingStyle', style)
      );
    }
  });

export default registerBuildingStyles;
