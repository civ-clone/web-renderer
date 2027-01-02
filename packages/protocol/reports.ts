// The reports' rows as the worker sends them (#825): the worker works them out, the page only draws them.
import { GameChapter } from './lib/campaign';
import { UnitStats } from './civilopedia';

// One row as the UI gets it. Nothing in it identifies an unmet civilization: no id, and no name or colours, only its
//  place and its power.
export type CivilizationPowerRow = {
  rank: number;
  power: number;
  // A row of the view's own: the player's, a watched group's members (#607), nobody's when watching the whole map.
  own: boolean;
  // Only for the player's own civilization and those it has met.
  civilization: string | null;
  colors: [string, string] | null;
};

// One line of the score: a stable term name, such as `citizens`, and its points.
export type CivilizationScoreTerm = {
  term: string;
  value: number;
  // Which rule set's wording explains the term (a translation context, `civ2`), where its numbers aren't Civ1's.
  context?: string;
};

export type CivilizationScore = {
  terms: CivilizationScoreTerm[];
  // The conquest bonus, when you conquered the world (#176). It replaces the terms' sum when it's higher, as the
  //  total shows.
  bonus: number | null;
  // Which rule set's wording explains the conquest bonus, as each term's `context`.
  bonusContext?: string;
  total: number;
  // Once you keep playing after the game has ended, the score is final: Civ1 shows "SCORING COMPLETED".
  scoringComplete: boolean;
};

// Where two players stand, lowest first: at war, met with no treaty, or a ceasefire, peace or an alliance between
//  them. Civ1's rules have only war and peace: any two who have met with no peace are at war.
export type Treaty = 'war' | 'contact' | 'ceasefire' | 'peace' | 'alliance';

export type IntelligenceAffair = {
  // Only for a civilization the player has met (#59).
  civilization: string | null;
  treaty: Treaty;
};

export type IntelligenceDetails = {
  // The leader's personality: the traits that aren't the normal one, as v474.05 lists them.
  traits: string[];
  capital: {
    name: string;
    // The founder's civilization, whose list the name comes from (`Generic.city-name`).
    civilization: string;
  } | null;
  government: string | null;
  gold: number;
  cities: number;
  units: number;
  foreignAffairs: IntelligenceAffair[];
  advances: string[];
  // Their reputation, 0 the best to 7 the worst, under rules that keep one (Civ2's), or `null`.
  reputation: number | null;
  // The age they are in, by name, under rules with ages (#1076), or `null`. From their advances, which only an
  //  embassy shows.
  age?: string | null;
};

/**
 * An offer, by the name of the kinds of term it has (`PeaceTerm`). `deal` is what the plugin that made it says is on it,
 *  for its page part to word (`Contribution.offers`), or null for a treaty alone. `said` is what
 *  the rules say of it besides (`WorkerRules.offerSaid`), where they do.
 */
export type OfferTold = {
  id: string;
  kinds: string[];
  deal?: unknown;
  said?: unknown;
};

/** Offers between the player and another person (#1835). */
export type OfferKinds = {
  // What they may be offered now: nothing while it isn't the player's turn.
  may: string[];
  // Whom the player would break an agreement with by each of those, by civilization: only where there's anybody.
  breaks?: { [kind: string]: string[] };
  // What the player has offered them, still standing.
  made: OfferTold | null;
  // What they have offered the player, waiting on an answer.
  put: OfferTold | null;
  // Whether they may be offered a whole deal, put together in a plugin's window.
  deals?: boolean;
};

export type IntelligenceRow = {
  civilization: string;
  colors: [string, string] | null;
  // Known to anyone who has met them, as v474.05 shows it without an embassy (#419).
  leader: string | null;
  // What the leader is called under their government, as a translation key, under rules with titles (Civ2's), or
  //  `null`. Shown with the leader, as Civ2's foreign minister does without an embassy.
  leaderTitle: string | null;
  // The player's own dealings with them, embassy or not.
  treaty: Treaty;
  // How they feel toward the player, under rules that keep it, or `null`: one of nine bands from 0, the warmest, to 8,
  //  the coldest (Civ2's), or the name of a band of the rules' own. Shown without an embassy, as Civ2's foreign minister
  //  does.
  attitude: number | string | null;
  // Whether they hold an embassy with the player.
  theirEmbassy: boolean;
  // The year of the first dealings between the two, or `null` for none: met only by seeing a city. Units meeting
  //  register a `Contact` as they meet, before any talks, so a first meeting has its year.
  firstMet: number | null;
  // How many years a turn was then, where it was part of a year (a scenario's two turns to the year, 0.5), for the
  //  page to say which part of the year it was. Left out in a game of whole years.
  yearsPerTurn?: number;
  // Only for a civilization the player holds an embassy with.
  details: IntelligenceDetails | null;
  // Whether the player may open talks with them from the report, under rules where a person can (Civ2's, M2d).
  talks: boolean;
  /** Whether they won't talk only because our war with them has just begun, which the report says. */
  tooSoonToTalk?: boolean;
  /**
   * Whether the player may declare war on them from the report now. Not said at all under rules where a person never can,
   *  which is all but Civilization IV's: a report that has it is asked for again as each turn starts.
   */
  mayDeclareWar?: boolean;
  // Offers between the two, where a person plays them too, or `null`.
  offers?: OfferKinds | null;
};

export type MilitaryStatusRow = {
  // The class name, as the unit's strings are keyed (`unit:<name>.name`).
  unit: string;
  // Its Civilopedia entry's key, for the report to open (#744).
  key: string;
  stats: UnitStats;
  active: number;
  inProduction: number;
};

export type MilitaryLossRow = {
  unit: string;
  key: string;
  lost: number;
};

export type MilitaryReport = {
  // Each type we have or are building.
  status: MilitaryStatusRow[];
  // Each type we have lost.
  losses: MilitaryLossRow[];
};

export type TopCitiesCitizens = {
  happy: number;
  content: number;
  unhappy: number;
  // Specialist class names, e.g. `Entertainer`.
  specialists: string[];
};

// One row as the UI gets it. Nothing in it identifies a city or a player beyond what is shown: no ids, no tiles and no
//  score, so a row for a city the player hasn't seen can't be matched to anything else.
export type TopCitiesRow = {
  rank: number;
  size: number;
  citizens: TopCitiesCitizens;
  wonders: string[];
  // Only for a city whose tile the player has seen.
  city: {
    name: string;
    civilization: string;
  } | null;
  // Only for a civilization the player has met.
  owner: {
    civilization: string;
    colors: [string, string] | null;
  } | null;
};

// One row of the Wonders of the World report (#992), in the Wonders' own order. Like a Top Cities row, nothing in it
//  identifies a city or a player beyond what is shown.
export type WondersRow = {
  // The Wonder's type name.
  wonder: string;
  // Lost with its city: it then has no city and no owner.
  destroyed: boolean;
  // The view's own (#607).
  own: boolean;
  // Only for a city whose tile the player has seen.
  city: {
    name: string;
    // The founder's civilization, whose list the name comes from (`Generic.city-name`).
    civilization: string;
  } | null;
  // The city's owner now, only for a civilization the player has met.
  owner: {
    civilization: string;
    colors: [string, string] | null;
  } | null;
};

// How the game ended, for the player's ending window (#176): worked out in the worker, so the UI only draws it.

// A civilization as the window names it: its civilization and leader, by type name, for the UI to translate.
export type GameOverCivilization = {
  civilization: string;
  leader: string | null;
};

export type GameOverDetails = {
  // The result's, so the Hall of Fame records each game once however often the window opens (#179).
  id: string;
  reason: string;
  you: GameOverCivilization;
  // `null` when no one won: the date, retiring, your civilization destroyed. `known` is false for a civilization
  //  you never met, which the window doesn't name.
  winner: (GameOverCivilization & { you: boolean; known: boolean }) | null;
  turn: number;
  year: number;
  // How many years a turn is, where it is part of a year: left out in a game of whole years.
  yearsPerTurn?: number;
  difficulty: string | null;
  // None when your civilization was destroyed: there is no score, rating or Hall of Fame then.
  score: CivilizationScore | null;
  rating: number | null;
  // Which famous leader the rating exceeds (`FAMOUS_LEADERS`), or `null` for a rating of 0.
  famousLeader: string | null;
  // Or the title the rating earns, under rules that rank by titles instead (Civ2's, a `RatingTitle.` key), or `null`.
  title?: string | null;
  // Your latest discovery, which the archeologists name when your civilization is destroyed.
  discovery: string | null;
  scoringComplete: boolean;
  // Every ending but your own destruction can be played on from.
  keepPlaying: boolean;
  // Which game ended, as its saves say it (`SaveDetails`).
  game?: string;
  // Which chapter of a campaign the game was, where it was one, as it was started or its save says.
  campaign?: GameChapter;
  // Your civilization is destroyed and the game goes on for the other people in it (#2347): it has not ended.
  goesOn?: true;
  // The game has ended for the people who went on with it after your civilization was destroyed (#2347).
  afterYours?: true;
};
