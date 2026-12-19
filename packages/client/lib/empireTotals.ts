import { City, Player } from '@civ-clone/ui-protocol/types';
import { PlayerGoldFigure, playerGoldFigures } from './playerGold';
import isAnarchy from './government';
import { reduceKnownYields } from './yieldMap';
import { researchPerTurn } from './playerYields';
import { turnsAt } from './cityTurns';

export type EmpireTotals = {
  anarchy: boolean;
  // Cities that would riot as things stand.
  disorder: number;
  // The cities', with what comes from elsewhere.
  gold: number;
  // What comes from elsewhere, or is paid there (`playerGold`).
  goldElsewhere: PlayerGoldFigure[];
  research: number;
  // The `PlayerDetails.Researching.detail` context: researching or not, and in Anarchy or not.
  researchContext: string;
  researchTurns: number;
};

/**
 * What the empire makes a turn, its cities' from their yields as the engine sends them (#274): the gold and research, the
 *  turns to the next advance, and how many cities would riot. The top bar shows them, and the trade rates window shows
 *  them changing as the rates do (#1058).
 */
export const empireTotals = (player: Player): EmpireTotals => {
  const { cities, research } = player,
    goldElsewhere = playerGoldFigures(player),
    gold = cities.reduce(
      (gold, city: City): number =>
        gold + reduceKnownYields(city.yields, 'Gold')[0],
      goldElsewhere.reduce((total, { perTurn }) => total + perTurn, 0)
    ),
    // With what counts twice toward the advance being researched, where research can (#174).
    perTurn = researchPerTurn(cities, research),
    anarchy = isAnarchy(player);

  return {
    anarchy,
    disorder: cities.filter((city) => city.civilDisorder).length,
    gold,
    goldElsewhere,
    research: perTurn,
    researchContext: `${research.researching ? '' : 'not'}researching${
      anarchy ? '-anarchy' : ''
    }`,
    // As the Science report counts it: done this turn when progress already covers the cost (#704).
    researchTurns: turnsAt(research, perTurn),
  };
};
