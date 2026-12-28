import {
  RuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import AnarchyDuration from '@civ-clone/base-government-change/Rules/AnarchyDuration';
import Player from '@civ-clone/core-player/Player';
import PlayerGovernment from '@civ-clone/core-government/PlayerGovernment';
import { ShorterAnarchy } from '@civ-clone/ui-protocol/types';
import Wonder from '@civ-clone/core-wonder/Wonder';
import { isObsolete } from '@civ-clone/base-wonder/lib/obsolete';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

const isWonder = (subject: unknown): subject is typeof Wonder =>
  typeof subject === 'function' && subject.prototype instanceof Wonder;

/**
 * The Wonder that shortens, or does away with, the Anarchy of a revolution (#2439): Civ1's Pyramids and Civ2's Statue
 *  of Liberty, from what the `AnarchyDuration` rules in play say of themselves. The one that works for the player now,
 *  if any does, and the shortest of those; `null` under rules with none, or once it's obsolete, when it does nothing for
 *  anyone.
 */
export const shorterAnarchyFor = (
  player: Player,
  ruleRegistry: RuleRegistry = ruleRegistryInstance
): ShorterAnarchy | null =>
  ruleRegistry
    .get(AnarchyDuration)
    .filter((rule) => rule.enabled())
    .flatMap((rule) =>
      rule
        .descriptions()
        .filter(
          ({ type, subject }) =>
            ['no_anarchy', 'anarchy_turns'].includes(type) &&
            isWonder(subject) &&
            !isObsolete(subject)
        )
        .map(
          ({ type, subject, value }): ShorterAnarchy => ({
            wonder: typeNameOf(subject as typeof Wonder),
            turns: type === 'no_anarchy' ? 0 : Number(value),
            active: rule.validate(player, 'chosen'),
          })
        )
    )
    .sort(
      (a, b) => Number(b.active) - Number(a.active) || a.turns - b.turns
    )[0] ?? null;

export const shorterAnarchy = (
  ruleRegistry: RuleRegistry = ruleRegistryInstance
): AdditionalData =>
  new AdditionalData(
    PlayerGovernment,
    'shorterAnarchy',
    (playerGovernment: PlayerGovernment): ShorterAnarchy | null =>
      shorterAnarchyFor(playerGovernment.player(), ruleRegistry)
  );

export default shorterAnarchy;
