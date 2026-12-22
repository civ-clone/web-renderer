// A game starts from the seats it was set up with (#604): who plays each one, and the civilization, leader and AI
//  chosen for it, over a stub transport through the worker's own `Game`. A human seat gets the page's client and a
//  computer seat the AI client it asked for; with no `seats`, `players: N` is one human and N-1 computers, as it was
//  before; a game with no human seat plays itself; and a seat that can't be filled stops the game with a `workerError`
//  that says why. The setup menu's two requests, `civilizations` and `aiClients`, are answered before a game starts.
//
// The engine is a singleton, so each game is played in its own process of this same bundle (`--scenario <name>`),
//  which reports what it saw as a line of JSON.
//
// Each failed start is also checked for stopping there: `Game.start()` resolves every seat before anything is made, and
//  a seat that can't be filled sends the `workerError` and returns, so the engine is never started. After it the
//  player and client registries must be empty and neither `engine:start` nor `game:start` may have been heard; these
//  checks are reported on their own as well.
//
// The first scenario's last checks, that a civilization or leader chosen for a seat survives `world:built`, depend on
//  civ1-player keeping a preset choice, and are reported on their own so that they do not hide the others.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import Game from '@civ-clone/ui-worker-client/Game';
import civOnePlugins from './lib/plugins';
import Player from '@civ-clone/core-player/Player';
import { execFileSync } from 'child_process';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';

type Seat = {
  kind: 'human' | 'computer';
  civilization?: string;
  leader?: string;
  ai?: string;
  name?: string;
};

type RuleSetChoice = { id: string; value: boolean | string };
type Setup = { seats?: Seat[]; players?: number; ruleSets?: RuleSetChoice[] };

// "Units go obsolete" (#158), switched off.
const OBSOLESCENCE = 'civ1-unit:obsolescence',
  OBSOLESCENCE_OFF: RuleSetChoice = { id: OBSOLESCENCE, value: false };

// A game that can't start: the seats it was given, and what the `workerError` should name. And a game set up with a
//  rule set that isn't here (#158), which doesn't start either.
const FAILURES: {
    [name: string]: {
      seats: Seat[];
      ruleSets?: RuleSetChoice[];
      names: string[];
    };
  } = {
    'two-humans': {
      seats: [{ kind: 'human' }, { kind: 'human' }],
      names: ['Only one human seat'],
    },
    'unknown-civilization': {
      seats: [{ kind: 'human', civilization: 'Nowhere' }, { kind: 'computer' }],
      names: ['Nowhere'],
    },
    'leader-of-another-civilization': {
      seats: [
        { kind: 'human', civilization: 'Roman', leader: 'Hammurabi' },
        { kind: 'computer' },
      ],
      names: ['Hammurabi', 'Roman'],
    },
    'leader-without-civilization': {
      seats: [{ kind: 'human', leader: 'Hammurabi' }, { kind: 'computer' }],
      names: ['Hammurabi', 'civilization'],
    },
    'same-civilization-twice': {
      seats: [
        { kind: 'human', civilization: 'Babylonian' },
        { kind: 'computer', civilization: 'Babylonian' },
      ],
      names: ['Babylonian', 'two seats'],
    },
    'unknown-ai': {
      seats: [{ kind: 'human' }, { kind: 'computer', ai: 'NoSuchAI' }],
      names: ['NoSuchAI'],
    },
    'unknown-rule-set': {
      seats: [{ kind: 'human' }, { kind: 'computer' }],
      ruleSets: [OBSOLESCENCE_OFF, { id: 'nowhere:set', value: false }],
      names: ['nowhere:set', 'rule sets'],
    },
  },
  SMALL_MAP = { width: 40, height: 30, difficulty: 'Chieftain' };

const SCENARIOS: { [name: string]: Setup } = {
  presets: {
    seats: [
      { kind: 'computer' },
      { kind: 'human', civilization: 'Babylonian', leader: 'Hammurabi' },
      { kind: 'computer', civilization: 'Roman', ai: 'SimpleAIClient' },
    ],
  },
  players: { players: 3 },
  // Two whose reds look alike (#2298): the later plays in an away kit.
  kits: {
    seats: [
      { kind: 'computer', civilization: 'Russian' },
      { kind: 'computer', civilization: 'Spanish' },
    ],
  },
  computers: {
    seats: [{ kind: 'computer' }, { kind: 'computer' }, { kind: 'computer' }],
  },
  requests: { players: 3 },
  // Started without units going obsolete (#158).
  rules: { players: 3, ruleSets: [OBSOLESCENCE_OFF] },
  ...Object.fromEntries(
    Object.entries(FAILURES).map(([name, { seats, ruleSets }]) => [
      `fail:${name}`,
      { seats, ...(ruleSets ? { ruleSets } : {}) },
    ])
  ),
};

type Report = {
  // The players when the game started, in order: each one's client, civilization and leader.
  players: {
    client: string;
    civilization: string;
    leader: string | null;
    colours: unknown;
  }[];
  turnStarts: number;
  // Which of `engine:start` and `game:start` were heard, in the order they came.
  started: string[];
  // How many players and clients were registered once a failed start had been given time to go on, if it were going to.
  registered: { players: number; clients: number } | null;
  workerErrors: any[];
  replies: [string, any][];
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1];

const named = (value: any): string => value?.sourceClass?.()?.name ?? '';

// One game, played in this process, which reports what it saw as a last line of JSON and exits.
const play = (name: string, setup: Setup): void => {
  const receivers = new Map<
      string,
      (data: any, meta?: { id: number }) => void
    >(),
    report: Report = {
      players: [],
      turnStarts: 0,
      started: [],
      registered: null,
      workerErrors: [],
      replies: [],
    },
    transport: any = {
      receive: (
        channel: string,
        handler: (data: any, meta?: { id: number }) => void
      ) => {
        receivers.set(channel, handler);

        return () => receivers.delete(channel);
      },
      receiveOnce: () => () => {},
      reply: (channel: string, data: any) =>
        report.replies.push([channel, data]),
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        if (channel === 'workerError') {
          report.workerErrors.push(data);
        }
      },
    },
    until = async (done: () => boolean): Promise<boolean> => {
      for (let i = 0; i < 1000; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    finish = (): never => {
      // The colours each wears, as every page is sent them (#2298).
      report.players.forEach((entry, index) => {
        entry.colours =
          playerRegistryInstance
            .entries()
            [index]?.civilization()
            .attributes()
            .find((attribute) => attribute.name() === 'colors')
            ?.value() ?? null;
      });

      process.stdout.write(JSON.stringify(report) + '\n');
      process.exit(0);
    };

  // Nothing a failed start throws is the suite's to hear: it is in the `workerError`.
  console.error = () => {};
  process.on('uncaughtException', () => {});
  process.on('unhandledRejection', () => {});

  new Game(transport, civOnePlugins);

  engine.on('game:start', (): void => {
    report.players = playerRegistryInstance.entries().map((player: Player) => ({
      client:
        clientRegistryInstance.getBy('player', player)[0]?.constructor.name ??
        '',
      civilization: named(player.civilization()),
      leader: named(player.civilization().leader()) || null,
      colours: null,
    }));
  });

  engine.on('turn:start', (): void => {
    report.turnStarts++;
  });

  // Subscribed before `start` is fired, so that a game that did go on after a `workerError` would be seen to.
  ['engine:start', 'game:start'].forEach((event) =>
    engine.on(event as any, (): void => {
      report.started.push(event);
    })
  );

  // The setup menu's requests, made before the game has started, with ids so that they are answered as requests.
  if (name === 'requests') {
    receivers.get('civilizations')!(null, { id: 1 });
    receivers.get('aiClients')!(null, { id: 2 });
    // The rule sets as they start (#158), and then as they are with one switched off.
    receivers.get('ruleSets')!(null, { id: 3 });

    until(() => report.replies.length >= 3)
      .then(() =>
        receivers.get('ruleSets')!(
          { choices: [], change: OBSOLESCENCE_OFF },
          { id: 4 }
        )
      )
      .then(() => until(() => report.replies.length >= 4))
      .then(finish);

    return;
  }

  // Played by the computer, so that nobody need answer the human seat's choices.
  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

  Object.entries({ ...SMALL_MAP, ...setup }).forEach(([option, value]) =>
    receivers.get('setOption')!({ name: option, value })
  );

  receivers.get('start')!(null);

  if (name.startsWith('fail:')) {
    // The `workerError` is sent from `start`, once the plugins are in (#825); a beat more is given for anything that
    //  would go on regardless (the engine's events are emitted as they come, and a registered player would be by then).
    until(() => report.workerErrors.length > 0)
      .then(() => new Promise((resolve) => setTimeout(resolve, 100)))
      .then(() => {
        report.registered = {
          players: playerRegistryInstance.entries().length,
          clients: clientRegistryInstance.entries().length,
        };

        finish();
      });

    return;
  }

  if (name === 'computers') {
    // The turn loop with nobody to wait for: two turns started is it running.
    until(() => report.turnStarts >= 2).then(finish);

    return;
  }

  if (name === 'rules') {
    // Once the game has started, the page asks to switch the set back on: it is told how the game is played, and
    //  nothing is switched.
    until(() => report.players.length > 0)
      .then(() =>
        receivers.get('ruleSets')!(
          { choices: [], change: { id: OBSOLESCENCE, value: true } },
          { id: 5 }
        )
      )
      .then(() => until(() => report.replies.length >= 1))
      .then(finish);

    return;
  }

  // The seats are in once the game has started.
  until(() => report.players.length > 0).then(finish);
};

if (scenario !== null) {
  if (!(scenario in SCENARIOS)) {
    process.stderr.write(`FAIL seats: no scenario called '${scenario}'\n`);
    process.exit(1);
  }

  play(scenario, SCENARIOS[scenario]);
} else {
  const failures: string[] = [],
    presetFailures: string[] = [],
    stopFailures: string[] = [];
  let checks = 0,
    finished = false;

  const expectInto =
      (into: string[]) =>
      (description: string, actual: unknown, expected: unknown): void => {
        checks++;

        const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

        if (a !== e) {
          into.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
        }
      },
    expect = expectInto(failures),
    expectPreset = expectInto(presetFailures),
    expectStop = expectInto(stopFailures);

  // A run that stops before it reports has checked nothing (#473).
  process.on('exit', (code: number): void => {
    if (code === 0 && !finished) {
      process.stderr.write('FAIL seats: stopped before the checks ran\n');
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
        `FAIL seats: ${name} did not report\n${
          (error as any)?.stderr || (error as any)?.message || error
        }\n`
      );
      process.exit(1);

      throw error;
    }
  };

  const clients = (report: Report): string[] =>
    report.players.map(({ client }) => client);

  // Chosen for some seats, and left to the rules for the others.
  {
    const report = run('presets');

    expect('three seats make three players', report.players.length, 3);
    expect(
      'the human seat has the page client and the computer seats the AI client they asked for, or by default',
      clients(report),
      ['SimpleAIClient', 'DataTransferClient', 'SimpleAIClient']
    );

    // These need civ1-player's `world:built` rule to keep a civilization that was already chosen.
    expectPreset(
      "the Babylonian seat's civilization is kept",
      report.players[1]?.civilization,
      'Babylonian'
    );
    expectPreset(
      'and its leader is Hammurabi',
      report.players[1]?.leader,
      'Hammurabi'
    );
    expectPreset(
      "the Roman seat's civilization is kept",
      report.players[2]?.civilization,
      'Roman'
    );
    // One random draw only shows the seat is not one of the two chosen civilizations by luck as well as by design; the
    //  strong check, that a random seat is never given a civilization another seat has chosen, is civ1-player's own test.
    expectPreset(
      'the random seat, drawn once here, is neither the Babylonian nor the Roman',
      ['Babylonian', 'Roman'].includes(report.players[0]?.civilization),
      false
    );
  }

  // Without seats, as before.
  // Two whose reds look alike (#2298), and whose colours reversed are the Russians' red and gold the other way round.
  {
    const report = run('kits');

    expect(
      'the Russians wear their own colours and the Spanish, seated after them, a fill made up for them with their own edge',
      report.players.map(({ civilization, colours }) => [
        civilization,
        colours,
      ]),
      [
        ['Russian', ['#8E2420', '#F5C342']],
        ['Spanish', ['#555555', '#F1BF00']],
      ]
    );
  }

  {
    const report = run('players');

    expect('players: 3 makes three players', report.players.length, 3);
    expect('one human, first, then computers', clients(report), [
      'DataTransferClient',
      'SimpleAIClient',
      'SimpleAIClient',
    ]);
  }

  // No human at all.
  {
    const report = run('computers');

    expect('three computer seats make three players', report.players.length, 3);
    expect(
      'and none of them has the page client',
      clients(report).includes('DataTransferClient'),
      false
    );
    expect(
      'the turn loop runs without a human: at least two turns start',
      report.turnStarts >= 2,
      true
    );
  }

  // Seats that can't be filled.
  Object.entries(FAILURES).forEach(([name, { names }]) => {
    const report = run(`fail:${name}`),
      message = String(report.workerErrors[0]?.message ?? '');

    expect(`${name}: the page is told once`, report.workerErrors.length, 1);
    expect(
      `${name}: the message names the problem (${names.join(', ')})`,
      names.every((part) => message.includes(part)),
      true
    );
    // The seats are resolved in `start()`, which sends the `workerError` and returns before the engine is started, so
    //  nothing has been made: no players, no clients, and neither `engine:start` nor `game:start` has been heard.
    expectStop(
      `${name}: no player or client was made for the seats that failed`,
      report.registered,
      { players: 0, clients: 0 }
    );
    expectStop(
      `${name}: the engine was not started and no game began`,
      report.started,
      []
    );
  });

  // The setup menu's requests.
  {
    const { replies } = run('requests'),
      civilizations: { name: string; leaders: string[]; colours?: string[] }[] =
        replies.find(([channel]) => channel === 'civilizations')?.[1] ?? [],
      aiClients: string[] =
        replies.find(([channel]) => channel === 'aiClients')?.[1] ?? [];

    expect(
      'civilizations lists Babylonian with Hammurabi among its leaders',
      civilizations
        .find(({ name }) => name === 'Babylonian')
        ?.leaders.includes('Hammurabi'),
      true
    );
    expect(
      'and lists Roman with JuliusCaesar among its leaders',
      civilizations
        .find(({ name }) => name === 'Roman')
        ?.leaders.includes('JuliusCaesar'),
      true
    );
    // The colours a player of it is drawn in, for the setup's swatch (#750): every one of them has some.
    expect(
      'and every civilization comes with its colours',
      civilizations.every(
        ({ colours }) =>
          Array.isArray(colours) &&
          colours.length > 0 &&
          colours.every((colour) => /^#([0-9a-f]{3}){1,2}$/i.test(colour))
      ),
      true
    );
    // StrategyAIClient, SimpleAIClient's base class, is registered with core-ai-client as well, so it is offered too.
    expect(
      'aiClients offers the default, SimpleAIClient, first',
      aiClients[0],
      'SimpleAIClient'
    );
    expect(
      'and not the barbarians',
      aiClients.includes('BarbarianClient'),
      false
    );

    // The rule sets (#158), asked for twice: as they start, then with a change.
    const [asStarted, switched] = replies
        .filter(([channel]) => channel === 'ruleSets')
        .map(([, answer]) => answer),
      obsolescence = (answer: any): any =>
        answer?.sets.find(({ id }: { id: string }) => id === OBSOLESCENCE);

    expect(
      'ruleSets lists units going obsolete, on, with nothing chosen',
      [obsolescence(asStarted)?.state, asStarted?.choices],
      ['on', []]
    );
    expect(
      'and, asked with a change, answers the set off and the choice that says so',
      [obsolescence(switched)?.state, switched?.choices],
      ['off', [OBSOLESCENCE_OFF]]
    );
  }

  // A game set up without units going obsolete (#158) is started without them, and that is fixed from then on.
  {
    const report = run('rules'),
      answer: any = report.replies.find(
        ([channel]) => channel === 'ruleSets'
      )?.[1];

    expect(
      'a game set up with a rule set off starts, and no error is sent',
      [report.players.length, report.workerErrors],
      [3, []]
    );
    expect(
      'asked to switch it back on once the game is being played, the worker answers it still off',
      [
        answer?.sets.find(({ id }: { id: string }) => id === OBSOLESCENCE)
          ?.state,
        answer?.choices,
      ],
      ['off', [OBSOLESCENCE_OFF]]
    );
  }

  finished = true;

  const all = [...failures, ...presetFailures, ...stopFailures];

  if (all.length > 0) {
    process.stderr.write(
      `FAIL seats (${all.length} of ${checks} checks)\n${
        presetFailures.length > 0
          ? `  ${presetFailures.length} of them are the preset civilization checks, which need civ1-player's world:built rule to keep a civilization chosen for a seat\n`
          : ''
      }${
        stopFailures.length > 0
          ? `  ${stopFailures.length} of them are the failed starts that went on to make players or start the engine after the workerError\n`
          : ''
      }  ${all.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS seats (${checks} checks)\n`);
  process.exit(0);
}
