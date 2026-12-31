// The notifications the client sends the player (#449), moved out of `DataTransferClient`: each serialised as it is
//  given, and sent at once or held until the turn is handed over (#130).

import Notification from '@civ-clone/ui-protocol/Notification';
import Transport from '@civ-clone/core-data-client/Transport';
import { DataFilter } from './visibilityFilter';
import { isUntold } from '../contributions';
import { standalone } from './refs';

/** The most kept for a player who isn't there, in memory and in a save: the latest of them. */
export const MOST_KEPT = 500;

export class Notifier {
  #dataFilter: DataFilter;
  #held: Notification[] = [];
  #kept: boolean = false;
  // Whether what was kept still waits to be sent, their page being back (`resume`).
  #late: boolean = false;
  #holds: () => boolean = () => false;
  #noticesOnly: boolean;
  #transport: Transport<TransportDataMap>;

  constructor(
    transport: Transport<TransportDataMap>,
    dataFilter: DataFilter,
    {
      // Every notification goes as a `bubble`, a notice beside the actions rather than a window to close: for a
      //  watcher (#607, #613), whose game plays on without them and who would otherwise close a window per event.
      noticesOnly = false,
    }: { noticesOnly?: boolean } = {}
  ) {
    this.#transport = transport;
    this.#dataFilter = dataFilter;
    this.#noticesOnly = noticesOnly;
  }

  // Notifications given while `predicate` is true are held until `release`.
  holdWhile(predicate: () => boolean): void {
    this.#holds = predicate;
  }

  notify(given: Notification): void {
    if (isUntold(given.key())) {
      return;
    }

    const notification =
      this.#noticesOnly && !given.bubble()
        ? new Notification(given.key(), given.data(), true)
        : given;

    // Serialize with the visibility filter so notification data referencing
    // other players/cities/units is bounded to their Unknown* wrappers rather
    // than dragging (and leaking) their full object graphs over the transport.
    //
    // A notification is reconstituted on its own, not merged into the game
    // data, so it cannot carry refs. It only needs to say who and where: the
    // text reads names and civilizations, and a notice finds its city by id.
    // In full, our own `Player` brought every city, unit and known tile with
    // it: 2 MB and 400 ms per notification in a large game (#130).
    const payload = notification.toPlainObject(
      this.#dataFilter(standalone)
    ) as unknown as Notification;

    // The TurnStart rules, which say what happened in our cities, run before `takeTurn`, and so before the patch with
    //  the new turn in it. Sent straight away, they arrived under the previous turn and year (#130), so they wait for
    //  the handover. Serialised now all the same: they describe the game as it was when they happened.
    if (this.#kept || this.#holds()) {
      this.#held.push(payload);

      // However long they are away, only the latest are theirs to read.
      if (this.#kept && this.#held.length > MOST_KEPT) {
        this.#held.splice(0, this.#held.length - MOST_KEPT);
      }

      return;
    }

    // What was kept for somebody who came back while a turn of theirs was being played out for them goes first: no
    //  hand-over followed to send it.
    if (this.#late) {
      this.release();
    }

    this.#transport.send('gameNotification', payload);
  }

  /** What is held, as it would be sent: for a save to keep for a player who is away (#2128). */
  held(): Notification[] {
    return [...this.#held];
  }

  /** Holds `notifications`, as they were sent or would have been, ahead of any given from now on. */
  hold(notifications: Notification[]): void {
    this.#held.unshift(...notifications);
  }

  /**
   * Everything is held from here on, and nothing sent: for a player who is away (#2128), whose page is somewhere
   * else, even while the computer plays their turns for them. And for one whose page has gone, until it is back
   * (`resume`).
   */
  keep(): void {
    this.#kept = true;
  }

  /** Their page is back: what was kept for them is sent, now or when the turn is handed over, and nothing more kept. */
  resume(): void {
    if (!this.#kept) {
      return;
    }

    this.#kept = false;

    if (!this.#holds()) {
      this.release();

      return;
    }

    // With the next hand-over, or ahead of whatever is next sent straight away.
    this.#late = true;
  }

  // Sends what was held, in the order it was given.
  release(): void {
    if (this.#kept) {
      return;
    }

    this.#late = false;
    this.#held
      .splice(0)
      .forEach((notification) =>
        this.#transport.send('gameNotification', notification)
      );
  }
}

export default Notifier;
