import {
  SetUpGame,
  mainMenuExtras,
  provideNewGame,
} from '@civ-clone/ui-client/lib/mainMenu';
import { BrowserSave, listSaves } from '@civ-clone/ui-client/lib/browserSaves';
import { hasEnded } from '@civ-clone/ui-client/lib/endedGames';
import { Element, s } from '@dom111/element';
import ReleaseWindow, {
  fetchReleases,
} from '@civ-clone/ui-menus/components/ReleaseWindow';
import { askEarth, askNewGame } from '@civ-clone/ui-menus/components/newGame';
import AboutWindow from '@civ-clone/ui-menus/components/AboutWindow';
import GameOptions from '@civ-clone/ui-menus/components/GameOptions';
import HowToPlay from '@civ-clone/ui-menus/components/HowToPlay';
import howToPlayPrompt from '@civ-clone/ui-menus/components/howToPlayPrompt';
import sharedPersonalityPrompt from '@civ-clone/ui-menus/components/sharedPersonalityPrompt';
import GameSetupForm from './GameSetupForm';
import HallOfFameWindow from '@civ-clone/ui-reports/components/HallOfFameWindow';
import yearLabel from '@civ-clone/ui-client/lib/yearLabel';
import ResumeGameWindow from '@civ-clone/ui-menus/components/ResumeGameWindow';
import Transport from '@civ-clone/ui-client/Transport';
import { canLoad, cantPlayReason } from '@civ-clone/ui-menus/lib/playable';
import { chooseSave } from '@civ-clone/ui-menus/components/LoadGameWindow';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { loadSaveFromFile } from '@civ-clone/ui-menus/lib/savedGame';
import askToRepair from '@civ-clone/ui-menus/components/repairSave';
import { mappedKeyFromEvent } from '@civ-clone/ui-platform/lib/mappedKey';
import oneWindowAtATime from '@civ-clone/ui-menus/lib/oneWindowAtATime';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import build from '@civ-clone/ui-client/lib/build';
import { t } from 'i18next';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';

// The main menu under the new interface (#749, #735): a list down the left in the display face, against an accent
//  rule, each item with its key after it. Continue leads when the browser holds a save; Options, whose Art and
//  sound tab holds the library, is always there. `MainMenu` is the classic one.

export interface TitleMenuItem {
  // Which item it is, as `data-item`: `continue`, `new-game` and the rest.
  name: string;
  label: string;
  // A muted line under the label: when Continue's save was kept.
  detail?: string | null;
  // The key that does the same, by `KeyboardEvent.key`, as one letter.
  hotkey: string;
  action: () => void;
}

// Continue's label: the civilization and year of a save made since #749 says them, or else its name.
export const continueLabel = (save: BrowserSave): string =>
  save.details === undefined
    ? t('TitleMenu.continue-named', { name: save.name })
    : t('TitleMenu.continue-game', {
        civilization: t('Generic.civilization-name.plural', {
          civilization: save.details.civilization,
          player: { civilization: { _: save.details.civilization } },
        }),
        year: yearLabel(save.details.year, save.details.yearsPerTurn ?? null),
      });

// Continue's second line: what kept the save, and how long ago.
export const continueDetail = (save: BrowserSave): string =>
  t(`TitleMenu.kept.${save.kind}`, {
    when: localeProvider.timeSince(new Date(save.savedAt)),
  });

/**
 * The newest save the browser holds, the autosave or the player's own, or `null` with none: not one of a game that
 *  has ended (#1180), whoever kept it, which Load game still lists.
 */
export const newestSave = (
  saves: BrowserSave[],
  ended: (game: string | undefined) => boolean = hasEnded
): BrowserSave | null =>
  saves.reduce<BrowserSave | null>(
    (newest, save) =>
      !ended(save.details?.game) &&
      (newest === null || save.savedAt > newest.savedAt)
        ? save
        : newest,
    null
  );

export class TitleMenu extends Element {
  #keydown = (event: KeyboardEvent): void => this.#onKeydown(event);
  #items: TitleMenuItem[] = [];
  // Continue's save being read, so a second press doesn't open its seats twice.
  #continuing = false;
  // Gone, maybe before `build` has read the saves: a save loading as the page opens removes the menu at once.
  #removed = false;
  #transport: Transport;
  // Takes back this menu's way to a new game (`provideNewGame`).
  #withdrawNewGame: () => void = (): void => {};
  // Each item's action, one window at a time (#1050), by a click or its key.
  #once = oneWindowAtATime();

  constructor(element: HTMLElement, transport: Transport) {
    super(element);

    this.#transport = transport;

    this.addClass('ui-title-menu');

    void this.build();

    this.addClass('active');
  }

  async build(): Promise<void> {
    // A game is offered whenever there's art to draw it with (#1063): civ.one's own, or the player's import. Without
    //  any, on a first visit offline with nothing imported, the menu says why in place of the game's items. A save
    //  loads wherever its art is there, on a grid new games don't offer yet too (`canLoad`).
    const reason = cantPlayReason(),
      playable = reason === null,
      loadable = canLoad(),
      saves = await listSaves().catch((): BrowserSave[] => []),
      save = loadable ? newestSave(saves) : null,
      finished = (): void => this.remove(),
      // For what else the menu offers that starts from the setup.
      setUp: SetUpGame = (preset) =>
        void GameSetupForm.ask(this.#transport, finished, preset).catch(
          unlessRequestFailed
        );

    // Nothing to build, and above all no keys to listen for, in the game that's loading.
    if (this.#removed) {
      return;
    }

    this.#items = [
      ...(save === null
        ? []
        : [
            {
              name: 'continue',
              label: continueLabel(save),
              detail: continueDetail(save),
              hotkey: t('TitleMenu.key.continue'),
              // As Load game would load it: its seats first, to reassign (#608). The player has been told by the time
              //  this rejects.
              action: (): void => {
                if (this.#continuing) {
                  return;
                }

                this.#continuing = true;

                // The saves as they are now: Load game may have deleted this one, or kept a newer. Then the menu says
                //  so, rather than loading what it showed.
                void listSaves()
                  .catch((): BrowserSave[] => [])
                  .then(async (saves): Promise<void> => {
                    if (newestSave(saves)?.savedAt !== save.savedAt) {
                      await this.build();

                      return;
                    }

                    await loadSaveFromFile(
                      save.data,
                      (save) => ResumeGameWindow.ask(this.#transport, save),
                      {
                        askRepair: () => askToRepair(),
                        name: save.name,
                        ...(save.details === undefined
                          ? {}
                          : { details: save.details }),
                      }
                    );
                  })
                  .catch((): void => {})
                  .finally((): void => {
                    this.#continuing = false;
                  });
              },
            },
          ]),
      ...(playable
        ? [
            {
              name: 'new-game',
              label: t('TitleMenu.new-game'),
              hotkey: t('TitleMenu.key.new-game'),
              // Each game, or Customise… for the game setup (#605, #1247), whose Advanced section has the rest.
              action: (): void =>
                askNewGame(this.#transport, finished, () =>
                  GameSetupForm.ask(this.#transport, finished).catch(
                    unlessRequestFailed
                  )
                ),
            },
            {
              name: 'earth',
              label: t('TitleMenu.earth'),
              hotkey: t('TitleMenu.key.earth'),
              action: (): void => askEarth(this.#transport, finished),
            },
            // What something else has the menu offer beside a new game (`addMainMenuExtra`).
            ...mainMenuExtras().map(
              ({ name, label, hotkey, action }): TitleMenuItem => ({
                name,
                label: label(),
                hotkey: hotkey(),
                action: (): void => action(finished, setUp),
              })
            ),
          ]
        : []),
      ...(loadable
        ? [
            {
              name: 'load-game',
              label: t('TitleMenu.load-game'),
              hotkey: t('TitleMenu.key.load-game'),
              action: (): void => void chooseSave(this.#transport),
            },
          ]
        : []),
      {
        name: 'hall-of-fame',
        label: t('TitleMenu.hall-of-fame'),
        hotkey: t('TitleMenu.key.hall-of-fame'),
        action: (): void => void new HallOfFameWindow(),
      },
      // How to play (#1270), for a new player as much as for the keys.
      {
        name: 'how-to-play',
        label: t('HowToPlay.title'),
        hotkey: t('TitleMenu.key.how-to-play'),
        action: (): void => void HowToPlay.open(),
      },
      {
        name: 'options',
        label: t('TitleMenu.options'),
        hotkey: t('TitleMenu.key.options'),
        // No game yet: the map's options are kept for the next (#749). Its Assets row opens Art and sound, the
        //  library where each set is imported and the art for each grid chosen (#1063).
        action: (): void => void new GameOptions(null),
      },
    ];

    // For whatever starts a new game from somewhere other than this menu's own item (`openNewGame`).
    // Straight over the last build's, with no moment between them when there is none.
    this.#withdrawNewGame = provideNewGame(
      this.#items.find(({ name }) => name === 'new-game')?.action ?? null,
      setUp,
      finished
    );

    // Built again when Continue finds the saves changed.
    this.element().querySelector('.ui-title-menu-panel')?.remove();

    this.append(
      s(
        '<div class="ui-title-menu-panel"></div>',
        ...(reason === null ? [] : [this.#noArt(reason)]),
        // Offered to a newcomer until answered (#1270), and a personality somebody shared (#2361).
        ...[howToPlayPrompt(), sharedPersonalityPrompt()].filter(
          (prompt): prompt is HTMLElement => prompt !== null
        ),
        s(
          `<ul class="ui-title-menu-items" aria-label="${t(
            'TitleMenu.label'
          )}"></ul>`,
          ...this.#items.map((item) => s('<li></li>', this.#button(item)))
        ),
        s(
          '<p class="ui-title-menu-footer"></p>',
          s(
            `<span>${t('TitleMenu.version', { version: build.version })}</span>`
          ),
          h(
            s(
              `<button type="button" class="btn-bare ui-title-menu-link">${t(
                'TitleMenu.release-notes'
              )}</button>`
            ),
            {
              click: this.#once(
                () => new ReleaseWindow(() => fetchReleases(build.version))
              ),
            }
          ),
          // What the project is, what it's for and how it got here.
          h(
            s(
              `<button type="button" class="btn-bare ui-title-menu-link">${t(
                'About.open'
              )}</button>`
            ),
            {
              click: this.#once(() => AboutWindow.open()),
            }
          )
        )
      )
    );

    document.addEventListener('keydown', this.#keydown);

    this.#buttons()[0]?.focus();
  }

  // Why no game is offered (#1063), as text: there's no art to draw one with.
  #noArt(reason: string): HTMLParagraphElement {
    const element = s<HTMLParagraphElement>(
      '<p class="ui-title-menu-no-art" role="alert"></p>'
    );

    element.textContent = reason;

    return element;
  }

  #button({ name, label, detail = null, hotkey, action }: TitleMenuItem) {
    const element = s<HTMLButtonElement>(
      `<button type="button" class="btn-bare ui-title-menu-item" data-item="${name}"></button>`,
      s('<span class="label"></span>'),
      ...(detail === null ? [] : [s('<span class="detail"></span>')]),
      s('<span class="key" aria-hidden="true"></span>')
    );

    // As text: a save's name is the player's.
    element.querySelector('.label')!.textContent = label;
    element.querySelector('.key')!.textContent = hotkey;

    if (detail !== null) {
      element.querySelector('.detail')!.textContent = detail;
    }

    element.setAttribute('aria-keyshortcuts', hotkey);

    return h(element, {
      // One window at a time (#1050): a double-click opened two.
      click: this.#once(action),
    });
  }

  #buttons(): HTMLButtonElement[] {
    return Array.from(
      this.element().querySelectorAll<HTMLButtonElement>(
        'button.ui-title-menu-item:not([disabled])'
      )
    );
  }

  // An item's key, and the arrow keys between the items. Not while a window is open over the menu, or a field has the
  //  key, nor with a modifier, which is the browser's.
  #onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;

    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      document.querySelector('dialog[open]') !== null ||
      target?.closest('input, select, textarea, [contenteditable]')
    ) {
      return;
    }

    const buttons = this.#buttons(),
      index = buttons.indexOf(document.activeElement as HTMLButtonElement),
      // The numpad's 8 and 2 too, as the classic menu takes them.
      arrow = mappedKeyFromEvent(event),
      step = arrow === 'ArrowDown' ? 1 : arrow === 'ArrowUp' ? -1 : 0;

    if (step !== 0) {
      buttons[index === -1 ? 0 : index + step]?.focus();
      event.preventDefault();

      return;
    }

    const item = this.#items.find(
      ({ hotkey }) => hotkey.toLowerCase() === event.key.toLowerCase()
    );

    if (item === undefined || buttons.length === 0) {
      return;
    }

    event.preventDefault();
    this.#once(item.action)();
  }

  override remove(): void {
    this.#removed = true;

    this.#withdrawNewGame();

    document.removeEventListener('keydown', this.#keydown);

    this.queryAll('button').forEach((button) =>
      button.setAttribute('disabled', '')
    );

    this.removeClass('active');

    setTimeout((): void => super.remove(), 2000);
  }
}

export default TitleMenu;
