import { NetworkPipe } from './types';
import { t } from 'i18next';
import GuestCopy from './GuestCopy';
import topologyOf from './lib/topologyOf';

// A save's file as the browser keeps one: gzipped where it can be, and plain where it can't.
const packedBlob = (text: string): Promise<Blob> => {
  const Compression = (
    globalThis as {
      CompressionStream?: new (format: 'gzip') => TransformStream<
        Uint8Array,
        Uint8Array
      >;
    }
  ).CompressionStream;

  return Compression === undefined
    ? Promise.resolve(new Blob([text], { type: 'application/json' }))
    : new Response(
        new Blob([text]).stream().pipeThrough(new Compression('gzip'))
      ).blob();
};

const isOrder = (message: unknown): boolean =>
  (message as { channel?: unknown } | null)?.channel === 'action';

/**
 * What stands where the worker would for a player whose game is in somebody else's page (#162): the page's own
 * transport posts to it and listens to it as it would a `Worker`, and it passes each message along a connection to the
 * host's page, which has the worker.
 *
 * - What is posted while nothing is connected waits for a connection, and goes once the host's page has been told
 *   this one is here: until it has, the host's page heeds nothing else from it. Orders (`action`) don't wait: they
 *   are dropped, as the game the host then sends is what the page plays from, and so are any given between a new
 *   connection being made and that game arriving.
 * - The game as it arrives (`gameData`) is held until `prepare` has readied what its map is drawn with, and everything
 *   after it waits its turn behind it: only then does the page know which grid the game is on.
 * - The whole game, which the host sends for this player to keep a copy of (`copy`, #2128), is kept here and is nothing
 *   the page draws from. A save the page asks for (`save`) is that copy, written out as this player's own file, and
 *   isn't asked of the host: an autosave, or anything else a save can be, is the host's alone.
 * - A game whose map can't be readied is not handed on, and neither is anything after it: the connection is let go,
 *   so that nobody waits on a player who can't see the game (`onFailed`).
 */
export class GuestWorker extends EventTarget {
  #pipe: NetworkPipe | null = null;
  // The last connection attached, open or not: only what it says is the page's to hear.
  #latest: NetworkPipe | null = null;
  #waiting: unknown[] = [];
  #arrived: Promise<void> = Promise.resolve();
  #prepare: (topologyId: string) => Promise<unknown>;
  #failed: boolean = false;
  // Whether a game has arrived at all, and whether the one this connection sends is still on its way: the page then
  //  has a game that may be out of date, and an order from it is not passed on.
  #hadGame: boolean = false;
  #behind: boolean = false;

  /** What this page's player is called, which the host is told each time this page says it is here. */
  name: string = '';
  // Whether the host has asked for another name, and heeds nothing until it has one.
  #unnamed: boolean = false;
  // What this page last said its player is called.
  #said: string = '';
  // What has been sent since this page said it was here, until the host answers: heeded only if the name is.
  #unheard: unknown[] | null = null;

  /** The copy of the whole game this player keeps (#2128). */
  readonly copy: GuestCopy = new GuestCopy();
  // The turn of what last didn't fit the copy, for which the whole game was asked again: asked once for a round,
  //  whatever else comes meanwhile, as the host answers once for one.
  #copyAsked: number | null | undefined = undefined;
  /** The copy, where it is known to be of the game the page has: null where the page has been sent a game since. */
  get kept(): GuestCopy | null {
    return this.#stale ? null : this.copy;
  }

  // Whether the page has been sent a game since the copy was last known to be of it.
  #stale: boolean = false;
  // The autosave the page asked for that waits for the copy to be of its turn: the latest only.
  #autosave: {
    name: string;
    kind: 'start' | 'autosave';
    turn: number | null;
    // The game the copy was of when it was asked for, where it was known to be the page's: another game's copy is
    //  not what was asked for.
    game: string | null;
    details?: object;
  } | null = null;

  // Whether the game is on a server (#165), which keeps it, and sends nobody a copy to keep.
  #keptThere: boolean = false;

  /**
   * What the host's page says of its own: `setup` as the host starts setting a game up, `waiting` if it stops, and
   * `taken` where somebody there has this player's name already, which `rename` answers.
   */
  onHost: (said: string) => void = (): void => {};

  /** The game's map couldn't be readied here: nothing more is passed either way. */
  onFailed: () => void = (): void => {};

  constructor(prepare: (topologyId: string) => Promise<unknown>) {
    super();

    this.#prepare = prepare;
  }

  /** The connection to pass messages along, in place of any before it. */
  attach(pipe: NetworkPipe): void {
    if (this.#failed) {
      pipe.close();

      return;
    }

    this.#pipe = pipe;
    this.#latest = pipe;
    this.#behind = this.#hadGame;

    pipe.onMessage((message) => this.#receive(pipe, message));
    pipe.onClose(() => {
      if (this.#pipe === pipe) {
        this.#pipe = null;
      }
    });

    this.#hello(pipe);
  }

  /** Another name for this page's player: said at once where the host waits for it, or once connected again. */
  rename(name: string): void {
    this.name = name;

    if (this.#unnamed && this.#pipe !== null) {
      this.#hello(this.#pipe);
    }

    this.#unnamed = false;
  }

  #hello(pipe: NetworkPipe): void {
    this.#unnamed = false;
    this.#said = this.name;

    // Here, before anything else is said: the game as it stands, if there is one and this page has a seat in it.
    //  With what this player is called, and which copy of the game this page holds, if any.
    pipe.send({
      hello: true,
      ...(this.name === '' ? {} : { name: this.name }),
      ...(this.copy.fingerprint === undefined
        ? {}
        : { copy: this.copy.fingerprint }),
    });
    this.#copyAsked = undefined;

    // Not the orders that waited: the host answers a page that is here with the game as it stands and whose turn it
    //  is, which is what the page then plays from. An order from before would be carried out on top of that: a turn
    //  ended twice, the second ending the next one unplayed, or a unit moved after its move had been taken back.
    // After what the last connection went without answering, which may never have been heeded.
    this.#unheard = [
      ...(this.#unheard ?? []),
      ...this.#waiting.splice(0),
    ].filter((message) => !isOrder(message));
    this.#unheard.forEach((message) => pipe.send(message));
  }

  /** Whether the game's map couldn't be readied here, and the connection was let go for it. */
  get failed(): boolean {
    return this.#failed;
  }

  postMessage(message: unknown): void {
    if (this.#failed) {
      return;
    }

    // A save of the player's own: their copy of the game, as the worker would have answered. Without a copy there is
    //  nothing to save, and the host is asked nothing: a save there is the host's.
    if (this.#saved(message)) {
      return;
    }

    if (this.#pipe === null || this.#unnamed) {
      this.#waiting.push(message);

      return;
    }

    if (this.#behind && isOrder(message)) {
      return;
    }

    this.#unheard?.push(message);
    this.#pipe.send(message);
  }

  #saved(message: unknown): boolean {
    const { channel, data } = (message ?? {}) as {
      channel?: unknown;
      data?: {
        name?: unknown;
        autosave?: unknown;
        handOver?: unknown;
        passOn?: unknown;
        details?: object;
      } | null;
    };

    if (channel !== 'save') {
      return false;
    }

    const say = (channel: string, said: object): void =>
      void this.dispatchEvent(
        new MessageEvent('message', { data: { channel, data: said } })
      );

    // The game carried over to a new page isn't this page's to carry: said, as the page waits on an answer. Loaded
    //  again, the page joins the game as it is.
    if (data?.handOver === true) {
      // Not before this returns: a worker never answers while it is still being told.
      queueMicrotask((): void =>
        say('saveFailed', {
          message: t(
            this.#keptThere ? 'Network.Server.noCarry' : 'Network.noCarry'
          ),
          handOver: true,
          whole: true,
        })
      );

      return true;
    }

    // What passes the game on is the host's: nothing here answers it.
    if (typeof data?.name !== 'string' || data.passOn === true) {
      return true;
    }

    const { name, autosave } = data;

    // One taken as a turn started, for this browser to keep as it keeps its own games'. The page asks as its turn
    //  starts, which can be before the round's changes have come: it waits for a copy that is of that turn.
    if (autosave !== undefined) {
      if (autosave === 'start' || autosave === 'autosave') {
        const turn = (data.details as { turn?: unknown } | undefined)?.turn;

        this.#autosave = {
          name,
          kind: autosave,
          turn: typeof turn === 'number' ? turn : null,
          game: this.#stale ? null : this.copy.game,
          ...(data.details === undefined ? {} : { details: data.details }),
        };
        this.#autosaved();
      }

      return true;
    }

    // Asked for by the player: said, where the host hasn't sent the game to keep yet, or hasn't yet sent the one
    //  the page now has.
    const file = this.#stale ? null : this.copy.file(name);

    if (file === null) {
      say('saveFailed', {
        message: t(this.#keptThere ? 'Network.Server.kept' : 'Network.noCopy'),
        whole: true,
      });

      return true;
    }

    say('saveGame', {
      name,
      data: file,
      ...(data.details === undefined
        ? {}
        : { details: { ...data.details, game: this.copy.game } }),
    });

    return true;
  }

  // The autosave that waits, kept from the copy once the copy is of its turn: packed where it can be, as the worker
  //  packs one.
  #autosaved(): void {
    const waiting = this.#autosave,
      turn = this.copy.turn;

    if (
      waiting === null ||
      this.#stale ||
      turn === null ||
      (waiting.turn !== null && turn < waiting.turn)
    ) {
      return;
    }

    this.#autosave = null;

    // Of a later turn than was asked for, or of another game: what was asked for is not this, and is not kept.
    if (
      (waiting.turn !== null && turn > waiting.turn) ||
      (waiting.game !== null && waiting.game !== this.copy.game)
    ) {
      return;
    }

    const file = this.copy.file(waiting.name),
      game = this.copy.game;

    if (file === null) {
      return;
    }

    void packedBlob(file).then(
      (blob): void =>
        void this.dispatchEvent(
          new MessageEvent('message', {
            data: {
              channel: 'autosaveGame',
              data: {
                name: waiting.name,
                kind: waiting.kind,
                data: blob,
                ...(waiting.details === undefined
                  ? {}
                  : {
                      details: { ...waiting.details, game },
                    }),
              },
            },
          })
        ),
      (error: unknown): void => console.warn(error)
    );
  }

  terminate(): void {
    this.#pipe?.close();
    this.#pipe = null;
    this.#autosave = null;
  }

  // In the order they came, each once the one before it has been handed on.
  #receive(from: NetworkPipe, message: unknown): void {
    this.#arrived = this.#arrived
      .then(async (): Promise<void> => {
        // Nothing from a connection that another has taken the place of: the game as it stands comes down the new one.
        if (this.#failed || this.#latest !== from) {
          return;
        }

        const { channel, data, host } = (message ?? {}) as {
          channel?: unknown;
          data?: unknown;
          host?: unknown;
        };

        if (channel !== undefined) {
          this.#unheard = null;
        }

        // The whole game, or what changed in it, for the copy this player keeps: nothing of the page's. A copy that
        //  what came doesn't fit is asked for whole, once until it comes.
        if (channel === 'copy') {
          const fits = await this.copy.take(data);

          if (this.#latest !== from) {
            return;
          }

          const turn = (data as { turn?: unknown } | null)?.turn,
            round = typeof turn === 'number' ? turn : null;

          if (fits) {
            this.#stale = false;
            this.#copyAsked = undefined;
            this.#autosaved();
          } else if (
            this.#copyAsked === undefined ||
            (round !== null &&
              (this.#copyAsked === null || round > this.#copyAsked))
          ) {
            this.#copyAsked = round;
            this.#pipe?.send({ channel: 'copy', data: null });
          }

          return;
        }

        // The host's page saying something of its own, which is no message of the game's.
        if (channel === undefined && typeof host === 'string') {
          if (host === 'kept') {
            this.#keptThere = true;

            return;
          }

          // None of what followed the name was heeded, so it waits for the next one.
          if (host === 'taken') {
            this.#unnamed = true;
            this.#waiting.unshift(...(this.#unheard ?? []));
            this.#unheard = null;

            // They have given another since that one was said: it is that one's turn, with nothing to ask them.
            if (this.name !== this.#said && this.#pipe === from) {
              this.#hello(from);

              return;
            }
          }

          this.onHost(host);

          return;
        }

        // The game, sent whole to the page: a new one, a loaded one, or the same again. Whichever, the copy held isn't
        //  known to be of it until the host says so, with the copy or with which copy it should be.
        if (channel === 'gameData') {
          this.#stale = true;
        }

        const ready =
          channel !== 'gameData' ||
          (await this.#prepare(topologyOf(data)).then(
            (prepared) => prepared !== false,
            (error: unknown): boolean => {
              console.error(error);

              return false;
            }
          ));

        // Replaced while the map was being readied: as above, and no failure of this page's game.
        if (this.#latest !== from) {
          return;
        }

        if (!ready) {
          this.#failed = true;
          this.#waiting.splice(0);
          this.terminate();
          this.onFailed();

          return;
        }

        // The game as it stands is the page's from here: what it orders is ordered of that.
        if (channel === 'gameData') {
          this.#hadGame = true;
          this.#behind = false;
        }

        this.dispatchEvent(new MessageEvent('message', { data: message }));
      })
      .catch((error: unknown): void => console.error(error));
  }
}

export default GuestWorker;
