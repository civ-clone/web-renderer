import {
  City,
  GameData,
  PlayerAction,
  Unit,
} from '@civ-clone/ui-protocol/types';
import { Notification } from './NotificationQueue';
import { onEndTurn } from '../lib/endTurn';
import { judgeHeldNotice } from '../components/lib/cityBuild';

export interface Notice {
  city: City | null;
  // Our civilization's colours, for a notice drawn as one of our cities (#420).
  colours: string[] | null;
  // Our civilization, for a tileset that draws each one's cities in its own style (Civ2's, #1053).
  civilization?: string;
  dismiss: () => void;
  notification: Notification;
  // The unit of ours the notice is about, as it is now, where it names one (its `unit`) that's still ours.
  unit: Unit | null;
  // Whether that unit can be given orders now: not while waiting for the turn (or watching), when the game takes none.
  ordersTaken?: boolean;
}

// The orders a notice may give: those the worker's own notices send, and no others, such as Disband (#2348). Play by file
//  (#2128) would keep notices in a save, which is anybody's to have written. A plugin whose notices give another order
//  has it added here.
const noticeOrders: ReadonlySet<unknown> = new Set(['PromoteUnit']);

/**
 * The order a notice gives its unit when it's opened, as the order's button would (a promotion to choose, say): its
 *  `order`, where it's one a notice may give (`noticeOrders`) and the notice names a unit of ours, while the game takes
 *  orders. Otherwise, `null`, and the notice opens as a window.
 */
export const noticeOrder = (notice: Notice): string | null => {
  const order = notice.notification.data?.order;

  return notice.unit !== null &&
    notice.ordersTaken !== false &&
    noticeOrders.has(order)
    ? (order as string)
    : null;
};

// `bubble` notifications, held until they are opened or the turn they were shown in ends. The primary actions are
//  rebuilt from the game data on every update, so these are added back each time rather than appended once.
export class Notices {
  #fromBeforeLastRoll = new Set<string>();
  #nextId = 0;
  #notices = new Map<string, Notification>();
  // The notices whose city has been among the view's own in the data (#970).
  #citySeen = new Set<string>();

  // Stops listening for the turn's end.
  #stopListening: () => void;

  constructor() {
    // A notice that arrives after the turn has ended (during another player's turn) is still there for the next one.
    this.#stopListening = onEndTurn(() => this.clear());
  }

  /** Stops listening for the turn's end: the game has gone (#673), and the next one has notices of its own. */
  dispose(): void {
    this.#stopListening();

    this.clear();
  }

  // A watcher's turns end without End Turn (#607): the session clears them when its view changes, and rolls them as
  //  the game's turn moves on.
  clear(): void {
    this.#notices.clear();
    this.#citySeen.clear();
  }

  // The watched turn's data comes after what the turn told of, so a turn's notices are kept until the turn after it has
  //  come, and the ones from before then go: paused between turns, the last turn's are there to read.
  rollTurn(): void {
    this.#fromBeforeLastRoll.forEach((id) => this.#notices.delete(id));
    this.#fromBeforeLastRoll = new Set(this.#notices.keys());
  }

  add(notification: Notification): void {
    this.#notices.set(`notice-${this.#nextId++}`, notification);
  }

  // `waiting` for the next turn (or watching), no notice gives its unit an order: the game takes none then.
  actions(data: GameData, waiting = false): PlayerAction<Notice>[] {
    // One that no longer holds, as a build no longer waiting (#970), is withdrawn: the data it is rebuilt from says so.
    //  Whether its city has been among ours is kept, so a city lost since withdraws it.
    this.#notices.forEach((notification, id) => {
      const { stands, citySeen } = judgeHeldNotice(
        notification,
        data.player.cities,
        data.turn?.value,
        this.#citySeen.has(id)
      );

      if (citySeen) {
        this.#citySeen.add(id);
      }

      if (!stands) {
        this.#notices.delete(id);
        this.#citySeen.delete(id);
      }
    });

    return Array.from(this.#notices, ([id, notification]) => ({
      _: 'Notice',
      __: ['Notice'],
      id,
      value: {
        // The city as it is now, not the snapshot the notification carried, so opening it shows current data.
        city:
          data.player.cities.find(
            (city) => city.id === notification.data?.city?.id
          ) ?? null,
        civilization: data.player.civilization?._,
        colours:
          data.player.civilization?.attributes?.find(
            (attribute) => attribute.name === 'colors'
          )?.value ?? null,
        dismiss: () => this.#notices.delete(id),
        notification,
        ordersTaken: !waiting,
        // Looked for only where the notice names one.
        unit:
          typeof notification.data?.unit?.id === 'string'
            ? data.player.units.find(
                (unit) => unit.id === notification.data.unit.id
              ) ?? null
            : null,
      },
    }));
  }
}

export default Notices;
