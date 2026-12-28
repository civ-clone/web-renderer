import {
  AttributeRegistry,
  instance as attributeRegistryInstance,
} from '@civ-clone/core-civilization/AttributeRegistry';
import Attribute from '@civ-clone/core-civilization/Attribute';
import leaderRows from '@civ-clone/civ2-civilization/data/leaders';

/**
 * The themes of the 14 tribes Civ1 has too, by class name, as tune ids in Civ1's sound driver: Civ2's games play
 *  Civ1's music, so these tribes sound as they do there (civ1-civilization's `nationalThemes`). The other seven have
 *  none of their own, and play the main theme where a long one is wanted.
 */
export const THEMES: { [name: string]: { long: number; short: number } } = {
  American: { long: 5, short: 19 },
  Aztec: { long: 6, short: 20 },
  Egyptian: { long: 7, short: 21 },
  Zulu: { long: 8, short: 22 },
  French: { long: 9, short: 23 },
  Roman: { long: 10, short: 24 },
  Russian: { long: 11, short: 25 },
  Greek: { long: 12, short: 26 },
  English: { long: 13, short: 27 },
  Babylonian: { long: 14, short: 28 },
  Chinese: { long: 15, short: 29 },
  Mongol: { long: 16, short: 30 },
  Indian: { long: 17, short: 31 },
  German: { long: 18, short: 32 },
};

/** Gives each of those tribes its `nationalTheme` attribute, once each, however many leaders it has. */
export const registerNationalThemes = (
  attributeRegistry: AttributeRegistry = attributeRegistryInstance
): void =>
  new Set(leaderRows.map(({ Leader }) => Leader.civilization())).forEach(
    (CivilizationType) => {
      const theme = THEMES[CivilizationType.name];

      if (theme !== undefined) {
        attributeRegistry.register(
          new Attribute(CivilizationType, 'nationalTheme', theme)
        );
      }
    }
  );

export default registerNationalThemes;
