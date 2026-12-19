/**
 * Something an interface has opened, a window say, to whoever asked for it (#2184): it can be closed, and says when it
 *  has been, once, and only after it's been given back: whoever asked can't have listened before then. What it's made of
 *  is the interface's own.
 */
export interface Opened {
  close(): void;
  on(event: 'close', listener: () => void): unknown;
}

/** Whether `value` can be closed and listened to: a plugin may give back anything. */
export const isOpened = (value: unknown): value is Opened => {
  const opened = value as Partial<Opened> | null | undefined;

  return typeof opened?.close === 'function' && typeof opened.on === 'function';
};

/** What's still open of what one thing opened, to close with it. */
export class OpenedWith {
  // The last opened last.
  readonly #open = new Set<Opened>();
  #ended = false;

  /** Keeps what's been opened, until it's closed. After `end`, it's closed at once. */
  keep<Open extends Opened & { autoChosen?(): boolean }>(opened: Open): Open {
    // Nothing, say, or a promise of it, which the types don't allow but a plugin might give: for whoever asked to deal with.
    if (!isOpened(opened)) {
      throw new TypeError('What was opened can’t be closed or listened to.');
    }

    // A list of one, which answers itself and is never shown; or a window that's used again, kept already.
    if (opened.autoChosen?.() || this.#open.has(opened)) {
      return opened;
    }

    if (this.#ended) {
      opened.close();

      return opened;
    }

    this.#open.add(opened);
    opened.on('close', () => this.#open.delete(opened));

    return opened;
  }

  /** Closes all that's still open, the last opened first. */
  close(): void {
    [...this.#open].reverse().forEach((opened) => {
      this.#open.delete(opened);

      // One that fails mustn't leave the rest open.
      try {
        opened.close();
      } catch (error) {
        console.error(error);
      }
    });
  }

  /** Closes all that's still open, and anything kept from now on: what these were opened from has gone for good. */
  end(): void {
    this.#ended = true;
    this.close();
  }
}

const withGame = new OpenedWith();

/** Keeps what's been opened, to be closed as the game is left if it's still open then (`closeOpened`). */
export const closesWithGame = <
  Open extends Opened & { autoChosen?(): boolean }
>(
  opened: Open
): Open => withGame.keep(opened);

/** Closes all that's still open, whatever an interface makes it of: the game is being left. */
export const closeOpened = (): void => withGame.close();

/** Something more to do from what's been opened, shown with it: a button, say. */
export interface OpenedAction {
  label: string;
  /** Does it, given what it was chosen from, to close first. */
  action: (opened: Pick<Opened, 'close'>) => void;
}

/** The actions, by name. */
export type OpenedActions = { [name: string]: OpenedAction };
