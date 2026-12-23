import { Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import {
  answersEra,
  awaitingCarriedAnswer,
  performWithPrompts,
} from './unitActionPrompts';
import CarriedOrders from '@civ-clone/ui-protocol/Requests/CarriedOrders';
import Transport from '../Transport';
import { unlessRequestFailed } from './unlessRequestFailed';

/**
 * What came of `openCarriedOrder`: `opened`, the order's window is open (or the order sent, where it has none);
 *  `not-offered`, the unit can't be given the order now; `not-carried`, no plugin's player action carries an order of
 *  that name; `dropped`, nothing more is to be done: it's being opened already, the turn ended before the worker
 *  answered, or it couldn't answer, which the player has been told.
 */
export type CarriedOrderOutcome =
  | 'opened'
  | 'not-offered'
  | 'not-carried'
  | 'dropped';

// Those being asked about, by unit and order: pressed again before the first answer came, one window is enough. By the
//  turn (or game) too, so that one never answered doesn't keep the next turn's closed.
const opening = new Set<string>();

/** A window on screen, as far as the map's hold needs one: whether it's still there. */
export type OpenWindow = { isConnected: boolean };

let openWindows = (): OpenWindow[] => [];

/** How the windows on screen are listed, which the page says: an order's prompt hands back no handle on its own. */
export const provideOpenWindows = (provided: () => OpenWindow[]): void => {
  openWindows = provided;
};

// The order whose unit the map stays on: the windows its prompt has opened, and, between hearing what the unit can do
//  and the prompt acting on that, the windows there already (`before`).
type Hold = {
  id: string;
  era: number;
  own: OpenWindow[];
  before: Set<OpenWindow> | null;
};

let hold: Hold | null = null;

// Takes the windows opened since `before` as the order's own.
const settle = (held: Hold): void => {
  const { before } = held;

  if (before === null) {
    return;
  }

  held.before = null;
  held.own.push(...openWindows().filter((found) => !before.has(found)));
};

/**
 * Whether an order's window has the map on its unit, so it isn't centred on the active one (#2107): from when the
 *  window is asked for until the order's answers have all been heard and its own windows are gone, whatever has the
 *  focus. A new turn, or another game, lets go.
 */
export const mapHeldForOrder = (): boolean => {
  if (hold === null) {
    return false;
  }

  settle(hold);

  if (
    hold.era === answersEra() &&
    (awaitingCarriedAnswer(hold.id) ||
      hold.own.some(({ isConnected }) => isConnected))
  ) {
    return true;
  }

  hold = null;

  return false;
};

/** The map, to bring the unit into sight on: as much of one as this needs. */
export type OrderMap = {
  isVisible(x: number, y: number): boolean;
  setCenter(x: number, y: number): void;
};

/**
 * Gives `unit`, one of the player's, its order `name` through the order's own window, where one of the player's actions
 *  carries that order for it (#2088, a plugin's `unitOrders`: a promotion it can take now, say). The unit needn't be
 *  active or have moves left, and is left as it was, asleep or fortified, with the active unit still active. It's shown
 *  on the map if it's out of sight. The window may open again with what's still to choose, as any order's own may
 *  (`PromptPerform`).
 */
export const openCarriedOrder = async (
  unit: Unit,
  name: string,
  {
    portal,
    transport,
  }: {
    portal: OrderMap;
    transport: Pick<Transport, 'request' | 'send'>;
  }
): Promise<CarriedOrderOutcome> => {
  const era = answersEra(),
    key = `${era} ${unit.id} ${name}`,
    // Its tiles are the unit's, as the page has them: the answer's say only where.
    offered = async (): Promise<UnitAction[] | null> =>
      (await transport.request(new CarriedOrders(unit.id, name)))?.map(
        (action): UnitAction => ({ ...action, from: unit.tile, to: unit.tile })
      ) ?? null;

  if (opening.has(key)) {
    return 'dropped';
  }

  opening.add(key);

  let orders: UnitAction[] | null;

  try {
    orders = await offered();
  } catch (error) {
    unlessRequestFailed(error);

    return 'dropped';
  } finally {
    opening.delete(key);
  }

  if (era !== answersEra()) {
    return 'dropped';
  }

  if (orders === null) {
    return 'not-carried';
  }

  const [order] = orders;

  if (order === undefined) {
    return 'not-offered';
  }

  const { x, y } = unit.tile;

  if (!portal.isVisible(x, y)) {
    portal.setCenter(x, y);
  }

  const held: Hold = {
    id: unit.id,
    era,
    own: [],
    before: new Set(openWindows()),
  };

  performWithPrompts(
    unit,
    order,
    orders,
    ({ _, choice, targets }) => {
      // With one target and no window of its own, it's sent unasked (`performWithPrompts`): the worker is told which.
      const [only, ...others] = targets ?? [],
        chosen = choice ?? (others.length === 0 ? only : undefined);

      transport.send('action', {
        name: 'CarriedOrder',
        id: unit.id,
        unitAction: _,
        ...(chosen === undefined ? {} : { choice: chosen }),
      });
    },
    async () => {
      const now = await offered();

      // The prompt may open its next window as it hears this (a unit owed two levels), before this task is over.
      held.before = new Set(openWindows());
      setTimeout(() => settle(held));

      return now;
    }
  );

  settle(held);

  // An order with no window of its own, sent at once, holds nothing.
  if (held.own.length > 0 || awaitingCarriedAnswer(unit.id)) {
    hold = held;
  }

  return 'opened';
};

export default openCarriedOrder;
