// A unit's order for its own tile that one of the player's actions carries (#2088): a plugin's player action about a
//  unit (a promotion it can take now, say) names the order it leads to (`Contribution.unitOrders`), which can then be
//  given whether or not the unit is active, or has moves left, as `ActiveUnit`, which every other order is given under,
//  needs both. The page names only the unit, the order and the choice: everything else is the engine's, asked afresh.

import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';
import UnitAction from '@civ-clone/core-unit/Action';
import { ActionContext } from './ActionContext';
import { contributedUnitOrders } from '../../contributions';
import { offeredChoices } from './unit';

/**
 * The order named `orderName` that the unit `unitId` is offered now, where it stands, in a list: empty unless the engine
 *  offers `player` the player action that carries it for that unit of theirs, and the unit the order itself. `null`
 *  where no plugin's player action carries an order of that name at all.
 */
export const carriedOrders = (
  player: Player,
  unitId: unknown,
  orderName: unknown
): UnitAction[] | null => {
  const carried = contributedUnitOrders().filter(
    ([, Order]) => Order.name === orderName
  );

  if (carried.length === 0) {
    return null;
  }

  const playerActions = player.actions();

  for (const [Carrier, Order] of carried) {
    const unit = playerActions
      .filter((action) => action instanceof Carrier)
      .map((action): unknown => action.value())
      .find(
        (value): value is Unit =>
          value instanceof Unit &&
          value.id() === unitId &&
          value.player() === player
      );

    const order = unit
      ?.actions(unit.tile())
      .find((action: UnitAction): boolean => action.sourceClass() === Order);

    if (order !== undefined) {
      return [order];
    }
  }

  return [];
};

/**
 * Gives a unit its carried order (`CarriedOrder`), with the player's choice where it offers one. Refused, changing
 *  nothing, unless it's offered now (`carriedOrders`), with a choice among those on offer, or none where it offers none.
 *  The unit is left as active, or as asleep, as it was, and the page keeps the actions of the unit it has them for.
 */
export const handleCarriedOrder = async (
  ctx: ActionContext,
  { id, unitAction, choice }: { id?: string; unitAction?: string; choice?: any }
): Promise<boolean> => {
  // As for any order (`handleActiveUnit`): what the talks settle says what the unit may do.
  while (ctx.talks.underWay) {
    await ctx.talks.pending;
  }

  // A message the page didn't write can hold anything: not a string can't even be named in the log (#2107).
  if (typeof unitAction !== 'string') {
    console.log(`order not offered: not a name`);

    return false;
  }

  const [order] = carriedOrders(ctx.player(), id, unitAction) ?? [];

  if (order === undefined) {
    console.log(`order not offered: ${unitAction}`);

    return false;
  }

  const choices = offeredChoices(order);

  if (choices.length === 0 ? choice !== undefined : !choices.includes(choice)) {
    console.log(`choice not offered: ${unitAction}`);

    return false;
  }

  const unit = order.unit(),
    tile = unit.tile(),
    homeCity = unit.city();

  if (choice === undefined) {
    order.perform();
  } else {
    order.perform(choice);
  }

  await ctx.talks.talkAfterAction();

  // What it can have changed, as `handleActiveUnit` sends it.
  ctx.patches.unit(unit);
  ctx.patches.city(homeCity);
  ctx.patches.city(unit.city());
  ctx.patches.onTiles(tile, unit.tile());

  return false;
};

export default handleCarriedOrder;
