// How a new game's civilizations start (#1646). With Civ1's own rules, or with "Civilizations start with up to three
//  random advances" unticked, nobody is given a random advance: each start is rated as v474.05 rates it, and a
//  civilization on a poorer start than the best is given a second Settlers when more than 3 points behind, then an
//  advance for each point still behind. With the Enhanced rules as they start, everyone has up to three random
//  advances, as before, and nobody is helped.
//
// Each game is started through the worker's own `Game` over a stub transport, in its own process of this bundle
//  (`--scenario <name>`), as the engine is a singleton, and reports how each civilization stood as the game started.
//  The ratings are worked out again here, by civ1-player's own `rateStarts` on the world the game made, so what is
//  checked is that the game gave what the ratings ask for: the ratings themselves are civ1-player's to test.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Game from '@civ-clone/ui-worker-client/Game';
import Player from '@civ-clone/core-player/Player';
import World from '@civ-clone/core-world/World';
import { execFileSync } from 'child_process';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { RANDOM_STARTING_ADVANCES } from '@civ-clone/civ1-enhanced/RuleSets';
import { START_HANDICAP_RULE } from '@civ-clone/civ1-player/RuleIds';
import { STARTING_ADVANCES_RULE } from '@civ-clone/civ1-science/RuleIds';
import { rateStarts } from '@civ-clone/civ1-player/lib/startHandicap';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';

type Setup = {
  set: 'civ1' | 'civ1-enhanced';
  ruleSets?: { id: string; value: boolean }[];
  // The world's seed, where the usual one won't do.
  seed?: number;
};

const SCENARIOS: { [name: string]: Setup } = {
  // The Enhanced rules as they start.
  enhanced: { set: 'civ1-enhanced' },
  // The one set unticked.
  unticked: {
    set: 'civ1-enhanced',
    ruleSets: [{ id: RANDOM_STARTING_ADVANCES, value: false }],
  },
  // Civ1's own rules, where civ1-enhanced isn't loaded at all.
  civ1: { set: 'civ1' },
  // A world where some starts are more than 3 behind the best, so that a second Settlers is owed: in the usual one
  //  nobody is.
  farBehind: { set: 'civ1', seed: 11 },
};

type Report = {
  // Whether each rule is registered and switched on: `null` when it isn't registered.
  rules: { startingAdvances: boolean | null; handicap: boolean | null };
  // The turn each advance was given on: 0, which is how the client knows not to tell them as discoveries.
  turns: number[];
  // What each game sent to the person's page said their start was given, for the welcome (#1781): `null` where it
  //  said nothing.
  welcome: ({ settlers: boolean; advances: string[] } | null)[];
  // Each civilization as the game started, in the order seated.
  players: {
    // Whether this is the person's civilization, whose client is told on this transport.
    local: boolean;
    // What the game said it was given (`player:start-helped`, #1781): `null` if it said nothing.
    helped: { settlers: boolean; advances: number } | null;
    // The advances it was given, by class name, as the welcome is sent them.
    helpedAdvances: string[];
    units: string[];
    advances: number;
    startingAdvances: number;
    score: number;
  }[];
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1];

const play = ({ set, ruleSets }: Setup): void => {
  const welcome: Report['welcome'] = [],
    helped = new Map<Player, { settlers: boolean; advances: number }>(),
    helpedAdvances = new Map<Player, string[]>();

  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => receivers.delete(channel);
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      // The game goes as a plain object graph, `{ hierarchy, objects }`.
      send: (channel: string, data: any) => {
        if (channel === 'gameData') {
          welcome.push(
            data?.objects?.[data?.hierarchy?.['#ref']]?.startHelp ?? null
          );
        }
      },
    },
    enabled = (id: string): boolean | null =>
      ruleRegistryInstance.getById(id)?.enabled() ?? null;

  let world: World | null = null;

  console.error = () => {};
  console.warn = () => {};

  new Game(transport, { ...pluginsFrom(pluginSets), default: set });

  const turns: number[] = [];

  engine.on('player:research-complete', (): void => {
    turns.push(turnInstance.value());
  });

  engine.on(
    'player:start-helped',
    (player: Player, settlers: boolean, advances: unknown[]): void => {
      helped.set(player, { settlers, advances: advances.length });
      helpedAdvances.set(
        player,
        advances.map((AdvanceType: any) => AdvanceType.name)
      );
    }
  );

  engine.on('world:built', (built: World): void => {
    world = built;
  });

  engine.on('game:start', (): void => {
    const players = playerRegistryInstance
        .entries()
        .filter((player: Player): boolean => !isBarbarian(player)),
      // Each start is where the civilization's first unit stands, as the handicap takes it.
      scores = rateStarts(
        players.map((player: Player) =>
          unitRegistryInstance.getByPlayer(player)[0].tile()
        ),
        world!.landMasses()
      ),
      report: Report = {
        // As they were when the game started: the report goes later.
        turns: [...turns],
        welcome,
        rules: {
          startingAdvances: enabled(STARTING_ADVANCES_RULE),
          handicap: enabled(START_HANDICAP_RULE),
        },
        players: players.map((player: Player, index: number) => {
          const research = playerResearchRegistryInstance.getByPlayer(player);

          return {
            local: clientRegistryInstance
              .getBy('player', player)
              .some((client) => client instanceof DataTransferClient),
            helped: helped.get(player) ?? null,
            helpedAdvances: helpedAdvances.get(player) ?? [],
            units: unitRegistryInstance
              .getByPlayer(player)
              .map((unit) => unit.sourceClass().name),
            advances: research.complete().length,
            startingAdvances: research.startingAdvances().length,
            score: scores[index],
          };
        }),
      };

    // The game goes to the person's page as their first turn is handed over (`Client/TurnHandover.ts`), so the report
    //  goes once that turn is over, with the civilizations as they were when the game started.
    const local = players.find((player: Player): boolean =>
      clientRegistryInstance
        .getBy('player', player)
        .some((client) => client instanceof DataTransferClient)
    );

    engine.on('player:turn-end', (player: Player): void => {
      if (player !== local) {
        return;
      }

      process.stdout.write(JSON.stringify(report) + '\n');
      process.exit(0);
    });
  });

  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

  Object.entries({
    players: 7,
    width: 80,
    height: 50,
    difficulty: 'Prince',
    ...(ruleSets ? { ruleSets } : {}),
  }).forEach(([option, value]) =>
    receivers.get('setOption')!({ name: option, value })
  );

  receivers.get('start')!(null);
};

if (scenario !== null) {
  play(SCENARIOS[scenario]);
} else {
  const failures: string[] = [];
  let checks = 0,
    finished = false;

  const expect = (
    description: string,
    actual: unknown,
    expected: unknown
  ): void => {
    checks++;

    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    if (a !== e) {
      failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
    }
  };

  // A run that stops before it reports has checked nothing (#473).
  process.on('exit', (code: number): void => {
    if (code === 0 && !finished) {
      process.stderr.write(
        'FAIL startHandicap: stopped before the checks ran\n'
      );
      process.exitCode = 1;
    }
  });

  const run = (name: string): Report => {
    try {
      const output = execFileSync(
        process.execPath,
        [process.argv[1], '--scenario', name],
        {
          encoding: 'utf8',
          // Always its own world, whatever seed this suite was run with: the checks are of these worlds.
          env: {
            ...process.env,
            CONFORMANCE_CONFIG: JSON.stringify({
              seed: SCENARIOS[name].seed ?? 1,
            }),
          },
          maxBuffer: 64 * 1024 * 1024,
          timeout: 2 * 60 * 1000,
        }
      );

      return JSON.parse(output.trim().split('\n').slice(-1)[0]);
    } catch (error) {
      process.stderr.write(
        `FAIL startHandicap: ${name} did not report\n${
          (error as any)?.stderr || (error as any)?.message || error
        }\n`
      );
      process.exit(1);

      throw error;
    }
  };

  // As the game always started: random advances, and no help.
  {
    const report = run('enhanced');

    expect('enhanced: seven civilizations start', report.players.length, 7);
    expect('enhanced: the random advances are given', report.rules, {
      startingAdvances: true,
      handicap: false,
    });
    expect(
      'enhanced: everyone starts with one Settlers',
      report.players.map(({ units }) => units),
      report.players.map(() => ['Settlers'])
    );
    expect(
      'enhanced: with at most three advances, all starting advances',
      report.players.every(
        ({ advances, startingAdvances }) =>
          advances <= 3 && advances === startingAdvances
      ),
      true
    );
    expect(
      'enhanced: nobody is told of help, as nobody is given any',
      [report.players.map(({ helped }) => helped), report.welcome],
      [report.players.map(() => null), [null]]
    );
    expect(
      'enhanced: and somebody has one, in this game',
      report.players.some(({ advances }) => advances > 0),
      true
    );
  }

  // The original's start, with the set unticked and with Civ1's own rules.
  (
    [
      ['unticked', { startingAdvances: false, handicap: true }],
      ['civ1', { startingAdvances: null, handicap: true }],
      ['farBehind', { startingAdvances: null, handicap: true }],
    ] as [string, Report['rules']][]
  ).forEach(([name, rules]) => {
    const report = run(name),
      best = Math.max(...report.players.map(({ score }) => score)),
      owed = report.players.map(({ score }) => {
        const settlers = best - score > 3;

        return {
          units: settlers ? ['Settlers', 'Settlers'] : ['Settlers'],
          advances: best - score - (settlers ? 3 : 0),
        };
      });

    expect(`${name}: seven civilizations start`, report.players.length, 7);
    expect(`${name}: the handicap is given instead`, report.rules, rules);
    expect(
      `${name}: each given before the first turn`,
      [report.turns.length > 0, report.turns.every((turn) => turn === 0)],
      [true, true]
    );
    expect(
      `${name}: a second Settlers for each civilization more than 3 behind the best start`,
      report.players.map(({ units }) => units),
      owed.map(({ units }) => units)
    );
    expect(
      `${name}: and an advance for each point still behind`,
      report.players.map(({ advances }) => advances),
      owed.map(({ advances }) => advances)
    );
    expect(
      `${name}: all of them starting advances`,
      report.players.map(({ startingAdvances }) => startingAdvances),
      owed.map(({ advances }) => advances)
    );
    // What the game gave, not what was owed: the checks above would pass a game that helped nobody if nobody were
    //  owed anything.
    expect(
      `${name}: the best start is given nothing, and in this game somebody is given an advance`,
      [
        report.players
          .filter(({ score }) => score === best)
          .every(({ advances, units }) => advances === 0 && units.length === 1),
        report.players.some(({ advances }) => advances > 0),
      ],
      [true, true]
    );

    // What the game says it gave, and what the person is told of their own (#1781).
    const told = owed.map(({ units, advances }) =>
        units.length === 2 || advances > 0
          ? { settlers: units.length === 2, advances }
          : null
      ),
      local = report.players.findIndex(({ local }) => local);

    expect(
      `${name}: each civilization helped is said to be, with what it was given`,
      report.players.map(({ helped }) => helped),
      told
    );
    expect(
      `${name}: one civilization is the person's`,
      report.players.filter(({ local }) => local).length,
      1
    );
    expect(
      `${name}: and the game sent to the person's page says what their own start was given, for the welcome`,
      report.welcome.map((help) =>
        help === null
          ? null
          : {
              settlers: help.settlers,
              advances: help.advances.length,
              named:
                JSON.stringify(help.advances) ===
                JSON.stringify(report.players[local].helpedAdvances),
            }
      ),
      [told[local] === null ? null : { ...told[local], named: true }]
    );

    if (name === 'farBehind') {
      expect(
        `${name}: and somebody a second Settlers`,
        report.players.some(({ units }) => units.length === 2),
        true
      );
    }
  });

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL startHandicap: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS startHandicap (${checks} checks)\n`);
  process.exit(0);
}
