import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import button from '@civ-clone/ui-component-button/button';

export type Asking = {
  /** What the window's parts are named for in the page: `network-link`, say. */
  name: string;
  title: string;
  about: string;
  /** What the box is for, and what it starts with. */
  label: string;
  value?: string;
  /** Not shown as it is typed. */
  secret?: boolean;
  /** What the button says. */
  answer: string;
  /** Given what was typed: what is wrong with it, to be said, or null once it is right, which closes the window. */
  check: (typed: string) => string | null | Promise<string | null>;
  /** Called once it was right and the window has gone. */
  done: () => void;
};

/** Asks for one thing that is typed or pasted (#162, #165), and says what is wrong with it until it is right. */
export class AskWindow extends NotificationWindow {
  #closed: boolean = false;
  #submit: () => void;

  constructor({
    name,
    title,
    about: aboutText,
    label: labelText,
    value = '',
    secret = false,
    answer,
    check,
    done,
  }: Asking) {
    const body = document.createElement('div'),
      about = document.createElement('p'),
      row = document.createElement('p'),
      label = document.createElement('label'),
      box = document.createElement('input'),
      wrong = document.createElement('p'),
      actions = document.createElement('p'),
      open = button(answer, { variant: 'primary', hotkey: 'Enter' });

    let checking = false;

    const submit = async (): Promise<void> => {
      if (checking) {
        return;
      }

      checking = true;
      // Not disabled, which would take the keyboard out of the window.
      open.setAttribute('aria-disabled', 'true');

      const said = await check(box.value);

      checking = false;
      open.removeAttribute('aria-disabled');

      // Closed meanwhile: it is no longer wanted.
      if (this.#closed) {
        return;
      }

      if (said !== null) {
        wrong.textContent = said;
        box.setAttribute('aria-invalid', 'true');
        box.focus();

        return;
      }

      this.close();
      done();
    };

    body.className = name;
    about.textContent = aboutText;
    about.id = `${name}-about`;
    wrong.id = `${name}-wrong`;
    wrong.setAttribute('role', 'alert');
    label.textContent = `${labelText} `;
    box.type = secret ? 'password' : 'text';
    box.size = 60;
    box.value = value;
    box.setAttribute('autocomplete', 'off');
    box.setAttribute('spellcheck', 'false');
    box.setAttribute('aria-describedby', `${about.id} ${wrong.id}`);
    label.append(box);
    row.append(label);
    actions.append(open);
    body.append(about, row, wrong, actions);

    // What was wrong is no longer said of what is being typed.
    box.addEventListener('input', (): void => {
      wrong.textContent = '';
      box.removeAttribute('aria-invalid');
    });
    open.addEventListener('click', () => void submit());

    // Modal, as it may be over a setup that is: anything else would be behind it, out of reach.
    super(title, body, { classes: 'networkAskWindow', modal: true });

    this.#submit = () => void submit();

    box.focus();
    box.select?.();
  }

  // Enter answers, as the button says; Escape closes.
  override bindClose(): void {
    this.on('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();

        this.close();

        return;
      }

      if (event.key === 'Enter') {
        // A button is pressed by it as any is, and a held key answers nothing twice.
        if (
          event.repeat ||
          event.isComposing ||
          (event.target as HTMLElement | null)?.closest?.('button') != null
        ) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();

        this.#submit();
      }
    });
  }

  override close(): void {
    this.#closed = true;

    super.close();
  }
}

export default AskWindow;
