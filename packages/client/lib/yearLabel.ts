import plainText from '@civ-clone/ui-platform/lib/plainText';

/**
 * A year as the page says it, wherever it does (the status window, a meeting, Continue, the Hall of Fame, how a game
 *  ended): 4000 BCE, 1 CE. There's no year 0, which is said as 1 CE. The words have nothing in them to escape, so
 *  they are right as text and in markup alike.
 *
 * A game with more than one turn to the year (#2124) has years with a part to them, 200.5. `yearsPerTurn` is what the
 *  worker says of such a game (`GameData.yearsPerTurn`), and nothing in a game of whole years, whose years are said
 *  as they always were. With two turns to the year (0.5) the two are told apart: Early 200 CE for 200 and Late 200 CE
 *  for 200.5, and Early 201 BCE for -201 and Late 201 BCE for -200.5, which comes before -200. With any other part
 *  there are no words for which, and each is said as the whole year it is in.
 */
export const yearLabel = (
  year: number,
  yearsPerTurn: number | null = null
): string => {
  const whole = Math.floor(year),
    label = plainText('GameDetails.year', {
      year: Math.abs(whole) || 1,
      context: whole < 0 ? 'bce' : 'ce',
    }),
    part = year - whole;

  return yearsPerTurn === 0.5 && (part === 0 || part === 0.5)
    ? plainText('GameDetails.half-year', {
        year: label,
        context: part === 0 ? 'early' : 'late',
      })
    : label;
};

export default yearLabel;
