import { Direction, EdgeDirection, TopologyId } from './topology';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';

export type PlainObject = {
  [key: string]: any;
};

export interface Entity<Types = string> {
  _: Types;
  __: string[];
}

export interface EntityInstance<Types = string> extends Entity<Types> {
  id: string;
}

// `angry` only under rules that have angry citizens (Civ2, M2c): an unhappy citizen beyond what the city's size allows for.
export type CitizenMood = 'unhappy' | 'content' | 'happy' | 'angry';

// The happy, unhappy and angry citizens after one of the rules' stages of happiness (Civ2's: 'base', 'luxuries',
//  'buildings', 'units', 'wonders'). `unhappy` counts the angry ones too.
export interface CitizenStage {
  name: string;
  happy: number;
  unhappy: number;
  angry: number;
}

// How a city is drawn, under rules with eras (Civ2, M2c, and Civ3): its row of city sprites, its citizens' row, and whether it's
//  drawn a size larger (a capital, as the rules have it).
export interface CityStyle {
  era: 'ancient' | 'medieval' | 'industrial' | 'modern';
  people: 'ancient' | 'renaissance' | 'industrial' | 'modern';
  // Whose faces its citizens have, for a set of art with each culture's (Civ3's). Missing under rules without.
  culture?: string;
  larger: boolean;
}

// A player's age, which its cities are drawn in, as the rules decide it (D9): Civ1's by its advance tiers, Civ2's by
//  its citizens' row, which has no classical or medieval.
export type Era =
  | 'ancient'
  | 'classical'
  | 'medieval'
  | 'renaissance'
  | 'industrial'
  | 'modern';

/** How much of each age a player knows, from 0 to 1, for every age up to and including their own. */
export type EraShares = { [era in Era]?: number };

export interface City extends EntityInstance<'City'> {
  name: string;
  build: CityBuild;
  celebrateLeader: boolean;
  // The working citizens' moods, from the engine's civ1-city-happiness `citizens` data, and for each Happiness or
  //  Unhappiness yield the moods once it and those before it are applied. Absent under rules that don't send it.
  citizens?: {
    moods: CitizenMood[];
    causes: { yield: Yield; moods: CitizenMood[] }[];
    // The counts after each of the rules' stages, under rules that have them (Civ2, M2c).
    stages?: CitizenStage[];
  };
  civilDisorder: boolean;
  // Whether the engine has declared the city in civil disorder (#193), as the
  // map shows it. `civilDisorder` is whether it would riot as things stand.
  civilDisorderDeclared: boolean;
  growth: CityGrowth;
  improvements: CityImprovement[];
  originalPlayer: Player;
  player: Player;
  // How much the city pollutes, from the engine's civ1-city-improvement `pollution` data: never below 0, and above 0 only
  //  when the city risks polluting the land around it (#402). Absent under rules that don't send it.
  pollution?: number;
  specialists: Specialist[];
  // The kinds of specialist the city may have now, by type name, under rules that limit them (Civ2, M2c).
  specialistsAvailable?: string[];
  // What each square in the city's radius yields this city, under rules where that differs from the square's own
  //  yields (Civ2's Harbour, Supermarket, celebration, M2c). Read through `squareYields` (`ui-client/lib/yieldMap`).
  squareYields?: {
    x: number;
    y: number;
    yields: { _: string; value: number }[];
  }[];
  // How it's drawn, under rules with eras (Civ2, M2c), a rival's city's too.
  style?: CityStyle;
  // Whether the map draws it walled, as the rules say (#688): City Walls, or under Civ2 its owner's Great Wall too
  //  (#1069). A rival's city's too. Absent under rules that don't say.
  walled?: boolean;
  // Research the city adds a second time toward the advances its player's `extraResearchFor` lists, under rules where
  //  research can count twice (Chieftain, #174). Missing where it adds none.
  extraResearch?: number;
  // `true` when the city adds no research this turn though its yields show some, as the rules say (Civ1: in disorder,
  //  or under Anarchy, #1680; Civ2: under Anarchy). Missing otherwise.
  addsNoResearch?: true;
  // `true` when none of its gold reaches the treasury and no upkeep is paid, though its yields show both, as the rules
  //  say (Civ1: under Anarchy). Missing otherwise.
  addsNoGold?: true;
  // The squares its player holds through it, its own among them, by their world co-ordinates, under rules where cities
  //  claim land (a Culture plugin, #1975): the 2D and 3D maps draw borders where one player's land meets another's or
  //  no one's. Your own cities' and a rival's as last seen. Absent under rules without, where no borders are drawn.
  territory?: Coordinate[];
  tile: PlayerTile;
  tiles: PlayerTile[];
  tilesWorked: PlayerTile[];
  // Only for your own cities (#57).
  // `goods`, under rules that keep what a route carries (Civ2's, M2d part 2), by its `TradeRoute.goods.*` key; `food`,
  //  where it carries food in place of trade (#1087), what it adds to the city's each turn: below 0 as it's sent away.
  tradeRoutes?: {
    civilization: string;
    food?: number;
    goods?: string;
    name: string;
    trade: number;
  }[];
  // What the city supplies and demands, by `TradeRoute.goods.*` key, under rules with supply and demand (Civ2's, #1087):
  //  `null` until its owner can trade. `taken` for a supply already carried, or a demand already met.
  tradeGoods?: { supplies: CityGoods[]; demands: CityGoods[] } | null;
  units: Unit[];
  yields: Yield[];
}

export type CityGoods = { goods: string; taken: boolean };

export type Specialist = EntityInstance<
  'Entertainer' | 'TaxCollector' | 'Scientist'
>;

export interface CityGrowth extends EntityInstance<'CityGrowth'> {
  cost: Yield;
  // What the city needs before it can grow past `size`, from the ruleset (#781): `needs` is an improvement's type name.
  limit?: { size: number; needs: string } | null;
  progress: Yield;
  size: number;
}

export interface ItemCost extends EntityInstance<'ItemCost'> {
  value: number;
}

export interface BuildItem extends EntityInstance<'BuildItem'> {
  item: Entity;
  cost: ItemCost;
  // Only in a city's build list (`CityBuildAvailable`): the item's section (#432) and a unit's numbers (#381).
  group?: 'unit' | 'improvement' | 'spaceship' | 'wonder' | 'project' | null;
  stats?: {
    attack: number;
    defence: number;
    movement: number;
    visibility: number;
    capacity?: number;
  } | null;
  // Only in a city's build list (`CityBuildAvailable`): the ids of the rules that would hold the city's build of the
  //  item (#970), for the city as it is now, `null` for a rule without one, as a build's `held` is for the item being
  //  built. Empty when nothing would. Read through `offeredHold` (`ui-client/lib/cityTurns`).
  held?: (string | null)[];
  // Only in a city's build list, under rules that take part of the progress on a change of item (Civ2, M2c): the
  //  progress the build would have after changing to this item now.
  progressAfterChange?: number;
  // Only in a city's build list: whether the item can be added to the city's queue now (#949). An improvement or a
  //  Wonder that is being built or queued already can't. Missing from an engine before core-city-build 0.1.27, where
  //  anything in the list could be.
  queueable?: boolean;
  // Only in a city's build list, for an item that never completes but turns the city's shields into gold
  //  (Capitalization, Civ2, M2c): the gold it would make each turn.
  goldPerTurn?: number;
}

export interface CityBuild extends EntityInstance<'CityBuild'> {
  // Whether the city chooses its improvements itself (#194).
  auto: boolean;
  // Whether the city's production is locked (#1815): once it finishes an item it can build again, it starts the same
  //  again without asking. Never with `auto`. Missing from an engine before core-city-build 0.1.25.
  locked?: boolean;
  building: BuildItem | null;
  city: City;
  // Why it's building nothing (#716): it finished `item`, stopped building it, or can no longer build it, or the city is
  //  new or has changed hands. `null` while it builds something, or when it isn't known, as in an older save.
  cleared: {
    reason:
      | 'cancelled'
      | 'captured'
      | 'completed'
      | 'created'
      | 'unavailable'
      | string;
    item: Entity | null;
  } | null;
  cost: Yield;
  // The ids of the rules holding the item being built (#959), from the moment it's chosen, `null` for a rule without
  //  one: with something still to pay (`remaining > 0`) it will wait once paid for, and with nothing left it is waiting
  //  now. Empty while nothing holds it or nothing is being built. Missing from an engine before core-city-build 0.1.21.
  //  The page reads the state from this and `remaining` alone, through `buildHold` (`ui-client/lib/cityTurns`).
  held?: (string | null)[];
  // The gold a city building Capitalization makes each turn (Civ2, M2c), `null` for any other build. Under rules without
  //  it, never sent.
  goldPerTurn?: number | null;
  // What the city chooses from on Auto, under rules with a choice (Civ2: 'any', 'units' or 'improvements', M2c), `null`
  //  while it isn't on Auto. Never sent under rules without one.
  autoMode?: string | null;
  progress: Yield;
  // The cost less the progress: at or below 0 once the item is paid for.
  remaining?: number;
  // What it builds after its current item, in order, priced for the city now (#774), and what the last move to the next
  //  of them dropped as it could no longer be built. Missing from an engine without the queue.
  queue?: BuildItem[];
  // The ids of the rules that would hold each queued item (#970), by its place in `queue`, for the city as it is now:
  //  by the time it is reached the city may have grown or shrunk, so it says what holds it as things stand. Sent by
  //  the worker (`AdditionalData/queueHeld`), and missing from an older worker. Read through `queuedHold`.
  queueHeld?: (string | null)[][];
  queueDropped?: Entity[];
  spendCost: SpendCost[];
}

export interface SpendCost extends EntityInstance<'SpendCost'> {
  resource: Yield;
  value: number;
}

/**
 * The tradition a civilization's buildings are built in, up to the industrial age, which the 3D map draws its cities'
 *  houses in: mud brick under flat roofs (`earthen`), whitewashed stone and stucco under low tiled roofs (`stone`),
 *  dark tiled roofs over plaster and red timber (`eastern`), or timber, plaster and steep gables (`timber`). Sent as a
 *  civilization's `buildingStyle` attribute, under rules that give one.
 */
export type BuildingStyle = 'earthen' | 'stone' | 'eastern' | 'timber';

export interface Attribute extends EntityInstance<'Attribute'> {
  name: string;
  value: any;
}

export interface Civilization extends EntityInstance {
  attributes: Attribute[];
  leader: Leader;
  // What the leader is called under their government, as a translation key, under rules with titles (Civ2's, M2d).
  leaderTitle?: string | null;
}

export interface Leader extends EntityInstance {
  name: string;
}

export interface Player extends EntityInstance {
  actions: PlayerAction[];
  civilization: Civilization;
  cities: City[];
  // Its age, a rival's too (its stand-in carries it), under rules that say.
  era?: Era;
  // How much it knows of every age up to and including its own, from 0 to 1 each, under rules that say: which of its
  //  cities' houses are in which (`lotEraOf` on the 3D map).
  eraShares?: EraShares;
  // None under rules without governments (Civ4's, whose players have civics).
  government: PlayerGovernment | null;
  mandatoryActions: PlayerAction[];
  research: PlayerResearch;
  spaceship: Spaceship | null;
  // How near the world is to warming, under rules that say: `null` while it isn't, otherwise a stage from 0 to 3, the
  //  same for every player.
  warming?: number | null;
  treasuries: PlayerTreasury[];
  units: Unit[];
  world: World;
  // What the player has been set to do, in a game that sets anything (core-objective's `PlayerObjectiveData`): a
  //  scenario's storyline, a tutorial's steps. Their own only, the locked ones too.
  objectives?: PlayerObjective[];
  // The named parts of the map the player has seen any of, in a game whose map has them (core-landmark's
  //  `PlayerLandmarkData`): their own only, and of each only the tiles they have seen.
  landmarks?: PlayerLandmark[];
}

// A named part of the map (a river, a mountain range, a plain, a sea) as far as a player has seen it, as
//  core-landmark sends it: plain data, worded by its `id` (`Landmarks.<id>.name`).
export interface PlayerLandmark {
  id: string;
  // What sort of thing it is, as a word: `river`, `mountain-range`, `plain`, `sea`, or a plugin's own.
  kind: string;
  // What it's called, for one named during play: a translation's key, or else the name itself. Most have none, and
  //  are worded by their `id`.
  name?: string;
  // The tiles of it the player has seen, in the order it was defined: a tile may be in several landmarks.
  tiles: { x: number; y: number }[];
}

// One thing a player has been set to do, as core-objective sends it: plain data, worded by its `id`.
export interface PlayerObjective {
  id: string;
  group: string | null;
  status: 'locked' | 'active' | 'complete' | 'failed';
  // As it was defined, by its type's name and that type's own parameters. One that asks for a city (`city-held`,
  //  which names it by `city`, its id) says what the city is called now besides, as `name`, on its own or among the
  //  `conditions` of an `all-of` or an `any-of`.
  condition: ObjectiveCondition;
  // As last checked: 0 of 0 while locked.
  progress: { current: number; target: number };
  // While active, how far along each of the `conditions` of an `all-of` is, in their order. Empty for any other, and
  //  not sent by an engine from before there were any.
  parts?: { current: number; target: number }[];
  // The ids of those that must be complete before this one is active.
  requires: string[];
  reward: { gold?: number } | null;
  // The reason the game ends for once it's complete, if it ends it.
  endsGame: string | null;
  completedTurn: number | null;
  failedTurn: number | null;
}

export interface ObjectiveCondition {
  type: string;
  name?: string;
  conditions?: ObjectiveCondition[];
  [parameter: string]: unknown;
}

export interface PlayerTreasury extends EntityInstance<'Gold'> {
  value: number;
  yield: Entity;
  // What it gains each turn, by where that comes from, as the rules count it (core-treasury's `Income`): `income` and
  //  `upkeep` for the cities, and a key of its own for anything else, such as a plugin's `agreements`.
  income?: TreasuryIncomePart[];
}

export interface TreasuryIncomePart {
  source: string;
  value: number;
}

export interface PlayerAction<
  Value =
    | Unit
    | PlayerResearch
    | City
    | CityBuild
    | PlayerTradeRates
    | PlayerGovernment
    | Spaceship
> extends EntityInstance {
  value: Value;
}

export type Revolution = PlayerAction<PlayerGovernment>;

// The Wonder that shortens a revolution's Anarchy under the rules in play (#2439), by name, to how many turns (0 for
//  none at all), and whether it does so for the player now.
export type ShorterAnarchy = {
  wonder: string;
  turns: number;
  active: boolean;
};

export interface PlayerGovernment extends EntityInstance {
  // Turns until the new government can be chosen, or `null` with no revolution under way.
  anarchyTurns: number | null;
  // Whether a revolution now would be a free re-choice, with no Anarchy (Civ2's rules, in the turn a government was
  //  chosen, M2d).
  rechoose?: boolean;
  shorterAnarchy?: ShorterAnarchy | null;
  available: Entity[];
  current: EntityInstance;
}

export interface PlayerResearch extends EntityInstance {
  available: Entity[];
  // The advances the player is offered to choose from, which a rule set's difficulty levels can make fewer than
  //  `available` (Civ1's, from Warlord up, #174). Missing from an older engine: `available` stands in.
  offered?: Entity[];
  complete: EntityInstance[];
  cost: Yield;
  // Keyed on advance name, only while choosing what to research next.
  costs: { [advance: string]: number };
  // The advances, by name, toward which its cities' `extraResearch` counts: the one being researched, or those offered
  //  while choosing. Missing when there are none.
  extraResearchFor?: string[];
  progress: Yield;
  researching: Entity | null;
  // The fewest and most turns the advance being researched, or the next one chosen, can take from now, whatever is spent
  //  on it: under rules that say (Civ3's).
  turnLimits?: { least: number; most: number };
  // The age the player is in, by name, under rules with ages (#1076); `null` or missing under rules without.
  age?: string | null;
  // Why it's researching nothing (#726): the player discovered `advance`, or acquired it some other way. `null` while
  //  researching something, or when it isn't known, as in a new game or an older save.
  cleared?: {
    reason: 'acquired' | 'completed' | string;
    advance: Entity;
  } | null;
}

export interface PlayerTradeRates extends EntityInstance {
  all: Yield[];
  // The most each rate may be set to, as a whole percentage by the rate's name, under rules with a maximum (Civ2's,
  //  M2d). A rate not listed has none.
  maxRates?: { [rate: string]: number };
  // Where a rate is worth less than it's set to, as a whole percentage by the rate's name: Civ2's Fundamentalism takes
  //  no more than half the trade for research, whatever the research rate.
  limitedRates?: { [rate: string]: number };
}

export interface Unit extends EntityInstance {
  // The id of the ship (or other transport) the unit is aboard, `null` where it's aboard nothing (#1962). Another
  //  player's unit says only `true`, as its ship's stand-in has an id of its own.
  aboard?: string | true | null;
  // Only for the unit the UI has asked about, usually the active one (#323): read them through `lib/unitActions`.
  actions?: UnitAction[];
  actionsForNeighbours?: {
    [key: string]: UnitAction[];
  };
  // The distant squares each of the unit's long-range orders reaches (Paradrop, Airlift), by the action's name. Only for
  //  the unit the UI has asked about, as `actions` are, and only from rules that have such orders.
  actionTargets?: {
    [action: string]: Tile[];
  } | null;
  // Where the tiles each reaches are that the player hasn't discovered, as [x, y]: sent with `actionTargets`, by rules
  //  with orders that go there.
  undiscoveredTargets?: { [action: string]: [number, number][] } | null;
  // What each offers a choice of at the tiles it reaches, by the tile's place (`x,y`), for an order that does: its
  //  `targets` there, one of which an order's `choice` has to be. Not by the tile's id, as the worker's tiles have others.
  targetChoices?: { [action: string]: { [place: string]: string[] } } | null;
  active: boolean;
  attack: Yield;
  busy: Entity | null;
  // How many units it can carry, `null` for one that carries none. Not sent of another player's unit.
  capacity?: number | null;
  city: City | null;
  defence: Yield;
  // What the unit's defence is multiplied by where it stands, and by what: its terrain, then City Walls or being
  //  fortified (#743). `null` when nothing is.
  defenceBonus?: {
    multiplier: number;
    sources: { name: string; multiplier: number }[];
  } | null;
  // An aircraft's fuel (Civ2): its range in turns away from a refuelling point, and the turns of it left, this one
  //  included. Not sent by rules without fuel, `null` for a unit that needs none.
  fuel?: { range: number; turnsLeft: number } | null;
  // The damage a unit deals each round of a battle it wins (Civ2). Not sent by rules without it.
  firepower?: number | null;
  // What a unit carries to trade, by its `TradeRoute.goods.*` key (Civ2's Caravan and Freight, #1087); `null` for a unit
  //  that doesn't. Not sent by rules without it.
  goods?: string | null;
  // The hit points a unit has left and its most (Civ2): a unit hurt in battle keeps its damage until it heals. Not
  //  sent by rules without them.
  hitPoints?: { current: number; max: number } | null;
  improvements: EntityInstance[];
  // The unit's own name, given by an add-on or the player (#2301): only sent for a unit that has had one, and `null`
  //  once it's taken away. Shown in place of its kind's name. Another player's unit never says.
  name?: string | null;
  // Why the engine won't let this unit join the city it stands in (#279).
  joinCityRefusal?: { reason: string; [detail: string]: unknown } | null;
  movement: Yield;
  moves: Yield;
  player: Player;
  // The route orders (`RoadTo`, `RailroadTo`) the engine would give this unit for a distant square (#195).
  routeOrders?: string[];
  status: EntityInstance;
  tile: Tile;
  visibility: Yield;
  yields: Yield[];
}

export interface UnitAction<Types = string> extends EntityInstance<Types> {
  // Whether a `Move` is certain (#968): `false` where the rules may refuse it once it's tried. Sent of the
  //  engine's other kinds of move too (`Embark`, say), which the page doesn't draw ahead.
  certain?: boolean;
  from: Tile;
  // The terrain the action leaves behind, for those that change it (#348).
  result?: string | null;
  // What a Pillage can take from its square, by type name, when the rules let the player choose (Civ2), and what a
  //  Spy's theft or sabotage may aim at: an advance's or a building's type name, or `production` (Civ2, M2d part 2).
  targets?: string[];
  // What a mission would do to a treaty, under rules that say (Civ2, M2d part 2): `incident-if-lost`, `treaty-ends` or
  //  `treaty-kept`.
  consequence?: string | null;
  // The treaty an attack breaks, `ceasefire` or `peace`, where the rules have more than one (Civ2's, #2439), or
  //  `standing-peace` for one that nobody signed (Civ3's). It picks the words of the question before it.
  treaty?: string | null;
  // Whether the treaty a mission may break could bring the government down with it (Civ2's Senate, M2d part 2).
  scandal?: boolean;
  // Which of its `targets` the player chose, set by the page as the action is sent (M2b).
  choice?: string;
  to: Tile;
}

export interface SneakAttack
  extends UnitAction<
    'SneakAttack' | 'SneakCaptureCity' | 'SneakNuclearAttack'
  > {
  enemy: Player;
}

export interface Terrain extends EntityInstance {
  features: EntityInstance[];
  // What the terrain does for a unit on it (#748): a defender's multiplier, and the cost to move onto it without a road,
  //  a ship's on water (`null` for a terrain the rules don't cost). Not on an unseen square's.
  defence?: number;
  movementCost?: number | null;
}

export interface Coordinate {
  x: number;
  y: number;
}

// What is built on a tile, and by whom where it's a player's own (Civ3's Colony), which can be drawn in their age.
export interface TileImprovement extends EntityInstance {
  player?: Pick<Player, 'era'> | null;
}

export interface Tile extends EntityInstance, Coordinate {
  // Only on the city map's copies of a city's squares (M2c): their `yields` are already the city's figures, and their x
  //  and y are the small map's, not the world's.
  squareYieldsApplied?: boolean;
  // Only on the city map's copies too, and those of the tiles round them: where the tile is in the world, for what
  //  picks a picture by it (a terrain's variants and flavour, a ground drawn by corners), so it looks the same there as
  //  on the world's map.
  worldPosition?: Coordinate;
  city: City | null;
  goodyHut: EntityInstance | null;
  // The player holding the tile, or `null` for no one, under rules where cities claim land (`City.territory`): a rival's
  //  on any tile you know, whether or not you know the city holding it, so its borders are drawn before it's found.
  //  Absent under rules without, and where it isn't sent.
  holder?: Player | null;
  improvements: TileImprovement[];
  isCoast: boolean;
  isLand: boolean;
  isWater: boolean;
  terrain: Terrain;
  workedBy: City | null;
  // The rubble a city destroyed there leaves, for the 3D map, as it breaks down over 10 to 20 turns: who built the city,
  //  and how far it's broken down, from 0 to 1. None where there's none, a city stands, or it's gone.
  rubble?: Rubble | null;
  units: Unit[];
  yields: Yield[];
}

export interface Rubble {
  player: Player | null;
  broken: number;
}

export interface PlayerTile extends Tile {
  city: City | null;
  goodyHut: EntityInstance | null;
  improvements: TileImprovement[];
  isCoast: boolean;
  isLand: boolean;
  isWater: boolean;
  terrain: Terrain;
  tile: Tile;
  units: Unit[];
  yields: Yield[];
}

// The world's topology says which directions there are (#88).
export type AdjacentNeighbour = EdgeDirection;
export type NeighbourDirection = Direction;

export interface World extends EntityInstance<'World'> {
  height: number;
  tiles: PlayerTile[];
  // Which grid the world is on (#89). A save made before the grid was recorded does not say: it is square.
  topologyId?: TopologyId;
  width: number;
  // Whether the world goes round east to west (`wrapsX`) and north to south (`wrapsY`), or has edges there (#2354). A
  //  world that does not say, an older engine's or an older save's, wraps both ways.
  wrapsX?: boolean;
  wrapsY?: boolean;
}

export interface Yield<Types = string> extends EntityInstance<Types> {
  value: number;
  values: [number, string][];
}

export interface CityImprovement extends EntityInstance {
  // What it sells for, from core-treasury's `Sell` rules: empty when it can't be sold now (#31).
  saleValue?: SpendCost[];
}

export interface CityImprovementContent
  extends Yield<'CityImprovementContent'> {
  cityImprovement: EntityInstance;
}

export interface CityImprovementMaintenanceGold
  extends Yield<'CityImprovementMaintenanceGold'> {
  cityImprovement: EntityInstance;
}

export interface MartialLaw extends Yield<'MartialLaw'> {
  unit: Unit;
}

export interface MilitaryUnhappiness extends Yield<'MilitaryUnhappiness'> {
  unit: Unit;
}

export interface UnitSupportFood extends Yield<'UnitSupportFood'> {
  unit: Unit;
}

export interface UnitSupportProduction extends Yield<'UnitSupportProduction'> {
  unit: Unit;
}

// The level the game is played at (#173): the level's class, by name.
export interface GameDifficulty extends EntityInstance<'GameDifficulty'> {
  difficulty: Entity;
}

export interface GameData extends EntityInstance {
  // Null in a game a host started without choosing a level.
  difficulty: GameDifficulty | null;
  player: Player;
  turn: Yield;
  // The UI packages the game has (#1823), whose page parts the page starts: left out by a worker from before them.
  uiPackages?: string[];
  // What the player's poor start was given as the game was set up (#1781): a second Settlers, and the advances by
  //  class name. Left out for a start that needed no help.
  startHelp?: { settlers: boolean; advances: string[] };
  // Whether the game is other people's too (#162, #2128): what ends it for everyone isn't this player's to do. Left out
  //  for a game that is this player's alone.
  shared?: true;
  // Which chapter of which campaign the game is. Left out for a game that is none.
  campaign?: { id: string; chapter: string };
  year: Yield;
  // How many years a turn is, where it is part of a year (a scenario's two turns to the year, 0.5), as the game's
  //  own calendar has it: the page tells a year's turns apart by it. Left out in a game of whole years.
  yearsPerTurn?: number;
}

export interface Notification {
  message: string;
}

type DataPatchType = 'add' | 'update';

type DataPatchContents = {
  type: DataPatchType;
  index?: string | null;
  value?: ObjectMap | PlainObject;
};

export type DataPatch = {
  [id: string]: DataPatchContents;
};

export interface SpaceshipPart extends EntityInstance<'Part'> {
  city: City;
  yields: Yield[];
}

export interface SpaceshipLayoutSlot extends EntityInstance<'Slot'> {
  height: number;
  part: SpaceshipPart | null;
  width: number;
  x: number;
  y: number;
}

export interface SpaceshipLayout extends EntityInstance<'Layout'> {
  height: number;
  slots: SpaceshipLayoutSlot[];
  width: number;
}

export interface Spaceship extends EntityInstance<'Spaceship'> {
  activeParts: SpaceshipPart[];
  chanceOfSuccess: number;
  flightTime: number;
  inactiveParts: SpaceshipPart[];
  launched: boolean;
  layout: SpaceshipLayout;
  player: Player;
  successful: boolean;
  // Under rules whose parts carry no energy or life support yields (Civ2's, M2e), the ship's supplies as fractions
  //  from 0 to 1, and the mass of every part built.
  supply?: { lifeSupport: number; energy: number; fuel: number; mass: number };
  // Under rules that count a flight in turns (Civilization IV's), how many it takes, and how many are left of one that has
  //  begun: `null` for one that hasn't.
  flight?: { turns: number; left: number | null };
  yields: Yield[];
}

export interface Interaction<Types = 'Interaction'>
  extends EntityInstance<Types> {
  players: Player[];
  when: number;
}

export interface Expiry extends EntityInstance<'Expiry'> {
  expired: boolean;
  expiry: number;
}

export interface Declaration<Types = 'Declaration'> extends Interaction<Types> {
  active: boolean;
  expired: boolean;
  expiry: Expiry;
}

export interface DiplomacyAction<Types = 'Action' | 'Terminate'>
  extends Interaction<Types> {
  by: Player;
  for: Player[];
  negotiation: Negotiation;
}

export interface Resolution<
  // `Lapsed` is a deal that was accepted and couldn't be carried out.
  Types =
    | 'Abstain'
    | 'Accept'
    | 'Acknowledge'
    | 'Decline'
    | 'Lapsed'
    | 'Resolution'
> extends Interaction<Types> {
  // Who answered, and to whom: a resolution is an action of its own.
  by?: Player;
  for?: Player[];
  proposal: Proposal;
}

export interface Dialogue<Types = 'Dialogue'> extends Proposal<Types> {
  key: string;
}

export interface Proposal<
  Types = 'ExchangeKnowledge' | 'Initiate' | 'OfferPeace' | 'Proposal'
> extends DiplomacyAction<Types> {
  resolution: Resolution;
  resolved: boolean;
}

export type Interactions =
  | Interaction
  | Declaration
  | DiplomacyAction
  | Resolution
  | Dialogue
  | Proposal
  | Negotiation;

export interface Negotiation extends Interaction<'Negotiation'> {
  interactions: Interactions[];
  lastInteraction: Interactions;
  terminated: boolean;
}
