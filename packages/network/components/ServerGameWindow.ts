import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import button from '@civ-clone/ui-component-button/button';
import { t } from 'i18next';

/** The link to a game that was made on a server (#165), to send and to `join` with. */
export class ServerGameWindow extends NotificationWindow {
  constructor(address: string, join: (link: string) => void) {
    const body = document.createElement('div'),
      about = document.createElement('p'),
      row = document.createElement('p'),
      link = document.createElement('input'),
      copy = button(t('Network.Host.copy')),
      keep = document.createElement('p'),
      actions = document.createElement('p'),
      go = button(t('Network.Make.made.join'), { variant: 'primary' });

    body.className = 'network-server-game';
    about.textContent = t('Network.Make.made.about');
    keep.textContent = t('Network.Make.made.keep');
    link.type = 'text';
    link.readOnly = true;
    link.size = 60;
    link.value = address;
    link.setAttribute('aria-label', t('Network.Host.link'));

    copy.addEventListener('click', (): void => {
      link.select();
      void navigator.clipboard?.writeText(link.value);
    });

    row.append(link, ' ', copy);
    actions.append(go);
    body.append(about, row, keep, actions);

    super(t('Network.Make.made.title'), body, {
      classes: 'networkServerGameWindow',
      modal: true,
    });

    go.addEventListener('click', (): void => {
      this.close();
      join(address);
    });
    copy.focus();
  }

  // Enter presses the button it is on and nothing else: the link is shown nowhere again, so only Escape or Close closes.
  override bindClose(): void {
    this.on('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();

        this.close();
      }
    });
  }
}

export default ServerGameWindow;
