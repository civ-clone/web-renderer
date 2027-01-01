// Telling another civilization to take its units off our land, as the person says it: a computer player answers an order
//  at once, and where its units go is told as the engine says it.

import { ActionHandler } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import { TellToLeave } from '@civ-clone/civ3/trespass/PlayerActions';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { tellToLeave } from '@civ-clone/civ3/trespass/lib/telling';

export const handleTellToLeave: ActionHandler<TellToLeave> = async (
  ctx,
  _action,
  playerAction
) => {
  tellToLeave(ctx.player(), playerAction.value(), defaultGame);

  ctx.patches.player();

  return false;
};

export default handleTellToLeave;
