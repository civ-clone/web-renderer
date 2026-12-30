import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import button from '@civ-clone/ui-component-button/button';
import { t } from 'i18next';
import { readGameLink } from '../lib/gameLink';

/**
 * Asks for the link to somebody's game (#162), for a player who has it to paste rather than to open: `join` is given it
 * once what is in the box is one.
 */
export class JoinLinkWindow extends NotificationWindow {
  #join: () => void;

  constructor(join: (link: string) => void) {
    const body = document.createElement('div'),
      about = document.createElement('p'),
      row = document.createElement('p'),
      label = document.createElement('label'),
      link = document.createElement('input'),
      wrong = document.createElement('p'),
      actions = document.createElement('p'),
      open = button(t('Network.Link.join'), {
        variant: 'primary',
        hotkey: 'Enter',
      }),
      submit = (): void => {
        const read = readGameLink(link.value);

        if (read === null) {
          wrong.textContent = t('Network.Link.wrong');
          link.setAttribute('aria-invalid', 'true');
          link.focus();

          return;
        }

        this.close();
        join(read);
      };

    body.className = 'network-link';
    about.textContent = t('Network.Link.about');
    about.id = 'network-link-about';
    wrong.id = 'network-link-wrong';
    wrong.setAttribute('role', 'alert');
    label.textContent = `${t('Network.Link.link')} `;
    link.type = 'text';
    link.size = 60;
    link.setAttribute('autocomplete', 'off');
    link.setAttribute('spellcheck', 'false');
    link.setAttribute('aria-describedby', `${about.id} ${wrong.id}`);
    label.append(link);
    row.append(label);
    actions.append(open);
    body.append(about, row, wrong, actions);

    // What was wrong is no longer said of what is being typed.
    link.addEventListener('input', (): void => {
      wrong.textContent = '';
      link.removeAttribute('aria-invalid');
    });
    open.addEventListener('click', submit);

    super(t('Network.Link.title'), body, { classes: 'networkLinkWindow' });

    this.#join = submit;

    link.focus();
  }

  // Enter joins, as the button says; Escape closes.
  override bindClose(): void {
    this.on('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();

        this.close();

        return;
      }

      if (event.key === 'Enter') {
        // A button is pressed by it as any is, and a held key joins nothing twice.
        if (
          event.repeat ||
          event.isComposing ||
          (event.target as HTMLElement | null)?.closest?.('button') != null
        ) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();

        this.#join();
      }
    });
  }
}

export default JoinLinkWindow;
