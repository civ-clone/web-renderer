import { parseBooleanParam } from '@civ-clone/ui-client/lib/parseBooleanParam';

/** Whether the page's address asks for a game played from more than one page (`?p2p=1`, #162), which isn't offered yet. */
export const networkAsked = (search: string): boolean =>
  parseBooleanParam(new URLSearchParams(search).get('p2p'), false);

/**
 * Whether the address is a link to somebody's game, as far as can be told without the connecting code: a `room` in
 * its fragment, which nothing else on the page uses.
 */
export const hasGameLink = (hash: string): boolean =>
  new URLSearchParams(hash.replace(/^#/, '')).has('room');

export default networkAsked;
