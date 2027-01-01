import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import plainText from '@civ-clone/ui-platform/lib/plainText';

// A unit's actions arrive only for the unit the UI has made active (#323): the worker leaves them out of every other
//  unit, as working them out for all of a late game's units made each move's patch megabytes. These read them for the
//  keys and the action menu, and come back empty until the answer is in.
export const unitActions = (unit: Unit): UnitAction[] => unit.actions ?? [];

/**
 * The name of what `action` asks for: for one a Senate overrules (`Overruled`, #133), the action it stands in for, as
 *  its `action` carries it; otherwise its own.
 */
export const nameOf = (action: UnitAction): string =>
  action._ === 'Overruled'
    ? (action as UnitAction & { action: UnitAction }).action._
    : action._;

/**
 * What `action`'s button, tooltip and menu entry say, as text, not markup. An action that carries values of its own (a
 *  plugin's price, a target) can say them through `Action.<name>.label` in the `unit` namespace, given the action (what
 *  was asked for, for one a Senate overrules) as `action`: `"Upgrade to $t(unit:{{action.target._}}.name) ({{action.cost}}
 *  gold)"`. Without one, it's the action's name, `Action.<name>.name`. That's also what's said wherever no one action is
 *  meant: lists of orders (How to play), the choice of where a long-range order goes (`distantOrders`), which tile an
 *  order whose labels differ is for, and which of an order's targets it's aimed at (`chooseTarget`).
 */
export const actionLabel = (action: UnitAction): string => {
  const name = nameOf(action);

  return plainText(`Action.${name}.label`, {
    ns: 'unit',
    action:
      action._ === 'Overruled'
        ? (action as UnitAction & { action: UnitAction }).action
        : action,
    defaultValue: plainText(`Action.${name}.name`, {
      ns: 'unit',
      defaultValue: name,
    }),
  });
};

/**
 * The long-range orders the rules give the unit now (`actionTargets`: Civ2's Paradrop and Airlift, M2b), by name. The
 *  engine offers them for the squares next to the unit as well as for distant ones, so they are left out of its
 *  neighbours' actions (an arrow key moves, it doesn't paradrop one square) and offered for the squares they reach.
 */
export const distantOrders = (unit: Unit): string[] =>
  Object.keys({ ...unit.actionTargets, ...unit.undiscoveredTargets });

/** `actions` towards a neighbouring square, less the long-range orders (`distantOrders`). */
export const withoutDistantOrders = (
  unit: Unit,
  actions: UnitAction[]
): UnitAction[] => {
  const distant = distantOrders(unit);

  return distant.length === 0
    ? actions
    : actions.filter((action) => !distant.includes(action._));
};

export const neighbourActions = (unit: Unit, direction: string): UnitAction[] =>
  withoutDistantOrders(unit, unit.actionsForNeighbours?.[direction] ?? []);

/**
 * The orders a unit gives to a square beside it without going there, by action name (#166): a plugin's, such as
 *  Religion's Spread religion, registered by name (`scope.register(neighbourOrders, name, true)`). The engine offers
 *  them among the unit's actions towards its neighbours, where only a move into the square would reach them, done
 *  without a word. Registered, each is a button among the unit's own orders and sent by its key, for the square beside
 *  it that it's offered for, or the one the player chooses (`chooseNeighbourTarget`); and where it's what moving the
 *  unit that way would do, moving asks first (`openArrivalWindow`).
 */
export const neighbourOrders = new Registry<true>(
  'neighbour order',
  (entry, name): void => {
    if (entry !== true) {
      throw new TypeError(`${name} must be registered as true.`);
    }
  }
);

/**
 * The registered neighbour orders `unit` is offered, each aimed at the square beside it it's offered for, matched by
 *  what was asked for (`nameOf`), so one a Senate overrules is still among them, as the arrival window has it.
 */
export const neighbourOrderActions = (unit: Unit): UnitAction[] =>
  Object.keys(unit.actionsForNeighbours ?? {}).flatMap((direction) =>
    neighbourActions(unit, direction).filter((action) =>
      neighbourOrders.has(nameOf(action))
    )
  );

/** Whether `action`, among `unit`'s buttons, is a neighbour order: not one of its own for its square. */
export const isNeighbourOrder = (unit: Unit, action: UnitAction): boolean =>
  neighbourOrders.has(nameOf(action)) &&
  !unitActions(unit).some((own) => nameOf(own) === nameOf(action));

/**
 * The orders a unit's buttons give (#348): its own, then one for each long-range order (M2b), which asks where when
 *  pressed, and one for each neighbour order it doesn't have for its own square, aimed at the first square it's
 *  offered for, which asks which where there are more.
 */
export const buttonActions = (unit: Unit): UnitAction[] => {
  const own = unitActions(unit),
    named = new Set(own.map(nameOf)),
    neighbours = neighbourOrderActions(unit).filter((action) => {
      const name = nameOf(action);

      if (named.has(name)) {
        return false;
      }

      named.add(name);

      return true;
    });

  return [
    ...own,
    ...distantOrders(unit).map(
      (name): UnitAction => ({
        _: name,
        __: [],
        id: '',
        from: unit.tile,
        to: unit.tile,
      })
    ),
    ...neighbours,
  ];
};

/** Whether `unit`'s long-range order `name` reaches `tile`, discovered or not. */
export const orderReaches = (unit: Unit, name: string, tile: Tile): boolean =>
  (unit.actionTargets?.[name] ?? []).some(({ id }) => id === tile.id) ||
  (unit.undiscoveredTargets?.[name] ?? []).some(
    ([x, y]) => x === tile.x && y === tile.y
  );

/** The long-range orders that reach `tile`, as actions aimed at it, as the engine would offer them. */
export const targetedActions = (unit: Unit, tile: Tile): UnitAction[] =>
  distantOrders(unit)
    .filter((name) => orderReaches(unit, name, tile))
    .map(
      (name): UnitAction => ({
        _: name,
        __: [],
        id: '',
        from: unit.tile,
        to: tile,
        // What there is to choose from there, for an order that offers a choice.
        ...(unit.targetChoices?.[name]?.[`${tile.x},${tile.y}`]
          ? { targets: unit.targetChoices[name]![`${tile.x},${tile.y}`] }
          : {}),
      })
    );

/**
 * What's sent to give the unit `id` the order `action`, whatever it was chosen from. A tile the player hasn't discovered
 *  is told by its place as well, as its id means nothing to the worker (`undiscoveredTargets`).
 */
export const unitOrder = (id: string, action: UnitAction) => ({
  name: 'ActiveUnit' as const,
  id,
  unitAction: action._,
  target: action.to.id,
  ...(action.to.terrain?._ === 'Unknown'
    ? { at: { x: action.to.x, y: action.to.y } }
    : {}),
  // What the player chose for it, if it offered a choice (M2b).
  ...(action.choice === undefined ? {} : { choice: action.choice }),
});

export const hasUnitActions = (unit: Unit): boolean =>
  unit.actionsForNeighbours !== undefined;

// Asks for a unit's actions once it is active and doesn't have them. The answer is an ordinary patch, so the unit asked
//  about is remembered until the next one: a request still in flight isn't sent again, and one that went unanswered is
//  sent again when the data next changes.
export class UnitActionsRequest {
  #requested: string | null = null;
  #send: (unitId: string) => void;

  constructor(send: (unitId: string) => void) {
    this.#send = send;
  }

  activate(unit: Unit | null): void {
    if (unit === null || hasUnitActions(unit) || this.#requested === unit.id) {
      return;
    }

    this.#requested = unit.id;

    this.#send(unit.id);
  }

  dataReceived(): void {
    this.#requested = null;
  }
}

export default UnitActionsRequest;
