import NotificationQueue, {
  Notification as GameNotification,
} from '@civ-clone/ui-client/game/NotificationQueue';
import NotificationWindow from '@civ-clone/ui-component-window/NotificationWindow';
import type Window from '@civ-clone/ui-component-window/Window';
import { heldNoticeData } from '@civ-clone/ui-client/components/lib/cityBuild';
import { t } from 'i18next';

export interface Notification extends GameNotification {
  // A window of its own rather than the key's title and body: the game's help (#1295), which waits its turn as the
  //  game's notices do. Not one of the game's notices, so not heard as one.
  open?: (container: HTMLElement) => Window;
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

const openWindow = (
  notification: Notification,
  container: HTMLElement
): Window => {
  if (notification.open) {
    return notification.open(container);
  }

  const { data, key } = notification,
    options = {
      ...data,
      ...heldNoticeData(notification),
      ns: 'notification',
      skipOnVariables: false,
    },
    message = t(`${key}.body`, options) as unknown as string,
    title = t(`${key}.title`, {
      ...options,
      defaultValue: t('Notification.title'),
    }) as unknown as string;

  return new NotificationWindow(title, message, {
    modal: true,
    parent: container,
  });
};

/** The game's notifications, a window each, in `container`. */
export class Notifications extends NotificationQueue<Notification> {
  constructor(container: HTMLElement = document.body) {
    super({
      busy,
      show: (notification, closed): void => {
        openWindow(notification, container).on('close', closed);
      },
    });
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
