import { parseBooleanParam } from './parseBooleanParam';

/**
 * The scales every setup offers a computer's seat (civ-clone/web-renderer#2361): the three a leader's traits stand on,
 *  each shown to change how a game goes by a soak that played one player at each end of it on the same seeds
 *  (civ-clone/web-renderer#2443).
 */
export const offeredScales: string[] = [
  'AggressionScale',
  'MilitarismScale',
  'DevelopmentScale',
];

/**
 * Whether a computer's seat is offered every scale there is, the finer ones split out of those three too. Not offered
 *  yet: only where the page's address asks (`?leaders=1`), until each is shown to change how a game goes.
 */
export const leadersAsked = (
  search: string = globalThis.location?.search ?? ''
): boolean =>
  parseBooleanParam(new URLSearchParams(search).get('leaders'), false);

/** The scales a setup offers, of those the rules have: all of them where asked, otherwise the three. */
export const scalesOffered = (
  scales: string[],
  every: boolean = leadersAsked()
): string[] =>
  every ? scales : scales.filter((scale) => offeredScales.includes(scale));

export default leadersAsked;
