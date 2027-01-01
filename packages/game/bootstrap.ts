import { t } from 'i18next';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import GameSession from './GameSession';
import openGameOver, {
  EndedAway,
  openScenarioRefused,
} from '@civ-clone/ui-client/lib/gameOver';
import openChapterEnding from '@civ-clone/ui-client/lib/chapterEnding';
import refusedScenario from './lib/refusedScenario';
import { forgetCivilopedia } from '@civ-clone/ui-client/lib/civilopedia';
import { forgetGameLacks } from '@civ-clone/ui-client/lib/gameLacks';
import { ObserverState } from '@civ-clone/ui-protocol/observer';
import titleScreen from '@civ-clone/ui-menus/components/titleScreen';
import { provideImportFinisher } from '@civ-clone/ui-menus/components/ImportAssetsWindow';
import {
  PendingLoad,
  loadSave,
  handOverLoad,
  downloadFile,
  saveFile,
  discardPendingSave,
  provideSaveLoader,
  readPendingSave,
} from '@civ-clone/ui-menus/lib/savedGame';
import menuWorld, { MenuWorker } from './lib/menuWorld';
import { followEnding } from '@civ-clone/ui-client/lib/endedGames';
import { seeHandovers } from '@civ-clone/ui-client/lib/handovers';
import { keepSave } from '@civ-clone/ui-client/lib/browserSaves';
import askToRepair from '@civ-clone/ui-menus/components/repairSave';
import {
  keepRaisedFor,
  offerToFix,
  reopening,
  repairedSave,
} from './lib/savedLoads';
import {
  pageLeft,
  provideMainMenuReturn,
  returnToMainMenu,
  whileOpen,
} from '@civ-clone/ui-client/lib/mainMenu';
import { isReplaceable } from '@civ-clone/ui-client/ReplaceableTransport';
import { closeAllWindows } from '@civ-clone/ui-component-window/Window';
import { Opened, closeOpened } from '@civ-clone/ui-platform/lib/opened';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { tell } from '@civ-clone/ui-client/lib/messages';
import offerPassOn, { PassingOnTo, askPlayFor } from './lib/passOn';
import { stopGuarding } from '@civ-clone/ui-component-window/leaveGuard';
import Notices from '@civ-clone/ui-client/game/Notices';
import Notifications from '@civ-clone/ui-hud/components/Notifications';
import HaltedUnits from '@civ-clone/ui-client/lib/haltedUnits';
import Transport from '@civ-clone/ui-client/Transport';
import DebugFlags from '@civ-clone/ui-client/debug/DebugFlags';
import DebugPanel from './debug/DebugPanel';
import parseBooleanParam from '@civ-clone/ui-client/lib/parseBooleanParam';
import appElements from './app/elements';
import initI18n from './app/i18n';
import { watchYieldMarks } from '@civ-clone/ui-city/components/lib/yieldText';
import { setCursor, setTilesetSizes } from './app/assets';
import installPacks from '@civ-clone/ui-assets/lib/installPacks';
import prepareMapArt, {
  prepareSavedMapArt,
} from '@civ-clone/ui-menus/lib/mapArt';
import { provideStartPreparation } from '@civ-clone/ui-client/lib/startPreparation';
import { prepareMap3D } from './lib/map3d';
import {
  map3dChoiceWaits,
  setRuleSetMap,
} from '@civ-clone/ui-client/lib/map3dChoice';
import useDrawnArt from './lib/drawnArt';
import { showLoading } from './app/loadingIndicator';
import {
  beginProgress,
  endAllProgress,
} from '@civ-clone/ui-platform/lib/progress';
import setOptionDefaults from './app/options';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import {
  applyColourScheme,
  applyUiTheme,
  currentUiTheme,
  uiThemeArt,
  uiThemeFrom,
} from '@civ-clone/ui-widgets/lib/theme';
import {
  followMapArt,
  interfaceArt,
  provideInterfaceArt,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import {
  applyInterface,
  currentInterface,
  interfaceChoiceWaits,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import {
  setMapGrid,
  setRuleSetTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import { allowLeaving } from '@civ-clone/ui-component-window/leaveGuard';
import { installGlyphs } from '@civ-clone/ui-platform/lib/glyphs';
import ReloadGuard from './app/ReloadGuard';
import NotificationBar from './app/NotificationBar';
import ChoiceHandler from '@civ-clone/ui-client/game/ChoiceHandler';
import WorkerFailures from './app/WorkerFailures';
import music from './app/music';
import { SaveArtMissing } from '@civ-clone/ui-menus/lib/pluginSets';
import showStartFailure from './app/startFailure';
import EventSounds from '@civ-clone/ui-audio/eventSounds';

// TODO: !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
//  ! Break this down and use a front-end framework? !
//  !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!

// An error's message, for saying: anything thrown, `Error` or not.
const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

// The page's own markup for the menu and the game, as `index.html` has it: a copy, kept from before anything is drawn
//  into it, is what each game after the first is drawn into (#673).
const MENU = '#mainmenu',
  GAME = '#game';

export class Renderer {
  #transport: Transport;
  #queryParams = new URLSearchParams(window.location.search);
  #debugFlags!: DebugFlags;
  // Once a game is running, F5 is a leader-screen shortcut (TradeReport), not a reload; only Ctrl/Cmd+R stays a reload
  //  from that point on. Until the game is left for the menu again.
  #gameStarted = false;
  // What listens for the game now open, or the menu before it: the page's receivers first, then the game's, which the
  //  game adds. Run when the game is left.
  #disposers: Array<() => void> = [];
  // Made once the game data, and the map it draws on, have arrived.
  #session: GameSession | null = null;
  // The menu's and the game's markup, untouched: see `MENU`.
  #pristine: { menu: Node | null; game: Node | null } | null = null;
  // On its way back to the menu: asked twice (a key held on the button), it goes once.
  #returning = false;
  // The art the interface is drawn with on this page (#1063): a theme chosen since with other art waits for a new one.
  #art: string[] = [];

  // The page of a player whose game is in somebody else's page (#162): there is no menu, as nothing is started from
  //  here, and the game arrives when its host starts one.
  #guest: boolean;

  // A worker for the game behind the menu (`menuWorld`), where the page can make one.
  #menuWorker: MenuWorker | null;

  constructor(
    transport: Transport,
    {
      guest = false,
      menuWorker = null,
    }: { guest?: boolean; menuWorker?: MenuWorker | null } = {}
  ) {
    this.#transport = transport;
    this.#guest = guest;
    this.#menuWorker = menuWorker;
  }

  // Whatever stops the game starting is said, not only logged (#850): the page would otherwise stay blank.
  async init(): Promise<void> {
    try {
      await this.#start();
    } catch (error) {
      console.error(error);
      showStartFailure(error);
    }
  }

  async #start(): Promise<void> {
    const transport = this.#transport,
      queryParams = this.#queryParams;

    // The options first, and the look from them before anything is drawn, so nothing shows in the wrong colours
    //  first (#736, #706).
    setOptionDefaults();
    // The interface (#735), before any window is made: `Window` reads it (#738). Then its theme, unless the player has
    //  chosen one (#824).
    applyInterface(queryParams.get('interface'), options.get('interface'));
    applyUiTheme(
      uiThemeFrom(
        queryParams.get('theme'),
        options.get('uiTheme'),
        currentInterface().theme
      )
    );
    // The interface's art is the theme's (#1063), as it is now: what's drawn with it stays drawn, so a theme chosen with
    //  other art changes it at the next load.
    const art = (this.#art = uiThemeArt(currentUiTheme()));

    provideInterfaceArt(() => art);
    applyColourScheme(options.get('colourScheme', 'system'));
    // The interface's glyphs, for every `glyph()` to refer to (#741).
    installGlyphs();

    const debugFlags = (this.#debugFlags = new DebugFlags(
      parseBooleanParam(queryParams.get('debug'), false)
    ));

    // What's waited for from here on is said in a loading bar (#1715): art fetched, a game loaded, a world built.
    showLoading();

    // Every sprite of the tilesets there are, decoded before anything is drawn from them (#730), and the ones whose
    //  sprites have all been imported installed, so their grids are offered (#97). A hosted set's sheet is fetched now
    //  only when the interface draws from it; a game's map's, as that game starts or loads (#1063).
    await installPacks();

    // The art the map is drawn with, and the 3D map if it's chosen (`lib/map3d.ts`), both before the game
    //  starts.
    provideStartPreparation(async (topologyId: string): Promise<boolean> => {
      if (!(await prepareMapArt(topologyId))) {
        return false;
      }

      await prepareMap3D();

      return true;
    });
    // Then the interface's art, settled from the sets installed (#1063): its sizes and cursor, and every icon after.
    setTilesetSizes(interfaceArt());
    await setCursor();
    await initI18n();
    // A yield a translation marks has its icon drawn before its word wherever the text is put on the page (#1995).
    watchYieldMarks(document.body);
    // Silent without an ASOUND.CVL; with one, waits for the player's first key or click (#126).
    await music.init();

    new ReloadGuard(() => this.#gameStarted);

    DebugPanel.automateLocalPlayer(debugFlags, transport);

    // The way back to the menu from a game without a new page (#673), where the worker can be started again: Quit, a
    //  game's ending, a game that can't be drawn. And a save chosen to load, from the menu or from a game, loaded the
    //  same way. Anywhere else each stays a reload.
    if (isReplaceable(transport)) {
      provideMainMenuReturn((): void => this.#reopenQuietly(null));
      provideSaveLoader((load): Promise<void> => this.#reopen(load));
      // And what an import wrote is put to use the same way: read again as it was when the page started, then the
      //  menu drawn again with it. Imports are only made from the menu, so there's no game to leave.
      provideImportFinisher(async (): Promise<void> => {
        await installPacks();
        // An ASOUND.CVL that came with it is there to be played: where another was playing, the music starts over
        //  with this one.
        await music.init();

        this.#reopenQuietly(null);
      });
    }

    await this.#open(await readPendingSave(), true);
  }

  // `#reopen`, for whoever has nothing to do where it can't: it has said so itself.
  #reopenQuietly(load: PendingLoad | null, handedOver: boolean = false): void {
    this.#reopen(load, handedOver).catch((): void => {});
  }

  // Leaves the game, or a start that stopped, for the main menu, or for the save given, on this page (#673). After
  //  whatever asked has returned: a game that can't be drawn asks from inside the worker's own message, which the
  //  transport is still handing out.
  //  Settles once it is under way, or rejects where it isn't and won't be, which has been said where there is anything
  //  to say.
  async #reopen(
    load: PendingLoad | null,
    handedOver: boolean = false
  ): Promise<void> {
    if (this.#returning) {
      throw new Error('The game is already being left.');
    }

    this.#returning = true;

    // The menu's next game starts on the page's usual map, whatever the one being left started on: a page that has drawn
    //  the other is no use to it, so it's replaced now, rather than that game carried over as it starts.
    if (load === null) {
      setRuleSetMap(null);
    }

    // An interface, or a theme with other art, chosen during the game has been waiting for the next load, which is
    //  this one: it takes a new page, as it always has, with the save handed over to it as before.
    const how = reopening(load, handedOver, this.#needsNewPage());

    if (how === 'reload') {
      allowLeaving();
      window.location.reload();

      return;
    }

    // `hand-over` is only for a save (`reopening`).
    if (how === 'hand-over' && load !== null) {
      // Said, and the page left as it is, still asking before it's left, when the save can't be handed over.
      return handOverLoad(load).catch((error: unknown): never => {
        this.#returning = false;

        throw error;
      });
    }

    queueMicrotask((): void => {
      this.#close();
      this.#returning = false;

      void this.#open(load, handedOver);
    });
  }

  // Whether what the player has chosen since the page started can only be drawn by a new page: another interface, whose
  //  windows and slots are fixed as the page starts (#738), a theme drawing with other interface art (#1063), or the
  //  other map (`map3dHere`).
  #needsNewPage(): boolean {
    return (
      interfaceChoiceWaits() ||
      map3dChoiceWaits() ||
      uiThemeArt(currentUiTheme()).join() !== this.#art.join()
    );
  }

  // Takes down the game and everything the page set up for it, and leaves the page as it was before the menu was
  //  first drawn, with a new worker: one worker plays one game, as it plays one set of plugins (#668).
  #close(): void {
    const session = this.#session,
      transport = this.#transport,
      // Each step on its own: a reload couldn't fail part of the way, and one step that throws here mustn't leave the
      //  page with no menu and the old worker still playing.
      attempt = (step: () => void): void => {
        try {
          step();
        } catch (error) {
          console.error(error);
        }
      };

    this.#session = null;
    this.#gameStarted = false;

    // Whatever was still being readied for what was open is no longer wanted.
    pageLeft();
    // Nor waited for: the loading bar (#1715) goes with it.
    endAllProgress();

    // The game's own first, which runs the disposers too; then whatever is left, where there was no game yet.
    attempt((): void => session?.dispose());
    this.#disposers.splice(0).forEach(attempt);

    // Its windows would stand over the menu, and what told of a start that stopped.
    attempt(closeAllWindows);
    // And what an interface opened that isn't one of those.
    attempt(closeOpened);
    attempt((): void =>
      document
        .querySelectorAll('dialog.start-failure')
        .forEach((dialog) => dialog.remove())
    );

    attempt((): void => music.stop());
    attempt(stopGuarding);
    // What the last game's rules said of themselves isn't the next one's to read.
    attempt((): void => forgetCivilopedia(transport));
    attempt(forgetGameLacks);

    // The interface's art is the theme's again, as on a fresh page: the game's map may have been drawn with other
    //  art, which the interface followed (`GameSession`).
    attempt((): void => {
      // Nor is the last game's rule set's art, or its grid, the next one's.
      setRuleSetTileset(null);
      setRuleSetMap(null);
      setMapGrid();
      followMapArt(null);
      // Nor the icons made for a 3D map.
      useDrawnArt(false);
      setTilesetSizes(interfaceArt());
      void setCursor();
    });

    attempt((): void => this.#restorePage());

    if (isReplaceable(transport)) {
      attempt((): void => transport.replace());
    }
  }

  // Keeps the menu's and the game's markup as the page has it, before anything is drawn into it.
  #keepPage(): void {
    this.#pristine ??= {
      menu: document.querySelector(MENU)?.cloneNode(true) ?? null,
      game: document.querySelector(GAME)?.cloneNode(true) ?? null,
    };
  }

  // Puts a copy of the markup kept in place of what the menu and a game have drawn into. The menu is taken out of the
  //  page as a game starts, and goes back before the game's.
  #restorePage(): void {
    if (this.#pristine === null) {
      return;
    }

    const { menu, game } = this.#pristine;

    document.querySelector(MENU)?.remove();

    if (game !== null) {
      document.querySelector(GAME)?.replaceWith(game.cloneNode(true));
    }

    if (menu !== null) {
      const before = document.querySelector(GAME);

      if (before === null) {
        document.body.prepend(menu.cloneNode(true));
      } else {
        before.before(menu.cloneNode(true));
      }
    }

    document.getElementById('notification')?.replaceChildren();
  }

  // The menu, and the game it leads to: every receiver for it, listening before the worker is told anything. Once as
  //  the page starts, with the save waiting to be loaded, if one is; and again each time a game is left for the menu.
  //  `handedOver` for a save that waited in the browser's storage for this page, which is forgotten once it is sent: one
  //  chosen on this page was never kept there, and what is there may be another tab's (#1155).
  async #open(
    pendingLoad: PendingLoad | null,
    handedOver: boolean = false
  ): Promise<void> {
    const transport = this.#transport,
      queryParams = this.#queryParams,
      debugFlags = this.#debugFlags;

    // Whether this is still what the page has open, asked after each wait: it may have gone on to something else.
    const stillOpen = whileOpen();

    this.#keepPage();
    keepRaisedFor(pendingLoad, handedOver);

    // Whether a save is waiting to be loaded and its load not yet sent: a start that stops then can go back to the menu
    //  without it, as well as try again (#1114).
    let loadWaiting = false;

    try {
      const elements = appElements(),
        notifications = new Notifications(),
        notices = new Notices(),
        // Read as the page started, so the welcome window can be skipped — a loaded game is
        // not a new one — and forgotten once its load is sent, so a reload
        // tries again a load that stopped before then (#1114).
        pendingSave = pendingLoad === null ? null : pendingLoad.data,
        // The list, or the classic menu (#749).
        mainMenu = this.#guest
          ? { remove: (): void => {} }
          : new (titleScreen.current())(
              elements.mainMenuElement,
              this.#transport
            ),
        // A game of computer players behind the menu.
        battle =
          !this.#guest && this.#menuWorker !== null && pendingLoad === null
            ? menuWorld(elements.mainMenuElement, this.#menuWorker).catch(
                (error) => {
                  console.warn(error);
                }
              )
            : null,
        // Units whose GoTo stopped next to a choice (#357).
        haltedUnits = new HaltedUnits(),
        // The game's moments as Civ1's tunes (#126).
        sounds = new EventSounds({ jukebox: music });

      // The session is made once the game data, and the map it draws on, have arrived. The choice windows' receiver
      //  below, registered before then, forgets the keys kept for a unit through it.
      const transportDisposers = this.#disposers;

      // What the menu and the game keep outside the page's markup: gone with them.
      transportDisposers.push(
        (): void => notifications.dispose(),
        (): void => notices.dispose(),
        (): void => mainMenu.remove(),
        // The backdrop goes with the menu at once, not at its next frame, which a hidden tab doesn't draw.
        (): void =>
          void battle?.then((end) => typeof end === 'function' && end()),
        (): void => sounds.dispose()
      );

      // A game nobody here plays is watched (#607): the worker says so, with the players to see it as, before the first
      //  `gameData`. Kept for the session to build on, and for the ending, which is then nobody's own.
      let observerState: ObserverState | null = null;
      // A game loaded at its ending plays the ending's tune before its map arrives, which the game's start doesn't fade.
      let endingHeard = false;
      // Whether it has ended, so its saves aren't Continue's to offer (#1180). Not a watched one's, whose ending is
      //  nobody's own.
      const ending = followEnding();
      // Who is away from a game that has ended (#2347), said just before its ending is.
      let endedAway: EndedAway[] = [];
      let endingWindow: Opened | null = null;
      // Which game a save being loaded is of, where it says.
      let loadedGame: unknown;

      transportDisposers.push(
        transport.receive('observer', (state): void => {
          observerState = state;
        })
      );

      // However the game ends (#176). Listened for from the start: a game loaded at its ending says so before its map
      //  arrives.
      // A scenario whose opening was refused (#2370) ends before it begins, and its game is never drawn: the player
      //  is told, and goes back to the menu.
      const refusal = refusedScenario({
        tell: (details): void =>
          void openScenarioRefused(details, { leaving: allowLeaving }),
        stopWaiting: endAllProgress,
      });

      transportDisposers.push(
        transport.receive('gameOver', (details): void => {
          if (refusal.heard(details)) {
            return;
          }

          // One ending at a time: a second said (#2347: told again on coming back, or the others' game ending
          //  after our own destruction) takes the place of one still open. Before this one is sounded, as closing
          //  that one ends its own.
          endingWindow?.close();

          // Ours to celebrate or lament: not a watcher's.
          if (observerState === null) {
            endingHeard = true;
            sounds.gameOver(details);

            // Destroyed with other people still playing (#2347), the game itself hasn't ended.
            if (details.goesOn !== true) {
              ending.ended(details.game);
            }
          }

          // A campaign's chapter, played here, is ended in the campaign's words, with the way on to the next. Any other
          //  game, a chapter on a page that has no campaigns, and one with people away from it to send the ending to,
          //  has the ending every game has.
          const chapterEnding =
            observerState === null && !this.#guest
              ? openChapterEnding(details, {
                  away: endedAway,
                  leaving: allowLeaving,
                })
              : null;

          const opened =
            chapterEnding ??
            openGameOver(details, transport, {
              observer: observerState !== null,
              leaving: allowLeaving,
              playingOn: (): void => ending.playedOn(details.game),
              away: endedAway,
              // The file comes back as a save that says whose it is (`saveGameReceived`), and is downloaded.
              sendTo: (player, name): void =>
                this.#session?.sendEnded(player, name),
            });

          endingWindow = opened;
          opened.on('close', (): void => {
            if (endingWindow === opened) {
              endingWindow = null;
            }

            sounds.gameOverClosed();
          });
        })
      );

      const notificationBar = new NotificationBar(elements.notificationArea);

      // Saves are kept in the browser (#653), and downloaded from Load Game. One the browser won't keep is downloaded
      //  now instead, so it isn't lost.
      // Whose turn the game is waiting on, who isn't at this page (#2128), until it is passed on to them.
      let passingOnTo: PassingOnTo = {
          name: null,
          civilization: null,
        },
        // What offers it, while it does.
        passOnOffer: ReturnType<typeof offerPassOn> | null = null,
        playForAsk: { close: () => void } | null = null,
        // Whether the game has gone on since it was last to be passed on: the file is made in a moment, and whoever
        //  it is for may be back by then.
        passOnOver = false,
        // How many saves have been made to be passed on, to tell the latest of them.
        passOnSaves = 0;

      transportDisposers.push(
        transport.receive('passOn', (to): void => {
          passingOnTo = to;
          passOnOver = false;
        }),
        // The game has ended with people away from it (#2347): its ending, said next, offers each of them a file.
        transport.receive('endedAway', (away): void => {
          endedAway = away;
        }),
        // This player, at a page of their own, is asked whether the computer should play for whoever the game waits
        //  on, to agree or to be the first to ask; or there is nothing to say any more.
        transport.receive('playForAsked', (asked): void => {
          playForAsk?.close();
          playForAsk =
            asked === null
              ? null
              : askPlayFor(asked, (): void =>
                  transport.send('playFor', { for: asked.for })
                );
        }),
        // How the others stand on the computer's playing for whoever the game waits on, changed with nothing new
        //  said: the offer says so, with the file it has.
        transport.receive(
          'passOnCounted',
          ({ for: absent, ...count }): void => {
            const votes = passingOnTo.votes;

            if (votes === undefined || votes.for !== absent) {
              return;
            }

            passingOnTo = { ...passingOnTo, votes: { ...votes, ...count } };
            passOnOffer?.counted(passingOnTo.votes!);
          }
        ),
        // Whoever the game was waiting for is back, and it goes on: there is nothing to pass on.
        transport.receive('passOnOver', (): void => {
          passOnOver = true;
          passOnOffer?.close();
          passOnOffer = null;
        }),
        // What this browser has now seen of the game's being passed on, for a file opened later to be compared with.
        transport.receive('handovers', ({ game, ...history }): void =>
          seeHandovers(game, history)
        ),
        // The game is left: what offers it goes with it, and a file still being made for it is offered to nobody.
        (): void => {
          passOnOver = true;
          passOnOffer?.close();
          passOnOffer = null;
          playForAsk?.close();
          playForAsk = null;
        }
      );

      const saveGameReceived = (
        saved: TransportDataMap['saveGame']['send']
      ): void => {
        const { name, data, details, passOn, endedFor } = saved,
          // The latest of the saves made to be passed on is the one offered: one made before it that takes longer to
          //  pack doesn't take its place, with fewer of the others' says in it than the offer shows.
          revision =
            passOn === true && endedFor === undefined
              ? ++passOnSaves
              : passOnSaves;

        saveFile(data)
          .then(async (file: Blob): Promise<void> => {
            // The game as it is passed on (#2128) is the next player's to open, not this one's to go on with: it is
            //  downloaded to be sent to them, and kept here only where they take their turn at this page (#161).
            // The ending of a game, for somebody away from it (#2347): only ever theirs to be sent.
            if (endedFor !== undefined) {
              await downloadFile(name, file);

              return;
            }

            if (passOn === true) {
              // They are back already: the game has gone on. Or a later save is on its way.
              if (passOnOver || revision !== passOnSaves) {
                return;
              }

              passOnOffer?.close();
              passOnOffer = offerPassOn(passingOnTo, {
                // Where it is this player's to say, the computer plays for them until they are back.
                playFor: (absent): void =>
                  transport.send('playFor', { for: absent }),
                download: (): Promise<void> => downloadFile(name, file),
                // As the latest of the saves made by themselves: it is the game as it stands.
                keep: (): Promise<boolean> =>
                  keepSave(
                    name,
                    file,
                    'autosave',
                    (): void => {},
                    undefined,
                    details ?? null
                  ),
                // With whoever plays from a page of their own still in it.
                open: (): Promise<void> =>
                  loadSave({ data, seats: passingOnTo.seats ?? {} }),
                toMenu: (): void => returnToMainMenu(),
                notWritten: (error): void =>
                  window.alert(
                    t('SavedGame.could-not-write', { error: describe(error) })
                  ),
              });

              return;
            }

            let refused: Error | null = null;

            if (
              await keepSave(
                name,
                file,
                'player',
                (error: Error): void => {
                  refused = error;
                },
                undefined,
                details ?? null
              )
            ) {
              notificationBar.show(t('SavedGame.saved', { name }));

              return;
            }

            await downloadFile(name, file);

            notificationBar.show(
              t('SavedGame.downloaded-instead', {
                error: describe(refused),
              })
            );
          })
          .catch((error: Error): void => {
            // A later save to pass on has taken this one's place, or the game has gone on or been left: the file
            //  isn't wanted, whatever became of it.
            if (
              passOn === true &&
              endedFor === undefined &&
              (passOnOver || revision !== passOnSaves)
            ) {
              return;
            }

            window.alert(
              t('SavedGame.could-not-write', { error: describe(error) })
            );

            // The game waits on the file that passes it on, so making it is offered again.
            if (passOn === true) {
              tell({
                title: plainText('PassOn.title'),
                text: plainText('PassOn.not-saved'),
                answers: [
                  {
                    label: plainText('PassOn.try-again'),
                    does: (): void => saveGameReceived(saved),
                  },
                ],
                mustAnswer: true,
                modal: true,
              });
            }
          });
      };

      transportDisposers.push(transport.receive('saveGame', saveGameReceived));

      // A new game's first turn, and every few after (#653). Storage that is full or refused is said, and the game goes
      //  on.
      transportDisposers.push(
        transport.receive(
          'autosaveGame',
          ({ name, kind, data, details }): void => {
            void keepSave(
              name,
              data,
              kind,
              (error: Error): void =>
                notificationBar.show(
                  t('SavedGame.autosave-failed', { error: describe(error) })
                ),
              undefined,
              details ?? null
            );
          }
        )
      );

      transportDisposers.push(notificationBar.listen(transport), (): void =>
        notificationBar.dispose()
      );

      // From the start: a load or a new game can fail before there is a game to show (#470). A load that failed leaves nothing to show: back to the menu, on this page where that can be.
      transportDisposers.push(
        WorkerFailures.listen(transport, {
          reload: (): void => returnToMainMenu(),
          // A save that was being fixed says it couldn't be, rather than offering again.
          repairing: pendingLoad?.repair !== undefined,
          // One loaded as it is that was made by an older version is offered for fixing, should the page not have
          //  offered already: in a new worker, as any other load, so nothing of this one is left in it.
          ...(pendingLoad === null || pendingLoad.repair !== undefined
            ? {}
            : {
                offerRepair: (): void =>
                  void offerToFix(pendingLoad, {
                    ask: askToRepair,
                    load: loadSave,
                    toMenu: (): void => returnToMainMenu(),
                  }),
              }),
        })
      );

      transportDisposers.push(
        ChoiceHandler.listen(transport, {
          clearKeys: (): void => this.#session?.clearKeys(),
          debugFlags,
          meeting: (meeting): void => this.#session?.meeting(meeting),
          sounds,
        })
      );

      transportDisposers.push(
        transport.receiveOnce(
          'gameData',
          (
            // The map as it arrived: the transport does not rebuild it, so that
            // it is rebuilt once, here (#333).
            objectMap: ObjectMap
          ): void => {
            // The engine goes on into a first turn with nothing in it: not a game to draw.
            if (refusal.refused()) {
              return;
            }

            const session = (this.#session = new GameSession({
              elements,
              transport,
              notifications,
              notices,
              haltedUnits,
              debugFlags,
              notificationBar,
              pendingSave,
              cheatsEnabled: parseBooleanParam(queryParams.get('cheat'), false),
              observer: (): ObserverState | null => observerState,
              setGameStarted: (): void => {
                this.#gameStarted = true;
                // The title menu's music fades as the game begins (#126).
                if (!endingHeard) {
                  music.stop();
                }
              },
              transportDisposers,
              sounds,
            }));

            session.start(objectMap);

            // Loaded from before its ending, it's being played again.
            if (observerState === null) {
              ending.started(loadedGame);
            }
          }
        )
      );

      // Last, because the worker starts hydrating the moment it is told to and
      // the first `gameData` follows immediately: every handler above has to be
      // listening before that. There is no `start` for a loaded game — that is
      // what generates a world.
      if (pendingLoad === null) {
        // Evolution on the title menu, as the original's menu plays it, on until the game begins (#126).
        music.play(4);
      } else {
        loadWaiting = true;
        // Nothing to choose from the menu while the save's art is readied.
        mainMenu.remove();

        // Said until the game is drawn (`GameSession`), has failed, or is left (#1715).
        beginProgress('Loading.saved-game');

        // As the worker will have it, for a save being fixed, or with the repairs made without asking: and, for one
        //  that needs fixing that wasn't asked to be, as it would be, for its art, as the worker offers to fix it.
        //  One that can't be fixed is said to be, and left for the menu (#2052).
        const save = await repairedSave(pendingLoad, handedOver, {
          alert: (message): void => window.alert(message),
          discard: discardPendingSave,
          toMenu: (): void => returnToMainMenu(),
          stillOpen,
        });

        if (save === null) {
          return;
        }

        loadedGame = (save as { game?: unknown }).game;

        // The art the save's map is drawn with, its rule set's when that names some (#1114), fetched first if it has
        //  to be (#1063), or another set ready for its grid, which is said, when it can't be (#1141). With none, the
        //  start stops, saying why, and the save waits for a reload to try again, or is left for the menu.
        await prepareSavedMapArt(transport, save);
        await prepareMap3D();

        if (!stillOpen()) {
          return;
        }

        if (handedOver) {
          await discardPendingSave();

          if (!stillOpen()) {
            return;
          }
        }

        loadWaiting = false;

        // Marks a DevTools timeline or `performance.getEntriesByType('mark')` can read, for where a load's time goes
        //  (#325).
        performance.mark('civ:load-sent');

        transport.send('load', {
          data: pendingLoad.data,
          seats: pendingLoad.seats,
          ...(pendingLoad.repair === undefined
            ? {}
            : { repair: pendingLoad.repair }),
        });
      }
    } catch (e) {
      console.error(e);

      // What stopped was left for something else, which says for itself how it goes.
      if (!stillOpen()) {
        return;
      }

      showStartFailure(
        e,
        document.body,
        // A save that was being loaded is tried again as it is, on this page where that can be (#673): the one that
        //  waited as the page started is still waiting for a reload (#1114).
        loadWaiting && pendingLoad !== null && isReplaceable(transport)
          ? (): void => this.#reopenQuietly(pendingLoad, handedOver)
          : undefined,
        loadWaiting
          ? (): void =>
              void (
                handedOver ? discardPendingSave() : Promise.resolve()
              ).finally(() => returnToMainMenu())
          : null,
        e instanceof SaveArtMissing
      );
    }
  }
}

export default Renderer;
