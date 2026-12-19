import plainText from '@civ-clone/ui-platform/lib/plainText';

/** A year as the status window shows it: 4000 BCE, 1 CE. */
export const yearLabel = (year: number): string =>
  plainText('GameDetails.year', {
    year: Math.abs(year) || 1,
    context: year < 0 ? 'bce' : 'ce',
  });

export default yearLabel;
