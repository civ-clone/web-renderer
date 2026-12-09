import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import button from '@civ-clone/ui-component-button/button';
import { t } from 'i18next';
import { HostedGuests } from '../hostGames';
import {
  canOpenNewGame,
  onNewGameWay,
  openNewGame,
} from '@civ-clone/ui-client/lib/mainMenu';

/**
 * What the host of a game for players somewhere else sees before starting it (#162): the link to send them, and who
 * has joined. Whoever has joined when a game starts plays in a computer player's place.
 */
export class HostWindow extends NotificationWindow {
  // The one open, if any: the menu's item and the page opening both ask for it.
  static #open: HostWindow | null = null;

  /** Shows the window for `hosted`, or the one already showing. */
  static show(hosted: HostedGuests): void {
    HostWindow.#open ??= new HostWindow(hosted);
  }

  #start: () => void;
  #stops: (() => void)[] = [];

  constructor(hosted: HostedGuests) {
    const body = document.createElement('div'),
      about = document.createElement('p'),
      row = document.createElement('p'),
      link = document.createElement('input'),
      copy = button(t('Network.Host.copy')),
      joined = document.createElement('p'),
      limits = document.createElement('p'),
      actions = document.createElement('p'),
      start = button(t('Network.Host.start'), {
        variant: 'primary',
        hotkey: 'Enter',
      }),
      show = (): void => {
        const guests = hosted.guests(),
          unsteady = guests.filter(({ state }) => state === 'unsteady').length;

        joined.textContent = [
          t('Network.Host.joined', { count: guests.length }),
          unsteady > 0 ? t('Network.Host.unsteady', { count: unsteady }) : '',
          hosted.reachable() ? '' : t('Network.Host.unreachable'),
        ]
          .filter(Boolean)
          .join(' ');
      },
      // Tells whoever has joined, and asks which game as the menu's New game does. Where there is no menu to ask
      //  (a game is on already), the window only closes.
      begin = (): void => {
        if (!canOpenNewGame()) {
          return;
        }

        this.close();

        if (openNewGame()) {
          hosted.settingUp();
        }
      };

    body.className = 'network-host';
    about.textContent = t('Network.Host.about');
    limits.textContent = t('Network.Host.limits');

    link.type = 'text';
    link.readOnly = true;
    // Wide enough to see that it is a link: it is copied, not read.
    link.size = 60;
    link.value = hosted.link;
    link.setAttribute('aria-label', t('Network.Host.link'));

    copy.addEventListener('click', (): void => {
      link.select();
      void navigator.clipboard?.writeText(link.value);
    });

    start.addEventListener('click', begin);

    joined.setAttribute('aria-live', 'polite');

    row.append(link, ' ', copy);
    actions.append(start);
    body.append(about, row, joined, limits, actions);

    super(t('Network.Host.title'), body, { classes: 'networkHostWindow' });

    this.#start = begin;

    // Start is there while a menu can be asked for a new game. Once that menu has gone, a game is on its way, and
    //  this is no longer the place to start one.
    let offered = canOpenNewGame();

    start.hidden = !offered;

    this.#stops.push(
      hosted.onChange(show),
      onNewGameWay((): void => {
        const was = offered;

        offered = canOpenNewGame();
        start.hidden = !offered;

        if (was && !offered) {
          this.close();
        }
      })
    );
    show();
  }

  // Enter starts, as the button says; Escape closes, and the menu has the way back.
  override bindClose(): void {
    this.on('keydown', (event) => {
      if (event.key === 'Enter') {
        // Copy and the close button are pressed by it as any button is, and a held key starts nothing twice.
        if (
          event.repeat ||
          (event.target as HTMLElement | null)?.closest?.('button') != null
        ) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();

        this.#start();

        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();

        this.close();
      }
    });
  }

  override close(): void {
    if (HostWindow.#open === this) {
      HostWindow.#open = null;
    }

    this.#stops.splice(0).forEach((stop) => stop());

    super.close();
  }
}

export default HostWindow;
