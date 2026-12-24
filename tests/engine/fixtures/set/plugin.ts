// A test-only set's own plugin (#2352), for `tests/engine/pluginSets.ts`: it registers an advance of its own as it is
//  imported, as an engine plugin registers what it brings, so a game says whether it was loaded.
import Advance from '@civ-clone/core-science/Advance';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

export class SetFixtureAdvance extends Advance {}

defaultGame.advances.register(SetFixtureAdvance);
