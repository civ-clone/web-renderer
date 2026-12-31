import { parseBooleanParam } from './parseBooleanParam';

/**
 * Whether the page's address asks for Civilization III, which isn't offered yet: its rules in New Game, and importing
 *  its art. `?civ3=1`.
 */
export const civ3Asked = (
  search: string = globalThis.location?.search ?? ''
): boolean => parseBooleanParam(new URLSearchParams(search).get('civ3'), false);

export default civ3Asked;
