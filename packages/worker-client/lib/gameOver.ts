import {
  CivilizationScore,
  GameOverCivilization,
  GameOverDetails,
} from '@civ-clone/ui-protocol/reports';
import GameResult from '@civ-clone/core-turn-based-game/GameResult';
import Player from '@civ-clone/core-player/Player';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { workerRules } from '../workerRules';
import { SCENARIO_REFUSED } from '@civ-clone/ui-protocol/lib/scenario';
import { isScenarioGame } from './scenarioGame';
import { gameNeverBegan } from './unbegunGame';

const civilizationOf = (player: Player): GameOverCivilization => {
  const leader = player.civilization().leader();

  return {
    civilization: typeNameOf(player.civilization().sourceClass()),
    leader: leader === null ? null : typeNameOf(leader.sourceClass()),
  };
};

export const gameOverDetails = (
  gameResult: GameResult,
  player: Player,
  {
    difficulty,
    discovery,
    hasMet,
    level,
    score,
    year,
    yearsPerTurn = null,
  }: {
    difficulty: string | null;
    discovery: string | null;
    hasMet: (player: Player) => boolean;
    level: number;
    score: CivilizationScore;
    year: number;
    // Where a turn is part of a year (`partYearsPerTurn`).
    yearsPerTurn?: number | null;
  },
  // A scenario's game (#2353) has its score and no rating, and with none it isn't entered in the Hall of Fame: the
  //  rating sets a whole game of Civilization beside its famous leaders, and the Hall of Fame ranks by it, with no
  //  word of which rules a game was played with.
  scenario: boolean = isScenarioGame()
): GameOverDetails => {
  const destroyed = gameResult.reason() === 'destroyed',
    // A scenario that couldn't place its opening (#2370) ended a game that never began: there is nothing to score,
    //  and nothing to go on with.
    refused = gameResult.reason() === SCENARIO_REFUSED || gameNeverBegan(),
    unscored = destroyed || refused,
    winner = gameResult.winner(),
    rated =
      unscored || scenario ? null : workerRules().rating(score.total, level);

  return {
    id: gameResult.id(),
    reason: gameResult.reason(),
    you: civilizationOf(player),
    winner:
      winner === null
        ? null
        : {
            ...civilizationOf(winner),
            you: winner === player,
            known: winner === player || hasMet(winner),
          },
    turn: gameResult.turn(),
    year,
    ...(yearsPerTurn === null ? {} : { yearsPerTurn }),
    difficulty,
    score: unscored ? null : score,
    rating: rated?.rating ?? null,
    famousLeader: rated?.famousLeader ?? null,
    // Under rules that rank by titles (Civ2's, M2e); left out under Civ1's, whose ending says what it always did.
    ...(rated?.title === undefined ? {} : { title: rated.title }),
    discovery: destroyed ? discovery : null,
    scoringComplete: gameResult.scoringComplete(),
    keepPlaying: !unscored,
  };
};

export default gameOverDetails;
