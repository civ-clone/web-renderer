import { Refused, refusalOf, refusalIn } from './lib/refusals';
import codec from './lib/codec';
import { JoinProgress, NetworkPipe, PipeState } from './types';
import { ServerLink } from './lib/serverLink';

// How long a connection has to be made and answered, and how long the server is tried for before it is given up on: a
//  server being started again is back within moments, in ms.
const ANSWER_WITHIN = 20000,
  TRIED_FOR = 45000,
  BETWEEN_TRIES = 1500,
  SEATS_HERE = 8;

export type JoinServerOptions = {
  /** This page's version of the game, which the server's has to be. */
  version: string;
  /** Who this player is to that room: the same each time, which is how they get their seat back. */
  key: string;
  onProgress?: (progress: JoinProgress) => void;
  WebSocket?: typeof globalThis.WebSocket;
  /** How long each wait is, for the suites to shorten. */
  triedFor?: number;
  betweenTries?: number;
  /** What this page has been refused, for the suites, whose pages are all in one place. */
  refused?: Map<string, Refused>;
};

// The rooms that have let this page go for good, by address and key, with why: asked again, the answer is the same.
const refusedHere = new Map<string, Refused>();

const connect = (
  { server, room }: ServerLink,
  {
    version,
    key,
    onProgress,
    WebSocket: Socket,
    refused = refusedHere,
  }: JoinServerOptions
): Promise<NetworkPipe> =>
  new Promise((resolve, reject) => {
    const socket = new (Socket ?? globalThis.WebSocket)(server),
      messages: ((message: unknown) => void)[] = [],
      closes: (() => void)[] = [],
      states: ((state: PipeState) => void)[] = [],
      // What has come before anything listens for it.
      early: unknown[] = [];

    let joined = false,
      over = false;

    const waiting = setTimeout((): void => socket.close(), ANSWER_WITHIN);

    socket.binaryType = 'arraybuffer';

    socket.addEventListener('open', (): void => {
      onProgress?.('connecting');
      socket.send(codec.encode({ room, key, version }));
    });

    socket.addEventListener('message', ({ data }): void => {
      let message: unknown;

      try {
        message = codec.decode(
          typeof data === 'string'
            ? new TextEncoder().encode(data)
            : new Uint8Array(data as ArrayBuffer)
        );
      } catch (error) {
        console.warn(error);

        return;
      }

      if (joined) {
        if (messages.length === 0) {
          early.push(message);

          return;
        }

        messages.forEach((handler) => handler(message));

        return;
      }

      const id = (message as { joined?: unknown } | null)?.joined;

      if (typeof id !== 'string') {
        socket.close();

        return;
      }

      joined = true;
      clearTimeout(waiting);
      onProgress?.('connected');

      resolve({
        id,
        send: (sent) => socket.send(codec.encode(sent)),
        buffered: () => socket.bufferedAmount,
        onMessage: (handler): void => {
          messages.push(handler);
          early.splice(0).forEach((held) => handler(held));
        },
        onClose: (handler): void => {
          // Gone already: said once whoever asks has finished asking.
          if (over) {
            queueMicrotask(handler);

            return;
          }

          closes.push(handler);
        },
        onState: (handler) => void states.push(handler),
        close: () => socket.close(),
      });
    });

    // An error is always followed by a close, which says as much as a page is told.
    socket.addEventListener('error', (): void => {});
    socket.addEventListener('close', ({ code }): void => {
      if (over) {
        return;
      }

      over = true;
      clearTimeout(waiting);

      const refusal = refusalOf(code);

      if (refusal !== null) {
        refused.set(`${server} ${room} ${key}`, new Refused(refusal));
      }

      states.forEach((handler) => handler('closed'));
      closes.forEach((handler) => handler());

      reject(
        refusal === null
          ? new Error('The server couldn’t be reached.')
          : new Refused(refusal)
      );
    });
  });

/**
 * Joins the game `link` is for on a server (#165), over a WebSocket: the player's own page is all that connects to it,
 * so no network has to let another player's in. Tried for a while where the server isn't there, and not again at all
 * once it has said this page isn't wanted.
 */
export const joinServer = async (
  link: ServerLink,
  options: JoinServerOptions
): Promise<NetworkPipe> => {
  const {
      triedFor = TRIED_FOR,
      betweenTries = BETWEEN_TRIES,
      refused = refusedHere,
    } = options,
    until = Date.now() + triedFor,
    before = refused.get(`${link.server} ${link.room} ${options.key}`);

  if (before !== undefined) {
    throw before;
  }

  for (;;) {
    options.onProgress?.('finding');

    try {
      return await connect(link, options);
    } catch (error) {
      if (error instanceof Refused || Date.now() + betweenTries > until) {
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, betweenTries));
    }
  }
};

// Where the tab keeps which of the browser's keys to a room is its own.
const placeOf = ({ server, room }: ServerLink): string =>
    `civ.one.network.seat.${new URL(server).origin}.${room}`,
  mineAt = (link: ServerLink): string => `${placeOf(link)}.mine`;

const made = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');

/**
 * This player's key to a room, kept in the browser, so that a game played over days is still theirs after the page has
 * been closed. Two tabs of one browser are two players: each holds one of the keys kept here for as long as it is
 * open, and one that isn't held is the next tab's. A tab loaded again asks first for the one it was let in with
 * (`joinSeated`), or it would be the player of a tab closed meanwhile.
 *
 * Another for each server, whatever room a link says it is for: a link can name any server, and one that was told the
 * key to a room somewhere else could take the player's seat there.
 */
export const seatKey = async (link: ServerLink): Promise<string> => {
  const at = (index: number): string => `${placeOf(link)}.${index}`,
    kept = (index: number): string => {
      const key = localStorage.getItem(at(index)) ?? made();

      localStorage.setItem(at(index), key);

      return key;
    };

  try {
    if (navigator.locks === undefined) {
      return kept(0);
    }

    const mine = sessionStorage.getItem(mineAt(link)),
      indexes = Array.from({ length: SEATS_HERE }, (_, index) => index),
      isMine = (index: number): boolean =>
        mine !== null && localStorage.getItem(at(index)) === mine;

    for (const index of [
      ...indexes.filter(isMine),
      ...indexes.filter((index) => !isMine(index)),
    ]) {
      const held = await new Promise<boolean>((resolve, reject) => {
        navigator.locks
          .request(at(index), { ifAvailable: true }, (lock) => {
            resolve(lock !== null);

            // Held until the page goes.
            return lock === null ? undefined : new Promise<void>(() => {});
          })
          .catch(reject);
      });

      if (held) {
        return kept(index);
      }
    }
  } catch (error) {
    console.warn(error);
  }

  // Nowhere to keep it, or every one of them is held: it lasts as long as the page.
  return made();
};

/**
 * Joins as `joinServer` does, and has the tab keep the key it was let in with. One it is turned away with, as everybody
 * the game is for has joined, is kept no longer: the player's own may be free by the time the page is loaded again.
 */
export const joinSeated = async (
  link: ServerLink,
  options: JoinServerOptions
): Promise<NetworkPipe> => {
  const keep = (key: string | null): void => {
    try {
      if (key === null) {
        sessionStorage.removeItem(mineAt(link));
      } else {
        sessionStorage.setItem(mineAt(link), key);
      }
    } catch (error) {
      console.warn(error);
    }
  };

  try {
    const pipe = await joinServer(link, options);

    keep(options.key);

    return pipe;
  } catch (error) {
    if (refusalIn(error) === 'full') {
      keep(null);
    }

    throw error;
  }
};

export default joinServer;
