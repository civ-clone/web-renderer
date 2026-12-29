import {
  GameCopy,
  copyOf,
  fileOf,
  withChanges,
} from '@civ-clone/ui-protocol/lib/gameCopy';
import { unpack } from '@civ-clone/ui-protocol/lib/packed';

/**
 * The copy of the whole game that a player whose game is in somebody else's page keeps (#2128), from what the host
 * sends: the game whole, and then what changed each round. It is theirs to save whenever they like, as a file that
 * opens as their own player, so the game doesn't depend on the host's page.
 *
 * What is sent is checked against the copy held. Changes that aren't for it, or that leave it other than they say,
 * are not made: the copy is then asked for whole.
 */
export class GuestCopy {
  #copy: GameCopy | null = null;
  #game: string | null = null;
  #opensAs: string | null = null;
  #turn: number | null = null;

  /** The fingerprint of the copy held, for the host to be told, or nothing where none is. */
  get fingerprint(): string | undefined {
    return this.#copy?.fingerprint;
  }

  /** Which game the copy is of, and the turn it is at. */
  get game(): string | null {
    return this.#game;
  }

  get turn(): number | null {
    return this.#turn;
  }

  /**
   * Takes what the host sent. Whether the copy is now as the host says: where it isn't, the whole game is to be
   * asked for.
   */
  async take(sent: unknown): Promise<boolean> {
    const { game, turn, opensAs, whole, fingerprint, changes, held } = (sent ??
      {}) as { [key: string]: unknown };

    if (
      typeof game !== 'string' ||
      typeof opensAs !== 'string' ||
      typeof turn !== 'number'
    ) {
      return false;
    }

    // Only which copy this should be: it is, or it isn't.
    if (typeof held === 'string') {
      return (
        this.#copy !== null &&
        this.#game === game &&
        this.#turn === turn &&
        this.#copy.fingerprint === held
      );
    }

    try {
      if (typeof whole === 'string') {
        const copy = copyOf(JSON.parse(await unpack(whole)));

        // Not what it was said to be: kept all the same, as it is a game, and asked for again.
        this.#keep(copy, game, opensAs, turn);

        return copy.fingerprint === fingerprint;
      }

      if (
        typeof changes !== 'string' ||
        this.#copy === null ||
        this.#game !== game
      ) {
        return false;
      }

      const copy = withChanges(this.#copy, JSON.parse(await unpack(changes)));

      if (copy === null) {
        return false;
      }

      this.#keep(copy, game, opensAs, turn);

      return true;
    } catch {
      // Not packed text, or not a game: nothing is kept of it.
      return false;
    }
  }

  #keep(copy: GameCopy, game: string, opensAs: string, turn: number): void {
    this.#copy = copy;
    this.#game = game;
    this.#opensAs = opensAs;
    this.#turn = turn;
  }

  /**
   * The game as a save's file, which opens as this player, called `name` as a save of the host's own is called what
   * it was saved as. Nothing, where no copy is held.
   */
  file(name?: string): string | null {
    const copy = this.#copy;

    if (copy === null) {
      return null;
    }

    if (name === undefined) {
      return fileOf(copy, this.#opensAs);
    }

    let meta: unknown;

    try {
      meta = JSON.parse(copy.fields.get('meta') ?? 'null');
    } catch {
      meta = null;
    }

    return fileOf(
      {
        ...copy,
        fields: new Map(copy.fields).set(
          'meta',
          JSON.stringify({
            ...(typeof meta === 'object' && meta !== null ? meta : {}),
            name,
          })
        ),
      },
      this.#opensAs
    );
  }
}

export default GuestCopy;
