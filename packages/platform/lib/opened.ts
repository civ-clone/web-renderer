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

/** Something more to do from what's been opened, shown with it: a button, say. */
export interface OpenedAction {
  label: string;
  /** Does it, given what it was chosen from, to close first. */
  action: (opened: Pick<Opened, 'close'>) => void;
}

/** The actions, by name. */
export type OpenedActions = { [name: string]: OpenedAction };
