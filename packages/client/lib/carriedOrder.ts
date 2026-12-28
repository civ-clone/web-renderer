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

/** A window on screen, as far as the map's hold needs one: whether it's still there, and when it closes. */
export type OpenWindow = {
  isConnected: boolean;
  addEventListener?(event: 'close', listener: () => void): void;
};

let openWindows = (): OpenWindow[] => [];

/** How the windows on screen are listed, which the page says: an order's prompt hands back no handle on its own. */
export const provideOpenWindows = (provided: () => OpenWindow[]): void => {
  openWindows = provided;
};

// An order whose unit the map stays on: the windows its prompt has opened that haven't gone, whether it's been sent
//  since its last answer, and whether that answer is being acted on, which may open another.
type Hold = {
  id: string;
  era: number;
  own: OpenWindow[];
  sent: boolean;
  acting: boolean;
};

// Each order with a window of its own (#2343): one closed doesn't let the map leave another's.
const holds = new Set<Hold>();

const holding = (held: Hold): boolean =>
  held.era === answersEra() &&
  (held.acting ||
    (held.sent && awaitingCarriedAnswer(held.id)) ||
    held.own.some(({ isConnected }) => isConnected));

/**
 * Whether an order's window has the map on its unit, so it isn't centred on the active one (#2107): from when the
 *  window is asked for until the order's answers have all been heard and its own windows are gone, whatever has the
 *  focus. A new turn, or another game, lets go.
 */
export const mapHeldForOrder = (): boolean => {
  holds.forEach((held) => {
    if (!holding(held)) {
      holds.delete(held);
    }
  });

  return holds.size > 0;
};

const lettingGo = new Set<() => void>();

/**
 * Calls `listener` whenever the last order holding the map lets it go, to draw it on the active unit again (#2343): a
 *  frame asked for before then left it where it was. A new turn, which lets go too, draws the map itself. Returns what
 *  stops it.
 */
export const onMapLetGo = (listener: () => void): (() => void) => {
  lettingGo.add(listener);

  return () => void lettingGo.delete(listener);
};

const checkHolds = (): void => {
  if (holds.size > 0 && !mapHeldForOrder()) {
    lettingGo.forEach((listener) => listener());
  }
};

// Does `open`, and takes the windows it opens there and then as the order's own.
const takeOwn = (held: Hold, open: () => void): void => {
  const before = new Set(openWindows());

  open();
  keepOpened(held, before);
};

const keepOpened = (held: Hold, before: Set<OpenWindow>): void => {
  const opened = openWindows().filter((found) => !before.has(found));

  // A choice closes its window before it's sent, or after: looked at once both are done.
  opened.forEach((window) =>
    window.addEventListener?.('close', () => setTimeout(checkHolds))
  );
  held.own = [...held.own, ...opened].filter(({ isConnected }) => isConnected);

  if (holding(held)) {
    holds.add(held);
  }
};

// More than the promises between an answer and the window a prompt opens on hearing it, however it's written.
const PROMPT_STEPS = 50;

// Takes the windows opened as the order's answer is heard as its own. All of that comes before the page does anything
//  else, so a window opened after it, by the game's news say, isn't one of them (#2343): a timer would count it.
const heard = async (held: Hold): Promise<void> => {
  const before = new Set(openWindows());

  held.sent = false;
  held.acting = true;

  for (let step = 0; step < PROMPT_STEPS; step++) {
    await null;
  }

  held.acting = false;
  keepOpened(held, before);
  checkHolds();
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
      sent: false,
      acting: false,
    },
    send = ({ _, choice, targets }: UnitAction): void => {
      // With one target and no window of its own, it's sent unasked (`performWithPrompts`): the worker is told which.
      const [only, ...others] = targets ?? [],
        chosen = choice ?? (others.length === 0 ? only : undefined);

      transport.send('action', {
        name: 'CarriedOrder',
        id: unit.id,
        unitAction: _,
        ...(chosen === undefined ? {} : { choice: chosen }),
      });

      // An order with no window of its own, sent at once, waits for no answer, and so holds nothing.
      held.sent = true;

      if (holding(held)) {
        holds.add(held);
      }
    };

  takeOwn(held, () =>
    performWithPrompts(unit, order, orders, send, {
      actionsNow: async () => {
        try {
          return await offered();
        } finally {
          // The prompt may open its next window as it hears this (a unit owed two levels).
          void heard(held);
        }
      },
      // Any window the order still needs before it's sent (a target to choose) is its own too: closed, nothing's sent,
      //  and nothing waited for (#2343).
      asking: (ask) => takeOwn(held, ask),
    })
  );

  return 'opened';
};

export default openCarriedOrder;
