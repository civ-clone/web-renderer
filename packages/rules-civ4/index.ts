// Civilization IV's worker rules: what the worker client acts on, shows and scores that only its rules have. Imported by
//  the plugin list once the plugins are in (`package.json`'s `civ-clone.rules`), as the other games' are.

import {
  handleCompleteProduction,
  handleSellImprovement,
} from '@civ-clone/ui-worker-client/Client/actions/city';
import {
  autoBuild,
  improvementsOnly,
} from '@civ-clone/base-city-auto-build/lib/autoBuild';
import { Happiness, Unhappiness } from '@civ-clone/civ4/happiness/Yields';
import {
  setWorkerRules,
  WorkerRules,
} from '@civ-clone/ui-worker-client/workerRules';
import City from '@civ-clone/core-city/City';
import CompleteProduction from '@civ-clone/base-treasury/PlayerActions/CompleteProduction';
import SellImprovement from '@civ-clone/base-treasury/PlayerActions/SellImprovement';
import Wonder from '@civ-clone/core-wonder/Wonder';
import { buildingTable } from '@civ-clone/civ4/buildings/buildingTable';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { Noble } from '@civ-clone/civ4/difficulty/Difficulties';
import { reduceYield } from '@civ-clone/core-yield/lib/reduceYields';
import { wonderHistory } from '@civ-clone/base-wonder/lib/wonderHistory';

const wonders = buildingTable
  .map(({ building }) => building as unknown as typeof Wonder)
  .filter((building) => Object.prototype.isPrototypeOf.call(Wonder, building));

/** How many of `city`'s people refuse to work: as many as there's more anger than happiness. */
const angryIn = (city: City): number => {
  const yields = city.yields();

  return Math.min(
    defaultGame.cityGrowth.getByCity(city).size(),
    Math.max(
      0,
      reduceYield(yields, Unhappiness) - reduceYield(yields, Happiness)
    )
  );
};

export const civ4Rules: WorkerRules = {
  actionHandlers: [
    [CompleteProduction, handleCompleteProduction],
    [SellImprovement, handleSellImprovement],
  ],
  saveableClasses: [],
  // A city is never in disorder as a whole: those who are angry don't work, and the rest carry on.
  civilDisorder: () => false,
  autoBuild: (cityBuild, rules) => {
    autoBuild(cityBuild, rules, improvementsOnly);
  },
  citizenMoods: (cityGrowth, specialists) => {
    const angry = angryIn(cityGrowth.city());

    return [
      angry,
      Math.max(
        0,
        cityGrowth.size() -
          angry -
          specialists.getByCity(cityGrowth.city()).length
      ),
      0,
    ];
  },
  // Winning any way at all counts in each part of the score, and the sooner the more.
  conquestBonus: () => null,
  scoreContext: () => 'civ4',
  difficultyLevel: (difficulties) => (difficulties.get() ?? Noble).level(),
  rating: (score) => ({ rating: score, famousLeader: null }),
  needsFuel: () => false,
  wonderHistory: (wonderRegistry, cityImprovements) =>
    wonderHistory(wonders, wonderRegistry, cityImprovements),
  carryOnUnattendedRule: 'civ4-game-end:game-over/carry-on-unattended',
};

setWorkerRules(civ4Rules);

export default civ4Rules;
