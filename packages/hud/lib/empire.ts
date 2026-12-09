import { City, Player } from '@civ-clone/ui-protocol/types';
import isAnarchy from '@civ-clone/ui-client/lib/government';
import { reduceKnownYields } from '@civ-clone/ui-client/lib/yieldMap';
import { researchPerTurn } from '@civ-clone/ui-client/lib/playerYields';
import { turnsAt } from '@civ-clone/ui-city/components/lib/cityYields';

// Each trade rate's colour in a tax bar (`--panel-*` tokens), in Civ1's order, whatever order they arrive in: the top
//  bar's and the trade rates window's alike.
export const rateClasses: { [key: string]: string } = {
  Tax: 'tax',
  Luxuries: 'luxury',
  Research: 'science',
};

const rateOrder = Object.keys(rateClasses);

export const ratePosition = (rate: string): number =>
  rateOrder.includes(rate) ? rateOrder.indexOf(rate) : rateOrder.length;

// The yield icon for each rate, where it isn't the rate's own name.
export const rateIcons: { [key: string]: string } = {
  Tax: 'Gold',
};

export type EmpireTotals = {
  anarchy: boolean;
  // Cities that would riot as things stand.
  disorder: number;
  gold: number;
  research: number;
  // The `PlayerDetails.Researching.detail` context: researching or not, and in Anarchy or not.
  researchContext: string;
  researchTurns: number;
};

/**
 * What the empire's cities give a turn, from their yields as the engine sends them (#274): the gold and research, the
 *  turns to the next advance, and how many cities would riot. The top bar shows them, and the trade rates window shows
 *  them changing as the rates do (#1058).
 */
export const empireTotals = (player: Player): EmpireTotals => {
  const { cities, research } = player,
    gold = cities.reduce(
      (gold, city: City): number =>
        gold + reduceKnownYields(city.yields, 'Gold')[0],
      0
    ),
    // With what counts twice toward the advance being researched, where research can (#174).
    perTurn = researchPerTurn(cities, research),
    anarchy = isAnarchy(player);

  return {
    anarchy,
    disorder: cities.filter((city) => city.civilDisorder).length,
    gold,
    research: perTurn,
    researchContext: `${research.researching ? '' : 'not'}researching${
      anarchy ? '-anarchy' : ''
    }`,
    // As the Science report counts it: done this turn when progress already covers the cost (#704).
    researchTurns: turnsAt(research, perTurn),
  };
};

/**
 * What the empire's cities make of a yield a turn, by its group's name (a game's plugin's `Faith`, say, #1820), from
 *  their yields as the engine sends them.
 */
export const empireYield = (player: Player, yieldName: string): number =>
  player.cities.reduce(
    (total, city: City): number =>
      total + reduceKnownYields(city.yields, yieldName)[0],
    0
  );
