// A plugin that comes with the test-only add-on (#1817) in a game that also has what it waits for: it marks that it
//  was loaded, and whether the add-on's plugin was in before it. It imports nothing of the add-on's, so that only
//  the order the game loads them in puts the add-on first.
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

(globalThis as { addOnFixtureGlue?: boolean }).addOnFixtureGlue =
  defaultGame.advances
    .entries()
    .some((Advance) => typeNameOf(Advance) === 'AddOnFixtureAdvance');
