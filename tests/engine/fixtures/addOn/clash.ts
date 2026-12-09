// A test-only add-on's plugin (#1817) whose class shares its name with one of the set's, as two plugins written apart
//  might: `tests/engine/addOns.ts` checks that loading a game with it says so. Its type differs, so the save format
//  takes both, and only the name the page is sent is shared.
import Advance from '@civ-clone/core-science/Advance';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

export class Alphabet extends Advance {
  static type = 'AddOnFixtureAlphabet';
}

defaultGame.advances.register(Alphabet);
