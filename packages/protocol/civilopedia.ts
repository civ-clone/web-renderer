// The Civilopedia's entries as the worker sends them (#183, #825), and what refuses a city's build item.

export type BuiltInCivilopediaKind =
  | 'advance'
  | 'age'
  | 'unit'
  | 'improvement'
  | 'wonder'
  | 'government'
  | 'spaceship'
  | 'tileImprovement'
  | 'terrain'
  // A leader a player can be led by (#2361), keyed apart from every other kind (`Leader-Caesar`).
  | 'leader'
  // A yield (#1276), keyed apart from every other kind (`Yield-Food`).
  | 'yield'
  // How something works, or what something is, rather than a thing in the game (#1821): a religion, say.
  | 'concept';

/** A built-in kind, or a game's plugin's own (#1821), which the page shows as it shows a concept. */
export type CivilopediaKind = BuiltInCivilopediaKind | (string & {});

/** A leader's entry's key (#2361): apart from every other kind's, as a leader can share a name with something else. */
export const leaderEntryKey = (name: string): string => `Leader-${name}`;

export interface CivilopediaEntry {
  /** The save key (`RailroadAdvance`), as requirement entries name their classes: unique across kinds. */
  key: string;
  /** The class name (`Railroad`), which the translations use. */
  name: string;
  kind: CivilopediaKind;
  /** The requirement entries about it, its own and its base classes', in the order they were added. */
  requires: string[];
  /** The requirement entries it is a target of. */
  leadsTo: string[];
  /** What a city pays to build it, or `null` for what isn't built in a city. */
  cost: number | null;
  /** A unit's attack, defence, movement and visibility before anything modifies them. */
  stats: UnitStats | null;
  /** An advance's age, by the age's key, under rules with ages (#1076). */
  age?: string;
  /** An age's advances, by their keys (#1076). */
  advances?: string[];
  /** An age's place among the ages, from 0 (#1076). */
  order?: number;
  /**
   * What it does, as the rules in force describe it (#1196): each effect whose `subject` is this or one of its base
   *  classes, in the rules' order. The page says each in words by its `type`.
   */
  effects: CivilopediaEffect[];
  /** A yield's group of yields (#1276): its own name for one straight from `Yield`, `Trade` for Corruption. */
  yield?: string;
  /**
   * A leader's (#2361): the civilization they lead, by its class name, and where their traits put them on each scale a
   *  trait has a place on, from -1 to 1, by the scale's class name.
   */
  leader?: { civilization: string; places: { [scale: string]: number } };
  /** Other entries it points to, by their keys, as a game's plugin lists them for its own entries (#1821). */
  links?: string[];
  /** What its text is given to interpolate, as a game's plugin gives it for its own entries, so its numbers are the rules'. */
  values?: CivilopediaValues;
  /** The key of its text (`Civilopedia.text.<text>`), where it isn't its own. */
  text?: string;
}

/**
 * Numbers and words an entry's text interpolates, by name. A word under a number's format (`{{cost, number}}`) reads
 *  as NaN: give a number for each the text formats as one.
 */
export type CivilopediaValues = { [name: string]: number | string };

/** Whether `values` are an entry's values: a plain record of numbers and words, named as i18next can interpolate them. */
export const isCivilopediaValues = (
  values: unknown
): values is CivilopediaValues =>
  values !== null &&
  typeof values === 'object' &&
  Object.getPrototypeOf(values) === Object.prototype &&
  Object.entries(values).every(
    ([name, value]) =>
      /^[A-Za-z][A-Za-z0-9]*$/.test(name) &&
      ((typeof value === 'number' && Number.isFinite(value)) ||
        typeof value === 'string')
  );

/**
 * A class an effect names (a yield, an advance, a unit improvement), by its save key, as `requires` names classes, and
 *  its class name, which the translations use.
 */
export interface CivilopediaClass {
  class: string;
  name: string;
  /** Whether the class is the one an entry is about: another kind's class can share its key (the Trade yield, Trade). */
  entry?: boolean;
  /**
   * For a yield, the group of yields it's one of (#1936), by which the page shows its icon: `Gold` for a city
   *  improvement's upkeep in gold, as for Gold itself.
   */
  yield?: string;
}

export type CivilopediaEffectValue =
  | string
  | number
  | boolean
  | null
  | CivilopediaClass
  | CivilopediaEffectValue[]
  | { [field: string]: CivilopediaEffectValue };

/**
 * One effect, as a rule describes it (`@civ-clone/core-rule/Description`): its `type` says what its fields mean. The
 *  worker sets `squares` on a tile improvement's effect on the squares it's on (#1272), so no rule's description may
 *  use `squares` for anything else (#1339).
 */
export interface CivilopediaEffect {
  type: string;
  [field: string]: CivilopediaEffectValue;
}

export interface UnitStats {
  attack: number;
  defence: number;
  movement: number;
  visibility: number;
  /** How many units it carries: only for one that carries any. */
  capacity?: number;
  // Only from rules that have them (Civ2): the hit points a whole unit has, the damage it deals a round it wins, and
  //  the turns an aircraft can end away from where it refuels.
  hitPoints?: number;
  firepower?: number;
  fuel?: number;
}

/** An item a city can't build, by its save key and class name, with the ids of the rules that refuse it. */
export interface UnavailableBuildItem {
  key: string;
  name: string;
  refusedBy: string[];
}

/**
 * A yield's Civilopedia entry's key (#1276), by its class name: kept apart from every other kind's, as a yield's class
 *  name can be another's too (the Trade yield, the Trade advance).
 */
export const yieldEntryKey = (name: string): string => `Yield-${name}`;

/** The class name of the yield whose entry's key is `key`, or `null` for another kind's. */
export const yieldClassOf = (key: string): string | null =>
  key.startsWith('Yield-') ? key.slice('Yield-'.length) : null;

/** What of an entry is so for the player asking (#1310): the effects that apply now, and what it leads to for them. */
export type CivilopediaEntryInForce = Pick<
  CivilopediaEntry,
  'effects' | 'leadsTo'
>;
