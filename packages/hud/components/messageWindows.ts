import ActionWindow, {
  ActionWindowActions,
} from '@civ-clone/ui-component-window/ActionWindow';
import ConfirmationWindow from '@civ-clone/ui-component-window/ConfirmationWindow';
import { Messages, Notice } from '@civ-clone/ui-client/lib/messages';
import NotificationWindow from '@civ-clone/ui-component-window/NotificationWindow';
import TextQuestionWindow from './TextQuestionWindow';
import { escape } from '@civ-clone/ui-widgets/lib/html';
import { keyCapNodes } from '@civ-clone/ui-widgets/lib/keyCaps';
import { s } from '@dom111/element';
import { t } from 'i18next';

// A paragraph as it is, for the window to set as it does any other; more than one, each in its own.
const bodyOf = (text: string | string[]): string | Node => {
  if (typeof text === 'string') {
    return escape(text);
  }

  return s('<div></div>', ...text.map((line) => s(`<p>${escape(line)}</p>`)));
};

// A tip, with a box to tick for no more of them.
const tipWindow = (
  { title, text, modal }: Notice,
  { name, stopLabel, stop }: NonNullable<Notice['tip']>
): NotificationWindow => {
  const box = s<HTMLInputElement>('<input type="checkbox">'),
    label = s('<label class="game-tip-stop"></label>', box);

  label.append(` ${stopLabel}`);

  // Its keys drawn as caps (#2325).
  const paragraphs = [text].flat().map((line) => {
    const paragraph = document.createElement('p');

    paragraph.append(...keyCapNodes(line));

    return paragraph;
  });

  const window = new NotificationWindow(
    escape(title),
    s(
      `<div class="game-tip" data-tip="${escape(name)}"></div>`,
      ...paragraphs,
      label
    ),
    { modal: modal === true, classes: ['notificationWindow', 'prose-window'] }
  );

  window.on('close', () => {
    if (box.checked) {
      stop();
    }
  });

  return window;
};

/** The game's questions and notices (`client/lib/messages`), a window each, in the interface's own frame. */
export const messageWindows: Messages = {
  ask: ({ title, text, yes, no, modal, name, onYes }) => {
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
        ...(modal === undefined ? {} : { modal }),
        classes: [
          'confirmationWindow',
          'prose-window',
          ...(name === undefined ? [] : [`${name}-window`]),
        ],
      }
    );

    return asked;
  },
  askText: (question) => new TextQuestionWindow(question),
  tell: (notice) => {
    const { title, text, answers = [], mustAnswer, modal, name, tip } = notice;

    if (tip !== undefined) {
      return tipWindow(notice, tip);
    }

    const body = bodyOf(text),
      named = name === undefined ? [] : [name],
      options = {
        canClose: mustAnswer !== true,
        ...(modal === undefined ? {} : { modal }),
      };

    if (answers.length === 0) {
      return new NotificationWindow(escape(title), body, {
        ...options,
        classes: ['notificationWindow', 'prose-window', ...named],
      });
    }

    return new ActionWindow(escape(title), body, {
      ...options,
      classes: ['actionWindow', 'prose-window', ...named],
      actions: Object.fromEntries(
        answers.map(({ label, does, cancel, onlyChosen }, index) => [
          index === 0 ? 'primary' : `answer-${index}`,
          {
            label: escape(label),
            cancel,
            // Enter is the primary button's.
            ...(onlyChosen === true ? { variant: 'secondary' } : {}),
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
