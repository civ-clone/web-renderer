import plainText from '@civ-clone/ui-platform/lib/plainText';
import { closeWithView, openReport } from '@civ-clone/ui-client/lib/reports';
import gameMenuEntries, {
  GameMenuCommand,
  GameMenuEntry,
  GameMenuItem,
  GameMenuRows,
} from '@civ-clone/ui-client/lib/gameMenu';
import GameSaves from '@civ-clone/ui-client/game/GameSaves';
import { openSpaceship } from '@civ-clone/ui-client/lib/spaceship';
import { ask } from '@civ-clone/ui-client/lib/messages';
import { Player } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { returnToMainMenu } from '@civ-clone/ui-client/lib/mainMenu';
import { allowLeaving } from '@civ-clone/ui-component-window/leaveGuard';
import menuWindows from '@civ-clone/ui-client/lib/menuWindows';
import { t } from 'i18next';

// What the Game menu offers (`gameMenuEntries`), and what each entry opens or sends. The interface draws the menu, and
//  the button that opens it.
export class GameMenu {
  #findCity: () => void;
  #getPlayer: () => Player;
  #portal: MapPortal;
  #saves: Pick<GameSaves, 'save'>;
  #transport: Transport;
  #cheatsEnabled: boolean;
  #cheats: () => GameMenuItem[];
  #nobodys: () => boolean;
  #shared: () => boolean;
  #chapter: () => boolean;

  constructor(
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
    nobodys: () => boolean = (): boolean => false,
    // Whether the game is other people's too (#162, #2128): nothing that ends it or changes it for everyone is offered.
    shared: () => boolean = (): boolean => false,
    // Whether the game is a campaign's chapter, as this page has them.
    chapter: () => boolean = (): boolean => false
  ) {
    this.#findCity = findCity;
    this.#getPlayer = getPlayer;
    this.#portal = portal;
    this.#saves = saves;
    this.#transport = transport;
    this.#cheatsEnabled = cheatsEnabled;
    this.#cheats = cheats;
    this.#nobodys = nobodys;
    this.#shared = shared;
    this.#chapter = chapter;
  }

  // For the rest of this session: the menu is rebuilt each time it opens, so
  // the cheat items show from the next open. Nothing is saved.
  enableCheats(): void {
    this.#cheatsEnabled = true;
  }

  // What the menu offers (#808), worked out as it opens, as the cheats can be turned on mid-game: the interface's menu
  //  lays the sections out (#860).
  rows(): GameMenuRows {
    const { game, reports, reference, end } = gameMenuEntries({
        nobodys: this.#nobodys(),
        shared: this.#shared(),
        chapter: this.#chapter(),
        spaceship: Boolean(this.#getPlayer().spaceship),
      }),
      items = (entries: GameMenuEntry[]): GameMenuItem[] =>
        entries.map((entry) => this.#item(entry));

    return {
      game: items(game),
      reports: items(reports),
      reference: items(reference),
      cheats: this.#cheatsEnabled && !this.#shared() ? this.#cheats() : [],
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

        ask({
          title: plainText(label),
          text: plainText(confirm),
          onYes: carryOut,
        });
      },
    };
  }

  #carryOut(command: GameMenuCommand): void {
    switch (command.do) {
      case 'saveGame':
        return this.#saves.save();

      case 'loadGame':
        menuWindows.current().loadGame(this.#transport);

        return;

      case 'openOptions':
        menuWindows.current().options(this.#portal);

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
        menuWindows.current().howToPlay();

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
      openSpaceship(
        spaceship,
        this.#transport,
        [...actions, ...mandatoryActions].some(
          ({ _ }) => _ === 'LaunchSpaceship'
        )
      )
    );
  }
}

export default GameMenu;
