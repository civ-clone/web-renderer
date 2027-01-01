// The civilopedia's entries (#183): every advance, age (#1076), unit, city improvement, Wonder, government, spaceship
//  part, tile improvement and terrain the game knows, each with the requirement entries (#37) that apply to it and
//  those it is a target of, by the ids `getRequirements` sends. Worked out here, from the game's registries and rules,
//  so the page knows no rules: which entries apply through a base class (`Naval`, `CityImprovement`) is the registry's
//  own walk, and a unit's numbers and an item's cost come from the ruleset's rules. Definitions, the same for every
//  player.

import {
  Attack,
  Defence,
  Movement,
  Visibility,
} from '@civ-clone/core-unit/Yields';
import Advance from '@civ-clone/core-science/Advance';
import Age from '@civ-clone/base-science-age/Age';
import Difficulty from '@civ-clone/core-difficulty/Difficulty';
import {
  BaseYield,
  Yield as UnitYield,
} from '@civ-clone/core-unit/Rules/Yield';
import { Capacity } from '@civ-clone/core-unit-transport/Yields';
import { isTransport } from '@civ-clone/core-unit-transport/Transport';
import BuildItem from '@civ-clone/core-city-build/BuildItem';
import CityBuild from '@civ-clone/core-city-build/CityBuild';
import { orderedBuildItems } from '@civ-clone/core-city-build/Rules/BuildItemOrder';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Game from '@civ-clone/core-game/Game';
import Leader from '@civ-clone/core-civilization/Leader';
import {
  AggressionScale,
  DevelopmentScale,
  MilitarismScale,
} from '@civ-clone/core-civilization/LeaderScale';
import { leaderPlace } from '@civ-clone/core-civilization/leaderPlace';
import Government from '@civ-clone/core-government/Government';
import Part from '@civ-clone/core-spaceship/Part';
import Player from '@civ-clone/core-player/Player';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import { Requirement } from '@civ-clone/core-requirement/Requirement';
import Terrain from '@civ-clone/core-terrain/Terrain';
import { currentWorkerRules } from '../workerRules';
import { Water } from '@civ-clone/core-terrain/Types';
import TileImprovement from '@civ-clone/core-tile-improvement/TileImprovement';
import Unit from '@civ-clone/core-unit/Unit';
import Wonder from '@civ-clone/core-wonder/Wonder';
import Yield from '@civ-clone/core-yield/Yield';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { ageOf } from '@civ-clone/base-science-age/lib/ageOf';
import { inThisGame } from './requirements';
import { contributedCivilopedia } from '../contributions';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import {
  CivilopediaClass,
  CivilopediaEffect,
  CivilopediaEffectValue,
  CivilopediaEntryInForce,
  CivilopediaKind,
  CivilopediaEntry,
  UnitStats,
  UnavailableBuildItem,
  leaderEntryKey,
  yieldEntryKey,
} from '@civ-clone/ui-protocol/civilopedia';

type Class = Function & { name: string; type?: string };

// Wonder before improvement, as a Wonder is a `CityImprovement`.
const kinds: [CivilopediaKind, Class][] = [
  ['wonder', Wonder],
  ['improvement', CityImprovement],
  ['spaceship', Part],
  ['unit', Unit],
];

export const kindOf = (Item: Class): CivilopediaKind | null =>
  kinds.find(([, Base]) => Item.prototype instanceof Base)?.[0] ?? null;

// The built-in kinds a game's plugin can list a class of its own under (#1821), each by its class; any other kind is
//  its own, or a concept, which can be any class.
const pluginKinds: [CivilopediaKind, Class][] = [
  ['government', Government],
  ['tileImprovement', TileImprovement],
  ['terrain', Terrain],
];

const isPluginKindOf = (Item: Class, kind: CivilopediaKind): boolean =>
  kind === 'advance' || kind === 'age'
    ? false
    : kind === 'yield'
    ? yieldGroupClassOf(Item) !== null
    : kinds.some(([name]) => name === kind)
    ? kindOf(Item) === kind
    : pluginKinds.some(([name]) => name === kind)
    ? pluginKinds.some(
        ([name, Base]) => name === kind && Item.prototype instanceof Base
      )
    : true;

// A yield's entry is under a key of its own, apart from every other kind's (#1276).
const keyOf = (Item: Class, kind: CivilopediaKind): string =>
  kind === 'yield' ? yieldEntryKey(Item.name) : typeNameOf(Item);

// Those in force, as `requirementsData` sends them: an entry left out there must not be named here.
const ids = (entries: Requirement[], kept: Set<Requirement>): string[] =>
  entries
    .filter((entry: Requirement): boolean => kept.has(entry))
    .map((entry: Requirement): string => entry.id);

// A rule a plugin wrote for a city may not expect to be asked without one: the item then shows no cost.
const costOf = (Item: Class, game: Game): number | null => {
  try {
    const cost = new BuildItem(Item as any, null, game.rules).cost().value();

    return Number.isFinite(cost) ? cost : null;
  } catch {
    return null;
  }
};

const baseYield = (
  UnitType: Class,
  YieldType: typeof Yield,
  rules: RuleRegistry
) => {
  const unitYield = new YieldType();

  rules.process(BaseYield, UnitType as typeof Unit, unitYield);

  return unitYield.value();
};

// How many units a type carries, where it's a transport. Its rules say so of a unit, not of a type (there's no
//  `BaseYield` for it in any rule set), and ask of it only which type it is: so they're asked of a stand-in for one.
const capacityOf = (
  UnitType: Class,
  rules: RuleRegistry
): { capacity?: number } => {
  if (!isTransport(UnitType)) {
    return {};
  }

  const capacity = new Capacity(),
    standIn = Object.create(UnitType.prototype) as Unit;

  rules
    .get(UnitYield)
    .filter((rule) => rule.validate(standIn, capacity))
    .forEach((rule) => rule.process(standIn, capacity));

  return capacity.value() > 0 ? { capacity: capacity.value() } : {};
};

/**
 * A unit's numbers before anything modifies them, from the ruleset's `BaseYield` rules, and those only some rules have
 *  (`WorkerRules.unitTypeStats`).
 */
export const unitStats = (UnitType: Class, rules: RuleRegistry): UnitStats => ({
  attack: baseYield(UnitType, Attack, rules),
  defence: baseYield(UnitType, Defence, rules),
  movement: baseYield(UnitType, Movement, rules),
  visibility: baseYield(UnitType, Visibility, rules),
  ...capacityOf(UnitType, rules),
  ...currentWorkerRules()?.unitTypeStats?.(UnitType as typeof Unit, rules),
});

/**
 * Under rules with ages (#1076), each advance's age, and the ages in order, from the ruleset's `AgeOf` rules: an advance
 *  known alone puts a civilization in its own age, and two advances known together in the later of their two ages.
 *  An advance that can be repeated belongs to none. With no ages, or with them switched off, there are none.
 */
export const advanceAges = (
  advances: (typeof Advance)[],
  rules: RuleRegistry
): { ages: (typeof Age)[]; ageOf: Map<typeof Advance, typeof Age> } => {
  const of = new Map<typeof Advance, typeof Age>();

  advances
    .filter((AdvanceType: typeof Advance): boolean => !AdvanceType.repeatable)
    .forEach((AdvanceType: typeof Advance): void => {
      const age = ageOf([AdvanceType], rules);

      if (age !== null) {
        of.set(AdvanceType, age);
      }
    });

  // One advance of each age stands for it.
  const advanceOf = new Map<typeof Age, typeof Advance>();

  of.forEach((AgeType: typeof Age, AdvanceType: typeof Advance): void => {
    if (!advanceOf.has(AgeType)) {
      advanceOf.set(AgeType, AdvanceType);
    }
  });

  const ages = [...advanceOf.keys()].sort((a: typeof Age, b: typeof Age) =>
    a === b
      ? 0
      : ageOf([advanceOf.get(a)!, advanceOf.get(b)!], rules) === b
      ? -1
      : 1
  );

  return { ages, ageOf: of };
};

/**
 * The group of yields a class is one of (#1936), as the page names a yield's icon (`Gold`, a plugin's `Faith`): the
 *  class's ancestor that's a yield of its own, straight from `Yield`, so a city improvement's upkeep in gold is `Gold`
 *  and Corruption is `Trade`. `null` for what isn't a yield.
 */
export const yieldGroupOf = (value: Function): string | null =>
  yieldGroupClassOf(value)?.name ?? null;

// The class `yieldGroupOf` names.
const yieldGroupClassOf = (value: Function): Function | null => {
  if (!(value?.prototype instanceof Yield)) {
    return null;
  }

  let group: Function | null = value;

  // A class whose prototype was set by hand can be an instance of `Yield` without extending it.
  while (group !== null && Object.getPrototypeOf(group) !== Yield) {
    group = Object.getPrototypeOf(group);
  }

  return group;
};

// A described value as the page is sent it: a class by its key and name, and whether it is the class an entry is about
//  (`entry`): keys can be shared across kinds (the Trade yield and the Trade advance are both `Trade`), so a key alone
//  can't say that. Lists and records the same all the way down.
const effectValue = (
  value: unknown,
  entryClasses: Set<Function> = new Set()
): CivilopediaEffectValue => {
  if (typeof value === 'function') {
    const group = yieldGroupClassOf(value);

    return {
      class: typeNameOf(value as Class),
      name: (value as Class).name,
      entry: entryClasses.has(value),
      ...(group === null ? {} : { yield: group.name }),
    } as CivilopediaClass;
  }

  if (Array.isArray(value)) {
    return value.map((item) => effectValue(item, entryClasses));
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([field, item]) => [
        field,
        effectValue(item, entryClasses),
      ])
    );
  }

  return value as CivilopediaEffectValue;
};

type Described = { type: string; subject?: unknown; [field: string]: unknown };

/**
 * What the rules in force say they do (#1196), by what each effect is about (its `subject`): a rule switched off, by a
 *  rule set or one that supersedes it, says nothing. A rule from a copy of `core-rule` without descriptions has none.
 */
export const describedEffects = (rules: RuleRegistry): Described[] =>
  rules
    .entries()
    .filter((rule) => rule.enabled())
    .flatMap(
      (rule) =>
        ((rule as { descriptions?: () => Described[] }).descriptions?.() ??
          []) as Described[]
    );

/** Where a player stands, for the effects that apply to them (#1310): the advances they know and the game's level. */
export interface Situation {
  knows: (AdvanceType: Function) => boolean;
  difficulty: typeof Difficulty | null;
}

// Effects that happen when the player discovers one of their `with` advances: done with once it has.
const onDiscovery: string[] = ['sold_on'];

const classOf = (value: unknown): Function | null =>
  typeof value === 'function' ? value : null;

/**
 * `effects` as they stand in `situation` (#1310), in their order:
 *  - one for another level (`below`, `atLeast`) is left out, and the level dropped from those for this one;
 *  - one over (`until` an advance the player knows, or `sold_on` an advance it knows) is left out;
 *  - one in force says no `from` the player already has;
 *  - one still to come is said only as the next step (its `from` is the `until` of one in force, or of none), without
 *    its own `until`, which is a step further.
 */
export const effectsInForce = (
  effects: Described[],
  { knows, difficulty }: Situation
): Described[] => {
  const level = difficulty?.level() ?? null,
    known = (value: unknown): boolean => {
      const AdvanceType = classOf(value);

      return AdvanceType !== null && knows(AdvanceType);
    },
    atLevel =
      level === null
        ? effects
        : effects
            .filter(
              ({ below, atLeast }) =>
                (classOf(below) === null ||
                  level < (below as typeof Difficulty).level()) &&
                (classOf(atLeast) === null ||
                  level >= (atLeast as typeof Difficulty).level())
            )
            .map(({ below, atLeast, ...effect }) => effect as Described),
    current = atLevel
      .filter(({ until }) => !known(until))
      .flatMap((effect): Described[] => {
        if (!onDiscovery.includes(effect.type) || !Array.isArray(effect.with)) {
          return [effect];
        }

        const unknown = effect.with.filter(
          (AdvanceType: unknown) => !known(AdvanceType)
        );

        return unknown.length === 0 ? [] : [{ ...effect, with: unknown }];
      }),
    future = current.filter(
      ({ from }) => classOf(from) !== null && !known(from)
    ),
    // The steps after the next: their `from` is the `until` of a step still to come.
    later = new Set(future.map(({ until }) => classOf(until))),
    next = future.filter(({ from }) => !later.has(classOf(from)));

  return current
    .filter((effect) => !future.includes(effect) || next.includes(effect))
    .map((effect): Described => {
      // The next step: when it starts, not when it gives way to the one after. In force: when it ends, not when it
      //  started. Each field kept in its place, so an unchanged effect is the same as the one sent with every case.
      const dropped = next.includes(effect)
        ? 'until'
        : known(effect.from)
        ? 'from'
        : null;

      if (dropped !== null) {
        const { [dropped]: _, ...rest } = effect;

        return rest as Described;
      }

      return effect;
    });
};

/**
 * Effects that are the same but for the `squares` they're on, as one on all of them: a Road's trade on Desert, on
 *  Grassland and on Plains is one line.
 */
export const onSquaresTogether = (effects: Described[]): Described[] => {
  const ids = new Map<Function, number>(),
    // A value as the same text whatever order its fields, or a list of classes, came in (#1339): two rules saying the
    //  same line needn't build it alike.
    canonical = (value: unknown): unknown => {
      if (typeof value === 'function') {
        if (!ids.has(value)) {
          ids.set(value, ids.size);
        }

        return `class:${ids.get(value)}`;
      }

      if (Array.isArray(value)) {
        const items = value.map(canonical);

        return items.every(
          (item) => typeof item === 'string' && item.startsWith('class:')
        )
          ? [...items].sort()
          : items;
      }

      if (value !== null && typeof value === 'object') {
        return Object.keys(value)
          .sort()
          .map((field) => [
            field,
            canonical((value as Record<string, unknown>)[field]),
          ]);
      }

      return value;
    },
    keyOf = ({ squares, ...fields }: Described): string =>
      JSON.stringify(canonical(fields)),
    together = new Map<string, Described>();

  effects.forEach((effect: Described): void => {
    const key = keyOf(effect),
      seen = together.get(key);

    if (seen === undefined) {
      together.set(key, { ...effect, squares: [effect.squares] });

      return;
    }

    // The same line from two rules (one describing what it replaces) names its square once.
    if (!(seen.squares as unknown[]).includes(effect.squares)) {
      (seen.squares as unknown[]).push(effect.squares);
    }
  });

  // Each type's lines by their yield, then their value, as the squares' order says nothing: each yield's lines
  //  together (#1339), 2 turns, then 4, then 6, and a line that needs something (a River's road, Bridge Building)
  //  after the one with the same value that doesn't.
  const types = [...new Set(effects.map(({ type }) => type))],
    yields = [...new Set(effects.map(({ yield: yieldType }) => yieldType))],
    valueOf = ({ value }: Described): number =>
      typeof value === 'number' ? value : 0,
    needs = ({ with: needed }: Described): number =>
      needed === undefined ? 0 : 1;

  return [...together.values()].sort(
    (a: Described, b: Described): number =>
      types.indexOf(a.type) - types.indexOf(b.type) ||
      yields.indexOf(a.yield) - yields.indexOf(b.yield) ||
      valueOf(a) - valueOf(b) ||
      needs(a) - needs(b)
  );
};

// Whether `Item` is `Other`, or a kind of it.
const isOrKindOf = (Item: Class, Other: unknown): boolean =>
  typeof Other === 'function' &&
  (Other === Item ||
    // A function with no prototype (an arrow) can't be a class to be an instance of.
    (typeof Other.prototype === 'object' &&
      Item.prototype instanceof (Other as Class)));

// Whether `notOn`, an effect's list of the entries it isn't said on, names `Item`, or a class it's a kind of. Not
//  `except`, which effects use already for what they don't apply against (City Walls, `except: IgnoresFortifications`).
const notSaidOn = (Item: Class, notOn: unknown): boolean =>
  Array.isArray(notOn) &&
  notOn.some((Other: unknown) => isOrKindOf(Item, Other));

/**
 * `Item`'s effects among `described`, as they stand in `situation`: those about it, or about one of its base classes
 *  but for one whose `notOn` names it, or a class it's a kind of (an effect of every Wonder but those that have their
 *  own, say), then those about a square it's the `improvement` on (#1272), as the improvement's own, on those `squares`. A
 *  terrain's yield with a Road says it on the terrain's entry, and on the Road's as the trade it adds there. What it costs
 *  to enter water is what it costs ships, and says so (`domain`, #1312).
 */
export const effectsOf = (
  Item: Class,
  described: Described[],
  entryClasses: Set<Function> = new Set(),
  situation: Situation | null = null
): CivilopediaEffect[] => {
  const inForce = (effects: Described[]): Described[] =>
      situation === null ? effects : effectsInForce(effects, situation),
    about = described
      .filter(
        ({ subject, notOn }) =>
          typeof subject === 'function' &&
          (subject === Item || Item.prototype instanceof subject) &&
          !notSaidOn(Item, notOn)
      )
      .map(({ subject, notOn, ...fields }) => fields as Described)
      .map((fields) =>
        fields.type === 'movement_cost' && Item.prototype instanceof Water
          ? { ...fields, domain: 'water' }
          : fields
      ),
    // Only for a tile improvement: a Wonder that `acts_as` City Walls names them as its `improvement` too, but isn't a
    //  square they're on. And an effect's `improvement` can be a job with no entry (clearing a forest), which names
    //  no improvement here.
    improving = !(Item.prototype instanceof TileImprovement)
      ? []
      : described.filter(
          ({ subject, improvement, notOn }) =>
            !notSaidOn(Item, notOn) &&
            // The improvement, or one it's a kind of (#1339): a rule set's own Road is still a Road.
            typeof improvement === 'function' &&
            (improvement === Item ||
              // A function with no prototype (an arrow) can't be a class to be an instance of.
              (typeof improvement.prototype === 'object' &&
                Item.prototype instanceof improvement)) &&
            typeof subject === 'function' &&
            // A square's: a terrain, or one of its base classes (`Land`).
            (subject === Terrain || subject.prototype instanceof Terrain)
        ),
    // Each square's effects as they stand on their own (#1339), so one square's next step can't hide another's, and
    //  then on the squares they're on.
    onSquares = [
      ...new Set(improving.map(({ subject }) => subject as Function)),
    ].flatMap((Square: Function): Described[] =>
      inForce(
        improving
          .filter(({ subject }) => subject === Square)
          .map(
            ({ subject, improvement, notOn, ...fields }) => fields as Described
          )
      ).map((fields) => ({ ...fields, squares: Square } as Described))
    );

  return [...inForce(about), ...onSquaresTogether(onSquares)].map(
    (fields) =>
      effectValue(fields, entryClasses) as unknown as CivilopediaEffect
  );
};

export const civilopediaData = (
  game: Game = defaultGame,
  situation: Situation | null = null
): CivilopediaEntry[] => {
  // What is in this game, and the entries about it: a thing a rule set has that the game has taken out, or that needs
  //  what it has taken out, has no entry (a government whose advance a scenario hasn't, #2353).
  const here = inThisGame(game),
    kept = new Set(here.entries.map(({ entry }) => entry)),
    advances = (game.advances.entries() as Class[]).filter(
      (Item) => Item.prototype instanceof Advance
    ) as (typeof Advance)[],
    { ages, ageOf: agesOf } = advanceAges(advances, game.rules),
    described = describedEffects(game.rules),
    // Every class with an entry, and each entry's class by its key, so its effects can say which classes they name
    //  have entries of their own once all are known.
    entryClasses = new Set<Function>(),
    itemOf = new Map<string, Class>(),
    entry = (
      Item: Class,
      kind: CivilopediaKind,
      buildable: boolean = false
    ): CivilopediaEntry => {
      const made: CivilopediaEntry = {
        key: keyOf(Item, kind),
        name: Item.name,
        kind,
        requires: ids(game.requirements.for(Item as any), kept),
        leadsTo: ids(game.requirements.leadsTo(Item as any), kept),
        cost: buildable ? costOf(Item, game) : null,
        stats: kind === 'unit' ? unitStats(Item, game.rules) : null,
        effects: [],
      };

      // A yield's entry is no entry of its class's own: what names the yield links to it as a yield.
      if (kind !== 'yield') {
        entryClasses.add(Item);
      } else {
        made.yield = yieldGroupClassOf(Item)?.name;
      }

      itemOf.set(made.key, Item);

      return made;
    };

  const all: CivilopediaEntry[] = [
    ...advances.map((AdvanceType) => {
      const age = agesOf.get(AdvanceType);

      return {
        ...entry(AdvanceType, 'advance'),
        ...(age === undefined ? {} : { age: typeNameOf(age) }),
      };
    }),
    ...ages.map(
      (AgeType: typeof Age, order: number): CivilopediaEntry => ({
        ...entry(AgeType, 'age'),
        advances: advances
          .filter((AdvanceType) => agesOf.get(AdvanceType) === AgeType)
          .map((AdvanceType) => typeNameOf(AdvanceType)),
        order,
      })
    ),
    // In the order a city lists them (`BuildItemOrder`): a rule set's Wonders in its own order, a plugin's among them.
    ...(
      orderedBuildItems(game.availableCityBuildItems, game.rules) as Class[]
    ).flatMap((Item) => {
      const kind = kindOf(Item);

      return kind === null || !here.has(Item) ? [] : [entry(Item, kind, true)];
    }),
    ...(game.availableGovernments.entries() as Class[])
      .filter((Item) => Item.prototype instanceof Government && here.has(Item))
      .map((Item) => entry(Item, 'government')),
    ...(game.availableTileImprovements.entries() as Class[])
      .filter((Item) => Item.prototype instanceof TileImprovement)
      .map((Item) => entry(Item, 'tileImprovement')),
    ...(game.terrains.entries() as Class[])
      .filter((Item) => Item.prototype instanceof Terrain)
      .map((Item) => entry(Item, 'terrain')),
  ];

  // A yield a plugin links to, by the key a link to any class has, and its yield's entry, which may be its only one.
  const yieldLinks = new Map<string, string>();

  // A game's plugins' own entries (#1821): a class with an entry already keeps it, with the plugin's links added.
  //  One that can't be made (a plain class listed as a unit, say) is logged and left out, so the rest are sent.
  contributedCivilopedia(game).forEach(
    ({ Item, kind, links = [], text, values }) => {
      try {
        const key = keyOf(Item as Class, kind),
          linked = links.map((Link) => {
            const to = typeNameOf(Link as Class);

            if (yieldGroupClassOf(Link as Class) !== null) {
              yieldLinks.set(to, yieldEntryKey((Link as Class).name));
            }

            return to;
          }),
          found = all.find((made) => made.key === key);

        if (found !== undefined) {
          if (found.kind !== kind) {
            console.error(
              `${Item.name} has a Civilopedia entry as a ${found.kind} already: it isn't listed as a ${kind} as well.`
            );
          }

          found.links = [...new Set([...(found.links ?? []), ...linked])];

          if (values !== undefined) {
            found.values = { ...(found.values ?? {}), ...values };
          }

          if (text !== undefined) {
            found.text = text;
          }

          return;
        }

        // A built-in kind is read as that kind is: only a class of it can be listed as one. An advance or an age is
        //  only ever the game's own, which has its place in the tree: one a plugin brings is one the game has.
        if (!isPluginKindOf(Item as Class, kind)) {
          throw new TypeError(`${Item.name} can't be listed under ${kind}.`);
        }

        all.push({
          ...entry(Item as Class, kind),
          links: linked,
          ...(text === undefined ? {} : { text }),
          ...(values === undefined ? {} : { values: { ...values } }),
        });
      } catch (error) {
        console.error(
          `${Item.name}'s Civilopedia entry couldn't be made:`,
          error
        );
      }
    }
  );

  // On the entries as sent, some of which are copies with more fields (an advance's age): by key, which is unique.
  all.forEach((made: CivilopediaEntry): void => {
    // A plugin's entry whose effects can't be read (#1821) is sent without them.
    try {
      made.effects = effectsOf(
        itemOf.get(made.key)!,
        described,
        entryClasses,
        situation
      );
    } catch (error) {
      console.error(`${made.name}'s effects couldn't be read:`, error);
    }
  });

  // The yields (#1276), from the effects as sent: each yield they name, under a key kept apart from every other kind's,
  //  with the yield of its own it's one of. The page shows those it has words for. A plugin's yield that has an entry
  //  of another kind too (Faith, as a concept, #1821) has one all the same, as Food has, and each links to the other.
  const yields = new Map<string, string>(),
    named = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(named);

        return;
      }

      if (value === null || typeof value !== 'object') {
        return;
      }

      const { name, yield: group } = value as Partial<CivilopediaClass>;

      if (typeof name === 'string' && typeof group === 'string') {
        yields.set(name, group);

        return;
      }

      Object.values(value).forEach(named);
    };

  all.forEach(({ effects }) => named(effects));

  // And each a plugin lists as a yield itself, named by an effect or not.
  all
    .filter(({ kind }) => kind === 'yield')
    .forEach(({ name, yield: group }) => yields.set(name, group!));

  // A yield of its own, too, where only yields within it are named.
  [...yields.values()].forEach((group) => {
    if (!yields.has(group)) {
      yields.set(group, group);
    }
  });

  yields.forEach((group, name) => {
    const key = yieldEntryKey(name),
      // The entries of another kind about the yield's own class.
      about = all.filter((made) => {
        const Item = itemOf.get(made.key);

        return (
          made.kind !== 'yield' &&
          Item !== undefined &&
          Item.name === name &&
          yieldGroupClassOf(Item) !== null
        );
      });

    about.forEach((made) => {
      made.links = [...new Set([...(made.links ?? []), key])];
    });

    // A plugin's own entry for it is the one entry, so it's listed once (#2009).
    const own = all.find((made) => made.key === key);

    if (own !== undefined) {
      if (about.length > 0) {
        own.links = [
          ...new Set([...(own.links ?? []), ...about.map(({ key }) => key)]),
        ];
      }

      return;
    }

    all.push({
      key,
      name,
      kind: 'yield',
      requires: [],
      leadsTo: [],
      cost: null,
      stats: null,
      effects: [],
      yield: group,
      ...(about.length === 0 ? {} : { links: about.map(({ key }) => key) }),
    });
  });

  // Now every entry is in: a link to a yield with no entry under its class's own key goes to its yield's (#2009).
  const keys = new Set(all.map(({ key }) => key));

  all.forEach((made) => {
    if (made.links === undefined) {
      return;
    }

    made.links = [
      ...new Set(
        made.links.map((link) => {
          const to = yieldLinks.get(link);

          return !keys.has(link) && to !== undefined && keys.has(to)
            ? to
            : link;
        })
      ),
    ];
  });

  // Each leader of a civilization the game has (#2361): who they lead, and where their traits put them on the scales
  //  a trait has a place on. Not the scales split out of those, which follow them until a player is given a place of
  //  their own; nor a leader only a city state has, which no empire is led by.
  //  It is the leader's own standing: a seat given places of its own in the setup plays otherwise.
  (game.civilizations.entries() as (typeof Civilization)[]).forEach(
    (CivilizationType) =>
      (
        game.leaders.getByCivilization(CivilizationType) as (typeof Leader)[]
      ).forEach((LeaderType) => {
        const name = typeNameOf(LeaderType),
          key = leaderEntryKey(name);

        // Two leaders of one name would share a key: the first is listed.
        if (all.some((made) => made.key === key)) {
          return;
        }

        all.push({
          key,
          name,
          kind: 'leader',
          requires: [],
          leadsTo: [],
          cost: null,
          stats: null,
          effects: [],
          leader: {
            civilization: typeNameOf(CivilizationType),
            places: Object.fromEntries(
              [AggressionScale, MilitarismScale, DevelopmentScale].map(
                (ScaleType): [string, number] => [
                  typeNameOf(ScaleType),
                  leaderPlace(LeaderType, ScaleType, game.traits),
                ]
              )
            ),
          },
        });
      })
  );

  return all;
};

/**
 * What `cityBuild`'s city can't build, and why (#37 step 9): the rules' ids, which a requirement entry shares when the
 *  rule was made from one or is described by one. Unnamed rules give no reason, so they are left out.
 */
export const unavailableBuildItems = (
  cityBuild: CityBuild
): UnavailableBuildItem[] =>
  cityBuild.unavailable().map(({ item, refusedBy }) => ({
    key: typeNameOf(item as unknown as Class),
    name: (item as unknown as Class).name,
    refusedBy: refusedBy.filter((id): id is string => id !== null),
  }));

/** Where `player` stands in `game` (#1310): the advances it has finished researching, and the game's level. */
export const situationOf = (
  player: Player,
  game: Game = defaultGame
): Situation => {
  const research = game.playerResearch.getByPlayer(player);

  return {
    knows: (AdvanceType: Function): boolean =>
      research.completed(AdvanceType as typeof Advance),
    difficulty: game.difficulty.get(),
  };
};

/**
 * What of the entry with save key `key` is so for `player` (#1310): the effects that apply to them now, and what it
 *  leads to without what they may never build, another civilization's own (`buildableBy`, #2613). `null` when there's no
 *  such entry.
 */
export const entryInForce = (
  key: string,
  player: Player,
  game: Game = defaultGame
): CivilopediaEntryInForce | null => {
  const entry = civilopediaData(game, situationOf(player, game)).find(
      (entry) => entry.key === key
    ),
    buildableBy = currentWorkerRules()?.buildableBy;

  if (entry === undefined) {
    return null;
  }

  const { effects, leadsTo } = entry;

  if (buildableBy === undefined) {
    return { effects, leadsTo };
  }

  const others = new Set(
    game.requirements
      .entries()
      .filter(({ subject }) => !buildableBy(subject as Function, player))
      .map(({ id }) => id)
  );

  return { effects, leadsTo: leadsTo.filter((id) => !others.has(id)) };
};

export default civilopediaData;
