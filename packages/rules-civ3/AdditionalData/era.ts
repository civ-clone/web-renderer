import {
  PlayerResearchRegistry,
  instance as playerResearchRegistryInstance,
} from '@civ-clone/core-science/PlayerResearchRegistry';
import { eraIndex, eras } from '@civ-clone/civ3/science/lib/era';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import type { Era } from '@civ-clone/ui-worker-client/workerRules';
import Player from '@civ-clone/core-player/Player';

/** The era `player` is in, which the map draws their cities in (D9): Civ3 has four, so never classical or renaissance. */
export const era = (
  player: Player,
  playerResearchRegistry: PlayerResearchRegistry = playerResearchRegistryInstance
): Era => {
  try {
    return (
      eras[eraIndex(playerResearchRegistry.getByPlayer(player))] ?? 'ancient'
    );
  } catch {
    // A player with no research yet, as one is while it's added.
    return 'ancient';
  }
};

/** `era` for your own player: a rival's goes on its stand-in (`WorkerRules.era`). */
export const eraData = (): AdditionalData =>
  new AdditionalData(Player, 'era', (player: Player): Era => era(player));

export default eraData;
