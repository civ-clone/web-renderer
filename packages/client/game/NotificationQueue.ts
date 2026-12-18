// The game's notifications that are shown one at a time, in the order they came (#2179). It draws nothing: the UI says
//  when there's no room for the next, as while the last is open, and shows it.

// TODO: add in key specifically
export interface Notification {
  // One for `Notices`, where it waits to be opened, rather than for here.
  bubble?: boolean;
  data: any;
  key: string;
}

/** What a UI does with the notifications as their turn comes. */
export type NotificationQueueView<T extends Notification> = {
  /**
   * Whether something on screen is to be dealt with before `next` is shown, the last one shown included: the queue
   *  doesn't keep count of what's open. Asked again every so often until it isn't so.
   */
  busy(next: T): boolean;
  /**
   * Shows `notification`, and calls `closed` once it has gone, so that the next is asked about at once rather than at
   *  the next time of asking: by then `busy` no longer counts it.
   */
  show(notification: T, closed: () => void): void;
};

// How often to ask whether there's room yet: what's in the way needn't say when it goes.
const askEvery = 500;

export class NotificationQueue<T extends Notification = Notification> {
  #interval: ReturnType<typeof setInterval> | null = null;
  #notifications: T[] = [];
  #shown: ((notification: T) => void) | null = null;
  #view: NotificationQueueView<T>;

  constructor(view: NotificationQueueView<T>) {
    this.#view = view;
  }

  /** Told of each notification as it's shown, rather than as it's queued: the game's music (#126). */
  onShown(listener: ((notification: T) => void) | null): void {
    this.#shown = listener;
  }

  /** Shows `notification` now, if nothing is in its way, or in its turn. */
  receive(notification: T): void {
    this.#notifications.push(notification);

    if (this.#interval === null) {
      this.#interval = setInterval(() => this.#check(), askEvery);

      this.#check();
    }
  }

  /** Drops those waiting that `predicate` matches: the help, turned off with some of it still to come. */
  discard(predicate: (notification: T) => boolean): void {
    this.#notifications = this.#notifications.filter(
      (notification) => !predicate(notification)
    );
  }

  /** Drops everything waiting and stops looking for room to show it: the game has gone (#673). */
  dispose(): void {
    this.#notifications = [];
    this.#shown = null;

    this.#stop();
  }

  #check(): void {
    const [next] = this.#notifications;

    // Nothing left to ask about.
    if (next === undefined) {
      this.#stop();

      return;
    }

    if (this.#view.busy(next)) {
      return;
    }

    this.#notifications.shift();
    this.#view.show(next, () => this.#check());
    this.#shown?.(next);
  }

  #stop(): void {
    if (this.#interval !== null) {
      clearInterval(this.#interval);

      this.#interval = null;
    }
  }
}

export default NotificationQueue;
