import Player from '@civ-clone/core-player/Player';
import PlayerGovernment from '@civ-clone/core-government/PlayerGovernment';
import {
  PlayerGovernmentRegistry,
  instance as playerGovernmentRegistryInstance,
} from '@civ-clone/core-government/PlayerGovernmentRegistry';

/** `player`'s government, or `null` under rules that have none, as Civilization IV has civics in place of them. */
export const governmentOf = (
  player: Player,
  playerGovernments: PlayerGovernmentRegistry = playerGovernmentRegistryInstance
): PlayerGovernment | null =>
  playerGovernments.filter(
    (playerGovernment) => playerGovernment.player() === player
  )[0] ?? null;

export default governmentOf;
