// A test-only add-on's plugin (#1817), for `tests/engine/addOns.ts`: it registers an advance of its own as it is
//  imported, as an engine plugin registers what it brings, so a game says whether it was loaded.
import Advance from '@civ-clone/core-science/Advance';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

export class AddOnFixtureAdvance extends Advance {}

defaultGame.advances.register(AddOnFixtureAdvance);
