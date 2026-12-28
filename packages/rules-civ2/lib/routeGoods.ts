// What a Civ2 trade route carries, for the city screen (#1087). civ2-city keeps the goods on the route. A game saved
//  before it did has them only in a record this package kept, a pending effect on the city that holds the route (M2d
//  part 2, #1007): civ2-city's `lib/olderRouteGoods` reads it, and puts it on the route at the next delivery.

import {
  PendingEffect,
  PendingEffectRegistry,
  instance as pendingEffectRegistryInstance,
} from '@civ-clone/core-pending-effect';
import City from '@civ-clone/core-city/City';
import { FOOD } from '@civ-clone/civ2-city/lib/cityGoods';
import { ROUTE_GOODS } from '@civ-clone/civ2-city/lib/olderRouteGoods';
import TradeRoute from '@civ-clone/core-city/TradeRoute';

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

export default routeFood;
