import type { PutOffer } from '../lib/offerText';
import {
  TransportHandledAction,
  TransportTranslatedNotice,
} from '@civ-clone/ui-protocol/Transport';
import { Tile, Unit } from '@civ-clone/ui-protocol/types';
import { BattleSound } from '@civ-clone/ui-protocol/battles';
import { MapEvent } from '@civ-clone/ui-protocol/mapEvents';
import Transport from '../Transport';
import { Halt } from '../lib/haltedUnits';
import { autosaveDue } from '../lib/browserSaves';
import GameState from './GameState';
import openingTile from './openingTile';
import {
  offersStandWhile,
  offersTurnEnded,
  offersTurnStarted,
  openSaidOffers,
} from '../lib/offers';

// What the worker sends during a game, told to the game's parts and to the page in the order they need it (#2176),
//  drawing nothing. The parts (the data, the units' orders, the end of the turn, waiting, the redraws) behave alike
//  whatever draws the game; the page (`GameFeedPage`) is what each UI does about it in its own way.
//
// `start` registers every receiver before it returns: the worker sends a patch or `turnStarted` straight after
//  `gameData`, and one that arrived before its receiver would be lost.

/** A notice as it arrives, its values plain data: `bubble` for one that needs no decision, and shouldn't stop play. */
export type ReceivedNotice = { bubble?: boolean; data: any; key: string };

/** What a UI does about what the worker sends. */
export type GameFeedPage = {
  /** All the game's data has been replaced, as an observer's change of view does (#613): all of it is drawn again. */
  dataReplaced(): void;
  /** A unit's order has been answered, its result in the data: the unit as it is now, or `null` if it's gone. */
  unitActionAnswered(action: TransportHandledAction, unit: Unit | null): void;
  /** No order sent before now will be answered any more: the turn has ended, or the next is starting. */
  forgetUnitActions(): void;
  /**
   * Who the game is waiting for (#702): `Game.progress.player`, with the `civilization`, or
   *  `Game.progress.unmet-player`, for one the player hasn't met. Every other key, as a turn's number or an autosave
   *  that failed, is about something else, and can come at any time: shown as waiting for nobody in particular, if the
   *  game is waiting at all.
   */
  waitingFor(notice: TransportTranslatedNotice): void;
  /**
   * The turn is the player's, and waits for nobody: told before its data is rebuilt. As a turn starts, or again
   *  part-way through one, to a page whose connection to another player's game went and came back (#162).
   */
  turnStarted(): void;
  /** Saves the game in the browser (#653), as it starts or every few turns. */
  autosave(kind: 'start' | 'autosave'): void;
  /** Where the map opens: on the first turn handed over, or before it, while the other players move. */
  openMapAt(tile: Tile): void;
  /** The game's news: a window to read, or, for a `bubble`, something that waits to be opened beside End Turn. */
  notification(notice: ReceivedNotice): void;
  /** A battle the player sees or fights: what it sounds like (#126). */
  battle(battle: BattleSound): void;
  /** A move or a battle the player sees, as it happens (docs/3d-renderer.md §8). */
  mapEvent(event: MapEvent): void;
};

export type GameFeedPorts = {
  transport: Pick<Transport, 'receive' | 'send'>;
  state: Pick<
    GameState,
    'applyPatches' | 'data' | 'replace' | 'update' | 'waiting'
  >;
  endTurn: {
    answered(action: TransportHandledAction): void;
    turnStarted(): void;
  };
  waiting: { turnEnded(): void; turnStarted(): void };
  /** The unit waiting for orders, and the orders and keys on their way. */
  units: {
    actionHandled(action: TransportHandledAction): void;
    dataReceived(): void;
    turnStarted(): void;
  };
  haltedUnits: { add(halt: Halt): void };
  render: { now(): void; schedule(): void };
  page: GameFeedPage;
  /** The turn the data is on. */
  turn(): number;
  /** How often to autosave, as it's chosen now. */
  autosaveChoice(): string;
  /** Whether a save was loaded, rather than a new game started. */
  loaded: boolean;
  /** Whether the game is watched rather than played (#607). */
  observing: boolean;
};

export class GameFeed {
  #firstTurn: boolean = true;
  // Whether the map has been opened where the player's own are, which is done once.
  #opened: boolean = false;
  // Whether the turn has ended and the next hasn't been handed over.
  #turnOver: boolean = false;

  // The offers put to the player as a turn started, which is said again part-way through one where the connection to
  //  the game went and came back: what's open, or was left for later, isn't asked about again.
  #asked: Set<string> = new Set();
  #ports: GameFeedPorts;

  constructor(ports: GameFeedPorts) {
    this.#ports = ports;
  }

  /** Starts listening to the worker. Returns what stops each receiver, in the order they were registered. */
  start(): (() => void)[] {
    const { haltedUnits, page, render, state, transport, units } = this.#ports;

    // The game before may have been left between turns.
    offersTurnStarted();

    // What's been offered lapses with the turn (#2253): until then, it stands while there's an action to answer it.
    offersStandWhile(
      (id) =>
        !this.#turnOver &&
        state
          .data()
          .player.actions.some(
            ({ _, value }) =>
              _ === 'AnswerOffer' && (value as { id?: unknown })?.id === id
          )
    );

    return [
      transport.receive('gameData', (rawData): void => {
        units.dataReceived();
        state.replace(rawData);
        page.dataReplaced();
        render.schedule();
      }),
      // The move drawn before its answer (#326), or any other order (#543), settled by its own acknowledgement.
      transport.receive('actionHandled', (action): void =>
        this.#actionHandled(action)
      ),
      // The line along the top of the page shows these too (#588). One sent as text never says whose turn it is.
      transport.receive('notification', (notice): void => {
        if (typeof notice !== 'string') {
          page.waitingFor(notice);
        }
      }),
      transport.receive('turnEnded', (): void => {
        page.forgetUnitActions();
        this.#turnOver = true;
        offersTurnEnded();
        this.#ports.waiting.turnEnded();
        // Told before the first turn is handed over, where a loaded game goes on with another player's (#2266): the map
        //  is there to look at until then.
        this.#openMap();
      }),
      transport.receive('turnStarted', (): void => this.#turnStarted()),
      transport.receive('gameDataPatch', (patches): void => {
        units.dataReceived();
        // Rebuilt now, or once a frame while waiting for the turn.
        state.applyPatches(patches);
      }),
      transport.receive('gameNotification', (notification): void =>
        page.notification(notification)
      ),
      transport.receive('battle', (battle): void => page.battle(battle)),
      transport.receive('mapEvent', (event): void => page.mapEvent(event)),
      transport.receive('unitHalted', (halt): void => {
        haltedUnits.add(halt);

        if (!state.waiting()) {
          state.update();
        }
      }),
    ];
  }

  // Opens the map on what's the player's, the first time there is something of theirs to open it on.
  #openMap(): void {
    const { loaded, observing, page, state } = this.#ports,
      opening = openingTile(state.data().player, {
        firstTurn: !this.#opened,
        loaded,
        observing,
      });

    if (opening) {
      this.#opened = true;
      page.openMapAt(opening);
    }
  }

  #actionHandled(action: TransportHandledAction): void {
    const { endTurn, page, state, units } = this.#ports;

    endTurn.answered(action);
    units.actionHandled(action);

    if (action.id !== undefined && action.unitAction !== undefined) {
      page.unitActionAnswered(
        action,
        state.data().player.units.find((unit) => unit.id === action.id) ?? null
      );
    }
  }

  #turnStarted(): void {
    const {
      autosaveChoice,
      endTurn,
      loaded,
      observing,
      page,
      render,
      state,
      transport,
      turn,
      units,
      waiting,
    } = this.#ports;

    this.#turnOver = false;
    offersTurnStarted();

    // Nothing sent before the turn was handed over is answered now, as the worker wasn't listening: neither an action's
    //  window, an End Turn (#151), nor a unit's order, whose keys are free for the new turn (#543).
    page.forgetUnitActions();
    endTurn.turnStarted();
    units.turnStarted();

    // Drops the rebuild deferred while waiting, which the one below replaces, and what the trade rates held for the old
    //  turn: End Turn answered or not, this is a new one.
    waiting.turnStarted();
    page.turnStarted();
    state.update();

    const firstTurn = this.#firstTurn;

    // Kept in the browser (#653), now that the worker has nothing to do until the player does something. Never for a
    //  game being watched: nobody's turn here is handed over.
    const autosave = observing
      ? null
      : autosaveDue(turn(), autosaveChoice(), {
          firstOfSession: firstTurn,
          newGame: !loaded,
        });

    if (autosave !== null) {
      page.autosave(autosave);
    }

    this.#openMap();

    // A player with nothing to open it on by now has the map left where it is.
    this.#opened = true;
    this.#firstTurn = false;

    // Now rather than next frame: the turn's messages follow straight away, and should open over the new turn, not the
    //  last one.
    render.now();

    if (!observing) {
      const offers = state
        .data()
        .player.actions.filter(({ _ }) => _ === 'AnswerOffer')
        .map(({ value }) => value as unknown as PutOffer)
        .filter(({ id }) => !this.#asked.has(id));

      offers.forEach(({ id }) => this.#asked.add(id));
      openSaidOffers(offers, transport);
    }
  }
}

export default GameFeed;
