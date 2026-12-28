// What a Civ2 trade route carries, for the city screen (#1087). civ2-city keeps the goods on the route. A game saved
//  before it did has them only in this package's own record, a never-discharged pending effect on the city that holds
//  the route, one for each partner (M2d part 2, #1007): still read for a route with no goods of its own, and no longer
//  written. A route older than that record has no goods to show.

import {
  PendingEffect,
  PendingEffectRegistry,
  instance as pendingEffectRegistryInstance,
} from '@civ-clone/core-pending-effect';
import City from '@civ-clone/core-city/City';
import { FOOD } from '@civ-clone/civ2-city/lib/cityGoods';
import TradeRoute from '@civ-clone/core-city/TradeRoute';

export const ROUTE_GOODS = 'ui-rules-civ2:trade-route-goods';

/** The goods `route` carries, by its key, or `null` with none known. */
export const routeGoods = (
  route: TradeRoute,
  pendingEffectRegistry: PendingEffectRegistry = pendingEffectRegistryInstance
): string | null =>
  route.goods() ??
  pendingEffectRegistry
    .getByTarget(route.from())
    .find(
      (effect: PendingEffect): boolean =>
        effect.handler() === ROUTE_GOODS &&
        effect.data().partner === route.to().id()
    )
    ?.data().goods ??
  null;

/** The food `route` adds to the city that holds it each turn: it sends 1 where it carries food. `null` where it doesn't. */
export const routeFood = (route: TradeRoute): number | null =>
  route.goods() === FOOD ? -1 : null;

/** A destroyed city's records go, those it held and those held to it, as civ2-city clears its routes. */
export const forgetRouteGoodsListener =
  (
    pendingEffectRegistry: PendingEffectRegistry = pendingEffectRegistryInstance
  ) =>
  (city: City): void =>
    pendingEffectRegistry
      .getByHandler(ROUTE_GOODS)
      .filter(
        (effect: PendingEffect): boolean =>
          effect.target() === city || effect.data().partner === city.id()
      )
      .forEach((effect: PendingEffect): void =>
        pendingEffectRegistry.unregister(effect)
      );

export default routeGoods;
