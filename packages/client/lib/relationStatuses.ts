import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { PluginReportContext } from './pluginReports';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { Tone } from './shownLines';

// How the player stands with a civilization the rules' treaties don't describe, as a game's plugin has it: a city state's
//  friend or ally, say, where the treaty would only say peace. The Intelligence Report shows it in the treaty's place.

/** How the player stands with one civilization, as text in the player's language: `Friends`. */
export type RelationStatus = {
  text: string;
  /** Whether that's good or bad news. */
  tone?: Tone | null;
  /** Where it comes among the treaties in a sorted report: 0 is war, 1 no treaty, 2 a ceasefire, 3 peace, 4 an alliance. */
  rank: number;
  /**
   * A window of its own about them, where there is one: what the button that opens it is called, and what does. `from` is
   *  the report it's opened from, which stays open unless this closes it, as when something done there makes it out of date.
   */
  window?: { label: string; open: (from: Opened) => void };
};

/** A plugin's answer for `civilization` (the engine's name for it, `Venetian`), or null where it's none of its. */
export type RelationStatusOf = (
  civilization: string,
  context: PluginReportContext
) => RelationStatus | null;

export const relationStatuses = new Registry<RelationStatusOf>(
  'relation status',
  (statusOf, id): void => {
    if (typeof statusOf !== 'function') {
      throw new TypeError(`${id} must be a function.`);
    }
  }
);

/** The first answer for `civilization`, or null. One that fails is logged, and the treaty is shown. */
export const relationStatus = (
  civilization: string,
  context: PluginReportContext
): RelationStatus | null => {
  for (const [id, statusOf] of relationStatuses.entries()) {
    try {
      const status = statusOf(civilization, context);

      if (status != null) {
        return status;
      }
    } catch (error) {
      console.error(`${id} couldn't say how we stand:`, error);
    }
  }

  return null;
};

export default relationStatuses;
