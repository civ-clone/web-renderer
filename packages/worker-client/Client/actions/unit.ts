// A unit's actions (#449), moved out of `DataTransferClient#handleAction`: the active unit acting, and an inactive
//  (asleep or fortified) unit woken.

import {
  ActiveUnit,
  InactiveUnit,
} from '@civ-clone/library-unit/PlayerActions';
import { Activate } from '@civ-clone/library-unit/Actions';
import Unit from '@civ-clone/core-unit/Unit';
import UnitAction from '@civ-clone/core-unit/Action';
import { ActionContext, ActionHandler } from './ActionContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';

// The choices an action offers the player, as the rules registered say (`targets`, AdditionalData): none for most.
export const offeredChoices = (action: UnitAction): unknown[] => {
  const data = additionalDataRegistryInstance
      .getByType(action.sourceClass())
      .find((additionalData) => additionalData.key() === 'targets'),
    targets = data?.data(action);

  return Array.isArray(targets) ? targets : [];
};

// The orders the page offers for any tile past the unit's neighbours without knowing whether there's a way there
//  (`distantActions`), as that's a path search: the engine's answer is the first anyone hears of it.
const routeOrders = ['GoTo', 'RoadTo', 'RailroadTo'];

// An order the engine doesn't offer, or for a tile the player doesn't know, is refused. One to go somewhere is told to
//  the player, who'd otherwise see the unit do nothing (#1235). Any other comes of a stale page or a doubled click, and
//  is only logged.
const refuse = (
  { notifier }: Pick<ActionContext, 'notifier'>,
  unit: Unit,
  unitAction: string,
  why: string
): false => {
  console.log(
    `${unitAction} refused for ${
      unit.sourceClass().name
    } (${unit.id()}): ${why}`
  );

  if (routeOrders.includes(unitAction)) {
    notifier.notify(
      new Notification('Unit.no-route', {
        unit: { _: unit.sourceClass().name },
      })
    );
  }

  return false;
};

export const handleActiveUnit: ActionHandler<ActiveUnit> = async (
  ctx,
  action,
  playerAction
) => {
  // Talks under way are finished first: what they settle says what the unit may then do, so an order sent while they
  //  are open is read once they are over, and can't take a city that is being talked about (#733). Those begun by
  //  another unit's move too (#1804). Waited for until none is left: another order's talks may begin while this one
  //  waits.
  while (ctx.talks.underWay) {
    await ctx.talks.pending;
  }

  const { unitAction, target, choice } = action,
    unit: Unit = playerAction.value(),
    [playerTile] = ctx.view.world().filter((tile) => tile.id() === target);

  if (!playerTile) {
    return refuse(ctx, unit, unitAction, `tile not found: ${target}`);
  }

  const actions = unit.actions(playerTile.tile()),
    filteredActions = actions.filter(
      (action: UnitAction): boolean => action.sourceClass().name === unitAction
    );

  if (filteredActions.length === 0) {
    return refuse(
      ctx,
      unit,
      unitAction,
      `not on offer at ${playerTile.tile().x()},${playerTile
        .tile()
        .y()}, only ${
        actions.map((action) => action.sourceClass().name).join(', ') ||
        'nothing'
      }`
    );
  }

  const [actionToPerform] = filteredActions,
    // Where the unit was, and the city that supported it, before it acted: a move leaves the one, and setting a new
    //  home city leaves the other (#411).
    fromTile = unit.tile(),
    homeCity = unit.city();

  // The patch this action sends keeps the unit's actions while it has moves left to use them (#323).
  ctx.actions.setUnitWithActions(unit, (previous) =>
    ctx.patches.unit(previous)
  );

  // What the player chose for an action that offers a choice, such as which improvement to pillage, by its type name.
  //  Only one the action offers (its `targets`) is passed on; without one it is performed as it always was.
  if (
    choice !== undefined &&
    offeredChoices(actionToPerform!).includes(choice)
  ) {
    actionToPerform!.perform(choice);
  } else {
    actionToPerform!.perform();
  }

  // Any talks the move began (`talkAfterAction`), after those already under way.
  await ctx.talks.talkAfterAction();

  // What the action changed (#411): the unit, the cities that support it before and after, and what of ours is on
  //  the square it acted from, the square it acted on, and the square it is on now. A Caravan that helped build a
  //  wonder, or a Settlers that joined a city, is gone into the city on the square it acted on. Anything else is
  //  sent by the events the action raises.
  ctx.patches.unit(unit);
  ctx.patches.city(homeCity);
  ctx.patches.city(unit.city());
  ctx.patches.onTiles(fromTile, playerTile.tile(), unit.tile());

  return false;
};

export const handleInactiveUnit: ActionHandler<InactiveUnit> = async (
  ctx,
  action,
  playerAction
) => {
  const unit: Unit = playerAction.value(),
    // Woken by the order the ruleset offers for it (#160), or directly where it offers none.
    [order] = unit
      .actions(unit.tile())
      .filter((action: UnitAction): boolean => action instanceof Activate);

  if (order) {
    order.perform();
  } else {
    unit.activate();
  }

  // Built when the patch is sent, so as it is now it is active (#411).
  ctx.patches.unit(unit);

  return false;
};
