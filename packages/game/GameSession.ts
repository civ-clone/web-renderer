import { City as CityData, DataPatch } from '@civ-clone/ui-protocol/types';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import pluginArt from '@civ-clone/ui-assets/lib/pluginArt';
import { startUiPackages } from './lib/uiPackages';
import { TransportHandledAction } from '@civ-clone/ui-protocol/Transport';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import openCity from '@civ-clone/ui-city/components/openCity';
import CitiesList from '@civ-clone/ui-hud/components/CitiesList';
import {
  disposeTradeRates,
  setTradeRatesEndingTurn,
  setTradeRatesWaiting,
  tradeRatesAnswered,
  tradeRatesSettling,
} from '@civ-clone/ui-hud/components/Actions/AdjustTradeRates';
import { redrawWindowUnits } from '@civ-clone/ui-hud/components/Unit';
import GameMenu from '@civ-clone/ui-menus/components/GameMenu';
import GameTips from '@civ-clone/ui-menus/components/GameTips';
import { GameMenuItem } from '@civ-clone/ui-menus/components/mapMenus';
import cheatRows from './debug/cheats';
import openFindCity from '@civ-clone/ui-city/components/FindCity';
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
import { autosaveDue } from '@civ-clone/ui-client/lib/browserSaves';
import { isSupportedTopology } from '@civ-clone/ui-map/lib/supportedTopologies';
import NotificationWindow from '@civ-clone/ui-component-window/NotificationWindow';
import Notices from '@civ-clone/ui-hud/components/Notices';
import Notifications, {
  Notification,
} from '@civ-clone/ui-hud/components/Notifications';
import PowerList from '@civ-clone/ui-hud/components/PowerList';
import {
  closeViewWindows,
  openIntelligenceReport,
} from '@civ-clone/ui-reports/components/reports';
import HaltedUnits from '@civ-clone/ui-client/lib/haltedUnits';
import Transport from '@civ-clone/ui-client/Transport';
import unitPanel from '@civ-clone/ui-hud/components/unitPanel';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { endAllProgress } from '@civ-clone/ui-platform/lib/progress';
import Dismissals from '@civ-clone/ui-client/lib/dismissals';
import RaisedActions from '@civ-clone/ui-client/lib/raisedActions';
import { actionKey } from '@civ-clone/ui-client/lib/nextTurnQueue';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import shouldAutoEndTurn from '@civ-clone/ui-client/lib/autoEndTurn';
import { beforeEndTurn } from '@civ-clone/ui-client/lib/endTurn';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import ActiveUnitController from './ActiveUnitController';
import MapRenderer from '@civ-clone/ui-map/MapRenderer';
import { makeMapView, map3dReady } from './lib/map3d';
import useDrawnArt from './lib/drawnArt';
import Hud from './Hud';
import GameState from '@civ-clone/ui-client/game/GameState';
import InputController from './InputController';
import DebugFlags from '@civ-clone/ui-client/debug/DebugFlags';
import DebugPanel from './debug/DebugPanel';
import EventSounds from '@civ-clone/ui-audio/eventSounds';
import { AppElements } from './app/elements';
import { PendingMeeting } from '@civ-clone/ui-hud/components/turnControls';
import NotificationBar from './app/NotificationBar';
import ObserverBar from '@civ-clone/ui-hud/components/ObserverBar';
import {
  forgetUnitActionAnswers,
  unitActionAnswered,
} from '@civ-clone/ui-hud/lib/unitActionPrompts';
import {
  observerCityOpener,
  playerCityOpener,
} from '@civ-clone/ui-hud/lib/cityOpeners';
import { ObserverState } from '@civ-clone/ui-protocol/observer';
import watchedCities from '@civ-clone/ui-hud/lib/watchedCities';
import {
  followMapArt,
  interfaceArt,
  mapArtChangesInterface,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import { mapTileset } from '@civ-clone/ui-assets/lib/tilesets';
import { setCursor, setTilesetSizes } from './app/assets';
import { hideTooltip } from '@civ-clone/ui-component-tooltip/Tooltip';
import startHelpKey from './lib/startHelpKey';
import { returnToMainMenu } from '@civ-clone/ui-client/lib/mainMenu';

// One game, from its first `gameData` (#344): the welcome, the map, the active unit, the panels, the menu, the debug
//  panel and the keyboard, the render pair, the order each update runs in, and the game's receivers.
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
  // The page's elements, looked up once; only the game's are read here.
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
  #hud: Hud | null = null;
  #unitController: ActiveUnitController | null = null;

  // What `start`'s phases share (#869), each made by the phase named beside it and read by the ones after it.
  // Watching, not playing (#607): set as `start` begins.
  #observing: boolean = false;
  // Whether the whole map is being watched (#613), which is nobody's game.
  #nobodys = (): boolean => this.#deps.observer?.()?.view.kind === 'world';
  // The view about to be sent replaces one of a civilization just destroyed (#1854), not one the watcher left.
  #keepNotices: boolean = false;
  #sounds: GameSessionDeps['sounds'];
  // `#rebuild`'s.
  #gameState!: GameState;
  // `#buildInterface`'s.
  #waitingBanner!: HTMLElement;
  // The map the game is shown on (`MapRenderer`): the 2D map, or the 3D map where it's chosen (`lib/map3d.ts`).
  #mapView!: MapRenderer;
  #dismissals!: Dismissals;
  // The player's actions raised since they last ended one, which auto end of turn may wait for (#2088).
  #raisedActions = new RaisedActions();
  #gameMenuItem!: GameMenu;
  #unitDetails!: ReturnType<ReturnType<typeof unitPanel.current>>;
  // The frame a redraw is waiting for, if any: `#scheduleRender` asks for one, and `#render`, a turn starting and
  //  the session's end each give it up.
  #renderFrame: number | null = null;
  #firstRender: boolean = true;
  // Whether an End Turn is on its way, sent by hand or by auto end of turn, until the worker answers it. The patch
  //  that answers it comes before `turnEnded`, and still has End Turn as the only thing left, so without this auto
  //  end of turn would send a second one, which could end the next turn before it started (#151).
  #endTurnSent: boolean = false;
  // `#followUpdates`'s.
  #turnShown: number = 0;
  // The first turn handed over is saved only for a new game (#653): see `autosaveDue`.
  #firstTurnStarted: boolean = true;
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
    this.#hud?.nextTurn()?.meeting(meeting);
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
    const { observer = (): ObserverState | null => null, sounds: gameSounds } =
      this.#deps;

    // Watching, not playing (#607): no welcome, nothing to lose on leaving, and a bar to choose the view and the pace.
    this.#observing = observer() !== null;
    this.#sounds = this.#observing ? undefined : gameSounds;

    performance.mark('civ:game-data-received');

    try {
      this.#rebuild(objectMap);

      // What the game's UI packages bring to the page (#1823), before anything is drawn or built from it.
      startUiPackages(this.#gameState.data().uiPackages, this.#scope);

      if (!this.#canBeDrawn()) {
        return;
      }

      this.#followMapArt();
      this.#begin();
      this.#welcome();
      this.#helpAsItsPlayed();
      this.#buildInterface(observer);

      this.#debugPanel = this.#buildDebugPanel();

      window.addEventListener('pagehide', this.#pageHidden);
      this.#noteEndTurnSent();
      this.#stopRenderingOnTearDown();
      this.#followUpdates();
      this.#receiveGame();
      this.#showObserverBar(observer);
      this.#receiveDiplomatReports();
      this.#followArt();
      this.#bindKeyboard();

      // The game is here, whenever it's first drawn: a watched one waits for its first turn to end, with a pause
      //  that has to be within reach until then (#1715).
      endAllProgress();
    } catch (e) {
      console.error(e);

      // Whatever there is of the game can at least be reached, rather than left under the loading bar (#1715).
      endAllProgress();
    }
  }

  #turn(): number {
    return Number(this.#gameState.data()?.turn?.value ?? 0);
  }

  // The game's data, rebuilt from the map as it arrived.
  #rebuild(objectMap: ObjectMap): void {
    // The first rebuild, which everything below that needs the
    // player is built from; each update goes on refilling it.
    this.#gameState = new GameState(objectMap, {
      tiles: {
        queueTile: (tile): void => this.#mapView.queueTile(tile),
        setTiles: (tiles, changed): void =>
          this.#mapView.world.setTiles(tiles, changed),
      },
    });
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
      guardLeaving();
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

  // The welcome window, for a new game.
  #welcome(): void {
    const gameState = this.#gameState,
      sounds = this.#sounds;

    // Only for a new game: "you have risen" is an introduction, and a
    // loaded game has already had one. A watched game is nobody's to be welcomed to.
    if (this.#deps.pendingSave === null && !this.#observing) {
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
            ? ''
            : `<p>${t(startHelpKey(startHelp), {
                advances: startHelp.advances.map(advanceName),
              })}</p>`,
        welcome = new NotificationWindow(
          'Welcome',
          s(
            `<div class="welcome">
<p>${t('Welcome.you-have-risen', {
              player: gameState.data().player,
            })}</p>
<p>${t('Welcome.your-people-have-knowledge-of', {
              advances: [
                'Irrigation',
                'Mining',
                'Roads',
                ...gameState
                  .data()
                  .player.research.complete.map((advance) =>
                    advanceName(advance._)
                  ),
              ],
            })}</p>${helped}
</div>`
          )
        );

      // The civilization's own theme, as Civ1 plays it over the welcome, faded as it closes (#126).
      sounds?.newGame();
      welcome.on('close', () => sounds?.welcomeClosed());
    }
  }

  // What the player sees and uses: the map, the active unit's panel, the sidebar's lists, the HUD and the game menu.
  #buildInterface(observer: () => ObserverState | null): void {
    const {
        elements: {
          actionArea,
          secondaryActionArea,
          unitActionArea,
          gameMenu,
          gameArea,
          mapWrapper,
          mapPortal,
          gameInfo,
          playerInfo,
          minimapCanvas,
          unitInfo,
          citiesList: citiesListElement,
          powerList: powerListElement,
        },
        transport,
        notices,
        haltedUnits,
        cheatsEnabled,
        transportDisposers,
      } = this.#deps,
      gameState = this.#gameState,
      observing = this.#observing;

    gameArea.classList.add('active');

    mapPortal.width = (mapPortal.parentElement as HTMLElement).offsetWidth;
    mapPortal.height = (mapPortal.parentElement as HTMLElement).offsetHeight;

    // Always in the document and emptied rather than hidden, so that
    // setting the text is announced: it explains why the controls
    // have stopped responding.
    const waitingBanner = s(
      `<div class="waiting" role="status" aria-live="polite"></div>`
    );

    this.#waitingBanner = waitingBanner;

    mapWrapper.append(waitingBanner);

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
          : playerCityOpener(),
        // The sidebar's sections float over the map (#697).
        coveredBy: Array.from(
          document.querySelectorAll<HTMLElement>('#sidebar > .sidebar-section')
        ),
        mapPortal,
        minimapCanvas,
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
          this.#unitDetails.update(this.#unitController!.active());
          redrawWindowUnits();
          this.#scheduleRender();
        }
      });

    this.#deps.transportDisposers.push(pluginArt.onChange(redrawPluginArt));

    if (pluginArt.entries().length > 0) {
      redrawPluginArt();
    }

    const { portal, world } = mapView,
      // The active unit and its actions, as the interface shows them (#860): kept for the game, redrawing only what
      //  has changed.
      unitDetails = unitPanel.current()(
        { unitInfo, unitActionArea },
        {
          portal,
          transport,
          // As the map's stack window does: nothing while waiting for the turn.
          setActiveUnit: (unit): void => {
            if (gameState.waiting()) {
              return;
            }

            unitController.set(unit);
          },
          unitAction: (unitId, unitAction, choice): void =>
            void unitController.act(unitId, unitAction, choice),
        }
      ),
      // The sidebar's cities (#700), following them through `dataChanges`, and power (#701, #708), told the turn by the HUD.
      citiesList = citiesListElement
        ? new CitiesList(
            citiesListElement,
            gameState.data().player,
            portal,
            undefined,
            (player) => watchedCities(player, observer())
          )
        : null,
      powerList = powerListElement
        ? new PowerList(powerListElement, transport)
        : null,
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
        pickTile: (accept, onPick, prompt): void =>
          mapView.pickTile(accept, onPick, prompt),
        endPickTile: (): void => mapView.endPicking(),
        portal,
        scheduleRender: (): void => this.#scheduleRender(),
        showUnitDetails: (unit): void => {
          // With no unit active, its section goes rather than standing empty over the map (#697). Shown before the
          //  card is drawn, so the card can measure itself (#743).
          const section = unitInfo.closest<HTMLElement>('.sidebar-section');

          if (section) {
            section.hidden = unit === null;
          }

          unitDetails.update(unit);

          // Its unit is checked against the map next: the section's new size first (#697).
          mapView.measureCovered();
        },
        transport,
        world,
      }),
      // The notifications dismissed this turn (#416): the HUD leaves them out, and auto end turn looks past them.
      dismissals = new Dismissals();

    this.#dismissals = dismissals;

    const hud = new Hud({
        actionArea,
        changed: (): void => {
          this.#scheduleRender();
          this.#autoEndTurn();
        },
        dismissals,
        turn: (): number => Number(gameState.data().turn?.value ?? 0),
        centreActiveUnit: (): void => {
          const unit = unitController.active();

          if (unit !== null) {
            mapView.centre(unit.tile);
          }
        },
        gameArea,
        gameInfo,
        notices,
        playerInfo,
        portal,
        power: powerList,
        secondaryActionArea,
        transport,
        unitActions: unitDetails,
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
      gameMenuItem = new GameMenu(
        gameMenu,
        // `data` is replaced on a full rebuild, so this always
        // resolves to the current player rather than the turn-0
        // snapshot.
        () => gameState.data().player,
        // Same reason: the turn a save is named after is the turn it
        // was taken on.
        (): number => this.#turn(),
        () => Number(gameState.data()?.year?.value ?? 0),
        portal,
        transport,
        cheatsEnabled,
        findCity,
        // The cheat items (#863): the debug code's, as the menu can't reach the game's.
        (): GameMenuItem[] => cheatRows(portal, transport),
        this.#nobodys
      );

    this.#gameMenuItem = gameMenuItem;
    this.#unitDetails = unitDetails;

    this.#unitController = unitController;
    this.#hud = hud;

    transportDisposers.push((): void => unitDetails.dispose());

    if (citiesList) {
      transportDisposers.push((): void => citiesList.dispose());
    }

    gameMenuItem.build();

    // This needs wrapping.
    // let lastTurn = 1,
    //   clearNextTurn = false;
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

    const endTurnListener = (): void => {
      this.#endTurnSent = true;
      // The trade rates window holds its changes until End Turn is answered (#1169).
      setTradeRatesEndingTurn(true);
    };

    document.addEventListener('endturn', endTurnListener);
    transportDisposers.push((): void =>
      document.removeEventListener('endturn', endTurnListener)
    );

    // The trade rates window holds the turn while it's open (#1058): closed untouched, nothing comes back from the
    //  engine to look again, so its close does.
    const tradeRatesClosed = (): void => this.#autoEndTurn();

    document.addEventListener('traderatesclosed', tradeRatesClosed);
    transportDisposers.push((): void => {
      document.removeEventListener('traderatesclosed', tradeRatesClosed);
      disposeTradeRates();
    });
  }

  // After each update, and when a notification is dismissed (#416): ends the turn if there's nothing left to do.
  #autoEndTurn(): void {
    const { transport } = this.#deps,
      gameState = this.#gameState,
      dismissals = this.#dismissals,
      data = gameState.data();

    if (
      !this.#disposed &&
      !this.#endTurnSent &&
      // Not while the trade rates are being tried out, or their answer is on its way: moving them can clear the disorder
      //  that held the turn, and the figures until the answer are from before them (#1058).
      !tradeRatesSettling() &&
      shouldAutoEndTurn(
        data.player,
        options,
        gameState.waiting(),
        (action) =>
          dismissals.has(actionKey(action), Number(data.turn?.value ?? 0)),
        (action) => this.#raisedActions.has(action)
      )
    ) {
      this.#endTurnSent = true;

      // Not `endTurn()`: a turn nobody played should not clear the notices waiting to be read. But whatever is open
      //  settles first, as it does for the player's own End Turn.
      beforeEndTurn();

      transport.send('action', {
        name: 'EndTurn',
      });

      setTradeRatesEndingTurn(true);
    }
  }

  // The display work — the windows watching `dataChanges`, `hud`'s
  // panels, the active unit and the full `portal` composite — reads only
  // the latest `data`/`activeUnit`, so it is safe to run at most once per
  // animation frame however many patch flushes arrive.
  #render(): void {
    const gameState = this.#gameState,
      hud = this.#hud!,
      unitController = this.#unitController!;

    if (this.#firstRender) {
      this.#firstRender = false;

      performance.mark('civ:first-render');

      // The game is here: nothing more is waited for (#1715).
      endAllProgress();
    }

    dataChanges.notify(gameState.data());

    hud.build(gameState.data(), unitController.active(), gameState.waiting());

    unitController.render(unitController.active());

    this.#mapView.flush();
  }

  #scheduleRender(): void {
    // Not for a game taken down: a window of its own closing afterwards (an arrival's) mustn't draw it again.
    if (this.#disposed || this.#renderFrame !== null) {
      return;
    }

    this.#renderFrame = requestAnimationFrame(() => {
      this.#renderFrame = null;

      this.#render();
    });
  }

  // A render still waiting for its frame is dropped as the game is taken down.
  #stopRenderingOnTearDown(): void {
    this.#deps.transportDisposers.push(() => {
      if (this.#renderFrame !== null) {
        cancelAnimationFrame(this.#renderFrame);

        this.#renderFrame = null;
      }
    });
  }

  // What follows each rebuild of the game's data, and the first run of it, on the data as it arrived.
  #followUpdates(): void {
    const { notices, transportDisposers } = this.#deps,
      gameState = this.#gameState,
      mapView = this.#mapView,
      unitController = this.#unitController!,
      observing = this.#observing;

    // Runs synchronously on every patch during the player's turn, in
    // this order, after `gameState` has rebuilt the data, pruned the
    // map and set the world's tiles. All state the input handlers
    // read synchronously (`unitController`'s active unit, queue and
    // last unit, the map's active-unit pointers) must stay
    // here — deferring any of it (tried 2026-07-02) left `activeUnit`
    // stale for ~1 frame and broke consecutive moves of multi-move
    // units. Only `render()` is coalesced to one run per frame.
    // A watcher's notices are the turn's, as a player's are, but no End Turn clears them (#607): a new turn in the
    //  rebuilt data rolls them, before the render that would show them, and the last turn's stay while the game is
    //  paused between turns.
    this.#turnShown = this.#turn();

    gameState.onUpdated((): void => {
      if (observing && this.#turn() !== this.#turnShown) {
        this.#turnShown = this.#turn();

        notices.rollTurn();
      }

      mapView.releaseTiles();

      unitController.next(gameState.data().player.actions, gameState.waiting());
      this.#raisedActions.update(
        gameState.data().player.actions,
        this.#turn(),
        gameState.waiting()
      );

      this.#scheduleRender();

      this.#tips?.update(
        gameState.data().player,
        unitController.active(),
        this.#turn()
      );

      // Keys kept while the unit's orders were on their way. Those kept
      // behind a move or another order wait for its `actionHandled`
      // (#326, #543).
      unitController.drain();

      this.#autoEndTurn();
    });

    // Not a full rebuild: `data` was built from this map above and
    // nothing has changed in it since, so the incremental rebuild
    // finds nothing to fill. The rest (the turn, the prune check, the
    // actions) still runs.
    gameState.update();

    transportDisposers.push((): void => gameState.dispose());
  }

  // What the worker sends during the game, in the order they have always been registered: the larger ones each to
  //  a handler of its own below, the few-line ones here.
  #receiveGame(): void {
    const { transport, transportDisposers } = this.#deps;

    transportDisposers.push(
      transport.receive('gameData', (rawData): void =>
        this.#gameDataReceived(rawData)
      )
    );

    // The move drawn before its answer (#326), or any other order
    // (#543), settled by its own acknowledgement.
    transportDisposers.push(
      transport.receive('actionHandled', (action): void =>
        this.#actionHandled(action)
      )
    );

    // Whose turn it is, for the Next Turn button while waiting (#702): the notice the line along the top of the page
    //  shows (#588), which names only a civilization the player has met.
    transportDisposers.push(
      transport.receive('notification', (notice): void => {
        if (typeof notice !== 'string') {
          this.#hud!.nextTurn()?.waitingFor(notice);
        }
      })
    );

    transportDisposers.push(
      transport.receive('turnEnded', (): void => this.#turnEnded())
    );

    transportDisposers.push(
      transport.receive('turnStarted', (): void => this.#turnStarted())
    );

    transportDisposers.push(
      transport.receive('gameDataPatch', (data: DataPatch[]) => {
        this.#unitController!.dataReceived();

        // Rebuilt now, or once a frame while waiting for the turn.
        this.#gameState.applyPatches(data);
      })
    );

    transportDisposers.push(
      transport.receive('gameNotification', (notification): void =>
        this.#gameNotification(notification)
      )
    );

    transportDisposers.push(
      transport.receive('battle', (battle): void =>
        this.#sounds?.battle(battle)
      )
    );

    // A move or a battle as it happens, for the map (docs/3d-renderer.md §8). One that comes before the map is made is
    //  shown by the game data the map is made from.
    transportDisposers.push(
      transport.receive('mapEvent', (event): void =>
        this.#mapView?.mapEvent(event)
      )
    );

    transportDisposers.push(
      transport.receive('unitHalted', (halt): void => {
        this.#deps.haltedUnits.add(halt);

        if (!this.#gameState.waiting()) {
          this.#gameState.update();
        }
      })
    );
  }

  #gameDataReceived(rawData: ObjectMap): void {
    const { transport, notices } = this.#deps,
      gameState = this.#gameState,
      mapView = this.#mapView;

    this.#unitController!.dataReceived();

    gameState.replace(rawData);

    // A whole new game's data, as an observer's change of view sends (#613): every square is drawn again, since
    //  what was unknown may now be known, which no patch has said, and the notices were the old view's.
    //  Not when a civilization watched was destroyed: the news of that is what the watcher needs to see (#1854).
    if (this.#observing && !this.#keepNotices) {
      notices.clear();
    }

    this.#keepNotices = false;

    gameState
      .data()
      .player.world.tiles.forEach((tile) => mapView.queueTile(tile));
    mapView.releaseTiles();
    this.#scheduleRender();
  }

  #actionHandled(action: TransportHandledAction): void {
    // Answered: the turn ends (`turnEnded` follows at once), or it goes on, as when talks are open (#491), and End
    //  Turn may be sent again.
    if (action.name === 'EndTurn') {
      this.#endTurnSent = false;
      // Refused, the trade rates window sends what it held. Accepted, `turnEnded` follows at once, and what it held is
      //  dropped with the turn rather than sent after it (#1169).
      if (action.turnEnded !== true) {
        setTradeRatesEndingTurn(false);
      }
    }

    // The last trade rates answered, their patch already in: the turn may be ended on the figures they give (#1058).
    if (
      action.name === 'AdjustTradeRates' &&
      tradeRatesAnswered() &&
      !tradeRatesSettling()
    ) {
      this.#autoEndTurn();
    }

    this.#unitController!.actionHandled(action);

    // A unit action's own window waiting for this, to open again from what the unit can do now (plugin-promotions#4).
    if (action.id !== undefined && action.unitAction !== undefined) {
      unitActionAnswered(
        action,
        this.#gameState
          .data()
          .player.units.find((unit) => unit.id === action.id) ?? null
      );
    }
  }

  #turnEnded(): void {
    this.#gameState.setWaiting(true);
    // An action's window waiting for its answer has had all it will get this turn.
    forgetUnitActionAnswers();
    // The game takes no actions until the turn comes back: an open trade rates window can't change the rates (#1058).
    setTradeRatesWaiting(true);
    this.#mapView.setWaiting(true);
    this.#waitingBanner.textContent = t(
      this.#observing ? 'Observer.watching' : 'Game.waiting'
    );

    this.#gameState.update();
  }

  #turnStarted(): void {
    // Nor any sent between turns, which the worker wasn't listening for.
    forgetUnitActionAnswers();

    const { pendingSave } = this.#deps,
      gameState = this.#gameState,
      mapView = this.#mapView,
      observing = this.#observing;

    // A new turn: an End Turn sent before it was handed over is never answered, as the worker wasn't listening
    //  (#151).
    this.#endTurnSent = false;

    // End Turn answered or not, the turn is a new one: what the trade rates window held for the old one goes with it.
    setTradeRatesWaiting(false);

    // Nor is any unit's order sent while waiting: the keys are free for the new turn (#543).
    this.#unitController!.turnStarted();

    // Drops the rebuild deferred while waiting: this one replaces
    // it.
    gameState.setWaiting(false);
    mapView.setWaiting(false);
    this.#waitingBanner.textContent = '';
    this.#hud!.nextTurn()?.turnStarted();
    this.#hud!.nextTurn()?.waitingFor(null);

    gameState.update();

    // Kept in the browser (#653), now that the worker has nothing to do until the player does something. Never
    //  for a game being watched: nobody's turn here is handed over.
    const autosave = observing
      ? null
      : autosaveDue(this.#turn(), options.get('autosave', '5'), {
          firstOfSession: this.#firstTurnStarted,
          newGame: pendingSave === null,
        });

    if (autosave !== null) {
      this.#gameMenuItem.autosave(autosave);
    }

    // A new game opens on the player's start, not wherever that happens to be in view from the map's corner
    //  (#705). A loaded one opens on the player's first city, or their first unit if they have no city (#826): the
    //  map's corner is often unexplored, and black. A unit waiting for orders elsewhere is then brought into view
    //  as usual. One being watched stays as it is.
    const { player } = gameState.data(),
      start =
        this.#firstTurnStarted && !observing
          ? (pendingSave === null ? undefined : player.cities[0]?.tile) ??
            player.units[0]?.tile
          : undefined;

    if (start) {
      mapView.centre(start);
    }

    this.#firstTurnStarted = false;

    // Now rather than next frame: the turn's messages follow
    // straight away, and should open over the new turn, not the
    // last one.
    if (this.#renderFrame !== null) {
      cancelAnimationFrame(this.#renderFrame);

      this.#renderFrame = null;
    }

    this.#render();
  }

  #gameNotification(notification: Notification): void {
    const { notifications, notices } = this.#deps;

    if (!notification.bubble) {
      notifications.receive(notification);
    } else {
      notices.add(notification);
      this.#sounds?.noticeAdded(notification);

      this.#scheduleRender();
    }

    // After the notice it's about, which is read first (#1295).
    this.#tips?.notification(notification.key, this.#gameState.data().player);
  }

  // The observer's bar (#607), redrawn as the worker's `observer` state changes: a new view's `gameData` follows,
  //  and replaces the game's data as a load does.
  #showObserverBar(observer: () => ObserverState | null): void {
    const {
      elements: { citiesList, mapWrapper, playerInfo },
      transport,
      transportDisposers,
    } = this.#deps;

    if (this.#observing) {
      const observerBar = new ObserverBar(mapWrapper, transport, observer()!),
        citiesSection = citiesList?.closest<HTMLElement>('.sidebar-section'),
        // The whole map is nobody's game (#613): the player's panel would show whoever shapes the payload, and the
        //  cities nobody's (#2022).
        showPlayer = ({ view }: ObserverState): void => {
          const nobody = view.kind === 'world';

          playerInfo.hidden = nobody;

          if (citiesSection) {
            citiesSection.hidden = nobody;
            this.#mapView.measureCovered();
          }
        };
      let { view } = observer()!;

      showPlayer(observer()!);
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

          observerBar.update(state);
          showPlayer(state);
        }),
        // The page's own from the next game on.
        (): void => {
          playerInfo.hidden = false;

          if (citiesSection) {
            citiesSection.hidden = false;
          }
        }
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
          void openIntelligenceReport(transport, civilization)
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

    let handingOver = false;

    // The game as it was before the hand-over: playable again.
    const handedBack = (): void => {
      if (!handingOver) {
        return;
      }

      handingOver = false;

      this.#gameState.setWaiting(false);
      this.#mapView.setWaiting(false);
      setTradeRatesWaiting(false, false);
      this.#waitingBanner.textContent = '';

      this.#gameState.update();
    };

    provideGameHandOver((): boolean => {
      if (handingOver || this.#endTurnSent || this.#gameState.waiting()) {
        return false;
      }

      handingOver = true;

      this.#gameState.setWaiting(true);
      this.#mapView.setWaiting(true);
      // Rates changed now would be lost with the game carried over (#1058).
      setTradeRatesWaiting(true, false);
      this.#waitingBanner.textContent = t('Game.carrying-over');

      transport.send('save', {
        name: 'hand-over',
        handOver: true,
      });

      return true;
    });

    transportDisposers.push(
      (): void => provideGameHandOver(null),
      transport.receive('handOverGame', ({ data }): void => {
        handOverSave(data, {}, 'SavedGame.could-not-carry-over').catch(
          (error): void => {
            console.error(error);

            handedBack();
          }
        );
      }),
      // A hand-over's save that couldn't be built is said by the page (`WorkerFailures`), and the game goes on. Not the
      //  player's own save failing while the hand-over's is still on its way.
      transport.receive('saveFailed', ({ handOver }): void => {
        if (handOver === true) {
          handedBack();
        }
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
      this.#unitDetails.update(this.#unitController!.active());
      // And what windows still open show with it: the unit stack, the production list, a city's units (#1142).
      redrawWindowUnits();
      this.#scheduleRender();
    }

    if ((redrawn === 'reload' || interfaceChanges) && !handOverGame()) {
      this.#deps.notificationBar.show(t('Game.art-next-load'));
    }
  }

  // The game's keyboard. Registered here, as the handler always
  // was: after `ReloadGuard` and the debug panel's capture-phase
  // hotkeys, so it is the last `keydown` bubble listener on
  // `document`.
  #bindKeyboard(): void {
    const {
        elements: { actionArea },
        notificationBar,
        transport,
      } = this.#deps,
      gameState = this.#gameState,
      mapView = this.#mapView,
      hud = this.#hud!;

    this.#inputController = new InputController({
      actionArea,
      data: () => gameState.data(),
      gameMenu: this.#gameMenuItem,
      mapView,
      nextTurn: () => hud.nextTurn(),
      nobodys: this.#nobodys,
      notificationBar,
      portal: mapView.portal,
      transport,
      unitController: this.#unitController!,
      waiting: () => gameState.waiting(),
    });
  }
}

export default GameSession;
