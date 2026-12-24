import { parseBooleanParam } from './parseBooleanParam';

/**
 * Whether a game may be set up, or a save loaded, with more than one person in it (#2128): each plays their turn at a
 *  page of their own, and the game is passed between them as a file. Not offered yet: only where the page's address
 *  asks for games played from more than one page (`?p2p=1`, #162).
 */
export const severalPeopleAsked = (
  search: string = globalThis.location?.search ?? ''
): boolean => parseBooleanParam(new URLSearchParams(search).get('p2p'), false);

export default severalPeopleAsked;
