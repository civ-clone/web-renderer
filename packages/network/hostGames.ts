import {
  PLAYER_NAMES,
  cleanPlayerName,
  sameName,
} from '@civ-clone/ui-protocol/lib/playerName';
import { REMOTE_SEATS } from '@civ-clone/ui-protocol/lib/remote';
import { claimedFingerprint } from '@civ-clone/ui-protocol/lib/gameCopy';
import Transport from '@civ-clone/ui-client/Transport';
import { setHosting } from '@civ-clone/ui-client/lib/hosting';
import loadNetwork from './lib/loadNetwork';
import { Network, NetworkPipe, PipeState } from './types';

// How long a guest whose connection has closed is waited for before the computer plays for them, in ms.
const GRACE = 8000,
  // How long a page that has connected has to say it is here, in ms.
  HELLO_WITHIN = 10000,
  // How long somebody asked for another name has to give one before their connection is closed, in ms. On a server they
  //  keep a place in the game meanwhile, which somebody else may be waiting for.
  RENAME_WITHIN = 120000,
  // How many of those who have been here are remembered by name, the oldest going first.
  MOST_KNOWN = 200,
  // How often one player's page may arrive, and be sent the whole game, in `ARRIVALS_COUNTED_FOR` ms.
  MOST_ARRIVALS = 6,
  ARRIVALS_COUNTED_FOR = 60000,
  // The most a guest may send in `COUNTED_FOR` ms before its connection is closed.
  MOST_SENT = 400,
  COUNTED_FOR = 10000,
  // The most that may wait to be taken by a guest's page, in bytes, before its connection is closed.
  MOST_WAITING = 32 * 1024 * 1024;

export type HostedGuests = {
  link: string;
  /** Who is connected, how each connection stands, and the name each typed: empty where their page gave none. */
  guests(): { id: string; state: PipeState; name: string }[];
  /** The host's own name, as last given. */
  name(): string;
  /**
   * What the host types as their own name. `typing` while it is still being typed: their seat keeps the last one that
   * wasn't, so a name cleared letter by letter doesn't leave its first letter as theirs.
   */
  setName(name: string, typing?: boolean): void;
  /** Whether somebody who is here is called what the host is. */
  nameTaken(): boolean;
  /** Calls `listener` whenever who is here changes. Returns what stops it. */
  onChange(listener: () => void): () => void;
  /** Whether anybody new can find the game just now. */
  reachable(): boolean;
  /** Tells every page that is here that the host is setting a game up. */
  settingUp(): void;
  /** Tells every page that is here that the host has yet to start a game, after all. */
  waiting(): void;
  close(): void;
};

/**
 * Hosts games for players somewhere else (#162), from this page: opens a room they join with its link, and passes
 * what each one's page and their seat in the worker say to each other, inside the worker's `remote` channel.
 *
 * The worker is told who is connected (`remoteSeats`), and seats them when a game next starts, or where the host
 * says as a save is loaded (#2128). It is told when one
 * goes, so that nobody is kept waiting on them, and when one is here, so that a page that has only just arrived is
 * sent the game as it stands.
 *
 * A guest's page is named by its connection, never by anything it sends, and what it sends only ever goes to the
 * worker as that guest's own. The name its player typed is a label beside that, cleaned as it arrives, and the worker
 * is told each one (`playerNames`) for the seats' names. Somebody who joins as a name that somebody here has is asked
 * for another, over the same connection, and has no seat until they give one.
 */
export const hostGames = async (
  transport: Transport,
  page: string,
  // How long each wait is, for the suites to shorten. And what makes the connections, for a server (#165), which has no
  //  page to fetch it, nor menus to tell of it.
  {
    grace = GRACE,
    helloWithin = HELLO_WITHIN,
    renameWithin = RENAME_WITHIN,
    connecting = null,
    hasSeat = (): boolean => false,
  }: {
    grace?: number;
    helloWithin?: number;
    renameWithin?: number;
    connecting?: Pick<Network, 'host'> | null;
    /** Whether somebody has a seat in the game already, whoever is here: they come back to it as they are called. */
    hasSeat?: (id: string) => boolean;
  } = {}
): Promise<HostedGuests> => {
  const network = connecting ?? (await loadNetwork()),
    pipes: Map<string, NetworkPipe> = new Map(),
    states: Map<string, PipeState> = new Map(),
    // The connections whose page has said it is here. Until it has, a page is sent nothing and has no seat: what it
    //  was sent before it was sent the game would be about things it has never heard of.
    greeted: Set<NetworkPipe> = new Set(),
    present = (id: string): boolean => {
      const pipe = pipes.get(id);

      return pipe !== undefined && greeted.has(pipe);
    },
    // Those the worker has been told are here, and not yet that they have gone.
    seated: Set<string> = new Set(),
    // Those of them with no page here just now, who may yet be back, each with what will say they have gone.
    leaving: Map<string, ReturnType<typeof setTimeout>> = new Map(),
    // When each has lately said it is here.
    arrivals: Map<string, number[]> = new Map(),
    stay = (id: string): void => {
      clearTimeout(leaving.get(id));
      leaving.delete(id);
    },
    // Said to have gone only if they stay away: a page loaded again, or a connection that blinked, is back within
    //  moments, and its turn is still its own. Counted from when their page was last here, whatever has connected
    //  for them since without saying so.
    leave = (id: string): void => {
      if (!seated.has(id) || present(id) || leaving.has(id)) {
        return;
      }

      leaving.set(
        id,
        setTimeout((): void => {
          leaving.delete(id);

          if (present(id)) {
            return;
          }

          seated.delete(id);
          arrivals.delete(id);
          names.delete(id);
          seats();
          named();
          transport.send('remote', { seat: id, gone: true });
          changed();
        }, grace)
      );
    },
    listeners: (() => void)[] = [],
    changed = (): void => listeners.forEach((listener) => listener()),
    seats = (): void =>
      transport.send('setOption', {
        name: REMOTE_SEATS,
        value: [...seated],
      }),
    // What each of them typed as their name, where their page gave one.
    names: Map<string, string> = new Map(),
    // And what everybody who has been here was called, for as long as the room is open: who comes back as who they were
    //  is never asked for another name, however long they were away and whoever has it since.
    known: Map<string, string> = new Map(),
    named = (): void =>
      transport.send('setOption', {
        name: PLAYER_NAMES,
        value: {
          // A name once given isn't taken back by clearing the box: a game started from the menu after that still has
          //  it for the host's seat.
          host: chosen(),
          guests: Object.fromEntries(
            [...seated].flatMap((id): [string, string][] => {
              const name = names.get(id);

              return name === undefined ? [] : [[id, name]];
            })
          ),
        },
      });

  // The host's own name.
  let own = '',
    // The last one that was a name, and not one part-way through being typed.
    given = '';

  // Whether somebody else who is here has `name`. Not somebody whose connection has just gone: a page closed and opened
  //  again may be a new player to this one, and would be told its own name is taken.
  const isTaken = (name: string, id?: string): boolean =>
    (id !== undefined && sameName(name, chosen())) ||
    [...names].some(
      ([other, theirs]) =>
        other !== id && present(other) && sameName(name, theirs)
    );

  // What the host's seat is called: what they type, but for a name a guest has, which is said beside it (`nameTaken`).
  //  With none that is theirs alone, it is called nothing, as where they gave none.
  const chosen = (): string =>
    [own, given].find((name) => name !== '' && !isTaken(name)) ?? '';

  // Something of the host page's own, to every page that is here.
  const say = (what: string): void =>
    pipes.forEach((pipe): void => {
      if (!greeted.has(pipe)) {
        return;
      }

      try {
        pipe.send({ host: what });
      } catch (error) {
        console.warn(error);
      }
    });

  let reachable = true;

  transport.receive('remote', ({ seat, message }): void => {
    const pipe = pipes.get(seat);

    if (pipe === undefined || !greeted.has(pipe)) {
      return;
    }

    // A page that has stopped taking what it is sent is not kept for, and neither is one sent more than the
    //  connection carries: either way it has gone, and can come back for the game as it stands.
    if (pipe.buffered() > MOST_WAITING) {
      pipe.close();

      return;
    }

    try {
      pipe.send(message);
    } catch (error) {
      console.warn(error);
      pipe.close();
    }
  });

  const room = await network.host({
    page,
    onReachable: (now): void => {
      reachable = now;
      changed();
    },
    onGuest: (pipe): void => {
      const { id } = pipe;

      // How many messages it has sent in the stretch of time being counted.
      let sent = 0,
        since = Date.now();

      // In place of any connection the same page had before.
      pipes.set(id, pipe);
      states.set(id, 'connected');

      // Whether they have been asked for another name.
      let asked = false;

      // A page that connects and never says it is here is no player's.
      let silent = setTimeout((): void => {
        if (!greeted.has(pipe)) {
          pipe.close();
        }
      }, helloWithin);

      pipe.onMessage((message): void => {
        // Every message counts, whatever it is: more than anybody playing sends, and whatever it is doing isn't done
        //  at this page's cost or the worker's.
        if (Date.now() - since > COUNTED_FOR) {
          sent = 0;
          since = Date.now();
        }

        if (++sent > MOST_SENT) {
          pipe.close();

          return;
        }

        if (pipes.get(id) !== pipe) {
          return;
        }

        // The guest's page saying it is here, which is the host page's to answer and not the seat's. Heeded once
        //  for a connection, and only so often for a player: the worker answers with the whole game.
        if ((message as { hello?: unknown } | null)?.hello === true) {
          if (greeted.has(pipe)) {
            return;
          }

          const name = cleanPlayerName((message as { name?: unknown }).name);

          // Asked for another. Never somebody who is back as who they were, whose game it is already.
          if (
            isTaken(name, id) &&
            !hasSeat(id) &&
            !sameName(name, known.get(id) ?? '')
          ) {
            // From the first time they are asked, however many taken names they give.
            if (!asked) {
              asked = true;
              clearTimeout(silent);
              silent = setTimeout((): void => {
                if (!greeted.has(pipe)) {
                  pipe.close();
                }
              }, renameWithin);
            }

            pipe.send({ host: 'taken' });

            return;
          }

          const now = Date.now(),
            recent = (arrivals.get(id) ?? []).filter(
              (at) => now - at < ARRIVALS_COUNTED_FOR
            );

          if (recent.length >= MOST_ARRIVALS) {
            pipe.close();

            return;
          }

          arrivals.set(id, [...recent, now]);
          greeted.add(pipe);
          stay(id);
          seated.add(id);

          // Read from the one hello that is heeded, and kept from before where this one gives none.
          if (name !== '') {
            names.set(id, name);
            known.delete(id);
            known.set(id, name);

            if (known.size > MOST_KNOWN) {
              known.delete(known.keys().next().value!);
            }
          }

          seats();
          named();
          // What it says it holds of the game (#2128), which the worker reads as no more than whether to send the
          //  game whole.
          const copy = claimedFingerprint((message as { copy?: unknown }).copy);

          transport.send('remote', {
            seat: id,
            here: true,
            ...(copy === undefined ? {} : { copy }),
          });
          changed();

          return;
        }

        if (greeted.has(pipe)) {
          transport.send('remote', { seat: id, message });
        }
      });

      pipe.onState((state): void => {
        if (pipes.get(id) === pipe) {
          states.set(id, state);
          changed();
        }
      });

      pipe.onClose((): void => {
        greeted.delete(pipe);

        if (pipes.get(id) === pipe) {
          pipes.delete(id);
          states.delete(id);
          changed();
        }

        leave(id);
      });
    },
  });

  // For the page's menus, which load a save with whoever is here in it (#2128).
  if (connecting === null) {
    setHosting({
      guests: () => [...seated],
      name: (guest) => names.get(guest) ?? '',
      settingUp: () => say('setup'),
      waiting: () => say('waiting'),
    });
  }

  return {
    link: room.link,
    guests: () =>
      [...seated].map((id) => ({
        id,
        state: present(id) ? states.get(id) ?? 'connected' : 'unsteady',
        name: names.get(id) ?? '',
      })),
    name: () => own,
    setName: (name, typing = false) => {
      const cleaned = cleanPlayerName(name),
        before = chosen();

      own = cleaned;

      if (!typing && own !== '' && !isTaken(own)) {
        given = own;
      }

      if (chosen() !== before) {
        named();
      }
    },
    nameTaken: () => isTaken(own),
    onChange: (listener) => {
      listeners.push(listener);

      return (): void => {
        const index = listeners.indexOf(listener);

        if (index !== -1) {
          listeners.splice(index, 1);
        }
      };
    },
    reachable: () => reachable,
    settingUp: () => say('setup'),
    waiting: () => say('waiting'),
    close: () => {
      // Nothing more is said of anybody: the room has gone, not they.
      leaving.forEach((timer) => clearTimeout(timer));
      leaving.clear();
      seated.clear();
      names.clear();

      if (connecting === null) {
        setHosting(null);
      }

      room.close();
    },
  };
};

export default hostGames;
