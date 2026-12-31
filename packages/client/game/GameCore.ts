import { GameUpdatesPage, GameUpdatesPorts, GameUpdates } from './GameUpdates';
import { GameFeed, GameFeedPage, GameFeedPorts } from './GameFeed';
import { GameState, GameStateTiles } from './GameState';
import { GameWaiting, WaitingCause } from './GameWaiting';
import EndTurnFlow from './EndTurnFlow';
import { FrameScheduler, animationFrames } from './FrameScheduler';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import { AutoEndTurnOptions } from '../lib/autoEndTurn';
import Dismissals from '../lib/dismissals';
import RaisedActions, {
  storeCarriedRaised,
  takeCarriedRaised,
} from '../lib/raisedActions';
import RenderPump from './RenderPump';
import TradeRatesGate from './TradeRatesGate';
import Transport from '../Transport';
import { actionKey } from '../lib/nextTurnQueue';
import { chapterPlayed } from '../lib/campaigns';
import { onMapLetGo } from '../lib/carriedOrder';

// One game as a UI plays it (#2176), drawing nothing: the data, the redraws, the end of the turn, waiting, what follows
//  each update and what the worker sends, put together. A UI makes one from the game's data as it arrives, builds what
//  it draws from `state`, and then starts it:
//
//   const core = new GameCore(objectMap, { transport, options, haltedUnits, page, ... });
//   // ...build the map and the interface from `core.state.data()`...
//   const stops = core.start(units);
//
// What it supplies is `page`, and the unit waiting for orders (`units`). `page.tiles` is read at once, but nothing of
//  `page` is called before `start`, so what they draw on can be built in between, as long as the UI calls none of the
//  below until then.
//
// And it tells the core what only the UI knows:
//
//   - `endTurn.sentByHand()` as the player ends their turn, or auto end of turn sends a second End Turn (#151);
//   - `endTurn.check()` once something that held the turn back lets go: a notification dismissed (`dismissals`);
//   - `tradeRates`, from whatever the player changes the trade rates in: see `TradeRatesGate`;
//   - `render.schedule()` for a change of its own that has to be drawn;
//   - `waiting.carryOver()` to carry the game over to a new page. The save comes back on the `handOverGame` channel, or
//     `saveFailed` says there is none, and the UI receives both: the core doesn't. It calls `waiting.carryOverFailed()`
//     if the game stays, which otherwise waits for good.

/** What a UI does as the game goes on, in its own way. */
export type GameCorePage = GameFeedPage &
  GameUpdatesPage & {
    /** Where the map's tiles go, as the data changes them. */
    tiles: GameStateTiles;
    /** Draws the game as it is now, at most once a frame: `first` for the first time. */
    render(first: boolean): void;
    /** Shows why the game takes no orders, or, given null, that it does again. */
    showWaiting(cause: WaitingCause | null): void;
    /** End Turn is about to be sent for the player: whatever is open settles first (#1058). */
    beforeEndTurn(): void;
  };

/** The unit waiting for orders, and the orders and keys on their way. */
export type GameCoreUnits = GameFeedPorts['units'] & GameUpdatesPorts['units'];

export type GameCorePorts = {
  transport: Pick<Transport, 'receive' | 'send'>;
  options: AutoEndTurnOptions;
  haltedUnits: GameFeedPorts['haltedUnits'];
  page: GameCorePage;
  /** Whether a save was loaded, rather than a new game started. */
  loaded: boolean;
  /** Whether the game is watched rather than played (#607). */
  observing: boolean;
  frames?: FrameScheduler;
};

export class GameCore {
  /** The notifications dismissed this turn (#416), which no longer hold the turn back. */
  readonly dismissals: Dismissals = new Dismissals();
  readonly endTurn: EndTurnFlow;
  readonly render: RenderPump;
  readonly state: GameState;
  /** When the trade rates can be sent (#2177). Closed untouched, they bring no answer, so the turn is looked at then. */
  readonly tradeRates: TradeRatesGate = new TradeRatesGate((): void =>
    this.endTurn.check()
  );
  readonly waiting: GameWaiting;
  #ports: GameCorePorts;
  // The player's actions raised since they last ended a turn, which auto end of turn may wait for (#2088).
  #raisedActions: RaisedActions = new RaisedActions();

  /** The game from `objectMap`, its data as it arrived: rebuilt here, once (#333). */
  constructor(objectMap: ObjectMap, ports: GameCorePorts) {
    const { frames = animationFrames, options, page, transport } = ports;

    this.#ports = ports;

    this.state = new GameState(objectMap, { frames, tiles: page.tiles });

    // Taken whatever started, so that it's only ever the next game's; carried on only where that's a loaded one, played
    //  by the same player. Two saves can share a player's id, so the page drops it for any but the save handed over with
    //  it (`keepRaisedFor`).
    const carried = takeCarriedRaised();

    if (
      carried !== null &&
      ports.loaded &&
      carried.player === this.state.data().player.id
    ) {
      this.#raisedActions.carryOn(carried);
    }

    this.render = new RenderPump((first): void => page.render(first), frames);
    this.endTurn = new EndTurnFlow({
      player: () => this.state.data().player,
      turn: (): number => this.turn(),
      waiting: (): boolean => this.state.waiting(),
      options,
      dismissed: (action, turn): boolean =>
        this.dismissals.has(actionKey(action), turn),
      raised: (action): boolean => this.#raisedActions.has(action),
      tradeRates: this.tradeRates,
      // A chapter of a campaign is a battle as often as not: once everyone had been told to stand, its turns would run
      //  on to the end of it with nobody asked.
      byHand: (): boolean => {
        const { campaign, player } = this.state.data();

        return chapterPlayed(campaign, player.civilization?._) !== null;
      },
      sendEndTurn: (): void => {
        page.beforeEndTurn();
        transport.send('action', { name: 'EndTurn' });
      },
    });
    this.waiting = new GameWaiting({
      state: this.state,
      show: (cause): void => page.showWaiting(cause),
      tradeRates: (waiting, turnChanging): void =>
        this.tradeRates.setWaiting(waiting, turnChanging),
      endTurnPending: (): boolean => this.endTurn.pending(),
      saveToCarryOver: (): void =>
        transport.send('save', { name: 'hand-over', handOver: true }),
    });
  }

  /**
   * Keeps what's been raised this turn for the page a game carried over reloads into (#2107), or, given false, drops it:
   *  the game didn't go after all.
   */
  carryRaised(carry: boolean): void {
    const carried = carry ? this.#raisedActions.carried() : null;

    storeCarriedRaised(
      carried && { ...carried, player: this.state.data().player.id }
    );
  }

  /** The turn the data is on. */
  turn(): number {
    return Number(this.state.data()?.turn?.value ?? 0);
  }

  /**
   * Brings everything up to date with the data as it is, and follows the game from there. Every receiver is registered
   *  before this returns, so nothing the worker sends is lost: a UI mustn't wait for anything between the data arriving
   *  and this. Returns what stops each part, in the order they were started.
   */
  start(units: GameCoreUnits): (() => void)[] {
    const { haltedUnits, loaded, observing, options, page, transport } =
        this.#ports,
      { endTurn, render, state, waiting } = this,
      turn = (): number => this.turn(),
      stopUpdates = new GameUpdates({
        state,
        units,
        raisedActions: this.#raisedActions,
        endTurn,
        render,
        page,
        turn,
        observing,
      }).start();

    return [
      stopUpdates,
      // An order's window has gone, with the map where it was: on the active unit again (#2343).
      onMapLetGo((): void => render.schedule()),
      (): void => state.dispose(),
      ...new GameFeed({
        transport,
        state,
        endTurn,
        waiting,
        units,
        haltedUnits,
        render,
        page,
        turn,
        autosaveChoice: (): string => options.get('autosave', '5'),
        loaded,
        observing,
      }).start(),
    ];
  }

  /**
   * The game has gone: nothing more is drawn or sent for it, whatever of its own closes afterwards. What `start`
   *  returned is the UI's to run.
   */
  dispose(): void {
    this.render.dispose();
    this.endTurn.dispose();
    this.waiting.dispose();
    this.tradeRates.dispose();
  }
}

export default GameCore;
