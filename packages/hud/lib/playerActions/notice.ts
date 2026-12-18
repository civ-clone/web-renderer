import { PlayerAction, Unit } from '@civ-clone/ui-protocol/types';
import { Notice, noticeOrder } from '@civ-clone/ui-client/game/Notices';
import ActionWindow from '@civ-clone/ui-component-window/ActionWindow';
import { PlayerActionBehaviourContext } from '../playerActionBehaviours';
import { noticeText } from '@civ-clone/ui-client/lib/noticeText';
import { openCarriedOrder } from '../carriedOrder';
import showCityAction from '../../components/lib/showCityAction';
import showCityOnMapAction from '../../components/lib/showCityOnMap';

const openWindow = (
  { city, notification }: Notice,
  { portal, transport }: PlayerActionBehaviourContext
): void => {
  new ActionWindow(
    noticeText(notification, 'title'),
    noticeText(notification, 'body'),
    {
      actions: city
        ? {
            showCity: showCityAction(city, portal, transport),
            showCityOnMap: showCityOnMapAction(city, portal),
          }
        : {},
    }
  );
};

// A notice that gives its unit an order (a promotion to choose): the order's own window, rather than one saying so. One
//  of the player's actions may carry it (#2088): the unit is then left as it was, whether or not it has moves left.
const giveOrder = async (
  notice: Notice,
  unit: Unit,
  order: string,
  context: PlayerActionBehaviourContext
): Promise<void> => {
  const { portal, transport } = context,
    outcome = await openCarriedOrder(unit, order, { portal, transport });

  // Otherwise the unit is made active and given it, woken first if it's sleeping or fortified, as choosing it from a
  //  stack does (`UnitStackChoice`, #482). Only a unit that can still move this turn: the worker takes such an order
  //  only for those, and one without moves left isn't kept active. That one has the window.
  if (outcome === 'not-carried' && unit.moves.value > 0) {
    if (!unit.active) {
      transport.send('action', { name: 'InactiveUnit', id: unit.id });
    }

    portal.emit('activate-unit', unit, order);

    return;
  }

  if (outcome === 'not-carried' || outcome === 'not-offered') {
    openWindow(notice, context);
  }
};

/** Opens a notice, which dismisses it: its window, or the window of the order it gives its unit. */
export const openNotice = (
  { value }: PlayerAction,
  context: PlayerActionBehaviourContext
): void | Promise<void> => {
  const notice = value as unknown as Notice,
    { dismiss, unit } = notice,
    order = noticeOrder(notice);

  dismiss();

  if (order !== null && unit !== null) {
    context.complete();

    return giveOrder(notice, unit, order, context);
  }

  openWindow(notice, context);

  context.complete();
};

export default openNotice;
