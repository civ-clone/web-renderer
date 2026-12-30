// A link to a game on a server (#165): `…#server=<wss address>&room=<its key>`. Whoever has the key can join, so it is
//  in the fragment, which a browser sends to nobody, and goes to the server as the first thing said and never in an
//  address, which servers and what is in front of them write down.

export type ServerLink = {
  /** Where the server is: `wss:`, or `ws:` on this machine alone. */
  server: string;
  /** What names the game's room and lets somebody into it. */
  room: string;
};

const ROOM = /^[\w-]{22,64}$/,
  HERE = ['localhost', '127.0.0.1', '[::1]'];

/** The server an address names, or null for one that isn't a server's, or that would be spoken to in the open. */
const serverAt = (address: string): string | null => {
  try {
    const { protocol, hostname, host, pathname } = new URL(address);

    return protocol === 'wss:' ||
      (protocol === 'ws:' && HERE.includes(hostname))
      ? `${protocol}//${host}${pathname}`
      : null;
  } catch {
    return null;
  }
};

/** What `address`, a page's whole address, says of a game on a server: null where it isn't a link to one. */
export const readServerLink = (address: string): ServerLink | null => {
  const [, fragment = ''] = address.split('#'),
    said = new URLSearchParams(fragment),
    server = serverAt(said.get('server') ?? ''),
    room = said.get('room') ?? '';

  return server === null || !ROOM.test(room) ? null : { server, room };
};

/** The link to a game on a server, from the address of the page it is played in. */
export const serverLink = (
  page: string,
  { server, room }: ServerLink
): string => `${page.split('#')[0]}#${new URLSearchParams({ server, room })}`;

export default readServerLink;
