import Player from '@civ-clone/core-player/Player';
import { RelationRegistries, currentWorkerRules } from '../workerRules';
import { mayOpenTalks as allowedByRule } from '@civ-clone/base-diplomacy/lib/mayOpenTalks';

const allowedBySet = (
  player: Player,
  other: Player,
  registries: RelationRegistries
): boolean =>
  currentWorkerRules()?.mayOpenTalks?.(player, other, registries) ?? false;

/**
 * Whether `player` may open talks with `other`, from the Foreign Advisor: as the rule set has it
 *  (`WorkerRules.mayOpenTalks`), or where a rule of the game's says so (`MayOpenTalks`), as an add-on's may.
 */
export const mayOpenTalks = (
  player: Player,
  other: Player,
  registries: RelationRegistries
): boolean =>
  allowedBySet(player, other, registries) ||
  allowedByRule(registries, player, other);

/** Whether only a rule of the game's lets them, so that the talks aren't the rule set's own to hold. */
export const isOpenedByRule = (
  player: Player,
  other: Player,
  registries: RelationRegistries
): boolean =>
  !allowedBySet(player, other, registries) &&
  allowedByRule(registries, player, other);

export default mayOpenTalks;
