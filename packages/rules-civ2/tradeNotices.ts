// What Civ2's rules tell a person of trade: a Caravan's or Freight's delivery, which pays research as well as gold and
//  says when the city wanted the goods, or brings food (#1087); the same told to the city's owner; and a city that can
//  no longer send its food away.

import {
  Notification,
  NotificationContext,
  NotificationTable,
} from '@civ-clone/ui-worker-client/workerRules';
import City from '@civ-clone/core-city/City';
import { Delivery } from '@civ-clone/civ2-city/Rules/Unit/trade-route-established';
import { FOOD } from '@civ-clone/civ2-city/lib/cityGoods';
import Player from '@civ-clone/core-player/Player';

export const tradeNotices = (): NotificationTable => [
  // In place of the shared notice, which speaks of coins alone.
  [
    'unit:trade-route-established',
    (
      ctx: NotificationContext,
      player: Player,
      home: City,
      city: City,
      goods: string,
      bonus: number,
      { demanded, food, returned }: Delivery
    ) => {
      if (ctx.view.owns(player)) {
        return goods === FOOD
          ? new Notification('Unit.trade-route-delivered.food', {
              city,
              food,
              home,
            })
          : new Notification(
              demanded > 0
                ? 'Unit.trade-route-delivered.in-demand'
                : 'Unit.trade-route-delivered',
              { bonus, city, goods, home }
            );
      }

      // Its arrival has made them known to each other.
      return ctx.view.owns(city.player())
        ? new Notification(
            returned === null
              ? 'Unit.trade-route-received'
              : 'Unit.trade-route-received.returned',
            { city, goods, home, player, returned }
          )
        : null;
    },
  ],

  // The city's food ran out while it sent some away: the route ends in place of a famine (civ2-city).
  [
    'city:food-route-ended',
    (ctx: NotificationContext, city: City, partner: City) =>
      ctx.view.owns(city.player())
        ? new Notification('City.food-route-ended', { city, partner })
        : null,
  ],
];

export default tradeNotices;
