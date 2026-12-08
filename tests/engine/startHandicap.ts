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

import Game from '@civ-clone/ui-worker-client/Game';
import Player from '@civ-clone/core-player/Player';
import World from '@civ-clone/core-world/World';
import { execFileSync } from 'child_process';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { rateStarts } from '@civ-clone/civ1-player/lib/startHandicap';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';

const RANDOM_STARTING_ADVANCES = 'civ1-enhanced:random-starting-advances',
  STARTING_ADVANCES_RULE = 'civ1-science:player/added/starting-advances',
  START_HANDICAP_RULE = 'civ1-player:players/seated/start-handicap';

type Setup = {
  set: 'civ1' | 'civ1-enhanced';
  ruleSets?: { id: string; value: boolean }[];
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
};

type Report = {
  // Whether each rule is registered and switched on: `null` when it isn't registered.
  rules: { startingAdvances: boolean | null; handicap: boolean | null };
  // Each civilization as the game started, in the order seated.
  players: {
    units: string[];
    advances: number;
    startingAdvances: number;
    score: number;
  }[];
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1];

const play = ({ set, ruleSets }: Setup): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => receivers.delete(channel);
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: () => {},
    },
    enabled = (id: string): boolean | null =>
      ruleRegistryInstance.getById(id)?.enabled() ?? null;

  let world: World | null = null;

  console.error = () => {};
  console.warn = () => {};

  new Game(transport, { ...pluginsFrom(pluginSets), default: set });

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
        rules: {
          startingAdvances: enabled(STARTING_ADVANCES_RULE),
          handicap: enabled(START_HANDICAP_RULE),
        },
        players: players.map((player: Player, index: number) => {
          const research = playerResearchRegistryInstance.getByPlayer(player);

          return {
            units: unitRegistryInstance
              .getByPlayer(player)
              .map((unit) => unit.sourceClass().name),
            advances: research.complete().length,
            startingAdvances: research.startingAdvances().length,
            score: scores[index],
          };
        }),
      };

    process.stdout.write(JSON.stringify(report) + '\n');
    process.exit(0);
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
          env: process.env,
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
    expect(
      `${name}: the best start is given nothing, and in this game somebody is helped`,
      [
        owed.some(({ advances }) => advances === 0),
        owed.some(({ advances, units }) => advances > 0 || units.length > 1),
      ],
      [true, true]
    );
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
