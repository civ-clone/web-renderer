// What each game was last started with (#1247): its grid, the world's size and how many civilizations, which New Game
//  starts that game with next time, without asking. Kept in this browser beside the difficulty (`difficulty.ts`), and
//  free of DOM imports so it can be tested in Node. It's a convenience, so storage that is blocked, full or unreadable
//  just means the defaults.

import { TopologyId } from './topologyFor';

export type LastNewGameStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** What a game was last started with. Each part is missing until it has been chosen. */
export type LastNewGame = {
  topologyId?: TopologyId;
  /** The world size's key: `normal`, `large`… */
  size?: string;
  players?: number;
  /** How many city states (#2299), of rules that have them. */
  cityStates?: number;
  /** The add-ons it had (#1817), by id, which quick start and Earth play it with where they are still offered. */
  addOns?: string[];
  /**
   * The default add-ons of its rules (#2298) the player cleared, by id, which stay cleared. Its rules' other default
   *  add-ons are ticked whatever `addOns` says, so a default that is new since is ticked.
   */
  clearedAddOns?: string[];
};

const storageKey = 'civ.newGame';

const browserStorage = (): LastNewGameStorage | null =>
  globalThis.localStorage ?? null;

const readAll = (
  storage: () => LastNewGameStorage | null
): { [game: string]: LastNewGame } => {
  try {
    const parsed = JSON.parse(storage()?.getItem(storageKey) ?? '{}');

    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
};

/**
 * What `game` (a set's id, or `''` where there is only the one game) was last started with in this browser, keeping
 *  only the parts that are what they should be.
 */
export const lastNewGame = (
  game: string,
  storage: () => LastNewGameStorage | null = browserStorage
): LastNewGame => {
  const stored = readAll(storage)[game],
    last: LastNewGame = {};

  if (stored === null || typeof stored !== 'object') {
    return last;
  }

  if (typeof stored.topologyId === 'string') {
    last.topologyId = stored.topologyId;
  }

  if (typeof stored.size === 'string') {
    last.size = stored.size;
  }

  if (
    typeof stored.players === 'number' &&
    Number.isInteger(stored.players) &&
    stored.players > 0
  ) {
    last.players = stored.players;
  }

  if (
    typeof stored.cityStates === 'number' &&
    Number.isInteger(stored.cityStates) &&
    stored.cityStates >= 0
  ) {
    last.cityStates = stored.cityStates;
  }

  (['addOns', 'clearedAddOns'] as const).forEach((key) => {
    const ids: unknown = stored[key];

    if (Array.isArray(ids) && ids.every((id) => typeof id === 'string')) {
      last[key] = [...ids];
    }
  });

  return last;
};

/**
 * What to keep of the add-ons a game was started with (#1817), when its rules tick `defaults` unless they're cleared
 *  (#2298), given what it was last started with: those ticked, but a default, which comes with the rules and isn't
 *  taken to the game's other rules unless it was kept ticked before; and the defaults left unticked, with those of
 *  its other rules cleared before.
 */
export const addOnsToKeep = (
  ticked: string[],
  defaults: string[],
  last: Pick<LastNewGame, 'addOns' | 'clearedAddOns'> = {}
): Required<Pick<LastNewGame, 'addOns' | 'clearedAddOns'>> => ({
  addOns: ticked.filter(
    (id) => !defaults.includes(id) || (last.addOns ?? []).includes(id)
  ),
  clearedAddOns: [
    ...(last.clearedAddOns ?? []).filter((id) => !defaults.includes(id)),
    ...defaults.filter((id) => !ticked.includes(id)),
  ],
});

/** Keeps what `game` was started with, for New Game to start it with next time. */
export const rememberNewGame = (
  game: string,
  choices: Required<Pick<LastNewGame, 'topologyId' | 'size' | 'players'>> &
    Pick<LastNewGame, 'addOns' | 'cityStates' | 'clearedAddOns'>,
  storage: () => LastNewGameStorage | null = browserStorage
): void => {
  try {
    storage()?.setItem(
      storageKey,
      JSON.stringify({ ...readAll(storage), [game]: choices })
    );
  } catch {
    // Storage is blocked or full: the next game starts with the defaults instead.
  }
};

/**
 * Keeps the add-ons `game` was started with (#1817), leaving the rest of what it was last started with as it is: for a
 *  game started on a map New Game doesn't offer again (Earth, a size typed in).
 */
export const rememberAddOns = (
  game: string,
  addOns: string[],
  storage: () => LastNewGameStorage | null = browserStorage,
  // The default add-ons cleared (#2298), where the game's rules have any.
  clearedAddOns?: string[],
  // How many city states it had (#2299), where the game's rules have any.
  cityStates?: number
): void => {
  try {
    const all = readAll(storage),
      stored = all[game];

    storage()?.setItem(
      storageKey,
      JSON.stringify({
        ...all,
        [game]: {
          ...(stored !== null && typeof stored === 'object' ? stored : {}),
          addOns,
          ...(clearedAddOns === undefined ? {} : { clearedAddOns }),
          ...(cityStates === undefined ? {} : { cityStates }),
        },
      })
    );
  } catch {
    // Storage is blocked or full: the next game starts with the defaults instead.
  }
};
