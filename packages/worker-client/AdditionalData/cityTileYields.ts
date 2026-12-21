import AdditionalDataRegistry, {
  instance as additionalDataRegistryInstance,
} from '@civ-clone/core-data-object/AdditionalDataRegistry';
import {
  RuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import CityTileYield from '@civ-clone/core-city/Rules/CityTileYield';
import Tile from '@civ-clone/core-world/Tile';
import Yield from '@civ-clone/core-yield/Yield';
import { currentWorkerRules } from '../workerRules';

/** A tile's yields as the city that works it gets them: by name and amount, as the map draws a tile's. */
export type SquareYields = {
  x: number;
  y: number;
  yields: { _: string; value: number }[];
};

/**
 * Each tile in the city's radius, with what it yields this city (`City#tileYields`: the tile's own yields through the
 *  `CityTileYield` rules, Civ2's Harbour, Supermarket, Colossus and celebration, or a plugin's golden age), which
 *  differs from what the tile yields on its own (`Tile#yields`), which the map and the tooltip otherwise show.
 */
export const citySquareYields = (): AdditionalData =>
  new AdditionalData(City, 'squareYields', (city: City): SquareYields[] => {
    const rules = city.tileYieldRules();

    return city
      .tiles()
      .entries()
      .map(
        (tile: Tile): SquareYields => ({
          x: tile.x(),
          y: tile.y(),
          yields: city.tileYields(tile, rules).map((tileYield: Yield) => ({
            _: tileYield.constructor.name,
            value: tileYield.value(),
          })),
        })
      );
  });

// Registered here, for rules that don't send them themselves: once, as it can't be taken out again.
let shared = false;

/**
 * Has each of the player's cities send what its tiles yield it (`squareYields`) under rules that don't already
 *  (`WorkerRules.citySquareYields`: Civ1's), from when the game first has a `CityTileYield` rule: a plugin's, such as
 *  a golden age's or a belief's, which can come mid-game. Until then a city's payload is as it was, with no such key.
 *  Asked as each patch goes. Whether they are sent so.
 */
export const shareTileYields = (
  rules: RuleRegistry = ruleRegistryInstance,
  additionalData: AdditionalDataRegistry = additionalDataRegistryInstance
): boolean => {
  if (shared) {
    return true;
  }

  if (
    currentWorkerRules()?.citySquareYields === true ||
    rules.get(CityTileYield).length === 0
  ) {
    return false;
  }

  shared = true;
  additionalData.register(citySquareYields());

  return true;
};

/**
 * Whether each of the player's cities sends what its tiles yield it (`squareYields`): the rules' own
 *  (`WorkerRules.citySquareYields`), or since a plugin's `CityTileYield` rule came (`shareTileYields`).
 */
export const sendsTileYields = (): boolean =>
  currentWorkerRules()?.citySquareYields === true || shared;

export default citySquareYields;
