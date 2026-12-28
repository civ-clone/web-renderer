// The name this browser's player last gave for a game with other people (#162), offered first the next time. Kept
//  free of DOM imports so it can be tested in Node.
import { cleanPlayerName } from '@civ-clone/ui-protocol/lib/playerName';

export type NameStorage = Pick<Storage, 'getItem' | 'setItem'>;

const storageKey = 'civ.playerName';

const browserStorage = (): NameStorage | null =>
  globalThis.localStorage ?? null;

/** The name last given here, or none: storage that is blocked or unreadable just means it is asked for again. */
export const rememberedPlayerName = (
  storage: () => NameStorage | null = browserStorage
): string => {
  try {
    return cleanPlayerName(storage()?.getItem(storageKey));
  } catch {
    return '';
  }
};

// What this tab's player has given already, in this visit: a page loaded again mid-game goes straight back to it.
const tabStorage = (): NameStorage | null => globalThis.sessionStorage ?? null;

/** The name given in this tab already, or none. */
export const playerNameGivenHere = (
  storage: () => NameStorage | null = tabStorage
): string => rememberedPlayerName(storage);

/** Keeps `name` as the one given in this tab. */
export const givePlayerNameHere = (
  name: string,
  storage: () => NameStorage | null = tabStorage
): void => rememberPlayerName(name, storage);

export const rememberPlayerName = (
  name: string,
  storage: () => NameStorage | null = browserStorage
): void => {
  const cleaned = cleanPlayerName(name);

  if (cleaned === '') {
    return;
  }

  try {
    storage()?.setItem(storageKey, cleaned);
  } catch {
    // Storage is blocked or full: the name is asked for again next time.
  }
};
