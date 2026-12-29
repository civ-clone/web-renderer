// The connecting code (#162): its own script, `dist/network.js`, which the page fetches when it is asked to host or
//  join a game and not before (`lib/loadNetwork.ts`). Rooms between browsers are link-room's: the host's page opens
//  one, its link names it, and whoever opens the link is connected straight to the host's browser. There is no server
//  of civ.one's: the two find each other through public meeting places, which see nothing of the game.

import {
  createMemberIdentity,
  exportMemberIdentity,
  hostRoom,
  importMemberIdentity,
  joinRoom,
  readRoomLink,
  roomLink,
  signallerFor,
} from 'link-room';
import type { MemberIdentity, Peer } from 'link-room';
import { NETWORK_GLOBAL, Network, NetworkPipe } from './types';
import codec from './lib/codec';
import { joinServer, seatKey } from './joinServer';
import { readServerLink } from './lib/serverLink';

const APP_ID = 'civ.one',
  ME = 'civ.one.network.me',
  // One game's worth: the largest game has seven players and the barbarians.
  MOST_GUESTS = 6,
  // The most a guest's page may send in one message, in bytes, and what stands for one that was more.
  MOST_FROM_A_GUEST = 64 * 1024,
  TOO_MUCH = Symbol('too much');

const pipeOf = (peer: Peer, id: string = peer.id): NetworkPipe => ({
  // To a host, the name a page's key gives it: the same each time it connects, which is how it gets its seat back.
  id,
  send: (message) => peer.send(message),
  buffered: () => peer.buffered,
  onMessage: (handler) =>
    void peer.onMessage((message): void =>
      // More than a page may send in one message, or nothing that can be read: that page is not listened to again.
      message === TOO_MUCH ? peer.close() : handler(message)
    ),
  onClose: (handler) => void peer.onClose(handler),
  onState: (handler) => void peer.onState(handler),
  close: () => peer.close(),
});

// Who this tab is to a host, for as long as the tab is open: a page loaded again, or whose connection went, is known
//  for the same player. For the tab and not the browser, as two tabs that were one player would each take the
//  other's place.
const me = async (): Promise<MemberIdentity> => {
  try {
    const kept = sessionStorage.getItem(ME);

    if (kept) {
      return await importMemberIdentity(JSON.parse(kept));
    }
  } catch {
    // Nothing kept that can be read: a new one will do.
  }

  const identity = await createMemberIdentity();

  try {
    sessionStorage.setItem(
      ME,
      JSON.stringify(await exportMemberIdentity(identity))
    );
  } catch {
    // Nowhere to keep it: it lasts as long as the page.
  }

  return identity;
};

// This page's key to the room it joins on a server (#165): one page is in one game.
let key: Promise<string> | null = null;

const network: Network = {
  isLink: (address) =>
    readServerLink(address) !== null || readRoomLink(address) !== null,

  host: async ({ page, onGuest, onReachable }) => {
    const room = await hostRoom({
      appId: APP_ID,
      signaller: signallerFor(),
      // What a guest sends is small: anything larger is not read at all.
      codec: {
        encode: codec.encode,
        decode: (bytes) => {
          if (bytes.length > MOST_FROM_A_GUEST) {
            return TOO_MUCH;
          }

          // What can't be read is treated as what is too much: left unsaid, it would cost this page the reading
          //  as often as a guest cared to send it.
          try {
            return codec.decode(bytes);
          } catch {
            return TOO_MUCH;
          }
        },
      },
      maxPeers: MOST_GUESTS,
      onPeer: (peer) => {
        // Only a page that says who it is, with a key to show for it: a name of the page's own choosing could be
        //  another player's, and with it their seat.
        if (peer.member === null) {
          peer.close();

          return;
        }

        onGuest(pipeOf(peer, peer.member));
      },
      onStatus: ({ failing, total }) => onReachable?.(failing < total),
      onWarning: (warning) => console.warn(warning.message),
    });

    return {
      link: roomLink(page, { secret: room.secret, host: room.host }),
      close: () => room.close(),
    };
  },

  join: async (link, { onProgress, version = '' } = {}) => {
    // A game on a server (#165) is joined there, and by nobody else's browser.
    const onServer = readServerLink(link);

    if (onServer !== null) {
      key ??= seatKey(onServer);

      return joinServer(onServer, { key: await key, version, onProgress });
    }

    const details = readRoomLink(link);

    if (details === null) {
      throw new TypeError('That is not a link to a game.');
    }

    return pipeOf(
      await joinRoom({
        appId: APP_ID,
        secret: details.secret,
        host: details.host,
        version: details.version,
        identity: await me(),
        signaller: signallerFor(
          details.via.length > 0 ? details.via : undefined
        ),
        codec,
        onState: onProgress,
        onWarning: (warning) => console.warn(warning.message),
      })
    );
  },
};

(globalThis as unknown as { [NETWORK_GLOBAL]?: Network })[NETWORK_GLOBAL] =
  network;
