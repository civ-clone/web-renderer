import plainText from '@civ-clone/ui-platform/lib/plainText';

/**
 * A year as the page says it, wherever it does (the status window, a meeting, Continue, the Hall of Fame, how a game
 *  ended): 4000 BCE, 1 CE. There's no year 0, which is said as 1 CE. A game with more than one turn to the year
 *  (#2124) has years with a part to them, 200.5, and each is said as the whole year it is in: 200 CE for 200 and for
 *  200.5, and 201 BCE for -200.5, which comes before -200. The words have nothing in them to escape, so they are
 *  right as text and in markup alike.
 */
export const yearLabel = (year: number): string => {
  const whole = Math.floor(year);

  return plainText('GameDetails.year', {
    year: Math.abs(whole) || 1,
    context: whole < 0 ? 'bce' : 'ce',
  });
};

export default yearLabel;
