import Year from '@civ-clone/core-game-year/Year';

/**
 * How many years a turn is, where it is part of a year: a scenario with two turns to the year has 0.5 (#2124). Read
 *  from the game's own calendar, whatever rules keep it, as the year of the turn after `turn` less its own. `null`
 *  for a turn of a whole year or of several, as every game of Civilization's is, and where the year can't be read:
 *  the page is then told nothing, and says the year as it always has.
 */
export const partYearsPerTurn = (
  year: Pick<Year, 'value'>,
  turn: number
): number | null => {
  try {
    const step = year.value(turn + 1) - year.value(turn);

    return Number.isFinite(step) && step > 0 && !Number.isInteger(step)
      ? step
      : null;
  } catch {
    return null;
  }
};

export default partYearsPerTurn;
