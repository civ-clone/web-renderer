import { parseBooleanParam } from './parseBooleanParam';

/**
 * Whether the page's address asks for Civilization IV, which isn't offered yet: its rules in New Game. `?civ4=1`.
 */
export const civ4Asked = (
  search: string = globalThis.location?.search ?? ''
): boolean => parseBooleanParam(new URLSearchParams(search).get('civ4'), false);

export default civ4Asked;
