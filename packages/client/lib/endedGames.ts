// The games that have ended (#1180), by the id every save of one says it's of (`SaveDetails`), so the main menu's
//  Continue passes over all of a finished game's saves, the player's own among them, without changing any. Kept in this
//  browser, and free of DOM imports so it can be tested in Node. A browser that won't keep them just has Continue offer
//  as it always did.

export type EndedGamesStorage = Pick<Storage, 'getItem' | 'setItem'>;

const storageKey = 'civ.endedGames';

/** How many are kept, the latest to end: the oldest goes first, as its saves are the least likely to be the newest. */
export const ENDED_GAMES = 100;

const browserStorage = (): EndedGamesStorage | null =>
  globalThis.localStorage ?? null;

const endedGames = (storage: () => EndedGamesStorage | null): string[] => {
  try {
    const stored: unknown = JSON.parse(storage()?.getItem(storageKey) ?? '[]');

    return Array.isArray(stored)
      ? stored.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
};

const keep = (
  games: string[],
  storage: () => EndedGamesStorage | null
): void => {
  try {
    storage()?.setItem(storageKey, JSON.stringify(games.slice(-ENDED_GAMES)));
  } catch {
    // Storage is blocked or full: it isn't kept.
  }
};

/** Whether the game `game` has ended, and isn't being played on. Never one a save doesn't say, from before they did. */
export const hasEnded = (
  game: string | undefined,
  storage: () => EndedGamesStorage | null = browserStorage
): boolean => game !== undefined && endedGames(storage).includes(game);

/**
 * Follows whether the game the page has open has ended, for `hasEnded`: `ended` as its ending is said, `playedOn` as
 *  the player keeps playing after it, and `started` as the game begins, with its id where it was loaded. One loaded
 *  from before its ending is being played again, so it hasn't ended; one loaded at its ending says so first.
 */
export const followEnding = (
  storage: () => EndedGamesStorage | null = browserStorage
): {
  ended: (game: string | undefined) => void;
  playedOn: (game: string | undefined) => void;
  started: (game: unknown) => void;
} => {
  let over = false;

  const without = (game: string): string[] =>
      endedGames(storage).filter((id) => id !== game),
    playedOn = (game: string | undefined): void => {
      over = false;

      if (hasEnded(game, storage)) {
        keep(without(game!), storage);
      }
    };

  return {
    ended: (game): void => {
      over = true;

      if (game !== undefined) {
        keep([...without(game), game], storage);
      }
    },
    playedOn,
    started: (game): void => {
      if (!over && typeof game === 'string') {
        playedOn(game);
      }
    },
  };
};
