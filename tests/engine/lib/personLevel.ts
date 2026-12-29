// Two stand-ins for a person who keeps up (civ-clone/web-renderer#1133), as the seat `lib/personSeats` makes a person's
//  is played weakly, and Civ2 prices a computer player's research by how far it is ahead of the leading person:
//  - `keepPeopleLevel` gives people advances every few turns, until they know as many as the computer players. Those
//    can then be traded for or stolen, as a strong person's can.
//  - `priceAgainst` gives nobody anything, and only prices research as if the person knew as many, so what's left of a
//    difference comes from something else about having a person in the game.
//  `tools/soak.js --person-level` and `--research-reference` ask for them. They measure: no game plays so.

import {
  costInputs,
  numberOfAdvances,
  rateMultiplier,
} from '@civ-clone/civ2-science/Rules/Research/cost';
import Advance from '@civ-clone/core-science/Advance';
import { COST_RULE } from '@civ-clone/civ2-science/RuleIds';
import Cost from '@civ-clone/core-science/Rules/Cost';
import Effect from '@civ-clone/core-rule/Effect';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as gameDifficultyRegistryInstance } from '@civ-clone/core-difficulty/GameDifficultyRegistry';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import isHuman from '@civ-clone/base-difficulty/lib/isHuman';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import researchCost from '@civ-clone/civ2-science/lib/cost';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';

/** The computer players' median (the lower of the middle two), or the most any of them knows. */
export type Level = 'median' | 'leader';

const EVERY = 10;

const levelOf = (counts: number[], level: Level): number => {
  const sorted = [...counts].sort((a, b) => a - b);

  return sorted.length === 0
    ? 0
    : sorted[level === 'leader' ? sorted.length - 1 : (sorted.length - 1) >> 1];
};

// The research of the players still in the game, barbarians left out, by whether a person has the seat.
const researchOf = (people: boolean): PlayerResearch[] =>
  playerRegistryInstance
    .entries()
    .filter(
      (player) =>
        !isBarbarian(player) &&
        isHuman(player, clientRegistryInstance) === people
    )
    .map((player) => playerResearchRegistryInstance.getByPlayer(player));

/** Gives each person the advances it lacks of the computer players' `level`, the first it could research each time. */
export const levelPeople = (level: Level): void => {
  const target = levelOf(researchOf(false).map(numberOfAdvances), level);

  researchOf(true).forEach((research) => {
    while (numberOfAdvances(research) < target) {
      const next = research
        .available()
        .find((AdvanceType: typeof Advance) => !AdvanceType.repeatable);

      if (next === undefined) {
        return;
      }

      research.addAdvance(next);
    }
  });
};

/** Does so every ten turns. Called once the set has loaded, before the game starts. */
export const keepPeopleLevel = (level: Level): void => {
  engine.on('turn:start', (): void => {
    if (turnInstance.value() % EVERY === 0) {
      levelPeople(level);
    }
  });
};

/** From here on research costs what it would if the leading person knew as many advances as the computer players' `level`. */
export const priceAgainst = (level: Level): void => {
  const context = {
    clientRegistry: clientRegistryInstance,
    gameDifficultyRegistry: gameDifficultyRegistryInstance,
    playerResearchRegistry: playerResearchRegistryInstance,
    playerWorldRegistry: playerWorldRegistryInstance,
    ruleRegistry: ruleRegistryInstance,
    turn: turnInstance,
  };

  ruleRegistryInstance.replace(
    COST_RULE,
    new Cost(
      COST_RULE,
      new Effect((_: typeof Advance, research: PlayerResearch): number =>
        researchCost(
          {
            ...costInputs(context, research),
            reference: levelOf(researchOf(false).map(numberOfAdvances), level),
          },
          rateMultiplier(context, research)
        )
      )
    )
  );
};
