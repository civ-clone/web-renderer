import { ListedGoods, TradeGoods } from '@civ-clone/civ2-city/lib/cityGoods';
import {
  PlayerResearchRegistry,
  instance as playerResearchRegistryInstance,
} from '@civ-clone/core-science/PlayerResearchRegistry';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import { Trade } from '@civ-clone/civ2-science/Advances';
import Unit from '@civ-clone/core-unit/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

// Civ2's supply and demand (#1087), for the city screen and a Caravan or Freight. Only Civ2's rules register these, so
//  a Civ1 city's or unit's payload has none of the keys and is as it was.

/**
 * What the city supplies and demands (civ2-city's `TradeGoods`), or `null` until its owner knows Trade, as the
 *  original's city screen shows neither before then (`city_window.cpp`).
 */
export const cityTradeGoods = (
  tradeGoods: TradeGoods = TradeGoods.of(defaultGame),
  playerResearchRegistry: PlayerResearchRegistry = playerResearchRegistryInstance
): AdditionalData =>
  new AdditionalData(
    City,
    'tradeGoods',
    (
      city: City
    ): { supplies: ListedGoods[]; demands: ListedGoods[] } | null => {
      try {
        if (
          !playerResearchRegistry.getByPlayer(city.player()).completed(Trade)
        ) {
          return null;
        }
      } catch (e) {
        // An owner with no research, such as the Barbarians.
        return null;
      }

      return {
        supplies: tradeGoods.supplies(city),
        demands: tradeGoods.demands(city),
      };
    }
  );

/** What a Caravan or Freight carries, by its `TradeRoute.goods.*` key; `null` for any other unit. */
export const unitGoods = (
  tradeGoods: TradeGoods = TradeGoods.of(defaultGame)
): AdditionalData =>
  new AdditionalData(Unit, 'goods', (unit: Unit): string | null =>
    tradeGoods.cargo(unit)
  );
