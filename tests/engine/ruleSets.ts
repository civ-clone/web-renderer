// A new game can switch rule sets (#158): named groups of rules, registered by the plugins in `game.ruleSets`. The
//  first is "units go obsolete", `civ1-unit:obsolescence`, over the thirteen rules that stop a city building a unit
//  once its player knows a later advance. This checks what the setup is told and what switching does, with the plugins
//  the game is built with: that the page is answered from the rules and keeps nothing here between askings, that a game
//  started with the set off lets a city go on building Warriors after Gunpowder, that a save carries the choice and a
//  load puts it back, and that the civilopedia stops saying a unit goes obsolete in a game where it doesn't. And, with
//  sets of its own in rules of its own (#954), that what is wrong with the sets goes to the page with each answer, and
//  that a game is not started or loaded under sets with a problem that blocks. With the plugins again, the enhanced
//  rules (`civ1-enhanced`, #954, #959, #960): where play departs from the original, each a set that a game can switch
//  back, as it starts (all on but a new city that builds nothing, #1813, #1814), switched, started, saved and loaded. The
//  barbarians' activity (#1008) is a choice of level beneath its set, named and described, and a level drawn at random
//  is saved and loaded with it.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import { STARTING_ADVANCES_RULE } from '@civ-clone/civ1-science/RuleIds';
import { START_HANDICAP_RULE } from '@civ-clone/civ1-player/RuleIds';
import {
  DIPLOMAT_AUDIENCE_RULE,
  CONTACT_ON_LAND_RULE,
  MEETS_NEIGHBOURS_RULE,
  MEETS_ON_LAND_RULE,
  RESTARTS_CLOCK_RULE as CIV1_RESTARTS_CLOCK_RULE,
} from '@civ-clone/civ1-diplomacy/RuleIds';
import { Musketman, Warrior } from '@civ-clone/civ1-unit/Units';
import {
  applyRuleSets,
  checkSavedRuleSets,
  ruleSetsData,
} from '@civ-clone/ui-worker-client/lib/ruleSets';
import Rule from '@civ-clone/core-rule/Rule';
import RuleSet from '@civ-clone/core-rule/RuleSet';
import RuleSetRegistry from '@civ-clone/core-rule/RuleSetRegistry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import {
  AGES,
  BARBARIAN_ACTIVITY,
  BARBARIAN_ACTIVITY_LEVEL,
  BARBARIAN_CITY_BUILDS,
  RESEARCH_COST_BY_AGE,
  BARBARIAN_LEADER_RANSOM,
  BARBARIAN_UPRISINGS,
  CAPTURED_CITY_BUILD,
  DEFECTORS_STAY_VETERAN,
  ENHANCED,
  EVEN_ADVANCE_STEALING,
  FIXED_RESEARCH_COSTS,
  HYDRO_PLANT_SITE,
  OBSOLETE_BUILDS,
  POLLUTION_IN_EVERY_CITY,
  RAILROADS_IN_CITIES,
  RAILROADS_FOR_EVERYONE,
  COASTAL_WONDERS,
  RANDOM_SPECIAL_RESOURCES,
  RANDOM_HUTS,
  ANY_HUT_OUTCOME,
  NO_CITY_DISASTERS,
  COMPUTER_PLAYERS_BUILD_WONDERS,
  CROWDING_KEEPS_CITY_SPACING,
  CIVIL_WAR_BY_CAPTOR,
  COMPUTER_PLAYERS_PAY_UPKEEP,
  RANDOM_STARTING_ADVANCES,
  DIPLOMATS_MEET_AS_AT_BORDERS,
  TALKS_BEFORE_AN_EMPTY_CITY,
  CONTACT_BY_ANY_UNIT,
  TALKS_BY_ANY_UNIT,
  AUDIENCES_RESTART_CLOCK,
  NEW_CITIES_BUILD_NOTHING,
  BEST_DEFENDER_FIRST,
  UNITS_DONT_REPEAT,
  SDI_DEFENSE_SPARES_CITIES,
  SETTLERS_WAIT_FOR_SIZE_TWO,
  SETTLERS_WORK_TOGETHER,
  STARTING_ADVANCES_COUNT,
  UNITED_NATIONS_STOPS_COMPUTER_WARS,
} from '@civ-clone/civ1-enhanced/RuleSets';
import { ruleSetStarts } from '@civ-clone/civ1-enhanced/ruleSetStarts';
import {
  HYDRO_PLANT_SITE_RULE as CIV1_HYDRO_PLANT_SITE_RULE,
  POLLUTION_RULE as CIV1_POLLUTION_RULE,
} from '@civ-clone/civ1-city-improvement/RuleIds';
import {
  AGE_BY_TIER_RULE,
  BARBARIAN_ACTIVITY_RULE,
  RATE_MULTIPLIER_BY_AGE_RULE,
  CATCH_UP_FROM_RENAISSANCE_RULE,
  CLEAR_CAPTURED_BUILD_RULE,
  EVERY_ADVANCE_COUNT_RULE,
  HALVE_CITIES_RULE,
  HYDRO_PLANT_SITE_RULE,
  KEEP_VETERAN_RULE,
  LAND_UPRISING_RULE,
  POLLUTION_RULE,
  RAIDERS_ONLY_RULE,
  RAILROAD_IN_CITIES_RULE,
  RAILROAD_FOR_EVERYONE_RULE,
  COASTAL_WONDER_RULES,
  RAILROAD_ON_BOTH_SQUARES_RULE,
  RANSOM_RULE,
  REVALIDATE_BUILDS_RULE,
  SETTLERS_WAIT_RULE,
  SHARED_JOBS_RULE,
  SHARED_WORK_RULE,
  STEAL_RULE,
  TIERED_COST_RULE,
  UNITED_NATIONS_PACIFIED_RULE,
  NO_DISASTER_RULE,
  NO_COMPUTER_WONDER_RULE,
  CIVIL_WAR_OUTRANKS_CAPTOR_RULE,
  EVERYONE_PAYS_UPKEEP_RULE,
  DIPLOMAT_MEETING_RULE,
  TALKS_BEFORE_AN_EMPTY_CITY_RULE,
  CONTACT_BY_ANY_UNIT_RULE,
  TALKS_BY_ANY_UNIT_RULE,
  AUDIENCE_RESTARTS_CLOCK_RULE,
  NO_FIRST_BUILD_RULE,
  BEST_DEFENDER_FIRST_RULE,
  NO_REPEAT_RULE,
} from '@civ-clone/civ1-enhanced/RuleIds';
import {
  CHIEFTAIN_SETTLERS_RULE as CIV1_CHIEFTAIN_SETTLERS_RULE,
  FIRST_BUILD_DEFENDER_RULE as CIV1_FIRST_BUILD_DEFENDER_RULE,
  REPEAT_UNIT_RULE as CIV1_REPEAT_UNIT_RULE,
  HALVE_CITIES_RULE as CIV1_HALVE_CITIES_RULE,
  NO_RAILROAD_IN_CITIES_RULE as CIV1_NO_RAILROAD_IN_CITIES_RULE,
  RAILROAD_BY_HAND_RULE as CIV1_RAILROAD_BY_HAND_RULE,
  RAILROAD_MOVEMENT_RULE as CIV1_RAILROAD_MOVEMENT_RULE,
  START_AFRESH_RULE as CIV1_START_AFRESH_RULE,
  STEAL_RULE as CIV1_STEAL_RULE,
} from '@civ-clone/civ1-unit/RuleIds';
import {
  COMPUTER_BUILDS_NO_WONDER_RULE,
  COMPUTER_WONDER_RULE,
  UNITED_NATIONS_PACIFIED_RULE as CIV1_UNITED_NATIONS_PACIFIED_RULE,
} from '@civ-clone/civ1-wonder/RuleIds';
import {
  CROWDS_PERSON_RULE,
  CROWDS_PERSON_SPACED_RULE,
} from '@civ-clone/simple-ai-client/RuleIds';
import { CIVIL_WAR_WHOSE_RULES } from '@civ-clone/civ1-game-end/RuleIds';
import {
  LAND_UPRISING_RULE as CIV1_LAND_UPRISING_RULE,
  RAIDERS_ONLY_RULE as CIV1_RAIDERS_ONLY_RULE,
  RANSOM_RULE as CIV1_RANSOM_RULE,
} from '@civ-clone/civ1-barbarians/RuleIds';
import Build from '@civ-clone/core-city-build/Rules/Build';
import { KEEP_BUILD_RULE as CIV1_KEEP_BUILD_RULE } from '@civ-clone/civ1-city/RuleIds';
import CityBuild from '@civ-clone/core-city-build/CityBuild';
import { Gunpowder } from '@civ-clone/civ1-science/Advances';
import {
  ADVANCE_COUNT_RULE as CIV1_ADVANCE_COUNT_RULE,
  CATCH_UP_RULE as CIV1_CATCH_UP_RULE,
  COST_RULE as CIV1_COST_RULE,
  RATE_MULTIPLIER_RULE as CIV1_RATE_MULTIPLIER_RULE,
} from '@civ-clone/civ1-science/RuleIds';
import { OBSOLESCENCE } from '@civ-clone/civ1-unit/RuleSets';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import { RuleSetNode } from '@civ-clone/ui-protocol/Requests/RuleSets';
import civilopediaData from '@civ-clone/ui-worker-client/lib/civilopedia';
import { gameForLoad } from '@civ-clone/core-save-game/gameForLoad';
import { hydrate } from '@civ-clone/core-save-game/hydrate';
import { civOneManifest } from './lib/plugins';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import requirementsData from '@civ-clone/ui-worker-client/lib/requirements';
import { save } from '@civ-clone/core-save-game/save';
import setUpCity from '@civ-clone/civ1-city/tests/lib/setUpCity';
import activities, {
  DEFAULT_MEMBER,
  MEMBERS,
  memberId,
} from '@civ-clone/civ1-enhanced/BarbarianActivities';
import activityOf, {
  CLASSIC_ACTIVITY,
} from '@civ-clone/civ1-barbarians/lib/activity';
import i18next from 'i18next';
import {
  ruleSetDescription,
  ruleSetName,
} from '@civ-clone/ui-menus/lib/ruleSetControls';
import { DRAWN_ACTIVITY } from '@civ-clone/civ1-enhanced/lib/barbarianActivity';
import { FEATURE_RULES } from '@civ-clone/civ1-world/Rules/Terrain/feature';
import {
  FOREST_TO_PLAINS,
  PATTERNED_TERRAIN_CHANGED,
  TO_FOREST,
  TO_GRASSLAND,
} from '@civ-clone/civ1-world/Rules/Tile/terrain-changed';
import { PATTERNED_FEATURES } from '@civ-clone/civ1-world/Rules/World/built';
import {
  ANY_OUTCOME_RULES,
  DISTRIBUTION_RULES,
  PATTERNED_HUTS_RULE,
  RANDOM_HUTS_RULE,
  SLOT_RULES,
} from '@civ-clone/civ1-goody-hut/RuleIds';
import { DISASTER_RULES } from '@civ-clone/civ1-city-disaster/RuleIds';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [];
let finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

const throws = (action: () => unknown): string | null => {
  try {
    action();

    return null;
  } catch (error) {
    return (error as Error).constructor.name;
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL ruleSets: stopped before its checks\n');
    process.exitCode = 1;
  }
});

const OFF = { id: OBSOLESCENCE, value: false },
  WARRIOR = 'civ1-unit:city/build/obsolete/Warrior';

const find = (sets: RuleSetNode[], id: string): RuleSetNode | null =>
  sets.reduce(
    (found: RuleSetNode | null, node) =>
      found ?? (node.id === id ? node : find(node.members, id)),
    null
  );

// What is wrong with the sets (#954), with sets and rules made here, in a registry of their own: two sets that replace
//  the same rule, a set that names a rule that isn't loaded, and, apart, a set two packages declare differently.
const problems = (): void => {
  const rules = new RuleRegistry(),
    ruleSets = RuleSetRegistry.of(rules),
    kinds = (answer: { problems: { kind: string; blocking: boolean }[] }) =>
      answer.problems.map(({ kind, blocking }) => `${kind} ${blocking}`);

  [
    'test:original',
    'test:a/replacement',
    'test:b/replacement',
    'test:orphan/rule',
  ].forEach((id) => rules.register(new Rule(id)));

  ruleSets.register(
    new RuleSet('test:base', 'test:original'),
    new RuleSet(
      'test:a',
      { supersedes: ['test:original'] },
      'test:a/replacement'
    ),
    new RuleSet(
      'test:b',
      { supersedes: ['test:original'] },
      'test:b/replacement'
    ),
    new RuleSet('test:orphan', 'test:orphan/rule', 'test:not-loaded')
  );

  const both = ruleSetsData(null, false, ruleSets),
    conflict = both.problems.find(({ kind }) => kind === 'conflict');

  expect(
    'two sets on that replace the same rule are a conflict that blocks, about both, and the set naming a rule that is not loaded is said and does not block; the page is answered all the same',
    [kinds(both).sort(), conflict?.ids, typeof conflict?.message],
    [['conflict true', 'unknown-member false'], ['test:a', 'test:b'], 'string']
  );

  const one = ruleSetsData(
    { choices: both.choices, change: { id: 'test:b', value: false } },
    false,
    ruleSets
  );

  expect(
    'with one of them switched off the conflict is gone, the orphan is still said, and the rule replaced says by what',
    [
      kinds(one),
      one.problems[0]?.ids,
      find(one.sets, 'test:original')?.supersededBy,
      find(one.sets, 'test:original')?.active,
      find(one.sets, 'test:a')?.supersedes,
    ],
    [
      ['unknown-member false'],
      ['test:orphan', 'test:not-loaded'],
      ['test:a'],
      false,
      ['test:original'],
    ]
  );

  expect(
    'and switched back on, the conflict is back: nothing is kept between askings',
    kinds(
      ruleSetsData(
        { choices: one.choices, change: { id: 'test:b', value: true } },
        false,
        ruleSets
      )
    ).sort(),
    ['conflict true', 'unknown-member false']
  );

  expect(
    'a game is not started under the two, and is under one, the orphan notwithstanding',
    [
      throws(() => applyRuleSets([], ruleSets)),
      throws(() => applyRuleSets(one.choices, ruleSets)),
    ],
    ['Error', null]
  );

  expect(
    'nor is a save loaded that chose the two, while one that chose one is, with the orphan to say',
    [
      throws(() => checkSavedRuleSets([], {}, ruleSets)),
      throws(() => checkSavedRuleSets(undefined, {}, ruleSets)),
      checkSavedRuleSets(one.choices, {}, ruleSets).map(({ kind }) => kind),
    ],
    ['Error', 'Error', ['unknown-member']]
  );

  ruleSets.dispose();

  // A package's mistake: two declarations of one set that disagree on whether it starts on.
  const mistaken = new RuleRegistry(),
    mistakes = RuleSetRegistry.of(mistaken);

  mistaken.register(new Rule('test:mistake/rule'));
  mistakes.register(
    new RuleSet('test:mistake', { enabled: true }, 'test:mistake/rule'),
    new RuleSet('test:mistake', { enabled: false })
  );

  const mistake = ruleSetsData(null, false, mistakes);

  expect(
    "a package's mistake is answered, not thrown, and blocks: no game starts, and no save loads, under it",
    [
      kinds(mistake),
      mistake.sets.map(({ id }) => id),
      throws(() => applyRuleSets([], mistakes)),
      throws(() => checkSavedRuleSets([], {}, mistakes)),
    ],
    [['option-conflict true'], ['test:mistake'], 'Error', 'Error']
  );

  mistakes.dispose();
};

const check = async (): Promise<void> => {
  problems();

  const { rules, ruleSets } = defaultGame,
    // The units' entries, and not the Wonders', which go obsolete by rules of their own.
    obsolete = (): string[] =>
      requirementsData()
        .map(({ id }) => id)
        .filter((id) => id.startsWith('civ1-unit:city/build/obsolete/'));

  expect(
    "the plugins' sets name only rules and sets that are registered, and nothing is wrong with them",
    [throws(() => ruleSets.check()), ruleSets.validate()],
    [null, []]
  );

  // --- what the setup is told ------------------------------------------------------------------------------------
  const start = ruleSetsData(null),
    set = find(start.sets, OBSOLESCENCE);

  expect(
    'units going obsolete is a set the setup is told of: on, a checkbox, over thirteen rules, nothing chosen',
    [
      set?.kind,
      set?.state,
      set?.switchable,
      set?.active,
      set?.members.length,
      set?.members.every(
        ({ kind, id }) =>
          kind === 'rule' && id.startsWith('civ1-unit:city/build/obsolete/')
      ),
      start.choices,
    ],
    ['set', 'on', true, true, 13, true, []]
  );

  const off = ruleSetsData({ choices: [], change: OFF });

  expect(
    'switched off, it is off with every rule beneath it, and that is one choice',
    [
      find(off.sets, OBSOLESCENCE)?.state,
      find(off.sets, OBSOLESCENCE)?.members.every(
        ({ state }) => state === 'off'
      ),
      off.choices,
      rules.getById(WARRIOR)?.enabled(),
    ],
    ['off', true, [OFF], false]
  );

  const mixed = ruleSetsData({
    choices: off.choices,
    change: { id: WARRIOR, value: true },
  });

  expect(
    'with one of its rules back on, it is mixed, and the choices say which',
    [
      find(mixed.sets, OBSOLESCENCE)?.state,
      mixed.choices.length,
      mixed.choices.some(({ id }) => id === OBSOLESCENCE),
    ],
    ['mixed', 12, false]
  );

  expect(
    'nothing is kept between one asking and the next: asked with nothing, the sets are as they start',
    [
      find(ruleSetsData(null).sets, OBSOLESCENCE)?.state,
      rules.getById(WARRIOR)?.enabled(),
    ],
    ['on', true]
  );

  // --- the enhanced rules (#954) -------------------------------------------------------------------------------------
  // Each set beneath them, in the order the setup draws them, with its enhanced rule and the originals it replaces (none
  //  for the obsolete build dropped, which is a rule added to the original's).
  const originalsOf = (originals: string | string[] | null): string[] =>
    originals === null
      ? []
      : Array.isArray(originals)
      ? originals
      : [originals];

  const sets: [string, string | string[], string | string[] | null][] = [
      [HYDRO_PLANT_SITE, HYDRO_PLANT_SITE_RULE, CIV1_HYDRO_PLANT_SITE_RULE],
      [BARBARIAN_LEADER_RANSOM, RANSOM_RULE, CIV1_RANSOM_RULE],
      [OBSOLETE_BUILDS, REVALIDATE_BUILDS_RULE, null],
      [CAPTURED_CITY_BUILD, CLEAR_CAPTURED_BUILD_RULE, CIV1_KEEP_BUILD_RULE],
      [POLLUTION_IN_EVERY_CITY, POLLUTION_RULE, CIV1_POLLUTION_RULE],
      [BARBARIAN_CITY_BUILDS, RAIDERS_ONLY_RULE, CIV1_RAIDERS_ONLY_RULE],
      [BARBARIAN_UPRISINGS, LAND_UPRISING_RULE, CIV1_LAND_UPRISING_RULE],
      [
        UNITED_NATIONS_STOPS_COMPUTER_WARS,
        UNITED_NATIONS_PACIFIED_RULE,
        CIV1_UNITED_NATIONS_PACIFIED_RULE,
      ],
      [EVEN_ADVANCE_STEALING, STEAL_RULE, CIV1_STEAL_RULE],
      [SDI_DEFENSE_SPARES_CITIES, HALVE_CITIES_RULE, CIV1_HALVE_CITIES_RULE],
      [DEFECTORS_STAY_VETERAN, KEEP_VETERAN_RULE, CIV1_START_AFRESH_RULE],
      [
        SETTLERS_WAIT_FOR_SIZE_TWO,
        SETTLERS_WAIT_RULE,
        CIV1_CHIEFTAIN_SETTLERS_RULE,
      ],
      [FIXED_RESEARCH_COSTS, TIERED_COST_RULE, CIV1_COST_RULE],
      // #1076: rules added to Civ1's, so nothing to replace; one of them stands for the rest.
      [AGES, AGE_BY_TIER_RULE, null],
      // #1077: two rules, each in place of one of civ1-science's.
      [
        RESEARCH_COST_BY_AGE,
        [RATE_MULTIPLIER_BY_AGE_RULE, CATCH_UP_FROM_RENAISSANCE_RULE],
        [CIV1_RATE_MULTIPLIER_RULE, CIV1_CATCH_UP_RULE],
      ],
      // #973: today's count, on to start with, in place of v474.05's of only the advances gained in play.
      [
        STARTING_ADVANCES_COUNT,
        EVERY_ADVANCE_COUNT_RULE,
        CIV1_ADVANCE_COUNT_RULE,
      ],
      // #1008: a rule added to Civ1's, answering civ1-barbarians' activity level with the level chosen beneath it.
      [BARBARIAN_ACTIVITY, BARBARIAN_ACTIVITY_RULE, null],
      // #1029: today's railroads, on to start with, in place of v474.05's refusal of a city's Railroad and its
      //  movement.
      [
        RAILROADS_IN_CITIES,
        [RAILROAD_IN_CITIES_RULE, RAILROAD_ON_BOTH_SQUARES_RULE],
        [CIV1_NO_RAILROAD_IN_CITIES_RULE, CIV1_RAILROAD_MOVEMENT_RULE],
      ],
      // #1134: every unit's free railroad move, on to start with, in place of v474.05's for the human's units moved
      //  by hand.
      [
        RAILROADS_FOR_EVERYONE,
        RAILROAD_FOR_EVERYONE_RULE,
        CIV1_RAILROAD_BY_HAND_RULE,
      ],
      // #1059: rules added to Civ1's, so nothing to replace; on to start with.
      [SETTLERS_WORK_TOGETHER, [SHARED_JOBS_RULE, SHARED_WORK_RULE], null],
      // #847: rules added to Civ1's, one for each Wonder of the sea, so nothing to replace; on to start with.
      [COASTAL_WONDERS, Object.values(COASTAL_WONDER_RULES), null],
      // #1307: today's special resources and Grassland and River shields, rolled for as each terrain is made, on to
      //  start with, in place of v474.05's, laid by each square's position.
      [
        RANDOM_SPECIAL_RESOURCES,
        [
          ...Object.keys(FEATURE_RULES),
          FOREST_TO_PLAINS,
          TO_FOREST,
          TO_GRASSLAND,
        ],
        [PATTERNED_FEATURES, PATTERNED_TERRAIN_CHANGED],
      ],
      // #1630: today's huts, placed at random, on to start with, in place of v474.05's, by each square's position.
      [
        RANDOM_HUTS,
        [RANDOM_HUTS_RULE, ...Object.values(DISTRIBUTION_RULES)],
        PATTERNED_HUTS_RULE,
      ],
      // #655: today's odds, any outcome a hut can give, each as likely, on to start with, in place of v474.05's four
      //  slots.
      [
        ANY_HUT_OUTCOME,
        Object.values(ANY_OUTCOME_RULES),
        Object.values(SLOT_RULES),
      ],
      // #150: no city disasters, as Civ1 Enhanced had none before, on to start with, in place of v474.05's.
      [NO_CITY_DISASTERS, NO_DISASTER_RULE, DISASTER_RULES],
      // #174: the computer players building their own Wonders, on to start with, in place of v474.05's giving them.
      [
        COMPUTER_PLAYERS_BUILD_WONDERS,
        NO_COMPUTER_WONDER_RULE,
        [COMPUTER_WONDER_RULE, COMPUTER_BUILDS_NO_WONDER_RULE],
      ],
      // #174: a computer player settling up against a person keeps 4 squares off, on to start with, in place of
      //  v474.05's 2.
      [
        CROWDING_KEEPS_CITY_SPACING,
        CROWDS_PERSON_SPACED_RULE,
        CROWDS_PERSON_RULE,
      ],
      // #125: an empire splits when it outranks whoever took its capital, on to start with, in place of v474.05's
      //  two conditions (a computer player's, that outranks the person).
      [
        CIVIL_WAR_BY_CAPTOR,
        CIVIL_WAR_OUTRANKS_CAPTOR_RULE,
        CIVIL_WAR_WHOSE_RULES,
      ],
      // #1670: a rule added to Civ1's, having the computer players pay upkeep too, off to start with; v474.05's rule,
      //  charging the person, stays.
      [COMPUTER_PLAYERS_PAY_UPKEEP, EVERYONE_PAYS_UPKEEP_RULE, null],
      // #1646: up to three random advances for each civilization as a game starts, as before, on to start with, in
      //  place of v474.05's help for the poorer starts.
      [RANDOM_STARTING_ADVANCES, STARTING_ADVANCES_RULE, START_HANDICAP_RULE],
      // #1746: a Diplomat's meeting with a leader held as any meeting, as before, on to start with, in place of
      //  v474.05's audience.
      [
        DIPLOMATS_MEET_AS_AT_BORDERS,
        DIPLOMAT_MEETING_RULE,
        DIPLOMAT_AUDIENCE_RULE,
      ],
      // #733: ours, on to start with: a land unit beside an empty city meets its owner. Nothing of v474.05's is
      //  replaced, as it has no meeting there at all.
      [TALKS_BEFORE_AN_EMPTY_CITY, TALKS_BEFORE_AN_EMPTY_CITY_RULE, null],
      // #1811: any unit makes contact, ships, aircraft and beside an empty city too, on to start with, in place of
      //  v474.05's, where only a land unit on land does.
      [CONTACT_BY_ANY_UNIT, CONTACT_BY_ANY_UNIT_RULE, CONTACT_ON_LAND_RULE],
      // #1811: any unit meets the units beside it, ships and aircraft too, on to start with, in place of both of
      //  v474.05's rules, where only a land unit on land meets a unit on land that isn't an aircraft.
      [
        TALKS_BY_ANY_UNIT,
        TALKS_BY_ANY_UNIT_RULE,
        [MEETS_ON_LAND_RULE, MEETS_NEIGHBOURS_RULE],
      ],
      // #1797: every meeting restarts the meeting clock, a Diplomat's audience too, on to start with, in place of
      //  v474.05's, where an audience leaves it as it was.
      [
        AUDIENCES_RESTART_CLOCK,
        AUDIENCE_RESTARTS_CLOCK_RULE,
        CIV1_RESTARTS_CLOCK_RULE,
      ],
      // #1813: the build options that were a browser's. A new city builds nothing until its player chooses, off to
      //  start with, in place of v474.05's defender and of the best defender (#1908); and a city asks after each unit,
      //  on to start with, in place of v474.05's repeat.
      [
        NEW_CITIES_BUILD_NOTHING,
        NO_FIRST_BUILD_RULE,
        [CIV1_FIRST_BUILD_DEFENDER_RULE, BEST_DEFENDER_FIRST_RULE],
      ],
      // #1908: the best defender a new city can build, Spearmen with Bronze Working, as play was, on to start with,
      //  in place of v474.05's.
      [
        BEST_DEFENDER_FIRST,
        BEST_DEFENDER_FIRST_RULE,
        CIV1_FIRST_BUILD_DEFENDER_RULE,
      ],
      [UNITS_DONT_REPEAT, NO_REPEAT_RULE, CIV1_REPEAT_UNIT_RULE],
    ],
    // Those off to start with (#1814): the computer players' upkeep (#1670), and the new city that builds nothing.
    startsOff = [COMPUTER_PLAYERS_PAY_UPKEEP, NEW_CITIES_BUILD_NOTHING],
    // As a game starts: every one on but the variants that start off; the research sets (#1597) and the coastal
    //  Wonders (#847) start on.
    asPlayed = sets.map(([id]) => id).filter((id) => !startsOff.includes(id)),
    // Which of the rules they switch run, enhanced and original (a set may have more than one of each).
    // Each once, in order: a rule can be one set's and another's original (#1908).
    once = (ids: string[]): string[] => [...new Set(ids)].sort(),
    running = (): string[] =>
      once(
        sets
          .flatMap(([, enhanced, originals]) => [
            ...originalsOf(enhanced),
            ...originalsOf(originals),
          ])
          .filter(
            (id): id is string =>
              id !== null && (rules.getById(id)?.enabled() ?? false)
          )
      ),
    // Which of them should run with `on` the sets in force: each one's enhanced rule, or else its original; but none a
    //  set in force stands in the place of, as the new city that builds nothing does of the best defender (#1908).
    inForce = (on: string[]): string[] => {
      const replaced = sets
          .filter(([id]) => on.includes(id))
          .flatMap(([, , originals]) => originalsOf(originals)),
        // And none that's a set's own rule while that set's off, though another set off stands in its place.
        off = sets
          .filter(([id]) => !on.includes(id))
          .flatMap(([, enhanced]) => originalsOf(enhanced));

      return once(
        sets
          .flatMap(([id, enhanced, originals]) =>
            on.includes(id) ? originalsOf(enhanced) : originalsOf(originals)
          )
          .filter((id) => !replaced.includes(id) && !off.includes(id))
      );
    },
    // How the setup should draw each set with `on` the sets in force.
    drawn = (on: string[]): string[] =>
      sets.map(([id]) => `${id} ${on.includes(id) ? 'on' : 'off'}`),
    enhanced = (nodes: RuleSetNode[]): unknown => {
      const node = find(nodes, ENHANCED);

      return [
        node?.kind,
        node?.state,
        node?.switchable,
        node?.members.map(({ id, state }) => `${id} ${state}`),
      ];
    },
    asStarted = ruleSetsData(null);

  expect(
    'the enhanced rules are a set the setup is told of, mixed: the new city that builds nothing and the computer players’ upkeep off, the others on, as a game starts; nothing is chosen, and nothing is wrong',
    [enhanced(asStarted.sets), asStarted.choices, asStarted.problems],
    [['set', 'mixed', true, drawn(asPlayed)], [], []]
  );
  expect(
    "and so the best defender for a new city runs, and each other enhanced rule in place of the original's",
    running(),
    inForce(asPlayed)
  );
  expect(
    'each that replaces an original rule says so',
    sets.map(([id]) => find(asStarted.sets, id)?.supersedes ?? []),
    sets.map(([, , originals]) => originalsOf(originals))
  );

  const switched = (
    change: { id: string; value: boolean },
    choices = asStarted.choices
  ) => {
    const answer = ruleSetsData({ choices, change });

    return {
      answer,
      seen: [enhanced(answer.sets), answer.choices, answer.problems, running()],
    };
  };

  // Each that starts off, ticked alone: its rule runs in place of the original, and only that one.
  startsOff.forEach((id: string): void => {
    const on = [...asPlayed, id];

    expect(
      `${id} ticked: the set is on, and its rule runs in place of the original`,
      switched({ id, value: true }).seen,
      [
        // The parent on once every one beneath it is.
        ['set', on.length === sets.length ? 'on' : 'mixed', true, drawn(on)],
        [{ id, value: true }],
        [],
        inForce(on),
      ]
    );
  });

  // Each that starts on, unticked alone: the parent mixed, the choice that one, and its original running again.
  asPlayed.forEach((id: string): void => {
    const on = asPlayed.filter((other) => other !== id);

    expect(
      `${id} unticked: the original's rule runs again, and only that one`,
      switched({ id, value: false }).seen,
      [
        ['set', 'mixed', true, drawn(on)],
        [{ id, value: false }],
        [],
        inForce(on),
      ]
    );
  });

  const allOff = switched({ id: ENHANCED, value: false });

  expect(
    'the enhanced rules unticked as one: every one off, and the original rules run',
    allOff.seen,
    [
      ['set', 'off', true, drawn([])],
      // As a whole, so a rule added later is off too (#2432).
      [{ id: ENHANCED, value: false }],
      [],
      inForce([]),
    ]
  );
  expect(
    'and ticked again as one: every one on, the computer players’ upkeep and the new city that builds nothing too',
    switched({ id: ENHANCED, value: true }, allOff.answer.choices).seen,
    [
      ['set', 'on', true, drawn(sets.map(([id]) => id))],
      startsOff.map((id) => ({ id, value: true })),
      [],
      inForce(sets.map(([id]) => id)),
    ]
  );
  expect(
    '(and asked with nothing, they are as they start)',
    [enhanced(ruleSetsData(null).sets), running()],
    [['set', 'mixed', true, drawn(asPlayed)], inForce(asPlayed)]
  );

  expect(
    'a choice nothing answers to is left out, a change nothing answers to is refused, and so is a wrong shape',
    [
      ruleSetsData({ choices: [{ id: 'nothing:here', value: false }, OFF] })
        .choices,
      throws(() =>
        ruleSetsData({
          choices: [],
          change: { id: 'nothing:here', value: false },
        })
      ),
      throws(() => ruleSetsData({ choices: 'civ1-unit:obsolescence' } as any)),
      throws(() =>
        ruleSetsData({ choices: [], change: { id: OBSOLESCENCE } } as any)
      ),
    ],
    [[OFF], 'UnknownRuleSetError', 'TypeError', 'TypeError']
  );

  // --- a game started under them -----------------------------------------------------------------------------------
  expect(
    'a game does not start with a choice nothing answers to, or with choices that are not a list of them',
    [
      throws(() => applyRuleSets([{ id: 'nothing:here', value: false }])),
      throws(() => applyRuleSets({ [OBSOLESCENCE]: false })),
      throws(() => applyRuleSets([])),
    ],
    ['Error', 'TypeError', null]
  );

  applyRuleSets([OFF]);

  expect(
    'once a game is being played the sets are described and not switched',
    [
      find(
        ruleSetsData(
          { choices: [], change: { id: OBSOLESCENCE, value: true } },
          true
        ).sets,
        OBSOLESCENCE
      )?.state,
      rules.getById(WARRIOR)?.enabled(),
    ],
    ['off', false]
  );

  expect(
    'with it off, the civilopedia is told of no unit going obsolete or being replaced, and no entry names either',
    [
      obsolete(),
      requirementsData().filter(({ relation }) => relation === 'replacedBy')
        .length,
      civilopediaData()
        .flatMap(({ requires, leadsTo }) => [...requires, ...leadsTo])
        .filter((id) =>
          /^civ1-unit:(city\/build\/obsolete|unit\/replaced-by)\//.test(id)
        ),
      requirementsData().some(
        ({ id }) => id === 'civ1-unit:city/build/requires-advance/Musketman'
      ),
    ],
    [[], 0, [], true]
  );

  // --- saved and loaded --------------------------------------------------------------------------------------------
  defaultGame.engine.registerPlugins(civOneManifest);
  registerClasses(defaultGame);

  const file = save(defaultGame, { name: 'rule sets', createdAt: 0 });

  expect('a save says what the game chose', file.ruleSets, { choices: [OFF] });

  // As a fresh worker is before it loads: the plugins in, nothing chosen.
  ruleSets.reset();

  expect(
    '(a fresh boot has units going obsolete, and being replaced)',
    [
      rules.getById(WARRIOR)?.enabled(),
      obsolete().length,
      requirementsData().filter(({ relation }) => relation === 'replacedBy')
        .length,
    ],
    [true, 13, 13]
  );

  const loaded = gameForLoad(defaultGame);

  registerClasses(loaded, { collisions: [] });
  hydrate(file, loaded);

  expect(
    'and the game loaded from it is played under the same: the set is off again, and saved again as it was',
    [
      loaded.ruleSets === ruleSets,
      ruleSets.state(OBSOLESCENCE),
      rules.getById(WARRIOR)?.enabled(),
      save(loaded, { name: 'rule sets', createdAt: 0 }).ruleSets,
    ],
    [true, 'off', false, { choices: [OFF] }]
  );

  const { ruleSets: recorded, ...before } = file;

  hydrate(before, loaded);

  expect(
    'a save from before rule sets, which records none, is played with every set as it starts',
    [recorded, ruleSets.state(OBSOLESCENCE), rules.getById(WARRIOR)?.enabled()],
    [{ choices: [OFF] }, 'on', true]
  );

  // --- the enhanced rules started, saved and loaded (#954) ------------------------------------------------------
  // Every set unticked but SDI Defense's and the obsolete build, which start on (#1814); the computer players' upkeep
  //  and the new city that builds nothing, which start off, left off.
  const enhancedChoices = [
      { id: HYDRO_PLANT_SITE, value: false },
      { id: BARBARIAN_LEADER_RANSOM, value: false },
      { id: CAPTURED_CITY_BUILD, value: false },
      { id: POLLUTION_IN_EVERY_CITY, value: false },
      { id: BARBARIAN_CITY_BUILDS, value: false },
      { id: BARBARIAN_UPRISINGS, value: false },
      { id: UNITED_NATIONS_STOPS_COMPUTER_WARS, value: false },
      { id: EVEN_ADVANCE_STEALING, value: false },
      { id: DEFECTORS_STAY_VETERAN, value: false },
      { id: SETTLERS_WAIT_FOR_SIZE_TWO, value: false },
      { id: FIXED_RESEARCH_COSTS, value: false },
      { id: AGES, value: false },
      { id: RESEARCH_COST_BY_AGE, value: false },
      { id: STARTING_ADVANCES_COUNT, value: false },
      { id: BARBARIAN_ACTIVITY, value: false },
      { id: RAILROADS_IN_CITIES, value: false },
      { id: RAILROADS_FOR_EVERYONE, value: false },
      { id: SETTLERS_WORK_TOGETHER, value: false },
      { id: COASTAL_WONDERS, value: false },
      { id: RANDOM_SPECIAL_RESOURCES, value: false },
      { id: RANDOM_HUTS, value: false },
      { id: ANY_HUT_OUTCOME, value: false },
      { id: NO_CITY_DISASTERS, value: false },
      { id: COMPUTER_PLAYERS_BUILD_WONDERS, value: false },
      { id: CROWDING_KEEPS_CITY_SPACING, value: false },
      { id: CIVIL_WAR_BY_CAPTOR, value: false },
      { id: RANDOM_STARTING_ADVANCES, value: false },
      { id: DIPLOMATS_MEET_AS_AT_BORDERS, value: false },
      { id: TALKS_BEFORE_AN_EMPTY_CITY, value: false },
      { id: CONTACT_BY_ANY_UNIT, value: false },
      { id: TALKS_BY_ANY_UNIT, value: false },
      { id: AUDIENCES_RESTART_CLOCK, value: false },
      { id: BEST_DEFENDER_FIRST, value: false },
      { id: UNITS_DONT_REPEAT, value: false },
    ],
    enhancedOn = [OBSOLETE_BUILDS, SDI_DEFENSE_SPARES_CITIES];

  // What the civilopedia and the build-refusal window are told a Hydro Plant needs where it stands (#954): the
  //  conditions of its requirements in force, as the worker sends them when asked.
  const hydroSite = (): string[] =>
    requirementsData()
      .filter(
        ({ subject, relation }) =>
          subject === 'HydroPlant' && relation === 'requires'
      )
      .flatMap(({ targets }) =>
        targets.flatMap((target) =>
          'condition' in target ? [target.condition] : []
        )
      );

  applyRuleSets([]);

  const defaultSite = hydroSite();

  applyRuleSets(enhancedChoices);

  const startedRunning = running(),
    startedSite = hydroSite(),
    enhancedFile = save(defaultGame, { name: 'enhanced', createdAt: 0 });

  ruleSets.reset();

  const resetRunning = running(),
    resetSite = hydroSite();

  hydrate(enhancedFile, loaded);

  expect(
    'a Hydro Plant needs Mountains or a River on or next to the city as the game starts (#1814), and next to it in a game started with the original site, or loaded from one: one or the other, never both',
    [defaultSite, startedSite, resetSite, hydroSite()],
    [
      ['civ1-enhanced:mountains-or-river-on-or-nearby'],
      ['civ1-city-improvement:mountains-or-river-nearby'],
      ['civ1-enhanced:mountains-or-river-on-or-nearby'],
      ['civ1-city-improvement:mountains-or-river-nearby'],
    ]
  );

  expect(
    'a game started with SDI Defense sparing its city, and the original Hydro Plant site, ransom, defectors, barbarians’ activity, a unit repeated, captured build, pollution, Barbarian builds and uprisings, United Nations, stealing, Settlers, research costs, ages, research cost by age, count of advances, special resources, contact and talks by any unit, talks before an empty city and audiences saves them, and loads under them again',
    [
      startedRunning,
      enhancedFile.ruleSets,
      resetRunning,
      running(),
      ruleSets.choices(),
    ],
    [
      inForce(enhancedOn),
      { choices: enhancedChoices },
      inForce(asPlayed),
      inForce(enhancedOn),
      enhancedChoices,
    ]
  );

  ruleSets.reset();

  // --- the barbarians' activity (#1008) ----------------------------------------------------------------------------
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../../translations/civ2-barbarians/en');
  await import('../../translations/civ1-enhanced/en');
  await import('../../translations/civ1-enhanced/en-GB');

  const described = ruleSetsData(null).sets,
    activitySet = find(described, BARBARIAN_ACTIVITY),
    level = find(described, BARBARIAN_ACTIVITY_LEVEL);

  expect(
    "the barbarians' activity is a set the setup is told of, on, over a choice of four levels and a random one, Active to start with, each named as Civilization II's choice is and described",
    [
      [activitySet?.kind, activitySet?.state, activitySet?.switchable],
      activitySet?.members.map(({ id, kind }) => `${id} ${kind}`),
      [level?.kind, level?.chosen, level?.active],
      level?.members.map(({ id }) => [
        id,
        ruleSetName(id),
        ruleSetDescription(id) !== '',
      ]),
      [ruleSetName(BARBARIAN_ACTIVITY_LEVEL), ruleSetName(BARBARIAN_ACTIVITY)],
      [
        ruleSetDescription(BARBARIAN_ACTIVITY_LEVEL),
        ruleSetDescription(BARBARIAN_ACTIVITY) !== '',
      ],
    ],
    [
      ['set', 'on', true],
      [`${BARBARIAN_ACTIVITY_RULE} rule`, `${BARBARIAN_ACTIVITY_LEVEL} choice`],
      ['choice', DEFAULT_MEMBER, true],
      MEMBERS.map((id, index) => [
        id,
        ['Dormant', 'Sporadic', 'Active', 'Fierce', 'Random'][index],
        true,
      ]),
      ['Barbarians', 'You choose how active the Barbarians are'],
      [ruleSetDescription('civ2-barbarians:activity'), true],
    ]
  );

  await i18next.changeLanguage('en-GB');

  expect('(and the same in British English)', MEMBERS.map(ruleSetName), [
    'Dormant',
    'Sporadic',
    'Active',
    'Fierce',
    'Random',
  ]);

  await i18next.changeLanguage('en');

  // At random (the set is on as it starts, #1814): the level is drawn when it is first asked for, kept with the game,
  //  and loaded with it.
  const barbarianChoices = [
    { id: BARBARIAN_ACTIVITY_LEVEL, value: memberId('random') },
  ];

  applyRuleSets(barbarianChoices);

  const drawnActivity = activityOf(rules),
    drawnLevel = defaultGame.pendingEffects
      .getByHandler(DRAWN_ACTIVITY)
      .map((record) => record.data()),
    activityFile = save(defaultGame, { name: 'barbarians', createdAt: 0 });

  // As a fresh worker is before it loads.
  defaultGame.pendingEffects.unregister(
    ...defaultGame.pendingEffects.getByHandler(DRAWN_ACTIVITY)
  );
  ruleSets.reset();

  const resetActivity = activityOf(rules);

  // Into the default game, as the worker loads a save (`packages/worker-client/loadGame.ts`): its rules read the game
  //  they were registered with, and `gameForLoad` makes the state registries anew.
  hydrate(activityFile, defaultGame);

  const loadedCalls = defaultGame.rng.calls(),
    loadedActivity = activityOf(rules);

  expect(
    "a game started with the barbarians' activity drawn at random saves the choice and the level drawn, and loads with both, drawing nothing more; as a game starts, the barbarians are the original's",
    [
      drawnLevel.length,
      Object.values(activities).includes(drawnActivity),
      activityFile.ruleSets,
      resetActivity === CLASSIC_ACTIVITY,
      ruleSets.choices(),
      defaultGame.pendingEffects
        .getByHandler(DRAWN_ACTIVITY)
        .map((record) => record.data()),
      loadedActivity === drawnActivity,
      defaultGame.rng.calls() - loadedCalls,
    ],
    [
      1,
      true,
      { choices: barbarianChoices },
      true,
      barbarianChoices,
      drawnLevel,
      true,
      0,
    ]
  );

  defaultGame.pendingEffects.unregister(
    ...defaultGame.pendingEffects.getByHandler(DRAWN_ACTIVITY)
  );
  ruleSets.reset();

  // --- what it does to a city --------------------------------------------------------------------------------------
  // An inland city, with the build rules of every plugin, of a player who has Gunpowder.
  const cityRules = new RuleRegistry(),
    city = await setUpCity({ ruleRegistry: cityRules }),
    research = new PlayerResearch(city.player(), defaultGame.advances, rules),
    cityBuild = new CityBuild(
      city,
      defaultGame.availableCityBuildItems,
      cityRules
    ),
    buildable = (Item: Function): boolean =>
      cityBuild.available().some((BuildItem) => BuildItem.item() === Item);

  defaultGame.playerResearch.register(research);
  cityRules.register(...rules.get(Build));
  research.addAdvance(Gunpowder);

  expect(
    'as the game is by default, a city whose player has Gunpowder builds Musketmen and no more Warriors',
    [buildable(Musketman), buildable(Warrior)],
    [true, false]
  );

  applyRuleSets([OFF]);

  expect(
    'in a game started without units going obsolete, it builds Musketmen and Warriors still',
    [buildable(Musketman), buildable(Warrior)],
    [true, true]
  );

  // --- the obsolete build dropped (#693, #954) -------------------------------------------------------------------
  // A city of a player who doesn't know Gunpowder, building Warriors, in a game started with `choices`: what it is
  //  building once Gunpowder is discovered.
  const buildingAfterGunpowder = async (
    choices: { id: string; value: boolean }[]
  ): Promise<string | null> => {
    applyRuleSets(choices);

    const ownRules = new RuleRegistry(),
      ownCity = await setUpCity({ ruleRegistry: ownRules }),
      ownResearch = new PlayerResearch(
        ownCity.player(),
        defaultGame.advances,
        rules
      ),
      ownBuild = new CityBuild(
        ownCity,
        defaultGame.availableCityBuildItems,
        ownRules
      );

    ownRules.register(...rules.get(Build));
    defaultGame.playerResearch.register(ownResearch);
    defaultGame.cities.register(ownCity);
    defaultGame.cityBuilds.register(ownBuild);
    ownBuild.build(Warrior);
    ownResearch.addAdvance(Gunpowder);

    const building = ownBuild.building()?.item().name ?? null;

    defaultGame.cityBuilds.unregister(ownBuild);
    defaultGame.cities.unregister(ownCity);
    defaultGame.playerResearch.unregister(ownResearch);

    return building;
  };

  expect(
    'a city building Warriors when its player discovers Gunpowder stops building them, as the game is by default; with the obsolete build unticked, or the enhanced rules, it goes on',
    [
      await buildingAfterGunpowder([]),
      await buildingAfterGunpowder([{ id: OBSOLETE_BUILDS, value: false }]),
      await buildingAfterGunpowder([{ id: ENHANCED, value: false }]),
    ],
    [null, 'Warrior', 'Warrior']
  );

  // A save from before a set was added records nothing for it, and is played with it as it starts: talks by any unit
  //  on, and the computer players' upkeep (#1670), which was on, off.
  checkSavedRuleSets(
    enhancedChoices.filter(({ id }) => id !== TALKS_BY_ANY_UNIT),
    {}
  );

  expect(
    'a save that says nothing of a set is played with it as a game starts now: talks by any unit on, and the computer players’ upkeep off',
    [
      ruleSets.state(TALKS_BY_ANY_UNIT),
      ruleSets.state(COMPUTER_PLAYERS_PAY_UPKEEP),
      rules.getById(EVERYONE_PAYS_UPKEEP_RULE)?.enabled(),
      ruleSets.state(CIVIL_WAR_BY_CAPTOR),
    ],
    ['on', 'off', false, 'off']
  );

  // And one that switched the upkeep on keeps it.
  checkSavedRuleSets([{ id: COMPUTER_PLAYERS_PAY_UPKEEP, value: true }], {});

  expect(
    'a save that switched the computer players’ upkeep on keeps it on',
    [
      ruleSets.state(COMPUTER_PLAYERS_PAY_UPKEEP),
      rules.getById(EVERYONE_PAYS_UPKEEP_RULE)?.enabled(),
    ],
    ['on', true]
  );

  // #2432: made with a version that had every set off, the sets added since are off too. One left on, and the rest are
  //  as it says.
  const madeWith = { '@civ-clone/civ1-enhanced': '0.1.22' },
    allOffThen = ruleSetStarts['0.1.22']!.map((id) => ({ id, value: false }));

  expect(
    'a save with every enhanced rule off keeps those added since off; with one left on, they start as they do',
    [allOffThen, allOffThen.slice(1)].map((choices) => {
      checkSavedRuleSets(choices, madeWith);

      return [
        ruleSets.state(ENHANCED),
        ruleSets.state(CONTACT_BY_ANY_UNIT),
        ruleSets.choices().length,
      ];
    }),
    [
      ['off', 'off', 1],
      // Every one said to be off but the computer players' upkeep, which starts off now (#1670).
      ['mixed', 'on', allOffThen.length - 2],
    ]
  );

  ruleSets.reset();

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL ruleSets (${failures.length})\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(
    `PASS ruleSets (${ruleSets.entries().length} set(s), ${
      set?.members.length
    } rules in ${OBSOLESCENCE})\n`
  );
};

import('../../src/js/plugins').then(check).catch((error) => {
  process.stderr.write(`FAIL ruleSets: ${error?.stack ?? error}\n`);
  process.exit(1);
});
