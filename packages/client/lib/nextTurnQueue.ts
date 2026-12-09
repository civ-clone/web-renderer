import playerActions, { unitsInQueue } from './playerActions';
import { PlayerAction } from '@civ-clone/ui-protocol/types';

// What the Next Turn button (#702) goes through, in the order the player-action registry gives (#166): the questions
//  the engine is waiting on, then the units awaiting orders (as one item), then the standing notices, then End turn,
//  which the engine offers only once nothing it must have is left. Pure, so the button and the tests share it.

export type NextTurnItem =
  | { id: string; kind: 'action'; action: PlayerAction }
  | { id: 'units'; kind: 'units'; count: number };

// Each action's place, as the player-action registry gives it (#166); none for one that isn't queued.
const placeOf = (action: PlayerAction): number | undefined =>
  playerActions.get(action._)?.queue;

// What an item is, across a turn's rebuilds: an action's own id is new each time the engine sends the list again, so
//  it's the kind and what it's about (the city, the research) instead. A notice's id is its own, and kept. Shared with
//  the notification rows and their dismissals (#416).
export const actionKey = (action: PlayerAction): string =>
  action._ === 'Notice'
    ? action.id
    : `${action._}:${(action.value as { id?: string } | null)?.id ?? ''}`;

/**
 * The queue from the primary panel's actions (`partitionActions`'s `primary`) and the player's own, whose
 *  `ActiveUnit`s are the units awaiting orders. Empty while waiting: the actions are still last turn's.
 */
export const nextTurnQueue = (
  primary: PlayerAction[],
  playerActions: (PlayerAction | null | undefined)[],
  waiting: boolean
): NextTurnItem[] => {
  if (waiting) {
    return [];
  }

  const rank = (item: NextTurnItem): number =>
      item.kind === 'units' ? unitsInQueue : placeOf(item.action)!,
    units = playerActions.filter((action) => action?._ === 'ActiveUnit').length,
    items: NextTurnItem[] = primary
      .filter((action) => placeOf(action) !== undefined)
      .map((action) => ({ id: actionKey(action), kind: 'action', action }));

  if (units > 0) {
    items.push({ id: 'units', kind: 'units', count: units });
  }

  // Stable, so the cities keep the order the engine gives them.
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item }) => item);
};

export default nextTurnQueue;
