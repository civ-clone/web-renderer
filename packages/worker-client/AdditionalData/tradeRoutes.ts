import {
  TradeRouteRegistry,
  instance as tradeRouteRegistryInstance,
} from '@civ-clone/core-city/TradeRouteRegistry';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import TradeRoute from '@civ-clone/core-city/TradeRoute';
import Yield from '@civ-clone/core-yield/Yield';
import { currentWorkerRules } from '../workerRules';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

export type TradeRouteSummary = {
  civilization: string;
  // The food it adds to the city each turn, in place of trade: below 0 for one that sends food away. Only under rules
  //  with routes of food (Civ2's, #1087).
  food?: number;
  // What the route carries, by its key, under rules that keep it (Civ2's, M2d part 2): absent otherwise.
  goods?: string;
  name: string;
  trade: number;
};

/**
 * The trade routes a city holds, each with its partner's name and the trade it adds, for the city screen (#57). The
 * routes themselves aren't sent, and a partner can be a city the player knows only by name. The trade is what the
 * ruleset's route rule added to the city's yields, whose provider is the partner's id: all of it for the only route to a
 * partner, and the next of them for each where there's more than one, as the rule goes through them in this order.
 */
export const tradeRoutes = (
  tradeRouteRegistry: TradeRouteRegistry = tradeRouteRegistryInstance
): AdditionalData =>
  new AdditionalData(City, 'tradeRoutes', (city: City): TradeRouteSummary[] => {
    const routes = tradeRouteRegistry.getByCity(city);

    if (routes.length === 0) {
      return [];
    }

    const values = city
      .yields()
      .flatMap((cityYield: Yield) => cityYield.values());

    const rules = currentWorkerRules(),
      foodOf = (route: TradeRoute): number | null =>
        rules?.tradeRouteFood?.(route) ?? null;

    return routes.map((route: TradeRoute): TradeRouteSummary => {
      const partner = route.to(),
        goods = rules?.tradeRouteGoods?.(route) ?? null,
        food = foodOf(route),
        together = routes.filter((other) => other.to() === partner),
        added = values
          .filter(([, provider]) => provider === partner.id())
          .map(([value]) => value);

      return {
        civilization: typeNameOf(
          partner.originalPlayer().civilization().sourceClass()
        ),
        ...(food === null ? {} : { food }),
        ...(goods === null ? {} : { goods }),
        name: partner.name(),
        trade:
          food !== null
            ? 0
            : together.length > 1
            ? added[together.indexOf(route)] ?? 0
            : added.reduce((total, value) => total + value, 0),
      };
    });
  });

export default tradeRoutes;
