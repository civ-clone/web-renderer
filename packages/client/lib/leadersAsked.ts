import { parseBooleanParam } from './parseBooleanParam';

/**
 * Whether a computer's seat may be given a personality of its own in the setup (civ-clone/web-renderer#2361). Not
 *  offered yet: only where the page's address asks (`?leaders=1`), until each scale is shown to change how a game goes.
 */
export const leadersAsked = (
  search: string = globalThis.location?.search ?? ''
): boolean =>
  parseBooleanParam(new URLSearchParams(search).get('leaders'), false);

export default leadersAsked;
