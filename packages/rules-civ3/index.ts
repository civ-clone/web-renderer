// Civilization III's worker rules: what the worker client acts on, shows and scores that only its rules have. Imported by
//  the plugin list once the plugins are in (`package.json`'s `civ-clone.rules`), as Civ1's and Civ2's are.

import { answerOrders } from '@civ-clone/civ3/trespass/lib/telling';
import bornContent from '@civ-clone/base-city-happiness/lib/bornContent';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Unit from '@civ-clone/core-unit/Unit';
import { buildableBy } from '@civ-clone/civ3/unit/lib/civilizationUnits';
import notifications from './notifications';
import resisting from '@civ-clone/civ3/culture/lib/resisting';
import registerBuildingStyles from './buildingStyles';
import { rating } from '@civ-clone/civ3/game-end/lib/scoring';
import { citizenSummary } from '@civ-clone/civ3/city-happiness/lib/calculateCitizenState';
import { moodsOf } from '@civ-clone/civ3/city-happiness/lib/moods';
import { handleChooseGovernment, handleRevolution } from './actions/government';
import {
  handleAbandonCity,
  handleDraftCitizen,
  handleHurryWithCitizens,
  handleRazeCity,
} from './actions/people';
import {
  AbandonCity,
  DraftCitizen,
  HurryWithCitizens,
  RazeCity,
} from '@civ-clone/civ3/city-orders/PlayerActions';
import {
  actionTargets,
  pillageTargets,
  stealthChoices,
  targetChoices,
  undiscoveredTargets,
} from './AdditionalData/actionTargets';
import peopleOrders from './AdditionalData/peopleOrders';
import {
  handleCompleteProduction,
  handleSellImprovement,
} from '@civ-clone/ui-worker-client/Client/actions/city';
import {
  globalWarmingNotices,
  setWorkerRules,
  WorkerRules,
} from '@civ-clone/ui-worker-client/workerRules';
import {
  terrainDefenceBonus,
  terrainMoveCost,
} from './AdditionalData/terrainRules';
import AdvanceTaken from '@civ-clone/base-diplomacy/Dialogues/AdvanceTaken';
import Player from '@civ-clone/core-player/Player';
import { callDue } from '@civ-clone/civ3/diplomacy/lib/warCall';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import {
  attitudeLevel,
  attitudeOf,
} from '@civ-clone/civ3/diplomacy/lib/attitude';
import { dependenciesOf } from '@civ-clone/civ3/diplomacy/registerRules';
import sightings from '@civ-clone/civ3/diplomacy/lib/sightings';
import {
  DiplomatAudience,
  FoughtRecord,
  WarCall,
} from '@civ-clone/civ3/diplomacy/Records';
import ChooseGovernment from '@civ-clone/base-player-action-choose-government/ChooseGovernment';
import CompleteProduction from '@civ-clone/base-treasury/PlayerActions/CompleteProduction';
import { Revolution } from '@civ-clone/library-government/PlayerActions';
import SellImprovement from '@civ-clone/base-treasury/PlayerActions/SellImprovement';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { shortfallFactor } from '@civ-clone/civ3/unit/Rules/Unit/validateMove';
import { succeedsShort } from '@civ-clone/base-unit-action-rules/lib/moveShortfall';
import anarchyTurns from './AdditionalData/anarchyTurns';
import warming from './AdditionalData/warming';
import { ClearForest } from '@civ-clone/civ3/unit/Actions';
import { beneathForest } from '@civ-clone/civ3/world/lib/beneath';
import { tooSoonToTalk } from '@civ-clone/civ3/diplomacy/lib/war';
import SendAgent from '@civ-clone/civ3/espionage/PlayerActions/SendAgent';
import PlantedSpy from '@civ-clone/civ3/espionage/Records/PlantedSpy';
import SpiesWatchedFor from '@civ-clone/civ3/espionage/Records/SpiesWatchedFor';
import { handleSendAgent } from './espionage';
import { Mobilise } from '@civ-clone/civ3/mobilisation/PlayerActions';
import { handleMobilise } from './actions/mobilise';
import { TellToLeave } from '@civ-clone/civ3/trespass/PlayerActions';
import { handleTellToLeave } from './actions/tellToLeave';
import peaceBreaks from './AdditionalData/peaceBreaks';
import telling from './AdditionalData/telling';
import autoBuild from '@civ-clone/civ3/city/lib/autoBuild';
import { civilDisorder } from '@civ-clone/civ3/city-happiness/lib/cityStatus';
import civilDisorderDeclared from './AdditionalData/civilDisorderDeclared';
import addsNoResearch from './AdditionalData/addsNoResearch';
import eraData, { cityStyle, cityStyleData, era } from './AdditionalData/era';
import isHuman from '@civ-clone/civ3/difficulty/isHuman';
import { levelOf } from '@civ-clone/civ3/difficulty/level';
import { wonderHistory } from '@civ-clone/civ3/wonder/lib/wonderHistory';
import turnLimitsData from './AdditionalData/turnLimits';
import uncollectedGoldData from './AdditionalData/uncollectedGold';
import nationality from './AdditionalData/nationality';
import walledData, { walled } from './AdditionalData/walled';

export const civ3Rules: WorkerRules = {
  // After the shared ones, in the order the client's `if` chain once tested them among those (#449).
  actionHandlers: [
    [CompleteProduction, handleCompleteProduction],
    [SellImprovement, handleSellImprovement],
    [Revolution, handleRevolution],
    [ChooseGovernment, handleChooseGovernment],
    [HurryWithCitizens, handleHurryWithCitizens],
    [DraftCitizen, handleDraftCitizen],
    [RazeCity, handleRazeCity],
    [AbandonCity, handleAbandonCity],
    [SendAgent, handleSendAgent],
    [Mobilise, handleMobilise],
    [TellToLeave, handleTellToLeave],
  ],
  // What a computer player took in an exchange of knowledge (#453), which meetings were a Diplomat's audience, which
  //  the meeting clock reads (#1797), who has fought whom and a leader's calls to war (#1788), and the spies planted and
  //  looked out for.
  saveableClasses: [
    AdvanceTaken,
    DiplomatAudience,
    FoughtRecord,
    PlantedSpy,
    SpiesWatchedFor,
    WarCall,
  ],
  // A computer player waits for an audience to make a call to war (#1788), as long as the call can still be made: read
  //  from the calls the game holds, so a save keeps them, and one that has lapsed isn't heard as an ordinary meeting,
  //  off the clock.
  audiencesWaiting: (person: Player): Player[] => {
    const dependencies = dependenciesOf(defaultGame);

    return defaultGame.players
      .entries()
      .filter((computer: Player) => callDue(dependencies, computer, person));
  },
  notifications: [...notifications, ...globalWarmingNotices],
  // Whoever is ordered off another's land is asked as their turn starts.
  turnQuestions: (player: Player) => answerOrders(player, defaultGame),
  // Told here, as a city can go over to another civilization of its own accord too, and a peace may be one nobody signed.
  replacesNotices: [
    'city:captured',
    'player:declaration-expired',
    'unit:nuclear-stopped',
  ],
  civilDisorder: (city) => civilDisorder(city) !== null,
  // How a rival's city is drawn, from its owner's era, as one's own is (`style`).
  cityStyle: (city) => cityStyle(city),
  // Whether a rival's city is drawn walled, as last seen, as one's own is (`walled`, #688).
  walled: (city) => walled(city),
  // The age a rival's cities are drawn in, read as its stand-in is sent, as one's own player's is (`era`, D9).
  era: (player) => era(player),
  tooSoonToTalk: (player, other) =>
    tooSoonToTalk(dependenciesOf(defaultGame), player, other),
  // What a forest stands on is what it was planted on.
  actionResult: (action) =>
    action instanceof ClearForest
      ? beneathForest(action.to(), defaultGame)
      : undefined,
  autoBuild: (cityBuild, rules) => autoBuild(cityBuild, rules),
  // While mobilized for war, a city makes more of a unit that fights than of anything else.
  cityBuildYields: true,
  buildableBy: (item, player) =>
    !(item.prototype instanceof Unit) ||
    buildableBy(
      item as typeof Unit,
      player.civilization().sourceClass() as typeof Civilization
    ),
  // Nor do those who resist count against the number born content.
  bornContent: (city) =>
    (bornContent(city, defaultGame.rules) ?? Infinity) +
    resisting(city, defaultGame),
  // Those who resist have no mood that counts.
  citizenMoods: (cityGrowth) =>
    citizenSummary(
      moodsOf(cityGrowth.city(), cityGrowth.city().yields(), defaultGame)
    ),
  // Winning any way at all scores more the sooner it comes, which the score itself has a term for.
  conquestBonus: () => null,
  // Its own numbers for each part of the score.
  scoreContext: () => 'civ3',
  difficultyLevel: (difficulties) => levelOf(difficulties),
  // What another person feels isn't the game's to say.
  attitude: (holder, toward) =>
    isHuman(holder, defaultGame.clients)
      ? null
      : attitudeLevel(attitudeOf(defaultGame, holder, toward)),
  rating: (score, level) => ({
    rating: rating(score, level),
    famousLeader: null,
  }),
  // With any moves left at all.
  shortStepCertain: (unit, cost) =>
    succeedsShort(unit.moves().value(), cost, shortfallFactor, () => 1),
  // Its aircraft fly missions from where they are based.
  needsFuel: () => false,
  // Standing or lost, in Civ1's order (#971), for the Wonders of the World report (#992).
  wonderHistory: (wonders, cityImprovements) =>
    wonderHistory(wonders, cityImprovements),
  carryOnUnattendedRule: 'civ3-game-end:game-over/carry-on-unattended',
  // A save made before the rules kept a `Sighting` of each civilization a player has seen a city of gets them when it's
  //  fixed, as the rules would have kept them (#955). Each is dated the turn of the fix, not when the city was seen, so
  //  nothing dates a first meeting from a `Sighting`.
  repairSightings: (game) => {
    const { cityAppeared } = sightings({
      cityRegistry: game.cities,
      interactionRegistry: game.interactions,
      playerWorldRegistry: game.playerWorlds,
      ruleRegistry: game.rules,
      turn: game.turn,
    });

    // Not a destroyed city, which `entries()` keeps: the live rules find a city by its tile, so never sight one razed.
    game.cities
      .entries()
      .filter((city) => !city.destroyed())
      .forEach((city) => cityAppeared(city));
  },
};

let registered = false;

/** Hands Civilization III's rules to the worker client and registers its AdditionalData: once, however often it is called. */
export const register = (): void => {
  setWorkerRules(civ3Rules);

  if (registered) {
    return;
  }

  registered = true;

  additionalDataRegistryInstance.register(
    anarchyTurns(),
    cityStyleData(),
    civilDisorderDeclared(),
    terrainDefenceBonus(),
    terrainMoveCost(),
    walledData(),
    warming(),
    eraData(),
    addsNoResearch(),
    uncollectedGoldData(),
    turnLimitsData(),
    actionTargets(),
    undiscoveredTargets(),
    pillageTargets(),
    targetChoices(),
    ...stealthChoices(),
    peaceBreaks(),
    telling(),
    peopleOrders(),
    nationality()
  );
  // The tradition each civilization's buildings are built in, for the 3D map.
  registerBuildingStyles();
};

register();

export default civ3Rules;
