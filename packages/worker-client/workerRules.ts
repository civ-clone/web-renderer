// What the worker client needs from the rule set a game is played with (#865), which it no longer imports itself: the
//  rule set's worker package (civ.one's is `@civ-clone/ui-rules-civ1`) hands these in with `setWorkerRules` when it is
//  loaded, alongside the plugins. Everything here is the rule set's own: what every rule set shares, the client acts
//  on itself.

import type Offer from '@civ-clone/base-diplomacy/Offer';
import type { ActionHandler } from './Client/actions/ActionContext';
import type City from '@civ-clone/core-city/City';
import type CityGrowth from '@civ-clone/core-city-growth/CityGrowth';
import type CityBuild from '@civ-clone/core-city-build/CityBuild';
import type { IBuildable as Buildable } from '@civ-clone/core-city-build/Buildable';
import type { GameDifficultyRegistry } from '@civ-clone/core-difficulty/GameDifficultyRegistry';
import type { GameResultRegistry } from '@civ-clone/core-turn-based-game/GameResultRegistry';
import type Player from '@civ-clone/core-player/Player';
import type Government from '@civ-clone/core-government/Government';
import type PlayerAction from '@civ-clone/core-player/PlayerAction';
import type { PlayerWorldRegistry } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import type RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import type { SaveableClass } from '@civ-clone/core-data-object/ClassRegistry';
import type { SpecialistRegistry } from '@civ-clone/core-city/SpecialistRegistry';
import type TradeRoute from '@civ-clone/core-city/TradeRoute';
import type Terrain from '@civ-clone/core-terrain/Terrain';
import type Unit from '@civ-clone/core-unit/Unit';
import type UnitAction from '@civ-clone/core-unit/Action';
import type Wonder from '@civ-clone/core-wonder/Wonder';
import type { WonderRegistry } from '@civ-clone/core-wonder/WonderRegistry';
import type { CityImprovementRegistry } from '@civ-clone/core-city-improvement/CityImprovementRegistry';
import type { InteractionRegistry } from '@civ-clone/core-diplomacy/InteractionRegistry';
import type { PlayerGovernmentRegistry } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import type { Treaty } from '@civ-clone/ui-protocol/reports';
import type { UnitStats } from '@civ-clone/ui-protocol/civilopedia';
import type {
  BuildingStyle,
  Era,
  EraShares,
} from '@civ-clone/ui-protocol/types';
import type { NotificationTable } from './Client/notifications/NotificationContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import type Turn from '@civ-clone/core-turn-based-game/Turn';
import type { Game } from '@civ-clone/core-game/Game';

export type PlayerActionType = new (...args: any[]) => PlayerAction;

export type { BuildingStyle, Era, EraShares, Treaty };

// What a rule set's own notices are made of (`notifications`), so a rule set's worker rules needn't reach past the
//  worker client.
export type {
  NotificationContext,
  NotificationTable,
} from './Client/notifications/NotificationContext';
export { Notification };
export { civilWarNotices } from './Client/notifications/civilWar';
export { globalWarmingNotices } from './Client/notifications/globalWarming';

/** The registries the relations between players are read from. */
export type RelationRegistries = {
  interactionRegistry: InteractionRegistry;
  ruleRegistry: RuleRegistry;
  turn: Turn;
};

/** A Wonder as the rule set's history of them gives it: standing (in `city`, `owner`'s), lost with its city, or never built. */
export type WonderStatus = {
  type: typeof Wonder;
  state: 'standing' | 'lost' | 'never';
  city: City | null;
  owner: Player | null;
};

export type WorkerRules = {
  /** The rule set's own player actions and what acts on each, tried after the ones every rule set shares. */
  actionHandlers: [PlayerActionType, ActionHandler<any>][];
  /**
   * Those of the player's actions the page isn't sent: given only from a window that asks what there is as it's opened.
   *  What one acts on needn't then be something the page holds, as all else it's told of an action is a ref (#411).
   */
  untoldActions?: PlayerActionType[];
  /** The classes of the rule set's own that a save can name, registered with the shared ones. */
  saveableClasses: SaveableClass[];
  /** Whether the rules have declared `city` in civil disorder, which only changes at the start of a turn. */
  civilDisorder: (city: City) => boolean;
  /** A city on Auto chooses its next build: from `mode`'s items, under rules with a choice of them (M2c). */
  autoBuild: (cityBuild: CityBuild, rules: RuleRegistry, mode?: string) => void;
  /** The city's citizens as `[unhappy, content, happy]`, its specialists left out. */
  citizenMoods: (
    cityGrowth: CityGrowth,
    specialists: SpecialistRegistry
  ) => [number, number, number];
  /**
   * How many of `city`'s citizens are born content, its next one being born unhappy at that size, for the High Council's
   *  warnings (#2122). `null`, or without it, where the rules don't say: then nobody is warned of it.
   */
  bornContent?: (city: City) => number | null;
  /**
   * Whether `player` may ever build `item`, a class of unit, improvement or Wonder: not where it's another
   *  civilization's own. Without it, they may build anything.
   */
  buildableBy?: (item: Function, player: Player) => boolean;
  /** What conquering the world would score `player`, or `null` while it can't. */
  conquestBonus: (
    player: Player,
    gameResults: GameResultRegistry,
    playerWorlds: PlayerWorldRegistry,
    rules: RuleRegistry
  ) => number | null;
  /** The game's difficulty as a number, lowest 0. */
  difficultyLevel: (difficulties: GameDifficultyRegistry) => number;
  /**
   * The rating a final score gives at a difficulty level, and the famous leader it compares with (`null`: none), or the
   *  title it earns (a `RatingTitle.` key) under rules that rank by titles. `null` under rules that don't rate one: then it
   *  isn't entered in the Hall of Fame either.
   */
  rating: (
    score: number,
    level: number
  ) => {
    rating: number;
    famousLeader: string | null;
    title?: string | null;
  } | null;
  /**
   * Whether `unit`, short of the `cost` in moves of a step, is certain to make it all the same, whatever the rules' draw
   *  (#968): asked of the rules' own function, without spending any moves. Certain where the rules don't say.
   */
  shortStepCertain?: (unit: Unit, cost: number) => boolean;
  /**
   * The numbers a type of unit has under these rules beside those every rule set gives (`UnitStats`), for the
   *  Civilopedia and the lists that show them: Civ2's hit points, firepower and fuel. Under rules without it, none.
   */
  unitTypeStats?: (
    UnitType: typeof Unit,
    rules: RuleRegistry
  ) => Pick<UnitStats, 'hitPoints' | 'firepower' | 'fuel'>;
  /** Whether `unit` needs fuel, so a loss at the end of a turn was running out of it rather than being lost at sea. */
  needsFuel: (unit: Unit) => boolean;
  /** Every Wonder ever built, standing or lost, in the order the rule set's Wonders report lists them (#971, #992). */
  wonderHistory: (
    wonders: WonderRegistry,
    cityImprovements: CityImprovementRegistry
  ) => WonderStatus[];
  /**
   * The id of the rule set's `GameOver` rule that carries a game nobody plays on past its ending, its score final. A
   *  watched game disables it, so that it stops at its ending as a played one does (#606).
   */
  carryOnUnattendedRule: string;
  /**
   * Which wording explains a score term (`null`: the conquest bonus), as a translation context, where the rule set's
   *  numbers aren't the ones the shared wording gives (Civ2's, M2e). None by default.
   */
  scoreContext?: (term: string | null, rules: RuleRegistry) => string | null;
  /**
   * Anything the rule set adds to an item in a city's build list (M2c): what changing the build to it would leave as
   *  progress (`progressAfterChange`), for rules that take part of it. None by default.
   */
  buildItemDetails?: (
    cityBuild: CityBuild,
    Item: Buildable,
    rules: RuleRegistry
  ) => { progressAfterChange?: number; goldPerTurn?: number };
  /** Whether a square yields each city its own figures (`City.squareYields`, Civ2), so a city goes again when a square in its radius changes. Not by default. */
  citySquareYields?: boolean;
  /** Whether a city's yields can depend on what it's building (Civ2's Palace, with no capital), so a city goes again when its build changes. Not by default. */
  cityBuildYields?: boolean;
  /** Whether what's sent of a city can depend on its owner's advances (Civ2's supply and demand, with Trade), so a player's cities go again when they learn one. Not by default. */
  cityDataByAdvance?: boolean;
  /** Whether a trade route can move food (Civ2's), so a delivery sends every city of ours again: a full city's new route takes the place of one, whose far end, any player's, gets that food no more. Not by default. */
  tradeRoutesMoveFood?: boolean;
  /** A city taken off Auto, for rules that keep more than the flag (Civ2's Auto mode, M2c). Nothing by default. */
  autoBuildStopped?: (cityBuild: CityBuild) => void;
  /** Whether a city that grows while it celebrates is told so (Civ2's rapture growth). Not by default. */
  celebrationGrowthNotice?: boolean;
  /** How a city is drawn, for a rival's city, which goes without the rule set's own city data. None by default. */
  cityStyle?: (city: City) => object | null;
  /**
   * Whether the map draws a city walled (#688), for a rival's city, which goes without the rule set's own city data:
   *  the same as its `walled` AdditionalData says of one's own. Under rules without it, a rival's city goes as it always
   *  has, with no say.
   */
  walled?: (city: City) => boolean;
  /**
   * The age `player` is in, which the map draws their cities in (D9): sent as the `era` AdditionalData of your own
   *  player, and on a rival's stand-in, read as it's sent. Under rules without it, a player goes with none.
   */
  era?: (player: Player) => Era;
  /**
   * How much `player` knows of every age up to and including their own (`era`), from 0 to 1 each, which the map builds
   *  their cities' houses in by (`lotEraOf`): sent as the `eraShares` AdditionalData of your own player, and on a rival's
   *  stand-in. Under rules without it, a player's cities are all in their age.
   */
  eraShares?: (player: Player) => EraShares;
  /**
   * The terrain `action` leaves behind, where it depends on the tile, as what is under a forest does in Civ3. By default,
   *  and where this gives `undefined`, what the action's class says (`result`).
   */
  actionResult?: (action: UnitAction) => typeof Terrain | undefined;
  /**
   * Whether the war `player` and `other` are at has only just begun, so that neither will talk yet, which the player is
   *  told when they ask to. Never, by default.
   */
  tooSoonToTalk?: (player: Player, other: Player) => boolean;
  /**
   * Whether `player` may declare war on `other` from the Foreign Advisor, and doing so, which says whether it was. Not by
   *  default: in the other games a war starts with an attack, or in talks.
   */
  mayDeclareWar?: (player: Player, other: Player) => boolean;
  declareWar?: (player: Player, other: Player) => boolean;
  /**
   * Whether having seen a city a player holds or founded counts as meeting them, for naming them (`hasMet`). Yes by
   *  default, as the client has always had it (Civ1); Civ2's rules say no, as the Apollo Program shows every city
   *  without making contact (#1067).
   */
  seenCityMeets?: boolean;
  /**
   * Gives a game saved before the rules kept their `Sighting`s those it would have: made when a save from then is fixed
   *  (`saveRepair.ts`), never on an ordinary load. Civ1's keep one of each civilization a player has seen a city of
   *  (#955).
   */
  repairSightings?: (game: Game) => void;
  /**
   * Gives a game saved before the rules kept their `TemporaryEmbassy`s those it would have, and drops what they kept
   *  before, made as `repairSightings` is. Civ2's: one with every other player for the owner of Marco Polo's Embassy
   *  or the United Nations, only while it owns it (#2050), in place of the `Sighting`s civ2-wonder 0.1.10 kept (#2042).
   */
  repairTemporaryEmbassies?: (game: Game) => void;
  /**
   * The engine events by which a computer player asks for an audience with a person (each with the computer player and
   *  the person), which the person's client opens at the start of their turn, led by the computer player. None by
   *  default, where computer players talk only when their units meet.
   */
  audienceEvents?: string[];
  /**
   * The computer players with an audience waiting with `person`, as the game holds them, asked at each of the person's
   *  hand-overs and heard with those `audienceEvents` asked for. Read from the game, so a save keeps them. None by
   *  default. Civ1's computer players wait for one to make a call to war, until it lapses; Civ2's for each audience
   *  they've asked for and not had.
   */
  audiencesWaiting?: (person: Player) => Player[];
  /**
   * The rule set's own notices: its engine events and how each is told, registered after every rule set's own, in this
   *  order. None by default.
   */
  notifications?: NotificationTable;
  /** Events every rule set tells of that this one's `notifications` tell of in their place. None by default. */
  replacesNotices?: string[];
  /**
   * A revolution the rules offer when an advance makes a government available: the engine event that offers it (with
   *  the player and the government), and accepting it, which starts the revolution as the rules have it. None by
   *  default: Civ1's rules make no offer.
   */
  revolutionOffer?: {
    event: string;
    accept: (
      player: Player,
      GovernmentType: typeof Government,
      rules: RuleRegistry
    ) => void;
  };
  /**
   * A chance the rules give the victim of an incident to answer it (Civ2's: an espionage incident under a treaty offers
   *  war, or the end of an alliance): the engine event that makes it, which of its arguments the offer is (`null` for
   *  none), and the answers. None by default: Civ1's rules make no such offer.
   */
  incidentOffer?: {
    event: string;
    offer: (...args: any[]) => {
      perpetrator: Player;
      victim: Player;
      alliance: boolean;
    } | null;
    // Whether the offer is still open: the rules may answer it themselves in the same move (a war that follows).
    pending: (perpetrator: Player, victim: Player) => boolean;
    // The offers still open to `victim`, as the game keeps them: asked at each of its hand-overs, so one open when the
    //  game was saved is asked after a load.
    open?: (victim: Player) => {
      perpetrator: Player;
      victim: Player;
      alliance: boolean;
    }[];
    accept: (perpetrator: Player, victim: Player) => void;
    decline: (perpetrator: Player, victim: Player) => void;
  };
  /**
   * What the rules say of an offer put to a person besides what's on it, as plain data for the set's page part to word
   *  (`registerOfferSaying`), or `null`. None by default. Civ4's: why a leader has come to them.
   */
  offerSaid?: (offer: Offer) => object | null;
  /**
   * Has `player` asked what the rules are waiting to hear from them, if they aren't being already, and settles once it's all
   *  answered. Called as each of their turns is handed over, whose end waits for it, and so after a load, when nobody is being
   *  asked what they were as the game was saved. None by default. Civ3's: orders to leave another's land.
   */
  turnQuestions?: (player: Player) => Promise<unknown>;
  /** The goods a trade route carries, by its key, or `null`. None by default. */
  tradeRouteGoods?: (route: TradeRoute) => string | null;
  /** The food a trade route adds to the city that holds it each turn, or `null` for one of trade. None by default. */
  tradeRouteFood?: (route: TradeRoute) => number | null;
  /**
   * Whether `player` may open talks with `other` (from the Foreign Advisor), under rules where a person can (Civ2's).
   *  Not by default: in Civ1 only the computer players open talks (#1071). A `MayOpenTalks` rule may allow it too, such
   *  as an add-on's (`lib/mayOpenTalks`).
   */
  mayOpenTalks?: (
    player: Player,
    other: Player,
    registries: RelationRegistries
  ) => boolean;
  /**
   * Where `player` and `other` stand, for the reports and the talks. By default at peace while a `Peace` is in force
   *  between them, and otherwise at war, as v474.05 has it for any two who have met.
   */
  treaty?: (
    player: Player,
    other: Player,
    registries: RelationRegistries
  ) => Treaty;
  /**
   * How `holder` feels toward `toward`, as one of nine bands (0 the warmest) or the name of one of the rules' own
   *  (`Attitude.<name>` has its words), or `null` with no feeling kept. None by default.
   */
  attitude?: (
    holder: Player,
    toward: Player,
    registries: RelationRegistries
  ) => number | string | null;
  /** `player`'s reputation, 0 the best to 7 the worst, or `null`. None by default. */
  reputation?: (
    player: Player,
    registries: RelationRegistries
  ) => number | null;
  /** What `player`'s leader is called under their government, as a translation key, or `null`. None by default. */
  leaderTitle?: (
    player: Player,
    rules: RuleRegistry,
    playerGovernments: PlayerGovernmentRegistry
  ) => string | null;
};

let current: WorkerRules | null = null;

/** The rule set's worker package hands in its rules, once, when it is loaded. */
export const setWorkerRules = (rules: WorkerRules): void => {
  current = rules;
};

/** The rules the game is played with, or `null` before any are loaded: for what may be asked before a game, too. */
export const currentWorkerRules = (): WorkerRules | null => current;

/** The rules the game is played with: the client asks for them only once a game is under way, after they're in. */
export const workerRules = (): WorkerRules => {
  if (current === null) {
    throw new Error(
      "No rule set's worker rules were loaded: the plugin list imports them (package.json `civ-clone.rules`)."
    );
  }

  return current;
};

export default workerRules;
