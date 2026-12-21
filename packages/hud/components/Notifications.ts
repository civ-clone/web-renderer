import NotificationQueue, {
  Notification as GameNotification,
} from '@civ-clone/ui-client/game/NotificationQueue';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { noticeText } from '@civ-clone/ui-client/lib/noticeText';
import { noticePlace } from '@civ-clone/ui-client/lib/builtInActions/cityAnswers';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { tell } from '@civ-clone/ui-client/lib/messages';

export interface Notification extends GameNotification {
  // A window of its own rather than the key's title and body: the game's help (#1295), which waits its turn as the
  //  game's notices do. Not one of the game's notices, so not heard as one.
  open?: () => Opened;
}

// The windows the help waits behind, besides the notices: choices (classic's selections are action windows), questions,
//  and anything modal. Never the copy a closing one leaves to fade out.
const helpWaitsFor = [
  '.actionWindow',
  '.confirmationWindow',
  '.ui-choice-window',
  'dialog.window.modal[open]',
]
  .map((selector) => `${selector}:not(.ui-window-ghost)`)
  .join(', ');

// Any window of the kind (an action or a confirmation) holds the next notification, not only those opened here. Not the
//  copy a closing window leaves to fade out (`Window`, #738), which has its classes: taken for the window, it held every
//  notification after the first until the next one arrived.
//
// The help waits for any choice or question too (#1295): it's never the thing to answer first.
const busy = ({ open }: Notification): boolean =>
  document.querySelector('.notificationWindow:not(.ui-window-ghost)') !==
    null ||
  (open !== undefined && document.querySelector(helpWaitsFor) !== null);

/** Shows a place on the game's map: `GameMap`'s `setCenter`. */
export type ShowPlace = (x: number, y: number) => void;

// Where a notice happened (#2283), it can be found on the map, once there's a map to find it on.
const openWindow = (
  notification: Notification,
  showPlace: ShowPlace | null
): Opened => {
  if (notification.open) {
    return notification.open();
  }

  const place = showPlace === null ? null : noticePlace(notification.data);

  return tell({
    title: noticeText(notification, 'title', true),
    text: noticeText(notification, 'body', true),
    modal: true,
    ...(place === null
      ? {}
      : {
          answers: [
            { label: plainText('Generic.ok') },
            {
              label: plainText('Actions.ShowOnMap.label'),
              does: () => showPlace!(place.x, place.y),
            },
          ],
        }),
  });
};

/** The game's notifications, one at a time. */
export class Notifications extends NotificationQueue<Notification> {
  // Shared with the windows the queue opens, which are told of before `this` is.
  #places: { show: ShowPlace | null };

  constructor() {
    const places: { show: ShowPlace | null } = { show: null };

    // Whether the last one shown is still open, whatever the interface makes it of: it may be no window on the page.
    let open = false;

    super({
      busy: (next) => open || busy(next),
      show: (notification, closed): void => {
        open = true;

        try {
          let heard = false;

          openWindow(notification, places.show).on('close', () => {
            // Once, however often the interface says so: the next may be open by then.
            if (heard) {
              return;
            }

            heard = true;
            open = false;

            closed();
          });
        } catch (error) {
          // Nothing opened, so nothing to wait for.
          open = false;

          throw error;
        }
      },
    });

    this.#places = places;
  }

  /** How a notice's place is shown on the map (#2283), once the game has one: until then, a notice offers none. */
  showPlacesWith(showPlace: ShowPlace | null): void {
    this.#places.show = showPlace;
  }

  /** Gone with the game, and its map. */
  override dispose(): void {
    this.#places.show = null;

    super.dispose();
  }

  /** Told of each of the game's own as its window opens: not one with a window of its own (`open`). */
  override onShown(
    listener: ((notification: Notification) => void) | null
  ): void {
    super.onShown(
      listener &&
        ((notification): void => {
          if (notification.open === undefined) {
            listener(notification);
          }
        })
    );
  }
}

export default Notifications;
