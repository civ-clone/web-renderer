import AboutWindow from '@civ-clone/ui-menus/components/AboutWindow';
import HowToPlay from '@civ-clone/ui-menus/components/HowToPlay';
import howToPlayPrompt from '@civ-clone/ui-menus/components/howToPlayPrompt';
import sharedPersonalityPrompt from '@civ-clone/ui-menus/components/sharedPersonalityPrompt';
import { Element, s } from '@dom111/element';
import GameSetupWindow from './GameSetupWindow';
import HallOfFameWindow from '@civ-clone/ui-reports/components/HallOfFameWindow';
import GameOptions from '@civ-clone/ui-menus/components/GameOptions';
import ReleaseWindow, {
  fetchReleases,
} from '@civ-clone/ui-menus/components/ReleaseWindow';
import Transport from '@civ-clone/ui-client/Transport';
import { chooseSave } from '@civ-clone/ui-menus/components/LoadGameWindow';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { mappedKeyFromEvent } from '@civ-clone/ui-platform/lib/mappedKey';
import build from '@civ-clone/ui-client/lib/build';
import { t } from 'i18next';
import {
  SetUpGame,
  mainMenuExtras,
  provideNewGame,
} from '@civ-clone/ui-client/lib/mainMenu';
import { unlessRequestFailed } from '@civ-clone/ui-client/lib/unlessRequestFailed';
import { askEarth, askNewGame } from '@civ-clone/ui-menus/components/newGame';
import { canLoad, cantPlayReason } from '@civ-clone/ui-menus/lib/playable';
import oneWindowAtATime from '@civ-clone/ui-menus/lib/oneWindowAtATime';

export class MainMenu extends Element {
  #transport: Transport;
  // Takes back this menu's way to a new game (`provideNewGame`).
  #withdrawNewGame: () => void = (): void => {};

  constructor(element: HTMLElement, transport: Transport) {
    super(element);

    this.#transport = transport;

    this.build();

    this.addClass('active');
  }

  async build() {
    // A game is offered whenever there's art to draw it with (#1063): civ.one's own, or the player's import. Without
    //  any, on a first visit offline with nothing imported, the menu says why in place of the game's items. A save
    //  loads wherever its art is there, on a grid new games don't offer yet too (`canLoad`).
    const reason = cantPlayReason(),
      playable = reason === null,
      loadable = canLoad(),
      // One window at a time (#1050): a double-click opened two.
      once = oneWindowAtATime(),
      why = s<HTMLParagraphElement>('<p class="no-art" role="alert"></p>'),
      // Each game, or Customise… for the game setup (#1247).
      newGame = (): void =>
        askNewGame(
          this.#transport,
          () => this.remove(),
          () =>
            // Not answered: the player has been told, and the menu is still here (#580).
            GameSetupWindow.ask(this.#transport, () => this.remove()).catch(
              unlessRequestFailed
            )
        ),
      // For what else the menu offers that starts from the setup.
      setUp: SetUpGame = (preset) =>
        void GameSetupWindow.ask(
          this.#transport,
          () => this.remove(),
          preset
        ).catch(unlessRequestFailed);

    // For whatever starts a new game from somewhere other than this menu's own button (`openNewGame`).
    this.#withdrawNewGame = provideNewGame(
      playable ? newGame : null,
      setUp,
      () => this.remove()
    );

    why.textContent = reason ?? '';
    why.hidden = playable;

    this.append(
      h(
        s(
          '<nav></nav>',
          why,
          // New Game as it has always been, and beside it the game setup (#605), for seats, civilizations and the rest.
          s(
            `<div class="row"></div>`,
            h(
              s(
                `<button class="btn-bare" autofocus${
                  playable ? '' : ' hidden'
                }>${t('MainMenu.new-game')}</button>`
              ),
              {
                click: once(newGame),
              }
            ),
            h(
              s(
                `<button class="btn-bare secondary"${
                  playable ? '' : ' hidden'
                }>${t('MainMenu.customise')}</button>`
              ),
              {
                // Not answered: the player has been told, and the menu is still here (#580).
                click: once(() =>
                  GameSetupWindow.ask(this.#transport, () =>
                    this.remove()
                  ).catch(unlessRequestFailed)
                ),
              }
            )
          ),
          h(
            s(
              `<button class="btn-bare"${playable ? '' : ' hidden'}>${t(
                'MainMenu.earth'
              )}</button>`
            ),
            {
              click: once(() => askEarth(this.#transport, () => this.remove())),
            }
          ),
          // What something else has the menu offer beside a new game (`addMainMenuExtra`).
          ...(playable ? mainMenuExtras() : []).map(({ label, action }) => {
            const extra = s('<button class="btn-bare"></button>');

            extra.textContent = label();

            return h(extra, {
              click: once(() => action(() => this.remove(), setUp)),
            });
          }),
          h(
            s(
              `<button class="btn-bare"${playable ? '' : ' hidden'}>${t(
                'MainMenu.customize-world'
              )}</button>`
            ),
            {
              // The same setup, with the world's exact size and land to hand (#605).
              click: once(() =>
                GameSetupWindow.ask(this.#transport, () => this.remove(), {
                  advanced: true,
                }).catch(unlessRequestFailed)
              ),
            }
          ),
          h(
            s(
              `<button class="btn-bare"${loadable ? '' : ' hidden'}>${t(
                'MainMenu.load-game'
              )}</button>`
            ),
            {
              // An autosave (#653) or a file, its seats shown first, to reassign (#608).
              click: once(() => void chooseSave(this.#transport)),
            }
          ),
          h(
            s(
              `<button class="btn-bare">${t('MainMenu.hall-of-fame')}</button>`
            ),
            {
              click: once(() => new HallOfFameWindow()),
            }
          ),
          h(s(`<button class="btn-bare">${t('MainMenu.options')}</button>`), {
            // No game yet: the map's options are kept for the next (#749). Its Assets row opens Art and sound, the
            //  library where each set is imported (#1063).
            click: once(() => new GameOptions(null)),
          }),
          // How to play (#1270).
          h(s(`<button class="btn-bare">${t('HowToPlay.title')}</button>`), {
            click: once(() => HowToPlay.open()),
          }),
          // Offered to a newcomer until answered (#1270), and a personality somebody shared (#2361).
          ...[howToPlayPrompt(), sharedPersonalityPrompt()].filter(
            (prompt): prompt is HTMLElement => prompt !== null
          )
        ),
        {
          keydown(event: KeyboardEvent) {
            const currentTarget = document.activeElement,
              key = mappedKeyFromEvent(event);

            if (
              currentTarget === null ||
              !currentTarget.matches('#mainmenu nav button')
            ) {
              return;
            }

            // In the order shown, whichever row a button is in.
            const buttons = Array.from(
                document.querySelectorAll<HTMLElement>(
                  '#mainmenu nav button:not([hidden])'
                )
              ),
              index = buttons.indexOf(currentTarget as HTMLElement),
              step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;

            if (step !== 0 && buttons[index + step]) {
              buttons[index + step]!.focus();
            }
          },
        }
      ),
      s(
        `<footer></footer>`,
        h(
          s(
            `<a href="#releases">${t('MainMenu.version', {
              version: build.version,
            })}</a>`
          ),
          {
            click(event) {
              event.preventDefault();

              once(() => new ReleaseWindow(() => fetchReleases(build.version)))(
                event
              );
            },
          }
        ),
        // What the project is, what it's for and how it got here.
        h(s(`<a href="#about">${t('About.open')}</a>`), {
          click(event) {
            event.preventDefault();

            once(() => AboutWindow.open())(event);
          },
        })
      )
    );
  }

  override remove(): void {
    this.#withdrawNewGame();

    this.queryAll('button').forEach((button) =>
      button.setAttribute('disabled', '')
    );

    this.removeClass('active');

    setTimeout((): void => super.remove(), 2000);
  }
}

export default MainMenu;
