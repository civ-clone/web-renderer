import { Element, s } from '@dom111/element';
import {
  closeWithView,
  openReport,
} from '@civ-clone/ui-reports/components/reports';
import gameMenuEntries, {
  GameMenuCommand,
  GameMenuEntry,
} from '@civ-clone/ui-client/lib/gameMenu';
import GameSaves from '@civ-clone/ui-client/game/GameSaves';
import HowToPlay from './HowToPlay';
import { openSpaceshipWindow } from '@civ-clone/ui-hud/components/Actions/Spaceship';
import ConfirmationWindow from '@civ-clone/ui-component-window/ConfirmationWindow';
import GameOptions from './GameOptions';
import { Player } from '@civ-clone/ui-protocol/types';
import { GameMenuItem, GameMenuRows, mapMenus } from './mapMenus';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { returnToMainMenu } from '@civ-clone/ui-client/lib/mainMenu';
import { allowLeaving } from '@civ-clone/ui-component-window/leaveGuard';
import { chooseSave } from './LoadGameWindow';
import { t } from 'i18next';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';

// The Game menu's button, and what each of its entries (`gameMenuEntries`) opens or sends.
export class GameMenu extends Element {
  #findCity: () => void;
  #getPlayer: () => Player;
  #portal: MapPortal;
  #saves: Pick<GameSaves, 'save'>;
  #transport: Transport;
  #cheatsEnabled: boolean;
  #cheats: () => GameMenuItem[];
  #nobodys: () => boolean;

  constructor(
    element: HTMLElement,
    // A getter (rather than a captured `Player`) so reports opened from the
    // menu always read the current player. The menu is built once at game
    // start, so a snapshot here would stay pinned to the turn-0 player (no
    // cities, initial research) for the rest of the session.
    getPlayer: () => Player,
    saves: Pick<GameSaves, 'save'>,
    portal: MapPortal,
    transport: Transport,
    cheatsEnabled: boolean = false,
    findCity: () => void = (): void => {},
    // The cheat items, while `cheatsEnabled`: the game's debug code brings them, worked out each time the menu opens.
    cheats: () => GameMenuItem[] = (): GameMenuItem[] => [],
    // Whether the whole map is being watched, which is nobody's game: no civilization's own reports then.
    nobodys: () => boolean = (): boolean => false
  ) {
    super(element);

    this.#findCity = findCity;
    this.#getPlayer = getPlayer;
    this.#portal = portal;
    this.#saves = saves;
    this.#transport = transport;
    this.#cheatsEnabled = cheatsEnabled;
    this.#cheats = cheats;
    this.#nobodys = nobodys;
  }

  // For the rest of this session: the menu is rebuilt each time it opens, so
  // the cheat items show from the next open. Nothing is saved.
  enableCheats(): void {
    this.#cheatsEnabled = true;
  }

  // What the menu offers (#808), worked out as it opens, as the cheats can be turned on mid-game: the interface's menu
  //  lays the sections out (#860).
  #rows(): GameMenuRows {
    const { game, reports, reference, end } = gameMenuEntries({
        nobodys: this.#nobodys(),
        spaceship: Boolean(this.#getPlayer().spaceship),
      }),
      items = (entries: GameMenuEntry[]): GameMenuItem[] =>
        entries.map((entry) => this.#item(entry));

    return {
      game: items(game),
      reports: items(reports),
      reference: items(reference),
      cheats: this.#cheatsEnabled ? this.#cheats() : [],
      end: items(end),
    };
  }

  #item({ label, key, confirm, danger, command }: GameMenuEntry): GameMenuItem {
    const carryOut = (): void => this.#carryOut(command);

    return {
      label: t(label),
      key,
      danger,
      action: () => {
        if (confirm === undefined) {
          carryOut();

          return;
        }

        new ConfirmationWindow(t(label), t(confirm), carryOut);
      },
    };
  }

  #carryOut(command: GameMenuCommand): void {
    switch (command.do) {
      case 'saveGame':
        return this.#saves.save();

      case 'loadGame':
        void chooseSave(this.#transport);

        return;

      case 'openOptions':
        new GameOptions(this.#portal);

        return;

      case 'openReport':
        openReport(command.report, {
          player: this.#getPlayer(),
          portal: this.#portal,
          transport: this.#transport,
        });

        return;

      case 'openSpaceship':
        return this.#openSpaceship();

      case 'findCity':
        return this.#findCity();

      case 'openHowToPlay':
        HowToPlay.open();

        return;

      case 'retire':
        this.#transport.send('retire', null);

        return;

      // On this page with a fresh worker where that can be (#673).
      case 'quit':
        allowLeaving();
        returnToMainMenu();

        return;
    }
  }

  // With Launch only while it's offered.
  #openSpaceship(): void {
    const { actions, mandatoryActions, spaceship } = this.#getPlayer();

    if (!spaceship) {
      return;
    }

    closeWithView(
      openSpaceshipWindow(
        spaceship,
        this.#transport,
        [...actions, ...mandatoryActions].some(
          ({ _ }) => _ === 'LaunchSpaceship'
        )
      )
    );
  }

  build(): void {
    const button = s<HTMLButtonElement>(
      `<button class="btn-bare" aria-label="${t('GameMenu.label')}">${glyph(
        'menu'
      )}</button>`
    );

    button.setAttribute('aria-haspopup', 'menu');

    // The interface's menu (#860): its own, under the button, or a popup.
    mapMenus.current().gameMenuButton(button, this, () => this.#rows());

    this.append(button);
  }
}

export default GameMenu;
