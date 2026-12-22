import { Player } from '../types';

/** The attribute the worker marks a city state's civilization with (#2299), as its `colors` come with it. */
export const cityStateAttribute = 'cityState';

/** The black a city state is told by, wherever its colours are drawn: whatever those are, and in every theme. */
export const cityStateColour = '#000000';

/** Whether `player` is a city state (#2299), by the mark on its civilization. */
export const isCityState = (
  player: Partial<Pick<Player, 'civilization'>> | null | undefined
): boolean =>
  player?.civilization?.attributes?.some(
    ({ name, value }) => name === cityStateAttribute && value === true
  ) ?? false;
