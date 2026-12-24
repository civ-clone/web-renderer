import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import { TextQuestion } from '@civ-clone/ui-client/lib/messages';
import { button } from '@civ-clone/ui-component-button/button';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

// Enter or Space on a button presses it, once: a key held from the button that opened the box, which the browser
//  repeats, does nothing (#2149). The window's own Enter would only close it, as `ConfirmationWindow`'s buttons say too.
const pressed =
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

/** Asks for some words in a box, filled with what it starts with (#676): Enter in the box, or OK, gives them. */
export class TextQuestionWindow extends NotificationWindow {
  constructor({ title, label, value, maxLength, onGiven, name }: TextQuestion) {
    const input = s<HTMLInputElement>(
        `<input type="text" name="name" maxlength="${maxLength}" size="${Math.max(
          20,
          maxLength
        )}" value="${escape(value)}" aria-label="${escape(label)}">`
      ),
      ok = () => {
        const given = input.value;

        this.close();

        onGiven(given);
      };

    super(
      escape(title),
      s(
        `<div class="content"></div>`,
        s(`<label><p>${escape(label)}</p></label>`, input),
        s(
          '<footer></footer>',
          h(button(t('Generic.ok'), { variant: 'primary' }), {
            click: ok,
            keydown: pressed(ok),
          }),
          h(
            button(t('Generic.cancel'), { variant: 'quiet', hotkey: 'Escape' }),
            {
              click: () => this.close(),
              keydown: pressed(() => this.close()),
            }
          )
        )
      ),
      {
        classes: [
          'confirmationWindow',
          ...(name === undefined ? [] : [`${name}-window`]),
        ],
      }
    );

    // Enter in the field is OK, not the window's own Enter, which only closes it. Not a repeat of the Enter that opened
    //  the box (a city's Rename button, held), which would give the words unchanged at once (#2149).
    h(input, {
      keydown: (event: KeyboardEvent) => {
        if (event.key !== 'Enter') {
          return;
        }

        event.preventDefault();
        event.stopPropagation();

        if (!event.repeat) {
          ok();
        }
      },
    });

    input.focus();
    input.select();
  }
}

export default TextQuestionWindow;
