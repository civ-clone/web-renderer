// A unit's actions (#449), moved out of `DataTransferClient#handleAction`: the active unit acting, and an inactive
//  (asleep or fortified) unit woken.

import {
  ActiveUnit,
  InactiveUnit,
} from '@civ-clone/library-unit/PlayerActions';
import { Activate } from '@civ-clone/library-unit/Actions';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import UnitAction from '@civ-clone/core-unit/Action';
import { ActionContext, ActionHandler } from './ActionContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { unitNameMaxLength } from '@civ-clone/ui-protocol/unitName';
import { withoutTagCharacters } from '@civ-clone/ui-protocol/yieldMark';

// The choices an action offers the player, as the rules registered say (`targets`, AdditionalData): none for most.
export const offeredChoices = (action: UnitAction): unknown[] => {
  const data = additionalDataRegistryInstance
      .getByType(action.sourceClass())
      .find((additionalData) => additionalData.key() === 'targets'),
    targets = data?.data(action);

  return Array.isArray(targets) ? targets : [];
};

// The tile at `at`, where it's one the page was told `unit`'s order `name` reaches (`undiscoveredTargets`,
//  AdditionalData): no other is looked at, so an order sent for one says nothing of what is there.
const undiscoveredAt = (unit: Unit, name: string, at: unknown): Tile | null => {
  const { x, y } = (at ?? {}) as { x?: unknown; y?: unknown },
    targets = additionalDataRegistryInstance
      .getByType(unit.sourceClass())
      .find((additionalData) => additionalData.key() === 'undiscoveredTargets')
      ?.data(unit) as { [action: string]: [number, number][] } | null,
    reached =
      targets && Object.prototype.hasOwnProperty.call(targets, name)
        ? targets[name]!
        : [];

  return typeof x === 'number' &&
    typeof y === 'number' &&
    reached.some(([tx, ty]) => tx === x && ty === y)
    ? unit.tile().map().get(x, y)
    : null;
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
        // The player's own unit, so with its own name (#2301).
        unit: {
          _: unit.sourceClass().name,
          ...(unit.name() === null ? {} : { name: unit.name() }),
        },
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

  const { at, unitAction, target, choice } = action,
    unit: Unit = playerAction.value(),
    [playerTile] = ctx.view.world().filter((tile) => tile.id() === target);

  // A message the page didn't write can hold anything, and what isn't a string may not go in one, so the refusal
  //  itself would throw (#2107).
  if (typeof unitAction !== 'string') {
    return refuse(ctx, unit, 'an order', 'not a name');
  }

  const to =
    playerTile?.tile() ??
    (at === undefined ? null : undiscoveredAt(unit, unitAction, at));

  if (to === null) {
    return refuse(
      ctx,
      unit,
      unitAction,
      `tile not found: ${typeof target === 'string' ? target : typeof target}`
    );
  }

  const actions = unit.actions(to),
    filteredActions = actions.filter(
      (action: UnitAction): boolean => action.sourceClass().name === unitAction
    );

  if (filteredActions.length === 0) {
    return refuse(
      ctx,
      unit,
      unitAction,
      `not on offer at ${to.x()},${to.y()}, only ${
        actions.map((action) => action.sourceClass().name).join(', ') ||
        'nothing'
      }`
    );
  }

  const [actionToPerform] = filteredActions,
    choices = offeredChoices(actionToPerform!),
    // Where the unit was, and the city that supported it, before it acted: a move leaves the one, and setting a new
    //  home city leaves the other (#411).
    fromTile = unit.tile(),
    homeCity = unit.city();

  // The patch this action sends keeps the unit's actions while it has moves left to use them (#323).
  ctx.actions.setUnitWithActions(unit, (previous) =>
    ctx.patches.unit(previous)
  );

  // What the player chose for an action that offers a choice, such as which improvement to pillage, by its type name. One
  //  that has gone since they were asked is refused, even where it was the last, as the action would otherwise be done to
  //  something they didn't choose. The unit is sent again, as what the page offers for it is out of date.
  if (choice !== undefined && !choices.includes(choice)) {
    ctx.patches.unit(unit);

    return refuse(
      ctx,
      unit,
      unitAction,
      'what was chosen for it is not offered any more'
    );
  }

  // Without a choice it is performed as it always was.
  if (choice !== undefined) {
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
  ctx.patches.onTiles(fromTile, to, unit.tile());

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

// Renaming one of the player's units, or with an empty name taking its name away (#2301). Not one of the player's
//  actions, so looked for by name, as `RenameCity` is. A unit that isn't the player's, one that's gone, or a name that
//  is too long or isn't text changes nothing.
export const handleRenameUnit = async (
  ctx: ActionContext,
  action: any
): Promise<boolean> => {
  const [unit] = ctx.units.getBy('id', action.id),
    // Never a yield's mark (#1995), whole or in part: tag characters are invisible. Nor any other control, format or line
    //  breaking character (those that turn text round, zero-width spaces), which would leave a name blank or reading
    //  oddly wherever it's shown, as it is to whoever takes the unit. The joiners some scripts and emoji need are kept.
    name =
      typeof action.unitName === 'string'
        ? withoutTagCharacters(action.unitName)
            .replace(/(?![\u200C\u200D])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
            .trim()
        : null;

  if (
    !unit ||
    unit.destroyed() ||
    unit.player() !== ctx.player() ||
    name === null ||
    name.length > unitNameMaxLength ||
    (unit.name() ?? '') === name
  ) {
    return false;
  }

  unit.setName(name === '' ? null : name);

  ctx.patches.unit(unit);

  return false;
};
