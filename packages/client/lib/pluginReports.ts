import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import reportEntries, { ReportEntry } from './reportEntries';
import { MapPlace } from './mapPlaces';
import { Player } from '@civ-clone/ui-protocol/types';
import { ShownLine } from './shownLines';
import Transport from '../Transport';
import { t } from 'i18next';

// A game's plugin's report as data (#2184): what it says, which the interface's `reports` slot shows.

export type PluginReportContext = { player: Player; transport: Transport };

/** What a report says as it's opened. */
export type PluginReport = (context: PluginReportContext) => ShownLine[];

export const pluginReports = new Registry<PluginReport>(
  'plugin report',
  (lines, id): void => {
    if (typeof lines !== 'function') {
      throw new TypeError(`${id}'s lines must be a function.`);
    }
  }
);

/** A report as it's shown: called what the Game menu calls it. */
export type ShownReport = {
  id: string;
  title: string;
  lines: ShownLine[];
  /** Where on the map what it tells of is, which it then has a button to show. */
  place?: MapPlace | null;
  transport: Transport;
};

/** What the plugin's report `id` says now, or null where there's no such report. */
export const shownReport = (
  id: string,
  { player, transport }: PluginReportContext
): ShownReport | null => {
  const lines = pluginReports.get(id);

  return lines === undefined
    ? null
    : {
        id,
        title: t(reportEntries.get(id)?.label ?? id),
        lines: lines({ player, transport }),
        transport,
      };
};

/**
 * Adds a report for a game: its name, group and key, and what it says (`lines`). Both go when the game is left.
 *  Refused, adding neither, for an id there is already, or an entry or lines that aren't. A report with a window of its
 *  own is `registerReport`'s in `@civ-clone/ui-client/lib/reports`.
 */
export const registerReport = (
  scope: GameScope,
  id: string,
  { lines, ...entry }: ReportEntry & { lines: PluginReport }
): void => {
  reportEntries.check(id, entry);
  pluginReports.check(id, lines);

  scope.register(reportEntries, id, entry);
  scope.register(pluginReports, id, lines);
};
