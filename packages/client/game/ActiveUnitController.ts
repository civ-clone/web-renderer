import {
  GameData,
  PlayerAction,
  Tile,
  Unit,
  UnitAction,
} from '@civ-clone/ui-protocol/types';
import { TransportHandledAction } from '@civ-clone/ui-protocol/Transport';
import Transport from '../Transport';
import {
  MapHeading,
  directionKeys,
  keyToActions,
  movingKeys,
} from '../lib/unitActionKeys';
import chooseActiveUnit from '../lib/chooseActiveUnit';
import UnitQueue from '../lib/UnitQueue';
import HaltedUnits from '../lib/haltedUnits';
import {
  UnitActionsRequest,
  distantOrders,
  hasUnitActions,
  nameOf,
  neighbourOrderActions,
  targetedActions,
  unitActions,
} from '../lib/unitActions';
import ActiveUnitTiles from '../lib/ActiveUnitTiles';
import PendingMove from '../lib/PendingMove';
import UnitOrderPrompts from './UnitOrderPrompts';
import { mapHeldForOrder } from '../lib/carriedOrder';
import playUnitKey, { PlayedKey } from './playUnitKey';
import { Topology } from '../lib/topologyFor';

// The active unit: which one it is, what the map and the unit details show for it, and what a unit key or one of its
//  buttons does to it, typed now or kept while a move or another order is answered (#326, #543).
//
// It draws nothing (#2178): what it has to ask the player goes through `prompts`, and what it shows through `map`,
//  `portal` and `showUnitDetails`.

/** What the controller needs of the view of the map. */
export type ActiveUnitPortal = {
  /** Whether the tile is in view, `margin` tiles in from the edges, and not under what floats over the map. */
  isVisible(x: number, y: number, margin?: number): boolean;
  /** Draws what has changed. */
  render(): void;
  /** Moves the view to have the tile in the middle. */
  setCenter(x: number, y: number): void;
};

/** What the controller needs of the map itself: to be told the active unit, and to draw it. */
export type ActiveUnitMap = {
  /** The unit active now, or none, drawn on `pendingTile` while its move is answered. Not drawn until `showActiveUnit`. */
  setActiveUnit(unit: Unit | null, pendingTile?: Tile | null): void;
  /**
   * Draws the active unit again, and the tiles a change of active unit touched, and shows the units, if they were hidden.
   *  The map as a whole isn't drawn: the portal's `render` follows.
   */
  showActiveUnit(changed: Tile[]): void;
  /** How it's turned, which the keys that move a unit turn with: not at all, where it doesn't say. */
  heading?(): MapHeading | null;
  /**
   * Shows a step the rules may refuse as it's tried (#968), for a map that does. The next unit is often active before
   *  it's answered.
   */
  attemptMove?(unit: Unit, to: Tile): void;
  /** The step tried was made, or refused. */
  attemptAnswered?(made: boolean): void;
};

export type ActiveUnitControllerDeps = {
  // Once a halted unit's window has closed, chosen or dismissed (#357).
  arrivalClosed: () => void;
  // Read when an action is acknowledged, so always the latest rebuild.
  data: () => GameData;
  haltedUnits: HaltedUnits;
  map: ActiveUnitMap;
  options: { get(key: string, defaultValue?: any): any };
  // The tests keep their own, to look at what is kept. Otherwise made here.
  pendingMove?: PendingMove<Tile>;
  portal: ActiveUnitPortal;
  scheduleRender: () => void;
  // Builds the unit details panel for `unit` (`UnitDetails`).
  showUnitDetails: (unit: Unit | null) => void;
  transport: Pick<Transport, 'send'>;
  // What the player is asked about an order before it's sent.
  prompts: UnitOrderPrompts;
  // `topology` for the keys that move a unit: one per direction the world has (#88).
  world: {
    get(x: number, y: number): Tile;
    tiles(): Tile[];
    topology(): Topology;
  };
};

export class ActiveUnitController {
  #activeUnit: Unit | null = null;
  // Collected in `apply`, which is the only point that still knows the
  // outgoing unit — by the time the coalesced `render` runs, `lastUnit` has
  // already been pointed at the incoming one.
  #activeUnitTiles = new ActiveUnitTiles();
  // Which square-picking for a long-range order is current (M2b): each one started, a change of active unit and the end
  //  of the turn move it on, and a square picked for any earlier one is ignored.
  #picking = 0;
  #deps: ActiveUnitControllerDeps;
  #lastUnit: Unit | null = null;
  // A step the rules may refuse, as it was sent (#968), until it's answered. Apart from the pending move, as the unit has
  //  often no moves left once it is, and the next is made active by the update before the answer.
  #attempt: { id: string; to: Tile } | null = null;
  // A move drawn before the engine has answered it, and the keys typed
  // while it is (#326).
  #pendingMove: PendingMove<Tile>;
  // The worker sends a unit's actions only once asked for them (#323).
  #unitActionsRequest: UnitActionsRequest;
  // The units that can act this turn, and those deferred with `w` (wait).
  #unitQueue = new UnitQueue();
  // A transport sent `Unload`, the square it was on and the units that could already act there, until an update shows
  //  the units it unloaded (#590).
  #unloaded: {
    alreadyActive: string[];
    id: string;
    x: number;
    y: number;
  } | null = null;
  // Ids of the units a transport unloaded, taken before any other while one of them can act (#590).
  #upNext: string[] = [];
  // Whether the turn has been ended and the game is waiting for the next one, as the last rebuild said.
  #waiting = false;
  // An order for the active unit, given once its orders are in (`order`): a notice's. Forgotten as another unit is made
  //  active.
  #order: { unitId: string; name: string } | null = null;

  constructor(deps: ActiveUnitControllerDeps) {
    this.#deps = deps;
    this.#pendingMove = deps.pendingMove ?? new PendingMove<Tile>();
    this.#unitActionsRequest = new UnitActionsRequest((unitId) =>
      deps.transport.send('unitActions', unitId)
    );
  }

  /**
   * A unit's action button (#348): the action of that name the active unit has now, sent as its key would send it and
   * waited for as any order is (#543). Nothing when the button was drawn for a unit that is no longer active, or while
   * a move or an order is answered or keys are kept: the button was drawn for the unit as it was before them.
   */
  act(unitId: string, actionName: string, choice?: string): boolean {
    const unit = this.#activeUnit,
      pendingMove = this.#pendingMove;

    if (
      unit === null ||
      unit.id !== unitId ||
      pendingMove.pending() ||
      pendingMove.queued()
    ) {
      return false;
    }

    const [action] = unitActions(unit).filter(
      (action): boolean => action._ === actionName
    );

    if (!action) {
      // A long-range order's button (M2b): where it goes is asked first.
      if (distantOrders(unit).includes(actionName)) {
        this.chooseTarget(unit, actionName);

        return true;
      }

      // An order for a square beside the unit (a plugin's): sent there, or asked which first.
      if (
        neighbourOrderActions(unit).some(
          (action) => nameOf(action) === actionName
        )
      ) {
        this.orderNeighbour(unit, actionName);

        return true;
      }

      return false;
    }

    this.#send(unit.id, choice === undefined ? action : { ...action, choice });

    return true;
  }

  /**
   * Gives the active unit, `unitId`, its order `name` as the order's button would, through the order's own window (a
   *  promotion's, say), once its orders are in: now, if they are. For a notice that a unit has something to do (#2069).
   *  Nothing more if another unit is made active first (a unit that can't act this turn isn't kept active, and a unit
   *  halted on its way somewhere is taken first), or if the unit isn't offered the order any more: it's left active.
   */
  order(unitId: string, name: string): void {
    this.#order = { unitId, name };

    this.#playOrder();
  }

  #playOrder(): void {
    const order = this.#order,
      unit = this.#activeUnit,
      pendingMove = this.#pendingMove;

    if (order === null) {
      return;
    }

    if (unit === null || unit.id !== order.unitId) {
      this.#order = null;

      return;
    }

    // Its orders aren't in yet, or a move or another order is still to be answered, or keys are kept behind one; or a
    //  window that opened meanwhile (a hut's news, an arrival) is to be answered first: tried again at the next update.
    if (
      !hasUnitActions(unit) ||
      pendingMove.pending() ||
      pendingMove.queued() ||
      this.#deps.prompts.mustAnswerFirst()
    ) {
      return;
    }

    this.#order = null;

    const ownActions = unitActions(unit),
      [action] = ownActions.filter(
        (action): boolean => nameOf(action) === order.name
      );

    if (action === undefined) {
      // A long-range order, or one for a square beside the unit: as its button asks where.
      this.act(unit.id, order.name);

      return;
    }

    // Sent as the order's button sends it (`act`): not if the unit is no longer active, or something else is under way,
    //  by the time its window is answered.
    this.#deps.prompts.confirm(unit, action, ownActions, (chosen) =>
      this.act(unit.id, chosen._, chosen.choice)
    );
  }

  /**
   * Asks where `unit`'s long-range order `actionName` goes (M2b: a list of cities, or a square on the map), then sends
   *  it there, as an order towards a square, if `unit` is still the active unit and nothing is being answered.
   */
  chooseTarget(unit: Unit, actionName: string): void {
    const picking = ++this.#picking;

    this.#deps.prompts.chooseDistant(
      unit,
      actionName,
      this.#deps.world.tiles(),
      (action) => {
        const pendingMove = this.#pendingMove,
          activeUnit = this.#activeUnit;

        // Only for the unit it was asked for, this turn, still able to go there as the latest data has it.
        if (
          picking !== this.#picking ||
          this.#waiting ||
          activeUnit?.id !== unit.id ||
          !targetedActions(activeUnit, action.to).some(
            ({ _ }) => _ === actionName
          ) ||
          pendingMove.pending() ||
          pendingMove.queued()
        ) {
          return;
        }

        this.#send(unit.id, action, true);
      }
    );
  }

  /**
   * Gives `unit`'s order `actionName` for a square beside it (`neighbourOrders`): sends it to the one square it's
   *  offered for, through any window it needs first, or asks which square where there are more, then sends it there if
   *  `unit` is still the active unit, nothing is being answered, and it's still offered there. 'sent' when it was sent
   *  at once, 'prompted' when a window asks first, and `null` when it isn't offered.
   */
  orderNeighbour(unit: Unit, actionName: string): PlayedKey {
    if (
      !neighbourOrderActions(unit).some(
        (action) => nameOf(action) === actionName
      )
    ) {
      return null;
    }

    // A square being chosen on the map for another order is given up.
    this.endChoosingTarget();

    const picking = ++this.#picking;

    let answering = true,
      sent = false;

    this.#deps.prompts.chooseNeighbour(unit, actionName, (action) => {
      const pendingMove = this.#pendingMove,
        activeUnit = this.#activeUnit;

      // Answered later, from a window: only for the unit it was asked for, this turn, still offered it there, and still
      //  offered what's sent, as it was: one a Senate has overruled since, or no longer overrules, is offered as
      //  another action, which the engine would refuse. What a window offers in its place is among what's offered
      //  for the square, and is checked the same way.
      if (
        !answering &&
        (picking !== this.#picking ||
          this.#waiting ||
          activeUnit?.id !== unit.id ||
          !neighbourOrderActions(activeUnit).some(
            (offered) =>
              nameOf(offered) === actionName && offered.to.id === action.to.id
          ) ||
          !Object.values(activeUnit.actionsForNeighbours ?? {}).some(
            (offered) =>
              offered.some(
                ({ _, to }) => _ === action._ && to.id === action.to.id
              )
          ) ||
          pendingMove.pending() ||
          pendingMove.queued())
      ) {
        return;
      }

      sent = true;

      this.#send(unit.id, action, true);
    });

    answering = false;

    return sent ? 'sent' : 'prompted';
  }

  /** Gives up choosing a square for a long-range order, if one is being chosen. */
  endChoosingTarget(): void {
    this.#picking++;
    this.#deps.prompts.endChoosing();
  }

  active(): Unit | null {
    return this.#activeUnit;
  }

  // The move drawn before its answer (#326), settled by its own
  // acknowledgement, which follows the patch with its result: any
  // other patch, the answer to a `unitActions` request say, can come
  // first with the unit still on the tile it left. Arrived, it is
  // where it was drawn. Refused (a zone of control, no moves left),
  // it goes back to the tile it left, and the keys typed after it go
  // too: they were typed for a unit that didn't move.
  //
  // Any other order is settled by its own acknowledgement too (#543), and
  // the keys typed since are played against whichever unit is up now, the
  // one that acted or the next.
  actionHandled(action: TransportHandledAction): void {
    const pendingMove = this.#pendingMove;

    // Its patch came before this: the units it woke are in `#upNext` now, if it woke any.
    if (action.unitAction === 'Unload' && action.id === this.#unloaded?.id) {
      this.#unloaded = null;
    }

    if (
      this.#attempt !== null &&
      action.name === 'ActiveUnit' &&
      action.id === this.#attempt.id &&
      action.target === this.#attempt.to.id
    ) {
      const { to } = this.#attempt,
        unit = this.#deps
          .data()
          .player.units.find((unit) => unit.id === action.id);

      // Refused, it's still there and not where it was going. Lost on the way, there's nothing to settle back.
      this.#attempt = null;
      this.#deps.map.attemptAnswered?.(
        unit === undefined || (unit.tile.x === to.x && unit.tile.y === to.y)
      );
    }

    if (pendingMove.orderAnsweredBy(action)) {
      pendingMove.settleOrder();

      this.drain();

      return;
    }

    if (!pendingMove.answeredBy(action)) {
      return;
    }

    const arrived = pendingMove.settle(
      this.#deps.data().player.units.find((unit) => unit.id === action.id) ??
        null
    );

    if (!arrived) {
      pendingMove.clear();
    }

    this.apply(this.#activeUnit);

    this.#deps.scheduleRender();

    this.drain();
  }

  // Input-critical state only: keeps `activeUnit`/`lastUnit` and the
  // map's active-unit pointers current synchronously, so consecutive
  // moves of a multi-move unit always read the post-move tile. No render.
  apply(unit: Unit | null): void {
    const { map } = this.#deps,
      pendingMove = this.#pendingMove;

    // The keys kept for one unit were meant for it, not the next (#326).
    pendingMove.activate(unit?.id ?? null);

    // A square being chosen for the last one's long-range order isn't this one's (M2b).
    if (unit?.id !== this.#activeUnit?.id) {
      this.endChoosingTarget();
    }

    // While its move is answered, the unit is drawn on the tile it is
    // moving to.
    const pendingTile = pendingMove.destination(unit?.id ?? null);

    this.#activeUnitTiles.change(
      unit === null ? null : { tile: unit.tile, pendingTile }
    );

    this.#activeUnit = unit;

    // An order waiting for another unit's orders isn't this one's.
    if (this.#order !== null && unit?.id !== this.#order.unitId) {
      this.#order = null;
    }

    map.setActiveUnit(unit, pendingTile);

    if (unit !== null) {
      this.#lastUnit = unit;
      this.#unitQueue.activated(unit.id);
    }

    // Another unit chosen (a click, Wait, or the units unloaded have all gone): they are not taken first any more.
    if (unit === null || !this.#upNext.includes(unit.id)) {
      this.#upNext = [];
    }

    // Every way a unit becomes active comes through here: the next unit after an update, a click, the stack
    //  window and Wait.
    this.#unitActionsRequest.activate(unit);
  }

  /** The keys kept while a move or an order is answered are forgotten, the move or order itself is not. */
  clearKeys(): void {
    this.#pendingMove.clearKeys();
  }

  /** New data has arrived: a unit's actions asked for and not yet in are asked for again. */
  dataReceived(): void {
    this.#unitActionsRequest.dataReceived();
  }

  // Plays the keys kept while the last move or order was answered, each
  // read against the unit as the answer left it, as if typed now. And an
  // order waiting for the unit's orders (`order`), once they're in.
  drain(): void {
    const activeUnit = this.#activeUnit,
      pendingMove = this.#pendingMove;

    this.#playOrder();

    if (
      activeUnit === null ||
      !hasUnitActions(activeUnit) ||
      !pendingMove.queued()
    ) {
      return;
    }

    // A window the answer opened (a hut's news, talks) has the
    // keys now, as it would a key typed now: the rest were typed
    // without knowing it would be there.
    if (this.#deps.prompts.keysTaken()) {
      pendingMove.clear();

      return;
    }

    pendingMove.drain((key) => {
      const played = this.#playUnitKey(key);

      // So does one a key opened, to confirm an attack, say.
      if (played === 'prompted') {
        pendingMove.clear();
      }

      return played !== null;
    });
  }

  /**
   * After a rebuild: takes the player's `actions`, and makes the next unit active, a halted one first, offering it its
   * arrival window.
   */
  next(actions: PlayerAction[], waiting: boolean): void {
    const { haltedUnits, portal, prompts } = this.#deps,
      unitQueue = this.#unitQueue;

    // The turn ended, or the next has started: a square being chosen was for the turn before (M2b).
    if (waiting !== this.#waiting) {
      this.endChoosingTarget();
    }

    this.#waiting = waiting;

    // The turn is over: an order sent as it ended is never answered, as the worker has stopped listening, and the keys
    //  kept were for this turn (#543).
    if (waiting) {
      this.#pendingMove.release();
      this.#endAttempt();
    }

    unitQueue.update(actions, waiting);

    const selectableActiveUnits = unitQueue.selectable(),
      unloaded = this.#unloaded;

    // The units a transport has just unloaded, on its square and able to act, are up next, in the engine's order
    //  (#590). The engine lists the transport itself after them, as `Unload` has it wait.
    if (unloaded !== null) {
      const cargo = selectableActiveUnits.filter(
        (unit): boolean =>
          unit.id !== unloaded.id &&
          !unloaded.alreadyActive.includes(unit.id) &&
          unit.tile.x === unloaded.x &&
          unit.tile.y === unloaded.y
      );

      if (cargo.length > 0) {
        this.#unloaded = null;
        this.#upNext = cargo.map((unit): string => unit.id);
      }
    }

    // A unit whose GoTo stopped next to a choice goes first, and is offered it once its actions are in.
    const halted = haltedUnits.next(unitQueue.units()),
      nextUnit =
        halted?.unit ??
        chooseActiveUnit(
          selectableActiveUnits,
          this.#lastUnit?.id ?? null,
          (x, y) => portal.isVisible(x, y),
          this.#upNext
        );

    if (halted?.actions?.length) {
      const unitId = halted.unit.id;

      // Chosen or dismissed, the next halted unit is up once it closes.
      if (
        prompts.offerArrival(
          halted.unit,
          halted.actions,
          (chosen: UnitAction) => this.#send(unitId, chosen, true),
          () => {
            haltedUnits.closed();

            this.#deps.arrivalClosed();
          }
        )
      ) {
        haltedUnits.opened();
      }
    }

    if (nextUnit === null) {
      this.#lastUnit = null;
    }

    this.apply(nextUnit);
  }

  /**
   * A unit key typed now: played, or kept while a move or another order is answered and played once it has been
   * (#326, #543). `false` when it is not a unit key, or there is no active unit.
   */
  pressKey(key: string): boolean {
    const activeUnit = this.#activeUnit;

    if (activeUnit === null) {
      return false;
    }

    const topology = this.#deps.world.topology(),
      // Which way it moves a unit is the way it points as the map's turned now, even when it's kept until a move's
      //  answered and the map's turned since: kept as the map's own key for that way.
      pressed = this.#unturned(key, topology);

    return (
      (pressed in keyToActions() || pressed in directionKeys(topology)) &&
      this.#pendingMove.press(
        pressed,
        hasUnitActions(activeUnit),
        (key) => this.#playUnitKey(key) !== null
      )
    );
  }

  // A key that moves a unit, on a map turned as it says now (`MapRenderer#heading`), as the key that moves it the same
  //  way on the map unturned (`turnedDirectionKeys`). Any other key, or any key on a map that doesn't turn, as it is.
  #unturned(key: string, topology: Topology): string {
    const heading = this.#deps.map.heading?.() ?? null,
      direction =
        heading === null ? undefined : movingKeys(topology, heading)[key];

    if (direction === undefined) {
      return key;
    }

    // Every way a grid has has a key of its own unturned; were one ever without, the key isn't taken, rather than
    //  moving the unit some other way.
    return (
      Object.entries(directionKeys(topology)).find(
        ([, way]) => way === direction
      )?.[0] ?? ''
    );
  }

  // Display half: safe to defer/coalesce (canvas composites + unit info).
  render(unit: Unit | null): void {
    const { map, options, portal, showUnitDetails } = this.#deps;

    showUnitDetails(unit);

    // Only the tiles an active-unit change actually invalidated, rather
    // than a full-world re-render on every unit selection and move. Every
    // other tile reaches the map the same way, through its tile patches.
    map.showActiveUnit(this.#activeUnitTiles.take());

    if (unit === null) {
      portal.render();

      return;
    }

    const tile = this.#pendingMove.destination(unit.id) ?? unit.tile;

    // A unit on the very edge of the map is visible but easily missed,
    // so it is brought back to the middle before it gets that far. But not
    // from behind an order's window, away from the unit it's about (#2107).
    if (
      !mapHeldForOrder() &&
      !portal.isVisible(tile.x, tile.y, options.get('unitEdgeMargin', 0))
    ) {
      portal.setCenter(tile.x, tile.y);
    }

    portal.render();
  }

  // For input call sites (unit selection/cycling), where immediate visual
  // feedback is wanted: apply state then render synchronously.
  set(unit: Unit | null): void {
    this.apply(unit);
    this.render(unit);
  }

  // A step whose answer won't come: the unit is drawn where its data puts it, at once.
  #endAttempt(): void {
    if (this.#attempt !== null) {
      this.#attempt = null;
      this.#deps.map.attemptAnswered?.(true);
    }
  }

  /**
   * The next turn is handed over (`turnStarted`): nothing sent before it is answered any more, so no move or order is
   * waited for, and no key kept (#543).
   */
  turnStarted(): void {
    // A square still being chosen from the turn before is given up: its answer would be for last turn's order.
    this.endChoosingTarget();

    this.#endAttempt();

    this.#waiting = false;
    this.#unloaded = null;
    this.#upNext = [];

    this.#pendingMove.release();
  }

  /** `w`: the active unit waits, and the next unit is made active, if there is another. */
  wait(): void {
    const activeUnit = this.#activeUnit;

    if (activeUnit === null) {
      return;
    }

    const next = this.#unitQueue.wait(activeUnit);

    if (next !== null) {
      this.set(next);
    }
  }

  // What a unit key does to the active unit, typed now or kept while a move or an order was answered (#326, #543).
  #playUnitKey(key: string): PlayedKey {
    const { scheduleRender, prompts, transport, world } = this.#deps;

    return playUnitKey(key, this.#activeUnit, {
      apply: (unit) => this.apply(unit),
      attempt: (unit, { to }): void => {
        this.#attempt = { id: unit.id, to };
        this.#deps.map.attemptMove?.(unit, to);
      },
      chooseTarget: (unit, actionName) => this.chooseTarget(unit, actionName),
      orderNeighbour: (unit, actionName) =>
        this.orderNeighbour(unit, actionName),
      pendingMove: this.#pendingMove,
      scheduleRender,
      send: (unitId, action, towardsTile) =>
        this.#send(unitId, action, towardsTile),
      prompts,
      transport,
      world,
    });
  }

  // Sends `action` for `unitId`, and keeps the keys typed after it until
  // its acknowledgement (#543): until then the unit is as it was before
  // it. Not for a plain move, drawn ahead and waited for as that (#326).
  // `towardsTile` for an order behind a direction key or an arrival
  // window: its keys are the unit's, as a move's are.
  //
  // Sent while waiting for the next turn (from a window left open over End
  // Turn), it is not waited for: the worker is not listening, so it is
  // never answered.
  #send(unitId: string, action: UnitAction, towardsTile = false): void {
    const order = { id: unitId, unitAction: action._, target: action.to.id };

    this.#deps.transport.send('action', {
      name: 'ActiveUnit',
      ...order,
      // Which tile an undiscovered one is, only its place says.
      ...(action.to.terrain?._ === 'Unknown'
        ? { at: { x: action.to.x, y: action.to.y } }
        : {}),
      // What the player chose for it, if it offered a choice (M2b).
      ...(action.choice === undefined ? {} : { choice: action.choice }),
    });

    if (action._ === 'Unload') {
      const { x, y } = action.from;

      this.#unloaded = {
        alreadyActive: this.#unitQueue
          .units()
          .filter((unit): boolean => unit.tile.x === x && unit.tile.y === y)
          .map((unit): string => unit.id),
        id: unitId,
        x,
        y,
      };
    }

    if (!this.#waiting) {
      this.#pendingMove.sent(order, towardsTile);
    }
  }
}

export default ActiveUnitController;
