import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Player from '@civ-clone/core-player/Player';
import { globalWarmingState } from '@civ-clone/base-global-warming/lib/state';
import { sunStage } from '@civ-clone/civ1-world/lib/globalWarming';

/**
 * How near the world is to warming, as the sun in the original's status window shows it (#365): `null` while nothing
 *  is, otherwise a stage from 0 to 3. The same for every player. The level is kept in a `PendingEffect`, which the
 *  renderer is never sent, and it only changes as a turn ends, so the player as each turn is handed over carries it.
 */
export const warming = (): AdditionalData =>
  new AdditionalData(Player, 'warming', (): number | null =>
    sunStage(globalWarmingState().level)
  );

export default warming;
