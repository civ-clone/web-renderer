// Civ1's worker rules (#865): what the worker client acts on, shows and scores that only Civ1's rules have. Imported by
//  the plugin list once the plugins are in (`package.json`'s `civ-clone.rules`), which hands them to the client and
//  registers Civ1's AdditionalData, as a plugin registers its own when it is imported.

import registerBuildingStyles from './buildingStyles';
import {
  FAMOUS_LEADERS,
  famousLeader,
  rating,
} from '@civ-clone/civ1-game-end/lib/scoring';
import {
  calculateCitizenState,
  citizenSummary,
} from '@civ-clone/civ1-city-happiness/lib/calculateCitizenState';
import { handleChooseGovernment, handleRevolution } from './actions/government';
import {
  handleCompleteProduction,
  handleSellImprovement,
} from '@civ-clone/ui-worker-client/Client/actions/city';
import {
  civilWarNotices,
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
import { callDue } from '@civ-clone/civ1-diplomacy/lib/warCall';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { dependenciesOf } from '@civ-clone/civ1-diplomacy/registerRules';
import sightings from '@civ-clone/civ1-diplomacy/lib/sightings';
import {
  DiplomatAudience,
  FoughtRecord,
  WarCall,
} from '@civ-clone/civ1-diplomacy/Records';
import ChooseGovernment from '@civ-clone/base-player-action-choose-government/ChooseGovernment';
import CompleteProduction from '@civ-clone/base-treasury/PlayerActions/CompleteProduction';
import { Revolution } from '@civ-clone/library-government/PlayerActions';
import SellImprovement from '@civ-clone/base-treasury/PlayerActions/SellImprovement';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { aircraftRange } from '@civ-clone/civ1-unit/Rules/Player/turnEnd';
import { shortfallFactor } from '@civ-clone/civ1-unit/Rules/Unit/validateMove';
import { succeedsShort } from '@civ-clone/base-unit-action-rules/lib/moveShortfall';
import anarchyTurns from './AdditionalData/anarchyTurns';
import warming from './AdditionalData/warming';
import autoBuild from '@civ-clone/civ1-city/lib/autoBuild';
import { civilDisorder } from '@civ-clone/civ1-city-happiness/lib/cityStatus';
import civilDisorderDeclared from './AdditionalData/civilDisorderDeclared';
import conquestBonusFor from '@civ-clone/civ1-game-end/lib/conquestBonusFor';
import extraResearchData from './AdditionalData/extraResearch';
import eraData, { era, eraShares, eraSharesData } from './AdditionalData/era';
import { contentCitizens, levelOf } from '@civ-clone/civ1-difficulty/level';
import { wonderHistory } from '@civ-clone/civ1-wonder/lib/wonderHistory';
import uncollectedGoldData from './AdditionalData/uncollectedGold';
import walledData, { walled } from './AdditionalData/walled';

export const civ1Rules: WorkerRules = {
  // After the shared ones, in the order the client's `if` chain once tested them among those (#449).
  actionHandlers: [
    [CompleteProduction, handleCompleteProduction],
    [SellImprovement, handleSellImprovement],
    [Revolution, handleRevolution],
    [ChooseGovernment, handleChooseGovernment],
  ],
  // What a computer player took in an exchange of knowledge (#453), which meetings were a Diplomat's audience, which
  //  the meeting clock reads (#1797), and who has fought whom and a leader's calls to war (#1788).
  saveableClasses: [AdvanceTaken, DiplomatAudience, FoughtRecord, WarCall],
  // A leader asking for an audience to call the person to its war (#1788).
  // A computer player waits for an audience to make a call to war (#1788), as long as the call can still be made: read
  //  from the calls the game holds, so a save keeps them, and one that has lapsed isn't heard as an ordinary meeting,
  //  off the clock.
  audiencesWaiting: (person: Player): Player[] => {
    const dependencies = dependenciesOf(defaultGame);

    return defaultGame.players
      .entries()
      .filter((computer: Player) => callDue(dependencies, computer, person));
  },
  // A civil war (civ1-game-end, #125).
  notifications: [...civilWarNotices, ...globalWarmingNotices],
  civilDisorder: (city) => civilDisorder(city) !== null,
  // Whether a rival's city is drawn walled, as last seen, as one's own is (`walled`, #688).
  walled: (city) => walled(city),
  // The age a rival's cities are drawn in, read as its stand-in is sent, as one's own player's is (`era`, D9).
  era: (player) => era(player),
  // How much of it and the ages before it they know, so their cities' houses come up to it a few at a time
  //  (`eraShares`).
  eraShares: (player) => eraShares(player),
  autoBuild: (cityBuild, rules) => autoBuild(cityBuild, rules),
  citizenMoods: (cityGrowth, specialists) =>
    citizenSummary(
      calculateCitizenState(cityGrowth, cityGrowth.city().yields(), specialists)
    ),
  // As the level has it for a person. A large empire has fewer, which isn't counted: it only leaves a warning out.
  bornContent: () => contentCitizens(levelOf(defaultGame.difficulty), true),
  conquestBonus: (player, gameResults, playerWorlds, rules) =>
    conquestBonusFor(player, gameResults, playerWorlds, rules),
  difficultyLevel: (difficulties) => levelOf(difficulties),
  rating: (score, level) => {
    const value = rating(score, level),
      leaderIndex = famousLeader(value);

    return {
      rating: value,
      famousLeader: leaderIndex === null ? null : FAMOUS_LEADERS[leaderIndex]!,
    };
  },
  // With at least half the step's cost left (`validateMove`): the rules' own draw, at its worst (#968).
  shortStepCertain: (unit, cost) =>
    succeedsShort(unit.moves().value(), cost, shortfallFactor, () => 1),
  needsFuel: (unit) =>
    aircraftRange.some(([UnitType]) => unit instanceof UnitType),
  // Standing or lost, in Civ1's order (#971), for the Wonders of the World report (#992).
  wonderHistory: (wonders, cityImprovements) =>
    wonderHistory(wonders, cityImprovements),
  carryOnUnattendedRule: 'civ1-game-end:game-over/carry-on-unattended',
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

/** Hands Civ1's rules to the worker client and registers its AdditionalData: once, however often it is called. */
export const register = (): void => {
  setWorkerRules(civ1Rules);

  if (registered) {
    return;
  }

  registered = true;

  additionalDataRegistryInstance.register(
    anarchyTurns(),
    civilDisorderDeclared(),
    terrainDefenceBonus(),
    terrainMoveCost(),
    walledData(),
    warming(),
    eraData(),
    eraSharesData(),
    // What the research estimates add where research counts twice, on Chieftain (#174).
    ...extraResearchData(),
    uncollectedGoldData()
  );
  // The tradition each civilization's buildings are built in, for the 3D map.
  registerBuildingStyles();
};

register();

export default civ1Rules;
