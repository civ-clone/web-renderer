/**
 * Something an interface has opened, a window say, to whoever asked for it (#2184): it can be closed, and says when it
 *  has been. What it's made of is the interface's own.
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

// What's open now and goes with the game, the last opened last.
const open = new Set<Opened>();

/** Keeps what's been opened, to be closed as the game is left if it's still open then (`closeOpened`). */
export const closesWithGame = <Open extends Opened>(opened: Open): Open => {
  open.add(opened);
  opened.on('close', () => open.delete(opened));

  return opened;
};

/** Closes all that's still open, the last opened first, whatever an interface makes it of: the game is being left. */
export const closeOpened = (): void =>
  [...open].reverse().forEach((opened) => {
    open.delete(opened);

    // One that fails mustn't leave the rest over the menu.
    try {
      opened.close();
    } catch (error) {
      console.error(error);
    }
  });

/** Something more to do from what's been opened, shown with it: a button, say. */
export interface OpenedAction {
  label: string;
  /** Does it, given what it was chosen from, to close first. */
  action: (opened: Pick<Opened, 'close'>) => void;
}

/** The actions, by name. */
export type OpenedActions = { [name: string]: OpenedAction };
