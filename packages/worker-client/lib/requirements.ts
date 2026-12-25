// What the ruleset's things need, make obsolete and are replaced by (#37), as the page asks for it: every requirement
//  entry, with classes as the keys saves use (`RailroadAdvance`, not `Railroad`), for the civilopedia (#183) to read.
//  The entries are definitions, the same for every player, so nothing here depends on who asks.

import {
  Condition,
  Requirement,
  Target,
} from '@civ-clone/core-requirement/Requirement';
import { RequirementRegistry } from '@civ-clone/core-requirement/RequirementRegistry';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Advance from '@civ-clone/core-science/Advance';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import Game from '@civ-clone/core-game/Game';
import Government from '@civ-clone/core-government/Government';
import Part from '@civ-clone/core-spaceship/Part';
import Unit from '@civ-clone/core-unit/Unit';
import { contributedCivilopedia } from '../contributions';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { isScenarioGame } from './scenarioGame';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import {
  RequirementTargetData,
  RequirementData,
} from '@civ-clone/ui-protocol/requirements';

const targetData = (target: Target): RequirementTargetData =>
  target instanceof Condition
    ? { condition: target.id }
    : { class: typeNameOf(target as { type?: string; name: string }) };

/**
 * Whether an entry's own rule is in force: one whose rule has been switched off, by a rule set the game was started
 *  without (#158), is not. An entry no rule is made from always is.
 */
export const inForce = (
  entry: Requirement,
  rules: RuleRegistry = defaultGame.rules
): boolean => rules.getById(entry.id)?.enabled() !== false;

/**
 * The entries in force, in the order they were added: those whose rules are, less what only follows from an entry
 *  that isn't. A unit that no longer goes obsolete is no longer replaced by anything either, though no rule is made
 *  from "replaced by": the civilopedia should not say a Phalanx gives way to Musketeers in a game where it never does.
 */
export const entriesInForce = (
  requirements: RequirementRegistry = defaultGame.requirements,
  rules: RuleRegistry = defaultGame.rules
): Requirement[] => {
  const entries = requirements.entries(),
    obsoleted = (subject: Requirement['subject'], kept: boolean): boolean =>
      entries.some(
        (entry: Requirement): boolean =>
          entry.subject === subject &&
          entry.relation === 'obsoletedBy' &&
          inForce(entry, rules) === kept
      );

  return entries.filter(
    (entry: Requirement): boolean =>
      inForce(entry, rules) &&
      !(
        entry.relation === 'replacedBy' &&
        obsoleted(entry.subject, false) &&
        !obsoleted(entry.subject, true)
      )
  );
};

// The kinds of thing a game has a list of: one of these that is on none of the lists isn't in the game.
const listed: Function[] = [Advance, Unit, CityImprovement, Part, Government];

type Class = Function & { prototype: object };

/**
 * What of a rule set's things is in this game, where a game may have taken some of them out (a scenario with a few
 *  of Civilization's advances, and units and buildings of its own, #2353). An advance, a unit, a building, a Wonder,
 *  a spaceship part or a government isn't in the game when it is on none of the game's lists (its advances, what a
 *  city can build, its governments, and what its plugins list in the Civilopedia), itself or as a class one of those
 *  is a kind of (`Naval`). Nor is one that needs something that isn't: a government whose advance the game hasn't.
 *  Entries about a thing that isn't in the game aren't the game's, and what isn't in the game isn't named by those
 *  that are: "Currency allows Trade" is nothing to say where there is no Trade.
 *
 * Only a scenario's game is read this way (`scenario`: whether this worker's set says it is one). Any other game has
 *  all its rule set has, and says of it what it always said: every entry in force, with every target it names, as an
 *  add-on's Wonder that needs either of two advances names both, though the game has one of them.
 */
export const inThisGame = (
  game: Game = defaultGame,
  scenario: boolean = isScenarioGame()
): {
  /** Whether `Item` is in the game: anything not of a listed kind (a terrain, a condition's class) always is. */
  has: (Item: unknown) => boolean;
  /** The entries in force that are the game's, each with the targets of it that are. */
  entries: { entry: Requirement; targets: Target[] }[];
} => {
  if (!scenario) {
    return {
      has: (): boolean => true,
      entries: entriesInForce(game.requirements, game.rules).map((entry) => ({
        entry,
        targets: [...entry.targets],
      })),
    };
  }

  const classes = [
      ...(game.advances.entries() as unknown[]),
      ...(game.availableCityBuildItems.entries() as unknown[]),
      ...(game.availableGovernments.entries() as unknown[]),
      ...contributedCivilopedia(game).map(({ Item }) => Item as unknown),
    ].filter((Item): Item is Class => typeof Item === 'function'),
    isClass = (target: unknown): target is Class =>
      typeof target === 'function',
    out = new Set<unknown>(),
    has = (Item: unknown): boolean =>
      !isClass(Item) ||
      (!out.has(Item) &&
        (!listed.some(
          (Kind) => Item === Kind || Item.prototype instanceof Kind
        ) ||
          classes.some(
            (InGame) => InGame === Item || InGame.prototype instanceof Item
          ))),
    inForce = entriesInForce(game.requirements, game.rules),
    // Whether what `entry` needs can be had: all of it, or any one of it, as the entry says. An entry that names
    //  no class (only conditions, or nothing) needs nothing of the game's lists.
    met = (entry: Requirement): boolean => {
      const named = entry.targets.filter(isClass);

      return (
        named.length === 0 ||
        (entry.mode === 'any' ? named.some(has) : named.every(has))
      );
    };

  // What needs something the game hasn't is out too, and so is what needs that: until nothing more goes.
  for (let changed = true; changed; ) {
    changed = false;

    inForce.forEach((entry): void => {
      if (
        entry.relation === 'requires' &&
        isClass(entry.subject) &&
        has(entry.subject) &&
        // A class some things are a kind of (`Naval`) isn't taken out by an entry about one of them.
        !met(entry)
      ) {
        out.add(entry.subject);
        changed = true;
      }
    });
  }

  return {
    has,
    entries: inForce.flatMap((entry) => {
      if (!has(entry.subject)) {
        return [];
      }

      const targets = entry.targets.filter(has);

      // Something to say of what is left: all an entry named gone, it says nothing.
      return targets.length === 0 && entry.targets.length > 0
        ? []
        : [{ entry, targets }];
    }),
  };
};

/** Every entry in force that is this game's (`inThisGame`), as the page asks for them. */
export const requirementsData = (game: Game = defaultGame): RequirementData[] =>
  inThisGame(game).entries.map(
    ({ entry, targets }): RequirementData => ({
      id: entry.id,
      subject: typeNameOf(entry.subject as { type?: string; name: string }),
      relation: entry.relation,
      targets: targets.map(targetData),
      mode: entry.mode,
      range: entry.range,
      where:
        entry.where?.map((Class) =>
          typeNameOf(Class as { type?: string; name: string })
        ) ?? null,
    })
  );

export default requirementsData;
