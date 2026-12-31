import ActionWindow, {
  ActionWindowActions,
} from '@civ-clone/ui-component-window/ActionWindow';
import ConfirmationWindow from '@civ-clone/ui-component-window/ConfirmationWindow';
import { Messages, Notice } from '@civ-clone/ui-client/lib/messages';
import {
  dressStory,
  storyPanel,
} from '@civ-clone/ui-component-story/storyPanel';
import { storyPicture, storyStyle } from '@civ-clone/ui-client/lib/stories';
import NotificationWindow from '@civ-clone/ui-component-window/NotificationWindow';
import TextQuestionWindow from './TextQuestionWindow';
import { drawPicture } from '@civ-clone/ui-city/components/lib/drawnLines';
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

// A story (#2475), with the picture and the seal its topic has. What kind it is is the window's title, so isn't said
//  again over its heading.
const storyOf = (
  { title, text }: Notice,
  {
    topic,
    heading,
    checks = [],
    facts = [],
    choices = [],
  }: NonNullable<Notice['story']>,
  // Closes the window it's told in, before what is chosen is done.
  close: () => void
): HTMLElement => {
  const picture = storyPicture(topic),
    seal = storyStyle(topic)?.seal;

  return storyPanel({
    heading: heading ?? title,
    text: [text].flat(),
    ...(picture === null ? {} : { picture }),
    ...(seal === undefined ? {} : { seal }),
    checks,
    facts: facts.map(({ label, value, picture: icon }) => ({
      label,
      value,
      ...(icon === undefined ? {} : { icon: drawPicture(icon) }),
    })),
    choices: choices.map(({ label, detail, state, does }) => ({
      label,
      ...(detail === undefined ? {} : { detail }),
      state,
      choose: (): void => {
        close();
        does();
      },
    })),
  });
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
    const {
        title,
        text,
        answers = [],
        mustAnswer,
        modal,
        name,
        tip,
        story,
      } = notice,
      // A story has its own heading, so its window is called by what kind it is.
      heading = story?.kicker ?? title,
      colours =
        story === undefined ? undefined : storyStyle(story.topic)?.colours,
      // In its style's colours before it's seen.
      dressed = <Shown extends NotificationWindow>(window: Shown): Shown => {
        if (colours !== undefined) {
          dressStory(window.element(), colours);
        }

        return window;
      };

    if (tip !== undefined) {
      return tipWindow(notice, tip);
    }

    // The window it's told in: made once its body is, and there before anything in it can be chosen.
    let shown: NotificationWindow | null = null;

    const body =
        story === undefined
          ? bodyOf(text)
          : storyOf(notice, story, () => shown?.close()),
      named = [
        ...(name === undefined ? [] : [name]),
        ...(story === undefined ? [] : ['story-window']),
      ],
      options = {
        canClose: mustAnswer !== true,
        ...(modal === undefined ? {} : { modal }),
      };

    if (answers.length === 0) {
      return (shown = dressed(
        new NotificationWindow(escape(heading), body, {
          ...options,
          classes: ['notificationWindow', 'prose-window', ...named],
        })
      ));
    }

    return (shown = dressed(
      new ActionWindow(escape(heading), body, {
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
      })
    ));
  },
};

export default messageWindows;
