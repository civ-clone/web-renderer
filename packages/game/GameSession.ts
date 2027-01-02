import { chapterPlayed } from '@civ-clone/ui-client/lib/campaigns';
import { loadGameLacks } from '@civ-clone/ui-client/lib/gameLacks';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { closeWindowsToTheMap } from '@civ-clone/ui-component-window/Window';
import { City as CityData } from '@civ-clone/ui-protocol/types';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import pluginArt, { spriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';
import { startUiPackages } from './lib/uiPackages';
import followLandmarks from '@civ-clone/ui-client/game/LandmarksFollow';
import fetchStoryPictures from '@civ-clone/ui-client/lib/storyPictures';
import followObjectives from '@civ-clone/ui-client/game/ObjectivesFollow';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import openCity from '@civ-clone/ui-client/lib/openCity';
import { provideTradeRates } from '@civ-clone/ui-client/lib/tradeRates';
import { redrawWindowUnits } from '@civ-clone/ui-hud/components/Unit';
import GameMenu from '@civ-clone/ui-menus/components/GameMenu';
import GameTips from '@civ-clone/ui-menus/components/GameTips';
import { GameMenuItem } from '@civ-clone/ui-client/lib/gameMenu';
import cheatRows from './debug/cheats';
import openFindCity from '@civ-clone/ui-client/lib/findCity';
import {
  allowLeaving,
  guardLeaving,
} from '@civ-clone/ui-component-window/leaveGuard';
import {
  handOverSave,
  unsupportedGridMessage,
} from '@civ-clone/ui-menus/lib/savedGame';
import {
  handOverGame,
  provideGameHandOver,
} from '@civ-clone/ui-client/lib/gameHandOver';
import { isSupportedTopology } from '@civ-clone/ui-map/lib/supportedTopologies';
import { showPlacesWith } from '@civ-clone/ui-client/lib/mapPlaces';
import { ask, tell } from '@civ-clone/ui-client/lib/messages';
import { keptNotice } from '@civ-clone/ui-protocol/lib/passedOn';
import Notices from '@civ-clone/ui-client/game/Notices';
import Notifications, {
  Notification,
} from '@civ-clone/ui-hud/components/Notifications';
import {
  closeViewWindows,
  openIntelligenceReport,
  openReport,
} from '@civ-clone/ui-client/lib/reports';
import HaltedUnits from '@civ-clone/ui-client/lib/haltedUnits';
import Transport from '@civ-clone/ui-client/Transport';
import gameScreen, {
  GameScreen,
} from '@civ-clone/ui-hud/components/gameScreen';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { endAllProgress } from '@civ-clone/ui-platform/lib/progress';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { beforeEndTurn, onEndTurn } from '@civ-clone/ui-client/lib/endTurn';
import GameCore from '@civ-clone/ui-client/game/GameCore';
import ScreenModel from '@civ-clone/ui-client/game/ScreenModel';
import GameSaves from '@civ-clone/ui-client/game/GameSaves';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import ActiveUnitController from '@civ-clone/ui-client/game/ActiveUnitController';
import unitOrderWindows from './lib/unitOrderWindows';
import {
  completeOnceHandled,
  offeredPlayerAction,
  providePlayerActions,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/builtInActions';
import MapRenderer from '@civ-clone/ui-map/MapRenderer';
import { makeMapView, map3dReady } from './lib/map3d';
import { map3dChoiceWaits } from '@civ-clone/ui-client/lib/map3dChoice';
import { hosting } from '@civ-clone/ui-client/lib/hosting';
import useDrawnArt from './lib/drawnArt';
import GameState from '@civ-clone/ui-client/game/GameState';
import InputController from './InputController';
import DebugFlags from '@civ-clone/ui-client/debug/DebugFlags';
import DebugPanel from './debug/DebugPanel';
import EventSounds from '@civ-clone/ui-audio/eventSounds';
import { AppElements } from './app/elements';
import { PendingMeeting } from '@civ-clone/ui-client/lib/talks';
import NotificationBar from './app/NotificationBar';
import {
  forgetUnitActionAnswers,
  unitActionAnswered,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import {
  observerCityOpener,
  playerCityOpener,
} from '@civ-clone/ui-client/lib/cityOpeners';
import { ObserverState } from '@civ-clone/ui-protocol/observer';
import watchedCities from '@civ-clone/ui-client/lib/watchedCities';
import { wordsKnownByAll } from '@civ-clone/ui-client/lib/knownByAll';
import {
  followMapArt,
  interfaceArt,
  mapArtChangesInterface,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import { mapTileset } from '@civ-clone/ui-assets/lib/tilesets';
import { setCursor, setTilesetSizes } from './app/assets';
import { hideTooltip } from '@civ-clone/ui-component-tooltip/Tooltip';
import showStartFailure from './app/startFailure';
import startHelpKey from './lib/startHelpKey';
import { returnToMainMenu } from '@civ-clone/ui-client/lib/mainMenu';

// One game, from its first `gameData` (#344): the welcome, the map, the active unit, the panels, the menu, the debug
//  panel and the keyboard. What isn't the page's, such as the data, the turn, the order each update runs in and most of
//  the receivers, is `GameCore`'s (#2176).
//
// `start` registers every receiver synchronously, before it returns: the worker sends a `gameDataPatch` or
//  `turnStarted` straight after `gameData`, and one that arrived before its receiver would be lost. Nothing in it may
//  `await`.
//
// `dispose` takes it all down again (#673): at `pagehide`, as it always was, and when the game is left for the main menu
//  with the page staying, where anything left listening would go on answering for a game that has gone.
//
// What belongs to the page rather than the game (the reload guard, which reads whether the game has started; the
//  choice windows; the save and game over receivers; the notification bar) is made in `Renderer` and handed in.

export type GameSessionDeps = {
  // The page's elements, looked up once; only the game's is read here, for the interface to lay its screen out in.
  elements: AppElements;
  transport: Transport;
  notifications: Notifications;
  notices: Notices;
  // Units whose GoTo stopped next to a choice (#357).
  haltedUnits: HaltedUnits;
  debugFlags: DebugFlags;
  notificationBar: NotificationBar;
  // The save being loaded, or `null` for a new game: only a new game is welcomed.
  pendingSave: string | null;
  // `?cheat=1`, for the game menu.
  cheatsEnabled: boolean;
  // The game watched rather than played (#607): the observer's state as last sent, or `null` for a game of our own,
  //  which is what a session without one plays.
  observer?: () => ObserverState | null;
  // Once a game is running, F5 is a leader-screen shortcut: the reload guard reads this live.
  setGameStarted: () => void;
  // The page's transport disposers, which `dispose` runs: the game's are added after them.
  transportDisposers: Array<() => void>;
  // The game's moments as Civ1's tunes (#126): the welcome, and each notice as it's shown. Not for a game being
  //  watched, which is nobody's own to hear.
  sounds?: Pick<
    EventSounds,
    | 'attach'
    | 'newGame'
    | 'welcomeClosed'
    | 'notificationShown'
    | 'noticeAdded'
    | 'battle'
  >;
};

export class GameSession {
  #deps: GameSessionDeps;
  // Made once the game data, and the map it draws on, have arrived.
  #screenModel: ScreenModel | null = null;
  #unitController: ActiveUnitController | null = null;

  // What `start`'s phases share (#869), each made by the phase named beside it and read by the ones after it.
  // Watching, not playing (#607): set as `start` begins.
  #observing: boolean = false;
  // Whether the game is still to be carried over to a page that draws the map it starts on (`#takeUpMap`).
  #mapOwed: boolean = false;
  // Whether the whole map is being watched (#613), which is nobody's game.
  #nobodys = (): boolean => this.#deps.observer?.()?.view.kind === 'world';
  // The view about to be sent replaces one of a civilization just destroyed (#1854), not one the watcher left.
  #keepNotices: boolean = false;
  #sounds: GameSessionDeps['sounds'];
  // `#makeCore`'s: the game apart from the page (#2176), and its data.
  #core!: GameCore;
  #gameState!: GameState;
  // `#layOutScreen`'s: the interface's own (#2184).
  #screen: GameScreen | null = null;
  // `#buildInterface`'s.
  // The map the game is shown on (`MapRenderer`): the 2D map, or the 3D map where it's chosen (`lib/map3d.ts`).
  #mapView!: MapRenderer;
  #gameMenu!: GameMenu;
  #saves!: GameSaves;
  // Who the game is being passed on to (#2128), by the name their seat has, once their turn has come.
  #passingOnTo: { name: string | null } | null = null;
  #findCity!: () => void;
  // The help as the game is played (#1295), for a game of the player's own: made with the interface.
  #tips: GameTips | null = null;
  // `#buildDebugPanel`'s and `#bindKeyboard`'s, kept for `dispose`.
  #debugPanel: DebugPanel | null = null;
  #inputController: InputController | null = null;
  #disposed: boolean = false;
  // What this game's plugins add to the page's registries (#166), all of it gone when the game is left.
  readonly #scope = new GameScope();
  // `pagehide`, not `beforeunload`: the leave guard can still cancel an unload after `beforeunload`, and a page
  //  restored from the back/forward cache comes back as it was. Tearing down in either case left a game with nothing
  //  listening to the worker.
  #pageHidden = (event: PageTransitionEvent): void => {
    if (!event.persisted) {
      this.dispose();
    }
  };

  constructor(deps: GameSessionDeps) {
    this.#deps = deps;
  }

  /** What this game's plugins register with the page through (#166): all of it goes when the game is left. */
  scope(): GameScope {
    return this.#scope;
  }

  /** Talks waiting on the player's answer, for the Next Turn button (#702): the choice windows' receiver calls this. */
  meeting(meeting: PendingMeeting | null): void {
    this.#screen?.nextTurn()?.meeting(meeting);
  }

  /**
   * The game has ended, and `player`, who is away from it, is sent a file of it that opens as them (#2347), named
   * for them: it comes back as a save that says whose it is, which the page downloads.
   */
  sendEnded(player: string, name: string): void {
    this.#saves.ended(player, name);
  }

  /** Forgets the keys kept for a unit: the choice windows' receiver, registered before the game, calls this. */
  clearKeys(): void {
    this.#unitController?.clearKeys();
  }

  /**
   * Takes down everything the game set up: the map, the debug panel, the keyboard, and every disposer, the page's first
   *  and then the game's in the order they were added. Once: as the page goes, or as the game is left for the main menu
   *  (#673). A game whose start stopped part of the way is taken down as far as it got.
   */
  dispose(): void {
    if (this.#disposed) {
      return;
    }

    this.#disposed = true;

    // Nothing more drawn or sent for a game that has gone: a window of its own closing afterwards (an arrival's)
    //  mustn't draw it again, nor end its turn.
    (this.#core as GameCore | undefined)?.dispose();

    window.removeEventListener('pagehide', this.#pageHidden);

    // Each on its own: one that throws mustn't leave the rest standing, on a page that goes on to another game.
    const attempt = (step: () => void): void => {
      try {
        step();
      } catch (error) {
        console.error(error);
      }
    };

    // Unset where `start` stopped before making them.
    attempt((): void => (this.#mapView as MapRenderer | undefined)?.dispose());
    attempt((): void => this.#debugPanel?.dispose());
    attempt((): void => this.#inputController?.dispose());
    // One open over the map would otherwise stay, with nothing left to close it.
    attempt(hideTooltip);

    // What the game's plugins added to the page's registries: the next game on this page has its own.
    attempt((): void => this.#scope.dispose());
    attempt(forgetUnitActionAnswers);

    // Emptied as they run: the page's own teardown runs what is left, which is then nothing.
    this.#deps.transportDisposers.splice(0).forEach(attempt);
  }

  // Each phase in turn (#869), all of them synchronous: see the note at the top of this file. Once for a session:
  //  what the phases share is kept on it, so a second game is a second `GameSession`, as the page makes one.
  start(
    // The map as it arrived: the transport does not rebuild it, so that
    // it is rebuilt once, here (#333).
    objectMap: ObjectMap
  ): void {
    const {
      observer = (): ObserverState | null => null,
      sounds: gameSounds,
      transportDisposers,
    } = this.#deps;

    // Watching, not playing (#607): no welcome, nothing to lose on leaving, and a bar to choose the view and the pace.
    this.#observing = observer() !== null;
    this.#sounds = this.#observing ? undefined : gameSounds;

    performance.mark('civ:game-data-received');

    try {
      this.#makeCore(objectMap);

      // What the game has none of (#2353), for the menu and the keys to leave out what is only about it.
      //  Asked as the game is drawn: what was drawn before the answer, if it lacks anything, is drawn again without
      //  it (a revolution's button).
      void loadGameLacks(this.#deps.transport).then((lacking): void => {
        if (lacking && !this.#disposed && this.#screenModel !== null) {
          this.#core.render.schedule();
        }
      });

      // What the game's UI packages bring to the page (#1823), before anything is drawn or built from it.
      startUiPackages(this.#gameState.data().uiPackages, this.#scope);

      // What the player has been set to do (#2124), where a plugin sets anything: after the UI packages, whose reports
      //  have their keys first.
      const objectives = followObjectives(this.#scope, {
        player: () => this.#gameState.data().player,
        yearsPerTurn: () => this.#gameState.data()?.yearsPerTurn ?? null,
        onUpdated: (listener) => this.#gameState.onUpdated(listener),
        notify: (notification) => this.#gameNotification(notification),
        open: (id) =>
          openReport(id, {
            player: this.#gameState.data().player,
            portal: this.#mapView.portal,
            transport: this.#deps.transport,
          }),
        // A new game in its first turn. Not a save loaded here, nor a game joined from another page (#162), which
        //  has no save of its own to load and may be joined, or come back to, at any turn: its objectives were said
        //  when they were set.
        fresh: () =>
          this.#deps.pendingSave === null &&
          Number(this.#gameState.data()?.turn?.value ?? 1) <= 1,
        observing: this.#observing,
      });

      transportDisposers.push(objectives.dispose);

      // How a campaign's chapter may end, whether it's begun here or loaded: behind everything else there is to fetch.
      const played = this.#chapter();

      if (played !== null) {
        fetchStoryPictures(
          ['won', 'lost'].map(
            (end) =>
              `campaign/${played.campaign.id}/${played.chapter.id}/${end}`
          )
        );
      }

      // The named parts of the map (#2124), where a plugin defines any: which a tile is part of, and a notice as
      //  each is found. What the player knows already is taken note of here, and never said.
      const landmarks = followLandmarks(this.#scope, {
        player: () => this.#gameState.data().player,
        onUpdated: (listener) => this.#gameState.onUpdated(listener),
        notify: (notification) => this.#gameNotification(notification),
        observing: this.#observing,
      });

      transportDisposers.push(landmarks.dispose);

      if (!this.#canBeDrawn()) {
        return;
      }

      this.#followMapArt();
      this.#layOutScreen();
      this.#begin();
      this.#welcome();
      this.#helpAsItsPlayed();
      this.#buildInterface(observer);

      this.#debugPanel = this.#buildDebugPanel();

      window.addEventListener('pagehide', this.#pageHidden);
      this.#noteEndTurnSent();
      transportDisposers.push(...this.#core.start(this.#unitController!));
      this.#showObserverBar(observer);
      this.#receiveDiplomatReports();
      this.#followArt();
      this.#bindKeyboard();
      // A new game's first objectives are said now that a notice can be shown.
      objectives.begin();
      // And a landmark found from now on is said.
      landmarks.begin();

      // The game is here, whenever it's first drawn: a watched one waits for its first turn to end, with a pause
      //  that has to be within reach until then (#1715).
      endAllProgress();
    } catch (e) {
      console.error(e);

      if (this.#screen === null) {
        // Nothing of the game is on the page (#850).
        showStartFailure(e);
      }

      // Whatever there is of the game can at least be reached, rather than left under the loading bar (#1715).
      endAllProgress();
    }
  }

  // The game apart from the page (#2176), from its data as it arrived, and what this page does as it goes on. Nothing of
  //  `page` is called until the core starts, by when the map and the interface are made.
  #makeCore(objectMap: ObjectMap): void {
    const { haltedUnits, notices, pendingSave, transport } = this.#deps;

    this.#core = new GameCore(objectMap, {
      transport,
      options,
      haltedUnits,
      page: {
        tiles: {
          queueTile: (tile): void => this.#mapView.queueTile(tile),
          setTiles: (tiles, changed): void =>
            this.#mapView.world.setTiles(tiles, changed),
        },
        render: (first): void => this.#render(first),
        showWaiting: (cause): void => {
          this.#mapView.setWaiting(cause !== null);
          this.#screen!.showWaiting(
            cause === null
              ? ''
              : cause === 'carrying-over'
              ? t('Game.carrying-over')
              : t(this.#observing ? 'Observer.watching' : 'Game.waiting')
          );
        },
        beforeEndTurn,
        watchedTurn: (): void => notices.rollTurn(),
        takeUpTiles: (): void => this.#mapView.releaseTiles(),
        updated: (player, active, turn): void =>
          this.#tips?.update(player, active, turn),
        dataReplaced: (): void => this.#dataReplaced(),
        // An action's own window waiting for this opens again from what the unit can do now (plugin-promotions#4).
        unitActionAnswered,
        forgetUnitActions: forgetUnitActionAnswers,
        waitingFor: (notice): void =>
          this.#screen!.nextTurn()?.waitingFor(notice),
        turnStarted: (): void => {
          this.#screen!.nextTurn()?.turnStarted();
          this.#screen!.nextTurn()?.waitingFor(null);
          this.#takeUpMap();
        },
        autosave: (kind): void => this.#saves.autosave(kind),
        openMapAt: (tile): void => this.#mapView.centre(tile),
        notification: (notification): void =>
          this.#gameNotification(notification),
        battle: (battle): void => this.#sounds?.battle(battle),
        mapEvent: (event): void => this.#mapView.mapEvent(event),
      },
      loaded: pendingSave !== null,
      observing: this.#observing,
    });
    this.#gameState = this.#core.state;
  }

  // Whether the game's map can be drawn here at all: if not, it says so and goes back to the menu.
  #canBeDrawn(): boolean {
    // A world on a grid that can't be drawn here (#89). Loading a save checks first, so this is for any other way in:
    //  say so and go back to the menu, rather than draw a map of nonsense.
    const { topologyId } = this.#gameState.data().player.world;

    if (!isSupportedTopology(topologyId)) {
      window.alert(unsupportedGridMessage(topologyId ?? 'square'));

      allowLeaving();
      returnToMainMenu();

      return false;
    }

    return true;
  }

  // The screen, as the interface lays it out (#2184): before the game is said to have begun, so that one that can't be
  //  laid out leaves the page as it was.
  #layOutScreen(): void {
    const { elements, transportDisposers } = this.#deps,
      { gameArea } = elements,
      screen = gameScreen.current()(gameArea);

    this.#screen = screen;
    transportDisposers.push((): void => screen.dispose());

    gameArea.classList.add('active');
  }

  // The game has begun: the page's sounds are the player's, leaving asks first, and the worker hears what the player
  //  wants their cities to choose.
  #begin(): void {
    const { transport, notifications, setGameStarted } = this.#deps,
      gameState = this.#gameState,
      sounds = this.#sounds;

    setGameStarted();

    // Heard as the player they're told to: ours, whose themes they are.
    sounds?.attach(() => gameState.data()?.player ?? null);
    notifications.onShown(
      sounds ? (notification) => sounds.notificationShown(notification) : null
    );

    if (!this.#observing) {
      guardLeaving((leave) =>
        ask({
          title: plainText('LeaveGuard.title'),
          text: plainText('LeaveGuard.body'),
          onYes: leave,
        })
      );
    }
  }

  // The art the game's map is drawn with now, for its grid.
  #mapArt(): ReturnType<typeof mapTileset> {
    const { topologyId } = this.#gameState.data().player.world;

    return mapTileset(topologyId ?? 'square');
  }

  // The interface drawn with the art the game's map is drawn with, where that is civ.one's own (the pixel art): its
  //  icons, people, cursor and order buttons (`followMapArt`), at that art's sizes. Before anything of the game's is
  //  drawn. Art chosen during the game that would change it takes a new page (`#artChanged`).
  #followMapArt(): void {
    followMapArt(this.#mapArt());
    // On the 3D map, every screen's icons are the ones drawn for it (#1463).
    useDrawnArt(map3dReady());
    setTilesetSizes(interfaceArt());
    void setCursor();
  }

  // The help as the game is played (#1295): for a game of the player's own, each tip once a game, so a new game starts
  //  them again. A save carried on keeps what it's had, the carry-over to new art (#1063) included.
  #helpAsItsPlayed(): void {
    if (this.#observing || this.#tips !== null) {
      return;
    }

    const tips = new GameTips(
      this.#deps.notifications,
      this.#deps.pendingSave === null
    );

    this.#tips = tips;
    this.#deps.transportDisposers.push((): void => tips.dispose());
  }

  // The campaign's chapter the game is, as this page has them, for whoever plays it here, or null.
  #chapter(): ReturnType<typeof chapterPlayed> {
    const data = this.#gameState.data();

    return chapterPlayed(data?.campaign, data?.player?.civilization?._);
  }

  // The welcome window, for a new game.
  #welcome(): void {
    const gameState = this.#gameState,
      sounds = this.#sounds;

    // Only for a new game: "you have risen" is an introduction, and a
    // loaded game has already had one. A watched game is nobody's to be welcomed to. Nor is one well under way, which
    //  a page that joins somebody else's game (#162) can be sent: one loaded there (#2128), or come back to.
    //  Nor is a campaign's chapter, whose briefing has said who you are and what for.
    if (
      this.#deps.pendingSave === null &&
      this.#chapter() === null &&
      !this.#observing &&
      Number(gameState.data()?.turn?.value ?? 0) <= 1
    ) {
      const advanceName = (advance: string): string =>
          t(`${advance}.name`, {
            defaultValue: advance,
            ns: 'science',
          }),
        // What a poor start was given (#1781), said here as v474.05 says it on its opening screen ("Skills:"): a second
        //  Settlers, advances, or both. Nothing for a start that needed no help.
        startHelp = gameState.data().startHelp,
        helped =
          startHelp === undefined
            ? []
            : [
                plainText(startHelpKey(startHelp), {
                  advances: startHelp.advances.map(advanceName),
                }),
              ],
        welcome = tell({
          title: 'Welcome',
          text: [
            plainText('Welcome.you-have-risen', {
              player: gameState.data().player,
            }),
            plainText('Welcome.your-people-have-knowledge-of', {
              advances: [
                ...wordsKnownByAll(),
                ...gameState
                  .data()
                  .player.research.complete.map((advance) =>
                    advanceName(advance._)
                  ),
              ],
            }),
            ...helped,
          ],
          name: 'welcome',
        });

      // The civilization's own theme, as Civ1 plays it over the welcome, faded as it closes (#126).
      sounds?.newGame();
      welcome.on('close', () => sounds?.welcomeClosed());
    }
  }

  // What the player sees and uses: the map, the active unit, the rest of the screen and the Game menu.
  #buildInterface(observer: () => ObserverState | null): void {
    const {
        transport,
        notices,
        haltedUnits,
        cheatsEnabled,
        transportDisposers,
      } = this.#deps,
      gameState = this.#gameState,
      observing = this.#observing,
      screen = this.#screen!,
      { canvas, minimap, covers } = screen.map,
      { offsetWidth, offsetHeight } = canvas.parentElement as HTMLElement;

    canvas.width = offsetWidth;
    canvas.height = offsetHeight;

    const mapView: MapRenderer = makeMapView(
      {
        activateUnit: (unit, order): void => {
          if (gameState.waiting()) {
            return;
          }

          unitController.set(unit);

          // A notice's order for its unit (`Notice`), given once the unit's orders are in.
          if (order !== undefined) {
            unitController.order(unit.id, order);
          }
        },
        activeUnit: () => unitController.active(),
        // A watcher opens any city of a civilisation watched, read-only (#613).
        cityOpener: observing
          ? observerCityOpener(transport, observer)
          : playerCityOpener(() => gameState.data().player),
        coveredBy: covers,
        mapPortal: canvas,
        minimapCanvas: minimap,
        options,
        // Asked each time: a watcher's change of view puts another player's game in place (#613, #1239).
        playerId: (): string => gameState.data().player.id,
        transport,
        world: gameState.data().player.world,
      },
      {
        debug: this.#deps.debugFlags.debugMode,
        notify: (notification): void =>
          this.#deps.notifications.receive(notification),
      }
    );

    this.#mapView = mapView;

    // A game's plugins' art (#1822), loaded once the map is drawn, or changed while it's played: drawn again with it,
    //  so a unit drawn as a marker meanwhile is drawn with its sprite, on the map, in the active unit's panel (#1924)
    //  and in the windows still open (#1926), as a change of art is (`#artChanged`).
    const redrawPluginArt = (): void =>
      void assetStore.pluginArtReady.then((): void => {
        if (!this.#disposed) {
          this.#mapView.redrawSprites();
          screen.showUnit(this.#unitController!.active());
          redrawWindowUnits();
          this.#core.render.schedule();
        }
      });

    this.#deps.transportDisposers.push(
      pluginArt.onChange(redrawPluginArt),
      // And a sprite that came long after the rest (#1929).
      assetStore.onPluginArtLate(redrawPluginArt),
      // And what they borrow from the pack drawing (#2353).
      spriteAliases.onChange(redrawPluginArt)
    );

    if (pluginArt.entries().length > 0 || spriteAliases.entries().length > 0) {
      redrawPluginArt();
    }

    const { portal, world } = mapView,
      unitController = new ActiveUnitController({
        arrivalClosed: (): void => {
          if (!this.#disposed && !gameState.waiting()) {
            gameState.update();
          }
        },
        data: () => gameState.data(),
        haltedUnits,
        map: mapView,
        options,
        portal,
        scheduleRender: (): void => this.#core.render.schedule(),
        showUnitDetails: (unit): void => {
          screen.showUnit(unit);

          // Its unit is checked against the map next: what covers it may have changed size first (#697).
          mapView.measureCovered();
        },
        transport,
        prompts: unitOrderWindows({
          pickTile: (accept, onPick, prompt): void =>
            mapView.pickTile(accept, onPick, prompt),
          endPickTile: (): void => mapView.endPicking(),
        }),
        world,
      });

    // A notice's "Show on map" (#2283), now that there's one: with what covers the map closed, as the City screen's
    //  does (#2272), but not what waits for an answer.
    const showPlace = (x: number, y: number): void => {
      closeWindowsToTheMap();
      portal.setCenter(x, y);
    };

    this.#deps.notifications.showPlacesWith(showPlace);
    // A window's that tells of somewhere (`ShownReport`).
    this.#deps.transportDisposers.push(showPlacesWith(showPlace));
    // A held notice's, and civil disorder's (#2287).
    portal.on('show-place', showPlace);

    const screenModel = new ScreenModel({
        changed: (): void => {
          this.#core.render.schedule();
          this.#core.endTurn.check();
        },
        dismissals: this.#core.dismissals,
        turn: (): number => Number(gameState.data().turn?.value ?? 0),
        notices,
        viewer: (): string | null => {
          const view = observer()?.view;

          return view
            ? view.kind === 'world'
              ? view.kind
              : view.playerIds.join()
            : null;
        },
        world,
      }),
      findCity = (): void => {
        openFindCity(gameState.data().player.world.tiles, (tile): void =>
          mapView.centre(tile)
        );
      },
      saves = new GameSaves(
        {
          player: () => gameState.data().player,
          turn: () => this.#core.turn(),
          year: () => Number(gameState.data()?.year?.value ?? 0),
          yearsPerTurn: () => gameState.data()?.yearsPerTurn ?? null,
        },
        transport
      ),
      gameMenu = new GameMenu(
        // `data` is replaced on a full rebuild, so this always
        // resolves to the current player rather than the turn-0
        // snapshot.
        () => gameState.data().player,
        saves,
        portal,
        transport,
        cheatsEnabled,
        findCity,
        // The cheat items (#863): the debug code's, as the menu can't reach the game's.
        (): GameMenuItem[] => cheatRows(portal, transport),
        this.#nobodys,
        (): boolean => gameState.data()?.shared === true,
        (): boolean => this.#chapter() !== null
      );

    this.#saves = saves;
    this.#findCity = findCity;
    this.#gameMenu = gameMenu;
    this.#screenModel = screenModel;
    this.#unitController = unitController;

    screen.start({
      player: () => gameState.data().player,
      cities: (player) => watchedCities(player, observer()),
      portal,
      transport,
      centreActiveUnit: (): void => {
        const unit = unitController.active();

        if (unit !== null) {
          mapView.centre(unit.tile);
        }
      },
      dismiss: (action): void => screenModel.dismiss(action),
      // As the map's stack window does: nothing while waiting for the turn.
      setActiveUnit: (unit): void => {
        if (gameState.waiting()) {
          return;
        }

        unitController.set(unit);
      },
      unitAction: (unitId, unitAction, choice): void =>
        void unitController.act(unitId, unitAction, choice),
      gameMenu: () => gameMenu.rows(),
    });

    // What a unit order's own window can open first, one of the player's actions, as pressing it does: the research
    //  choice, say. Not while waiting for the turn, as the player's actions aren't theirs to take then. Answered once
    //  the worker has handled the answer, so the order that follows is acted on with it; still waiting, as the game
    //  goes, no longer.
    const answering = new Set<() => void>(),
      stopOpening = providePlayerActions(
        (name, complete = (): void => {}): boolean => {
          const player = gameState.data().player,
            action = gameState.waiting()
              ? null
              : offeredPlayerAction(player, name);

          return (
            action !== null &&
            completeOnceHandled(
              transport,
              (sending, answered) =>
                activatePlayerAction(action, {
                  portal,
                  transport: sending,
                  player,
                  complete: answered,
                }),
              complete,
              answering
            )
          );
        }
      );

    transportDisposers.push((): void => {
      stopOpening();
      Array.from(answering).forEach((stop) => stop());
    });
  }

  // The `?debug=1` panel, hotkeys and memory testbed. Built before
  // the game's `keydown` handler below is registered, as it always
  // was; its own hotkey listener is capture-phase.
  #buildDebugPanel(): DebugPanel {
    const { debugFlags, notificationBar, transport } = this.#deps,
      gameState = this.#gameState,
      mapView = this.#mapView,
      unitController = this.#unitController!;

    return new DebugPanel(debugFlags, {
      currentObjectCount: () => gameState.currentObjectCount(),
      currentTurn: () => gameState.currentTurn(),
      data: () => gameState.data(),
      notificationBar,
      portal: mapView.portal,
      setActiveUnit: (unit) => unitController.set(unit),
      tilesPendingRender: () => mapView.tilesPending(),
      transport,
      viewModes: () => mapView.debugViewModes(),
    });
  }

  // An End Turn sent by hand is noted, so that auto end of turn doesn't send another.
  #noteEndTurnSent(): void {
    const { transportDisposers } = this.#deps;

    // The trade rates window holds its changes until End Turn is answered (#1169).
    transportDisposers.push(
      onEndTurn((): void => this.#core.endTurn.sentByHand())
    );

    // The trade rates window sends and holds its rates as this game says.
    transportDisposers.push(provideTradeRates(this.#core.tradeRates));
  }

  // The display work — the windows watching `dataChanges`, the screen's
  // panels, the active unit and the full `portal` composite — reads only
  // the latest `data`/`activeUnit`, so it is safe to run at most once per
  // animation frame however many patch flushes arrive.
  #render(first: boolean): void {
    const gameState = this.#gameState,
      unitController = this.#unitController!;

    if (first) {
      performance.mark('civ:first-render');

      // The game is here: nothing more is waited for (#1715).
      endAllProgress();
    }

    dataChanges.notify(gameState.data());

    this.#screen!.update(
      this.#screenModel!.state(
        gameState.data(),
        unitController.active(),
        gameState.waiting()
      )
    );

    unitController.render(unitController.active());

    this.#mapView.flush();
  }

  // A whole new game's data, as an observer's change of view sends (#613): every tile is drawn again, since what was
  //  unknown may now be known, which no patch has said, and the notices were the old view's. Not when a civilization
  //  watched was destroyed: the news of that is what the watcher needs to see (#1854).
  #dataReplaced(): void {
    const mapView = this.#mapView;

    if (this.#observing && !this.#keepNotices) {
      this.#deps.notices.clear();
    }

    this.#keepNotices = false;

    this.#gameState
      .data()
      .player.world.tiles.forEach((tile) => mapView.queueTile(tile));
    mapView.releaseTiles();
  }

  #gameNotification(received: Notification): void {
    const { notifications, notices } = this.#deps,
      // Only what a notice has: it can have come from a save file, or from another person's page (#2128).
      notification = keptNotice(received);

    if (notification === null) {
      return;
    }

    if (!notification.bubble) {
      notifications.receive(notification);
    } else {
      notices.add(notification);
      this.#sounds?.noticeAdded(notification);

      this.#core.render.schedule();
    }

    // After the notice it's about, which is read first (#1295).
    this.#tips?.notification(notification.key, this.#gameState.data().player);
  }

  // The observer's bar (#607), redrawn as the worker's `observer` state changes: a new view's `gameData` follows,
  //  and replaces the game's data as a load does.
  #showObserverBar(observer: () => ObserverState | null): void {
    const { transport, transportDisposers } = this.#deps;

    if (this.#observing) {
      const show = (state: ObserverState): void => {
        this.#screen!.showObserver(state);
        // What floats over the map may have changed with it (#2022).
        this.#mapView.measureCovered();
      };
      let { view } = observer()!;

      show(observer()!);
      transportDisposers.push(
        transport.receive('observer', (state): void => {
          const playing = state.players.map(({ id }) => id);

          this.#keepNotices ||=
            view.kind === 'players' &&
            view.playerIds.some((id) => !playing.includes(id));

          // As the view changes, and not as it's paused, or who is playing changes, under it.
          if (JSON.stringify(view) !== JSON.stringify(state.view)) {
            closeViewWindows();
          }

          view = state.view;

          show(state);
        })
      );
    }
  }

  // A Diplomat's embassy opens the report on that civilization, and an investigated city's screen opens
  //  read-only (#58).
  #receiveDiplomatReports(): void {
    const { transport, transportDisposers } = this.#deps,
      { portal } = this.#mapView;

    transportDisposers.push(
      transport.receive(
        'embassyEstablished',
        (civilization): void =>
          void openIntelligenceReport(
            transport,
            civilization,
            this.#gameState.data().player
          )
      ),
      // Or asks to meet a leader whom a person plays (#1835): it has what may be offered them.
      transport.receive(
        'meetWithPerson',
        (civilization): void =>
          void openIntelligenceReport(
            transport,
            civilization,
            this.#gameState.data().player
          )
      ),
      transport.receive(
        'investigateCity',
        (city): void =>
          void openCity(city as unknown as CityData, portal, transport, {
            readOnly: true,
          })
      )
    );
  }

  // The map's art chosen again during the game (#1118), in the library: the map is drawn with it at once, from the same
  //  middle. And the game carried over to a new page (#1118), for what needs one: a theme with other interface art,
  //  since what's drawn with the old art stays drawn. Saved and loaded again as Load Game does, on the player's own
  //  turn: while waiting for it, the worker is busy with the others', and the art waits for the next load. Not for a
  //  game being watched, which is nobody's to save. While it's carried over the game waits, as it does for the others'
  //  turns, since anything done after the save would be lost with the page; and goes on if the save fails.
  #followArt(): void {
    const { transport, transportDisposers } = this.#deps;

    transportDisposers.push(
      options.onChange((key): void => {
        if (key.startsWith('tileset.')) {
          this.#artChanged();
        }
      })
    );

    if (this.#observing) {
      return;
    }

    // Started on a page that had drawn the other map: the game's rules start on this one (`setRuleSetMap`). Not where the
    //  page hosts other people, who'd all lose the game with it: it stays on the map it has.
    this.#mapOwed = map3dChoiceWaits() && hosting() === null;

    provideGameHandOver((): boolean => this.#core.waiting.carryOver());

    transportDisposers.push(
      (): void => provideGameHandOver(null),
      transport.receive('handOverGame', ({ data }): void => {
        // With what was raised this turn, so the turn still waits for it on the other side (#2107).
        this.#core.carryRaised(true);

        handOverSave(data, {}, 'SavedGame.could-not-carry-over').catch(
          (error): void => {
            console.error(error);

            this.#core.carryRaised(false);

            this.#core.waiting.carryOverFailed();
          }
        );
      }),
      // A hand-over's save that couldn't be built is said by the page (`WorkerFailures`), and the game goes on. Not the
      //  player's own save failing while the hand-over's is still on its way. The save that passes the game on (#2128)
      //  is offered again, as the game waits on it.
      transport.receive('saveFailed', ({ handOver, passOn }): void => {
        if (handOver === true) {
          this.#core.waiting.carryOverFailed();
        }

        const to = this.#passingOnTo;

        if (passOn === true && to !== null) {
          tell({
            title: plainText('PassOn.title'),
            text: plainText('PassOn.not-saved'),
            answers: [
              {
                label: plainText('PassOn.try-again'),
                does: (): void => this.#saves.passOn(to.name),
              },
            ],
            mustAnswer: true,
            modal: true,
          });
        }
      }),
      // The turn has come of a person who isn't here (#2128): the game as it stands is saved for them, and the page
      //  offers it to be sent on (`bootstrap`).
      transport.receive('passOn', ({ name }): void => {
        this.#passingOnTo = { name };
        this.#saves.passOn(name);
      })
    );
  }

  // The map drawn with the art for its grid as it is now, and what's drawn with it outside the map: the active unit's
  //  panel, and the units open windows show. Art whose units and cities stack the other way from the layers made needs
  //  a new page to stack them as it does: the game is carried over to one, or, where it can't be now, that waits for
  //  the next load, which is said. So does art that changes the art the interface follows (`mapArtChangesInterface`):
  //  the pixel art chosen in place of an imported set, or the other way round, as a theme with other art does.
  #artChanged(): void {
    const interfaceChanges = mapArtChangesInterface(this.#mapArt()),
      redrawn = this.#mapView.redrawArt();

    if (redrawn === 'unchanged' && !interfaceChanges) {
      return;
    }

    if (redrawn !== 'unchanged') {
      this.#screen!.showUnit(this.#unitController!.active());
      // And what windows still open show with it: the unit stack, the production list, a city's units (#1142).
      redrawWindowUnits();
      this.#core.render.schedule();
    }

    if ((redrawn === 'reload' || interfaceChanges) && !handOverGame()) {
      this.#deps.notificationBar.show(t('Game.art-next-load'));
    }
  }

  // Carries the game over to a page that can draw it on the map it starts on, where this one has drawn the other, on the
  //  player's first turn. Not before it's handed over: that lets the player give orders, which would be lost with this
  //  page if the save had been made already.
  #takeUpMap(): void {
    if (this.#mapOwed && map3dChoiceWaits() && handOverGame()) {
      this.#mapOwed = false;
    }
  }

  // The game's keyboard. Registered here, as the handler always
  // was: after `ReloadGuard` and the debug panel's capture-phase
  // hotkeys, so it is the last `keydown` bubble listener on
  // `document`.
  #bindKeyboard(): void {
    const { notificationBar, transport } = this.#deps,
      gameState = this.#gameState,
      mapView = this.#mapView,
      screen = this.#screen!;

    this.#inputController = new InputController({
      data: () => gameState.data(),
      gameMenu: {
        enableCheats: () => this.#gameMenu.enableCheats(),
        findCity: this.#findCity,
        saveGame: () => this.#saves.save(),
      },
      mapView,
      nextTurn: () => screen.nextTurn(),
      nobodys: this.#nobodys,
      notificationBar,
      portal: mapView.portal,
      screen,
      transport,
      unitController: this.#unitController!,
      waiting: () => gameState.waiting(),
    });
  }
}

export default GameSession;
