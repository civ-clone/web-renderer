import { Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import { answersEra, performWithPrompts } from './unitActionPrompts';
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

// Set as the map's been moved to a unit for its order's window, until there's no window left.
let mapHeld = false;

/**
 * Whether the map is to stay where an order's window brought it, rather than going back to the active unit behind it
 *  (#2107): from the move until `windowOpen` says there's nothing open any more.
 */
export const mapHeldForOrder = (windowOpen: () => boolean): boolean =>
  (mapHeld &&= windowOpen());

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
    mapHeld = true;
  }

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
    offered
  );

  return 'opened';
};

export default openCarriedOrder;
