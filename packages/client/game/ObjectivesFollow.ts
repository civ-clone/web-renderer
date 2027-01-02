import {
  ObjectiveWatch,
  objectiveFigure,
  objectiveLines,
  objectiveNotices,
  objectiveStory,
  objectiveTopics,
  objectivesOf,
} from '../lib/objectives';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notification } from './NotificationQueue';
import { Player, PlayerObjective } from '@civ-clone/ui-protocol/types';
import fetchStoryPictures from '../lib/storyPictures';
import noticeLinks from '../lib/noticeLinks';
import noticeStories from '../lib/noticeStories';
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

// The notices about an objective, by key.
const NOTICES = ['Objective.completed', 'Objective.failed', 'Objective.active'];

export type ObjectivesFollowed = {
  /** The page's player now. */
  player: () => Player;
  /** How many years a turn is, where the worker says so (`GameData.yearsPerTurn`): a part of a year. */
  yearsPerTurn?: () => number | null;
  /** Runs `listener` after each update of the game's data, and gives back what stops it. */
  onUpdated: (listener: () => void) => () => void;
  /** Shows a notice, as one the worker sends is shown. */
  notify: (notification: Notification) => void;
  /** Opens the report `id`, as its key and its Game menu item do. */
  open: (id: string) => void;
  /**
   * Whether the game is new to whoever the page is shown to now: a new game, in its first turn. Then the objectives
   *  a player starts with are said. Not a save loaded, nor a game joined or come back to part of the way through,
   *  whose objectives are as they were left and aren't said again. Asked each time a player is first seen.
   */
  fresh: () => boolean;
  /** Whether the game is watched rather than played: a watcher is told nothing. */
  observing: boolean;
};

/**
 * Follows the game's objectives. What it adds goes with the game's `scope`. `begin` says a new game's first
 *  objectives, once the page can show a notice; `dispose` stops it following.
 *
 * Nothing here throws into the game's start or an update of its data: a part of it whose place something else in the
 *  game has taken (a plugin's own report, line or link called `objectives`) is left out, and said once.
 */
export const followObjectives = (
  scope: GameScope,
  {
    player,
    yearsPerTurn = (): null => null,
    onUpdated,
    notify,
    open,
    fresh,
    observing,
  }: ObjectivesFollowed
): { begin: () => void; dispose: () => void } => {
  const watch = new ObjectiveWatch(),
    openReport = (): void => open(OBJECTIVES_REPORT),
    pictured = new Set<string>();
  let registered = false,
    begun = false;

  // One part of it, or nothing where it can't be added: said, and the rest still added.
  const part = (what: string, add: () => void): boolean => {
      try {
        add();

        return true;
      } catch (error) {
        console.warn(
          `Objectives: ${what} isn't shown, as it couldn't be added to this game.`,
          error
        );

        return false;
      }
    },
    // The pictures each objective is told with, once for each: first those of what there is to do now.
    fetchPictures = (objectives: PlayerObjective[]): void => {
      const unseen = objectives.filter(({ id }) => !pictured.has(id)),
        fetch = (active: boolean): void =>
          fetchStoryPictures(
            unseen
              .filter(({ status }) => (status === 'active') === active)
              .flatMap(objectiveTopics),
            { soon: active }
          );

      unseen.forEach(({ id }) => pictured.add(id));
      fetch(true);
      fetch(false);
    },
    // Once, the first time the player has any: the report, with its key unless a plugin's report has it; the top
    //  bar's line; and Objectives beside the OK of a notice about one.
    register = (): void => {
      registered = true;

      const entry = {
          label: 'ObjectivesReport.title',
          group: 'reports' as const,
          lines: ({ player }: { player: Player }) =>
            objectiveLines(objectivesOf(player), yearsPerTurn()),
        },
        keyFree = ((): boolean => {
          try {
            reportEntries.check(OBJECTIVES_REPORT, {
              ...entry,
              key: OBJECTIVES_KEY,
            });

            return true;
          } catch {
            // The key is another report's, or the report can't be added at all, which is said below.
            return false;
          }
        })(),
        // Without the report there is nothing for the line or the link to open.
        reported = part('the report', (): void =>
          registerReport(scope, OBJECTIVES_REPORT, {
            ...entry,
            ...(keyFree ? { key: OBJECTIVES_KEY } : {}),
          })
        ),
        opens = reported ? openReport : undefined;

      part(
        'the top bar’s line',
        (): void =>
          void scope.register(playerStats, OBJECTIVES_REPORT, {
            order: 70,
            figure: ({ player }) =>
              objectiveFigure(objectivesOf(player), opens, yearsPerTurn()),
          })
      );

      part(
        'the story in a notice',
        (): void =>
          void scope.register(
            noticeStories,
            OBJECTIVES_REPORT,
            (notification, { player }) =>
              objectiveStory(notification, objectivesOf(player), yearsPerTurn())
          )
      );

      if (reported) {
        part(
          'the button beside a notice',
          (): void =>
            void scope.register(noticeLinks, OBJECTIVES_REPORT, ({ key }) =>
              NOTICES.includes(key)
                ? {
                    label: plainText('ObjectivesReport.title'),
                    does: openReport,
                  }
                : null
            )
        );
      }
    },
    follow = (): void => {
      const current = player(),
        objectives = objectivesOf(current);

      if (objectives.length > 0 && !registered) {
        register();
      }

      fetchPictures(objectives);

      const changes = watch.next(current.id, objectives, fresh());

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
    fetchPictures(objectivesOf(player()));
  }

  return {
    begin: (): void => {
      if (!begun) {
        begun = true;
        follow();
      }
    },
    dispose: stop,
  };
};

export default followObjectives;
