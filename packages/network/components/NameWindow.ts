import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import button from '@civ-clone/ui-component-button/button';
import {
  NAME_LENGTH,
  cleanPlayerName,
} from '@civ-clone/ui-protocol/lib/playerName';
import {
  givePlayerNameHere,
  playerNameGivenHere,
  rememberPlayerName,
  rememberedPlayerName,
} from '@civ-clone/ui-client/lib/playerName';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

/**
 * Asks whoever is joining somebody's game what they are called (#162), which everybody in such a game says: the host
 * sees it beside their seat. The name given the last time in this browser is offered first, and what is given is kept
 * for the next. There is no joining without one, so the window only closes with a name.
 *
 * Asked once for a tab: a page loaded again in the middle of a game goes straight back to it as who it was, since the
 * host waits only moments for a page that has gone before the computer plays its turn.
 */
export class NameWindow extends NotificationWindow {
  /** Resolves with the name given. */
  static ask(): Promise<string> {
    const given = playerNameGivenHere();

    return given !== ''
      ? Promise.resolve(given)
      : new Promise((resolve) => new NameWindow(resolve));
  }

  /**
   * Asks for another name, where somebody in the game has `taken` already. Kept for this tab, and not for the next time
   * in this browser: it is only for this game that theirs wouldn't do.
   */
  static askAnother(taken: string): Promise<string> {
    return new Promise((resolve) => new NameWindow(resolve, taken));
  }

  #join: () => void;

  constructor(done: (name: string) => void, taken: string | null = null) {
    const body = document.createElement('div'),
      about = document.createElement('p'),
      row = document.createElement('p'),
      label = document.createElement('label'),
      name = document.createElement('input'),
      actions = document.createElement('p'),
      join = button(t('Network.Join.join'), {
        variant: 'primary',
        hotkey: 'Enter',
      }),
      given = (): void => {
        join.disabled = cleanPlayerName(name.value) === '';
      },
      submit = (): void => {
        const cleaned = cleanPlayerName(name.value);

        if (cleaned === '') {
          name.focus();

          return;
        }

        if (taken === null) {
          rememberPlayerName(cleaned);
        }

        givePlayerNameHere(cleaned);
        this.close();
        done(cleaned);
      };

    body.className = 'network-name';
    // As text, as a name is only ever that.
    about.textContent =
      taken === null
        ? t('Network.Join.about')
        : plainText('Network.Join.taken', { name: taken });
    about.id = 'network-name-about';
    name.setAttribute('aria-describedby', about.id);
    label.textContent = `${t('Network.Join.name')} `;
    name.type = 'text';
    name.maxLength = NAME_LENGTH;
    name.setAttribute('autocomplete', 'nickname');
    name.value = taken ?? rememberedPlayerName();
    label.append(name);
    row.append(label);
    actions.append(join);
    body.append(about, row, actions);

    name.addEventListener('input', given);
    join.addEventListener('click', submit);

    super(t('Network.Join.title'), body, {
      classes: 'networkNameWindow',
      canClose: false,
    });

    this.#join = submit;

    given();
    name.focus();
    name.select();
  }

  // Enter joins, as the button says, and only with a name. Escape does nothing: there is nothing to go back to.
  override bindClose(): void {
    this.on('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();

        return;
      }

      if (event.key === 'Enter') {
        // The button is pressed by it as any button is, and a held key joins nothing twice.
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

export default NameWindow;
