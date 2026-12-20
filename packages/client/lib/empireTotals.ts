import { City, Player, TreasuryIncomePart } from '@civ-clone/ui-protocol/types';
import isAnarchy from './government';
import { researchPerTurn } from './playerYields';
import { turnsAt } from './cityTurns';

/** One part of the gold a player gains or pays each turn, named in the player's language: less than 0 where it's paid. */
export type PlayerGoldFigure = { source: string; perTurn: number };

export type EmpireTotals = {
  anarchy: boolean;
  // Cities that would riot as things stand.
  disorder: number;
  // What the treasury gains each turn, as the rules count it (`goldIncome`).
  gold: number;
  // What their cities bring in, and what those cities' improvements cost (more than 0), as the rules count them: 0 where
  //  none is collected.
  goldFromCities: { income: number; upkeep: number };
  // Every other part of it, such as a plugin's agreements, each named.
  goldElsewhere: PlayerGoldFigure[];
  // Whether no gold can come in or be paid: no city adds any, and none comes from elsewhere.
  goldStopped: boolean;
  research: number;
  // The `PlayerDetails.Researching.detail` context: researching or not, and in Anarchy or not.
  researchContext: string;
  researchTurns: number;
};

/** Whether the treasury has `city`'s gold and pays its upkeep: not where the rules say it does neither. */
export const addsGold = (city: City): boolean => city.addsNoGold !== true;

// The cities' parts of a treasury's gain each turn.
const fromCities = ['income', 'upkeep'];

/**
 * What `player`'s gold treasury gains each turn, by where it comes from, as the rules count it (core-treasury's `Income`):
 *  the same figure the rules then collect.
 */
export const goldIncome = (player: Player): TreasuryIncomePart[] =>
  player.treasuries.find((treasury) => treasury.yield._ === 'Gold')?.income ??
  [];

/** Whether `player`'s taxes have stopped: under Anarchy, where the rules collect none of their cities' then. */
export const collectsNoGold = (player: Player): boolean =>
  isAnarchy(player) &&
  !goldIncome(player).some(({ source }) => fromCities.includes(source));

/**
 * What the empire makes a turn: the gold as the treasury counts it, and the research from the cities' yields as the engine
 *  sends them (#274), the turns to the next advance, and how many cities would riot. The top bar shows them, and the trade rates window shows
 *  them changing as the rates do (#1058).
 */
export const empireTotals = (player: Player): EmpireTotals => {
  const { cities, research } = player,
    income = goldIncome(player),
    part = (source: string): number =>
      income
        .filter((one) => one.source === source)
        .reduce((total, { value }) => total + value, 0),
    goldElsewhere = income
      .filter(({ source }) => !fromCities.includes(source))
      .map(({ source, value }) => ({ source, perTurn: value })),
    gold = income.reduce((total, { value }) => total + value, 0),
    // With what counts twice toward the advance being researched, where research can (#174).
    perTurn = researchPerTurn(cities, research),
    anarchy = isAnarchy(player);

  return {
    anarchy,
    disorder: cities.filter((city) => city.civilDisorder).length,
    gold,
    goldFromCities: { income: part('income'), upkeep: 0 - part('upkeep') },
    goldElsewhere,
    goldStopped:
      collectsNoGold(player) &&
      goldElsewhere.every(({ perTurn }) => perTurn === 0),
    research: perTurn,
    researchContext: `${research.researching ? '' : 'not'}researching${
      anarchy ? '-anarchy' : ''
    }`,
    // As the Science report counts it: done this turn when progress already covers the cost (#704).
    researchTurns: turnsAt(research, perTurn),
  };
};
