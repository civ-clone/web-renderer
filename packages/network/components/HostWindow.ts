import { NotificationWindow } from '@civ-clone/ui-component-window/NotificationWindow';
import button from '@civ-clone/ui-component-button/button';
import { t } from 'i18next';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { HostedGuests } from '../hostGames';
import { NAME_LENGTH } from '@civ-clone/ui-protocol/lib/playerName';
import {
  rememberPlayerName,
  rememberedPlayerName,
} from '@civ-clone/ui-client/lib/playerName';
import {
  canOpenNewGame,
  isNewGameStarting,
  onNewGameWay,
  openNewGame,
} from '@civ-clone/ui-client/lib/mainMenu';

// The one watch there is for the host backing out, stopped before another begins.
let stopWatching: (() => void) | null = null;

// How long after a window that asked has closed with none open before the host is taken to have backed out: the next
//  question may wait on the engine before it opens.
const BACKED_OUT_AFTER = 1500;

// Once the host has been asked which game, tells `hosted` if it backs out of choosing one: the windows that ask have
//  all closed, no game chosen is being started, and the menu is still there to be asked again. Nothing is said after
//  that: a question that slow to open leaves them told the host is waiting until the game itself arrives.
const backedOut = (hosted: HostedGuests): void => {
  let checking: ReturnType<typeof setTimeout> | null = null;

  const later = (): void => {
      if (checking !== null) {
        clearTimeout(checking);
      }

      checking = setTimeout(check, BACKED_OUT_AFTER);
    },
    stop = (): void => {
      watching.disconnect();
      stopWay();

      if (checking !== null) {
        clearTimeout(checking);
      }

      if (stopWatching === stop) {
        stopWatching = null;
      }
    },
    check = (): void => {
      checking = null;

      // Being started: looked at again in a while, as nothing closes when that ends.
      if (isNewGameStarting()) {
        later();

        return;
      }

      // Still being asked: looked at again when that window closes. The bar that says what is waited for is no
      //  question, and stays on the page when it is hidden.
      if (document.querySelector('dialog[open]:not(.loading)') !== null) {
        return;
      }

      stop();
      hosted.waiting();
    },
    // A window that closes is taken off the page there and then, so nothing on the page hears it close: what leaves
    //  the page is watched for.
    watching = new MutationObserver((records): void => {
      if (
        records.some(({ removedNodes }) =>
          [...removedNodes].some((node) => node.nodeName === 'DIALOG')
        )
      ) {
        later();
      }
    }),
    // A game chosen: the menu that was asked has gone.
    stopWay = onNewGameWay((): void => {
      if (!canOpenNewGame()) {
        stop();
      }
    });

  stopWatching?.();
  stopWatching = stop;

  watching.observe(document.body, { childList: true, subtree: true });
};

/**
 * What the host of a game for players somewhere else sees before starting it (#162): their own name to give, which
 * everybody in such a game has, then the link to send them, and who has joined. Whoever has joined when a game starts
 * plays in a computer player's place.
 */
export class HostWindow extends NotificationWindow {
  // The one open, if any: the menu's item can be chosen again while it shows.
  static #open: HostWindow | null = null;

  /** Shows the window for `hosted`, or the one already showing. */
  static show(hosted: HostedGuests): void {
    if (HostWindow.#open !== null) {
      return;
    }

    HostWindow.#open = new HostWindow(hosted);

    // Back at the link with no game started: whoever was told a game was being set up is told it isn't, as when the
    //  host backed out of choosing one.
    if (canOpenNewGame()) {
      hosted.waiting();
    }
  }

  #start: () => void;
  #stops: (() => void)[] = [];

  constructor(hosted: HostedGuests) {
    const body = document.createElement('div'),
      about = document.createElement('p'),
      nameRow = document.createElement('p'),
      nameLabel = document.createElement('label'),
      name = document.createElement('input'),
      needed = document.createElement('p'),
      who = document.createElement('ul'),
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

        // Each by the name they typed, which is theirs to choose and so only ever text here.
        who.hidden = guests.length === 0;
        who.replaceChildren(
          ...guests.map(({ name }, index) => {
            const item = document.createElement('li');

            // Plain, as it is set as text and not markup, and always with the number they came in, which is this
            //  page's to say: a name alone could be another's.
            item.textContent =
              name === ''
                ? plainText('Network.Host.unnamed', { number: index + 1 })
                : plainText('Network.Host.named', { name, number: index + 1 });

            return item;
          })
        );
      },
      // Nobody is sent the link, and no game is started, by a host with no name; nor started by one whose name
      //  somebody who has joined has.
      given = (): void => {
        const named = hosted.name() !== '',
          taken = hosted.nameTaken();

        row.hidden = !named;
        needed.hidden = named && !taken;
        needed.textContent = t(
          taken ? 'Network.Host.name-taken' : 'Network.Host.name-needed'
        );
        start.disabled = !named || taken;
      },
      // Tells whoever has joined, and asks which game as the menu's New game does. Where there is no menu to ask
      //  (a game is on already), the window only closes.
      begin = (): void => {
        if (!canOpenNewGame()) {
          return;
        }

        // As it stands, typed out: Enter doesn't leave the box.
        hosted.setName(name.value);

        if (hosted.name() === '' || hosted.nameTaken()) {
          given();
          name.focus();

          return;
        }

        rememberPlayerName(hosted.name());
        this.close();

        if (openNewGame()) {
          hosted.settingUp();
          backedOut(hosted);
        }
      };

    body.className = 'network-host';
    about.textContent = t('Network.Host.about');
    limits.textContent = t('Network.Host.limits');

    needed.id = 'network-host-name-needed';
    name.setAttribute('aria-describedby', needed.id);
    who.setAttribute('aria-label', t('Network.Host.who'));
    nameLabel.textContent = `${t('Network.Host.name')} `;
    name.type = 'text';
    name.maxLength = NAME_LENGTH;
    name.setAttribute('autocomplete', 'nickname');
    // As given before in this visit, or the last time in this browser.
    name.value = hosted.name() || rememberedPlayerName();
    hosted.setName(name.value);
    nameLabel.append(name);
    nameRow.append(nameLabel);

    name.addEventListener('input', (): void => {
      hosted.setName(name.value, true);
      given();
    });
    // Kept for next time once it is typed, and not letter by letter: a name being cleared isn't one.
    name.addEventListener('change', (): void => {
      hosted.setName(name.value);
      rememberPlayerName(name.value);
    });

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
    body.append(about, nameRow, needed, row, joined, who, limits, actions);

    super(t('Network.Host.title'), body, { classes: 'networkHostWindow' });

    this.#start = begin;

    // Start is there while a menu can be asked for a new game. Once that menu has gone, a game is on its way, and
    //  this is no longer the place to start one.
    let offered = canOpenNewGame();

    start.hidden = !offered;

    this.#stops.push(
      hosted.onChange((): void => {
        show();
        given();
      }),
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
    given();

    if (hosted.name() === '') {
      name.focus();
    }
  }

  // Enter starts, as the button says; Escape closes, and the menu has the way back.
  override bindClose(): void {
    this.on('keydown', (event) => {
      if (event.key === 'Enter') {
        // Copy and the close button are pressed by it as any button is, and a held key starts nothing twice.
        if (
          event.repeat ||
          event.isComposing ||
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
