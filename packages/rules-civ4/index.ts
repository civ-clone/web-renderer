// Civilization IV's worker rules: what the worker client acts on, shows and scores that only its rules have. Imported by
//  the plugin list once the plugins are in (`package.json`'s `civ-clone.rules`), as the other games' are.

import { approachTold } from './approaches';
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
import {
  AdoptCivics,
  DraftCitizen,
  HurryWithCitizens,
} from '@civ-clone/civ4/civics/PlayerActions';
import { handleAdoptCivics, handleAdoptReligion } from './governing';
import {
  handleDraftWith,
  handleHurryWith,
} from '@civ-clone/ui-worker-client/Client/actions/people';
import { AdoptReligion } from '@civ-clone/civ4/religion/PlayerActions';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import additionalData from './AdditionalData';
import draft from '@civ-clone/civ4/civics/lib/draft';
import { hurryWithCitizens } from '@civ-clone/civ4/civics/lib/hurry';
import notifications from './notifications';
import { attitudeLevel } from '@civ-clone/civ4/diplomacy/lib/attitude';
import { hasDeals } from '@civ-clone/civ4/diplomacy/lib/trading';
import { hasMet } from '@civ-clone/civ4/diplomacy/lib/hasMet';
import { askPerson } from '@civ-clone/civ4/councils/lib/sessions';
import { isComputer } from '@civ-clone/civ4/diplomacy/lib/isComputer';
import {
  goToWar,
  mayDeclareWar,
  willTalk,
} from '@civ-clone/civ4/diplomacy/lib/wars';
import City from '@civ-clone/core-city/City';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import CompleteProduction from '@civ-clone/base-treasury/PlayerActions/CompleteProduction';
import Player from '@civ-clone/core-player/Player';
import SellImprovement from '@civ-clone/base-treasury/PlayerActions/SellImprovement';
import Unit from '@civ-clone/core-unit/Unit';
import Wonder from '@civ-clone/core-wonder/Wonder';
import {
  buildingTable,
  knownBuilding,
} from '@civ-clone/civ4/buildings/buildingTable';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { freeSpecialists } from '@civ-clone/base-city-lifecycle/lib/assignWorkers';
import { knownUnit } from '@civ-clone/civ4/unit/unitTable';
import { unitFor } from '@civ-clone/civ4/unit/lib/training';
import { versionFor } from '@civ-clone/civ4/buildings/lib/buildings';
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
    [AdoptCivics, handleAdoptCivics],
    [AdoptReligion, handleAdoptReligion],
    [CompleteProduction, handleCompleteProduction],
    [DraftCitizen, handleDraftWith((city) => draft(city, defaultGame))],
    [
      HurryWithCitizens,
      handleHurryWith((city) => hurryWithCitizens(city, defaultGame)),
    ],
    [SellImprovement, handleSellImprovement],
  ],
  offerSaid: approachTold,
  // Its state religion and city windows ask for these.
  untoldActions: [AdoptReligion, DraftCitizen, HurryWithCitizens],
  saveableClasses: [],
  notifications,
  // Who did it isn't named before they've been met, and what comes of a Nuclear Plant isn't for want of order.
  replacesNotices: [
    'city:nuclear-meltdown',
    'unit:nuclear-detonation',
    'unit:nuclear-stopped',
  ],
  // A city is never in disorder as a whole: those who are angry don't work, and the rest carry on.
  civilDisorder: () => false,
  autoBuild: (cityBuild, rules) => {
    autoBuild(cityBuild, rules, improvementsOnly);
  },
  // Each civilization has its own version of a unit or two, and of a building, in place of everybody's.
  buildableBy: (item, player) => {
    const unit = knownUnit(item as typeof Unit),
      building = knownBuilding(item as typeof CityImprovement);

    return unit !== null
      ? unitFor(player, unit.entry.class) === unit
      : building === null || versionFor(player, building.kind) === building;
  },
  citizenMoods: (cityGrowth, specialists) => {
    const city = cityGrowth.city(),
      angry = angryIn(city);

    return [
      angry,
      Math.max(
        0,
        cityGrowth.size() -
          angry -
          // Those a civic or a wonder gives it are none of its people.
          Math.max(
            0,
            specialists.getByCity(city).length - freeSpecialists(city)
          )
      ),
      0,
    ];
  },
  // Winning any way at all counts in each part of the score, and the sooner the more.
  conquestBonus: () => null,
  scoreContext: () => 'civ4',
  difficultyLevel: (difficulties) => (difficulties.get() ?? Noble).level(),
  // What a council wants of them, for a game loaded again with that unanswered: whoever is being asked isn't asked twice.
  //  Saying nothing is an answer too, so their turn doesn't wait for one.
  turnQuestions: async (player: Player): Promise<void> => {
    askPerson(player, defaultGame).catch(console.error);
  },
  // Its scores are many times any other game's, and it says nothing of what one's as good as: set beside theirs in the
  //  Hall of Fame, as anything with a rating is, one would always come first.
  rating: () => null,
  needsFuel: () => false,
  // What another person feels isn't the game's to say.
  attitude: (holder, toward) =>
    !isComputer(holder, defaultGame) || !hasMet(holder, toward, defaultGame)
      ? null
      : attitudeLevel(holder, toward, defaultGame),
  // Nobody can set foot on the land of somebody at peace who hasn't opened their borders, so war is declared first.
  mayDeclareWar: (player, other) => mayDeclareWar(player, other, defaultGame),
  declareWar: (player, other) => goToWar(player, other, defaultGame),
  // Each leader has its own idea of how long that is. Another person is never said to refuse, nor is anybody where there'd
  //  be no talking to them later either.
  tooSoonToTalk: (player, other) =>
    hasDeals(defaultGame) &&
    isComputer(other, defaultGame) &&
    hasMet(player, other, defaultGame) &&
    !willTalk(other, player, defaultGame),
  // They meet as their units or borders do, and not by a city on a map somebody gave them.
  seenCityMeets: false,
  wonderHistory: (wonderRegistry, cityImprovements) =>
    wonderHistory(wonders, wonderRegistry, cityImprovements),
  carryOnUnattendedRule: 'civ4-game-end:game-over/carry-on-unattended',
};

setWorkerRules(civ4Rules);
additionalDataRegistryInstance.register(...additionalData());

export default civ4Rules;
