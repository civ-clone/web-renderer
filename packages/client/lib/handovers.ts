// What this browser has seen of each game passed between people (#2128): the latest history of its being passed on,
//  by the id every save of a game says it's of, so a file that is older than that, or that carried on differently, is
//  said to be as it is opened. Kept in this browser, and free of DOM imports so it can be tested in Node. A browser
//  that won't keep it just says nothing.

import {
  Handover,
  RememberedHandovers,
  rememberHandovers,
  rememberedHandovers,
} from '@civ-clone/ui-protocol/lib/passedOn';

export type HandoversStorage = Pick<Storage, 'getItem' | 'setItem'>;

const storageKey = 'civ.handovers';

/** How many games' are kept, the latest seen: the oldest goes first. */
export const GAMES_REMEMBERED = 50;

// A game's id as the worker makes one (`lib/gameId.ts`), and no longer: a file names it, and it is kept.
const isGame = (game: unknown): game is string =>
  typeof game === 'string' && /^[\w-]{1,64}$/.test(game);

const browserStorage = (): HandoversStorage | null =>
  globalThis.localStorage ?? null;

// Each game's, oldest seen first.
const stored = (
  storage: () => HandoversStorage | null
): [string, RememberedHandovers][] => {
  try {
    const kept: unknown = JSON.parse(storage()?.getItem(storageKey) ?? '[]');

    return Array.isArray(kept)
      ? kept.flatMap((entry: unknown): [string, RememberedHandovers][] => {
          if (!Array.isArray(entry) || !isGame(entry[0])) {
            return [];
          }

          const remembered = rememberedHandovers(entry[1]);

          return remembered === null ? [] : [[entry[0], remembered]];
        })
      : [];
  } catch {
    return [];
  }
};

/** What is remembered of the game `game`: nothing, for one never seen passed on, or one a save doesn't name. */
export const handoversSeen = (
  game: unknown,
  storage: () => HandoversStorage | null = browserStorage
): RememberedHandovers =>
  (isGame(game)
    ? stored(storage).find(([id]) => id === game)?.[1]
    : undefined) ?? { count: 0, latest: [] };

/** `game`'s history is now `history`, as a list of them or as already cut down to what is remembered. */
export const seeHandovers = (
  game: unknown,
  history: Handover[] | RememberedHandovers,
  storage: () => HandoversStorage | null = browserStorage
): void => {
  const remembered = Array.isArray(history)
    ? rememberHandovers(history)
    : rememberedHandovers(history);

  if (!isGame(game) || remembered === null) {
    return;
  }

  try {
    storage()?.setItem(
      storageKey,
      JSON.stringify(
        [
          ...stored(storage).filter(([id]) => id !== game),
          [game, remembered],
        ].slice(-GAMES_REMEMBERED)
      )
    );
  } catch {
    // Storage is blocked or full: it isn't kept.
  }
};
