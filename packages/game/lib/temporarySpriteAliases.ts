// TEMPORARY SHIM (#2353), to be deleted: what @civ-clone/ui-three-kingdoms' page part should register itself, kept
//  here so the scenario's units and buildings can be seen with pictures before the plugin says so. Once its page part
//  registers `spriteAliases`, this file and its one use in `uiPackages.ts` go.

import { SpriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';

/** The sprites each UI package borrows, by the package's name, until the package says so itself. */
export const temporarySpriteAliases: { [uiPackage: string]: SpriteAliases } = {
  '@civ-clone/ui-three-kingdoms': {
    'units/migrants': 'units/settlers',
    'units/halberdier': ['units/pikeman', 'units/spearman'],
    'units/crossbowman': ['units/archer', 'units/swordman'],
    'units/lancer': ['units/knight', 'units/horseman'],
    'units/towership': 'units/trireme',
    'city-improvements/beacontower': 'city-improvements/barracks',
    'city-improvements/ancestralshrine': 'city-improvements/temple',
  },
};

export default temporarySpriteAliases;
