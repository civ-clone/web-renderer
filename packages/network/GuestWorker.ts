import { NetworkPipe } from './types';
import topologyOf from './lib/topologyOf';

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

  /** What the host's page says of its own: `setup` as the host starts setting a game up, `waiting` if it stops. */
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

    // Here, before anything else is said: the game as it stands, if there is one and this page has a seat in it.
    pipe.send(
      this.name === '' ? { hello: true } : { hello: true, name: this.name }
    );

    // Not the orders that waited: the host answers a page that is here with the game as it stands and whose turn it
    //  is, which is what the page then plays from. An order from before would be carried out on top of that: a turn
    //  ended twice, the second ending the next one unplayed, or a unit moved after its move had been taken back.
    this.#waiting
      .splice(0)
      .filter((message) => !isOrder(message))
      .forEach((message) => pipe.send(message));
  }

  /** Whether the game's map couldn't be readied here, and the connection was let go for it. */
  get failed(): boolean {
    return this.#failed;
  }

  postMessage(message: unknown): void {
    if (this.#failed) {
      return;
    }

    if (this.#pipe === null) {
      this.#waiting.push(message);

      return;
    }

    if (this.#behind && isOrder(message)) {
      return;
    }

    this.#pipe.send(message);
  }

  terminate(): void {
    this.#pipe?.close();
    this.#pipe = null;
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

        // The host's page saying something of its own, which is no message of the game's.
        if (channel === undefined && typeof host === 'string') {
          this.onHost(host);

          return;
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
