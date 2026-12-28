import {
  GAME_LANDMARKS,
  LANDMARK_FOUND,
  LandmarkModel,
  LandmarkWatch,
  landmarkModels,
  landmarkNotices,
  landmarksChanged,
  landmarksLine,
  landmarksOf,
} from '../lib/landmarks';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notification } from './NotificationQueue';
import { Player } from '@civ-clone/ui-protocol/types';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { squareTooltipRows } from '../lib/squareTooltipRows';
import { unitDetailRows } from '../lib/unitDetailRows';

// The named parts of a game's map on the page (#2124), whichever plugin defines them: which of them a tile is part
//  of, under the active unit's tile and in a tile's tooltip, and a notice as each is found, each through what a
//  plugin's own would go through (`unitDetailRows`, `squareTooltipRows`, a notice as data). None of it is there in a
//  game whose players' data says nothing of landmarks, so a game with none is as it was. Only ever from the player's
//  own data, which holds what they have seen and no more.

/** What its lines are registered as. */
export const LANDMARKS_LINE = 'landmarks';

/** Where its line goes among a unit's: first, straight under the tile it is about. */
export const LANDMARKS_ORDER = 5;

export { LANDMARK_FOUND };

export type LandmarksFollowed = {
  /** The page's player now. */
  player: () => Player;
  /** Runs `listener` after each update of the game's data, and gives back what stops it. */
  onUpdated: (listener: () => void) => () => void;
  /** Shows a notice, as one the worker sends is shown. */
  notify: (notification: Notification) => void;
  /** Whether the game is watched rather than played: a watcher is told nothing. */
  observing: boolean;
};

/**
 * Follows the game's landmarks. What it adds goes with the game's `scope`. `model` is the page's player's landmarks
 *  as they are now, to ask about by tile or by landmark; `begin` starts saying what is found, once the page can show
 *  a notice; `dispose` stops it following.
 *
 * What the player knows as the page first has their data is never said: a new game's start, a save's, or a game come
 *  to part of the way through. A game whose map had no landmarks until one was named during play says that one: by
 *  then the page has begun, and has seen the player's data with none. Nothing here throws into the game's start or an update of its data: a line whose place
 *  something else in the game has taken (a plugin's own called `landmarks`) is left out, and said once.
 */
export const followLandmarks = (
  scope: GameScope,
  { player, onUpdated, notify, observing }: LandmarksFollowed
): { model: LandmarkModel; begin: () => void; dispose: () => void } => {
  const model = new LandmarkModel(),
    watch = new LandmarkWatch();
  let registered = false,
    begun = false;

  const part = (what: string, add: () => void): void => {
      try {
        add();
      } catch (error) {
        console.warn(
          `Landmarks: ${what} isn't shown, as it couldn't be added to this game.`,
          error
        );
      }
    },
    line = (x: number, y: number): string | null =>
      landmarksLine(model.namesAt(x, y)),
    // Once, the first time the player's data says anything of landmarks (that they have seen none yet, even): the
    //  line under the active unit's tile, in both interfaces, the row of a tile's tooltip, and the landmarks
    //  themselves for the map to write their names from.
    register = (): void => {
      registered = true;

      part(
        'their names on the map',
        (): void => void scope.register(landmarkModels, GAME_LANDMARKS, model)
      );

      part(
        'the line under a unit’s tile',
        (): void =>
          void scope.register(unitDetailRows, LANDMARKS_LINE, {
            order: LANDMARKS_ORDER,
            row: ({ tile }) => {
              const value = tile ? line(tile.x, tile.y) : null;

              return value === null
                ? null
                : { label: plainText('Landmarks.part-of'), value };
            },
          })
      );
      part(
        'the row of a tile’s tooltip',
        (): void =>
          void scope.register(squareTooltipRows, LANDMARKS_LINE, {
            order: LANDMARKS_ORDER,
            rows: ({ x, y }) => {
              const value = line(x, y);

              return value === null
                ? []
                : [[plainText('Landmarks.part-of'), value]];
            },
          })
      );
    },
    // The page's player's, as they are now: put together again only when they have changed.
    take = (): ReturnType<typeof landmarksOf> => {
      const current = player(),
        landmarks = landmarksOf(current);

      const changed = model.update(landmarks, current?.id ?? '');

      if (!registered && landmarks !== null) {
        // Which says they have changed, as it adds them.
        register();
      } else if (changed && registered) {
        landmarksChanged();
      }

      return landmarks;
    },
    follow = (): void => {
      const landmarks = take(),
        found = watch.next(player()?.id ?? '', landmarks, begun);

      if (begun && !observing) {
        landmarkNotices(found).forEach(notify);
      }
    },
    stop = onUpdated(follow);

  // What the game starts with, before anything is drawn from it: taken note of, and nothing said.
  follow();

  return {
    model,
    begin: (): void => {
      begun = true;
      // A player whose data says nothing of landmarks has found none, from here on (`LandmarkWatch`).
      watch.next(player()?.id ?? '', landmarksOf(player()), true);
    },
    dispose: stop,
  };
};

export default followLandmarks;
