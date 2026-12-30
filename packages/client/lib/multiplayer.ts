import { parseBooleanParam } from './parseBooleanParam';

/**
 * Whether the page's address asks for games with more than one person in them (#162, #2128, #165), which aren't offered
 *  yet: hosted for others or joined from a link, on a server, or passed between people as a file. `?multiplayer=1`, or
 *  `?p2p=1` as it was before, which links already sent have; where both are there, `multiplayer` is what counts.
 */
export const multiplayerAsked = (
  search: string = globalThis.location?.search ?? ''
): boolean => {
  const asked = new URLSearchParams(search);

  return parseBooleanParam(
    asked.get(asked.has('multiplayer') ? 'multiplayer' : 'p2p'),
    false
  );
};

export default multiplayerAsked;
