import {
  Opened,
  closesWithGame,
  isOpened,
} from '@civ-clone/ui-platform/lib/opened';
import { Player } from '@civ-clone/ui-protocol/types';
import GameMap from './GameMap';
import Transport from '../Transport';
import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import reportEntries, { ReportEntry } from './reportEntries';
import { ShownReport, shownReport } from './pluginReports';
import { ShownLine } from './shownLines';
import CivilopediaModel from '../game/CivilopediaModel';
import { CivilopediaKind } from '@civ-clone/ui-protocol/civilopedia';
import { entryNamed, loadCivilopedia } from './civilopedia';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// Where the reports are put together (#735): the interface's `reports` slot (#824), which each interface in
//  `interfaces/` fills (#825): the classic ones or the ones drawn with the report table (#744). Every key, menu item and button that opens a report comes here.

/** The Civilopedia as it's been opened: used again while it's open, so it can be brought back to the player. */
export interface OpenedCivilopedia extends Opened {
  focus(): void;
}

export interface Reports {
  cityStatus(player: Player, portal: GameMap, transport: Transport): Opened;
  trade(player: Player, portal: GameMap, transport: Transport): Opened;
  military(player: Player, portal: GameMap, transport: Transport): Opened;
  /** `player` is who it's told to: without them, only the treaties are said (`relationStatuses`). */
  intelligence(
    transport: Transport,
    civilization: string | null,
    player: Player | null
  ): Opened;
  civilizationScore(transport: Transport): Opened;
  happiness(player: Player, portal: GameMap, transport: Transport): Opened;
  topCities(player: Player, portal: GameMap, transport: Transport): Opened;
  wonders(player: Player, portal: GameMap, transport: Transport): Opened;
  science(player: Player): Opened;
  /** What `model` has, drawn again as it says. */
  civilopedia(model: CivilopediaModel): OpenedCivilopedia;
  /** A plugin's, which says what it has to as data (#2184). */
  lines(report: ShownReport): Opened & {
    /** Says something else in its place, which one can't say that isn't drawn so: it's then closed and opened again. */
    redraw?(lines: ShownLine[]): void;
  };
}

export const reports = defineSlot<Reports>('reports');

// Each goes with the game as it's left, whatever opened it: a report comes up by itself too, as an embassy is made.

/** City Status (F1). */
export const openCityStatus = (
  player: Player,
  portal: GameMap,
  transport: Transport
): Opened =>
  closesWithGame(reports.current().cityStatus(player, portal, transport));

/** The Trade report (F5). */
export const openTradeReport = (
  player: Player,
  portal: GameMap,
  transport: Transport
): Opened => closesWithGame(reports.current().trade(player, portal, transport));

/** The Military report (F2): with the player's units under the new interface (#1074), each shown on the map. */
export const openMilitaryReport = (
  player: Player,
  portal: GameMap,
  transport: Transport
): Opened =>
  closesWithGame(reports.current().military(player, portal, transport));

/** The Intelligence Report (F3): every civilization met, or only `civilization`, as when an embassy is established. */
export const openIntelligenceReport = (
  transport: Transport,
  civilization: string | null = null,
  player: Player | null = null
): Opened =>
  closesWithGame(
    reports.current().intelligence(transport, civilization, player)
  );

/** The Civilization Score (F9). */
export const openCivilizationScore = (transport: Transport): Opened =>
  closesWithGame(reports.current().civilizationScore(transport));

/** The Happiness report (F4). */
export const openHappinessReport = (
  player: Player,
  portal: GameMap,
  transport: Transport
): Opened =>
  closesWithGame(reports.current().happiness(player, portal, transport));

/** The Wonders of the World (F7). */
export const openWondersReport = (
  player: Player,
  portal: GameMap,
  transport: Transport
): Opened =>
  closesWithGame(reports.current().wonders(player, portal, transport));

/** Top Cities in the World (F8). */
export const openTopCities = (
  player: Player,
  portal: GameMap,
  transport: Transport
): Opened =>
  closesWithGame(reports.current().topCities(player, portal, transport));

/** The Science Report (F6). */
export const openScienceReport = (player: Player): Opened =>
  closesWithGame(reports.current().science(player));

// The Civilopedia that's open, which the menu, the `?` key and every link to an entry use again rather than piling up
//  another.
let openCivilopedia: {
  model: CivilopediaModel;
  opened: OpenedCivilopedia;
} | null = null;

/** The Civilopedia (`?`, and every link to one of its entries). */
export const civilopedia = {
  /** The one that's open, at the entry with save key `key` where there is one, or a new one. */
  open(transport: Transport, key: string | null = null): OpenedCivilopedia {
    if (openCivilopedia !== null) {
      const { model, opened } = openCivilopedia;

      if (key !== null) {
        model.show(key);
      }

      opened.focus();

      return opened;
    }

    const model = new CivilopediaModel(transport, key),
      opened = closesWithGame(reports.current().civilopedia(model));

    openCivilopedia = { model, opened };
    opened.on('close', () => {
      if (openCivilopedia?.opened === opened) {
        openCivilopedia = null;
      }
    });

    return opened;
  },

  /**
   * At the entry `name` names among `kinds` (`entryNamed`), as a city's improvement opens its own (#1232); `null`, with
   *  nothing opened, where there's none.
   */
  openNamed(
    transport: Transport,
    name: string,
    kinds: CivilopediaKind[]
  ): Promise<OpenedCivilopedia | null> {
    return loadCivilopedia(transport).then((data) => {
      const entry = entryNamed(data, name, kinds);

      return entry === undefined
        ? null
        : civilopedia.open(transport, entry.key);
    });
  },
};

/** What a report is opened with: the player whose it is, the map, and the transport to the worker. */
export type ReportContext = {
  player: Player;
  portal: GameMap;
  transport: Transport;
};

/** Opens a report, and gives what it opened, to close when a watcher changes the view, or null where that's nothing. */
export type ReportOpener = (context: ReportContext) => Opened | null;

/**
 * What opens each report, by its id (#166): `reportEntries` (`@civ-clone/ui-client/lib/reportEntries`) has its name,
 *  group and key, and `registerReport` adds both for a game. The built-in ones open through the interface's `reports`
 *  slot, as each is opened, so whichever interface is in use draws it.
 */
export const reportOpeners = new Registry<ReportOpener>(
  'report opener',
  (opener, id): void => {
    if (typeof opener !== 'function') {
      throw new TypeError(`${id}'s opener must be a function.`);
    }
  }
);

(
  [
    [
      'cityStatus',
      ({ player, portal, transport }) =>
        openCityStatus(player, portal, transport),
    ],
    [
      'militaryReport',
      ({ player, portal, transport }) =>
        openMilitaryReport(player, portal, transport),
    ],
    [
      'intelligenceReport',
      ({ player, transport }) =>
        openIntelligenceReport(transport, null, player),
    ],
    [
      'happinessReport',
      ({ player, portal, transport }) =>
        openHappinessReport(player, portal, transport),
    ],
    [
      'tradeReport',
      ({ player, portal, transport }) =>
        openTradeReport(player, portal, transport),
    ],
    ['scienceReport', ({ player }) => openScienceReport(player)],
    [
      'wondersReport',
      ({ player, portal, transport }) =>
        openWondersReport(player, portal, transport),
    ],
    [
      'topCities',
      ({ player, portal, transport }) =>
        openTopCities(player, portal, transport),
    ],
    ['civilizationScore', ({ transport }) => openCivilizationScore(transport)],
    ['civilopedia', ({ transport }) => civilopedia.open(transport)],
  ] as [string, ReportOpener][]
).forEach(([id, opener]) => reportOpeners.register(id, opener));

// The open windows that tell of the game as one view has it.
const viewWindows = new Set<Opened>();

/** Has `window`, which tells of the game as the page's view has it, close when a watcher changes the view. */
export const closeWithView = (window: Opened): void => {
  window.on('close', () => viewWindows.delete(window));
  viewWindows.add(window);
};

/**
 * Closes the windows `closeWithView` was given, as the view changes: many were worked out for the view before, as they
 *  opened, and would go on telling of it (#2145). One that fails to close is logged: a plugin's mustn't keep the others
 *  open, nor stop the view changing.
 */
export const closeViewWindows = (): void =>
  [...viewWindows].forEach((window) => {
    // One of the others closed it, as it closed.
    if (!viewWindows.has(window)) {
      return;
    }

    try {
      window.close();
    } catch (error) {
      viewWindows.delete(window);
      console.error("A report couldn't be closed:", error);
    }
  });

/**
 * Opens the report `id`, as its key and its menu item do. One that fails to open is logged, and opens nothing: a
 *  plugin's report mustn't stop the key or the menu answering.
 */
export const openReport = (id: string, context: ReportContext): void => {
  const opener = reportOpeners.get(id);

  try {
    let window: Opened | null;

    if (opener !== undefined) {
      window = opener(context);
    } else {
      const report = shownReport(id, context);

      if (report === null) {
        console.error(`There is no report '${id}' to open.`);

        return;
      }

      window = reports.current().lines(report);
    }

    const entry = reportEntries.get(id);

    if (isOpened(window)) {
      closesWithGame(window);
    }

    // The Civilopedia is the same in every view.
    if (
      isOpened(window) &&
      !(entry?.group === 'reference' && entry.everyones)
    ) {
      closeWithView(window);
    }
  } catch (error) {
    console.error(`The ${id} report couldn't be opened:`, error);
  }
};

/**
 * Adds a report for a game (#166): its name, group and key, and what opens it. Both go when the game is left. Refused,
 *  adding neither, for an id either registry has already, or an entry or opener that isn't one.
 */
export const registerReport = (
  scope: GameScope,
  id: string,
  { open, ...entry }: ReportEntry & { open: ReportOpener }
): void => {
  reportEntries.check(id, entry);
  reportOpeners.check(id, open);

  scope.register(reportEntries, id, entry);
  scope.register(reportOpeners, id, open);
};
