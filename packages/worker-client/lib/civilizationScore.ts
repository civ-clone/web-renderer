// The Civilization Score (#149), worked out in the worker by the engine's `Score` rules, so the UI only draws it.

import { score, scoreTerms } from '@civ-clone/core-score/lib/score';
import { GameResultRegistry } from '@civ-clone/core-turn-based-game/GameResultRegistry';
import Player from '@civ-clone/core-player/Player';
import { PlayerWorldRegistry } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import { CivilizationScore } from '@civ-clone/ui-protocol/reports';
import { workerRules } from '../workerRules';
import gameLacks from './gameLacks';

export type CivilizationScoreDependencies = {
  gameResults: GameResultRegistry;
  playerWorlds: PlayerWorldRegistry;
  rules: RuleRegistry;
};

export const civilizationScore = (
  player: Player,
  { gameResults, playerWorlds, rules }: CivilizationScoreDependencies
): CivilizationScore => {
  const gameResult = gameResults.get(),
    bonus = workerRules().conquestBonus(
      player,
      gameResults,
      playerWorlds,
      rules
    ),
    total = score(player, rules),
    // The rule set's wording for a term, where its numbers aren't the shared wording's (M2e): none under Civ1's.
    context = (term: string | null): { context?: string } => {
      const context = workerRules().scoreContext?.(term, rules) ?? null;

      return context === null ? {} : { context };
    },
    bonusContext = context(null).context,
    // By the names the score's terms have: `wonders`, `spaceship`, `pollution`, `future-technology`.
    lacking = gameLacks();

  return {
    terms: scoreTerms(player, rules)
      // Not a row for what this game has none of (#2353): Wonders, with none to build.
      .filter(({ term }) => !lacking.includes(term))
      .map(({ term, value }) => ({
        term,
        value,
        ...context(term),
      })),
    bonus,
    ...(bonusContext === undefined ? {} : { bonusContext }),
    // v474.05 shows the conquest bonus as the score when it's the higher.
    total: bonus === null ? total : Math.max(total, bonus),
    scoringComplete: gameResult?.scoringComplete() ?? false,
  };
};
