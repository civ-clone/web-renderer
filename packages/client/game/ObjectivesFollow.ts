import {
  ObjectiveWatch,
  objectiveFigure,
  objectiveLines,
  objectiveNotices,
  objectivesOf,
} from '../lib/objectives';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notification } from './NotificationQueue';
import { Player } from '@civ-clone/ui-protocol/types';
import noticeLinks from '../lib/noticeLinks';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { playerStats } from '../lib/playerStats';
import { registerReport } from '../lib/pluginReports';
import reportEntries from '../lib/reportEntries';

// A game's objectives on the page (#2124), whichever plugin sets them: the Objectives report, the top bar's line and
//  the notices, each through what a plugin's own would go through (`registerReport`, `playerStats`, `noticeLinks`, a
//  notice as data). None of it is there until the player has an objective, so a game with none is as it was.

/** The report's id, and its key where nothing else in the game has it. */
export const OBJECTIVES_REPORT = 'objectives';
export const OBJECTIVES_KEY = 'F10';

export type ObjectivesFollowed = {
  /** The page's player now. */
  player: () => Player;
  /** Runs `listener` after each update of the game's data, and gives back what stops it. */
  onUpdated: (listener: () => void) => () => void;
  /** Shows a notice, as one the worker sends is shown. */
  notify: (notification: Notification) => void;
  /** Opens the report `id`, as its key and its Game menu item do. */
  open: (id: string) => void;
  /** Whether a save was loaded: its objectives are as they were left, and aren't said again. */
  loaded: boolean;
  /** Whether the game is watched rather than played: a watcher is told nothing. */
  observing: boolean;
};

/**
 * Follows the game's objectives. What it adds goes with the game's `scope`. `begin` says a new game's first
 *  objectives, once the page can show a notice; `dispose` stops it following.
 */
export const followObjectives = (
  scope: GameScope,
  { player, onUpdated, notify, open, loaded, observing }: ObjectivesFollowed
): { begin: () => void; dispose: () => void } => {
  const watch = new ObjectiveWatch(),
    openReport = (): void => open(OBJECTIVES_REPORT);
  let registered = false,
    begun = false;

  // Once, the first time the player has any: the report, with its key unless a plugin's report has it; the top bar's
  //  line; and Objectives beside the OK of a notice about one.
  const register = (): void => {
      registered = true;

      const entry = {
          label: 'ObjectivesReport.title',
          group: 'reports' as const,
          lines: ({ player }: { player: Player }) =>
            objectiveLines(objectivesOf(player)),
        },
        keyFree = ((): boolean => {
          try {
            reportEntries.check(OBJECTIVES_REPORT, {
              ...entry,
              key: OBJECTIVES_KEY,
            });

            return true;
          } catch {
            return false;
          }
        })();

      registerReport(scope, OBJECTIVES_REPORT, {
        ...entry,
        ...(keyFree ? { key: OBJECTIVES_KEY } : {}),
      });
      scope.register(playerStats, OBJECTIVES_REPORT, {
        order: 70,
        figure: ({ player }) =>
          objectiveFigure(objectivesOf(player), openReport),
      });
      scope.register(noticeLinks, OBJECTIVES_REPORT, ({ key }) =>
        key === 'Objective.completed' || key === 'Objective.active'
          ? { label: plainText('ObjectivesReport.title'), does: openReport }
          : null
      );
    },
    follow = (fresh = false): void => {
      const current = player(),
        objectives = objectivesOf(current);

      if (objectives.length > 0 && !registered) {
        register();
      }

      const changes = watch.next(current.id, objectives, fresh);

      if (!observing) {
        objectiveNotices(changes).forEach(notify);
      }
    },
    stop = onUpdated((): void => {
      if (begun) {
        follow();
      }
    });

  // What the game starts with, before anything is drawn from it: registered, and nothing said yet.
  if (objectivesOf(player()).length > 0) {
    register();
  }

  return {
    begin: (): void => {
      if (!begun) {
        begun = true;
        follow(!loaded);
      }
    },
    dispose: stop,
  };
};

export default followObjectives;
