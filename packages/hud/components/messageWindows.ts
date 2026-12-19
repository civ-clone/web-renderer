import ActionWindow, {
  ActionWindowActions,
} from '@civ-clone/ui-component-window/ActionWindow';
import ConfirmationWindow from '@civ-clone/ui-component-window/ConfirmationWindow';
import { Messages } from '@civ-clone/ui-client/lib/messages';
import NotificationWindow from '@civ-clone/ui-component-window/NotificationWindow';
import { escape } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

// A paragraph as it is, for the window to set as it does any other; more than one, each in its own.
const bodyOf = (text: string | string[]): string | Node => {
  if (typeof text === 'string') {
    return escape(text);
  }

  return s('<div></div>', ...text.map((line) => s(`<p>${escape(line)}</p>`)));
};

/** The game's questions and notices (`client/lib/messages`), a window each, in the interface's own frame. */
export const messageWindows: Messages = {
  ask: ({ title, text, yes, no, onYes }) => {
    const asked: ConfirmationWindow = new ConfirmationWindow(
      escape(title),
      escape(text),
      () => {
        asked.close();

        onYes();
      },
      {
        okText: escape(yes ?? t('Generic.ok')),
        cancelText: escape(no ?? t('Generic.cancel')),
      }
    );

    return asked;
  },
  tell: ({ title, text, answers = [], mustAnswer, modal, name }) => {
    const body = bodyOf(text),
      named = name === undefined ? [] : [name],
      options = {
        canClose: mustAnswer !== true,
        ...(modal === undefined ? {} : { modal }),
      };

    if (answers.length === 0) {
      return new NotificationWindow(escape(title), body, {
        ...options,
        classes: ['notificationWindow', ...named],
      });
    }

    return new ActionWindow(escape(title), body, {
      ...options,
      classes: ['actionWindow', ...named],
      actions: Object.fromEntries(
        answers.map(({ label, does, cancel }, index) => [
          index === 0 ? 'primary' : `answer-${index}`,
          {
            label: escape(label),
            cancel,
            action: (window) => {
              window.close();

              does?.();
            },
          },
        ])
      ) as ActionWindowActions,
    });
  },
};

export default messageWindows;
