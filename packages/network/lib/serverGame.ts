// Making a game on a server (#165) from its own page: which server, the key it wants, and asking it. The page goes to the
//  server rather than asking from where it is, so the server lets in no other site's page, and the page and the server
//  are always one version.

import type { AskedGame } from '@civ-clone/ui-client/lib/askedGame';
import multiplayerAsked from '@civ-clone/ui-client/lib/multiplayer';
import { readAddress } from './gameLink';

type Stored = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const ADDRESS = 'civ.server.address',
  // Storage is a site's own, so this is the key of the server whose page this is, and no other's page can read it.
  KEY = 'civ.server.key',
  MAKE = 'make',
  HERE = ['localhost', '127.0.0.1', '[::1]'];

const browserStorage = (): Stored | null => globalThis.localStorage ?? null;

// Storage that is blocked or full only means it is asked for again.
const remembered = (name: string, storage: () => Stored | null): string => {
    try {
      return storage()?.getItem(name) ?? '';
    } catch {
      return '';
    }
  },
  remember = (
    name: string,
    value: string,
    storage: () => Stored | null
  ): void => {
    try {
      if (value === '') {
        storage()?.removeItem(name);
      } else {
        storage()?.setItem(name, value);
      }
    } catch {
      // As above.
    }
  };

/** The server last chosen in this browser, as it is typed, or none. */
export const rememberedServer = (
  storage: () => Stored | null = browserStorage
): string => remembered(ADDRESS, storage);

export const rememberServer = (
  address: string,
  storage: () => Stored | null = browserStorage
): void => remember(ADDRESS, address, storage);

/** The key last taken by the server whose page this is, or none. */
export const rememberedServerKey = (
  storage: () => Stored | null = browserStorage
): string => remembered(KEY, storage);

/** Keeps `key` for the server whose page this is, or forgets the one kept, given none. */
export const rememberServerKey = (
  key: string,
  storage: () => Stored | null = browserStorage
): void => remember(KEY, key, storage);

/**
 * The page to make a game at, on the server at the address `typed`, or null where it isn't one a key can be typed at:
 * `https:`, unless it is this machine.
 */
export const serverPage = (typed: string): string | null => {
  const address = readAddress(typed);

  if (
    address === null ||
    address.username !== '' ||
    (address.protocol !== 'https:' && !HERE.includes(address.hostname))
  ) {
    return null;
  }

  return `${address.origin}/?multiplayer=1#${MAKE}=1`;
};

/** Whether the page's address asks for a game to be made at it, as `serverPage` has it. */
export const makesServerGame = ({
  origin,
  search,
  hash,
}: Pick<Location, 'origin' | 'search' | 'hash'>): boolean =>
  multiplayerAsked(search) &&
  serverPage(origin) !== null &&
  new URLSearchParams(hash.replace(/^#/, '')).has(MAKE);

/** Why a server didn't: `wrong` is for the player to put right, with the server's own words for what. */
export type NotMade =
  | 'key'
  | 'tries'
  | 'closed'
  | 'elsewhere'
  | 'busy'
  | 'unreachable'
  | 'failed'
  | 'wrong';

export class ServerRefusal extends Error {
  readonly why: NotMade;

  constructor(why: NotMade, said: string = '') {
    super(said);

    this.why = why;
  }
}

const WHY: { [status: number]: NotMade } = {
  400: 'wrong',
  401: 'key',
  // Another address for the same server than the one it goes by.
  403: 'closed',
  // Nothing that makes games is here, or it isn't let be reached from outside.
  404: 'closed',
  405: 'closed',
  429: 'tries',
  503: 'busy',
};

const ask = async (key: string, init: RequestInit): Promise<any> => {
  let response: Response,
    said: any = null;

  // Nothing else can be sent as one, nor is one.
  if (!/^[\x20-\x7e]+$/.test(key)) {
    throw new ServerRefusal('key');
  }

  try {
    response = await fetch('/rooms', {
      ...init,
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
      // The key goes nowhere but here.
      redirect: 'error',
    });
  } catch {
    throw new ServerRefusal('unreachable');
  }

  try {
    said = await response.json();
  } catch {
    // Not this server's own answer, as when what is in front of it answers for it.
  }

  if (!response.ok) {
    throw new ServerRefusal(
      WHY[response.status] ?? 'failed',
      typeof said?.error === 'string' ? said.error : ''
    );
  }

  return said;
};

/**
 * Resolves where the server whose page this is takes `key`, and otherwise rejects with a `ServerRefusal`: from
 * another address of it than its own, which it makes no games from, with that one.
 */
export const checkServerKey = async (key: string): Promise<void> => {
  const said = await ask(key, {});

  // A page that answers anything with itself is no server.
  if (said?.make !== true) {
    throw new ServerRefusal('closed');
  }

  if (said.at !== globalThis.location.origin) {
    throw new ServerRefusal('elsewhere', String(said.at));
  }
};

/** Makes `game` on the server whose page this is, and resolves with the link to it. */
export const makeServerGame = async (
  key: string,
  game: AskedGame,
  signal?: AbortSignal
): Promise<string> => {
  const said = await ask(key, {
    method: 'POST',
    body: JSON.stringify(game),
    ...(signal === undefined ? {} : { signal }),
  });

  if (typeof said?.link !== 'string') {
    throw new ServerRefusal('failed');
  }

  return said.link;
};
