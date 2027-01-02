// An ordinary game loses nothing to what leaves out a scenario's missing things (#2353). `inThisGame` reads a
//  scenario's requirement entries and Civilopedia through the game's own lists, so that a scenario which takes
//  advances and Wonders out of Civilization shows none of them (`threeKingdoms`). A game of Civilization or
//  Civilization II isn't read that way at all: with no add-on, and with every add-on that can be ticked on it, every
//  entry in force is the game's, with every target it names; every advance, build item and government is in the game;
//  and the Civilopedia has as many entries as it had before any of this, counted then with the same games. What
//  reading one as a scenario's would change is pinned too, so that it is known. Each game is a process of its own, as
//  each is a worker: plugins can't be unloaded.
//
//   --scenario report <set>       load <set> and say what `inThisGame` makes of it
//   --scenario report <set>+all   the same, with every add-on that can be ticked on it
//
// And the two lists a game is asked for as it starts (`gameLacks`, `cityFounders`) answer with nothing rather than
//  fail where they can't be read; and a revolution is only kept from a player with nothing to choose in a scenario's
//  game.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import {
  entriesInForce,
  inThisGame,
} from '@civ-clone/ui-worker-client/lib/requirements';
import gameLacks, {
  listOrNone,
} from '@civ-clone/ui-worker-client/lib/gameLacks';
import Game from '@civ-clone/core-game/Game';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import withoutIdleRevolution, {
  hasGovernmentToChoose,
} from '@civ-clone/ui-worker-client/lib/revolutionChoice';
import { revolutionTerms } from '@civ-clone/base-government-change/lib/terms';
import cityFounders from '@civ-clone/ui-worker-client/lib/cityFounders';
import civilopediaData from '@civ-clone/ui-worker-client/lib/civilopedia';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { execFileSync } from 'node:child_process';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

type Report = {
  addOns: string[];
  inForce: number;
  entries: number;
  // Entries in force that aren't the game's as they stand: each with the targets it names that the game hasn't.
  changed: [id: string, without: string[]][];
  // The same, were the game read as a scenario's is.
  asScenario: [id: string, without: string[]][];
  // Whether a Despot has a government to choose with only Despotism and Anarchy open, and with every government.
  toChoose: boolean[];
  // Whether a revolution is still among the actions of one with nothing to choose: in this game, and in a scenario's.
  revolution: boolean[];
  // Advances, build items and governments the game is said not to have.
  missing: string[];
  listed: { advances: number; buildItems: number; governments: number };
  civilopedia: number;
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1]!,
  asked = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2]!,
  plugins = pluginsFrom(pluginSets);

// Every add-on that can be ticked on `set`, each unless it can't be ticked with one before it.
const addOnsFor = (set: string): string[] =>
  (plugins.addOns ?? [])
    .filter(({ sets }) => sets.includes(set))
    .reduce(
      (ticked: string[], { id, conflictsWith }) =>
        conflictsWith.some((other) => ticked.includes(other))
          ? ticked
          : [...ticked, id],
      []
    );

const named = (Item: unknown): string =>
  typeof Item === 'function' ? Item.name : String(Item);

const report = (game: string): void => {
  const [set, all] = game.split('+') as [string, string?],
    addOns = all === undefined ? [] : addOnsFor(set);

  plugins.compose!(set, addOns)
    .load()
    .then((): void => {
      const inForce = entriesInForce(
          defaultGame.requirements,
          defaultGame.rules
        ),
        { entries, has } = inThisGame(defaultGame),
        lists = {
          advances: defaultGame.advances.entries() as unknown[],
          buildItems:
            defaultGame.availableCityBuildItems.entries() as unknown[],
          governments: defaultGame.availableGovernments.entries() as unknown[],
        };

      const changed = (
        kept: ReturnType<typeof inThisGame>['entries']
      ): Report['changed'] =>
        inForce.flatMap((entry, index): Report['changed'] => {
          const mine = kept[index];

          return mine?.entry === entry &&
            mine.targets.length === entry.targets.length &&
            mine.targets.every((target, at) => target === entry.targets[at])
            ? []
            : [
                [
                  entry.id,
                  entry.targets
                    .filter((target) => !mine?.targets.includes(target))
                    .map(named),
                ],
              ];
        });

      // A Despot, as a game starts: of a game whose governments are those given, under this set's own revolution.
      const Interim = revolutionTerms(defaultGame.rules)!.Interim,
        governments = (lists.governments as (typeof Interim)[]).filter(
          (Item) => typeof Item === 'function'
        ),
        Current = governments.find(
          (Item) => Item !== Interim && !(Item.prototype instanceof Interim)
        )!,
        person = {} as Player,
        ruled = (open: (typeof Interim)[]): Game =>
          ({
            rules: defaultGame.rules,
            playerGovernments: [
              {
                available: () => open,
                is: (Item: unknown) => Item === Current,
                player: () => person,
              },
            ],
          } as unknown as Game),
        // The action as the page knows it, by its class's name.
        actions = [
          new (class Revolution {})(),
          new (class EndTurn {})(),
        ] as unknown as PlayerAction[];

      process.stdout.write(
        `\n${JSON.stringify({
          addOns,
          inForce: inForce.length,
          entries: entries.length,
          changed: changed(entries),
          asScenario: changed(inThisGame(defaultGame, true).entries),
          toChoose: [
            hasGovernmentToChoose(person, ruled([Current, Interim])),
            hasGovernmentToChoose(person, ruled(governments)),
          ],
          revolution: [
            withoutIdleRevolution(actions, person, ruled([Current, Interim]))
              .length,
            withoutIdleRevolution(
              actions,
              person,
              ruled([Current, Interim]),
              true
            ).length,
            withoutIdleRevolution(actions, person, ruled(governments), true)
              .length,
          ].map((left) => left === actions.length),
          missing: Object.values(lists)
            .flat()
            .filter((Item) => !has(Item))
            .map(named),
          listed: {
            advances: lists.advances.length,
            buildItems: lists.buildItems.length,
            governments: lists.governments.length,
          },
          civilopedia: civilopediaData(defaultGame).length,
        } satisfies Report)}\n`
      );
      process.exit(0);
    })
    .catch((error: unknown): void => {
      process.stderr.write(`${(error as Error)?.stack ?? error}\n`);
      process.exit(1);
    });
};

if (scenario === 'report') {
  report(asked!);
} else {
  const failures: string[] = [];
  let checks = 0;

  const expect = (description: string, actual: unknown, expected: unknown) => {
    checks++;

    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(
        `${description}\n    expected: ${JSON.stringify(
          expected
        )}\n    actual:   ${JSON.stringify(actual)}`
      );
    }
  };

  const run = (set: string): Report => {
    try {
      const output = execFileSync(
        process.execPath,
        [process.argv[1]!, '--scenario', 'report', set],
        {
          encoding: 'utf8',
          maxBuffer: 256 * 1024 * 1024,
          timeout: 3 * 60 * 1000,
        }
      );

      return JSON.parse(output.trim().split('\n').slice(-1)[0]!);
    } catch (error) {
      process.stderr.write(
        `FAIL inThisGame: ${set} did not report\n${
          (error as any)?.stderr || (error as any)?.message || error
        }\n`
      );
      process.exit(1);
    }
  };

  // The Civilopedia's entries in each game: alone, as they were counted before any of this (2107b29db), and with every
  //  add-on that can be ticked on it together, as this counts them now that City states and Great people are among
  //  them. That an ordinary game's are untouched is the next check's to say, entry by entry.
  //  Each count includes a page for every leader the game has (#2456): 14 in Civilization, 21 in Civilization II,
  //  and the Civilizations add-on's among those with every add-on.
  const BEFORE: { [game: string]: number } = {
      civ1: 190,
      'civ1+all': 577,
      'civ1-enhanced': 198,
      'civ1-enhanced+all': 585,
      civ2: 266,
      'civ2+all': 645,
    },
    // What a game would say differently were it read as a scenario's is. Religion's Hagia Sophia and Borobudur need
    //  either of two advances, Monotheism or Religion, of which each of these games has one: only the one the game
    //  has would be named. It isn't read so, and both are.
    ELSEWHERE: { [set: string]: string } = {
      civ1: 'Monotheism',
      'civ1-enhanced': 'Monotheism',
      civ2: 'ReligionAdvance',
    };

  Object.entries(BEFORE).forEach(([game, before]): void => {
    const told = run(game),
      [set, all] = game.split('+') as [string, string?];

    expect(
      all === undefined
        ? `${game}: it is played here with no add-on`
        : `${game}: it is played here with every add-on that can be ticked on it together, Religion among them`,
      [told.addOns.includes('religion'), told.addOns],
      all === undefined ? [false, []] : [true, addOnsFor(set)]
    );
    expect(
      `${game}: every requirement entry in force is the game's, in its order and with every target it names`,
      [told.inForce > 0, told.entries, told.changed],
      [true, told.inForce, []]
    );
    expect(
      `${game}: and every advance, build item and government it lists is in the game`,
      [
        told.missing,
        told.listed.advances > 0,
        told.listed.buildItems > 0,
        told.listed.governments > 0,
      ],
      [[], true, true, true]
    );
    expect(
      `${game}: so the Civilopedia has the entries it had`,
      told.civilopedia,
      before
    );
    expect(
      all === undefined
        ? `${game}: read as a scenario's game is, it would say nothing differently`
        : `${game}: read as a scenario's game is, two of Religion's Wonders would name only the advance this game has`,
      told.asScenario,
      all === undefined
        ? []
        : ['HagiaSophia', 'Borobudur'].map((wonder) => [
            `religion:city/build/requires-advance/${wonder}`,
            [ELSEWHERE[set]],
          ])
    );
    expect(
      `${game}: a Despot has nothing to choose with only Despotism and Anarchy open, and something with every government; a revolution stays among the actions of one with nothing to choose in this game, goes in a scenario's, and stays there for one with something to choose`,
      [told.toChoose, told.revolution],
      [
        [false, true],
        [true, false, true],
      ]
    );
  });

  // The two lists a game is asked for as it starts answer with nothing where they can't be read.
  const logged: unknown[] = [],
    consoleError = console.error,
    broken = new Proxy(
      {},
      {
        get: (): never => {
          throw new TypeError(
            'This game keeps nothing where it is looked for.'
          );
        },
      }
    ) as Game;

  console.error = (...told: unknown[]): void => void logged.push(...told);

  try {
    expect(
      'what a game lacks, and which of its units found cities, are nothing where its lists cannot be read, which is said in the log and not put to the player',
      [
        listOrNone(() => gameLacks(broken)),
        listOrNone(() => cityFounders(broken)),
        logged.map((error) => error instanceof TypeError),
      ],
      [[], [], [true, true]]
    );
    expect(
      'and what they say where they can',
      listOrNone(() => ['wonders']),
      ['wonders']
    );
  } finally {
    console.error = consoleError;
  }

  if (failures.length) {
    process.stderr.write(
      `FAIL inThisGame (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS inThisGame (${checks} checks)\n`);
}
