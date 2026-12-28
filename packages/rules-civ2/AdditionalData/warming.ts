import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Player from '@civ-clone/core-player/Player';
import { globalWarmingState } from '@civ-clone/base-global-warming/lib/state';

/**
 * How near the world is to warming, for the status area's sun: `null` while nothing is, otherwise a stage from 0 to 3.
 *  Civ2 keeps the level Civ1 does, warning at 12 and warming above 16 (civ2-city-improvement's `warmingWarningLevel`
 *  and `warmingStrikeAboveLevel`), so its stages are Civ1's: one for every 4 levels, the last reached at the warning.
 */
export const warmingStage = (level: number): number | null =>
  level <= 0 ? null : Math.min(Math.trunc(level / 4), 3);

/** The same for every player: it only changes as a turn ends, so the player as each turn is handed over carries it. */
export const warming = (): AdditionalData =>
  new AdditionalData(Player, 'warming', (): number | null =>
    warmingStage(globalWarmingState().level)
  );

export default warming;
