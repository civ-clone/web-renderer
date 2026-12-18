import { City, Player, PlayerResearch } from '@civ-clone/ui-protocol/types';
import { reduceKnownYield } from './yieldMap';

/**
 * The research a player's `cities` give a turn toward `advance`, by name (the one `research` is researching, by default):
 *  what their yields say, and on top what the rules count a second time toward it (Civ1's Chieftain, #174). A city the
 *  rules say adds none this turn is left out, whatever its yields say (Civ1's disorder and Anarchy, #1680).
 */
export const researchPerTurn = (
  cities: City[],
  research: PlayerResearch,
  advance: string | null = research.researching?._ ?? null
): number => {
  const countedTwice =
    advance !== null && (research.extraResearchFor ?? []).includes(advance);

  return cities
    .filter((city) => city.addsNoResearch !== true)
    .reduce(
      (total, city) =>
        total +
        reduceKnownYield(city.yields, 'Research') +
        (countedTwice ? city.extraResearch ?? 0 : 0),
      0
    );
};

/**
 * What the empire's cities make of a yield a turn, by its group's name (a game's plugin's `Faith`, say, #1820), from
 *  their yields as the engine sends them.
 */
export const empireYield = (player: Player, yieldName: string): number =>
  player.cities.reduce(
    (total, city: City): number =>
      total + reduceKnownYield(city.yields, yieldName),
    0
  );
