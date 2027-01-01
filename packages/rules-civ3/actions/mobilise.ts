// Turning the civilization to making war, as the person orders it: what their cities make and may build changes at once.

import { ActionHandler } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import { Mobilise } from '@civ-clone/civ3/mobilisation/PlayerActions';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { mobilise } from '@civ-clone/civ3/mobilisation/lib/mobilise';

export const handleMobilise: ActionHandler<Mobilise> = async (
  ctx,
  _action,
  playerAction
) => {
  mobilise(playerAction.value(), defaultGame);

  ctx.patches.player();

  return false;
};

export default handleMobilise;
