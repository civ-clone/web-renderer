import { IncomingMessage, Server, ServerResponse, createServer } from 'http';
import { REFUSALS, Refusal } from '@civ-clone/ui-network/lib/refusals';
import Rooms, { NoRoomLeft, NotNow } from './Rooms';
import { WebSocket, WebSocketServer } from 'ws';
import { isIPv6 } from 'net';
import { createReadStream, statSync } from 'fs';
import { extname, join, normalize, sep } from 'path';
import type { Config } from './config';
import { Duplex, pipeline } from 'stream';
import type { RoomPipe } from './Room';
import codec from '@civ-clone/ui-network/lib/codec';
import { multiplayerAsked } from '@civ-clone/ui-client/lib/multiplayer';
import { readSetup } from './setup';
import { serverLink } from '@civ-clone/ui-network/lib/serverLink';
import { MayMake, Tries, withKey } from './mayMake';

// What a page may send in one message, as a host's page has it, and how long one has to say who it is.
const MOST_FROM_A_PAGE = 64 * 1024,
  SAYS_WITHIN = 10000,
  // How often each connection is asked whether it is still there: what is in front of a server closes a quiet one.
  ASKED_EVERY = 25000,
  MOST_ASKED = 8 * 1024,
  // The most one page may send in `COUNTED_FOR` ms, in bytes, and how many requests, which are answered at length:
  //  every room is served by this one process.
  MOST_SENT = 512 * 1024,
  MOST_ASKED_FOR = 120,
  COUNTED_FOR = 10000,
  // How long a request may go with nothing taken or sent, and how many one address may have at once, as
  //  everything open is held by the one process that every game depends on. A page asks for every model of a set at once,
  //  and what is in front of the server may pass them all on together.
  STILL_FOR = 30000,
  MOST_REQUESTS = 256,
  // How many connections of any kind an address may have, where it is the player's own and not what is in front.
  MOST_SOCKETS = 64,
  // How many times one address may be wrong about the key to make games with, and in how long.
  MOST_WRONG = 10,
  WRONG_WITHIN = 10 * 60 * 1000,
  // How deep what a page sends may go. Nothing a page says is near it, and what is far past it can't be passed on.
  DEEPEST = 40,
  KEY = /^[\w-]{16,128}$/,
  TYPES: { [extension: string]: string } = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2',
    '.glb': 'model/gltf-binary',
    '.wasm': 'application/wasm',
  };

const answer = (
  response: ServerResponse,
  status: number,
  said: object
): void => {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(said) + '\n');
};

const bodyOf = (request: IncomingMessage): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;

    request.on('data', (part: Buffer): void => {
      size += part.length;

      if (size > MOST_ASKED) {
        reject(new TypeError('Too much was sent.'));
        request.destroy();

        return;
      }

      parts.push(part);
    });
    request.on('error', reject);
    request.on('end', (): void => {
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString('utf8')));
      } catch {
        reject(new TypeError('What was sent isn’t JSON.'));
      }
    });
  });

// What the server's own address shows by itself, without the `?multiplayer=1` its links carry: the game's menu there would offer
//  nothing of the server's, as if it weren't one.
const NO_LINK = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>A server for civ.one games</title>
<body style="font: 1rem/1.5 system-ui, sans-serif; max-width: 36rem; margin: 3rem auto; padding: 0 1rem">
<h1>A server for civ.one games</h1>
<p>It is running. To join a game, open the whole link you were sent: this is only the start of one.</p>
</html>
`;

/** The page itself: `index.html`, its icon and what is under `dist/`, and nothing else that is beside them. */
const servePage = (
  root: string,
  request: IncomingMessage,
  response: ServerResponse
): void => {
  let path: string;

  try {
    path = normalize(
      decodeURIComponent((request.url ?? '/').split('?')[0]!)
    ).replace(/^[/\\]+/, '');
  } catch {
    answer(response, 400, { error: 'That isn’t an address.' });

    return;
  }

  const file = path === '' ? 'index.html' : path,
    // The server's own code is built beside the page's.
    served =
      ['index.html', 'favicon.ico'].includes(file) ||
      (file.startsWith(`dist${sep}`) &&
        !file.startsWith(join('dist', 'server')));

  if (
    file === 'index.html' &&
    !multiplayerAsked((request.url ?? '').split('?')[1] ?? '')
  ) {
    response.writeHead(200, {
      'Content-Type': TYPES['.html']!,
      'Content-Length': Buffer.byteLength(NO_LINK),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    });
    response.end(request.method === 'HEAD' ? undefined : NO_LINK);

    return;
  }

  let size = -1;

  if (served && !file.includes('\0')) {
    try {
      const found = statSync(join(root, file));

      size = found.isFile() ? found.size : -1;
    } catch {
      // Not there.
    }
  }

  if (size < 0) {
    answer(response, 404, { error: 'There is nothing here.' });

    return;
  }

  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': size,
    'X-Content-Type-Options': 'nosniff',
    // Asked for by version, but for the page that says which.
    'Cache-Control':
      file === 'index.html' ? 'no-cache' : 'public, max-age=3600',
  });

  if (request.method === 'HEAD') {
    response.end();

    return;
  }

  // Closes the file too where whoever asked goes half-way.
  pipeline(createReadStream(join(root, file)), response, (): void => {});
};

const tooDeep = (value: unknown): boolean => {
  let level = [value];

  for (let depth = 0; level.length > 0; depth++) {
    if (depth > DEEPEST) {
      return true;
    }

    level = level.flatMap((held) =>
      typeof held === 'object' && held !== null ? Object.values(held) : []
    );
  }

  return false;
};

// Who a connection counts as being from: an address, or for IPv6 the network it is in, whose every address is one
//  person's to use.
export const countedAs = (address: string): string => {
  if (!isIPv6(address)) {
    return address;
  }

  const four = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);

  if (four !== null) {
    return four[1]!;
  }

  const [start = '', end] = address.split('::'),
    before = start === '' ? [] : start.split(':'),
    after = end === undefined || end === '' ? [] : end.split(':'),
    all =
      end === undefined
        ? before
        : [
            ...before,
            ...new Array(Math.max(0, 8 - before.length - after.length)).fill(
              '0'
            ),
            ...after,
          ];

  return all
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':');
};

/** A connection as the rooms have one. */
const pipeOf = (socket: WebSocket, id: string): RoomPipe => {
  const messages: ((message: unknown) => void)[] = [],
    closes: (() => void)[] = [],
    refuse = (why: Refusal): void => socket.close(REFUSALS[why], why);
  // What came before anything listened, which is no more than a page may send at once: its hello.
  const early: unknown[] = [];

  let handled = 0,
    since = Date.now(),
    sent = 0,
    asked = 0;

  socket.on('message', (data: Buffer): void => {
    // Closed already, for what came before.
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }

    if (Date.now() - since > COUNTED_FOR) {
      since = Date.now();
      sent = asked = 0;
    }

    sent += data.length;

    if (sent > MOST_SENT) {
      socket.close(1008);

      return;
    }

    let message: unknown;

    // Whatever one page sends is its own loss, and never the server's, which every other game is on.
    try {
      message = codec.decode(data);

      if (tooDeep(message)) {
        throw new TypeError('Too deep.');
      }

      if (
        (message as { id?: unknown } | null)?.id !== undefined &&
        ++asked > MOST_ASKED_FOR
      ) {
        socket.close(1008);

        return;
      }

      messages.forEach((handler) => handler(message));
    } catch (error) {
      // Once for a connection, as it is closed.
      console.warn(`A page was let go: ${(error as Error).message}`);
      socket.close(1007);

      return;
    }

    // The room listens at once, and the host's part once the game's process is up.
    if (messages.length < 2) {
      if (++handled > 50) {
        socket.close(1008);

        return;
      }

      early.push(message);
    }
  });
  socket.on('close', () => closes.forEach((handler) => handler()));

  return {
    id,
    send: (message) => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(codec.encode(message));
      }
    },
    buffered: () => socket.bufferedAmount,
    onMessage: (handler): void => {
      messages.push(handler);

      if (messages.length === 2) {
        early.splice(0).forEach((message) => handler(message));
      }
    },
    onClose: (handler) => void closes.push(handler),
    onState: (): void => {},
    close: () => socket.close(1012),
    refuse,
  };
};

/**
 * The server (#165): the page, a way to make a room for whoever holds the key to, and the connections of those who
 * open a room's link. `version` is the game's, which a page's has to be.
 */
export const serve = (
  rooms: Rooms,
  config: Pick<
    Config,
    | 'address'
    | 'connections'
    | 'createKey'
    | 'origins'
    | 'page'
    | 'perAddress'
    | 'proxied'
  >,
  version: string,
  // Who may make games here, which is whoever has the key unless said otherwise; and the rest for the suites to lessen.
  {
    mayMake = withKey(config.createKey),
    stillFor = STILL_FOR,
    mostRequests = MOST_REQUESTS,
  }: { mayMake?: MayMake; stillFor?: number; mostRequests?: number } = {}
): Server => {
  let warned = false;

  const own = new URL(config.address).origin,
    socketAddress = config.address.replace(/^http/, 'ws') + '/play',
    from: Map<string, number> = new Map(),
    requests: Map<string, number> = new Map(),
    // One more from `address`, until what is returned is called.
    count = (counts: Map<string, number>, address: string): (() => void) => {
      counts.set(address, (counts.get(address) ?? 0) + 1);

      return (): void => {
        const left = (counts.get(address) ?? 1) - 1;

        if (left > 0) {
          counts.set(address, left);
        } else {
          counts.delete(address);
        }
      };
    },
    addressOf = (request: IncomingMessage): string =>
      // What is in front of the server adds who it heard from to the end: what comes before is anybody's to say.
      (config.proxied
        ? String(request.headers['x-forwarded-for'] ?? '')
            .split(',')
            .pop()
            ?.trim()
        : '') ||
      request.socket.remoteAddress ||
      '',
    sockets = new WebSocketServer({
      noServer: true,
      maxPayload: MOST_FROM_A_PAGE,
      // The game is JSON, which packs to a tenth. Each message by itself, so that nothing is held for a connection
      //  between them, and a few at a time.
      perMessageDeflate: {
        serverNoContextTakeover: true,
        clientNoContextTakeover: true,
        concurrencyLimit: 4,
        threshold: 1024,
      },
    }),
    tries = new Tries(MOST_WRONG, WRONG_WITHIN),
    // Whether games may be made for `request`, which has been answered where they may not.
    allowed = async (
      request: IncomingMessage,
      response: ServerResponse
    ): Promise<boolean> => {
      const { authorization, origin, 'sec-fetch-site': site } = request.headers,
        address = countedAs(addressOf(request)),
        // Nothing sent is nothing guessed: another site's page can have a browser ask, and mustn't use up its tries.
        guess = authorization !== undefined;

      // A browser says whose page is asking: only this server's own may, and what isn't a browser says nothing. It has
      //  no origin to say for a picture, say, but still that it is for another site.
      if (
        (origin !== undefined && origin !== own) ||
        (site !== undefined && site !== 'same-origin')
      ) {
        answer(response, 403, {
          error: 'Games are made here only from this server’s own page.',
        });

        return false;
      }

      if (guess && !tries.begin(address)) {
        answer(response, 429, {
          error: 'The key was wrong too many times. Try again in ten minutes.',
        });

        return false;
      }

      if (!(await mayMake(request))) {
        answer(response, 401, {
          error: 'A key is needed to make a game here.',
        });

        return false;
      }

      if (guess) {
        tries.right(address);
      }

      return true;
    },
    make = async (
      request: IncomingMessage,
      response: ServerResponse
    ): Promise<void> => {
      try {
        if (!(await allowed(request, response))) {
          return;
        }

        const asked = readSetup(await bodyOf(request)),
          setup = await rooms.settle(asked);

        // Nobody is left to be given its link.
        if (response.destroyed) {
          return;
        }

        const room = rooms.make(setup),
          map = asked.map === undefined ? '' : `&map=${asked.map}`;

        answer(response, 201, {
          link: serverLink(`${config.address}/?multiplayer=1${map}`, {
            server: socketAddress,
            room,
          }),
          // What it turned out as, for whoever made it to see before they send the link.
          game: setup,
        });
      } catch (error) {
        const later = error instanceof NoRoomLeft || error instanceof NotNow,
          known = error instanceof TypeError || later;

        if (!known) {
          console.error(error);
        }

        answer(response, known ? (later ? 503 : 400) : 500, {
          error: known ? (error as Error).message : 'That didn’t work.',
        });
      }
    },
    server = createServer((request, response): void => {
      response.on('error', () => response.destroy());

      const path = (request.url ?? '/').split('?')[0],
        address = countedAs(addressOf(request));

      if ((requests.get(address) ?? 0) >= mostRequests) {
        answer(response, 429, { error: 'Too much is being asked for.' });

        return;
      }

      response.on('close', count(requests, address));

      if (path === '/rooms' && request.method === 'POST') {
        void make(request, response);
      } else if (path === '/rooms' && request.method === 'GET') {
        // For a page to know before it asks what the game is to be.
        void allowed(request, response)
          .then((may) => may && answer(response, 200, { make: true, at: own }))
          .catch((error): void => {
            console.error(error);
            answer(response, 500, { error: 'That didn’t work.' });
          });
      } else if (path === '/status' && request.method === 'GET') {
        answer(response, 200, { version, ...rooms.status() });
      } else if (request.method === 'GET' || request.method === 'HEAD') {
        servePage(config.page, request, response);
      } else {
        answer(response, 405, { error: 'That isn’t done here.' });
      }
    }),
    alive: WeakSet<WebSocket> = new WeakSet(),
    asking = setInterval((): void => {
      sockets.clients.forEach((socket): void => {
        if (!alive.has(socket)) {
          socket.terminate();

          return;
        }

        alive.delete(socket);
        socket.ping();
      });
    }, ASKED_EVERY);

  // A page's own connection is taken out of this once it is one (`ws`), and is asked whether it is there instead.
  server.setTimeout(stillFor);
  server.maxConnections = config.connections * 2;

  if (!config.proxied) {
    const sockets: Map<string, number> = new Map();

    server.on('connection', (socket): void => {
      const address = countedAs(socket.remoteAddress ?? '');

      if ((sockets.get(address) ?? 0) >= MOST_SOCKETS) {
        socket.destroy();

        return;
      }

      socket.on('close', count(sockets, address));
    });
    server.on('request', ({ headers }: IncomingMessage): void => {
      if (headers['x-forwarded-for'] !== undefined && !warned) {
        warned = true;
        console.warn(
          'Something is in front of this server, and everybody counts as one address: set PROXIED=1.'
        );
      }
    });
  }

  server.on(
    'upgrade',
    (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
      const { origin } = request.headers,
        address = countedAs(addressOf(request)),
        refuse = (status: string): void => {
          // Whether or not the other end closes its half.
          socket.once('finish', () => socket.destroy());
          socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
        };

      socket.on('error', () => socket.destroy());

      if ((request.url ?? '').split('?')[0] !== '/play') {
        refuse('404 Not Found');
      } else if (
        // A browser always says whose page is asking: another site's isn't let in, whoever is looking at it.
        origin === undefined ||
        (origin !== own && !config.origins.includes(origin))
      ) {
        refuse('403 Forbidden');
      } else if ((from.get(address) ?? 0) >= config.perAddress) {
        refuse('429 Too Many Requests');
      } else if (sockets.clients.size >= config.connections) {
        refuse('503 Service Unavailable');
      } else {
        sockets.handleUpgrade(request, socket, head, (made): void => {
          made.on('close', count(from, address));
          sockets.emit('connection', made, request);
        });
      }
    }
  );

  sockets.on('connection', (socket): void => {
    alive.add(socket);
    socket.on('pong', () => alive.add(socket));
    socket.on('error', (): void => socket.terminate());

    const waiting = setTimeout(() => socket.close(1008), SAYS_WITHIN);

    socket.on('close', () => clearTimeout(waiting));
    socket.once('message', (data: Buffer): void => {
      clearTimeout(waiting);

      let said: { room?: unknown; key?: unknown; version?: unknown };

      try {
        said = (codec.decode(data) ?? {}) as typeof said;
      } catch {
        socket.close(1007);

        return;
      }

      const { room, key } = said,
        refuse = (why: Refusal): void => socket.close(REFUSALS[why], why);

      if (
        typeof room !== 'string' ||
        typeof key !== 'string' ||
        !KEY.test(room) ||
        !KEY.test(key)
      ) {
        socket.close(1008);

        return;
      }

      if (said.version !== version) {
        refuse('version');

        return;
      }

      const why = rooms.enter(room, key, (member) => {
        socket.send(codec.encode({ joined: member }));

        return pipeOf(socket, member);
      });

      if (why === 'again') {
        socket.close(1012);
      } else if (why !== null) {
        refuse(why);
      }
    });
  });

  server.on('close', () => clearInterval(asking));

  return server;
};

export default serve;
