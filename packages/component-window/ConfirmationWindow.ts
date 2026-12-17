import {
  NotificationWindow,
  NotificationWindowOptions,
} from './NotificationWindow';
import { button } from '@civ-clone/ui-component-button/button';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

export interface ConfirmationWindowOptions extends NotificationWindowOptions {
  okLabel?: string;
  cancelLabel?: string;
}

// Enter or Space on one of its buttons presses it, once: a key held from the button that opened the window, which the
//  browser repeats, does nothing here, so a question isn't answered before it's been read. It's stopped either way, as
//  the browser would click the button, and the window would close.
const pressedBy =
  (press: () => void) =>
  (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (!event.repeat) {
      press();
    }
  };

export class ConfirmationWindow extends NotificationWindow {
  constructor(
    title: string,
    details: string,
    onOK: () => void,
    options: ConfirmationWindowOptions = {}
  ) {
    const confirm = (): void => {
        onOK();

        this.close();
      },
      cancel = (): void => this.close(),
      confirmationButton = h(
        button(t(options.okLabel ?? 'Generic.ok'), { variant: 'primary' }),
        {
          click: confirm,
          keydown: pressedBy(confirm),
        }
      );

    super(
      title,
      s(
        `<div class="content"><p>${details}</p></div>`,
        s(
          '<footer></footer>',
          confirmationButton,
          h(
            button(t(options.cancelLabel ?? 'Generic.cancel'), {
              variant: 'quiet',
              hotkey: 'Escape',
            }),
            {
              click: cancel,
              keydown: pressedBy(cancel),
            }
          )
        )
      ),
      {
        classes: 'confirmationWindow',
        ...options,
      }
    );

    confirmationButton.focus();
  }
}

export default ConfirmationWindow;
