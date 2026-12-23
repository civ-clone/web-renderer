import { City } from '@civ-clone/ui-protocol/types';
import { PluginReportContext } from './pluginReports';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

// What choosing a city that isn't the player's own opens, as a game's plugin has it: a city state's, say, opens the window
//  that tells how the player stands with it. With none, a click on one centres the map on it.

/** What opens for `city`, or null where the plugin has nothing for it. */
export type CityWindow = (
  city: City,
  context: PluginReportContext
) => (() => void) | null;

export const cityWindows = new Registry<CityWindow>(
  'city window',
  (cityWindow, id): void => {
    if (typeof cityWindow !== 'function') {
      throw new TypeError(`${id} must be a function.`);
    }
  }
);

/** What the first plugin with something for `city` opens, or null. One that fails is logged, and passed over. */
export const cityWindowFor = (
  city: City,
  context: PluginReportContext
): (() => void) | null => {
  for (const [id, cityWindow] of cityWindows.entries()) {
    try {
      const open = cityWindow(city, context);

      if (open != null) {
        return open;
      }
    } catch (error) {
      console.error(`${id} couldn't say what a city opens:`, error);
    }
  }

  return null;
};

export default cityWindows;
