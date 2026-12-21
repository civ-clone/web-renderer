import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import {
  actionLabel,
  hasUnitActions,
  targetedActions,
  unitActions,
  withoutDistantOrders,
} from './unitActions';
import distantActions from './distantActions';
import isNeighbour from './isNeighbour';
import { performWithPrompts } from './unitActionPrompts';
import GoToTurns from '@civ-clone/ui-protocol/Requests/GoToTurns';
import Transport from '../Transport';
import { t } from 'i18next';
import unlessRequestFailed from './unlessRequestFailed';

/** An order the long press menu offers, named as the player reads it, and what giving it does. */
export interface UnitMenuAction {
  action: UnitAction;
  label: string;
  run: () => void;
  /** Asks for more to show beside the label, worked out by the worker once the menu opens: Go to's turns on a far tile
   *  (#2290). Resolves to nothing when there's nothing to add. Only a menu that shows it asks: it's a path search. */
  detail?: () => Promise<string | null>;
}

/**
 * About how many turns Go to would take `unit` to `tile`, as the row shows it, or that there's no route. Asked of the
 *  worker, as it's a path search (#307); nothing when it can't say or couldn't answer.
 */
export const goToDetail = (
  unit: Unit,
  tile: Tile,
  transport: Transport
): Promise<string | null> =>
  transport
    .request(new GoToTurns(unit.id, tile.id))
    .then(({ route, turns }): string | null =>
      !route
        ? t('DistantOrder.no-route')
        : turns === null
        ? null
        : t('Progress.turns', { count: turns })
    )
    .catch((error: unknown): null => {
      unlessRequestFailed(error);

      return null;
    });

/**
 * The orders the long press menu offers `unit` for `tile` (#808): its own when it's the unit's square, what it can do
 *  that way when it's a neighbour (and which way that is, with nothing where it can do nothing), and otherwise Go to and
 *  the route orders. Nothing, not even
 *  Go to, until the unit's actions have arrived (#323): the menu doesn't open, and the next long press finds them.
 */
export const unitMenuActions = (
  tile: Tile,
  unit: Unit,
  transport: Transport
): { actions: UnitMenuAction[]; direction: string | null } => {
  if (!hasUnitActions(unit)) {
    return { actions: [], direction: null };
  }

  let actions: UnitAction[] = tile === unit.tile ? unitActions(unit) : [],
    direction: string | null = null;

  const [neighbour] = Object.entries(unit.actionsForNeighbours ?? {}).filter(
    ([, actions]) => actions[0]?.to === tile
  );

  if (neighbour) {
    direction = neighbour[0];
    actions = withoutDistantOrders(unit, neighbour[1]);
  }

  // Not for a tile beside it that it can do nothing to (a sea beside a land unit, a zone of control): the engine gives no
  //  order to go to a neighbour, so it would be refused (#1235).
  let far = false;

  if (
    tile !== unit.tile &&
    !actions.length &&
    !isNeighbour(unit.player.world, unit.tile, tile)
  ) {
    actions = distantActions(unit, tile);
    far = true;
  }

  // A long-range order that reaches the square (M2b's Paradrop and Airlift), first: it's what the square is for.
  if (tile !== unit.tile) {
    actions = [...targetedActions(unit, tile), ...actions];
  }

  // Calling off a move onto a treaty partner's land is the Cancel of the window its move opens (#287), and an action a
  //  Senate overrules is listed as what was asked for (#133).
  return {
    direction,
    actions: actions
      .filter((action) => action._ !== 'AbortMove')
      .map((action) => ({
        action,
        label: actionLabel(action),
        ...(far && action._ === 'GoTo'
          ? { detail: () => goToDetail(unit, tile, transport) }
          : {}),
        // Through the same windows as the arrow keys: a confirmation that would break a treaty, a Diplomat's incite
        //  and bribe windows (#58).
        run: () =>
          performWithPrompts(unit, action, actions, (chosen) =>
            transport.send('action', {
              name: 'ActiveUnit',
              id: unit.id,
              unitAction: chosen._,
              target: chosen.to.id,
              // What the player chose for it, if it offered a choice (M2b).
              ...(chosen.choice === undefined ? {} : { choice: chosen.choice }),
            })
          ),
      })),
  };
};

export default unitMenuActions;
